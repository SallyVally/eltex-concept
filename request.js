"use strict";

{
  const article = document.querySelector("#article-dialog");
  const articleAdd = document.querySelector("#article-add");
  const documents = document.querySelector("#documents-dialog");
  const documentsButton = document.querySelector("#sheet-documents");
  const workbench = document.querySelector("#request-workbench");
  const form = document.querySelector("#request-form");
  const result = document.querySelector("#request-result");
  const packageButton = document.querySelector("#download-request-package");
  const fileLimit = 25_000_000;
  const projectAnswers = new Map();
  const lastDraftByKind = new Map();
  const lastStepByKind = new Map();
  const visitedSteps = new Map();
  let activeArticle;
  let activeMode;
  let stepIndex = 0;
  let assessment;
  let plans = [];

  const indexed = new Map();
  for (const product of productCatalog.values()) {
    const key = modelKey(product.sku);
    indexed.set(key, indexed.has(key) ? null : product);
  }
  const inCatalog = value => productCatalog.get(value.trim()) ?? indexed.get(modelKey(value));
  const href = (url, label) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${label} <span aria-hidden="true">↗</span></a>`;
  const specialistLink = (mode, label) => `<a class="text-button" href="#${mode === "replace" ? "replace" : "request-workbench"}" data-request-mode="${mode}" data-request-sku="${escapeHtml(activeArticle.sku)}">${label} <span aria-hidden="true">↘</span></a>`;
  let articleSource;

  function showArticle(product, source) {
    activeArticle = product;
    articleSource = source;
    const facts = articleFacts(product.sku);
    const profile = requestProfiles.get(product.sku);
    document.querySelector("#article-title").textContent = product.sku;
    const stage = article.querySelector(".article-stage");
    stage.hidden = !photographedProducts.has(product.sku);
    stage.dataset.photo = product.sku;
    stage.querySelector(".article-photo").setAttribute("aria-label", product.sku);
    stage.dataset.live = "poster";
    stage.querySelector("canvas").hidden = true;
    article.querySelector(".article-views").hidden = true;
    document.querySelector("#article-content").innerHTML = `
      <p class="drawer-description">${escapeHtml(product.title)}</p>
      ${facts.size ? `<dl class="article-facts">${Array.from(facts, ([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>` : ""}
      <div class="article-sources">
        ${href(product.url, "Карточка поставщика")}
        ${profile?.datasheet ? href(profile.datasheet, "Техническое описание PDF") : ""}
        ${profile?.certificate ? href(profile.certificate, "Сертификат связи PDF") : ""}
        ${productInfo.has(product.sku) ? `<a href="#mes2300" data-mes2300-sku="${escapeHtml(product.sku)}">Посмотреть в 3D ↘</a>` : ""}
      </div>`;
    document.querySelector("#article-actions").innerHTML = [specialistLink("connect", "Проверить подключение"), specialistLink("replace", "Подобрать замену"),
      `<button class="text-button" type="button" data-article-quote>Запросить цену <span aria-hidden="true">↗</span></button>`].join("");
    articleAdd.elements.quantity.value = 1;
    article.scrollTop = 0;
    article.showModal();
    article.dispatchEvent(new CustomEvent("articleopen", { detail: product.sku }));
  }

  function documentRows() {
    const grouped = new Map();
    for (const row of rows) {
      const product = productCatalog.get(row.selected);
      const key = product?.sku ?? row.id;
      if (grouped.has(key)) continue;
      grouped.set(key, { name: product?.sku ?? row.label, product, profile: requestProfiles.get(product?.sku) });
    }
    return [...grouped.values()];
  }

  function missingDocuments(entry) {
    if (!entry.product) return "Уточнить артикул и документы";
    return [entry.profile?.datasheet ? "" : "техническое описание", entry.profile?.certificate ? "" : "сертификат связи",
      entry.profile?.passport ? "" : "паспорт изделия"].filter(Boolean).join(", ");
  }

  function showDocuments() {
    const entries = documentRows();
    document.querySelector("#documents-summary").textContent = `${entries.length} ${countForm(entries.length, "positions")} · ${entries.filter(missingDocuments).length} требуют уточнения по документам. Сверьте применимость и срок действия сертификатов для вашей поставки.`;
    document.querySelector("#documents-request").disabled = !entries.some(missingDocuments);
    document.querySelector("#documents-list").innerHTML = entries.map(entry => {
      const missing = missingDocuments(entry);
      return `<article class="document-entry"><h3>${escapeHtml(entry.name)}</h3><div>
        ${entry.profile?.datasheet ? href(entry.profile.datasheet, "Техническое описание PDF") : ""}
        ${entry.profile?.certificate ? href(entry.profile.certificate, "Сертификат связи PDF") : ""}
        ${entry.product ? href(entry.product.url, "Карточка поставщика") : ""}
      </div>${missing ? `<p>${entry.product ? "Запросить: " : ""}${escapeHtml(missing)}</p>` : ""}</article>`;
    }).join("");
    documents.scrollTop = 0;
    documents.showModal();
  }

  function field(name, label, attrs = "") {
    return `<label class="request-field" for="request-${name}">${label}<input id="request-${name}" name="${name}" ${attrs}></label>`;
  }

  function select(name, label, values) {
    return `<label class="request-field" for="request-${name}">${label}<select id="request-${name}" name="${name}">${values.map(([value, name]) =>
      `<option value="${value}">${name}</option>`).join("")}</select></label>`;
  }

  function choices(name, label, values) {
    return `<fieldset class="request-choice-field request-full" data-request-choices="${name}">
      <legend>${label}</legend>
      <select class="sr-only" aria-hidden="true" tabindex="-1" name="${name}">${values.map(([value, name]) =>
        `<option value="${value}">${name}</option>`).join("")}</select>
      <div class="request-choice-grid">${values.map(([value, text, description]) =>
        `<button type="button" class="request-choice" data-choice="${value}" aria-pressed="false">
          <strong>${text}</strong>${description ? `<small>${description}</small>` : ""}<span aria-hidden="true">↗</span>
        </button>`).join("")}</div></fieldset>`;
  }

  function textarea(name, label, placeholder) {
    return `<label class="request-field request-full" for="request-${name}">${label}<textarea id="request-${name}" name="${name}" rows="3" maxlength="1600" placeholder="${placeholder}"></textarea></label>`;
  }

  function modelField(name, label, placeholder = "Артикул Eltex или другая модель") {
    return `<div class="request-model request-full" data-model-field="${name}">
      ${field(name, label, `autocomplete="off" maxlength="180" placeholder="${placeholder}"`)}
      <div class="request-suggestions" aria-label="Совпадения в каталоге"></div>
    </div>`;
  }

  function commonForm(title, steps, label, example = "") {
    return `<div class="request-flow-header">
      <p class="request-flow-title">${title}</p>
      <span class="request-step-count" aria-live="polite"></span>
      </div>
      <nav class="request-progress" aria-label="Этапы заполнения">${steps.map(([short], index) =>
        `<button type="button" data-request-step="${index}"><span></span><small>${short}</small></button>`).join("")}</nav>
      ${steps.map(([short, heading, intro, fields], index) => `<section class="request-step" data-step="${index}" hidden aria-labelledby="request-step-title-${index}">
        <h3 id="request-step-title-${index}" tabindex="-1">${heading}</h3>
        <p class="request-intro">${intro}</p>
        <div class="request-fields">${fields}</div>
      </section>`).join("")}
      <div class="request-actions request-flow-actions">
        <button class="button button-outline" type="button" data-request-back hidden><span aria-hidden="true">←</span> Назад</button>
        ${example ? `<button class="text-button request-example" type="button" data-request-example>${example}</button>` : ""}
        <button class="button button-dark" type="button" data-request-next>Далее <span aria-hidden="true">→</span></button>
        <button class="button button-dark" type="submit" hidden>${label} <span aria-hidden="true">↗</span></button>
      </div>`;
  }

  const modes = {
    connect: () => commonForm("Новое подключение", [
      ["Устройство 1", "С чего начинается подключение?", "Выберите модель. Если артикул неизвестен, можно ввести название или пропустить шаг.", `
        ${modelField("first", "Оборудование на первом конце")}
        <label class="request-check request-full"><input name="firstInstalled" type="checkbox"> Первое устройство уже есть</label>`],
      ["Устройство 2", "Что подключаем?", "Укажите оборудование на другой стороне.", `
        ${modelField("second", "Оборудование на втором конце")}
        <label class="request-check request-full"><input name="secondInstalled" type="checkbox"> Второе устройство уже есть</label>`],
      ["Соединение", "Как соединяем оборудование?", "Выберите тип подключения.", choices("method", "Тип подключения", [
        ["dac", "DAC 10 Гбит/с", "Прямое соединение SFP+"], ["fiber", "Оптика", "Волоконная линия"], ["poe", "Ethernet / PoE", "Сеть и питание"],
        ["power", "Блок питания", "Комплектация устройства"], ["license", "Лицензии", "Точки Wi-Fi"], ["other", "Пока не знаю", "Уточнить с инженером"],
      ])],
      ["Условия", "Уточним детали", "Заполните то, что известно о подключении.", `
        ${field("distance", "Длина трассы, м", 'type="number" inputmode="decimal" min="0.1" max="1000000" step="0.1" placeholder="С учётом прокладки"')}
        ${select("fiber", "Волокно", [["", "Уточнить"], ["mm", "Многомодовое · два волокна"], ["sm", "Одномодовое · два волокна"], ["single", "Одно волокно"]])}
        ${field("points", "Новых точек для лицензии", 'type="number" min="1" max="999999" step="1" inputmode="numeric" placeholder="Сверх действующего лимита"')}
        <label class="request-check request-full" id="request-has-cable"><input type="checkbox" name="cableInstalled"> Подходящий DAC уже есть</label>
        ${textarea("details", "Условия подключения", "Свободные порты, ревизии, версии ПО, существующие модули или тип линии")}
        <p class="request-field-hint request-full" id="request-field-hint"></p>`],
    ], "Проверить подключение", "Пример с DAC"),
    replace: () => commonForm("Замена оборудования", [
      ["Текущая модель", "Что сейчас установлено?", "Введите артикул или название действующего устройства.", modelField("first", "Что заменяем")],
      ["Новая модель", "На что хотите заменить?", "Если кандидата ещё нет, просто перейдите дальше.", modelField("second", "Кандидат на замену", "Можно оставить пустым")],
      ["Условия", "Что важно сохранить?", "Укажите ограничения, которые нужно учесть при замене.", `
        ${textarea("details", "Что должно сохраниться", "Питание, монтаж, модули, кабели, совместимость с действующей сетью")}
        <p class="request-field-hint request-full" id="request-field-hint"></p>`],
    ], "Сравнить параметры", "Пример замены"),
    project: () => commonForm("Подбор для объекта", [
      ["Задача", "Какую сеть планируете?", "Выберите направление проекта.", choices("kind", "Задача", [
        ["Wi-Fi", "Wi-Fi", "Беспроводное покрытие"], ["Локальная сеть", "Локальная сеть", "Устройства и рабочие места"],
        ["IP-телефония", "IP-телефония", "Голосовая связь"], ["Оптика и PON", "Оптика и PON", "Волоконные линии"], ["Другое", "Другое", "Описать свою задачу"],
      ])],
      ["Объект", "Расскажите об объекте", "Заполните известные исходные данные.", `
        ${field("site", "Объект", 'maxlength="160" placeholder="Склад, офис, кампус…"')}
        <div class="request-fields request-full" id="request-project-fields"></div>`],
      ["Требования", "Что нужно учесть?", "Опишите существующее оборудование и пожелания.", `
        ${textarea("current", "Действующее оборудование", "Модели, контроллер и его версия, свободные порты")}
        ${textarea("details", "Требования", "Какие зоны и системы подключить, сроки, ограничения и пожелания")}`],
      ["Планы", "Есть планы или схемы?", "Если есть, приложите файлы. Этот шаг можно пропустить.", `
        <label class="request-field request-full" for="request-plans">Планы и схемы <span>PDF, PNG, JPEG, WebP или DWG · до 25 МБ всего</span>
          <input id="request-plans" name="plans" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.dwg">
        </label>
        <p class="request-field-hint request-full" id="request-file-status" role="status" hidden></p>`],
    ], "Подготовить черновик"),
  };

  const projectFields = {
    "Wi-Fi": [["area", "Площадь, м²", "Например, 2000"], ["height", "Высота потолков, м", "Например, 9"], ["zones", "Зоны покрытия", "Ряды, погрузка, улица"], ["clients", "Клиенты или терминалы", "Например, 50 ТСД"]],
    "Локальная сеть": [["clients", "Количество подключений", "Рабочие места и устройства"], ["zones", "Здания и этажи", "Между какими точками нужна сеть"]],
    "IP-телефония": [["clients", "Количество абонентов", "Например, 120"], ["zones", "Площадки и номера", "Филиалы, перенос номеров"]],
    "Оптика и PON": [["area", "Длина трасс", "Самая длинная ветка"], ["clients", "Количество абонентов", "Действующих и новых"]],
  };

  const modelExamples = ["WEP-30L", "MES2300-24P_AC", "ESR-21", "RSM10W24L20"];

  function renderSuggestions(input, all = false) {
    const container = input.closest(".request-model").querySelector(".request-suggestions");
    const value = input.value.trim();
    const selected = inCatalog(value);
    const key = modelKey(value);
    let matches;
    if (!value) {
      if (activeMode === "replace" && input.name === "second") {
        const first = inCatalog(form.elements.first.value);
        matches = first ? [...productCatalog.values()]
          .filter(product => product.sku !== first.sku && product.category === first.category)
          .sort((a, b) => Number(requestProfiles.has(b.sku)) - Number(requestProfiles.has(a.sku)))
          .slice(0, 3) : [];
      } else {
        matches = modelExamples.map(sku => productCatalog.get(sku)).filter(Boolean);
      }
    } else if (selected && !all) {
      matches = [selected];
    } else {
      const lower = value.toLowerCase();
      matches = [...productCatalog.values()].filter(product =>
        (key && modelKey(product.sku).includes(key)) || product.title.toLowerCase().includes(lower))
        .sort((a, b) => Number(modelKey(b.sku).startsWith(key)) - Number(modelKey(a.sku).startsWith(key))).slice(0, 4);
    }
    container.innerHTML = matches.length ? `
      <p class="request-suggestion-title">${selected && !all ? "Выбранная модель" : !value && activeMode === "replace" && input.name === "second" ? "Из той же категории" : "В каталоге"}</p>
      <div class="request-model-list"${!value && input.name === "first" ? " data-examples" : ""}>${matches.map(product => `<button type="button" class="request-model-option" data-request-model="${escapeHtml(product.sku)}" aria-pressed="${product.sku === selected?.sku}">
        ${photographedProducts.has(product.sku) ? `<span class="request-model-image" data-photo="${escapeHtml(product.sku)}" aria-hidden="true"></span>` : ""}
        <span class="request-model-info"><strong>${escapeHtml(product.sku)}</strong><small>${escapeHtml(product.title)}${product.power ? ` · ${escapeHtml(product.power)}` : ""}</small></span>
        <span class="request-model-tick" aria-hidden="true">${product.sku === selected?.sku ? "✓" : "+"}</span>
      </button>`).join("")}</div>` : value ? '<p class="request-suggestion-title">Можно продолжить с введённым названием.</p>' : "";
  }

  function updateChoiceButtons() {
    for (const group of form.querySelectorAll("[data-request-choices]")) {
      const selected = form.elements[group.dataset.requestChoices].value;
      for (const button of group.querySelectorAll("[data-choice]")) button.setAttribute("aria-pressed", String(button.dataset.choice === selected));
    }
  }

  function showStep(index, focus = false) {
    const steps = [...form.querySelectorAll(".request-step")];
    stepIndex = Math.max(0, Math.min(index, steps.length - 1));
    const visited = Math.max(visitedSteps.get(activeMode) ?? 0, stepIndex);
    visitedSteps.set(activeMode, visited);
    const current = steps[stepIndex];
    for (const step of steps) step.hidden = step !== current;
    form.querySelector(".request-step-count").textContent = `${stepIndex + 1} из ${steps.length}`;
    for (const [i, button] of [...form.querySelectorAll("[data-request-step]")].entries()) {
      button.dataset.state = i === stepIndex ? "current" : i <= visited ? "done" : "upcoming";
      if (i === stepIndex) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
    form.querySelector("[data-request-back]").hidden = stepIndex === 0;
    form.querySelector("[data-request-next]").hidden = stepIndex === steps.length - 1;
    form.querySelector("button[type=submit]").hidden = stepIndex !== steps.length - 1;
    for (const input of current.querySelectorAll(".request-model input")) renderSuggestions(input);
    updateChoiceButtons();
    if (focus) {
      current.querySelector("h3").focus({ preventScroll: true });
      form.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  function isStepValid(index) {
    const current = form.querySelector(`.request-step[data-step="${index}"]`);
    const invalid = [...current.querySelectorAll("input, select, textarea")].find(input => !input.disabled && !input.validity.valid);
    if (!invalid) return true;
    showStep(index, true);
    invalid.reportValidity();
    return false;
  }

  function goToStep(index) {
    if (index > stepIndex) {
      for (let i=stepIndex;i<index;i++) if (!isStepValid(i)) return;
    }
    if (index !== stepIndex) clearResult();
    showStep(index, true);
  }

  function syncFields() {
    updateChoiceButtons();
    if (activeMode === "project") {
      const kind = form.elements.kind.value;
      const block = form.querySelector("#request-project-fields");
      if (block.dataset.kind !== kind) {
        if (block.dataset.kind) projectAnswers.set(block.dataset.kind, Object.fromEntries([...block.querySelectorAll("input")].map(input => [input.name, input.value])));
        block.dataset.kind = kind;
        block.innerHTML = (projectFields[kind] ?? []).map(([name, label, placeholder]) => field(name, label, `maxlength="180" placeholder="${placeholder}"`)).join("");
        for (const [name, value] of Object.entries(projectAnswers.get(kind) ?? {})) form.elements[name].value = value;
        block.hidden = !projectFields[kind];
      }
      return;
    }
    const product = inCatalog(form.elements.first.value);
    form.querySelector("#request-field-hint").textContent = product ? articleRequestHelp(product) : "";
    if (activeMode !== "connect") return;
    const method = form.elements.method.value;
    form.elements.distance.closest("label").hidden = !["dac", "fiber", "poe"].includes(method);
    form.elements.distance.disabled = form.elements.distance.closest("label").hidden;
    form.elements.fiber.closest("label").hidden = form.elements.fiber.disabled = method !== "fiber";
    form.elements.points.closest("label").hidden = form.elements.points.disabled = method !== "license";
    form.elements.cableInstalled.closest("label").hidden = method !== "dac";
    form.elements.cableInstalled.disabled = method !== "dac";
  }

  function setMode(mode, sku = "") {
    if (!Object.hasOwn(modes, mode)) return;
    const changed = mode !== activeMode;
    if (changed) {
      if (activeMode) {
        lastStepByKind.set(activeMode, stepIndex);
        lastDraftByKind.set(activeMode, Array.from(form.elements).filter(input => input.name && input.type !== "file").map(input =>
          [input.name, input.type === "checkbox" ? input.checked : input.value]));
      }
      activeMode = mode;
      form.innerHTML = modes[mode]();
      form.noValidate = true;
      for (const [name, value] of lastDraftByKind.get(mode) ?? []) {
        if (!form.elements[name]) continue;
        if (typeof value === "boolean") form.elements[name].checked = value;
        else form.elements[name].value = value;
      }
      if (mode === "project" && plans.length) {
        const selected = new DataTransfer();
        for (const file of plans) selected.items.add(file);
        form.elements.plans.files = selected.files;
        checkFiles(form.elements.plans);
      }
    }
    if (sku && form.elements.first) form.elements.first.value = sku;
    syncFields();
    if (changed && mode === "project") {
      for (const [name, value] of lastDraftByKind.get(mode) ?? []) {
        if (projectFields[form.elements.kind.value]?.some(([key]) => key === name)) form.elements[name].value = value;
      }
    }
    clearResult();
    showStep(sku ? 1 : changed ? (lastStepByKind.get(mode) ?? 0) : stepIndex);
  }

  function clearResult() {
    assessment = null;
    result.hidden = true;
    form.hidden = false;
  }

  function readModels(values) {
    return ["first", "second"].map(key => {
      const name = values.get(key).trim();
      const product = inCatalog(name);
      return { name: product?.sku ?? name, product, profile: requestProfiles.get(product?.sku) };
    });
  }

  const formatLength = length => length.toLocaleString("ru-RU");

  function checkConnection(values) {
    const [first, second] = readModels(values);
    const profiles = [first.profile, second.profile];
    const length = Number(values.get("distance"));
    const method = values.get("method");
    const methodEntry = form.elements.method.selectedOptions[0].textContent;
    const missingPorts = profiles.some(profile => profile?.uplink === 1);
    const twoTenGigabit = profiles.every(profile => profile?.uplink === 10);
    const installed = [[first.name, values.has("firstInstalled")], [second.name, values.has("secondInstalled")]]
      .filter(([name, existing]) => name && productCatalog.has(name) && existing).map(([sku]) => [sku, 1]);
    const inventory = [first, second].map((model, index) => model.name ? `${index + 1}. ${model.name}${values.has(index === 0 ? "firstInstalled" : "secondInstalled") ? " · уже на объекте" : ""}` : `${index + 1}. модель уточнить`);
    let title = "Нужно уточнить подключение";
    let checks;
    let requirements = [];

    if (method === "dac") {
      const cable = length ? [1, 2, 3, 5].find(meters => meters >= length && productCatalog.has(`RSM10PDAC${meters}`)) : null;
      checks = [{ label: "Аплинки", text: missingPorts ? "У одной из моделей аплинки 1 Гбит/с. Для DAC 10 Гбит/с этого недостаточно."
        : twoTenGigabit ? "У обеих моделей есть SFP+ на 10 Гбит/с." : "Нужно подтвердить наличие SFP+ на обоих концах." }];
      if (missingPorts) title = "Для DAC 10 Гбит/с не хватает скорости порта";
      checks.push({ label: "Трасса", text: !length ? "Укажите длину кабельной трассы с учётом прокладки." : cable
        ? `Для трассы ${formatLength(length)} м ближайшая длина в справочнике — ${cable} м.` : "В этом подборе есть DAC до 5 м. Рассмотрите оптику и уточните тип линии." });
      if (twoTenGigabit && cable) {
        title = "Порты и длина подходят для проверки DAC";
        const sku = `RSM10PDAC${cable}`;
        requirements = [[first.name, 1], [second.name, 1], [sku, 1]];
        if (values.has("cableInstalled")) installed.push([sku, 1]);
        checks.push({ label: "Совместимость", text: `${sku} — кандидат по форм-фактору и длине. Подтвердите поддержку DAC обеими ревизиями и версиями ПО.` });
        if (profiles.some(profile => profile?.supplies)) checks.push({ label: "Питание", text: "Для модели со сменными БП отдельно уточните тип и число блоков питания." });
      }
    } else if (method === "fiber") {
      checks = [{ label: "Скорость на обоих концах", text: missingPorts ? "Как минимум один аплинк рассчитан на 1 Гбит/с. Согласуйте общую скорость и тип модуля." : "Уточните скорость и совместимость модулей с обеими моделями." },
        { label: "Линия", text: "Для подбора нужны тип волокна, число жил, длина, разъёмы и потери на линии." }];
      const fiberModel = values.get("fiber") === "mm" ? "RSM10D1L03I" : values.get("fiber") === "sm" ? "RSM10D3L10" : "";
      const optics = requestProfiles.get(fiberModel);
      if (twoTenGigabit && optics && length && length <= optics.meters) {
        title = "Есть кандидат для двухволоконной линии";
        requirements = [[first.name, 1], [second.name, 1], [fiberModel, 2]];
        checks.push({ label: "Модули", text: `Два ${fiberModel}, по одному на сторону. Сверьте затухание, разъёмы и поддержку модулей на обоих концах. Кабель и патч-корды подбираются по фактической трассе.` });
      }
    } else if (method === "poe") {
      const network = profiles.find(profile => profile?.ports);
      const device = profiles.find(profile => profile?.poeClass);
      checks = [{ label: "Питание", text: network && device ? `У коммутатора есть PoE/PoE+, устройство запрашивает IEEE ${device.poeClass}. Проверьте свободный порт, выделяемую мощность и общий бюджет.` : "Уточните стандарт питания устройства и доступную мощность на порту коммутатора." },
        { label: "Кабельная трасса", text: "Проверьте длину линии и категорию кабеля по документации оборудования." }];
      if (network && device) {
        title = "Стандарты PoE совпадают";
        requirements = [[first.name, 1], [second.name, 1]];
      }
    } else if (method === "power") {
      const [device, supply] = first.profile?.supplies ? [first, second] : [second, first];
      const compatible = Object.values(device.profile?.supplies ?? {}).includes(supply.name);
      if (compatible) {
        title = "Блок питания указан в техническом описании";
        requirements = [[device.name, 1], [supply.name, 1]];
      }
      checks = [{ label: "Комплектация", text: compatible ? "В ведомость можно добавить один выбранный БП. Если нужен резерв, уточните второй БП и входное питание на объекте." : "Подтверждения этой пары в данных сайта нет. Проверьте ревизию, входное напряжение и число БП." }];
    } else if (method === "license") {
      const points = Number(values.get("points"));
      const related = [first.name, second.name].some(sku => ["vWLC", "vWLC-AP"].includes(sku)) && profiles.some(profile => profile?.wifi);
      if (related && points) {
        title = "Предварительный расчёт лицензий vWLC";
        requirements = [["vWLC-AP", points]];
      }
      checks = [{ label: "Лицензии", text: related && points ? `${points} новых точек сверх действующего лимита — ${points} опций vWLC-AP. Проверьте версию контроллера и поддержку модели точки доступа.` : "Укажите vWLC, поддерживаемую модель точки доступа и число новых точек сверх уже доступного лимита." }];
    } else {
      checks = [{ label: "Исходные данные", text: articleRequestHelp(first.product ?? second.product) }];
    }
    const kit = method === "dac" && twoTenGigabit && length && length <= 2 && productInfo.has(first.name) && productInfo.has(second.name);
    return { title, checks, requirements, installed, kit: kit ? { first: first.name, second: second.name, length, installed: [values.has("firstInstalled"), values.has("secondInstalled"), values.has("cableInstalled")] } : null,
      context: ["Задача: новое подключение", ...inventory, `Тип подключения: ${methodEntry}`, length ? `Трасса: ${formatLength(length)} м` : "",
        method === "dac" && values.has("cableInstalled") ? "Подходящий DAC уже на объекте." : "",
        method === "fiber" ? `Волокно: ${form.elements.fiber.selectedOptions[0].textContent}` : "", values.get("points") ? `Новых точек: ${values.get("points")}` : "",
        values.get("details").trim(), "Что проверить", ...checks.map(check => `${check.label}: ${check.text}`)].filter(Boolean).join("\n") };
  }

  function compareReplacement(values) {
    const [first, second] = readModels(values);
    const oldFacts = articleFacts(first.name);
    const newFacts = articleFacts(second.name);
    const fields = [...new Set([...oldFacts.keys(), ...newFacts.keys()])];
    const comparison = fields.map(label => ({ label, old: oldFacts.get(label) ?? "Уточнить", new: newFacts.get(label) ?? "Уточнить" }));
    const checks = [{ label: "Перед заменой", text: "Согласуйте питание, монтаж, сохранение модулей и перенос конфигурации с инженером." }];
    if (first.profile?.uplink > second.profile?.uplink) checks.unshift({ label: "Скорость аплинка снижается", text: `${first.profile.uplink} → ${second.profile.uplink} Гбит/с. Если сейчас используется 10 Гбит/с, проверьте другой вариант.` });
    if (oldFacts.has("Питание") && newFacts.has("Питание") && oldFacts.get("Питание") !== newFacts.get("Питание")) {
      checks.push({ label: "Питание отличается", text: "Сверьте диапазон напряжения и тип питания на объекте." });
    }
    if (first.profile?.ports > second.profile?.ports) checks.push({ label: "Меньше портов PoE", text: `${first.profile.ports} → ${second.profile.ports}. Проверьте число активных подключений.` });
    if (first.profile?.size && second.profile?.size && first.profile.size !== second.profile.size) checks.push({ label: "Габариты отличаются", text: "Проверьте размер места установки и запас для кабелей." });
    if (first.profile?.poeBudget > second.profile?.poeBudget) checks.push({ label: "Меньше бюджет PoE", text: `${first.profile.poeBudget} → ${second.profile.poeBudget} Вт. Проверьте суммарную нагрузку.` });
    const hasBoth = oldFacts.size > 0 && newFacts.size > 0;
    return { title: hasBoth ? "Что изменится при замене" : "Что указать для подбора замены", names: [first.name || "Действующая модель", second.name || "Подобрать"],
      comparison, checks, context: ["Задача: замена оборудования", `Установлено: ${first.name || "уточнить"}`, `Кандидат: ${second.name || "нужен подбор"}`,
        values.get("details").trim(), ...comparison.map(field => `${field.label}: ${field.old} → ${field.new}`), ...checks.map(check => `${check.label}: ${check.text}`)].filter(Boolean).join("\n") };
  }

  function showAssessment(focus = false) {
    if (!assessment) return;
    const { title, checks, requirements, installed, comparison, names, kit } = assessment;
    const parts = requirements?.length ? worksheetParts(requirements, installed) : [];
    const ready = parts.some(part => part.needed) && parts.every(part => !part.pending);
    const changed = comparison?.filter(({old, new: candidate}) => old !== candidate) ?? [];
    const importantChecks = names ? checks.filter(check => check.label !== "Перед заменой") : checks;
    const visibleChecks = names && importantChecks.length ? importantChecks.slice(0, 1) : checks;
    const otherChecks = checks.filter(check => !visibleChecks.includes(check));
    const warningLabels = names ? importantChecks.slice(1).map(check => check.label) : [];
    const showImages = names?.every(name => photographedProducts.has(name));
    result.innerHTML = `<div class="request-result-top">
        <span>Результат</span>
        <button class="text-button" type="button" data-edit-request>Изменить ответы <span aria-hidden="true">↗</span></button>
      </div>
      <h3 id="request-result-title">${escapeHtml(title)}</h3>
      ${names ? `<div class="replacement-objects">${names.map((name, index) => `<div>
        <span>${index ? "Кандидат" : "Установлено"}</span>
        ${showImages ? `<div class="replacement-image" data-photo="${escapeHtml(name)}" aria-hidden="true"></div>` : ""}
        <strong>${escapeHtml(name)}</strong>
      </div>`).join("")}</div>` : ""}
      <dl class="request-checks">${visibleChecks.map(({ label, text }) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(text)}</dd></div>`).join("")}</dl>
      ${warningLabels.length ? `<ul class="replacement-warnings">${warningLabels.map(label => `<li>${escapeHtml(label)}</li>`).join("")}</ul>` : ""}
      ${comparison?.length ? `<div class="replacement" role="table" aria-label="Сравнение моделей">
        <div class="replacement-head" role="row"><b role="columnheader">Параметр</b><b role="columnheader">${escapeHtml(names[0])}</b><b role="columnheader">${escapeHtml(names[1])}</b></div>
        ${(changed.length ? changed : comparison).map(({ label, old, new: candidate }) => `<div role="row"><b role="rowheader">${escapeHtml(label)}</b><span role="cell">${escapeHtml(old)}</span><span role="cell" ${old !== candidate && old !== "Уточнить" && candidate !== "Уточнить" ? 'class="replacement-change"' : ""}>${escapeHtml(candidate)}</span></div>`).join("")}</div>
        ${changed.length && changed.length < comparison.length ? `<details class="request-result-details"><summary>Совпадающие параметры (${comparison.length-changed.length})</summary><dl class="request-checks">${comparison.filter(field => field.old === field.new).map(field => `<div><dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.old)}</dd></div>`).join("")}</dl></details>` : ""}` : ""}
      ${otherChecks.length ? `<details class="request-result-details"><summary>Что проверить перед заменой</summary><dl class="request-checks">${otherChecks.map(({label,text}) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(text)}</dd></div>`).join("")}</dl></details>` : ""}
      ${parts.length ? `<ul class="request-parts">${parts.map(({ item, installedQuantity, onSheet, needed, pending }) => `<li><a href="${escapeHtml(item.url)}" data-article="${escapeHtml(item.sku)}">${escapeHtml(item.sku)} <span aria-hidden="true">↗</span></a>
        <span>${[installedQuantity ? `${installedQuantity} на объекте` : "", onSheet ? `${onSheet} в ведомости` : "", pending ? "уточнить строку" : needed ? `добавить ${needed} шт.` : ""].filter(Boolean).join(" · ")}</span></li>`).join("")}</ul>` : ""}
      <div class="request-actions">
        ${ready ? '<button class="button button-dark" type="button" data-add-request-parts>Добавить недостающее <span aria-hidden="true">↗</span></button>' : ""}
        <button class="${ready ? "button button-outline" : "button button-dark"}" type="button" data-quote-assessment>В черновик запроса <span aria-hidden="true">↗</span></button>
        ${kit ? '<a class="text-button" href="#kit" data-show-kit>Посмотреть подключение в 3D ↗</a>' : ""}
        ${parts.some(part => part.pending) ? '<a class="text-button" href="#sheet-title">Уточнить в ведомости ↓</a>' : ""}
      </div>`;
    form.hidden = true;
    result.hidden = false;
    if (focus) {
      result.focus({ preventScroll: true });
      result.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  function projectDraft(values) {
    const kind = values.get("kind");
    const prompts = [["site", "Объект"], ...(projectFields[kind] ?? []), ["current", "Действующее оборудование"], ["details", "Требования"]];
    const answers = prompts.filter(([key]) => values.get(key)?.trim()).map(([key, label]) => `${label}: ${values.get(key).trim()}`);
    const attachments = [...form.elements.plans.files];
    if (!(answers.length || attachments.length)) {
      showStep(1, true);
      form.elements.site.setCustomValidity("Укажите объект, требования или добавьте план.");
      form.elements.site.reportValidity();
      return;
    }
    plans = attachments;
    showQuote(false, { title: "Черновик запроса на подбор", context: [`Задача: подбор · ${kind}`, ...answers,
      plans.length ? `Планы к письму: ${plans.map(file => file.name).join(", ")}` : ""].filter(Boolean).join("\n"), attachments: plans.length > 0 });
  }

  function checkFiles(input) {
    const all = [...input.files];
    const invalid = all.some(file => !/\.(?:pdf|png|jpe?g|webp|dwg)$/iu.test(file.name));
    const tooBig = all.reduce((sum, file) => sum + file.size, 0) > fileLimit;
    const message = invalid ? "Выберите файлы PDF, PNG, JPEG, WebP или DWG." : tooBig ? "Суммарный размер файлов превышает 25 МБ." : "";
    input.setCustomValidity(message);
    const status = form.querySelector("#request-file-status");
    status.hidden = !all.length;
    status.textContent = message || `Готово к упаковке: ${all.map(file => file.name).join(", ")}`;
  }

  function suggestedMethod(sku) {
    const product = productCatalog.get(sku);
    if (product?.category === "Wi-Fi") return "poe";
    if (/^RSM\d+D/u.test(sku)) return "fiber";
    if (/^(?:vWLC(?:-AP)?|WLC)$/u.test(sku)) return "license";
    if (/^(?:S?PM|PKM)\d/u.test(sku) || product?.category === "Электропитание") return "power";
    return product?.category === "Коммутаторы" || /^RSM\d+PDAC/u.test(sku) ? "dac" : "other";
  }

  document.addEventListener("click", event => {
    const control = event.target.closest("[data-article], [data-current-article], [data-request-mode], [data-mes2300-sku]");
    if (!control || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (control.matches("[data-article], [data-current-article]")) {
      const product = productCatalog.get(control.dataset.article ?? productOptions.elements.sku.value);
      if (product) { event.preventDefault(); showArticle(product, control); }
    } else if (control.dataset.requestMode) {
      if (control.matches(".selector-modes button")) return;
      const fromCard = article.open;
      if (fromCard) article.close();
      setMode(control.dataset.requestMode, control.dataset.requestSku);
      if (activeMode === "connect" && control.dataset.requestSku) {
        form.elements.method.value = suggestedMethod(control.dataset.requestSku);
        syncFields();
      }
      if (control.matches(".intake-help a") && helpInput.value.trim()) form.elements.details.value = helpInput.value.trim();
      if (fromCard) workbench.focus({ preventScroll: true });
    } else if (article.open) article.close();
  });

  articleAdd.addEventListener("submit", event => {
    event.preventDefault();
    const quantity = articleAdd.elements.quantity.valueAsNumber;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > quantityLimit) return;
    article.close();
    const label = "Добавлено из карточки оборудования";
    if (catalogRows.contains(articleSource) && !matchRow) addFromCatalog(activeArticle.sku, quantity, label);
    else addWorksheetParts([[activeArticle.sku, quantity]], label);
  });
  article.addEventListener("click", event => {
    if (!event.target.closest("[data-article-quote]")) return;
    const quantity = articleAdd.elements.quantity.valueAsNumber;
    if (!articleAdd.reportValidity()) return;
    article.close();
    showQuote(false, { context: `Запрос цены на ${activeArticle.sku} — ${quantity} шт.`, includeSheet: false });
  });
  documentsButton.addEventListener("click", showDocuments);
  document.querySelector("#documents-export").addEventListener("click", () => {
    downloadWorkbook([{ name: "Документы", columns: ["Артикул или строка", "Техническое описание", "Сертификат связи", "Паспорт изделия", "Карточка поставщика", "Запросить"], widths: [36, 62, 62, 62, 62, 42],
      rows: documentRows().map(entry => [entry.name, entry.profile?.datasheet ?? "", entry.profile?.certificate ?? "", entry.profile?.passport ?? "", entry.product?.url ?? "", missingDocuments(entry)]) }], "eltex-dokumenty.xlsx");
  });
  document.querySelector("#documents-request").addEventListener("click", () => {
    const missing = documentRows().filter(missingDocuments).map(entry => `• ${entry.name} — ${missingDocuments(entry)}`);
    documents.close();
    showQuote(false, { title: "Черновик запроса документов", context: ["Просьба предоставить документы для следующих позиций", ...missing].join("\n"), includeSheet: false });
  });
  for (const dialog of [article, documents]) dialog.addEventListener("click", event => {
    if (event.target === dialog && event.clientX < dialog.getBoundingClientRect().left) dialog.close();
  });

  form.addEventListener("input", event => {
    form.elements.site?.setCustomValidity("");
    form.elements.first?.setCustomValidity("");
    event.target.setCustomValidity?.("");
    if (event.target.closest(".request-model")) renderSuggestions(event.target, true);
    clearResult();
  });
  form.addEventListener("change", event => {
    if (event.target === form.elements.plans) {
      checkFiles(event.target);
      plans = event.target.validity.valid ? [...event.target.files] : [];
    }
    syncFields();
    clearResult();
  });
  form.addEventListener("click", event => {
    const action = event.target.closest("button");
    if (!action) return;
    if (action.hasAttribute("data-request-next")) { goToStep(stepIndex + 1); return; }
    if (action.hasAttribute("data-request-back")) { goToStep(stepIndex - 1); return; }
    if (action.hasAttribute("data-request-step")) { goToStep(Number(action.dataset.requestStep)); return; }
    if (action.hasAttribute("data-choice")) {
      const name = action.closest("[data-request-choices]").dataset.requestChoices;
      form.elements[name].value = action.dataset.choice;
      form.elements[name].dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    if (action.hasAttribute("data-request-model")) {
      const input = form.elements[action.closest("[data-model-field]").dataset.modelField];
      input.value = action.dataset.requestModel;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      renderSuggestions(input);
      input.closest(".request-model").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
      return;
    }
    if (!action.hasAttribute("data-request-example")) return;
    const connect = activeMode === "connect";
    form.elements.first.value = "MES2300-24P_AC";
    form.elements.first.setCustomValidity("");
    form.elements.second.value = connect ? "MES2300-24P_DC" : "MES2428P";
    if (connect) {
      form.elements.firstInstalled.checked = true;
      form.elements.secondInstalled.checked = false;
      form.elements.cableInstalled.checked = false;
      form.elements.method.value = "dac";
      form.elements.distance.value = "1.5";
    }
    syncFields();
    showStep(form.querySelectorAll(".request-step").length - 1);
    form.requestSubmit();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const count = form.querySelectorAll(".request-step").length;
    if (stepIndex < count - 1) { goToStep(stepIndex + 1); return; }
    for (let i=0;i<count;i++) if (!isStepValid(i)) return;
    const values = new FormData(form);
    if (activeMode === "project") { projectDraft(values); return; }
    if (!values.get("first").trim() && !values.get("second").trim() && !values.get("details").trim()) {
      showStep(0, true);
      form.elements.first.setCustomValidity("Укажите модель оборудования или опишите задачу.");
      form.elements.first.reportValidity();
      return;
    }
    assessment = activeMode === "connect" ? checkConnection(values) : compareReplacement(values);
    showAssessment(true);
  });
  result.addEventListener("click", event => {
    const action = event.target.closest("button, a");
    if (!assessment || !action) return;
    if (action.matches("[data-edit-request]")) {
      clearResult();
      showStep(0, true);
    } else if (action.matches("[data-quote-assessment]")) showQuote(false, { context: assessment.context });
    else if (action.matches("[data-add-request-parts]")) {
      const parts = worksheetParts(assessment.requirements, assessment.installed);
      if (parts.some(part => part.pending) || !parts.some(part => part.needed)) return;
      addWorksheetParts(parts.filter(part => part.needed).map(({ item, needed }) => [item.sku, needed]), "Подключение оборудования", assessment.context);
    } else if (action.matches("[data-show-kit]")) {
      const kit = document.querySelector("#kit-order");
      const selection = assessment.kit;
      kit.elements.first.value = selection.first.split("_")[1];
      kit.elements.second.value = selection.second.split("_")[1];
      kit.elements.cable.value = `RSM10PDAC${Math.ceil(selection.length)}`;
      for (const [index, name] of ["installedFirst", "installedSecond", "installedCable"].entries()) kit.elements[name].checked = selection.installed[index];
      kit.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  packageButton.addEventListener("click", async () => {
    const draft = getDraftText();
    const selected = plans;
    packageButton.disabled = true;
    try {
      const files = await Promise.all(selected.map(async file => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
      downloadFile(new Blob([EltexXlsx.writeRequestArchive(draft, files)], { type: "application/zip" }), "eltex-zapros-s-planami.zip");
      if (!packageButton.hidden) quoteStatus.textContent = "Архив с запросом и планами подготовлен.";
    } catch {
      if (!packageButton.hidden) quoteStatus.textContent = "Не удалось прочитать планы. Выберите файлы заново или скачайте текст запроса.";
    } finally { packageButton.disabled = false; }
  });

  function syncWorksheet() {
    documentsButton.disabled = !rows.length;
    if (assessment) showAssessment();
  }
  document.addEventListener("worksheetchange", syncWorksheet);
  workbench.addEventListener("selecttask", event => {
    if (activeMode !== event.detail) setMode(event.detail);
  });
  setMode("connect");
  syncWorksheet();
}
