export const mobileGraphics = matchMedia("(max-width: 760px), (pointer: coarse) and (max-width: 1100px)");

export function pixelRatio(width, height, maximum = 1.65, budget = 1400000) {
  const compact = mobileGraphics.matches;
  return Math.min(devicePixelRatio || 1, compact ? 1.15 : maximum,
    Math.sqrt((compact ? Math.min(budget, 310000) : budget) / (width * height)));
}

export function frameInterval() {
  return mobileGraphics.matches ? 1000 / 30 - 2 : 0;
}

export function samples(renderer) {
  return Math.min(mobileGraphics.matches ? 2 : 4, renderer.capabilities.maxSamples);
}

let modalOpen = Boolean(document.querySelector("dialog[open]"));
const subscribers = new Set();
const observer = new MutationObserver(() => {
  const next = Boolean(document.querySelector("dialog[open]"));
  if (next === modalOpen) return;
  modalOpen = next;
  for (const callback of subscribers) callback();
});
for (const dialog of document.querySelectorAll("dialog")) observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });

export function pageSceneActive() {
  return !modalOpen && !document.hidden;
}

export function watchModal(callback) {
  subscribers.add(callback);
}

export function observeScene(element, callback) {
  let visible = false;
  let timer = 0;
  const observer = new IntersectionObserver(entries => {
    const entry = entries[entries.length-1];
    const next = entry.isIntersecting;
    if (visible === next) return;
    visible = next;
    clearTimeout(timer);
    if (next && mobileGraphics.matches) timer = setTimeout(() => callback(true), 110);
    else callback(next);
  });
  observer.observe(element);
}
