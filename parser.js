"use strict";

const quantityLimit = 999999;
const countUnit = "(?:шт(?:ук(?:а|и|у)?)?\\.?|ед\\.?|pcs?\\.?|лиц\\.?|lic\\.?)";
const countWords = new Map([
  ["один", 1], ["одна", 1], ["одну", 1], ["одной", 1],
  ["два", 2], ["две", 2], ["двух", 2],
  ["три", 3], ["трех", 3], ["трёх", 3],
  ["четыре", 4], ["четырех", 4], ["четырёх", 4],
  ["пять", 5], ["пяти", 5], ["шесть", 6], ["шести", 6],
  ["семь", 7], ["семи", 7], ["восемь", 8], ["восьми", 8],
  ["девять", 9], ["девяти", 9], ["десять", 10], ["десяти", 10],
]);
const countNumber = "(?:(?:\\d{1,3}(?: \\d{3})+|\\d{1,6})(?:[.,]0+)?|" + [...countWords.keys()].join("|") + ")";
const countValue = new RegExp("^(" + countNumber + ")(?:\\s*" + countUnit + ")?$", "iu");
const exactUnit = new RegExp("^" + countUnit + "$", "iu");
const countWithUnit = new RegExp("^(" + countNumber + ")\\s*" + countUnit + "(?=\\s|[,.;)!?]|$)", "iu");
const countBeforeModel = new RegExp("(?:^|\\s)(" + countNumber + ")\\s*" + countUnit + "$", "iu");
const countAtEnd = new RegExp("(?:^|[-:;\\s])(" + countNumber + "\\s*" + countUnit + ")$", "iu");

function normalizeText(text) {
  return text.normalize("NFKC").replace(/[a-zа-яё]/gu, letter => letter.toUpperCase())
    .replace(/[‐‑‒–—−]/gu, "-")
    .replace(/[МM][ЕE][СC](?=[\d -])/gu, "MES")
    .replace(/[АВЕКМНОРСТУХ]/gu, letter => ({
      А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H",
      О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X",
    })[letter]);
}

function modelKey(text) {
  return normalizeText(text).replace(/[^A-Z0-9]+/gu, "");
}

function quantityCell(raw) {
  const match = countValue.exec(raw.normalize("NFKC").trim());
  if (!match) return null;
  const amount = countWords.get(match[1].toLowerCase()) ?? Number(match[1].replace(/ /gu, "").replace(",", "."));
  return Number.isInteger(amount) && amount > 0 && amount <= quantityLimit ? amount : null;
}

function cleanCell(cell) {
  return String(cell ?? "").normalize("NFKC").trim().replace(/\s+/gu, " ");
}

function matchingHeaders(names, pattern) {
  return names.map((name, index) => pattern.test(name) ? index : -1).filter(index => index >= 0);
}

function columnHeaders(cells) {
  const names = cells.map(cell => cleanCell(cell).toLowerCase().replace(/ё/gu, "е"));
  const article = matchingHeaders(names,
    /^(?:артикул(?:\s+(?:производителя|поставщика|товара))?|модель(?:\s+(?:устройства|оборудования))?|sku|part[\s-]*n(?:umber|o\.?)|p\/n|парт[\s-]*номер|код\s+(?:товара|позиции|производителя))$/u
  );
  const description = names.findIndex(name =>
    /^(?:наименование(?:\s+(?:товара|оборудования|позиции))?|название|товар|оборудование|описание|designation|description|name|item)$/u.test(name)
  );
  const quantities = matchingHeaders(names,
    /^(?:количество(?:\s+(?:к\s+закупке|к\s+поставке|заказа))?|кол[.\s-]*во|кол\.?|qty\.?|quantity|q-ty|шт\.?)(?:\s*[,(/]?\s*шт\.?\)?)?$/u
  );
  const unit = names.findIndex(name => /^(?:единица измерения|ед[.\s-]*изм\.?|единица|ед\.?|unit|uom)$/u.test(name));
  return {
    model: article.length === 1 ? article[0] : article.length > 1 ? -1 : description,
    description,
    quantity: quantities.length === 1 ? quantities[0] : -1,
    unit,
    recognized: Boolean(article.length || quantities.length || description >= 0),
  };
}

function tableLayout(data) {
  const first = data.findIndex(row => row.some(cell => cleanCell(cell)));
  let header = -1;
  let columns = null;
  for (let index = Math.max(0, first); index < Math.min(data.length, Math.max(0, first) + 35); index++) {
    const row = data[index];
    const fields = columnHeaders(row);
    if (row.length < 2 || !fields.recognized) continue;
    if (fields.model >= 0 && fields.quantity >= 0) return { first, header: index, columns: fields, complete: true };
    if (header < 0) {
      header = index;
      columns = fields;
    }
  }
  return { first, header, columns, complete: false };
}

function delimitedRows(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') cell += character;
      else if (text[index + 1] === '"') {
        cell += '"';
        index++;
      } else quoted = false;
    } else if (character === '"' && (cell === "" || /^ +$/u.test(cell))) {
      quoted = true;
      cell = "";
    } else if (character === delimiter) {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (character === "\r" && text[index + 1] === "\n") index++;
    } else {
      cell += character;
    }
  }
  if (row.length || cell) rows.push([...row, cell]);
  return rows;
}

function textTable(text, format = "") {
  const content = text.replace(/^\uFEFF/u, "");
  const declared = /^sep=([;,\t|])\r?\n/iu.exec(content);
  if (declared) return delimitedRows(content.slice(declared[0].length), declared[1]);

  let best = null;
  let bestScore = 0;
  for (const delimiter of ["\t", ";", ",", "|"]) {
    if (!content.includes(delimiter)) continue;
    let data = delimitedRows(content, delimiter);
    if (delimiter === "|") {
      data = data.map(row => {
        let start = 0;
        let end = row.length;
        if (row.length >= 3 && !row[0].trim() && !row.at(-1).trim()) {
          start++;
          end--;
        }
        return row.slice(start, end);
      }).filter(row => !row.every(cell => /^\s*:?-{3,}:?\s*$/u.test(cell)));
    }
    const sample = data.filter(row => row.some(cell => cell.trim())).slice(0, 25);
    const multi = sample.filter(row => row.length > 1);
    if (!multi.length) continue;
    const layout = tableLayout(sample);
    const separated = delimiter === "\t" || delimiter === "|" && multi.length >= 2;
    if (layout.header < 0 && !separated && !["csv", "tsv"].includes(format)) continue;
    const frequency = new Map();
    for (const row of multi) frequency.set(row.length, (frequency.get(row.length) ?? 0) + 1);
    const consistent = Math.max(...frequency.values());
    const score = (layout.complete ? 100 : layout.header >= 0 ? 20 : 0)
      + 4 * consistent + (delimiter === "\t" ? 2 : 0)
      + (format === "tsv" && delimiter === "\t" ? 5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = data;
    }
  }
  return best;
}

function workbookColumns(data) {
  const layout = tableLayout(data);
  const { first, header } = layout;
  if (layout.complete || first < 0) return null;
  let width = 0;
  for (const row of data.slice(first, first + 30)) {
    const populated = row.findLastIndex(cell => cleanCell(cell));
    width = Math.max(width, populated + 1);
  }
  if (width < 2) return null;
  const example = data[header >= 0 ? header : first];
  const sample = data.slice(header >= 0 ? header + 1 : first, (header >= 0 ? header + 1 : first) + 5);
  const choices = Array.from({ length: width }, (_, index) => {
    const value = cleanCell(example[index]) || sample.map(row => cleanCell(row[index])).find(Boolean) || "";
    const brief = value.length > 45 ? value.slice(0, 44) + "…" : value;
    const column = "столбец " + (index + 1);
    return brief ? brief + " · " + column : "Столбец " + (index + 1);
  });
  return { ...layout, choices };
}

const uncertainAmount = /^(?:(?:от|до|около|примерно|порядка|минимум|не\s+менее)\s+|[~≈])|\d\s*(?:[‐‑‒–—−-]|\.\.|\/|\s+или\s+)\s*\d/iu;
const qualifiedRequest = /(?:^|[\s,;()])(?:не\s+(?:нуж[а-я]*|закуп[а-я]*|заказ[а-я]*|включ[а-я]*)|без\s+закупки|исключ[а-я]*|убрать|снять|заменить|вместо|или|аналог(?:и|ом)?|примерно|около|по возможности)(?=$|[\s,;().!?])/iu;

const amountLabel = /^(?:в\s+количестве|количество|кол[.\s-]*во|qty)(?=\s|[:=])/iu;
const requestedCount = new RegExp(
  "(?:^|[\\s:])(?:нужно|нужны|надо|заказать|поставить|добавить|купить)\\s+(" + countNumber +
  ")(?:\\s+(?:коммутатор(?:а|ов)?|маршрутизатор(?:а|ов)?|кабел(?:ь|я|ей)|точ(?:ка|ки|ек) доступа))?$",
  "iu"
);
const amountMarker = /(?:^|[\s,;(])(?:в\s+количестве|количество|кол[.\s-]*во|qty)(?=\s|[:=])/giu;

function quantityAfter(text) {
  const suffix = text.trim()
    .replace(/^[\s:=,;|()‐‑‒–—]+/u, "").replace(/^-\s+/u, "")
    .replace(/^[x×х*]\s*|^по\s+/iu, "");
  if (uncertainAmount.test(suffix)) return null;
  const clean = suffix.replace(/[\s,;.!?)]*$/u, "");
  return quantityCell(clean) ?? quantityCell(countWithUnit.exec(suffix)?.[1] ?? "");
}

function nearbyQuantity(line, match) {
  const tail = line.slice(match.end);
  const markers = [...tail.matchAll(amountMarker)];
  const direct = quantityAfter(markers.length ? tail.slice(0, markers[0].index) : tail);
  const named = markers.map((marker, index) => {
    const next = markers[index + 1]?.index ?? tail.length;
    return quantityAfter(tail.slice(marker.index + marker[0].length, next));
  });
  const stated = [direct, ...named].filter(value => value !== null);
  if (named.includes(null) || new Set(stated).size > 1) return null;
  const after = stated[0] ?? null;
  const head = line.slice(0, match.start).trim().replace(/^[-•*]\s*/u, "").replace(/\s*[x×х*]\s*$/iu, "").trim();
  const amountWithUnit = countBeforeModel.exec(head);
  const bare = requestedCount.exec(head);
  const before = !uncertainAmount.test(head) && !qualifiedRequest.test(head)
    ? quantityCell(head) ?? quantityCell(amountWithUnit?.[1] ?? bare?.[1] ?? "") : null;
  return after !== null && before !== null && after !== before ? null : after ?? before;
}

const unlistedRevision = /^\s+(?:rev\.?|рев\.?)\s*[a-zа-я0-9]/iu;
const totalsRow = /^(?:итого|всего|total)(?:\s*[:.]|\s*$)/iu;

function makeArticleParser(products, families) {
  const keys = new Map();
  const entries = [
    ...Array.from(products.keys(), sku => ({ label: sku, candidates: [sku] })),
    ...Array.from(families, ([label, candidates]) => ({ label, candidates })),
  ];
  for (const entry of entries) {
    const key = modelKey(entry.label);
    if (!key) continue;
    if (!keys.has(key)) keys.set(key, []);
    keys.get(key).push(entry);
  }

  function lookup(raw) {
    const hits = keys.get(modelKey(raw));
    if (!hits) return null;
    const exact = hits.find(hit => normalizeText(hit.label) === normalizeText(raw));
    if (exact) return exact;
    if (hits.length === 1) return hits[0];
    return { label: raw.trim(), candidates: [...new Set(hits.flatMap(hit => hit.candidates))] };
  }

  function scanModels(raw) {
    const line = normalizeText(raw);
    const tokens = [...line.matchAll(/[A-Z0-9][A-Z0-9._+/\-]*/gu)];
    const found = [];
    for (let index = 0; index < tokens.length; index++) {
      const start = tokens[index].index;
      let match = null;
      for (let offset = 0; offset < 3 && index + offset < tokens.length; offset++) {
        const token = tokens[index + offset];
        const prior = tokens[index + offset - 1];
        if (offset > 0 && !/^\s+$/u.test(line.slice(prior.index + prior[0].length, token.index))) break;
        const end = token.index + token[0].length;
        const candidate = lookup(line.slice(start, end));
        if (candidate) match = { ...candidate, start, end, size: offset };
      }
      if (match) {
        found.push(match);
        index += match.size;
      }
    }
    return found;
  }

  function candidateIn(text) {
    const matches = scanModels(text);
    if (matches.length !== 1) {
      return { match: null, reason: matches.length > 1 ? "В строке несколько артикулов" : "Уточнить модель" };
    }
    const match = matches[0];
    return unlistedRevision.test(text.slice(match.end))
      ? { match: null, reason: "Уточнить ревизию" } : { match };
  }

  function splitMessage(line) {
    if (qualifiedRequest.test(line)) return null;
    const parts = line.split(/\s*(?:;|,(?=\s)|[•●]|\s+(?:и|плюс)\s+)\s*/iu).filter(Boolean);
    const positions = parts.map(text => {
      const { match } = candidateIn(text);
      const quantity = match ? nearbyQuantity(text, match) : null;
      return { match, quantity };
    });
    return positions.length > 1 && positions.every(position => position.match && position.quantity) ? positions : null;
  }

  function tablePosition(cells, columns) {
    if (!columns) {
      const labeled = cells.map((text, index) => ({ index, position: candidateIn(text) }))
        .filter(cell => cell.position.match);
      if (labeled.length === 1) {
        const { index, position } = labeled[0];
        return { ...position, text: cells[index], quantity: null, quantityReason: "Укажите столбец с количеством" };
      }
      return { text: cells.filter(Boolean).join(" · "), match: null,
        reason: labeled.length > 1 ? "В строке несколько артикулов" : "Уточнить модель", quantity: null };
    }

    const description = cells[columns.description] ?? "";
    const model = cells[columns.model] ?? "";
    const text = model || description;
    const total = totalsRow.test(text) || !text && cells.some(cell => totalsRow.test(cell));
    if (total || !text && !cells[columns.quantity]) return null;
    const unit = cells[columns.unit];
    const unknownUnit = unit && !exactUnit.test(unit);
    const qualifier = [model, description].some(value => qualifiedRequest.test(value));
    const quantityReason = unknownUnit ? "Уточните количество в штуках" : qualifier ? "Проверьте формулировку" : "";
    return { ...candidateIn(text), text: text || "Строка без артикула",
      quantity: unknownUnit ? null : quantityCell(cells[columns.quantity] ?? ""), quantityReason };
  }

  return function parseSpecification(source, mapping = null) {
    const table = Array.isArray(source) ? source : textTable(source);
    const inputRows = table ?? source.replace(/^\uFEFF/u, "").split(/\r\n|\n|\r/u);
    const layout = table && tableLayout(table);
    const columns = mapping?.columns ?? (layout?.complete ? layout.columns : null);
    const start = mapping?.start ?? (layout?.complete ? layout.header + 1 : 0);
    const recognized = new Map();
    const result = [];

    function add(position, raw, id) {
      const { match, quantity, quantityReason } = position;
      if (!match) {
        result.push({ id, label: position.text, candidates: [], selected: null, quantity, quantityReason,
          quantityUncertain: Boolean(quantityReason), raw: [raw], reason: position.reason });
        return;
      }

      const existing = recognized.get(match.label);
      if (existing) {
        existing.raw.push(raw);
        const total = (existing.quantity ?? 0) + (quantity ?? 0);
        existing.quantityUncertain ||= quantity === null || Boolean(quantityReason) || total > quantityLimit;
        existing.quantityReason ||= quantityReason;
        existing.quantity = total && total <= quantityLimit ? total : null;
      } else {
        const row = { id, label: match.label, candidates: match.candidates, quantity, quantityReason,
          selected: match.candidates.length === 1 ? match.candidates[0] : null,
          quantityUncertain: quantity === null || Boolean(quantityReason), raw: [raw] };
        recognized.set(match.label, row);
        result.push(row);
      }
    }

    for (let number = start; number < inputRows.length; number++) {
      const input = inputRows[number];
      if (table) {
        const cells = input.map(cleanCell);
        if (!cells.some(Boolean)) continue;
        if (columns && !quantityCell(cells[columns.quantity] ?? "")) {
          const repeated = columnHeaders(cells);
          if (repeated.model === columns.model && repeated.quantity >= 0 && repeated.quantity === columns.quantity) continue;
        }
        const position = tablePosition(cells, columns);
        if (position) add(position, input.join("\t"), "line-" + number);
        continue;
      }

      const line = cleanCell(input);
      if (!line || /^[-|: ]{3,}$/u.test(line)) continue;
      const position = candidateIn(line);
      if (position.match) {
        let quantity = nearbyQuantity(line, position.match);
        const quantityReason = qualifiedRequest.test(line) ? "Проверьте формулировку" : "";
        const continuation = inputRows[number + 1];
        const amountLine = continuation ? cleanCell(continuation) : "";
        const explicit = amountLabel.exec(amountLine);
        if (quantity === null && explicit && /^[\s.:;]*$/u.test(line.slice(position.match.end)) && !scanModels(amountLine).length) {
          quantity = quantityAfter(amountLine.slice(explicit[0].length));
          add({ ...position, quantity, quantityReason }, input + "\n" + continuation, "line-" + number);
          number++;
        } else {
          add({ ...position, quantity, quantityReason }, input, "line-" + number);
        }
      } else {
        const parts = splitMessage(line);
        if (parts) {
          parts.forEach((part, index) => add(part, input, "line-" + number + "-" + index));
        } else {
          const suffix = countAtEnd.exec(line);
          const quantity = position.reason === "В строке несколько артикулов" ? null : quantityCell(suffix?.[1] ?? "");
          add({ ...position, text: line, quantity }, input, "line-" + number);
        }
      }
    }
    return result;
  };
}
