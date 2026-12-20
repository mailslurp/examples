const logic = self.MsdpLogic;
const $ = (id) => document.getElementById(id);
const MAX_RUNS = 5;

let state = null;
let announceTimer = null;

function send(type, payload) {
  return chrome.runtime.sendMessage({ type, ...(payload || {}) }).then((response) => {
    if (!response || !response.ok) {
      const error = new Error((response && response.error) || "Something went wrong.");
      error.status = response && response.status;
      throw error;
    }
    return response.result;
  });
}

function setMessage(text, isError) {
  $("message").textContent = text || "";
  $("message").className = isError ? "notice error" : "notice";
  $("message").hidden = !text;
}

// The check mark on the button shows the copy worked; this tells screen reader users too.
function announce(text) {
  $("announce").textContent = text;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    $("announce").textContent = "";
  }, 1800);
}

function show(section) {
  for (const id of ["signed-out", "pending", "signed-in"]) $(id).hidden = id !== section;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    return false;
  }
}

// Swaps an icon button to its check mark for a moment.
function flashDone(button) {
  button.classList.add("done");
  setTimeout(() => button.classList.remove("done"), 1500);
}

function openAppUrl(url) {
  return send("openAppUrl", { url }).then(() => window.close());
}

// "2m ago", "3h ago", then the date.
function shortTime(value) {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h ago`;
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// ---------- Signed out and signing in ----------

async function signIn(signup = false) {
  setMessage("");
  try {
    // Sign-in returns to this tab when it finishes. Reading the active tab's id needs no permission.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await send("startSignIn", { signup, returnTabId: tab ? tab.id : null });
    window.close();
  } catch (error) {
    setMessage(error.message, true);
  }
}

function renderSignedOut(text, isError) {
  show("signed-out");
  setMessage(text || "", isError);
}

function renderPending(pending) {
  if (pending.status) {
    const reason = {
      rejected: "The sign-in was rejected in MailSlurp.",
      expired: "The sign-in request expired. Try again.",
      failed: pending.error || "Signing in did not finish. Try again.",
    }[pending.status];
    send("cancelSignIn").catch(() => {});
    renderSignedOut(reason, true);
    return;
  }
  show("pending");
  setMessage("");
  $("pending-help").textContent = pending.signup
    ? "Finish signup in this Chrome profile. If you reach the dashboard, open approval below."
    : "Compare the code in MailSlurp. No typing needed.";
  $("pending-code").textContent = pending.verificationCode || "";
}

// ---------- Signed in ----------

function renderProfiles() {
  const select = $("profile");
  select.replaceChildren();
  const options = logic.profileOptions(state.profiles, state.localPart, state.targetCount);
  for (const option of options) {
    const element = document.createElement("option");
    element.value = option.localPart;
    element.textContent = option.label;
    select.appendChild(element);
  }
  select.value = state.localPart;
}

function renderPlan(plan) {
  const hasText = Boolean(plan && plan.text);
  $("plan").hidden = !hasText;
  if (!hasText) return;
  $("plan").className = plan.state === "upgrade" || plan.state === "disabled" ? "plan error" : "plan";
  $("plan-text").textContent = plan.text;
  $("plan-upgrade").hidden = !plan.upgradeUrl;
  $("plan-upgrade").onclick = (event) => {
    event.preventDefault();
    openAppUrl(plan.upgradeUrl);
  };
}

function renderWatch(watch) {
  const line = $("watch");
  if (!watch || watch.status === "run" || watch.address !== (state && state.address)) {
    line.hidden = true;
    return;
  }
  line.hidden = false;
  line.className = `status ${watch.status}`;
  if (watch.status === "waiting") {
    $("watch-text").textContent = watch.text ? `${watch.text}. Starting the preview` : "Waiting for your email";
  } else if (watch.status === "failed") {
    $("watch-text").textContent = watch.text || "MailSlurp could not preview the email.";
  } else {
    $("watch-text").textContent = "No email arrived in 15 minutes.";
  }
}

function screensLabel(run) {
  if (run.description.state === "failed") return "Failed";
  const total = Number(run.targetCount) || 0;
  const done = Math.min(Number(run.screenshotCount) || 0, total || Infinity);
  return total ? `${done}/${total}` : String(done);
}

// Older API versions omit thumbnails on the list. Fetch details only for visible rows
// with a capture, once per popup. Never persist a signed URL or put it in the tab address.
const thumbnails = new Map();
function attachThumbnail(row, run, subject) {
  const link = row.querySelector(".thumb");
  link.href = chrome.runtime.getURL(logic.privateViewerPath(run.runId));
  link.title = "View privately in the extension";
  link.setAttribute("aria-label", "View privately: " + subject);
  const image = link.querySelector("img");
  function showImage(url) {
    if (!url) return;
    image.onload = () => { image.hidden = false; };
    image.onerror = () => {
      image.hidden = true;
      if (url === run.thumbnailUrl) loadDetail();
    };
    image.src = url;
  }
  function loadDetail() {
    if (!thumbnails.has(run.runId)) {
      thumbnails.set(run.runId, send("previewImages", { runId: run.runId, thumbnailOnly: true })
        .then(result => result.thumbnail).catch(() => null));
    }
    thumbnails.get(run.runId).then(url => {
      if (!url) thumbnails.delete(run.runId);
      if (row.isConnected && url !== run.thumbnailUrl) showImage(url);
    });
  }
  if (run.thumbnailUrl) showImage(run.thumbnailUrl);
  else if (run.screenshotCount > 0) loadDetail();
}

function renderRuns(runs) {
  const body = $("runs-body");
  body.replaceChildren();
  const shown = (runs || []).slice(0, MAX_RUNS);
  $("runs").hidden = shown.length === 0;
  $("runs-empty").hidden = shown.length > 0;
  for (const run of shown) {
    const row = $("run-row").content.firstElementChild.cloneNode(true);
    row.dataset.runId = run.runId;
    const subject = run.subject || "No subject";
    attachThumbnail(row, run, subject);
    row.querySelector(".subject").textContent = subject;
    row.querySelector(".subject").title = subject;
    row.querySelector(".time").textContent = shortTime(run.createdAt);
    const screens = row.querySelector(".screens");
    screens.textContent = screensLabel(run);
    screens.className = `screens ${run.description.state}`;
    screens.title = run.description.text;
    row.querySelector(".open").addEventListener("click", () =>
      send("openResults", { runId: run.runId }).then(() => window.close()),
    );
    const share = row.querySelector(".share");
    share.addEventListener("click", async () => {
      share.disabled = true;
      try {
        const { shareUrl } = await send("createShareLink", { runId: run.runId });
        if (await copyText(shareUrl)) {
          flashDone(share);
          announce("Share link copied");
        } else {
          setMessage(`Share link: ${shareUrl}`);
        }
      } catch (error) {
        setMessage(error.message, true);
      } finally {
        share.disabled = false;
      }
    });
    body.appendChild(row);
  }
}

let refreshTimer = null;

// Keeps the screenshot counts moving while a preview renders and this popup is open.
async function refreshRuns() {
  clearTimeout(refreshTimer);
  const { runs } = await send("recentRuns");
  renderRuns(runs);
  if ((runs || []).slice(0, MAX_RUNS).some((run) => !run.description.done)) {
    refreshTimer = setTimeout(() => refreshRuns().catch(() => {}), 5000);
  }
}

function renderSignedIn() {
  show("signed-in");
  setMessage("");
  renderProfiles();
  $("address").textContent = state.address;
  renderPlan(state.plan);
  renderWatch(state.watch);
}

async function copyAddress() {
  const button = $("copy-address");
  if (await copyText(state.address)) {
    flashDone(button);
    announce("Address copied");
  } else {
    setMessage("Select the address and copy it.", true);
  }
  // Copying is the cue that an email is on its way: follow it in the background.
  try {
    await send("watchInBackground");
    renderWatch((await chrome.storage.session.get("watch")).watch);
  } catch (_) {
    // Following the email is a convenience; the table still shows it later.
  }
}

async function chooseProfile() {
  try {
    const localPart = logic.normalizeLocalPart($("profile").value);
    await chrome.storage.local.set({ localPart });
    await send("stopWatch");
    await load();
  } catch (error) {
    setMessage(error.message, true);
  }
}

function toggleInfo(event) {
  const button = event.currentTarget;
  const panel = $(button.getAttribute("aria-controls"));
  const open = button.getAttribute("aria-expanded") !== "true";
  button.setAttribute("aria-expanded", String(open));
  panel.hidden = !open;
}

async function load() {
  try {
    state = await send("getState", { fresh: true });
  } catch (error) {
    if (error.status === 401) {
      renderSignedOut(error.message, true);
    } else {
      setMessage(error.message, true);
    }
    return;
  }
  if (!state.supported) {
    show(null);
    setMessage(
      state.configMessage ||
        "This version of the extension is no longer supported. Update it from the Chrome Web Store.",
      true,
    );
    return;
  }
  if (!state.configured && state.pendingSignIn) {
    renderPending(state.pendingSignIn);
    return;
  }
  if (!state.configured) {
    renderSignedOut("");
    return;
  }
  renderSignedIn();
  try {
    await refreshRuns();
  } catch (error) {
    setMessage(error.message, true);
  }
}

function init() {
  $("open-settings").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
    window.close();
  });
  $("sign-in").addEventListener("click", () => signIn());
  $("sign-up").addEventListener("click", (event) => {
    event.preventDefault();
    signIn(true);
  });
  $("pending-open").addEventListener("click", () => send("openSignInPage").then(() => window.close()));
  $("pending-cancel").addEventListener("click", () => send("cancelSignIn").then(load));
  $("copy-address").addEventListener("click", copyAddress);
  $("profile").addEventListener("change", chooseProfile);
  for (const button of document.querySelectorAll(".info-toggle")) button.addEventListener("click", toggleInfo);
  chrome.storage.onChanged.addListener((changes, area) => {
    // Sign-in finishes in the background; update if this popup is still open when it does.
    if (area === "session" && changes.pendingSignIn && changes.pendingSignIn.newValue) load();
    if (area === "session" && changes.watch && state) {
      const watch = changes.watch.newValue;
      renderWatch(watch);
      if (watch && watch.status === "run") refreshRuns().catch(() => {});
    }
    const added = (change) => Boolean(change && change.newValue);
    if (area === "local" && (added(changes.installationKey) || added(changes.apiKey))) load();
  });
  load();
}

init();
