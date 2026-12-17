"use strict";

const mes2300Sheet = "https://eltex.ru/storage/upload_center/files/56/MES2300-24-D-P_MES2300-48P_datasheet_6.6.14.3.pdf";
const mes24Sheet = "https://eltex.ru/storage/upload_center/files/34/MES24%D1%85%D1%85_PoE_datasheet_10.4.6.pdf";
const wep30Sheet = "https://eltex.ru/storage/upload_center/files/50/WEP-30L_WEP-30L-Z_datasheet_2.14.0.pdf";
const mes2300Certificate = "https://eltex.ru/storage/upload_center/files/14/Sertifikat-OS-4-SPD-3567.pdf";
const mes48Certificate = "https://eltex.ru/storage/upload_center/files/53/%D0%A1%D0%B5%D1%80%D1%82%D0%B8%D1%84%D0%B8%D0%BA%D0%B0%D1%82%20%D0%9E%D0%A1-4-%D0%A1%D0%9F%D0%94-3535.pdf";

const requestProfiles = new Map([
  ["MES2300-24P_AC", { ports: 24, uplink: 10, poeBudget: 380, power: "200–240 В AC", level: "L3", size: "430 × 44 × 203 мм", datasheet: mes2300Sheet, certificate: mes2300Certificate }],
  ["MES2300-24P_DC", { ports: 24, uplink: 10, poeBudget: 380, power: "36–72 В DC", level: "L3", size: "430 × 44 × 203 мм", datasheet: mes2300Sheet, certificate: mes2300Certificate }],
  ["MES2300D-24P", { ports: 24, uplink: 10, maxPoeBudget: 720, power: "До двух сменных БП", level: "L3", size: "440 × 44 × 425 мм", datasheet: mes2300Sheet,
    supplies: { AC: "PM380-220/56", DC: "PM380-48/56" } }],
  ["MES2300-48P", { ports: 48, uplink: 10, maxPoeBudget: 1450, power: "До двух сменных БП", level: "L3", size: "440 × 44 × 490 мм", datasheet: mes2300Sheet, certificate: mes48Certificate,
    supplies: { AC: "PM950-220/56", DC: "PM950-48/56" } }],
  ["PM380-220/56", { power: "176–264 В AC", powerOutput: "380 Вт", datasheet: mes2300Sheet }],
  ["PM380-48/56", { power: "36–72 В DC", powerOutput: "380 Вт", datasheet: mes2300Sheet }],
  ["PM950-220/56", { power: "100–240 В AC", powerOutput: "950 Вт", datasheet: mes2300Sheet }],
  ["PM950-48/56", { power: "36–72 В DC", powerOutput: "950 Вт", datasheet: mes2300Sheet }],
  ["MES2428P", { ports: 24, uplink: 1, combo: true, poeBudget: 370, power: "176–264 В AC", level: "L2", size: "430 × 44 × 204 мм", datasheet: mes24Sheet }],
  ["MES2428P_DC", { ports: 24, uplink: 1, combo: true, poeBudget: 370, power: "36–72 В DC", level: "L2", size: "430 × 44 × 305 мм", datasheet: mes24Sheet }],
  ["MES2424P AC", { ports: 24, uplink: 10, poeBudget: 370, power: "176–264 В AC", level: "L3", size: "430 × 44 × 225 мм", datasheet: mes24Sheet }],
  ["WEP-30L", { wifi: "Wi-Fi 6 · 2,4 и 5 ГГц", ethernet: "1 Гбит/с", poeClass: "802.3af", size: "Ø 230 × 56 мм", datasheet: wep30Sheet }],
  ["WEP-30L-Z", { wifi: "Wi-Fi 6 · 2,4 и 5 ГГц · Z-Wave", ethernet: "1 Гбит/с", poeClass: "802.3af", size: "Ø 230 × 56 мм", datasheet: wep30Sheet }],
  ["WEP-3ax", { wifi: "Wi-Fi 6 · 2,4 и 5 ГГц", ethernet: "2,5 Гбит/с", poeClass: "802.3at", size: "Ø 230 × 56 мм", datasheet: "https://eltex.ru/storage/upload_center/files/63/WEP-3ax_datasheet_1.17.1.pdf" }],
  ...[1, 2, 3, 5].map(meters => [`RSM10PDAC${meters}`, { meters, rate: "10 Гбит/с", connector: "SFP+ ↔ SFP+" }]),
  ["RSM10W24L20", { range: "20 км", rate: "10 Гбит/с", connector: "LC · WDM" }],
  ["RSM10D1L03I", { meters: 300, rate: "10 Гбит/с", connector: "LC · два многомодовых волокна" }],
  ["RSM10D3L10", { meters: 10000, rate: "10 Гбит/с", connector: "LC · два одномодовых волокна" }],
  ["vWLC-AP", { license: "Одна точка доступа на контроллере vWLC" }],
]);

const requestParameters = new Map([
  ["ports", ["Порты PoE/PoE+", item => `${item.ports} × 1G`]],
  ["uplink", ["Аплинки", item => item.combo ? "4 × 1G Combo" : `4 × ${item.uplink}G SFP+`]],
  ["poeBudget", ["Бюджет PoE", item => item.poeBudget ? `${item.poeBudget} Вт` : `До ${item.maxPoeBudget} Вт, зависит от БП`]],
  ["power", ["Питание", item => item.power]],
  ["powerOutput", ["Выходная мощность", item => item.powerOutput]],
  ["level", ["Уровень", item => item.level]],
  ["wifi", ["Радиоинтерфейс", item => item.wifi]],
  ["ethernet", ["Ethernet", item => item.ethernet]],
  ["poeClass", ["Питание по Ethernet", item => item.poeClass]],
  ["meters", ["Длина", item => `${item.meters} м`]],
  ["range", ["Дальность", item => item.range]],
  ["rate", ["Скорость", item => item.rate]],
  ["connector", ["Разъёмы", item => item.connector]],
  ["license", ["Лицензирование", item => item.license]],
  ["size", ["Габариты", item => item.size]],
]);

function articleFacts(sku) {
  const profile = requestProfiles.get(sku);
  if (!profile) return new Map();
  return new Map(Array.from(requestParameters, ([key, [label, display]]) =>
    [label, profile[key] === undefined && !(key === "poeBudget" && profile.maxPoeBudget) ? "" : display(profile)]
  ).filter(([, value]) => value));
}

const fieldHelpByCategory = {
  "Коммутаторы": "Питание, свободные порты, нужная скорость, тип кабеля и глубина стойки.",
  "Wi-Fi": "Помещение или улица, питание, действующий контроллер и его версия.",
  "Маршрутизаторы": "Тип канала, требуемая пропускная способность, интерфейсы и действующая конфигурация.",
  "Оптика и SFP": "Оборудование на обоих концах, скорость, тип волокна, длина и разъёмы.",
  "PON": "Модели OLT и ONT, стандарт PON, делители и параметры линии.",
  "IP-телефония": "Действующая АТС, число абонентов, интерфейсы и питание.",
  "Электропитание": "Модель устройства, входное напряжение и нужна ли работа с резервом.",
};

function articleRequestHelp(product) {
  if (!product) return "Укажите используемые модели, ревизии и условия на объекте.";
  if (/^(?:ECCM|Airtune|WLC$|vWLC-AP|SoftWLC)/iu.test(product.sku)) {
    return "Укажите контроллер или систему управления, версию ПО и число устройств для лицензирования.";
  }
  return fieldHelpByCategory[product.category] ?? "Укажите задачу, среду установки и действующее оборудование.";
}
