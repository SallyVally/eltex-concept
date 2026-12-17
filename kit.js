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
  const narrow = matchMedia("(max-width: 790px)");

  function showOverall() {
    builder.dispatchEvent(new CustomEvent("kitfocus", { detail: "wide" }));
    document.querySelector(".kit-stage").scrollIntoView({ block: "nearest", behavior: "auto" });
  }

  function showEditor() {
    if (!narrow.matches) return;
    const header = document.querySelector(".masthead").offsetHeight;
    const figure = builder.querySelector(".kit-figure").offsetHeight;
    window.scrollTo({ top: window.scrollY + form.getBoundingClientRect().top - header - figure - 6, behavior: "auto" });
  }

  function skuFor(position) {
    return position === "cable" ? cable.value : `MES2300-24P_${form.elements[position].value}`;
  }

  function labelFor(position) {
    return form.elements[position].selectedOptions[0].textContent;
  }

  function variantCards(position) {
    if (position === "cable") return [
      { value: "RSM10PDAC1", title: "1 метр", detail: "RSM10PDAC1", photo: "RSM10PDAC1" },
      { value: "RSM10PDAC2", title: "2 метра", detail: "RSM10PDAC2", photo: "RSM10PDAC1" },
    ];
    return [
      { value: "AC", title: "220 В AC", detail: "Переменный ток", photo: "MES2300-24P_AC" },
      { value: "DC", title: "48 В DC", detail: "Постоянный ток", photo: "MES2300-24P_DC" },
    ];
  }

  function focusPosition(position) {
    if (!positions.includes(position)) return;
    selected = position;
    const index = positions.indexOf(position);
    builder.dataset.selected = selected;
    for (const control of builder.querySelectorAll("[data-kit-focus]")) {
      control.setAttribute("aria-pressed", String(control.dataset.kitFocus === selected));
    }
    document.querySelector("#kit-selected-label").textContent = position === "cable" ? "Кабель DAC" : `Коммутатор ${index + 1}`;
    document.querySelector("#kit-selected-index").textContent = `0${index + 1} / 03`;
    document.querySelector("#kit-selected-name").textContent = position === "cable" ? "SFP+ DAC" : "MES2300-24P";
    document.querySelector("#kit-selected-description").textContent = position === "cable" ? "Длина кабельной трассы с учётом прокладки." : "Выберите исполнение по питанию.";
    variants.innerHTML = variantCards(position).map(option => `<button type="button" class="kit-variant" data-kit-value="${option.value}" aria-pressed="${form.elements[position].value === option.value}">
      <span class="kit-variant-photo" data-photo="${option.photo}"></span>
      <span class="kit-variant-copy"><strong>${option.title}</strong><small>${option.detail}</small></span><i aria-hidden="true"></i>
    </button>`).join("");
    for (const label of form.querySelectorAll("[data-kit-inventory]")) label.hidden = label.dataset.kitInventory !== selected;
    form.querySelector("[data-kit-prev]").hidden = index === 0;
    form.querySelector("[data-kit-next]").textContent = index === 2 ? "К общему плану ↗" : "Следующая позиция →";
    builder.dispatchEvent(new CustomEvent("kitfocus", { detail: position }));
  }

  function updateSelection(parts) {
    const required = new Map(parts.map(part => [part.item.sku, part]));
    const remaining = new Map(parts.map(part => [part.item.sku, part.onSheet]));
    for (const slot of builder.querySelectorAll(".kit-slots [data-kit-focus]")) {
      const position = slot.dataset.kitFocus;
      const sku = skuFor(position);
      const installed = form.elements[inventory[position]].checked;
      slot.querySelector("strong").textContent = labelFor(position);
      slot.querySelector(".kit-slot-photo").dataset.photo = position === "cable" ? "RSM10PDAC1" : sku;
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
    sheetLink.hidden = sheet.hidden;
    const message = needsReview ? "Сначала уточните отмеченные позиции в ведомости."
      : usingExample && missing ? "В ведомости сейчас пример. Кнопка создаст новую ведомость с комплектом."
      : missing ? `Будет добавлено ${missing} шт. в ведомость.`
      : parts.some(part => part.installedQuantity) ? "Комплект закрыт оборудованием на объекте и позициями из ведомости."
      : "Все позиции комплекта есть в ведомости.";
    if (summary.textContent !== message) summary.textContent = message;
  }

  form.addEventListener("change", refreshKit);
  builder.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.kitFocus) {
      focusPosition(button.dataset.kitFocus);
      showEditor();
    } else if (button.dataset.kitValue) {
      const field = form.elements[selected];
      field.value = button.dataset.kitValue;
      field.dispatchEvent(new Event("change", { bubbles: true }));
      builder.dispatchEvent(new CustomEvent("kitfocus", { detail: selected }));
    } else if (button.hasAttribute("data-kit-prev")) {
      focusPosition(positions[positions.indexOf(selected)-1]);
      showEditor();
    } else if (button.hasAttribute("data-kit-next")) {
      const next = positions[positions.indexOf(selected)+1];
      if (next) {
        focusPosition(next);
        form.querySelector("#kit-selected-name").focus({ preventScroll: true });
        showEditor();
      }
      else showOverall();
    }
  });
  coverLength?.addEventListener("change", event => {
    if (!event.target.matches('input[name="cover-length"]')) return;
    cable.value = event.target.value;
    cable.dispatchEvent(new Event("change", { bubbles: true }));
  });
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
  });
  focusPosition("first");
  refreshKit();
}
