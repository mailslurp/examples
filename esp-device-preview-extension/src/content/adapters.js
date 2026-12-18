// Finds the ESP's own test-send controls and fills its recipient field.
// Mailchimp and Klaviyo change their markup without notice, so every lookup is by visible label,
// stable attributes and nearby structure, and every caller copes with "not found".
(function (root) {
  const logic = root.MsdpLogic;
  const OWN_ATTRIBUTE = "data-msdp-own";
  const SEND_BUTTON_LABELS = ["send test", "send a test", "send test email", "send a test email", "send preview"];
  const CLICKABLE = 'button, a[href], [role="button"], [role="menuitem"]';
  const DIALOG = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog';

  function isVisible(element) {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const style = getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
  }

  function isOwn(element) {
    return Boolean(element.closest(`[${OWN_ATTRIBUTE}]`));
  }

  function labelOf(element) {
    return element.getAttribute("aria-label") || element.innerText || element.textContent || "";
  }

  // The header or checklist control that opens the ESP's test dialog. Excludes the dialog's own
  // submit button, which Mailchimp also labels "Send test".
  function findTestButtons(esp, doc) {
    const known =
      esp === "mailchimp" ? Array.from(doc.querySelectorAll('button[data-id="ipd-nuni-send-test"]')) : [];
    const byLabel = Array.from(doc.querySelectorAll(CLICKABLE)).filter((element) =>
      logic.isTestSendLabel(esp, labelOf(element)),
    );
    const unique = Array.from(new Set([...known, ...byLabel]));
    return unique.filter(
      (element) => isVisible(element) && !isOwn(element) && !element.closest(DIALOG),
    );
  }

  function describeField(input) {
    const labels = Array.from(input.labels || []).map((label) => label.textContent);
    const labelledBy = (input.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .map((id) => (id ? input.ownerDocument.getElementById(id) : null))
      .filter(Boolean)
      .map((element) => element.textContent);
    return [
      input.getAttribute("name"),
      input.getAttribute("placeholder"),
      input.getAttribute("aria-label"),
      input.getAttribute("type"),
      ...labels,
      ...labelledBy,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function isCandidateInput(input) {
    if (!isVisible(input) || isOwn(input) || input.disabled || input.readOnly) return false;
    if (input.isContentEditable) return true;
    const type = (input.getAttribute("type") || "text").toLowerCase();
    return input.tagName === "TEXTAREA" || ["text", "email", ""].includes(type);
  }

  function scoreInput(input) {
    const description = describeField(input);
    let score = 0;
    if ((input.getAttribute("type") || "").toLowerCase() === "email") score += 3;
    if (/e-?mail|recipient|send (a )?(test|preview) to|address/.test(description)) score += 2;
    if (/search|subject|preview text|name your|message/.test(description)) score -= 4;
    return score;
  }

  function findSendButtons(doc) {
    return Array.from(doc.querySelectorAll(CLICKABLE)).filter(
      (element) =>
        isVisible(element) && !isOwn(element) && SEND_BUTTON_LABELS.includes(logic.normalizeLabel(labelOf(element))),
    );
  }

  // The recipient field of an open test-send dialog or panel, or null.
  function findRecipientInput(esp, doc) {
    if (esp === "mailchimp") {
      const named = doc.querySelector('input[name="sendToEmails"]');
      if (named && isCandidateInput(named)) return named;
    }
    // Generic: an email-looking field near a visible "Send test" button.
    let best = null;
    let bestScore = 0;
    for (const button of findSendButtons(doc)) {
      let container = button.parentElement;
      for (let depth = 0; container && depth < 10; depth += 1, container = container.parentElement) {
        const inputs = Array.from(
          container.querySelectorAll('input, textarea, [contenteditable="true"]'),
        ).filter(isCandidateInput);
        if (inputs.length === 0) continue;
        for (const input of inputs) {
          const score = scoreInput(input) + (inputs.length === 1 ? 1 : 0);
          if (score > bestScore) {
            best = input;
            bestScore = score;
          }
        }
        break;
      }
    }
    return best;
  }

  // The dialog or panel around a recipient field, used to place the inline control and to spot
  // the user's own click on its Send button.
  function containerOf(input) {
    const dialog = input.closest(DIALOG);
    if (dialog) return dialog;
    let container = input.parentElement;
    for (let depth = 0; container && depth < 10; depth += 1, container = container.parentElement) {
      if (findSendButtons(container).length > 0) return container;
    }
    return input.parentElement;
  }

  function setNativeValue(element, value) {
    const prototype = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
    setter.call(element, value);
  }

  function pressEnter(element) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      element.dispatchEvent(
        new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }),
      );
    }
  }

  function isTokenField(input, esp) {
    if ((input.getAttribute("type") || "").toLowerCase() === "email") return false;
    return (
      esp === "klaviyo" ||
      input.getAttribute("role") === "combobox" ||
      input.hasAttribute("aria-autocomplete")
    );
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function showsAddress(input, address) {
    const needle = address.toLowerCase();
    const value = input.isContentEditable ? input.textContent : input.value;
    if (String(value || "").toLowerCase().includes(needle)) return true;
    // Token inputs turn the typed address into a chip next to the field.
    const container = containerOf(input);
    return Boolean(container && (container.innerText || container.textContent || "").toLowerCase().includes(needle));
  }

  // Puts the address in the field the way typing would, so React and similar frameworks see it.
  // Returns true only when the address is visibly in the field or shown as a recipient chip.
  async function fillRecipient(input, address, keepOthers, esp) {
    input.focus();
    if (input.isContentEditable) {
      const selection = input.ownerDocument.getSelection();
      selection.selectAllChildren(input);
      if (!keepOthers) input.ownerDocument.execCommand("delete");
      input.ownerDocument.execCommand("insertText", false, keepOthers ? `, ${address}` : address);
    } else {
      const value = logic.mergeRecipients(input.value, address, keepOthers);
      setNativeValue(input, value);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await wait(150);
    // Token fields (Klaviyo style) turn a typed address into a recipient chip on Enter. Synthetic
    // key events never submit a form by themselves; plain comma-separated fields are left alone.
    if (isTokenField(input, esp)) {
      pressEnter(input);
      await wait(250);
    }
    return showsAddress(input, address);
  }

  function isSendClick(event, container) {
    const target = event.target && event.target.closest ? event.target.closest(CLICKABLE) : null;
    return Boolean(
      target &&
        container &&
        container.contains(target) &&
        !isOwn(target) &&
        SEND_BUTTON_LABELS.includes(logic.normalizeLabel(labelOf(target))),
    );
  }

  root.MsdpAdapters = {
    OWN_ATTRIBUTE,
    containerOf,
    fillRecipient,
    findRecipientInput,
    findTestButtons,
    isSendClick,
    isVisible,
  };
})(typeof self !== "undefined" ? self : globalThis);
