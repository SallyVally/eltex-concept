"use strict";

const parseSpecification = makeArticleParser(productCatalog, sourceFamilies);
const intake = document.querySelector("#intake");
const listForm = document.querySelector("#list-form");
const helpForm = document.querySelector("#help-form");
const specInput = document.querySelector("#spec-input");
const helpInput = document.querySelector("#help-input");
const specError = document.querySelector("#spec-error");
const specFile = document.querySelector("#spec-file");
const pickFile = document.querySelector("#pick-file");
const columnMap = document.querySelector("#column-map");
const modelColumn = document.querySelector("#model-column");
const quantityColumn = document.querySelector("#quantity-column");
const columnHeader = document.querySelector("#column-header");
const columnStatus = document.querySelector("#column-status");
const fileStatus = document.querySelector("#file-status");
const fileSheets = document.querySelector("#file-sheets");
const fileSheet = document.querySelector("#file-sheet");
const sheet = document.querySelector("#sheet");
const sheetTitle = document.querySelector("#sheet-title");
const editSource = document.querySelector("#edit-source");
const reviewSource = document.querySelector("#review-source");
const questions = document.querySelector("#review-questions");
const questionRows = document.querySelector("#question-rows");
const confirmed = document.querySelector("#review-confirmed");
const confirmedRows = document.querySelector("#confirmed-rows");
const confirmedCount = document.querySelector("#confirmed-count");
const sheetSummary = document.querySelector("#sheet-summary");
const reviewFooter = document.querySelector("#review-footer");
const reviewFooterCount = document.querySelector("#review-footer-count");
const catalogSearch = document.querySelector("#catalog-search");
const catalogRows = document.querySelector("#catalog-rows");
const catalogMore = document.querySelector("#catalog-more");
const catalogFilters = document.querySelector(".catalog-filters");
const cancelMatch = document.querySelector("#cancel-match");
const mobileNavigation = document.querySelector(".mobile-navigation");
const quoteDialog = document.querySelector("#quote-dialog");
const projectDialog = document.querySelector("#case-dialog");
const quoteNote = document.querySelector("#quote-note");
const replyContact = document.querySelector("#reply-contact");
const quotePreview = document.querySelector("#quote-preview");
const quoteSummary = document.querySelector("#quote-summary");
const quoteStatus = document.querySelector("#quote-status");
const openEmail = document.querySelector("#open-email");
const saveDraft = document.querySelector("#download");
const copyDraft = document.querySelector("#copy-draft");
const undoSheet = document.querySelector("#undo-sheet");
const exportSheet = document.querySelector("#export-sheet");
const clearSheet = document.querySelector("#clear-sheet");
const worksheetShortcut = document.querySelector("#worksheet-shortcut");
const mastheadQuote = document.querySelector("#masthead-quote");
const worksheetFeedback = document.querySelector("#worksheet-feedback");
const sheetStorageKey = "eltex-corporate.worksheet.v1";
const sheetHistory = [];

let rows = [];
let sourceLabel = "";
let usingExample = false;
let editor = null;
let workbook = null;
let columnSelection = null;
let uploadId = 0;
let matchRow;
let catalogLimit = 0;
let catalogCategory = "";
let manualId = 0;
let quoteRows = [];
let quoteContext = "";
let worksheetNotes = [];
let currentCase = projectCases.etm;

function escapeHtml(text) {
  const marks = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(text).replace(/[&<>"']/gu, character => marks[character]);
}

function countForm(number, word) {
  const endings = {
    positions: ["позиция", "позиции", "позиций"],
    matches: ["совпадение", "совпадения", "совпадений"],
    articles: ["артикул", "артикула", "артикулов"],
  };
  const last = number % 10;
  const teens = number % 100;
  return endings[word][teens >= 11 && teens <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2];
}

function rowStatus(row) {
  if (!row.candidates.length) return "unknown";
  if (!row.selected) return "variant";
  if (!row.quantity || row.quantityUncertain) return "quantity";
  return "ready";
}

function comparesPower(row) {
  return row.candidates.length > 1 && row.candidates.every(option => /_(?:AC|DC)$/u.test(option));
}

function questionLabel(row) {
  switch (rowStatus(row)) {
    case "unknown": return row.reason ?? "Уточнить модель";
    case "variant": return comparesPower(row) ? "Уточнить питание" : "Уточнить исполнение";
    case "quantity": return row.quantityReason || "Уточнить количество";
    default: return "Проверено";
  }
}

function variantCard(row, sku) {
  const item = productCatalog.get(sku);
  const checked = row.selected === sku;
  const revision = /rev\..+$/iu.exec(sku)?.[0];
  const fallback = sku.endsWith("_AC") ? "Переменный ток" : sku.endsWith("_DC") ? "Постоянный ток" : revision ?? item.title;
  return `
    <article class="variant">
      <button class="variant-choice" type="button" data-choice="${escapeHtml(sku)}" data-row="${row.id}" aria-pressed="${checked}">
        <span class="variant-type">${escapeHtml(item.power ?? fallback)}</span>
        <strong>${escapeHtml(sku)}</strong>
        ${item.powerNote ? `<small>${escapeHtml(item.powerNote)}</small>` : ""}
        <span class="choice-state" aria-hidden="true">${checked ? "✓" : ""}</span>
      </button>
      <a class="variant-source" href="${escapeHtml(item.url)}" target="_blank" rel="noopener" aria-label="Характеристики ${escapeHtml(sku)}">Параметры ↗</a>
    </article>
  `;
}

function rowEditor(row, name) {
  if (editor?.row !== row.id) return "";
  if (editor.kind === "version") {
    const specs = productCatalog.get(row.candidates[0])?.summary;
    return `
      <div class="row-expansion" id="detail-${row.id}">
        <div class="comparison-head"><strong>${comparesPower(row) ? "Какое питание на объекте?" : "Какое исполнение нужно?"}</strong>${specs ? `<span>${escapeHtml(specs)}</span>` : ""}</div>
        <div class="variant-grid">${row.candidates.map(sku => variantCard(row, sku)).join("")}</div>
      </div>
    `;
  }
  return `
    <form class="row-expansion quantity-editor" id="detail-${row.id}" data-edit-quantity="${row.id}">
      <label for="quantity-${row.id}">Количество, шт.<span class="sr-only"> ${escapeHtml(name)}</span></label>
      <input id="quantity-${row.id}" type="number" inputmode="numeric" min="1" max="${quantityLimit}" step="1" value="${row.quantity ?? ""}" required>
      <button class="button button-dark" type="submit">Сохранить</button>
    </form>
  `;
}

function editorButton(row, kind, text, label = text) {
  const expanded = editor?.row === row.id && editor.kind === kind;
  return `<button type="button" class="button button-review" data-editor="${kind}" data-row="${row.id}" aria-label="${escapeHtml(label)}" aria-expanded="${expanded}" ${expanded ? `aria-controls="detail-${row.id}"` : ""}>${text}</button>`;
}

function sheetRow(row) {
  const product = productCatalog.get(row.selected);
  const name = product?.sku ?? row.label;
  const state = rowStatus(row);
  let action = "";
  if (row.deferred) {
    action = `<button type="button" class="button button-review" data-resume="${row.id}">Уточнить сейчас</button>`;
  } else if (state === "unknown") {
    action = `<a class="button button-review" href="#catalog" data-match="${row.id}" aria-label="Указать артикул для ${escapeHtml(name)}">Указать артикул ↗</a>`;
  } else if (state === "variant") {
    action = editorButton(row, "version", comparesPower(row) ? "Выбрать питание" : "Выбрать исполнение");
  } else if (state === "quantity") {
    action = editorButton(row, "quantity", "Указать количество");
  }

  const changeQuantity = state === "quantity" && !row.deferred ? "" : editorButton(row, "quantity",
    row.quantity ? `${row.quantity} шт.${row.quantityUncertain ? "?" : ""}` : "Кол-во —", `Изменить количество ${name}`);
  const original = row.raw.length > 1 || row.raw[0]?.trim() !== name ? row.raw.map(escapeHtml).join("\n") : "";
  const heading = product
    ? `<a href="${escapeHtml(product.url)}" data-article="${escapeHtml(product.sku)}">${escapeHtml(name)} <span aria-hidden="true">↗</span></a>`
    : `<strong>${escapeHtml(name)}</strong>`;
  const meta = product ? [product.title, product.power].filter(Boolean).join(" · ") : (state === "variant" ? comparesPower(row) ? "Питание не указано" : "Есть несколько исполнений" : row.reason);
  return `
    <article class="sheet-row review-row" id="${row.id}">
      <div class="review-row-main">
        <div class="row-label">
          ${heading}
          ${meta ? `<small>${escapeHtml(meta)}</small>` : ""}
          ${state === "quantity" && row.quantityReason ? `<small class="manager-note">${escapeHtml(row.quantityReason)}</small>` : ""}
          ${row.deferred ? '<small class="manager-note">Уточнить у менеджера</small>' : ""}
        </div>
        <div class="review-quantity">${changeQuantity}</div>
        <div class="review-row-actions">
          ${action}
          ${state === "ready" && row.candidates.length > 1 ? editorButton(row, "version", "Исполнение", `Изменить исполнение ${name}`) : ""}
          ${state !== "ready" && !row.deferred ? `<button type="button" class="text-button manager-action" data-defer="${row.id}" aria-label="Уточнить у менеджера, ${escapeHtml(name)}">Уточнить у менеджера</button>` : ""}
        </div>
        <button type="button" class="icon-button remove" data-remove="${row.id}" aria-label="Удалить ${escapeHtml(name)}">×</button>
      </div>
      ${rowEditor(row, name)}
      ${state !== "ready" && original ? `
        <details class="review-origin">
          <summary>Исходный текст</summary>
          <p>${original}</p>
        </details>
      ` : ""}
    </article>
  `;
}

function renderSheet() {
  worksheetNotes = worksheetNotes.filter(note => rows.some(row => note.articles.includes(row.selected)));
  const checked = rows.filter(row => rowStatus(row) === "ready");
  const pending = rows.filter(row => rowStatus(row) !== "ready");
  questionRows.innerHTML = pending.map(sheetRow).join("");
  confirmedRows.innerHTML = checked.map(sheetRow).join("");
  confirmedCount.textContent = checked.length;
  questions.hidden = !pending.length;
  confirmed.hidden = !checked.length;
  if (!pending.length && checked.length) confirmed.open = true;
  reviewFooter.hidden = !rows.length;
  reviewSource.textContent = sourceLabel;
  reviewSource.hidden = !sourceLabel;
  const handedOff = pending.filter(row => row.deferred).length;
  const followup = pending.length ? ` · ${pending.length} на уточнение` : "";
  sheetSummary.textContent = rows.length
    ? `${checked.length} из ${rows.length} без уточнений${followup}${handedOff ? `, из них ${handedOff} менеджеру` : ""}`
    : "В ведомости пока нет позиций.";
  reviewFooterCount.textContent = `${rows.length} ${countForm(rows.length, "positions")} в запросе`;
  undoSheet.disabled = !sheetHistory.length;
  exportSheet.disabled = !rows.length;
  clearSheet.disabled = !rows.length;
  document.querySelector("#sheet-kit").hidden = usingExample || !rows.some(row =>
    row.candidates.some(sku => productInfo.has(sku) || /^RSM10PDAC[12]$/.test(sku)));
  if (!rows.length) openIntake(true);
  intake.querySelector(".intake-notice").hidden = !rows.length;
  document.querySelector(".sheet-menu").hidden = !rows.length;
  undoSheet.hidden = !sheetHistory.length;
  exportSheet.hidden = !rows.length;
  updateWorksheetLinks();
  document.dispatchEvent(new Event("worksheetchange"));
}

function snapshotSheet() {
  return { rows, sourceLabel, usingExample, manualId, worksheetNotes, confirmedOpen: confirmed.open };
}

function rememberSheet() {
  sheetHistory.push(structuredClone(snapshotSheet()));
  if (sheetHistory.length > 12) sheetHistory.shift();
}

function saveSheet() {
  try {
    if (!usingExample && !sheet.hidden) localStorage.setItem(sheetStorageKey, JSON.stringify(snapshotSheet()));
  } catch {}
}

function applySheet(snapshot) {
  ({ rows, sourceLabel, usingExample, manualId, worksheetNotes = [] } = snapshot);
  confirmed.open = snapshot.confirmedOpen;
  editor = null;
  matchRow = null;
  renderCatalog();
}

function restoreSheet() {
  let snapshot;
  try { snapshot = JSON.parse(localStorage.getItem(sheetStorageKey)); }
  catch { return; }
  if (!snapshot || !Array.isArray(snapshot.rows) || snapshot.usingExample) return;
  if (!snapshot.rows.length) {
    sheetSummary.textContent = "В ведомости пока нет позиций.";
    return;
  }
  applySheet(snapshot);
  sheet.hidden = false;
  openIntake(false);
  renderSheet();
}

function openIntake(open) {
  intake.hidden = !open;
  document.querySelector(".specification-heading").hidden = !open;
  editSource.textContent = open ? "Свернуть ввод" : "Заменить список";
  editSource.setAttribute("aria-expanded", String(open));
}

function showMode(list) {
  for (const button of intake.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String((button.dataset.mode === "list") === list));
  }
  listForm.hidden = !list;
  helpForm.hidden = list;
}

function revealSheet({ scroll = true } = {}) {
  sheet.hidden = false;
  if (scroll || (!specInput.value && !workbook && !columnSelection && !helpInput.value && !pickFile.disabled)) openIntake(!rows.length);
  renderSheet();
  saveSheet();
  if (!scroll) return;
  document.dispatchEvent(new CustomEvent("worksheetopen", { detail: rows.length ? "#sheet-title" : "#specification" }));
  if (!rows.length) {
    intake.scrollIntoView();
    pickFile.focus({ preventScroll: true });
    return;
  }
  sheetTitle.focus({ preventScroll: true });
  sheet.scrollIntoView();
}

function importRows(source, label, example = false, mapping = null) {
  const imported = parseSpecification(source, mapping);
  if (!imported.length) return false;
  setSheetRows(imported, label, example);
  return true;
}

function setSheetRows(nextRows, label, example = false) {
  rememberSheet();
  rows = nextRows;
  sourceLabel = label;
  usingExample = example;
  worksheetNotes = [];
  editor = null;
  confirmed.open = false;
  if (matchRow) {
    matchRow = null;
    renderCatalog();
  }
  revealSheet();
}

function setFileStatus(message) {
  fileStatus.textContent = message;
  fileStatus.hidden = !message;
}

function stopUpload() {
  uploadId++;
  workbook = null;
  closeColumns();
  fileSheets.hidden = true;
  pickFile.disabled = false;
  setFileStatus("");
}

function closeColumns() {
  columnSelection = null;
  columnMap.hidden = true;
  columnStatus.hidden = true;
}

function applySource(source, label, fromFile, mapping = null) {
  if (!importRows(source, label, false, mapping)) return false;
  stopUpload();
  if (fromFile) specInput.value = "";
  specError.hidden = true;
  return true;
}

function reviewInput(source, label, fromFile) {
  const hints = Array.isArray(source) ? workbookColumns(source) : null;
  if (!hints) return applySource(source, label, fromFile);

  columnSelection = { source, label, fromFile, hints };
  document.querySelector("#column-source").textContent = label;
  modelColumn.replaceChildren(new Option("Выберите столбец", ""),
    ...hints.choices.map((choice, index) => new Option(choice, index)));
  quantityColumn.replaceChildren(new Option("Выберите столбец", ""), new Option("Ввести количество позже", "-1"),
    ...hints.choices.map((choice, index) => new Option(choice, index)));
  modelColumn.value = hints.columns?.model >= 0 ? String(hints.columns.model) : "";
  quantityColumn.value = hints.columns?.quantity >= 0 ? String(hints.columns.quantity) : "";
  columnHeader.checked = hints.header >= 0;
  columnStatus.hidden = true;
  columnMap.hidden = false;
  setFileStatus("");
  modelColumn.focus();
  return true;
}

function useSheet(work, index) {
  const current = work.sheets[index];
  const label = work.sheets.length === 1 ? work.name : work.name + " · " + current.sheet;
  if (!reviewInput(current.data, label, true)) {
    closeColumns();
    setFileStatus("На этом листе нет позиций. Выберите другой лист или файл.");
  }
}

function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder("utf-16le").decode(buffer);
  if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1251").decode(buffer);
  }
}

async function readSpecificationFile(file) {
  const format = file.name.toLowerCase().split(".").pop();
  if (format === "xlsx") return EltexExcel.readWorkbook(file);
  if (!["csv", "tsv", "txt"].includes(format)) throw new Error("Unsupported specification format");
  const body = decodeText(await file.arrayBuffer());
  return [{ sheet: "", data: textTable(body, format) ?? body }];
}

async function readFile(file) {
  stopUpload();
  const format = file.name.toLowerCase().split(".").pop();
  if (!["xlsx", "csv", "tsv", "txt"].includes(format)) {
    setFileStatus("Выберите XLSX, CSV, TSV или TXT. Текст из других документов можно вставить.");
    return;
  }
  const attempt = uploadId;
  setFileStatus("Читаем файл…");
  pickFile.disabled = true;
  try {
    const sheets = await readSpecificationFile(file);
    if (attempt !== uploadId) return;
    if (!sheets.length) {
      setFileStatus("В файле нет листов. Выберите другую таблицу.");
    } else if (sheets.length === 1) {
      useSheet({ name: file.name, sheets }, 0);
    } else {
      workbook = { name: file.name, sheets };
      document.querySelector("#file-name").textContent = file.name;
      fileSheet.replaceChildren(...sheets.map((entry, index) => new Option(entry.sheet, index)));
      fileSheets.hidden = false;
      setFileStatus("");
      fileSheet.focus();
    }
  } catch {
    if (attempt === uploadId) setFileStatus("Не удалось открыть файл. Выберите другой или вставьте строки.");
  } finally {
    if (attempt === uploadId) pickFile.disabled = false;
  }
}

function addKnownArticle(sku, quantity, stagedRows = rows) {
  const known = stagedRows.find(row => row.selected === sku);
  if (known) {
    const amount = (known.quantity ?? 0) + quantity;
    known.quantity = amount <= quantityLimit ? amount : null;
    known.quantityUncertain ||= amount > quantityLimit;
    known.raw.push(`${sku} — добавлено ${quantity} шт.`);
  } else {
    stagedRows.push({
      id: `added-${++manualId}`, label: sku, candidates: [sku], selected: sku,
      quantity, quantityUncertain: false, raw: [`${sku} — ${quantity} шт.`],
    });
  }
}

function worksheetParts(requirements, installed = []) {
  const required = new Map();
  const onSite = new Map();
  for (const [sku, quantity] of requirements) required.set(sku, (required.get(sku) ?? 0) + quantity);
  for (const [sku, quantity] of installed) onSite.set(sku, (onSite.get(sku) ?? 0) + quantity);
  const worksheet = usingExample ? [] : rows;
  return Array.from(required, ([sku, quantity]) => {
    const installedQuantity = onSite.get(sku) ?? 0;
    let onSheet = 0;
    let unresolved = false;
    for (const row of worksheet) {
      if (row.selected === sku && rowStatus(row) === "ready") onSheet += row.quantity;
      else if (row.selected === sku || (!row.selected && row.candidates.includes(sku))) unresolved = true;
    }
    const needed = Math.max(0, quantity - onSheet - installedQuantity);
    return { item: productCatalog.get(sku), quantity, onSheet, installedQuantity, needed, pending: needed > 0 && unresolved };
  });
}

function addWorksheetParts(parts, label, context = "", { scroll = true } = {}) {
  rememberSheet();
  if (scroll) {
    stopUpload();
    matchRow = null;
  }
  for (const [sku, quantity] of parts) addToSheet(sku, quantity, label);
  if (context && !worksheetNotes.some(note => note.context === context)) {
    worksheetNotes.push({ articles: parts.map(([sku]) => sku), context });
  }
  confirmed.open = true;
  if (scroll) renderCatalog();
  revealSheet({ scroll });
}

function addFromCatalog(sku, quantity, label) {
  addWorksheetParts([[sku, quantity]], label, "", { scroll: false });
  const total = catalogWorksheetItems().get(sku);
  worksheetFeedback.textContent = total.pending
    ? `${sku}. Добавлено ${quantity} шт. Итоговое количество нужно уточнить.`
    : `${sku}. Добавлено ${quantity} шт., всего в ведомости ${total.quantity} шт.`;
}

function getCatalogMatches() {
  const query = catalogSearch.value.trim();
  if (!query && !catalogCategory) {
    const featured = ["WEP-30L", "MES2300-24P_AC", "RSM10W24L20", "RSM10PDAC1", "ESR-21", "TAU-8.IP", "WEP-3ax", "MES2300-48P"];
    return [...featured.map(sku => productCatalog.get(sku)).filter(Boolean),
      ...Array.from(productCatalog.values()).filter(product => !featured.includes(product.sku))
        .sort((a, b) => Number(photographedProducts.has(b.sku)) - Number(photographedProducts.has(a.sku)))];
  }
  const key = modelKey(query);
  const lowercase = query.toLowerCase();
  return Array.from(productCatalog.values()).filter(product =>
    (!catalogCategory || product.category === catalogCategory) && (
      !query || (key.length > 0 && modelKey(product.sku).includes(key)) ||
      product.title.toLowerCase().includes(lowercase) || product.category.toLowerCase().includes(lowercase)
    )
  ).sort((left, right) => Number(modelKey(right.sku) === key) - Number(modelKey(left.sku) === key));
}

function catalogProductLink(product) {
  const sku = escapeHtml(product.sku);
  const image = photographedProducts.has(product.sku) ? `<span class="catalog-photo" data-photo="${sku}" aria-hidden="true"></span>` : "";
  const family = /^RSM10PDAC/.test(product.sku) ? "Кабели DAC" : product.category;
  const text = `<span class="catalog-name"><span class="catalog-family">${escapeHtml(family)}</span><strong>${sku}</strong><span aria-hidden="true">↗</span>${liveProducts.has(product.sku) ? '<small class="catalog-3d">3D</small>' : ""}<span class="catalog-description">${escapeHtml(product.title)}${product.power ? ` · ${escapeHtml(product.power)}` : ""}</span></span>`;
  if (productInfo.has(product.sku)) return `<a class="catalog-product-link" href="#mes2300" data-mes2300-sku="${sku}">${image}${text}</a>`;
  return `<a class="catalog-product-link" href="${escapeHtml(product.url)}" data-article="${sku}">${image}${text}</a>`;
}

function catalogWorksheetItems() {
  const items = new Map();
  if (usingExample) return items;
  for (const row of rows) {
    if (!row.selected) continue;
    const item = items.get(row.selected) ?? { quantity: 0, pending: false };
    if (rowStatus(row) === "ready") item.quantity += row.quantity;
    else item.pending = true;
    items.set(row.selected, item);
  }
  return items;
}

function updateCatalogWorksheet() {
  const items = catalogWorksheetItems();
  for (const status of catalogRows.querySelectorAll("[data-on-sheet]")) {
    const item = items.get(status.dataset.onSheet);
    const message = item?.pending ? "Кол-во уточняется" : item ? `${item.quantity} шт. в ведомости` : "";
    status.hidden = !message;
    status.textContent = message;
  }
}

function updateWorksheetLinks() {
  worksheetShortcut.hidden = !rows.length;
  const next = document.querySelector(".catalog-next");
  next.href = rows.length && !usingExample ? "#sheet-title" : "#selection";
  next.firstChild.nodeValue = rows.length && !usingExample ? "Перейти к ведомости " : "Подобрать оборудование ";
  worksheetShortcut.querySelector("b").textContent = rows.length.toLocaleString("ru-RU");
  const qualifier = usingExample ? "учебный пример, " : "";
  worksheetShortcut.setAttribute("aria-label", `Ведомость, ${qualifier}${rows.length} ${countForm(rows.length, "positions")}`);
  mastheadQuote.hidden = !worksheetShortcut.hidden;
  updateCatalogWorksheet();
}

function renderCatalog() {
  const matches = getCatalogMatches();
  const editedRow = rows.find(row => row.id === matchRow);
  const browsing = !catalogSearch.value.trim() && !catalogCategory && !editedRow;
  const limit = catalogLimit || (browsing ? 4 : 8);
  const matchCount = `${matches.length.toLocaleString("ru-RU")} ${countForm(matches.length, "matches")}`;
  const message = editedRow ? `Укажите артикул для строки «${editedRow.label}».`
    : browsing && !catalogLimit ? "Популярное оборудование" : matchCount;
  document.querySelector("#catalog-count").textContent = message;
  for (const button of catalogFilters.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.category === catalogCategory));
  }
  cancelMatch.hidden = !editedRow;
  catalogRows.dataset.featured = String(browsing);
  catalogRows.innerHTML = matches.length ? matches.slice(0, limit).map((product, index) => `
    <article class="catalog-row${photographedProducts.has(product.sku) && (!browsing || index < 8) ? " has-photo" : ""}">
      ${catalogProductLink(product)}
      <div class="catalog-add">
        <button type="button" class="button button-outline" data-add="${escapeHtml(product.sku)}" aria-label="${editedRow ? "Выбрать" : "Добавить"} ${escapeHtml(product.sku)}">${editedRow ? "Выбрать" : "В ведомость +"}</button>
        ${editedRow ? "" : `<small data-on-sheet="${escapeHtml(product.sku)}" hidden></small>`}
      </div>
    </article>
  `).join("") : '<div class="catalog-empty"><p>Совпадений в каталоге не найдено.</p><button class="text-button" type="button" data-clear-catalog>Сбросить поиск и фильтр</button></div>';
  catalogMore.dataset.limit = limit;
  catalogMore.hidden = matches.length <= limit;
  updateCatalogWorksheet();
}

function showCase(key) {
  currentCase = projectCases[key] ?? projectCases.etm;
  projectDialog.dataset.case = key;
  document.querySelector("#case-title").textContent = currentCase.title;
  document.querySelector("#case-description").textContent = currentCase.description;
  document.querySelector("#case-source").href = currentCase.url;
  document.querySelector("#case-rows").innerHTML = currentCase.items.map(([sku, quantity]) => `
    <div class="case-row"><div><strong>${escapeHtml(sku)}</strong><span>${escapeHtml(productCatalog.get(sku)?.title ?? "")}</span></div><b>${quantity} шт.</b></div>
  `).join("");
  projectDialog.scrollTop = 0;
  projectDialog.showModal();
}

function focusSearch(target = null) {
  matchRow = target;
  if (target) {
    catalogCategory = "";
    catalogSearch.value = "";
  }
  catalogLimit = 0;
  renderCatalog();
  document.querySelector("#catalog").scrollIntoView();
  catalogSearch.focus({ preventScroll: true });
}

function readyLines(activeRows) {
  const confirmed = new Map();
  for (const row of activeRows) {
    if (rowStatus(row) !== "ready") continue;
    confirmed.set(row.selected, (confirmed.get(row.selected) ?? 0) + row.quantity);
  }
  return [...confirmed].map(([sku, quantity]) => `• ${sku} — ${quantity} шт.`);
}

function getDraftText() {
  const lines = ["Запрос на КП для «Элтекс Коммуникации»"];
  const contact = replyContact.value.trim();
  const note = quoteNote.value.trim();
  if (contact) lines.push(`Контакт для ответа: ${contact}`);
  if (quoteContext) lines.push("", quoteContext);
  const ready = readyLines(quoteRows);
  if (ready.length) lines.push("", "Проверенные позиции", ...ready);
  const pending = quoteRows.filter(row => rowStatus(row) !== "ready");
  if (pending.length) {
    lines.push("", "Позиции на уточнение");
    for (const row of pending) {
      const state = rowStatus(row);
      const input = row.selected ?? row.label;
      const amount = row.quantity && !row.quantityUncertain ? `${row.quantity} шт.`
        : row.quantity ? `${row.quantity} шт. указано, итог уточнить` : "количество уточнить";
      const versions = state === "variant" ? ` (${row.candidates.join(" / ")})` : "";
      lines.push(`• ${input} — ${amount}. ${questionLabel(row)}${versions}.`);
      lines.push(...row.raw.map(raw => "  " + raw));
    }
  }
  if (note) lines.push("", "Комментарий", note);
  return lines.join("\n");
}

function updateDraft() {
  const ready = quoteRows.filter(row => rowStatus(row) === "ready").length;
  const pending = quoteRows.length - ready;
  const body = getDraftText();
  quoteSummary.textContent = quoteRows.length ? `${ready} без уточнений · ${pending} на уточнение` : "";
  quoteSummary.hidden = !quoteRows.length;
  quotePreview.value = body;
  const empty = !quoteRows.length && !quoteNote.value.trim() && !quoteContext;
  const example = usingExample && quoteRows.length > 0;
  const email = `mailto:${salesEmail}?subject=${encodeURIComponent("Запрос на КП · оборудование Eltex")}&body=${encodeURIComponent(body)}`;
  openEmail.href = empty || example ? "#" : email;
  openEmail.setAttribute("aria-disabled", String(empty || example));
  saveDraft.disabled = empty;
  copyDraft.disabled = empty;
}

function showQuote(help = false, { context = "", title = "Черновик запроса", includeSheet = true, attachments = false } = {}) {
  quoteRows = !includeSheet || ((help || context) && usingExample) ? [] : rows.slice();
  const supplemental = worksheetNotes.filter(note => quoteRows.some(row => note.articles.includes(row.selected)));
  quoteContext = [...new Set([context, ...supplemental.map(note => note.context)].filter(Boolean))].join("\n\n");
  document.querySelector("#quote-title").textContent = title;
  document.querySelector("#download-request-package").hidden = !attachments;
  if (help) quoteNote.value = helpInput.value.trim();
  else if (context) quoteNote.value = "";
  quoteNote.placeholder = !quoteRows.length && !help ? "Опишите, для какого объекта нужно оборудование" : "Сроки, адрес поставки или вопрос по оборудованию";
  quoteStatus.textContent = usingExample && quoteRows.length
    ? "Это учебная ведомость. Загрузите свой список, чтобы открыть письмо."
    : attachments ? "Откройте черновик письма и приложите планы вручную или скачайте архив с запросом и файлами."
    : "Кнопка «Открыть в почте» создаёт черновик письма.";
  updateDraft();
  quoteDialog.scrollTop = 0;
  quoteDialog.showModal();
}

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadWorkbook(sheets, name) {
  downloadFile(new Blob([EltexXlsx.writeWorkbook(sheets)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }), name);
}

function exportDraft() {
  downloadFile(new Blob(["\uFEFF", getDraftText().replace(/\n/gu, "\r\n")], { type: "text/plain;charset=utf-8" }),
    "eltex-zapros-kp.txt");
  quoteStatus.textContent = "Файл подготовлен. Проверьте загрузки браузера.";
}

function focusReview(rowId) {
  const preferred = rowId ? document.getElementById(rowId)?.querySelector(".review-row-actions .button") : null;
  const next = questionRows.querySelector(".review-row-actions .button");
  (preferred ?? next ?? sheetTitle).focus();
}

document.querySelector("[data-index-size]").textContent = productCatalog.size.toLocaleString("ru-RU");
document.querySelector(".catalog-total span").textContent = countForm(productCatalog.size, "articles");
renderCatalog();
restoreSheet();

undoSheet.addEventListener("click", () => {
  const snapshot = sheetHistory.pop();
  if (!snapshot) return;
  stopUpload();
  applySheet(snapshot);
  revealSheet();
});
clearSheet.addEventListener("click", () => {
  stopUpload();
  setSheetRows([], "");
});
exportSheet.addEventListener("click", () => {
  downloadWorkbook([{
    name: "Ведомость",
    columns: ["Исходная строка", "Артикул", "Количество, шт.", "Вопрос менеджеру"],
    widths: [64, 32, 19, 53],
    rows: rows.map(row => [row.raw.join("\n"), row.selected ?? "", row.quantity ?? "",
      rowStatus(row) === "ready" ? "" : [
        questionLabel(row), !row.selected && row.candidates.length ? row.candidates.join(" / ") : "",
      ].filter(Boolean).join(" · ")]),
  }], "eltex-vedomost.xlsx");
});
confirmed.addEventListener("toggle", () => { if (!usingExample && !sheet.hidden) saveSheet(); });

pickFile.addEventListener("click", () => specFile.click());
for (const name of ["dragover", "drop"]) {
  pickFile.addEventListener(name, event => {
    event.preventDefault();
    if (pickFile.disabled) return;
    if (name === "dragover") {
      pickFile.classList.add("is-over");
      event.dataTransfer.dropEffect = "copy";
    } else {
      pickFile.classList.remove("is-over");
      const files = event.dataTransfer.files;
      if (files.length === 1) readFile(files[0]);
      else setFileStatus("Перетащите один файл со списком оборудования.");
    }
  });
}
pickFile.addEventListener("dragleave", () => pickFile.classList.remove("is-over"));
specFile.addEventListener("change", () => {
  const file = specFile.files[0];
  specFile.value = "";
  if (file) readFile(file);
});
document.querySelector("#read-sheet").addEventListener("click", () => {
  if (workbook) useSheet(workbook, Number(fileSheet.value));
});
fileSheet.addEventListener("change", closeColumns);
document.querySelector("#cancel-columns").addEventListener("click", () => {
  const origin = columnSelection?.fromFile ? workbook ? fileSheet : pickFile : specInput;
  closeColumns();
  origin.focus();
});
document.querySelector("#apply-columns").addEventListener("click", () => {
  if (!columnSelection) return;
  if (!modelColumn.value || !quantityColumn.value || modelColumn.value === quantityColumn.value) {
    columnStatus.textContent = "Выберите разные столбцы для артикула и количества.";
    columnStatus.hidden = false;
    return;
  }
  const { source, label, fromFile, hints } = columnSelection;
  const header = hints.header >= 0 ? hints.header : hints.first;
  const mapping = {
    start: header + (columnHeader.checked ? 1 : 0),
    columns: { ...hints.columns, model: Number(modelColumn.value), quantity: Number(quantityColumn.value) },
  };
  if (!applySource(source, label, fromFile, mapping)) {
    columnStatus.textContent = "После выбора столбцов позиций нет. Проверьте столбцы и заголовки.";
    columnStatus.hidden = false;
  }
});

editSource.addEventListener("click", () => {
  const open = intake.hidden;
  openIntake(open);
  if (open) {
    showMode(true);
    intake.scrollIntoView();
    pickFile.focus({ preventScroll: true });
  } else {
    stopUpload();
    sheetTitle.focus();
  }
});

listForm.addEventListener("submit", event => {
  event.preventDefault();
  stopUpload();
  const text = specInput.value;
  if (!reviewInput(textTable(text) ?? text, "Вставленный список", false)) {
    specError.textContent = "Вставьте строки с оборудованием или загрузите файл.";
    specError.hidden = false;
    specInput.focus();
  }
});
specInput.addEventListener("input", () => {
  specError.hidden = true;
  if (columnSelection && !columnSelection.fromFile) closeColumns();
});
document.querySelector("#load-example").addEventListener("click", () => {
  stopUpload();
  specError.hidden = true;
  importRows(exampleSpecification, "Учебный пример", true);
});

helpForm.addEventListener("submit", event => {
  event.preventDefault();
  if (!helpInput.value.trim()) {
    helpInput.setCustomValidity("Опишите задачу, чтобы подготовить запрос.");
    helpInput.reportValidity();
    return;
  }
  showQuote(true);
});
helpInput.addEventListener("input", () => helpInput.setCustomValidity(""));
catalogSearch.addEventListener("input", () => { catalogLimit = 0; renderCatalog(); });
catalogMore.addEventListener("click", () => { catalogLimit = Number(catalogMore.dataset.limit) + 12; renderCatalog(); });
cancelMatch.addEventListener("click", () => {
  const row = matchRow;
  matchRow = null;
  renderCatalog();
  focusReview(row);
});
replyContact.addEventListener("input", updateDraft);
quoteNote.addEventListener("input", updateDraft);
saveDraft.addEventListener("click", exportDraft);
copyDraft.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(quotePreview.value);
    quoteStatus.textContent = "Текст запроса скопирован.";
  } catch {
    quotePreview.focus();
    quotePreview.select();
    quoteStatus.textContent = "Текст выделен. Скопируйте его из поля или скачайте TXT.";
  }
});
openEmail.addEventListener("click", event => {
  if (openEmail.getAttribute("aria-disabled") === "true") event.preventDefault();
});

sheet.addEventListener("submit", event => {
  const form = event.target;
  if (!form.matches("[data-edit-quantity]")) return;
  event.preventDefault();
  if (!form.reportValidity()) return;
  const row = rows.find(item => item.id === form.dataset.editQuantity);
  if (!row) return;
  rememberSheet();
  row.quantity = form.querySelector("input").valueAsNumber;
  row.quantityUncertain = false;
  row.quantityReason = "";
  if (rowStatus(row) === "ready") row.deferred = false;
  editor = null;
  renderSheet();
  saveSheet();
  focusReview(row.id);
});

sheet.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const row = rows.find(item => item.id === (button.dataset.row ?? button.dataset.defer ?? button.dataset.resume ?? button.dataset.remove));
  if (!row) return;

  if (button.matches("[data-editor]")) {
    const kind = button.dataset.editor;
    const wasOpen = editor?.row === row.id && editor.kind === kind;
    editor = wasOpen ? null : { row: row.id, kind };
    renderSheet();
    const rowNode = document.getElementById(row.id);
    const focus = wasOpen ? null : rowNode.querySelector('[data-edit-quantity] input, [data-choice]');
    (focus ?? rowNode.querySelector(`[data-editor="${kind}"]`))?.focus();
    return;
  }
  rememberSheet();
  if (button.matches("[data-choice]")) {
    row.selected = button.dataset.choice;
    row.deferred = false;
    editor = null;
  } else if (button.matches("[data-defer], [data-resume]")) {
    row.deferred = button.matches("[data-defer]");
    editor = null;
  } else if (button.matches("[data-remove]")) {
    rows = rows.filter(item => item !== row);
    if (editor?.row === row.id) editor = null;
  }
  renderSheet();
  saveSheet();
  focusReview(row.id);
});

function addToSheet(sku, quantity, label) {
  if (usingExample) {
    rows = [];
    editor = null;
    sourceLabel = "";
    worksheetNotes = [];
    confirmed.open = false;
  }
  if (!rows.length) sourceLabel = label;
  addKnownArticle(sku, quantity);
  usingExample = false;
}

const productOptions = document.querySelector("#mes2300-options");
const productDatasheet = document.querySelector("#mes2300-datasheet");
function updateProductDatasheet() {
  const sku = new FormData(productOptions).get("sku");
  productDatasheet.href = productCatalog.get(sku).url;
  const power = sku.endsWith("_DC") ? "DC" : "AC";
  document.querySelector("#product-version-note").textContent = `Выбрано исполнение ${power}.`;
  productOptions.dispatchEvent(new CustomEvent("productpower", { detail: power }));
}
updateProductDatasheet();
window.addEventListener("pageshow", updateProductDatasheet);
productOptions.addEventListener("change", updateProductDatasheet);
productOptions.addEventListener("submit", event => {
  event.preventDefault();
  const selection = new FormData(event.currentTarget);
  const sku = selection.get("sku");
  const quantity = Number(selection.get("quantity"));
  if (!productCatalog.has(sku) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > quantityLimit) return;
  rememberSheet();
  matchRow = null;
  renderCatalog();
  addToSheet(sku, quantity, "Добавлено со страницы MES2300-24P");
  stopUpload();
  revealSheet();
  confirmed.open = true;
});

document.addEventListener("click", event => {
  if (mobileNavigation.open && !event.target.closest(".mobile-navigation summary")) mobileNavigation.open = false;
  const control = event.target.closest("button, a");
  if (!control) return;
  if (control.matches("[data-mode]")) {
    const list = control.dataset.mode === "list";
    if (!list) stopUpload();
    showMode(list);
  } else if (control.matches("[data-focus-search]")) {
    event.preventDefault();
    focusSearch();
  } else if (control.matches("[data-match]")) {
    event.preventDefault();
    focusSearch(control.dataset.match);
  } else if (control.matches('a[href="#catalog"]')) {
    if (matchRow) {
      matchRow = null;
      renderCatalog();
    }
  } else if (control.matches("[data-category], [data-clear-catalog]")) {
    catalogCategory = control.dataset.category ?? "";
    catalogLimit = 0;
    if (control.matches("[data-clear-catalog]")) {
      catalogSearch.value = "";
      catalogSearch.focus();
    }
    renderCatalog();
  } else if (control.matches("[data-mes2300-sku]")) {
    productOptions.elements.sku.value = control.dataset.mes2300Sku;
    updateProductDatasheet();
  } else if (control.matches("[data-upload]")) {
    openIntake(true);
    showMode(true);
  } else if (control.matches('a[href="#sheet-title"]') || control.id === "cancel-intake") {
    openIntake(false);
    if (control.id === "cancel-intake") {
      stopUpload();
      sheetTitle.focus({preventScroll:true});
      sheet.scrollIntoView();
    }
  } else if (control.matches("[data-add]")) {
    const edited = rows.find(row => row.id === matchRow);
    const sku = control.dataset.add;
    if (edited) {
      rememberSheet();
      edited.selected = sku;
      edited.candidates = [sku];
      edited.deferred = false;
      matchRow = null;
      renderCatalog();
      stopUpload();
      revealSheet();
    } else {
      addFromCatalog(sku, 1, "Добавлено из каталога");
    }
  } else if (control.matches("[data-quote]")) {
    showQuote();
  } else if (control.matches("[data-open-case]")) {
    showCase(control.dataset.openCase);
  } else if (control.matches("[data-close]")) {
    control.closest("dialog").close();
  }
});

mobileNavigation.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !mobileNavigation.open) return;
  mobileNavigation.open = false;
  mobileNavigation.querySelector("summary").focus();
});

document.querySelector("#add-case").addEventListener("click", () => {
  rememberSheet();
  for (const [sku, quantity] of currentCase.items) addToSheet(sku, quantity, currentCase.title);
  stopUpload();
  projectDialog.close();
  revealSheet();
});

for (const dialog of [quoteDialog, projectDialog]) {
  dialog.addEventListener("click", event => {
    if (event.target === dialog && event.clientX < dialog.getBoundingClientRect().left) dialog.close();
  });
}
