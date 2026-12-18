const logic = self.MsdpLogic;
const $ = (id) => document.getElementById(id);

let savedKey = "";
let fullDomain = "";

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
  $(id).textContent = text || "";
  $(id).className = isError ? "hint error" : "hint";
}

function updateAddressPreview() {
  if (!fullDomain) {
    $("address-preview").textContent = "";
    return;
  }
  try {
    const address = logic.buildPreviewAddress($("local-part").value, fullDomain);
    setText("address-preview", `Your preview address: ${address}`);
  } catch (error) {
    setText("address-preview", error.message, true);
  }
}

function showProfiles(profiles) {
  const list = $("profiles");
  list.replaceChildren();
  const seen = new Set();
  for (const profile of [{ localPart: logic.DEFAULT_LOCAL_PART, displayName: "Default clients" }, ...(profiles || [])]) {
    if (!profile.localPart || seen.has(profile.localPart)) continue;
    seen.add(profile.localPart);
    const option = document.createElement("option");
    option.value = profile.localPart;
    option.label = profile.targetCount
      ? `${profile.displayName} (${profile.targetCount} clients)`
      : profile.displayName;
    list.appendChild(option);
  }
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
  $("plan").className = plan.state === "upgrade" || plan.state === "disabled" ? "hint error" : "hint";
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
    fullDomain = "";
    updateAddressPreview();
    const pending = state.pendingSignIn;
    if (pending && !pending.status) {
      showAccount("account-pending");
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
      ? `Signed in as ${state.accountEmail || "your MailSlurp account"}.`
      : `Connected with an API key${state.accountEmail ? ` for ${state.accountEmail}` : ""}.`;
  $("sign-out").textContent = state.authType === "installation" ? "Sign out" : "Disconnect";
  showPlan(state.plan);
  fullDomain = logic.domainFromAddress(state.address);
  showProfiles(state.profiles);
  updateAddressPreview();
}

async function signIn() {
  setText("account-status", "Opening MailSlurp...");
  try {
    const current = await chrome.tabs.getCurrent();
    await send("startSignIn", { returnTabId: current && current.id });
  } catch (error) {
    setText("account-status", error.message, true);
  }
}

async function signOut() {
  await send("signOut");
  savedKey = "";
  $("saved-key").textContent = "";
  await loadAccount();
  setText("account-status", "Signed out of this browser.");
}

async function testConnection() {
  const apiKey = $("api-key").value.trim() || savedKey;
  if (!apiKey) {
    setText("key-status", "Paste your MailSlurp API key first.", true);
    return false;
  }
  setText("key-status", "Checking your MailSlurp account...");
  try {
    const result = await send("testConnection", { apiKey, localPart: $("local-part").value });
    setText("key-status", `Connected. Send emails to ${result.address} to preview them on devices.`);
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

async function saveSettings(event) {
  event.preventDefault();
  let localPart;
  try {
    localPart = logic.normalizeLocalPart($("local-part").value);
  } catch (error) {
    setText("status", error.message, true);
    return;
  }
  await chrome.storage.local.set({
    localPart,
    openResults: $("open-results").checked,
    keepOtherRecipients: $("keep-others").checked,
  });
  $("local-part").value = localPart;
  updateAddressPreview();
  setText("status", "Saved.");
}

async function init() {
  const stored = await chrome.storage.local.get(Object.keys(logic.DEFAULT_SETTINGS));
  const settings = { ...logic.DEFAULT_SETTINGS, ...stored };
  savedKey = settings.apiKey || "";
  $("local-part").value = settings.localPart || logic.DEFAULT_LOCAL_PART;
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

  $("sign-in").addEventListener("click", signIn);
  $("pending-open").addEventListener("click", () => send("openSignInPage"));
  $("pending-cancel").addEventListener("click", () => send("cancelSignIn").then(loadAccount));
  $("sign-out").addEventListener("click", signOut);
  $("key-form").addEventListener("submit", saveKey);
  $("test").addEventListener("click", testConnection);
  $("clear").addEventListener("click", clearKey);
  $("settings-form").addEventListener("submit", saveSettings);
  $("local-part").addEventListener("input", updateAddressPreview);
  chrome.storage.onChanged.addListener((changes, area) => {
    // A removed request needs no reload: cancelling clears it after its reason is shown.
    if (area === "session" && changes.pendingSignIn && changes.pendingSignIn.newValue) loadAccount();
    if (area === "local" && changes.installationKey && changes.installationKey.newValue) loadAccount();
  });
  await loadAccount();
}

init();
