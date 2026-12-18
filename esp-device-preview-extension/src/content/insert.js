// Puts the MailSlurp preview address into a recipient field on whatever page the user is on:
// Gmail or Outlook.com compose, an ESP's test-send dialog, or any form with a recipient field.
// The popup injects this file with chrome.scripting only when the user clicks
// "Insert into this page" (activeTab), so the extension needs no standing access to these sites.
// It never clicks Send and never reads the page beyond the fields it considers.
(function (root) {
  const logic = root.MsdpLogic;
  const OWN = "data-msdp-own";
  const EDITABLE =
    'input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="combobox"], [role="textbox"]';
  const TEXT_TYPES = ["", "text", "email", "search", "url"];
  const MIN_SCORE = 3;

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // The focused element, looking inside open shadow roots and same-origin frames.
  function deepActiveElement(doc) {
    let element = doc.activeElement;
    for (let depth = 0; element && depth < 10; depth += 1) {
      if (element.shadowRoot && element.shadowRoot.activeElement) {
        element = element.shadowRoot.activeElement;
      } else if (/^(IFRAME|FRAME)$/.test(element.tagName)) {
        let inner = null;
        try {
          inner = element.contentDocument && element.contentDocument.activeElement;
        } catch (_) {
          inner = null;
        }
        if (!inner || inner === element.contentDocument.body) break;
        element = inner;
      } else {
        break;
      }
    }
    return element;
  }

  // Every candidate field in the document, its open shadow roots and same-origin frames.
  function allFields(doc) {
    const found = [];
    const visit = (scope, depth) => {
      if (!scope || depth > 6) return;
      found.push(...scope.querySelectorAll(EDITABLE));
      for (const host of scope.querySelectorAll("*")) {
        if (host.shadowRoot) visit(host.shadowRoot, depth + 1);
      }
      for (const frame of scope.querySelectorAll("iframe, frame")) {
        try {
          if (frame.contentDocument) visit(frame.contentDocument, depth + 1);
        } catch (_) {
          // Cross-origin frame: not reachable with activeTab, skip it.
        }
      }
    };
    visit(doc, 0);
    return found;
  }

  function isVisible(element) {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none";
  }

  function isEditable(element) {
    if (!element || element.closest(`[${OWN}]`)) return false;
    if (element.disabled || element.readOnly || element.getAttribute("aria-readonly") === "true") return false;
    if (element.tagName === "INPUT") {
      return TEXT_TYPES.includes((element.getAttribute("type") || "").toLowerCase());
    }
    if (element.tagName === "TEXTAREA") return true;
    if (element.isContentEditable) return true;
    // A role="combobox" wrapper: use the real input inside it.
    return false;
  }

  function textOf(doc, ids) {
    return String(ids || "")
      .split(/\s+/)
      .map((id) => (id ? doc.getElementById(id) : null))
      .filter(Boolean)
      .map((element) => element.textContent)
      .join(" ");
  }

  function describe(element) {
    const doc = element.ownerDocument;
    const labels = Array.from(element.labels || []).map((label) => label.textContent);
    const wrappingLabel = element.closest("label");
    return [
      element.getAttribute("aria-label"),
      textOf(doc, element.getAttribute("aria-labelledby")),
      element.getAttribute("placeholder"),
      element.getAttribute("name"),
      element.getAttribute("id"),
      element.getAttribute("title"),
      element.getAttribute("data-placeholder"),
      ...labels,
      wrappingLabel ? wrappingLabel.textContent : "",
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function labelFor(element) {
    const label =
      element.getAttribute("aria-label") ||
      textOf(element.ownerDocument, element.getAttribute("aria-labelledby")) ||
      Array.from(element.labels || []).map((item) => item.textContent)[0] ||
      element.getAttribute("placeholder") ||
      "";
    const clean = label.replace(/\s+/g, " ").trim();
    return clean.length > 0 && clean.length <= 40 ? clean : "";
  }

  function score(element) {
    const base = logic.scoreRecipientField(describe(element), {
      type: (element.getAttribute("type") || "").toLowerCase(),
      role: element.getAttribute("role") || "",
      name: (element.getAttribute("name") || "").toLowerCase(),
    });
    // A large rich-text area is a message body, not a recipient field.
    if (element.isContentEditable && element.getBoundingClientRect().height > 120) return Math.min(base, -1);
    return base;
  }

  // Recipient "chip" fields (Gmail, Outlook.com, many ESPs) turn typed text into a recipient on
  // Enter, comma or blur. Plain inputs (comma-separated lists) are left as typed.
  function isTokenField(element) {
    if ((element.getAttribute("type") || "").toLowerCase() === "email") return false;
    return (
      element.isContentEditable ||
      element.getAttribute("role") === "combobox" ||
      element.hasAttribute("aria-autocomplete") ||
      element.getAttribute("aria-haspopup") === "listbox"
    );
  }

  function chooseField(doc) {
    const focused = deepActiveElement(doc);
    if (focused && isEditable(focused) && isVisible(focused) && score(focused) >= 0) {
      return focused;
    }
    let best = null;
    let bestScore = MIN_SCORE - 1;
    for (const element of allFields(doc)) {
      if (!isEditable(element) || !isVisible(element)) continue;
      const value = score(element);
      if (value > bestScore) {
        best = element;
        bestScore = value;
      }
    }
    return best;
  }

  function setNativeValue(element, value) {
    const view = element.ownerDocument.defaultView;
    const prototype = element.tagName === "TEXTAREA" ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  }

  function pressEnter(element) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      element.dispatchEvent(
        new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }),
      );
    }
  }

  function placeCaretAtEnd(element) {
    const doc = element.ownerDocument;
    const range = doc.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function rawText(element) {
    return String(element.isContentEditable ? element.textContent : element.value || "").toLowerCase();
  }

  // The recipient row around a field, where chips appear.
  function containerOf(element) {
    let container = element.parentElement || element;
    for (let depth = 0; depth < 4; depth += 1) {
      const parent = container.parentElement;
      if (!parent || parent.getBoundingClientRect().height > 160) break;
      container = parent;
    }
    return container;
  }

  function showsAddress(element, address) {
    if (rawText(element).includes(address)) return true;
    const container = containerOf(element);
    // Chips show the address as text or keep it in an attribute (Gmail uses email="...").
    return Boolean(
      container &&
        ((container.innerText || container.textContent || "").toLowerCase().includes(address) ||
          (container.innerHTML || "").toLowerCase().includes(address)),
    );
  }

  async function typeInto(element, text) {
    element.focus();
    const doc = element.ownerDocument;
    if (element.isContentEditable) {
      placeCaretAtEnd(element);
    } else {
      const end = String(element.value || "").length;
      try {
        element.setSelectionRange(end, end);
      } catch (_) {
        // type="email" inputs do not support selection ranges.
      }
    }
    // insertText fires the same beforeinput and input events as typing, which editors listen for.
    let inserted = false;
    try {
      inserted = doc.execCommand("insertText", false, text);
    } catch (_) {
      inserted = false;
    }
    if (!inserted || !rawText(element).includes(text.trim().toLowerCase())) {
      if (element.isContentEditable) {
        element.textContent = `${element.textContent}${text}`;
      } else {
        setNativeValue(element, `${element.value || ""}${text}`);
      }
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
  }

  async function insert(address, options) {
    const needle = String(address || "").trim().toLowerCase();
    if (!logic.isLikelyEmail(needle)) return { status: "error", message: "No preview address to insert." };
    const keepOthers = Boolean(options && options.keepOthers);
    const element = chooseField(document);
    if (!element) return { status: "not-found" };
    const label = labelFor(element);

    if (showsAddress(element, needle)) {
      return { status: "already", label };
    }

    if (isTokenField(element)) {
      // Never remove recipients the user already added: chips stay, the address is appended.
      const current = rawText(element).trim();
      const prefix = current && !/[,;]$/.test(current) && !element.isContentEditable ? ", " : "";
      await typeInto(element, `${prefix}${address}`);
      await wait(150);
      pressEnter(element);
      await wait(300);
      // Still raw text: commit it the way leaving the field does.
      if (rawText(element).includes(needle)) {
        element.blur();
        element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        await wait(300);
      }
    } else {
      // A plain comma-separated field: by default replace what the platform remembered from the
      // last test, so the test does not also go to old recipients.
      const value = logic.mergeRecipients(element.value, address, keepOthers);
      element.focus();
      setNativeValue(element, value);
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }

    await wait(100);
    return showsAddress(element, needle) ? { status: "inserted", label } : { status: "not-confirmed", label };
  }

  root.MsdpInsert = { insert };
})(typeof self !== "undefined" ? self : globalThis);
