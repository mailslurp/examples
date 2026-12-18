const logic = self.MsdpLogic;
const $ = (id) => document.getElementById(id);
// The tab to insert into: the tab the popup was opened on. Tests open the popup in its own tab and
// name the target with ?tabId=.
const targetTabParam = Number(new URLSearchParams(location.search).get("tabId")) || null;

let state = null;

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
  $("message").className = isError ? "error" : "muted";
  $("message").hidden = !text;
}

function show(section) {
  for (const id of ["signed-out", "pending", "signed-in"]) $(id).hidden = id !== section;
  $("use-api-key").hidden = section !== "signed-out";
  $("sign-out").hidden = section !== "signed-in";
}

function formatTime(value) {
  const time = new Date(value);
  return Number.isNaN(time.getTime())
    ? ""
    : time.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    return false;
  }
}

async function copyWithButton(button, text) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.textContent = (await copyText(text)) ? "Copied" : "Copy failed";
  setTimeout(() => {
    button.textContent = label;
  }, 1500);
}

async function activeTabId() {
  if (targetTabParam) return targetTabParam;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ? tab.id : null;
}

function openAppUrl(url) {
  return send("openAppUrl", { url }).then(() => window.close());
}

// ---------- Signed out and signing in ----------

async function signIn() {
  setMessage("Opening MailSlurp...");
  try {
    await send("startSignIn", { returnTabId: await activeTabId() });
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
  $("pending-code").textContent = pending.verificationCode || "";
}

// ---------- Signed in ----------

function renderPlan(plan) {
  const hasText = Boolean(plan && plan.text);
  $("plan").hidden = !hasText;
  if (!hasText) return;
  $("plan").className = plan.state === "upgrade" || plan.state === "disabled" ? "small error" : "small";
  $("plan-text").textContent = plan.text;
  $("plan-upgrade").hidden = !plan.upgradeUrl;
  $("plan-upgrade").onclick = (event) => {
    event.preventDefault();
    openAppUrl(plan.upgradeUrl);
  };
}

function renderWatch(watch) {
  const section = $("watch-section");
  if (!watch || watch.status === "run" || watch.address !== (state && state.address)) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  $("watch-stop").hidden = watch.status !== "waiting";
  $("watch-text").className = watch.status === "failed" ? "small error" : "small";
  if (watch.status === "waiting") {
    $("watch-text").textContent = watch.text
      ? `${watch.text}. Starting the preview...`
      : "Waiting for your email to arrive. The results open in a new tab when the preview starts.";
  } else if (watch.status === "failed") {
    $("watch-text").textContent = watch.text || "MailSlurp could not preview the email.";
  } else {
    $("watch-text").textContent = "No email reached your preview address in 15 minutes.";
  }
}

async function renderLatest() {
  const { run } = await send("latestRun");
  $("latest-section").hidden = false;
  if (!run) {
    $("latest-subject").textContent = "No previews from this address in the last 7 days.";
    $("latest-status").textContent = "";
    $("open-latest").hidden = true;
    $("share-latest").hidden = true;
    return;
  }
  $("latest-subject").textContent = run.subject || "No subject";
  $("latest-status").textContent = `${run.description.text}. ${formatTime(run.createdAt)}`;
  $("open-latest").hidden = false;
  $("share-latest").hidden = false;
  $("open-latest").onclick = () => send("openResults", { runId: run.runId }).then(() => window.close());
  $("share-latest").onclick = async () => {
    const button = $("share-latest");
    button.dataset.label = "Copy share link";
    button.textContent = "Creating...";
    try {
      const { shareUrl } = await send("createShareLink", { runId: run.runId });
      await copyWithButton(button, shareUrl);
    } catch (error) {
      button.textContent = "Copy share link";
      setMessage(error.message, true);
    }
  };
}

function insertMessage(result, copied) {
  const target = result && result.label ? `"${result.label}"` : "the recipient field";
  switch (result && result.status) {
    case "inserted":
      return { text: `Added your preview address to ${target}. Send the email when you are ready.` };
    case "already":
      return { text: `Your preview address is already in ${target}.` };
    case "not-confirmed":
      return { text: `Typed your preview address into ${target}. Check that it shows as a recipient, then send.` };
    case "not-found":
      return {
        text: copied
          ? "No recipient field found, so the address is copied. Paste it into the recipient field."
          : "No recipient field found. Copy the address and paste it into the recipient field.",
      };
    default:
      return {
        text: copied
          ? "Extensions cannot change this page, so the address is copied. Paste it into the recipient field."
          : "Extensions cannot change this page. Copy the address and paste it into the recipient field.",
      };
  }
}

// Runs only when the user clicks: activeTab gives the extension this one tab until it navigates.
async function insertIntoPage() {
  const status = $("insert-status");
  status.hidden = false;
  status.className = "small muted";
  status.textContent = "Looking for the recipient field...";
  let result = null;
  try {
    const tabId = await activeTabId();
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["src/shared/logic.js", "src/content/insert.js"],
    });
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (address, keepOthers) => self.MsdpInsert.insert(address, { keepOthers }),
      args: [state.address, Boolean(state.keepOtherRecipients)],
    });
    result = injection && injection.result;
  } catch (_) {
    result = { status: "blocked" };
  }
  const found = result && ["inserted", "already", "not-confirmed"].includes(result.status);
  const copied = found ? false : await copyText(state.address);
  status.className = found ? "small" : "small muted";
  status.textContent = insertMessage(result, copied).text;
  try {
    await send("watchInBackground");
    renderWatch((await chrome.storage.session.get("watch")).watch);
  } catch (_) {
    // Following the email is a convenience; the latest preview still shows here later.
  }
}

function renderSignedIn() {
  show("signed-in");
  setMessage("");
  $("account").textContent =
    state.authType === "installation"
      ? `Signed in as ${state.accountEmail || "your MailSlurp account"}`
      : `Connected with an API key${state.accountEmail ? ` for ${state.accountEmail}` : ""}`;
  renderPlan(state.plan);
  $("address").textContent = state.address;
  renderWatch(state.watch);
}

async function signOut(event) {
  event.preventDefault();
  try {
    await send("signOut");
    state = null;
    renderSignedOut("Signed out of this browser. To revoke the extension's access too, open Extensions in your MailSlurp settings.");
  } catch (error) {
    setMessage(error.message, true);
  }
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
    await renderLatest();
  } catch (error) {
    setMessage(error.message, true);
  }
}

function init() {
  $("sign-in").addEventListener("click", signIn);
  $("sign-up").addEventListener("click", (event) => {
    event.preventDefault();
    openAppUrl(logic.SIGNUP_URL);
  });
  $("pending-open").addEventListener("click", () => send("openSignInPage").then(() => window.close()));
  $("pending-cancel").addEventListener("click", () => send("cancelSignIn").then(load));
  $("copy-address").addEventListener("click", () => copyWithButton($("copy-address"), state.address));
  $("insert").addEventListener("click", insertIntoPage);
  $("watch-stop").addEventListener("click", () => send("stopWatch").then(() => renderWatch(null)));
  $("sign-out").addEventListener("click", signOut);
  $("open-options").addEventListener("click", (event) => {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
    window.close();
  });
  $("use-api-key").addEventListener("click", (event) => {
    event.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL("src/options/options.html#api-key") });
    window.close();
  });
  // Sign-in finishes in the background; update if this popup is still open when it does.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.pendingSignIn && changes.pendingSignIn.newValue) load();
    if (area === "session" && changes.watch && state) {
      const watch = changes.watch.newValue;
      renderWatch(watch);
      if (watch && watch.status === "run") renderLatest().catch(() => {});
    }
    // A new credential (sign-in finished elsewhere). Signing out here renders itself.
    const added = (change) => Boolean(change && change.newValue);
    if (area === "local" && (added(changes.installationKey) || added(changes.apiKey))) load();
  });
  load();
}

init();
