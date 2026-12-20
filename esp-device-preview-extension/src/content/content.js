// Adds "Preview on devices" next to Mailchimp's and Klaviyo's own test-send controls, fills the
// MailSlurp preview address into the test dialog, then follows the preview run.
(function () {
  const logic = self.MsdpLogic;
  const adapters = self.MsdpAdapters;
  const esp = logic.detectEsp(location.href);
  if (!esp || window.__msdpLoaded) return;
  window.__msdpLoaded = true;

  const OWN = adapters.OWN_ATTRIBUTE;
  const WATCH_LIMIT_MS = 15 * 60 * 1000;
  const FOLLOW_LIMIT_MS = 10 * 60 * 1000;
  const MAX_HEADER_CONTROLS = 2;

  let cachedState = null;
  let activeWatch = null;
  let scanTimer = null;

  function send(type, payload) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, ...(payload || {}) }, (response) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          reject(new Error("The extension was updated or restarted. Reload this page to keep using it."));
        } else if (!response || !response.ok) {
          const error = new Error((response && response.error) || "Something went wrong.");
          error.status = response && response.status;
          reject(error);
        } else {
          resolve(response.result);
        }
      });
    });
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitFor(find, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = find();
      if (found) return found;
      await sleep(150);
    }
    return null;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      return false;
    }
  }

  // A page's Content Security Policy can block the icon; the label still says what the button does.
  function hideIfBroken(img) {
    if (img) img.addEventListener("error", () => img.remove(), { once: true });
  }

  // ---------- Status panel (bottom right, isolated in a shadow root) ----------

  const PANEL_STYLE = `
    :host { all: initial; }
    .panel { position: fixed; right: 20px; bottom: 20px; z-index: 2147483646; width: 340px;
      box-sizing: border-box; padding: 14px 16px; background: #fff; color: #0f172a;
      border: 1px solid #cbd5e1; border-radius: 8px; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16);
      font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-weight: 600; }
    .head img { width: 18px; height: 18px; }
    .head span { flex: 1; }
    .close { border: 0; background: none; color: #64748b; font-size: 18px; line-height: 1; cursor: pointer; padding: 0 2px; }
    .text { margin: 0; }
    .text.error { color: #b91c1c; }
    .note { margin: 8px 0 0; color: #475569; font-size: 12px; }
    .note.error { color: #b91c1c; }
    .address { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
    .address code { flex: 1; min-width: 0; overflow-wrap: anywhere; padding: 4px 6px; background: #f1f5f9;
      border-radius: 4px; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; user-select: all; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .actions button, .address button { border: 1px solid #cbd5e1; background: #fff; color: #0f172a;
      border-radius: 6px; padding: 4px 10px; font: inherit; cursor: pointer; }
    .actions button.primary { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .actions button.primary:hover { background: #4338ca; border-color: #4338ca; }
    .actions button:hover, .address button:hover { border-color: #64748b; }
  `;

  const panel = (() => {
    let host = null;
    let body = null;

    function ensure() {
      if (host && host.isConnected) return;
      host = document.createElement("div");
      host.setAttribute(OWN, "panel");
      const shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = `<style>${PANEL_STYLE}</style>
        <div class="panel" role="status" aria-live="polite">
          <div class="head"><img alt="" src="${chrome.runtime.getURL("icons/icon-32.png")}"><span>MailSlurp Email Preview</span>
            <button class="close" type="button" aria-label="Close">&times;</button></div>
          <div class="body"></div>
        </div>`;
      body = shadow.querySelector(".body");
      hideIfBroken(shadow.querySelector("img"));
      shadow.querySelector(".close").addEventListener("click", () => {
        if (activeWatch) activeWatch.cancelled = true;
        host.remove();
      });
      document.body.appendChild(host);
    }

    function show({ text, error, address, actions, note }) {
      ensure();
      body.replaceChildren();
      const paragraph = document.createElement("p");
      paragraph.className = error ? "text error" : "text";
      paragraph.textContent = text;
      body.appendChild(paragraph);
      if (note && note.text) {
        const line = document.createElement("p");
        line.className = note.error ? "note error" : "note";
        line.textContent = note.text;
        body.appendChild(line);
      }
      if (address) {
        const row = document.createElement("div");
        row.className = "address";
        const code = document.createElement("code");
        code.textContent = address;
        const copy = document.createElement("button");
        copy.type = "button";
        copy.textContent = "Copy";
        copy.addEventListener("click", async () => {
          copy.textContent = (await copyText(address)) ? "Copied" : "Select and copy";
        });
        row.append(code, copy);
        body.appendChild(row);
      }
      if (actions && actions.length) {
        const row = document.createElement("div");
        row.className = "actions";
        for (const action of actions) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = action.label;
          if (action.primary) button.className = "primary";
          button.addEventListener("click", action.onClick);
          row.appendChild(button);
        }
        body.appendChild(row);
      }
    }

    return { show };
  })();

  function signInAction(label, signup = false) {
    return {
      label: label || "Sign in with MailSlurp",
      primary: !signup,
      onClick: () => {
        panel.show({ text: signup
          ? "Finish signup, then open the extension to approve the connection."
          : "Approve in the MailSlurp tab, then click Preview on devices again." });
        send("startSignIn", { signup }).catch((error) => showError(error));
      },
    };
  }

  function appLinkAction(label, url) {
    return { label, onClick: () => send("openAppUrl", { url }).catch(() => {}) };
  }

  // A one-line note about free previews or an upgrade, from the plan in the bootstrap.
  function planNote(plan) {
    if (!plan || !plan.text) return null;
    return { text: plan.text, error: plan.state === "upgrade" || plan.state === "disabled" };
  }

  function planActions(plan) {
    return plan && plan.state === "upgrade" && plan.upgradeUrl ? [appLinkAction("Upgrade", plan.upgradeUrl)] : [];
  }

  function showError(error, address) {
    const needsSignIn = error && error.status === 401;
    panel.show({
      text: (error && error.message) || "Something went wrong.",
      error: true,
      address,
      actions: needsSignIn ? [signInAction("Sign in again")] : [],
    });
  }

  // ---------- The preview flow ----------

  async function startPreview(trigger) {
    if (activeWatch && !activeWatch.cancelled) activeWatch.cancelled = true;
    const watchState = { cancelled: false, sent: false };
    activeWatch = watchState;

    panel.show({ text: "Getting your MailSlurp preview address..." });
    let watch;
    try {
      watch = await send("startWatch");
    } catch (error) {
      showError(error, cachedState && cachedState.address);
      return;
    }
    if (!watch.configured) {
      panel.show({
        text: "Sign in to MailSlurp to preview this email on real devices.",
        actions: [signInAction(), signInAction("Create a free account", true)],
      });
      return;
    }
    cachedState = { configured: true, address: watch.address };

    let input = trigger.input || adapters.findRecipientInput(esp, document);
    if (!input && trigger.nativeButton && trigger.nativeButton.isConnected) {
      trigger.nativeButton.click();
      input = await waitFor(() => adapters.findRecipientInput(esp, document), 6000);
    }

    let filled = false;
    if (input) {
      try {
        filled = await adapters.fillRecipient(input, watch.address, watch.keepOtherRecipients, esp);
      } catch (_) {
        filled = false;
      }
    }
    if (filled) {
      const container = adapters.containerOf(input);
      const onClick = (event) => {
        if (adapters.isSendClick(event, container)) {
          watchState.sent = true;
          document.removeEventListener("click", onClick, true);
          if (!watchState.run) panel.show({ text: "Test sent. Waiting for it to arrive..." });
        }
      };
      document.addEventListener("click", onClick, true);
      panel.show({
        text: "Preview address added. Send the test.",
        address: watch.address,
        note: planNote(watch.plan),
        actions: planActions(watch.plan),
      });
    } else {
      const copied = await copyText(watch.address);
      panel.show({
        text: `${copied ? "Address copied." : "Copy this address."} Paste it into the ${logic.espName(esp)} test recipients and send the test.`,
        address: watch.address,
        note: planNote(watch.plan),
        actions: planActions(watch.plan),
      });
    }

    await followWatch(watch, watchState);
  }

  async function followWatch(watch, watchState) {
    const deadline = Date.now() + WATCH_LIMIT_MS;
    let lastText = "";
    while (!watchState.cancelled && Date.now() < deadline) {
      let result;
      try {
        result = await send("pollWatch", {
          since: watch.since,
          localPart: watch.localPart,
          knownRunIds: watch.knownRunIds,
          knownSubmissionIds: watch.knownSubmissionIds,
        });
      } catch (error) {
        if (error.status === 401 || /reload this page/i.test(error.message)) {
          showError(error, watch.address);
          return;
        }
        await sleep(5000);
        continue;
      }
      if (watchState.cancelled) return;
      if (result.status === "run") {
        watchState.run = result.run;
        await followRun(result.run, result.opened, watchState);
        return;
      }
      if (result.status === "failed") {
        showError(new Error(result.text), watch.address);
        return;
      }
      if (result.status === "received" && result.text !== lastText) {
        lastText = result.text;
        panel.show({ text: `${result.text}. Starting the preview...` });
      }
    }
    if (!watchState.cancelled) {
      panel.show({
        text: "No email has arrived yet. Check the test went to this address.",
        address: watch.address,
        actions: [{ label: "Try again", onClick: () => startPreview({}) }],
      });
    }
  }

  async function followRun(run, opened, watchState) {
    const openAction = {
      label: "Open results",
      primary: true,
      onClick: () => send("openResults", { runId: run.runId }).catch(() => {}),
    };
    const shareAction = {
      label: "Copy share link",
      onClick: async () => {
        try {
          const { shareUrl } = await send("createShareLink", { runId: run.runId });
          const copied = shareUrl ? await copyText(shareUrl) : false;
          panel.show({
            text: copied ? "Share link copied. It works for 30 days without a login." : `Share link: ${shareUrl}`,
            actions: [openAction],
          });
        } catch (error) {
          showError(error);
        }
      },
    };
    const lead = opened ? "Opened the results in a new tab." : "Your preview has started.";
    let current = run;
    const deadline = Date.now() + FOLLOW_LIMIT_MS;
    for (;;) {
      const description = current.description || logic.describeRun(current);
      panel.show({
        text: description.done ? description.text : `${lead} ${description.text}.`,
        error: description.state === "failed",
        actions: description.done ? [openAction, shareAction] : [openAction],
      });
      if (description.done || watchState.cancelled || Date.now() > deadline) return;
      await sleep(5000);
      try {
        current = (await send("getRun", { runId: run.runId })).run;
      } catch (_) {
        // Keep the last known state; the results page shows live progress anyway.
      }
    }
  }

  // ---------- Placing the controls ----------

  const BUTTON_STYLE = `
    :host { all: initial; display: inline-flex; vertical-align: middle; margin: 0 8px; }
    button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px;
      border: 1px solid #c7d2fe; border-radius: 6px; background: #fff; color: #3730a3; cursor: pointer;
      font: 600 13px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      white-space: nowrap; }
    button:hover { background: #eef2ff; border-color: #818cf8; }
    button:focus-visible { outline: 2px solid #4f46e5; outline-offset: 2px; }
    img { width: 16px; height: 16px; }
    :host(.inline) { display: flex; margin: 8px 0 0; }
    :host(.inline) button { height: 28px; font-weight: 500; }
  `;

  function makeControl(label, title, onClick, inline) {
    const host = document.createElement("span");
    host.setAttribute(OWN, inline ? "inline" : "header");
    if (inline) host.className = "inline";
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${BUTTON_STYLE}</style>
      <button type="button" title="${title}"><img alt="" src="${chrome.runtime.getURL("icons/icon-32.png")}"><span></span></button>`;
    shadow.querySelector("span").textContent = label;
    hideIfBroken(shadow.querySelector("img"));
    shadow.querySelector("button").addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return host;
  }

  function placeHeaderControls() {
    let placed = document.querySelectorAll(`[${OWN}="header"]`).length;
    for (const nativeButton of adapters.findTestButtons(esp, document)) {
      if (placed >= MAX_HEADER_CONTROLS) return;
      const previous = nativeButton.previousElementSibling;
      if (previous && previous.getAttribute(OWN) === "header") continue;
      const control = makeControl(
        "Preview on devices",
        "Send this email to your MailSlurp preview address and see it on real devices",
        () => startPreview({ nativeButton }),
        false,
      );
      nativeButton.insertAdjacentElement("beforebegin", control);
      placed += 1;
    }
  }

  // One inline control per recipient field, kept inside the dialog or panel it belongs to.
  const inlineControls = new WeakMap();

  function placeInlineControl() {
    const input = adapters.findRecipientInput(esp, document);
    if (!input) return;
    const existing = inlineControls.get(input);
    if (existing && existing.isConnected) return;
    const container = adapters.containerOf(input);
    if (!container || container.querySelector(`[${OWN}="inline"]`)) return;
    const control = makeControl(
      "Use my MailSlurp preview address",
      "Fill in your MailSlurp device preview address",
      () => startPreview({ input }),
      true,
    );
    const label = input.closest("label");
    const anchor = label && container.contains(label) && label !== container ? label : input;
    anchor.insertAdjacentElement("afterend", control);
    inlineControls.set(input, control);
  }

  function scan() {
    scanTimer = null;
    try {
      placeHeaderControls();
      placeInlineControl();
    } catch (_) {
      // Never break the ESP page. The toolbar popup still has the address and latest preview.
    }
  }

  function scheduleScan() {
    if (!scanTimer) scanTimer = setTimeout(scan, 400);
  }

  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  scheduleScan();
})();
