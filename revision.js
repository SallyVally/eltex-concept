"use strict";

(() => {
  const disclosure = document.querySelector("#revision");
  const form = document.querySelector("#revision-form");
  const result = document.querySelector("#revision-result");
  const resultRows = document.querySelector("#revision-rows");
  const title = document.querySelector("#revision-title");
  const summary = document.querySelector("#revision-summary");
  const slots = [...form.querySelectorAll(".revision-source")].map(node => ({
    file: node.querySelector(".revision-file"),
    tab: node.querySelector(".revision-tab"),
    sheet: node.querySelector(".revision-tab select"),
    text: node.querySelector("textarea"),
    columnSet: node.querySelector(".revision-columns"),
    model: node.querySelector(".revision-model"),
    quantity: node.querySelector(".revision-quantity"),
    header: node.querySelector(".revision-header input"),
    status: node.querySelector(".revision-source-status"),
    sheets: [],
    attempt: 0,
    pending: false,
  }));
  const kinds = {
    power: "Изменилось питание",
    quantity: "Изменилось количество",
    added: "Добавлено",
    removed: "Убрано",
    review: "На уточнение",
  };
  let comparison = null;
  let demo = false;

  if (location.hash === "#revision") disclosure.open = true;
  document.querySelector("[data-open-revision]").addEventListener("click", () => { disclosure.open = true; });

  function invalidate() {
    result.hidden = true;
    comparison = null;
  }

  function sourceOf(slot) {
    const sheet = slot.sheets[Number(slot.sheet.value)];
    if (!sheet) return { data: slot.text.value, label: "Вставленный список" };
    const label = [slot.file.files[0]?.name, sheet.sheet].filter(Boolean).join(" · ");
    return { data: sheet.data, label };
  }

  function columnControls(slot) {
    const { data } = sourceOf(slot);
    const table = Array.isArray(data) ? data : textTable(data);
    const hints = table && workbookColumns(table);
    slot.hints = hints;
    slot.columnSet.hidden = !hints;
    if (!hints) return;
    const options = () => hints.choices.map((choice, index) => new Option(choice, index));
    slot.model.replaceChildren(new Option("Выберите столбец", ""), ...options());
    slot.quantity.replaceChildren(new Option("Выберите столбец", ""), new Option("Без количества", "-1"), ...options());
    slot.model.value = hints.columns?.model >= 0 ? String(hints.columns.model) : "";
    slot.quantity.value = hints.columns?.quantity >= 0 ? String(hints.columns.quantity) : "";
    slot.header.checked = hints.header >= 0;
  }

  function resetFile(slot) {
    slot.attempt++;
    slot.pending = false;
    slot.sheets = [];
    slot.sheet.replaceChildren();
    slot.tab.hidden = true;
    slot.status.textContent = "";
    slot.file.value = "";
  }

  for (const slot of slots) {
    slot.file.addEventListener("change", async () => {
      invalidate();
      const file = slot.file.files[0];
      if (!file) return;
      const attempt = ++slot.attempt;
      demo = false;
      slot.sheets = [];
      slot.hints = null;
      slot.tab.hidden = true;
      slot.columnSet.hidden = true;
      slot.pending = true;
      slot.status.textContent = "Читаем файл…";
      try {
        const sheets = await readSpecificationFile(file);
        if (attempt !== slot.attempt) return;
        if (!sheets.length) throw new Error("Empty workbook");
        slot.sheets = sheets;
        slot.sheet.replaceChildren(...sheets.map((entry, index) => new Option(entry.sheet || file.name, index)));
        slot.tab.hidden = sheets.length <= 1;
        slot.text.value = "";
        slot.status.textContent = file.name;
        columnControls(slot);
      } catch {
        if (attempt !== slot.attempt) return;
        slot.status.textContent = "Файл не прочитан. Загрузите другой или вставьте строки.";
      } finally {
        if (attempt === slot.attempt) slot.pending = false;
      }
    });
    slot.text.addEventListener("input", () => {
      invalidate();
      demo = false;
      resetFile(slot);
      columnControls(slot);
    });
    slot.sheet.addEventListener("change", () => {
      invalidate();
      columnControls(slot);
    });
    slot.columnSet.addEventListener("change", invalidate);
  }

  function parseSlot(slot) {
    if (slot.pending) return null;
    const { data, label } = sourceOf(slot);
    let mapping;
    if (slot.hints) {
      if (slot.model.value === "" || slot.quantity.value === "") {
        slot.status.textContent = "Выберите столбцы артикула и количества.";
        return null;
      }
      if (slot.model.value === slot.quantity.value) {
        slot.status.textContent = "Выберите разные столбцы для артикула и количества.";
        return null;
      }
      mapping = {
        start: slot.header.checked ? Math.max(0, slot.hints.header) + 1 : 0,
        columns: {
          model: Number(slot.model.value),
          quantity: Number(slot.quantity.value),
          description: slot.hints.columns?.description ?? -1,
          unit: slot.hints.columns?.unit ?? -1,
        },
      };
    }
    const positions = parseSpecification(data, mapping);
    slot.status.textContent = positions.length
      ? `${label} · ${positions.length} ${countForm(positions.length, "positions")}`
      : slot.file.files[0] && !slot.sheets.length ? "Загрузите файл заново или вставьте строки."
        : "В списке нет позиций. Загрузите файл или вставьте строки.";
    return positions.length ? { label, positions } : null;
  }

  function compare(before, after) {
    const previous = new Map(before.filter(row => row.selected).map(row => [row.selected, row]));
    const current = new Map(after.filter(row => row.selected).map(row => [row.selected, row]));
    const changes = [];
    let same = 0;
    const add = (kind, a, b) => changes.push({ kind, a, b });
    for (const [sku, a] of previous) {
      const b = current.get(sku);
      if (!b) continue;
      if (rowStatus(a) !== "ready" || rowStatus(b) !== "ready") add("review", a, b);
      else if (a.quantity !== b.quantity) add("quantity", a, b);
      else same++;
    }
    const removed = new Map([...previous].filter(([sku]) => !current.has(sku)));
    const added = new Map([...current].filter(([sku]) => !previous.has(sku)));
    for (const [family, pair] of sourceFamilies) {
      if (pair.length !== 2 || !pair.includes(family + "_AC") || !pair.includes(family + "_DC")) continue;
      const matching = positions => positions.filter(row =>
        row.selected ? pair.includes(row.selected) : row.candidates.some(sku => pair.includes(sku)));
      const a = matching(before);
      const b = matching(after);
      if (a.length !== 1 || b.length !== 1 || !removed.has(a[0].selected) || !added.has(b[0].selected)) continue;
      add(rowStatus(a[0]) === "ready" && rowStatus(b[0]) === "ready" ? "power" : "review", a[0], b[0]);
      removed.delete(a[0].selected);
      added.delete(b[0].selected);
    }
    const openBefore = before.filter(row => !row.selected);
    const openAfter = after.filter(row => !row.selected);
    const groupOpen = positions => {
      const groups = new Map();
      for (const row of positions) {
        const key = normalizeText(row.label);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return groups;
    };
    const beforeGroups = groupOpen(openBefore);
    const afterGroups = groupOpen(openAfter);
    const matched = new Set();
    for (const a of openBefore) {
      const key = normalizeText(a.label);
      const candidates = afterGroups.get(key) ?? [];
      const b = candidates.length === 1 && beforeGroups.get(key).length === 1
        ? candidates[0] : null;
      if (b) matched.add(b);
      add("review", a, b);
    }
    for (const b of openAfter) if (!matched.has(b)) add("review", null, b);
    for (const a of removed.values()) add(rowStatus(a) === "ready" ? "removed" : "review", a, null);
    for (const b of added.values()) add(rowStatus(b) === "ready" ? "added" : "review", null, b);
    return { changes: changes.sort((a, b) => Object.keys(kinds).indexOf(a.kind) - Object.keys(kinds).indexOf(b.kind)), same };
  }

  function side(row, label) {
    if (!row) return `<div><small>${label}</small><p>—</p></div>`;
    const quantity = row.quantity == null ? "Количество уточнить" : `${row.quantity} шт.${row.quantityUncertain ? " · уточнить" : ""}`;
    const question = rowStatus(row) === "ready" ? "" : `<p>${escapeHtml(questionLabel(row))}</p>`;
    return `<div><small>${label}</small><strong>${escapeHtml(row.selected ?? row.label)}</strong><p>${quantity}</p>${question}</div>`;
  }

  function renderComparison() {
    const { changes, same } = comparison;
    const totals = Object.entries(kinds).map(([kind, label]) => {
      const count = changes.filter(change => change.kind === kind).length;
      return count ? `${label.toLowerCase()} — ${count}` : "";
    }).filter(Boolean);
    summary.textContent = [...totals, `без изменений — ${same}`].join(" · ");
    resultRows.innerHTML = changes.map(({ kind, a, b }) => `
      <article class="revision-change" data-kind="${kind}">
        <h4>${kinds[kind]}</h4>
        <div class="revision-pair">${side(a, "Было")}${side(b, "Стало")}</div>
        ${kind === "power" && /^MES2300-24P_/.test(b?.selected) ? `<a class="text-button" href="#mes2300" data-power-comparison>Сравнить разъёмы AC и DC в 3D <span aria-hidden="true">↗</span></a>` : ""}
        <details><summary>Исходные строки</summary><div class="revision-pair">
          <div><small>Предыдущая версия</small><p>${escapeHtml(a?.raw.join("\n") ?? "—")}</p></div>
          <div><small>Новая версия</small><p>${escapeHtml(b?.raw.join("\n") ?? "—")}</p></div>
        </div></details>
      </article>`).join("");
    result.hidden = false;
    title.focus();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const [before, after] = slots.map(parseSlot);
    if (!before || !after) return;
    comparison = { ...compare(before.positions, after.positions), before, after };
    renderComparison();
  });
  document.querySelector("#revision-example").addEventListener("click", () => {
    demo = true;
    const examples = [
      "MES2300-24P_AC — 12 шт.\nWEP-30L — 8 шт.\nRSM10PDAC1 — 4 шт.\nMES2300-48P — 3 шт.\nPM950-220/56 — 2 шт.\nКоммутатор для склада — 2 шт.",
      "RSM10PDAC1 — 10 шт.\nMES2300-24P_DC — 12 шт.\nКоммутатор для склада — 2 шт.\nWEP-30L — 14 шт.\nMES2300-48P — 4 шт.\nWOP-30LS — 2 шт.",
    ];
    slots.forEach((slot, index) => {
      resetFile(slot);
      slot.text.value = examples[index];
      columnControls(slot);
    });
    form.requestSubmit();
  });
  document.querySelector("#use-revision").addEventListener("click", () => {
    if (!comparison) return;
    stopUpload();
    setSheetRows(structuredClone(comparison.after.positions), demo ? "Учебный пример сравнения" : comparison.after.label, demo);
  });
  document.querySelector("#export-revision").addEventListener("click", () => {
    if (!comparison) return;
    const rawSheet = (name, revision) => ({
      name, columns: ["Источник", "Исходная строка", "Артикул", "Количество, шт.", "Вопрос менеджеру"],
      widths: [32, 63, 31, 18, 45],
      rows: revision.positions.map(row => [revision.label, row.raw.join("\n"), row.selected ?? "",
        row.quantity ?? "", rowStatus(row) === "ready" ? "" : questionLabel(row)]),
    });
    downloadWorkbook([{
      name: "Изменения",
      columns: ["Изменение", "Было", "Количество", "Стало", "Количество", "Исходная строка — было", "Исходная строка — стало"],
      widths: [25, 30, 17, 30, 17, 58, 58],
      rows: comparison.changes.map(({ kind, a, b }) => [kinds[kind], a?.selected ?? a?.label ?? "", a?.quantity ?? "",
        b?.selected ?? b?.label ?? "", b?.quantity ?? "", a?.raw.join("\n"), b?.raw.join("\n")]),
    }, rawSheet("Предыдущая версия", comparison.before), rawSheet("Новая версия", comparison.after)], "eltex-sravnenie.xlsx");
  });
})();
