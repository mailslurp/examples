// Masks addresses on the current page before a screenshot: each text node or input that contains
// one becomes a grey bar of the same size.
import { browser } from "@wdio/globals";

export async function maskAddresses(addresses: string[]) {
  await browser.execute((addresses) => {
    const MASK = "background:#d9dde3;color:transparent;border-radius:4px;text-shadow:none;";
    const contains = (text: string) => addresses.some((a) => text.includes(a) || text.includes(encodeURIComponent(a)));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (contains(node.data)) hits.push(node);
    }
    for (const node of hits) {
      const bar = document.createElement("span");
      bar.setAttribute("style", MASK);
      bar.textContent = node.data;
      node.replaceWith(bar);
    }
    for (const input of Array.from(document.querySelectorAll("input"))) {
      if (contains(input.value)) input.setAttribute("style", MASK);
    }
  }, addresses);
}
