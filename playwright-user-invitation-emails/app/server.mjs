// A small team app with email invitations, for the Playwright tests in ../tests.
// Admins invite people to a team by email. Each invite link is single-use, expires,
// is bound to the invited address, and can be revoked or resent. Data lives in memory.
import http from "node:http";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { createMailer } from "./mailer.mjs";

const port = Number(process.env.PORT ?? 4630);
const appUrl = new URL(process.env.APP_URL ?? `http://127.0.0.1:${port}`); // links use this, never the Host header
const inviteTtlMs = Number(process.env.INVITE_TTL_MS ?? 7 * 24 * 60 * 60_000);
const testHooks = process.env.TEST_HOOKS === "1";
const mailer = createMailer(process.env);

const users = new Map(); // user id -> { id, name, email, passwordHash }
const teams = new Map(); // team id -> { id, name, members: Map<user id, role> }
const invites = new Map(); // invite id -> { id, teamId, email, invitedBy, tokenHash, expiresAt, status }
const inviteByToken = new Map(); // sha256(token) -> invite id
const sessions = new Map(); // session id -> user id

// ---------- helpers ----------
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const normalizeEmail = (email) => String(email ?? "").trim().toLowerCase();
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}
function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(scryptSync(String(password ?? ""), salt, 32), Buffer.from(hash, "hex"));
}
const findUserByEmail = (email) => [...users.values()].find((u) => u.email === normalizeEmail(email));
function describeDuration(ms) {
  const units = [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000], ["second", 1000]];
  const [unit, size] = units.find(([, size]) => ms >= size) ?? units.at(-1);
  const n = Math.round(ms / size);
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

const layout = (title, body, user) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} | Demo App</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f5f7;color:#1f2933;margin:0}
header{background:#fff;border-bottom:1px solid #e1e4e8;padding:12px 24px;display:flex;justify-content:space-between;align-items:center}
header form{display:inline}
main{max-width:640px;margin:32px auto;background:#fff;border:1px solid #e1e4e8;border-radius:8px;padding:24px 32px}
label{display:block;margin:12px 0 4px}
input{display:block;width:100%;box-sizing:border-box;padding:8px;border:1px solid #c4cad1;border-radius:4px;font-size:15px}
button{margin-top:16px;padding:8px 16px;border:0;border-radius:4px;background:#2563eb;color:#fff;font-size:15px;cursor:pointer}
td button,header button{margin:0;padding:4px 10px;font-size:13px;background:#e5e7eb;color:#1f2933}
table{width:100%;border-collapse:collapse;margin-top:8px}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #eef0f2}
[role=status]{background:#ecfdf3;border:1px solid #abefc6;padding:8px 12px;border-radius:4px}
[role=alert]{background:#fef3f2;border:1px solid #fecdca;padding:8px 12px;border-radius:4px}
</style></head><body><header><strong>Demo App</strong>${
  user ? `<span>Signed in as ${escape(user.email)} <form method="post" action="/sign-out"><button>Sign out</button></form></span>` : ""
}</header><main><h1>${escape(title)}</h1>${body}</main></body></html>`;

function send(res, status, html, headers = {}) {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(html);
}
function redirect(res, location, cookies = []) {
  res.writeHead(303, { location, "set-cookie": cookies });
  res.end();
}
const cookie = (name, value, maxAge) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
function readCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie ?? "").split(";").map((p) => p.trim().split("=")).filter(([k]) => k).map(([k, v]) => [k, decodeURIComponent(v ?? "")]),
  );
}
async function readBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw;
}
function startSession(userId, flash) {
  const sid = randomUUID();
  sessions.set(sid, userId);
  return [cookie("sid", sid, 86_400), ...(flash ? [cookie("flash", flash, 60)] : [])];
}
const flashBlock = (flash) => (flash ? `<p role="status">${escape(flash)}</p>` : "");
const clearFlash = cookie("flash", "", 0);

// ---------- invitations ----------
async function sendInvite(invite) {
  const token = randomBytes(32).toString("base64url");
  if (invite.tokenHash) inviteByToken.delete(invite.tokenHash); // a new link replaces the old one
  invite.tokenHash = sha256(token);
  invite.expiresAt = Date.now() + inviteTtlMs;
  inviteByToken.set(invite.tokenHash, invite.id);

  const team = teams.get(invite.teamId);
  const inviter = users.get(invite.invitedBy);
  const link = new URL("/invites/accept", appUrl);
  link.searchParams.set("token", token);
  const members = [...team.members.keys()].map((id) => users.get(id).name);
  await mailer.send({
    to: invite.email,
    subject: `${inviter.name} invited you to join ${team.name} on Demo App`,
    html: inviteEmail({ inviter, team, members, link: link.href, email: invite.email }),
  });
}

const inviteEmail = ({ inviter, team, members, link, email }) => `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e1e4e8;border-radius:8px">
<tr><td style="padding:28px 32px">
<p style="margin:0 0 8px;font-size:13px;color:#6b7280">Demo App</p>
<h1 style="margin:0 0 16px;font-size:22px">Join ${escape(team.name)} on Demo App</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:22px">${escape(inviter.name)} (${escape(inviter.email)}) invited you to join the <strong>${escape(team.name)}</strong> team.</p>
<p style="margin:0 0 24px"><a href="${escape(link)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-size:15px;font-weight:bold">Join ${escape(team.name)}</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#6b7280">Already on ${escape(team.name)}:</p>
<ul style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:22px">${members.map((m) => `<li>${escape(m)}</li>`).join("")}</ul>
<p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#6b7280">This invitation is for ${escape(email)} and expires in ${describeDuration(inviteTtlMs)}. If you weren't expecting it, you can ignore this email.</p>
<p style="margin:0;font-size:12px;line-height:18px;color:#6b7280;word-break:break-all">If the button doesn't work, paste this link into your browser: ${escape(link)}</p>
</td></tr></table></td></tr></table></body></html>`;

async function notifyInviter(invite, member) {
  const team = teams.get(invite.teamId);
  const inviter = users.get(invite.invitedBy);
  await mailer.send({
    to: inviter.email,
    subject: `${member.name} joined ${team.name}`,
    html: `<p>${escape(member.name)} (${escape(member.email)}) accepted your invitation and joined ${escape(team.name)}.</p>
<p><a href="${escape(new URL(`/teams/${team.id}`, appUrl).href)}">See the team</a></p>`,
  });
}

// Returns { invite } or { status, error } for a token from a link.
function checkInvite(token) {
  const inviteId = token ? inviteByToken.get(sha256(token)) : undefined;
  if (!inviteId) return { status: 404, error: "This invitation link isn't valid. It may have been replaced by a newer invitation." };
  const invite = invites.get(inviteId);
  const inviter = users.get(invite.invitedBy);
  if (invite.status === "revoked") return { status: 410, error: `This invitation was revoked. Ask ${inviter.name} for a new one.` };
  if (invite.status === "accepted") return { status: 410, error: "This invitation has already been used." };
  if (Date.now() > invite.expiresAt) return { status: 410, error: `This invitation has expired. Ask ${inviter.name} to send a new one.` };
  return { invite };
}

function acceptPage(invite, user, token, error = "") {
  const team = teams.get(invite.teamId);
  const inviter = users.get(invite.invitedBy);
  const intro = `<p>${escape(inviter.name)} invited <strong>${escape(invite.email)}</strong> to join ${escape(team.name)}.</p>
${error ? `<p role="alert">${escape(error)}</p>` : ""}`;
  const hidden = `<input type="hidden" name="token" value="${escape(token)}">`;
  if (user && user.email !== invite.email) {
    return [403, `${intro}<p role="alert">This invitation is for ${escape(invite.email)}. You're signed in as ${escape(user.email)}.</p>
<p>Sign out, then open the link again to join as ${escape(invite.email)}.</p>`];
  }
  if (user) {
    return [200, `${intro}<form method="post" action="/invites/accept">${hidden}<button>Join ${escape(team.name)}</button></form>`];
  }
  if (findUserByEmail(invite.email)) {
    return [200, `${intro}<p>You already have a Demo App account. Sign in to join.</p>
<form method="post" action="/invites/accept">${hidden}
<label>Email <input value="${escape(invite.email)}" readonly></label>
<label>Password <input name="password" type="password" autocomplete="current-password" required></label>
<button>Sign in and join</button></form>`];
  }
  return [200, `${intro}<p>Create your account to join.</p>
<form method="post" action="/invites/accept">${hidden}
<label>Email <input value="${escape(invite.email)}" readonly></label>
<label>Your name <input name="name" autocomplete="name" required></label>
<label>Password <input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
<button>Create account and join</button></form>`];
}

// ---------- pages ----------
const signUpForm = (error = "") => layout("Create your account", `${error ? `<p role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/sign-up">
<label>Your name <input name="name" autocomplete="name" required></label>
<label>Email <input name="email" type="email" autocomplete="username" required></label>
<label>Password <input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
<label>Team name <input name="team" required></label>
<button>Create account</button></form><p><a href="/sign-in">Sign in instead</a></p>`);

const signInForm = (error = "") => layout("Sign in", `${error ? `<p role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/sign-in">
<label>Email <input name="email" type="email" autocomplete="username" required></label>
<label>Password <input name="password" type="password" autocomplete="current-password" required></label>
<button>Sign in</button></form><p><a href="/sign-up">Create an account</a></p>`);

function teamPage(team, user, flash) {
  const role = team.members.get(user.id);
  const memberRows = [...team.members].map(([id, r]) => {
    const m = users.get(id);
    return `<tr><td>${escape(m.name)}</td><td>${escape(m.email)}</td><td>${r === "admin" ? "Admin" : "Member"}</td></tr>`;
  }).join("");
  let adminTools = "";
  if (role === "admin") {
    const pending = [...invites.values()].filter((i) => i.teamId === team.id && i.status === "pending");
    const pendingRows = pending.map((i) => `<tr><td>${escape(i.email)}</td>
<td>${Date.now() > i.expiresAt ? "Expired" : "Pending"}</td>
<td><form method="post" action="/teams/${team.id}/invites/${i.id}/resend"><button>Resend</button></form></td>
<td><form method="post" action="/teams/${team.id}/invites/${i.id}/revoke"><button>Revoke</button></form></td></tr>`).join("");
    adminTools = `<h2>Invite a teammate</h2>
<form method="post" action="/teams/${team.id}/invites">
<label>Email address <input name="email" type="email" required></label>
<button>Send invite</button></form>
<h2>Pending invitations</h2>
${pending.length ? `<table aria-label="Pending invitations"><thead><tr><th>Email</th><th>Status</th><th></th><th></th></tr></thead><tbody>${pendingRows}</tbody></table>` : "<p>No pending invitations.</p>"}`;
  }
  return layout(team.name, `${flashBlock(flash)}
<h2>Members</h2>
<table aria-label="Members"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>${memberRows}</tbody></table>
${adminTools}`, user);
}

function homePage(user, flash) {
  const mine = [...teams.values()].filter((t) => t.members.has(user.id));
  return layout("Your teams", `${flashBlock(flash)}<ul aria-label="Your teams">${mine.map((t) => `<li><a href="/teams/${t.id}">${escape(t.name)}</a></li>`).join("")}</ul>`, user);
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", appUrl);
  const cookies = readCookies(req);
  const user = users.get(sessions.get(cookies.sid));
  const flash = cookies.flash;
  const flashHeaders = flash ? { "set-cookie": [clearFlash] } : {};
  try {
    if (req.method === "POST" && url.pathname === "/test/mail-sender" && testHooks) {
      mailer.setSender(JSON.parse(await readBody(req)).inboxId);
      res.writeHead(204);
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/") {
      return user ? send(res, 200, homePage(user, flash), flashHeaders) : redirect(res, "/sign-in");
    }
    if (req.method === "GET" && url.pathname === "/sign-up") return send(res, 200, signUpForm());
    if (req.method === "POST" && url.pathname === "/sign-up") {
      const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
      if (findUserByEmail(form.email)) return send(res, 409, signUpForm("An account with that email already exists."));
      const newUser = { id: randomUUID(), name: form.name.trim(), email: normalizeEmail(form.email), passwordHash: hashPassword(form.password) };
      users.set(newUser.id, newUser);
      const team = { id: randomUUID(), name: form.team.trim(), members: new Map([[newUser.id, "admin"]]) };
      teams.set(team.id, team);
      return redirect(res, `/teams/${team.id}`, startSession(newUser.id));
    }
    if (req.method === "GET" && url.pathname === "/sign-in") return send(res, 200, signInForm());
    if (req.method === "POST" && url.pathname === "/sign-in") {
      const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
      const found = findUserByEmail(form.email);
      if (!found || !checkPassword(form.password, found.passwordHash)) return send(res, 401, signInForm("The email or password is incorrect."));
      return redirect(res, "/", startSession(found.id));
    }
    if (req.method === "POST" && url.pathname === "/sign-out") {
      sessions.delete(cookies.sid);
      return redirect(res, "/sign-in", [cookie("sid", "", 0)]);
    }

    const teamMatch = url.pathname.match(/^\/teams\/([\w-]+)(\/invites(?:\/([\w-]+)\/(resend|revoke))?)?$/);
    if (teamMatch) {
      if (!user) return redirect(res, "/sign-in");
      const team = teams.get(teamMatch[1]);
      if (!team || !team.members.has(user.id)) return send(res, 404, layout("Team not found", "<p>You're not a member of this team.</p>", user));
      if (req.method === "GET" && !teamMatch[2]) return send(res, 200, teamPage(team, user, flash), flashHeaders);
      if (req.method !== "POST" || team.members.get(user.id) !== "admin") return send(res, 403, layout("Not allowed", "<p>Only team admins can manage invitations.</p>", user));

      if (!teamMatch[3]) {
        const email = normalizeEmail(Object.fromEntries(new URLSearchParams(await readBody(req))).email);
        const existing = findUserByEmail(email);
        if (existing && team.members.has(existing.id)) return redirect(res, `/teams/${team.id}`, [cookie("flash", `${email} is already a member of ${team.name}.`, 60)]);
        // One pending invite per address and team: inviting again replaces the earlier link.
        let invite = [...invites.values()].find((i) => i.teamId === team.id && i.email === email && i.status === "pending");
        if (!invite) {
          invite = { id: randomUUID(), teamId: team.id, email, invitedBy: user.id, tokenHash: null, expiresAt: 0, status: "pending" };
          invites.set(invite.id, invite);
        }
        await sendInvite(invite);
        return redirect(res, `/teams/${team.id}`, [cookie("flash", `Invitation sent to ${email}.`, 60)]);
      }
      const invite = invites.get(teamMatch[3]);
      if (!invite || invite.teamId !== team.id || invite.status !== "pending") return send(res, 404, layout("Invitation not found", "", user));
      if (teamMatch[4] === "revoke") {
        invite.status = "revoked";
        return redirect(res, `/teams/${team.id}`, [cookie("flash", `Invitation to ${invite.email} revoked.`, 60)]);
      }
      await sendInvite(invite); // resend: new token, new expiry, old link stops working
      return redirect(res, `/teams/${team.id}`, [cookie("flash", `Invitation resent to ${invite.email}.`, 60)]);
    }

    if (url.pathname === "/invites/accept") {
      const form = req.method === "POST" ? Object.fromEntries(new URLSearchParams(await readBody(req))) : {};
      const token = req.method === "POST" ? form.token : url.searchParams.get("token");
      const { invite, status, error } = checkInvite(token);
      if (!invite) return send(res, status, layout("Invitation unavailable", `<p role="alert">${escape(error)}</p>`, user));
      if (req.method === "GET") {
        const [code, body] = acceptPage(invite, user, token);
        return send(res, code, layout(`Join ${teams.get(invite.teamId).name}`, body, user));
      }
      if (req.method !== "POST") return send(res, 405, "");

      let member = user;
      if (member && member.email !== invite.email) {
        const [code, body] = acceptPage(invite, member, token);
        return send(res, code, layout(`Join ${teams.get(invite.teamId).name}`, body, member));
      }
      if (!member) {
        const existing = findUserByEmail(invite.email);
        if (existing) {
          if (!checkPassword(form.password, existing.passwordHash)) {
            const [code, body] = acceptPage(invite, null, token, "The password is incorrect.");
            return send(res, code === 200 ? 401 : code, layout(`Join ${teams.get(invite.teamId).name}`, body));
          }
          member = existing;
        } else {
          member = { id: randomUUID(), name: String(form.name ?? "").trim(), email: invite.email, passwordHash: hashPassword(form.password) };
          users.set(member.id, member);
        }
      }
      const team = teams.get(invite.teamId);
      invite.status = "accepted"; // single use: the same link now returns "already been used"
      invite.acceptedBy = member.id;
      if (!team.members.has(member.id)) team.members.set(member.id, "member");
      await notifyInviter(invite, member).catch((err) => console.error("Could not notify the inviter", err));
      return redirect(res, `/teams/${team.id}`, startSession(member.id, `You joined ${team.name}.`));
    }

    return send(res, 404, layout("Not found", "", user));
  } catch (err) {
    console.error(err);
    return send(res, 500, layout("Something went wrong", `<p role="alert">${escape(err.message)}</p>`, user));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Demo App listening on ${appUrl.href} (invites expire after ${describeDuration(inviteTtlMs)})`);
});
