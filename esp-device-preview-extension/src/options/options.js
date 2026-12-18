const logic = self.MsdpLogic;
const $ = (id) => document.getElementById(id);

let savedKey = "";
let fullDomain = "";

function setStatus(text, isError) {
  $("status").textContent = text;
  $("status").className = isError ? "hint error" : "hint";
}

function updateAddressPreview() {
  if (!fullDomain) {
    $("address-preview").textContent = "";
    return;
  }
  try {
    const address = logic.buildPreviewAddress($("local-part").value, fullDomain);
    $("address-preview").textContent = `Your preview address: ${address}`;
    $("address-preview").className = "hint";
  } catch (error) {
    $("address-preview").textContent = error.message;
    $("address-preview").className = "hint error";
  }
}

function showProfiles(profiles) {
  const list = $("profiles");
  list.replaceChildren();
  const all = document.createElement("option");
  all.value = logic.DEFAULT_LOCAL_PART;
  all.label = "Default clients";
  list.appendChild(all);
  for (const profile of profiles || []) {
    const option = document.createElement("option");
    option.value = profile.localPart;
    option.label = profile.targetCount
      ? `${profile.displayName} (${profile.targetCount} clients)`
      : profile.displayName;
    list.appendChild(option);
  }
}

function send(type, payload) {
  return chrome.runtime.sendMessage({ type, ...(payload || {}) }).then((response) => {
    if (!response || !response.ok) {
      throw new Error((response && response.error) || "Something went wrong.");
    }
    return response.result;
  });
}

async function testConnection() {
  const apiKey = $("api-key").value.trim() || savedKey;
  if (!apiKey) {
    setStatus("Paste your MailSlurp API key first.", true);
    return false;
  }
  setStatus("Checking your MailSlurp account...");
  try {
    const result = await send("testConnection", { apiKey, localPart: $("local-part").value });
    fullDomain = result.fullDomain;
    showProfiles(result.profiles);
    updateAddressPreview();
    setStatus(`Connected. Send test emails to ${result.address} to preview them on devices.`);
    return true;
  } catch (error) {
    setStatus(error.message, true);
    return false;
  }
}

async function save(event) {
  event.preventDefault();
  let localPart;
  try {
    localPart = logic.normalizeLocalPart($("local-part").value);
  } catch (error) {
    setStatus(error.message, true);
    return;
  }
  const typedKey = $("api-key").value.trim();
  const settings = {
    localPart,
    openResults: $("open-results").checked,
    keepOtherRecipients: $("keep-others").checked,
  };
  if (typedKey) settings.apiKey = typedKey;
  await chrome.storage.local.set(settings);
  if (typedKey) {
    savedKey = typedKey;
    $("api-key").value = "";
    $("saved-key").textContent = `Saved key: ${logic.maskApiKey(savedKey)}.`;
  }
  $("local-part").value = localPart;
  setStatus("Saved.");
  if (savedKey) await testConnection();
}

async function clearKey() {
  await chrome.storage.local.remove("apiKey");
  savedKey = "";
  fullDomain = "";
  $("api-key").value = "";
  $("saved-key").textContent = "";
  updateAddressPreview();
  setStatus("Removed the API key from this browser.");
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
    testConnection();
  }
  $("form").addEventListener("submit", save);
  $("test").addEventListener("click", testConnection);
  $("clear").addEventListener("click", clearKey);
  $("local-part").addEventListener("input", updateAddressPreview);
}

init();
