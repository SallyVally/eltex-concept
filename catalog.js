"use strict";

const catalogUrl = "https://eltexcm.ru/fast-catalog.html";
const projectUrl = "https://eltexcm.ru/cases/osnashhenie-kommutacionnym-oborudovaniem-logisticheskogo-centra-etm-v-ekb.html";
const salesEmail = "mail@eltexcm.ru";
const photographedProducts = new Set([
  "MES2300-24P_AC", "MES2300-24P_DC", "MES2300-48P", "WEP-30L", "WEP-3ax",
  "RSM10PDAC1", "RSM10W24L20", "ESR-21", "TAU-8.IP",
]);
const liveProducts = new Set(["MES2300-24P_AC", "MES2300-24P_DC", "WEP-30L", "RSM10PDAC1", "RSM10W24L20"]);

const descriptions = new Map([
  ["MES2300-24P_AC", "Коммутатор доступа, 24 × 1G PoE+"],
  ["MES2300-24P_DC", "Коммутатор доступа, 24 × 1G PoE+"],
  ["MES2300-48P", "Коммутатор доступа, 48 × 1G PoE+"],
  ["WEP-30L", "Внутренняя точка доступа Wi-Fi"],
  ["WOP-30LS", "Уличная точка доступа Wi-Fi"],
  ["WEP-3ax", "Точка доступа Wi-Fi 6"],
  ["ESR-21", "Сервисный маршрутизатор"],
  ["RSM10PDAC1", "Кабель SFP+ DAC, 1 м"],
  ["RSM10PDAC2", "Кабель SFP+ DAC, 2 м"],
  ["RSM10W24L20", "Одноволоконный оптический модуль SFP+"],
  ["PM950-220/56", "Блок питания для MES2300-48P"],
  ["WLC", "Лицензия на точку доступа Soft-WLC"],
  ["Airtune", "Лицензия Airtune на точку доступа"],
]);

const productInfo = new Map([
  ["MES2300-24P_AC", { power: "220 В AC", powerNote: "Переменный ток", summary: "4 × 10G SFP+ · бюджет PoE 380 Вт" }],
  ["MES2300-24P_DC", { power: "48 В DC", powerNote: "Постоянный ток, диапазон 36–72 В", summary: "4 × 10G SFP+ · бюджет PoE 380 Вт" }],
]);

function category(url) {
  const section = new URL(url).pathname.split("/")[2] ?? "";
  if (section.includes("ethernet")) return "Коммутаторы";
  if (section.includes("besprovodnoj")) return "Wi-Fi";
  if (section.includes("marshrutizatory") || section === "domashnie-routeri") return "Маршрутизаторы";
  if (section.includes("voip")) return "IP-телефония";
  if (section.includes("xpon")) return "PON";
  if (section.includes("sfp")) return "Оптика и SFP";
  if (section.includes("ustrojstva-elektropitaniya")) return "Электропитание";
  return "Оборудование Eltex";
}

const productCatalog = new Map(sourceCatalog.map(([sku, url, supplierTitle]) => {
  const section = category(url);
  const title = descriptions.get(sku) ?? (supplierTitle === sku ? section : supplierTitle) ?? section;
  return [sku, { sku, url, category: section, title, ...productInfo.get(sku) }];
}));

const sourceFamilies = new Map();
const revisions = new Map();
for (const sku of productCatalog.keys()) {
  if (sku.endsWith("_AC")) {
    const base = sku.slice(0, -3);
    const dcSku = `${base}_DC`;
    if (productCatalog.has(dcSku) && !productCatalog.has(base)) {
      sourceFamilies.set(base, [sku, dcSku]);
    }
  }
  const revision = /^(.+?)\s+rev\./iu.exec(sku);
  if (!revision) continue;
  const base = revision[1];
  if (!revisions.has(base)) revisions.set(base, []);
  revisions.get(base).push(sku);
}
for (const [base, options] of revisions) {
  if (options.length > 1 && !productCatalog.has(base) && !sourceFamilies.has(base)) {
    sourceFamilies.set(base, options);
  }
}

const projectItems = [
  ["MES2300-24P_AC", 4], ["MES2300-48P", 12], ["PM950-220/56", 24],
  ["RSM10PDAC1", 8], ["RSM10PDAC2", 2], ["WEP-30L", 86],
  ["WOP-30LS", 12], ["WLC", 96], ["Airtune", 96],
];

const featuredItems = [
  ["MES5448", 2], ["ESR-21", 1], ["WLC", 1], ["MES2348P", 18],
  ["SMG-500", 1], ["MES3324F", 2], ["TAU-32M.IP-S", 1],
  ["WOP-12ac DC", 18], ["WEP-2ac Smart", 14], ["VP-15P", 30],
];

const projectCases = {
  kamchatka: {
    title: "Соколиный центр",
    description: "Камчатка. Локальная сеть, покрытие Wi-Fi и IP-телефония комплекса.",
    url: "https://eltexcm.ru/cases/sokolinyj-centr-kamchatka%3A-postroenie-lokalnoj-seti-pokrytiya-wi-fi-telefonizaciya-kompleksa.html",
    items: featuredItems,
  },
  etm: {
    title: "Ведомость ЭТМ",
    description: "Оборудование для Wi-Fi в логистическом центре.",
    url: projectUrl,
    items: projectItems,
  },
};

const exampleSpecification = [
  "MES2300-24P — 12 шт.",
  "WEP-30L — 8 шт.",
  "RSM10PDAC1 — 4 шт.",
  "Коммутатор для склада — 2 шт.",
].join("\n");
