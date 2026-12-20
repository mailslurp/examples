const logic = self.MsdpLogic;
const $ = (id) => document.getElementById(id);

let savedKey = "";
let statusTimer = null;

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

function setText(id, text, isError) {
  const element = $(id);
  element.textContent = text || "";
  element.classList.toggle("error", Boolean(isError));
}

function showAccount(section) {
  for (const id of ["account-signed-out", "account-pending", "account-signed-in"]) {
    $(id).hidden = id !== section;
  }
}

function showPlan(plan) {
  const hasText = Boolean(plan && plan.text);
  $("plan").hidden = !hasText;
  if (!hasText) return;
  $("plan").className = plan.state === "upgrade" || plan.state === "disabled" ? "sub error" : "sub";
  $("plan-text").textContent = plan.text;
  $("plan-upgrade").hidden = !plan.upgradeUrl;
  if (plan.upgradeUrl) $("plan-upgrade").href = plan.upgradeUrl;
}

async function loadAccount() {
  let state;
  try {
    state = await send("getState", { fresh: true });
  } catch (error) {
    showAccount("account-signed-out");
    setText("account-status", error.message, true);
    return;
  }
  setText("account-status", "");
  if (!state.supported) {
    setText(
      "account-status",
      state.configMessage || "This version of the extension is no longer supported. Update it from the Chrome Web Store.",
      true,
    );
  }
  if (!state.configured) {
    const pending = state.pendingSignIn;
    if (pending && !pending.status) {
      showAccount("account-pending");
      $("pending-help").textContent = pending.signup
        ? "Finish signup in this Chrome profile. If you reach the dashboard, open approval below."
        : "Compare the code in MailSlurp. No typing needed.";
      $("pending-code").textContent = pending.verificationCode || "";
      return;
    }
    showAccount("account-signed-out");
    if (pending && pending.status) {
      const reason = {
        rejected: "The sign-in was rejected in MailSlurp.",
        expired: "The sign-in request expired. Try again.",
        failed: pending.error || "Signing in did not finish. Try again.",
      }[pending.status];
      setText("account-status", reason, true);
      send("cancelSignIn").catch(() => {});
    }
    return;
  }
  showAccount("account-signed-in");
  $("account-text").textContent =
    state.authType === "installation"
      ? state.accountEmail || "Signed in"
      : `API key${state.accountEmail ? ` for ${state.accountEmail}` : ""}`;
  $("sign-out").textContent = state.authType === "installation" ? "Sign out" : "Disconnect";
  showPlan(state.plan);
}

async function signIn(signup = false) {
  setText("account-status", "Opening MailSlurp...");
  try {
    const current = await chrome.tabs.getCurrent();
    await send("startSignIn", { signup, returnTabId: current && current.id });
  } catch (error) {
    setText("account-status", error.message, true);
  }
}

async function signOut() {
  const result = await send("signOut");
  savedKey = "";
  $("saved-key").textContent = "";
  await loadAccount();
  setText("account-status", "");
  // A sign-in the API could not revoke (older API, offline) is still listed in MailSlurp.
  if (result.hadInstallation && !result.revoked) {
    $("account-status").replaceChildren(
      "Signed out here. To revoke the sign-in too, open ",
      Object.assign(document.createElement("a"), {
        href: logic.EXTENSIONS_SETTINGS_URL,
        target: "_blank",
        rel: "noopener",
        textContent: "Extensions in MailSlurp",
      }),
      ".",
    );
  }
}

async function testConnection() {
  const apiKey = $("api-key").value.trim() || savedKey;
  if (!apiKey) {
    setText("key-status", "Paste your MailSlurp API key first.", true);
    return false;
  }
  setText("key-status", "Checking your MailSlurp account...");
  try {
    const { localPart } = await chrome.storage.local.get("localPart");
    const result = await send("testConnection", { apiKey, localPart });
    setText("key-status", `Connected: ${result.address}`);
    return true;
  } catch (error) {
    setText("key-status", error.message, true);
    return false;
  }
}

async function saveKey(event) {
  event.preventDefault();
  const typedKey = $("api-key").value.trim();
  if (!typedKey) {
    setText("key-status", "Paste your MailSlurp API key first.", true);
    return;
  }
  await chrome.storage.local.set({ apiKey: typedKey });
  savedKey = typedKey;
  $("api-key").value = "";
  $("saved-key").textContent = `Saved key: ${logic.maskApiKey(savedKey)}.`;
  if (await testConnection()) await loadAccount();
}

async function clearKey() {
  await chrome.storage.local.remove("apiKey");
  savedKey = "";
  $("api-key").value = "";
  $("saved-key").textContent = "";
  setText("key-status", "Removed the API key from this browser.");
  await loadAccount();
}

// Switches save as soon as they change.
async function saveSettings() {
  await chrome.storage.local.set({
    openResults: $("open-results").checked,
    keepOtherRecipients: $("keep-others").checked,
  });
  setText("status", "Saved");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => setText("status", ""), 1500);
}

async function init() {
  const stored = await chrome.storage.local.get(Object.keys(logic.DEFAULT_SETTINGS));
  const settings = { ...logic.DEFAULT_SETTINGS, ...stored };
  savedKey = settings.apiKey || "";
  $("open-results").checked = settings.openResults !== false;
  $("keep-others").checked = Boolean(settings.keepOtherRecipients);
  if (savedKey) {
    $("saved-key").textContent = `Saved key: ${logic.maskApiKey(savedKey)}.`;
    $("api-key").placeholder = "Paste a new key to replace the saved one";
    $("api-key-section").open = true;
  }
  if (location.hash === "#api-key") {
    $("api-key-section").open = true;
    $("api-key").focus();
  }

  $("sign-in").addEventListener("click", () => signIn());
  $("sign-up").addEventListener("click", event => {
    event.preventDefault();
    signIn(true);
  });
  $("pending-open").addEventListener("click", () => send("openSignInPage"));
  $("pending-cancel").addEventListener("click", () => send("cancelSignIn").then(loadAccount));
  $("sign-out").addEventListener("click", signOut);
  $("key-form").addEventListener("submit", saveKey);
  $("test").addEventListener("click", testConnection);
  $("clear").addEventListener("click", clearKey);
  $("open-results").addEventListener("change", saveSettings);
  $("keep-others").addEventListener("change", saveSettings);
  chrome.storage.onChanged.addListener((changes, area) => {
    // A removed request needs no reload: cancelling clears it after its reason is shown.
    if (area === "session" && changes.pendingSignIn && changes.pendingSignIn.newValue) loadAccount();
    if (area === "local" && changes.installationKey && changes.installationKey.newValue) loadAccount();
  });
  await loadAccount();
}

init();
