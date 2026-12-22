() => {
  const pattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(@[\w.-]+)?|[\w.+-]+@(mailslurp|tempsmtp)[\w.-]*\.[a-z]+/gi;
  const bar = (match) =>
    '<span style="display:inline-block;width:' + Math.min(22, match.length * 0.55) +
    'em;height:0.9em;background:#d9dde3;border-radius:3px;vertical-align:middle"></span>';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (walker.currentNode.nodeValue.search(pattern) >= 0) nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const span = document.createElement("span");
    span.innerHTML = node.nodeValue.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(pattern, bar);
    node.replaceWith(span);
  }
  for (const input of document.querySelectorAll("input")) {
    if (input.value.search(pattern) >= 0) {
      input.value = "";
      input.style.background = "#d9dde3";
    }
  }
}
