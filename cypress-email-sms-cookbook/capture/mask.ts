// Masks addresses in a document before a screenshot: each text node or input that
// contains one becomes a grey bar of the same size.
const MASK = "background:#d9dde3;color:transparent;border-radius:4px;text-shadow:none;";

// Replace every text node that contains an address (or a URL carrying one) with a grey bar.
export function maskAddresses(doc: Document, addresses: string[]) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (addresses.some((a) => node.data.includes(a) || node.data.includes(encodeURIComponent(a)))) hits.push(node);
  }
  for (const node of hits) {
    const bar = doc.createElement("span");
    bar.setAttribute("style", MASK);
    bar.textContent = node.data;
    node.replaceWith(bar);
  }
  for (const input of Array.from(doc.querySelectorAll("input"))) {
    if (addresses.some((a) => input.value.includes(a) || input.value.includes(encodeURIComponent(a)))) input.setAttribute("style", MASK);
  }
}


// The command log lives in its own frame and can split a logged URL across elements, so mask
// whole log messages that mention an address or inbox id, or call the inbox API.
export function maskCommandLog(doc: Document, secrets: string[]) {
  const style = doc.createElement("style");
  style.textContent = ".guide-mask, .guide-mask * { color: transparent !important; background: #d9dde3 !important; border-radius: 4px; }";
  doc.head.append(style);
  for (const message of Array.from(doc.querySelectorAll(".command-message-text"))) {
    const text = message.textContent ?? "";
    if (secrets.some((s) => text.includes(s) || text.includes(encodeURIComponent(s))) || text.includes("/inboxes/")) {
      message.classList.add("guide-mask");
    }
  }
}
