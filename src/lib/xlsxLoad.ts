// Reads an .xlsx file into an ExcelJS workbook, even when the file has pictures, shapes, charts or text boxes
// that ExcelJS cannot read.
//
// ExcelJS 4.4 crashes with "Cannot read properties of undefined (reading 'anchors')" (and similar) when a
// sheet points to a drawing it could not load. The import only needs cell values, so on such an error the
// drawings are taken out of a copy of the file and it is read again. The user's file is never changed.
import type ExcelJSNS from 'exceljs';

type ExcelJSModule = typeof ExcelJSNS;

/** Removes every drawing / comment-box reference from the sheets of an .xlsx file (cells are untouched). */
export async function stripDrawings(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(buf);
  const sheets = Object.keys(zip.files).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/i.test(n));
  for (const name of sheets) {
    const xml = await zip.file(name)!.async('string');
    const clean = xml
      .replace(/<(?:\w+:)?(?:drawing|legacyDrawing|legacyDrawingHF|picture)\b[^>]*\/>/g, '')
      .replace(/<(?:\w+:)?(?:drawing|legacyDrawing|legacyDrawingHF|picture)\b[^>]*>[\s\S]*?<\/(?:\w+:)?(?:drawing|legacyDrawing|legacyDrawingHF|picture)>/g, '');
    if (clean !== xml) zip.file(name, clean);
  }
  return zip.generateAsync({ type: 'arraybuffer' });
}

/** Loads an .xlsx; if ExcelJS fails on the file's pictures or shapes, loads it again without them. */
export async function loadXlsx(ExcelJS: ExcelJSModule, buf: ArrayBuffer): Promise<ExcelJSNS.Workbook> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
    return wb;
  } catch (first) {
    let clean: ArrayBuffer;
    try {
      clean = await stripDrawings(buf);
    } catch {
      throw new Error('This file could not be opened as an Excel workbook. Save it in Excel as .xlsx (Excel Workbook) and try again.');
    }
    const retry = new ExcelJS.Workbook();
    try {
      await retry.xlsx.load(clean);
      return retry;
    } catch {
      console.warn('[excel import] could not read workbook', first);
      throw new Error('This Excel file could not be read. Open it in Excel, choose Save As → Excel Workbook (.xlsx), and import the new file.');
    }
  }
}
