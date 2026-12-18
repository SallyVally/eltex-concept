"use strict";

{
  const form = document.querySelector("#kit-order");
  const list = document.querySelector("#kit-parts");
  const summary = document.querySelector("#kit-summary");
  const add = document.querySelector("#kit-add");
  const sheetLink = document.querySelector("#kit-sheet");
  const { first, second, cable } = form.elements;
  const coverLength = document.querySelector(".cover-length");
  const builder = document.querySelector("#kit-builder");
  const variants = document.querySelector("#kit-variants");
  const positions = ["first", "second", "cable"];
  const inventory = { first: "installedFirst", second: "installedSecond", cable: "installedCable" };
  let selected = "first";
  const stage = builder.querySelector(".kit-stage");
  const slots = builder.querySelector(".kit-slots");
  const wheel = builder.querySelector(".kit-wheel");
  const hub = builder.querySelector(".kit-hub");
  const shots = builder.querySelector(".kit-views");
  const heading = builder.querySelector("#kit-selected-name");
  const specs = builder.querySelector("#kit-specs");
  const caption = builder.querySelector(".kit-scene-caption");
  const preview = builder.querySelector(".kit-preview");
  const bearings = { first: -60, second: 60, cable: 180 };
  const rhythms = {
    detent: [22],
    first: [36, 44, 19],
    second: [19, 44, 36],
    cable: [23, 36, 23],
    power: [19, 38, 40],
    short: [33, 42, 18],
    long: [18, 83, 33],
    installed: [32],
    removed: [17, 40, 17],
    view: [18],
    ports: [22, 150, 38, 62, 68, 60, 36, 84, 20],
    assembled: [20, 45, 38, 35, 58, 66, 23],
  };
  rhythms.returnPath = [...rhythms.ports].reverse();
  const travelTime = rhythms.ports.reduce((sum, ms) => sum + ms, 0);
  const lengthRhythm = () => cable.value === "RSM10PDAC2" ? "long" : "short";
  let sourceDevice = "first";
  let lastSignal;
  let bearing = bearings.first;
  let lastPulse = -Infinity;

  function pulse(event, name) {
    if (!event.isTrusted || event.pointerType === "mouse" || !navigator.maxTouchPoints ||
        typeof navigator.vibrate !== "function" || document.hidden || navigator.userActivation?.hasBeenActive === false) return;
    const now = performance.now();
    if (name !== "assembled" && now - lastPulse < (name === "detent" ? 90 : 65)) return;
    try {
      if (navigator.vibrate(rhythms[name])) lastPulse = now;
    } catch {}
  }

  function pointTo(angle) {
    bearing += ((angle - bearing) % 360 + 540) % 360 - 180;
    wheel.style.setProperty("--bearing", bearing + "deg");
  }

  function setView(view, signal = null) {
    const overview = view === "wide" || view === "ports";
    const isCable = selected === "cable";
    const position = slots.querySelector(`[data-kit-focus="${selected}"] .kit-slot-top`).textContent;
    stage.dataset.view = view;
    builder.dataset.shot = view;
    shots.querySelector('[data-kit-shot="detail"]').textContent = isCable ? "Штекер" : "Питание";
    for (const shot of builder.querySelectorAll("[data-kit-shot]")) {
      shot.setAttribute("aria-pressed", String(shot.dataset.kitShot === view));
    }
    const model = isCable ? cable.value : "MES2300-24P";
    heading.textContent = overview ? "SFP+ DAC" : model;
    caption.textContent = overview ? "2 × MES2300-24P" : position + "  /  " + labelFor(selected);
    specs.textContent = overview ? `XG1 ↔ XG1 · ${labelFor("cable")}`
      : isCable ? "Медный кабель  /  SFP+ ↔ SFP+" : "24 × 1G PoE+  /  4 × 10G SFP+  /  380 Вт";
    preview.dataset.photo = isCable ? "RSM10PDAC1" : skuFor(selected);
    builder.dispatchEvent(new CustomEvent("kitfocus", { detail: signal }));
  }

  function skuFor(position) {
    return position === "cable" ? cable.value : `MES2300-24P_${form.elements[position].value}`;
  }

  function labelFor(position) {
    return form.elements[position].selectedOptions[0].textContent;
  }

  function variantCards(position) {
    if (position === "cable") return [
      { value: "RSM10PDAC1", title: "1 метр", detail: "RSM10PDAC1" },
      { value: "RSM10PDAC2", title: "2 метра", detail: "RSM10PDAC2" },
    ];
    return [
      { value: "AC", title: "220 В AC", detail: "Переменный ток" },
      { value: "DC", title: "48 В DC", detail: "Постоянный ток" },
    ];
  }

  function focusPosition(position) {
    if (!positions.includes(position)) return;
    selected = position;
    if (selected !== "cable") sourceDevice = selected;
    pointTo(bearings[selected]);
    builder.dataset.selected = selected;
    for (const control of builder.querySelectorAll("[data-kit-focus]")) {
      control.setAttribute("aria-pressed", String(control.dataset.kitFocus === selected));
    }
    document.querySelector("#kit-selected-description").textContent = position === "cable" ? "Длина кабеля" : "Питание";
    variants.innerHTML = variantCards(position).map(option => `<button type="button" class="kit-variant" data-kit-value="${option.value}" aria-pressed="${form.elements[position].value === option.value}">
      <span class="kit-variant-copy"><strong>${option.title}</strong><small>${option.detail}</small></span><i aria-hidden="true"></i>
    </button>`).join("");
    for (const label of form.querySelectorAll("[data-kit-inventory]")) label.hidden = label.dataset.kitInventory !== selected;
    setView("item");
  }

  function updateSelection(parts) {
    const required = new Map(parts.map(part => [part.item.sku, part]));
    const remaining = new Map(parts.map(part => [part.item.sku, part.onSheet]));
    for (const slot of builder.querySelectorAll(".kit-slots [data-kit-focus]")) {
      const position = slot.dataset.kitFocus;
      const sku = skuFor(position);
      const installed = form.elements[inventory[position]].checked;
      slot.querySelector("strong").textContent = labelFor(position);
      const part = required.get(sku);
      const onSheet = !installed && remaining.get(sku) > 0;
      if (onSheet) remaining.set(sku, remaining.get(sku)-1);
      const status = installed ? "Уже есть" : onSheet ? "В ведомости" : part?.pending ? "Уточнить" : "Нужно добавить";
      slot.querySelector("small").textContent = status;
      slot.dataset.status = installed || onSheet ? "ready" : part?.pending ? "pending" : "missing";
    }
    for (const button of variants.querySelectorAll("[data-kit-value]")) button.setAttribute("aria-pressed", String(button.dataset.kitValue === form.elements[selected].value));
  }

  function getParts() {
    const components = [`MES2300-24P_${first.value}`, `MES2300-24P_${second.value}`, cable.value];
    const installed = [form.elements.installedFirst, form.elements.installedSecond, form.elements.installedCable];
    const requirements = components.map(sku => [sku, 1]);
    return worksheetParts(requirements, requirements.filter((_, index) => installed[index].checked));
  }

  function refreshKit() {
    if (coverLength) for (const control of coverLength.querySelectorAll("input")) control.checked = control.value === cable.value;
    const parts = getParts();
    updateSelection(parts);
    list.innerHTML = parts.map(({ item, quantity, onSheet, installedQuantity, needed, pending }) => `
      <li>
        <div>
          <a href="${escapeHtml(item.url)}" data-article="${escapeHtml(item.sku)}">${escapeHtml(item.sku)} <span aria-hidden="true">↗</span></a>
          <small>${escapeHtml(item.power ?? item.title)} · ${quantity} шт.</small>
        </div>
        <div>
          <span>${[installedQuantity ? `${installedQuantity} шт. на объекте` : "", !installedQuantity || onSheet ?
            `${onSheet}${onSheet <= quantity - installedQuantity ? ` из ${quantity - installedQuantity}` : ""} шт. в ведомости` : ""].filter(Boolean).join(" · ")}</span>
          <strong data-state="${pending ? "pending" : needed ? "missing" : "ready"}">${pending ? "Уточнить строку" : needed ? `Добавить ${needed} шт.` : "В комплекте"}</strong>
        </div>
      </li>`).join("");
    const needsReview = parts.some(part => part.pending);
    const missing = parts.reduce((total, part) => total + part.needed, 0);
    document.querySelector("#kit-part-count").textContent = `${parts.reduce((total, part) => total + part.quantity, 0)} шт.`;
    add.disabled = needsReview || !missing;
    add.hidden = add.disabled;
    sheetLink.hidden = !rows.length || !add.disabled;
    sheetLink.firstChild.nodeValue = needsReview ? "Уточнить в ведомости " : "Перейти к ведомости ";
    add.firstChild.nodeValue = missing === 3 ? "Добавить комплект " : "Добавить недостающее ";
    const message = needsReview ? "Сначала уточните отмеченные позиции в ведомости."
      : usingExample && missing ? "В ведомости сейчас пример. Кнопка создаст новую ведомость с комплектом."
      : missing ? `Будет добавлено ${missing} шт. в ведомость.`
      : parts.every(part => part.quantity === part.installedQuantity) ? "Всё оборудование уже есть на объекте."
      : parts.some(part => part.installedQuantity) ? "Всё учтено на объекте и в ведомости."
      : "Все позиции комплекта есть в ведомости.";
    if (summary.textContent !== message) summary.textContent = message;
  }

  form.addEventListener("change", event => {
    refreshKit();
    if (event.target.matches(".kit-inventory input")) pulse(event, event.target.checked ? "installed" : "removed");
    if (event.target === form) setView("wide");
    else if (event.target === cable || event.target === form.elements[selected]) setView(builder.dataset.shot);
  });

  wheel.addEventListener("keydown", event => {
    if (event.key === "Escape" && gesture) {
      suppressClick = true;
      hub.releasePointerCapture(gesture.pointerId);
      clearGesture();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
    const index = (positions.indexOf(selected) + step + positions.length) % positions.length;
    slots.children[index].focus({ preventScroll: true });
    focusPosition(positions[index]);
  });

  let gesture;
  let suppressClick = false;

  function clearGesture() {
    wheel.removeAttribute("data-dragging");
    pointTo(bearings[selected]);
    for (const slot of slots.children) slot.removeAttribute("data-aim");
    gesture = null;
  }

  function aimedSlot(event) {
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const distance = Math.hypot(dx, dy);
    if (distance < gesture.radius * .29 || distance > gesture.radius * 1.28) return null;
    const angle = Math.atan2(dx, -dy) * 180 / Math.PI;
    if (gesture.aim) {
      const offset = (angle - bearings[gesture.aim.dataset.kitFocus] + 540) % 360 - 180;
      if (Math.abs(offset) < 64) return gesture.aim;
    }
    if (Math.abs(angle) >= 120) return slots.children[2];
    return slots.children[angle < 0 ? 0 : 1];
  }

  hub.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    const rect = wheel.getBoundingClientRect();
    gesture = {
      started: performance.now(),
      pointerId: event.pointerId,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius: rect.width / 2,
      aim: null,
    };
    suppressClick = false;
    hub.setPointerCapture(event.pointerId);
  });
  hub.addEventListener("pointermove", event => {
    if (gesture?.pointerId !== event.pointerId) return;
    const aim = aimedSlot(event);
    if (aim) {
      gesture.moved = true;
      wheel.setAttribute("data-dragging", "");
      pointTo(Math.atan2(event.clientX - gesture.x, gesture.y - event.clientY) * 180 / Math.PI);
    }
    if (gesture.aim !== aim) {
      gesture.aim?.removeAttribute("data-aim");
      gesture.aim = aim;
      if (aim) {
        aim.setAttribute("data-aim", "");
        pulse(event, "detent");
      }
    }
  });
  hub.addEventListener("pointerup", event => {
    if (gesture?.pointerId !== event.pointerId) return;
    const aim = aimedSlot(event);
    suppressClick = Boolean(gesture.moved || aim || Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y) > gesture.radius*.29);
    if (aim) {
      if (aim !== gesture.aim || lastPulse < gesture.started || performance.now() - lastPulse > 160) {
        pulse(event, aim.dataset.kitFocus);
      }
      focusPosition(aim.dataset.kitFocus);
    }
    clearGesture();
  });
  hub.addEventListener("lostpointercapture", clearGesture);
  hub.addEventListener("contextmenu", event => event.preventDefault());
  hub.addEventListener("click", event => {
    if (suppressClick && event.detail) event.stopPropagation();
    suppressClick = false;
  });

  builder.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.kitFocus) {
      if (selected !== button.dataset.kitFocus || stage.dataset.view !== "item") pulse(event, button.dataset.kitFocus);
      focusPosition(button.dataset.kitFocus);
    } else if (button.dataset.kitShot) {
      const shot = button.dataset.kitShot;
      if (shot === "ports") {
        const start = performance.now();
        const repeat = stage.dataset.view === "ports" && lastSignal;
        if (repeat && start - lastSignal.start < travelTime) return;
        const reverse = repeat ? !lastSignal.reverse : sourceDevice === "second";
        lastSignal = { start, duration: travelTime, reverse };
        pulse(event, reverse ? "returnPath" : "ports");
        setView(shot, lastSignal);
      } else if (shot !== stage.dataset.view) {
        pulse(event, "view");
        setView(shot);
      }
    } else if (button.dataset.kitValue) {
      const field = form.elements[selected];
      const changed = field.value !== button.dataset.kitValue;
      field.value = button.dataset.kitValue;
      if (changed) pulse(event, selected === "cable" ? lengthRhythm() : "power");
      builder.dataset.shot = selected === "cable" || stage.dataset.live !== "ready" ? "item" : "detail";
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  coverLength?.addEventListener("change", event => {
    if (!event.target.matches('input[name="cover-length"]')) return;
    cable.value = event.target.value;
    pulse(event, lengthRhythm());
    cable.dispatchEvent(new Event("change", { bubbles: true }));
  });
  document.querySelector('.cover-check[href="#kit-order"]')?.addEventListener("click", () => setView("wide"));
  document.addEventListener("worksheetchange", refreshKit);
  document.querySelector("[data-kit-from-product]").addEventListener("click", () => {
    first.value = new FormData(productOptions).get("sku").endsWith("_DC") ? "DC" : "AC";
    focusPosition("first");
    first.dispatchEvent(new Event("change", { bubbles: true }));
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const parts = getParts();
    const missing = parts.filter(part => part.needed);
    if (!missing.length || missing.some(part => part.pending)) return;
    const inventory = parts.map(({ item, quantity, installedQuantity }) =>
      `• ${item.sku} — ${quantity} шт. в комплекте${installedQuantity ? `, из них ${installedQuantity} уже на объекте` : ""}`);
    const context = ["Задача: соединить два MES2300-24P через SFP+ DAC", ...inventory,
      "Подтвердите поддержку DAC обеими ревизиями и версиями ПО."].join("\n");
    addWorksheetParts(missing.map(({ item, needed }) => [item.sku, needed]), "Комплект подключения MES2300-24P", context);
    pulse(event, "assembled");
  });
  function useSheetKit() {
    const counts = catalogWorksheetItems();
    const ac = counts.get("MES2300-24P_AC")?.quantity;
    const dc = counts.get("MES2300-24P_DC")?.quantity;
    const devices = [first, second].filter(field => !form.elements[inventory[field.name]].checked);
    if (ac && dc && devices.length === 2 && first.value === second.value) {
      second.value = first.value === "AC" ? "DC" : "AC";
    } else if (Boolean(ac) !== Boolean(dc)) {
      const power = ac ? "AC" : "DC";
      const required = Math.min(ac || dc, devices.length);
      const present = devices.filter(field => field.value === power).length;
      if (present < required) {
        for (const field of devices.filter(field => field.value !== power).slice(0, required - present)) field.value = power;
      }
    }
    const short = counts.get("RSM10PDAC1")?.quantity;
    const long = counts.get("RSM10PDAC2")?.quantity;
    if (!form.elements.installedCable.checked && Boolean(short) !== Boolean(long)) cable.value = long ? "RSM10PDAC2" : "RSM10PDAC1";
    focusPosition(selected);
    form.dispatchEvent(new Event("change", { bubbles: true }));
  }
  document.querySelector("#sheet-kit").addEventListener("click", useSheetKit);
  useSheetKit();
}
