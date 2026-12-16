"use strict";

{
  const form = document.querySelector("#kit-order");
  const list = document.querySelector("#kit-parts");
  const summary = document.querySelector("#kit-summary");
  const add = document.querySelector("#kit-add");
  const sheetLink = document.querySelector("#kit-sheet");
  const { first, second, cable } = form.elements;
  const coverLength = document.querySelector(".cover-length");

  function getParts() {
    const components = [`MES2300-24P_${first.value}`, `MES2300-24P_${second.value}`, cable.value];
    const installed = [form.elements.installedFirst, form.elements.installedSecond, form.elements.installedCable];
    const requirements = components.map(sku => [sku, 1]);
    return worksheetParts(requirements, requirements.filter((_, index) => installed[index].checked));
  }

  function refreshKit() {
    if (coverLength) for (const control of coverLength.querySelectorAll("input")) control.checked = control.value === cable.value;
    const parts = getParts();
    list.innerHTML = parts.map(({ item, quantity, onSheet, installedQuantity, needed, pending }) => `
      <li>
        <div>
          <a href="${escapeHtml(item.url)}" data-article="${escapeHtml(item.sku)}">${escapeHtml(item.sku)} <span aria-hidden="true">↗</span></a>
          <small>${escapeHtml(item.power ?? item.title)}</small>
        </div>
        <div>
          <span>${[installedQuantity ? `${installedQuantity} шт. на объекте` : "", !installedQuantity || onSheet ?
            `${onSheet}${onSheet <= quantity - installedQuantity ? ` из ${quantity - installedQuantity}` : ""} шт. в ведомости` : ""].filter(Boolean).join(" · ")}</span>
          <strong data-state="${pending ? "pending" : needed ? "missing" : "ready"}">${pending ? "Уточнить строку" : needed ? `Добавить ${needed} шт.` : "В комплекте"}</strong>
        </div>
      </li>`).join("");
    const needsReview = parts.some(part => part.pending);
    const missing = parts.reduce((total, part) => total + part.needed, 0);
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
  coverLength?.addEventListener("change", event => {
    if (!event.target.matches('input[name="cover-length"]')) return;
    cable.value = event.target.value;
    cable.dispatchEvent(new Event("change", { bubbles: true }));
  });
  document.addEventListener("worksheetchange", refreshKit);
  document.querySelector("[data-kit-from-product]").addEventListener("click", () => {
    first.value = new FormData(productOptions).get("sku").endsWith("_DC") ? "DC" : "AC";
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
  refreshKit();
}
