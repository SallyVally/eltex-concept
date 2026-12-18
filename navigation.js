"use strict";

{
  const stage = document.querySelector("#request-workbench");
  const kit = document.querySelector("#kit");
  const guided = document.querySelector("#guided");
  const switches = [...stage.querySelectorAll(".selector-modes button")];
  const overview = document.querySelector("#mes2300");
  const connection = document.querySelector("#connection-demo");
  const menu = document.querySelector(".sheet-menu");
  const modes = new Map([
    ["#kit", "kit"], ["#kit-order", "kit"], ["#request-workbench", "connect"],
    ["#replace", "replace"], ["#for-site", "project"]
  ]);
  const targets = { kit: "#kit", connect: "#request-workbench", replace: "#replace", project: "#for-site" };
  const buttonMode = button => button.dataset.requestMode || "kit";

  function selectTask(mode) {
    for (const button of switches) button.setAttribute("aria-pressed", String(buttonMode(button) === mode));
    kit.hidden = mode !== "kit";
    guided.hidden = !kit.hidden;
    if (kit.hidden) stage.dispatchEvent(new CustomEvent("selecttask", { detail: mode }));
  }

  function showDestination(hash) {
    overview.hidden = !["#mes2300", "#mes2300-config"].includes(hash);
    connection.hidden = hash !== "#connection-demo";
    if (modes.has(hash)) selectTask(modes.get(hash));
    if (hash === "#revision") document.querySelector("#revision").open = true;
  }

  document.addEventListener("worksheetopen", event => {
    const hash = event.detail;
    if (location.hash !== hash) history.pushState(null, "", hash);
    showDestination(hash);
  });

  for (const button of switches) {
    button.addEventListener("click", () => {
      const mode = buttonMode(button);
      if (button.getAttribute("aria-pressed") === "true") return;
      selectTask(mode);
      history.pushState(null, "", targets[mode]);
    });
  }

  document.addEventListener("click", event => {
    if (menu.open && !event.target.closest(".sheet-menu summary")) menu.open = false;
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (link.hash) showDestination(link.hash);
  });

  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  menu.addEventListener("focusout", event => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
  });
  window.addEventListener("hashchange", () => {
    showDestination(location.hash);
    const target = document.getElementById(location.hash.slice(1));
    if (target && (target === overview || target === connection || target === kit || target.id === "kit-order")) {
      target.scrollIntoView({block: "start"});
    }
  });
  if (location.hash === "#sheet-title" && document.querySelector("#sheet").hidden) {
    history.replaceState(null, "", "#specification");
    document.querySelector("#specification").scrollIntoView({ behavior: "instant" });
  }
  showDestination(location.hash);

  const sections = [...document.querySelectorAll("#catalog, #selection, #specification, #project, #contacts")];
  const links = [...document.querySelectorAll(".masthead nav a")];
  let pending = false;
  function highlight() {
    pending = false;
    const anchor = Math.min(210, innerHeight * .35);
    const current = sections.findLast(section => section.getBoundingClientRect().top <= anchor);
    const id = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1 ? "contacts" : current?.id;
    for (const link of links) {
      const selected = link.hash === "#" + id;
      if (selected === link.hasAttribute("aria-current")) continue;
      if (selected) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  function queueHighlight() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(highlight);
  }
  window.addEventListener("scroll", queueHighlight, { passive: true });
  new ResizeObserver(queueHighlight).observe(document.body);
  queueHighlight();
}
