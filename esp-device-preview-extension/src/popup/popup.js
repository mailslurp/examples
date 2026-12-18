const logic = self.MsdpLogic;

function send(type, payload) {
  return chrome.runtime.sendMessage({ type, ...(payload || {}) }).then((response) => {
    if (!response || !response.ok) {
      throw new Error((response && response.error) || "Something went wrong.");
    }
    return response.result;
  });
}

const $ = (id) => document.getElementById(id);

function setMessage(text, isError) {
  $("message").textContent = text;
  $("message").className = isError ? "error" : "muted";
  $("message").hidden = !text;
}

function formatTime(value) {
  const time = new Date(value);
  return Number.isNaN(time.getTime())
    ? ""
    : time.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

async function copy(button, text) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch (_) {
    button.textContent = "Copy failed";
  }
  setTimeout(() => {
    button.textContent = button.dataset.label;
  }, 1500);
}

function openOptions(event) {
  if (event) event.preventDefault();
  chrome.runtime.openOptionsPage();
  window.close();
}

async function showLatest() {
  const { run } = await send("latestRun");
  if (!run) {
    $("latest-section").hidden = false;
    $("latest-subject").textContent = "No previews from this address in the last 7 days.";
    $("latest-status").textContent = "";
    $("open-latest").hidden = true;
    $("share-latest").hidden = true;
    return;
  }
  $("latest-section").hidden = false;
  $("latest-subject").textContent = run.subject || "No subject";
  $("latest-status").textContent = `${run.description.text}. ${formatTime(run.createdAt)}`;
  $("open-latest").onclick = () => {
    send("openResults", { runId: run.runId }).then(() => window.close());
  };
  $("share-latest").dataset.label = "Copy share link";
  $("share-latest").onclick = async () => {
    $("share-latest").textContent = "Creating...";
    try {
      const { shareUrl } = await send("createShareLink", { runId: run.runId });
      await copy($("share-latest"), shareUrl);
    } catch (error) {
      $("share-latest").textContent = "Copy share link";
      setMessage(error.message, true);
    }
  };
}

async function init() {
  $("open-options").addEventListener("click", openOptions);
  $("open-options-setup").addEventListener("click", openOptions);
  $("copy-address").dataset.label = "Copy";

  let state;
  try {
    state = await send("getState");
  } catch (error) {
    setMessage(error.message, true);
    return;
  }
  if (!state.configured) {
    setMessage("");
    $("setup").hidden = false;
    return;
  }
  setMessage("");
  $("address-section").hidden = false;
  $("address").textContent = state.address;
  $("copy-address").addEventListener("click", () => copy($("copy-address"), state.address));

  try {
    await showLatest();
  } catch (error) {
    setMessage(error.message, true);
  }
}

init();
