const runId = decodeURIComponent(location.hash.slice(1));
const images = document.querySelector("#images");
const statusText = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const title = document.querySelector("h1");
document.querySelector("#dashboard").href = self.MsdpLogic.resultsUrl(runId);
let generation = 0;
let timer;
function clearView(message) {
  generation++;
  clearTimeout(timer);
  title.textContent = "Private email preview";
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
    images.replaceChildren();
    for (const shot of result.images) {
      const card = document.createElement("figure");
      const label = document.createElement("figcaption");
      label.textContent = shot.title;
      const img = document.createElement("img");
      img.alt = shot.title;
      if (shot.id) img.dataset.id = shot.id;
      img.classList.toggle("large", expanded.has(shot.id));
      img.setAttribute("aria-pressed", String(expanded.has(shot.id)));
      img.loading = "lazy";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", "Toggle full width for " + shot.title);
      img.onclick = () => img.setAttribute("aria-pressed", String(img.classList.toggle("large")));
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
      images.append(card);
    }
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
