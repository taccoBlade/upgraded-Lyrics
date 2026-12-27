import { buildZipBuffer } from './lib.mjs';
import Papa from 'papaparse';

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colLetter(n) {
  let s = '';
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) {
    s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  }
  return s;
}

export function buildTracker(songs) {
const csvHeaders = [
  'id', 'region', 'title', 'artist', 'start_sec', 'duration_sec', 'theme', 'spray', 'audio_file',
  'ig_audio_start', 'ig_hook', 'ig_caption', 'ig_hashtags', 'ig_full_post', 'pinned_comment',
];
const rows = songs.map(s => [
  s.id, s.region, s.title, s.artist, s.startSec, s.durationSec, s.theme, s.spray ? 'yes' : 'no', s.audioFile,
  s.startLabel, s.hook, s.caption, s.hashtags, s.post, s.comment,
]);
const manifest = '\uFEFF' + Papa.unparse([csvHeaders,...rows], {escapeFormulae:true, newline:'\r\n'});
// 2. Build native OOXML .xlsx workbook with bold header, wrap text, freeze pane & autofilter
const xlsxHeaders = [...csvHeaders, 'status', 'views', 'shares', 'saves', 'notes'];
const xlsxRows = rows.map((r) => [...r, 'TODO', '', '', '', '']);
const colWidths = [26, 9, 26, 22, 10, 11, 34, 7, 12, 13, 30, 44, 40, 48, 38, 12, 10, 10, 10, 24];
const lastCol = colLetter(xlsxHeaders.length - 1);
const lastRow = xlsxRows.length + 1;

function sheetXml() {
  const cols = colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const renderRow = (cells, rIdx, styleIdx, height) => {
    const hAttr = height ? ` ht="${height}" customHeight="1"` : '';
    const cs = cells.map((val, cIdx) => {
      const ref = `${colLetter(cIdx)}${rIdx}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        return `<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
    }).join('');
    return `<row r="${rIdx}"${hAttr}>${cs}</row>`;
  };
  const body = [
    renderRow(xlsxHeaders, 1, 1, 26),
    ...xlsxRows.map((r, i) => renderRow(r, i + 2, i % 2 === 0 ? 2 : 3, 56)),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${cols}</cols>
  <sheetData>${body}</sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;
}

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Content tracker" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><color rgb="FF111116"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF141418"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF6F5F2"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFE0DDD5"/></left><right style="thin"><color rgb="FFE0DDD5"/></right><top style="thin"><color rgb="FFE0DDD5"/></top><bottom style="thin"><color rgb="FFE0DDD5"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

const xlsxBuf = buildZipBuffer([
  { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
  { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
  { name: 'xl/workbook.xml', data: Buffer.from(workbook, 'utf8') },
  { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(wbRels, 'utf8') },
  { name: 'xl/styles.xml', data: Buffer.from(styles, 'utf8') },
  { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheetXml(), 'utf8') },
]);

return {manifest, xlsx: xlsxBuf};
}
