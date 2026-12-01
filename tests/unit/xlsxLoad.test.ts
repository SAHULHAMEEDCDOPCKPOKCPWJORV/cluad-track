// The Excel import must read schedules from workbooks with logos/shapes, including ones ExcelJS cannot parse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { loadXlsx } from '../../src/lib/xlsxLoad';

const load = (name: string) => {
  const b = readFileSync(`tests/fixtures/${name}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

test('plain ExcelJS fails on a workbook with an unreadable drawing (the reported bug)', async () => {
  await assert.rejects(new ExcelJS.Workbook().xlsx.load(load('broken-drawing.xlsx')), /anchors/);
});

test('loadXlsx reads the cells of that workbook anyway', async () => {
  const wb = await loadXlsx(ExcelJS, load('broken-drawing.xlsx'));
  const ws = wb.worksheets[0];
  assert.equal(ws.getRow(2).getCell(1).value, 'A1010');
  assert.equal(ws.getRow(3).getCell(2).value, 'Land agreement');
});

test('a normal workbook with a logo still loads directly', async () => {
  const wb = await loadXlsx(ExcelJS, load('with-logo.xlsx'));
  assert.equal(wb.worksheets[0].rowCount, 3);
});

test('a file that is not Excel gives a clear message', async () => {
  const junk = new TextEncoder().encode('not an excel file').buffer as ArrayBuffer;
  await assert.rejects(loadXlsx(ExcelJS, junk), /could not be (opened|read)/);
});

test('workbook with a chart ExcelJS cannot parse: plain ExcelJS fails, loadXlsx reads it', async () => {
  await assert.rejects(new ExcelJS.Workbook().xlsx.load(load('chart-sections.xlsx')), /anchors/);
  const wb = await loadXlsx(ExcelJS, load('chart-sections.xlsx'));
  assert.equal(wb.worksheets[0].getRow(3).getCell(2).value, 'Sample survey');
});
