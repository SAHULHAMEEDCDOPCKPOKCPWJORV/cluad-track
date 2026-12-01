// The Excel import reads section-based schedules: numbered section title rows become sections, not activities,
// and formula cells without a saved value come through empty instead of "[object Object]".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExcel } from '../../src/lib/excelImport';

test('section-based workbook with a chart imports every activity under its section', async () => {
  const r = await parseExcel(new File([readFileSync('tests/fixtures/chart-sections.xlsx')], 'chart-sections.xlsx'));
  const names = r.rows.map((x) => x.values.activityName);
  assert.deepEqual(names, ['Sample survey', 'Sample fencing', 'Sample tower erection']);
  assert.deepEqual(r.rows.map((x) => x.values.section), ['SAMPLE SITE WORKS', 'SAMPLE SITE WORKS', 'OHTL – SAMPLE LINE']);
  assert.equal(r.rows[0].values.plannedStartDate, '2026-09-01');
  assert.equal(r.rows[1].values.progressPercent, 50);
  assert.ok(!JSON.stringify(r.rows).includes('[object Object]'));
});
