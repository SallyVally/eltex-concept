import { strToU8, zipSync } from "fflate";

export function writeRequestArchive(text, files) {
  const entries = { "Запрос.txt": strToU8(`\uFEFF${text}`) };
  for (const [index, { name, bytes }] of files.entries()) {
    entries[`Планы/${index + 1} - ${name.replace(/[\\/\u0000-\u001f]/gu, "_")}`] = bytes;
  }
  return zipSync(entries, { level: 0 });
}

const xml = value => String(value ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/gu, "")
  .replace(/[&<>"']/gu, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  })[character]);
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageNamespace = "http://schemas.openxmlformats.org/package/2006";

function worksheet({ columns, rows, widths }) {
  const last = String.fromCharCode(64 + columns.length);
  const range = `A1:${last}${rows.length + 1}`;
  const sheetRows = [columns, ...rows].map((row, index) => {
    const number = index + 1;
    const cells = row.map((value, column) => {
      const coordinate = String.fromCharCode(65 + column) + number;
      if (typeof value === "number") return `<c r="${coordinate}"><v>${value}</v></c>`;
      return `<c r="${coordinate}" s="${index ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${xml(String(value ?? "").slice(0, 32767))}</t></is></c>`;
    });
    const lines = Math.max(...row.map(value => String(value ?? "").split("\n").length), 1);
    return `<row r="${number}" ht="${Math.min(126, Math.max(22, lines * 17))}" customHeight="1">${cells.join("")}</row>`;
  });
  return `<worksheet xmlns="${main}"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${
    widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")
  }</cols><sheetData>${sheetRows.join("")}</sheetData><autoFilter ref="${range}"/></worksheet>`;
}

export function writeWorkbook(sheets) {
  const parts = {};
  const add = (path, body) => { parts[path] = strToU8(declaration + body); };
  add("[Content_Types].xml", `<Types xmlns="${packageNamespace}/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    ${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  add("_rels/.rels", `<Relationships xmlns="${packageNamespace}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add("xl/workbook.xml", `<workbook xmlns="${main}" xmlns:r="${office}"><bookViews><workbookView/></bookViews><sheets>${
    sheets.map(({ name }, index) => `<sheet name="${xml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")
  }</sheets></workbook>`);
  add("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${packageNamespace}/relationships">${
    sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${office}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")
  }<Relationship Id="styles" Type="${office}/styles" Target="styles.xml"/></Relationships>`);
  add("xl/styles.xml", `<styleSheet xmlns="${main}">
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2039A5"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach((sheet, index) => add(`xl/worksheets/sheet${index + 1}.xml`, worksheet(sheet)));
  return zipSync(parts, { level: 4 });
}
