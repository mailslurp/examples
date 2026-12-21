const runId = decodeURIComponent(location.hash.slice(1));
const images = document.querySelector("#images");
const statusText = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const title = document.querySelector("h1");
document.querySelector("#dashboard").href = self.MsdpLogic.resultsUrl(runId);
const layout = document.querySelector("#layout");
const modes = layout.querySelectorAll("input");
let cards = [];

// Match DevicePreviewScreenshots.vue. Alternate desktop and mobile in masonry,
// then break at group boundaries so one tall phone cannot consume a whole row.
function applyColumns() {
  const count = Math.max(1, Math.min(5, cards.length, Math.floor((images.clientWidth + 12) / 252)));
  images.style.setProperty("--columns", count);
  const items = Array.from(images.children);
  // Expanded images span the gallery, so each side starts its own set of columns.
  let start = 0;
  for (let end = 0; end <= items.length; end++) {
    if (end < items.length && !items[end].querySelector("img.large")) continue;
    const group = i => Math.floor((i - start) * count / (end - start));
    for (let i = start; i < end; i++) {
      items[i].style.breakBefore = images.dataset.layout === "masonry" && i > start &&
        group(i) !== group(i - 1) ? "column" : "";
    }
    if (items[end]) items[end].style.breakBefore = "";
    start = end + 1;
  }
}

function showLayout(mode) {
  const masonry = mode !== "grid";
  images.dataset.layout = masonry ? "masonry" : "grid";
  for (const radio of modes) radio.checked = radio.value === images.dataset.layout;
  layout.hidden = cards.length === 0;
  let ordered = cards;
  if (masonry) {
    const compact = cards.filter(card => !card.tall);
    const tall = cards.filter(card => card.tall);
    ordered = [];
    for (let i = 0; i < Math.max(compact.length, tall.length); i++) {
      if (compact[i]) ordered.push(compact[i]);
      if (tall[i]) ordered.push(tall[i]);
    }
  }
  images.replaceChildren(...ordered.map(card => card.element));
  applyColumns();
}

new ResizeObserver(applyColumns).observe(images);
layout.onchange = event => {
  const mode = event.target.value;
  showLayout(mode);
  chrome.storage.local.set({ galleryLayout: mode }).catch(() => {});
};
chrome.storage.local.get("galleryLayout").then(({ galleryLayout }) => {
  if (galleryLayout === "grid") showLayout("grid");
}).catch(() => {});

let generation = 0;
let timer;
function clearView(message) {
  generation++;
  clearTimeout(timer);
  title.textContent = "Private email preview";
  cards = [];
  layout.hidden = true;
  images.replaceChildren();
  statusText.textContent = message;
  refresh.disabled = false;
}
async function load() {
  clearTimeout(timer);
  const current = ++generation;
  refresh.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "previewImages", runId });
    if (generation !== current) return;
    if (!response?.ok) throw new Error("Unavailable");
    const result = response.result;
    title.textContent = result.subject || "Private email preview";
    statusText.textContent = result.status.text;
    const expanded = new Set(Array.from(images.querySelectorAll("img.large"), img => img.dataset.id).filter(Boolean));
    cards = [];
    for (const shot of result.images) {
      const card = document.createElement("figure");
      const label = document.createElement("figcaption");
      label.textContent = shot.title;
      const img = document.createElement("img");
      img.alt = shot.title;
      if (shot.width > 0 && shot.height > 0) img.style.aspectRatio = `auto ${shot.width} / ${shot.height}`;
      if (shot.id) img.dataset.id = shot.id;
      img.classList.toggle("large", expanded.has(shot.id));
      img.setAttribute("aria-pressed", String(expanded.has(shot.id)));
      img.loading = "lazy";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", "Toggle full width for " + shot.title);
      img.onclick = () => {
        img.setAttribute("aria-pressed", String(img.classList.toggle("large")));
        applyColumns();
        card.scrollIntoView({ block: "start" });
      };
      img.onkeydown = e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); img.click(); }
      };
      img.onerror = () => {
        const note = document.createElement("p");
        note.textContent = "Image unavailable. Refresh to request a new preview URL.";
        img.replaceWith(note);
      };
      img.src = shot.url;
      card.append(label, img);
      // Some iPhone targets report "desktop". Use the displayed device and
      // dimensions too, so two full-height captures do not stack together.
      const tall = /mobile|tablet|phone|ipad|android|ios/i.test([shot.deviceType, shot.title].join(" ")) ||
        (shot.width > 0 && shot.height > shot.width);
      cards.push({ element: card, tall });
    }
    showLayout(images.dataset.layout);
    if (!result.images.length && result.status.done) statusText.textContent = "No screenshots available. Try refreshing or open the run in MailSlurp.";
    if (!result.status.done && !document.hidden) timer = setTimeout(load, 10000);
  } catch {
    if (current === generation) clearView("Could not open this preview. Check your extension sign-in, then refresh.");
  } finally {
    if (generation === current) refresh.disabled = false;
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.installationKey || changes.apiKey)) clearView("Sign-in changed. Refresh to check access.");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearTimeout(timer);
  else load();
});
refresh.onclick = load;
load();
