// Standard schedule for new projects: Viruksha sections and activities, optional PO section first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MASTER_ACTIVITIES, PO_SECTION, PO_SPAN_DAYS, SECTION_NAMES, STANDARD_COUNT, templateActivities } from '../../src/lib/master';
import { generateFromMaster } from '../../src/lib/schedule';
import { WorkCalendar } from '../../src/lib/calendar';

const STANDARD = [
  ['LAND AND SITE DEVELOPMENT', 9],
  ['ENGINEERING, DESIGN AND DRAWINGS', 31],
  ['PROCUREMENT & MATERIALS', 40],
  ['SERVICES AND ORDER PLACEMENT', 5],
  ['CIVIL AND SITE EXECUTION', 39],
  ['OHTL – OVERHEAD TRANSMISSION LINE', 13],
  ['STATUTORY APPROVALS & CEIG INSPECTION', 8],
  ['GRID CONNECTIVITY – TANGEDCO / NCES', 21],
  ['SYNCHRONIZATION AND COMMISSIONING', 4],
] as const;

const sectionsInOrder = (l: { section: string }[]) => [...new Set(l.map((a) => a.section))];

test('PO section OFF: 9 sections, 170 activities, section 1 is Land and Site Development', () => {
  const t = templateActivities(false);
  assert.equal(t.length, 170);
  assert.equal(STANDARD_COUNT, 170);
  assert.deepEqual(sectionsInOrder(t), STANDARD.map(([s]) => s));
  for (const [s, n] of STANDARD) assert.equal(t.filter((a) => a.section === s).length, n, s);
  assert.deepEqual(t.map((a) => a.sNo), Array.from({ length: 170 }, (_, i) => i + 1));
  assert.equal(t[0].name, 'Land identification');
  assert.equal(t[169].name, 'Inspection visit by NCES & MRT Team - Synchronization & Commissioning of the Plant');
  assert.ok(!t.some((a) => a.section === PO_SECTION));
});

test('PO section ON: PO is section 1, then the 9 standard sections; S.No shifts by 5', () => {
  const t = templateActivities(true);
  assert.equal(t.length, 175);
  assert.deepEqual(sectionsInOrder(t), [PO_SECTION, ...STANDARD.map(([s]) => s)]);
  assert.deepEqual(t.slice(0, 5).map((a) => a.sNo), [1, 2, 3, 4, 5]);
  assert.equal(t[5].name, 'Land identification');
  assert.equal(t[5].sNo, 6);
  assert.equal(t[174].sNo, 175);
  // Land starts after the PO section
  assert.equal(t[5].startDay, PO_SPAN_DAYS);
  assert.ok(t.slice(0, 5).every((a) => a.finishDay < PO_SPAN_DAYS));
  assert.equal(SECTION_NAMES[0], PO_SECTION);
});

test('new project dates follow the Viruksha plan shape from the start date', () => {
  const cal = new WorkCalendar([]);
  const acts = generateFromMaster('P', '2026-09-01', cal);
  const by = new Map(acts.map((a) => [a.activityName, a]));
  assert.deepEqual([by.get('Land identification')!.plannedStartDate, by.get('Land identification')!.plannedEndDate, by.get('Land identification')!.plannedDuration], ['2026-09-01', '2026-09-07', 5]);
  assert.deepEqual([by.get('RCC Control Room (MCR)')!.plannedStartDate, by.get('RCC Control Room (MCR)')!.plannedEndDate], ['2026-10-12', '2026-12-16']);
  assert.equal(acts.map((a) => a.plannedEndDate).sort().pop(), '2027-01-04');
  // weights by duration add up to 100
  assert.ok(Math.abs(acts.reduce((s, a) => s + a.weightage, 0) - 100) < 0.05);
  // every activity id is unique
  assert.equal(new Set(acts.map((a) => a.activityId)).size, acts.length);
});

test('PO on shifts the whole plan after the PO section', () => {
  const cal = new WorkCalendar([]);
  const off = generateFromMaster('P', '2026-09-01', cal, 'x', false);
  const on = generateFromMaster('P', '2026-09-01', cal, 'x', true);
  const land = (l: typeof on) => l.find((a) => a.activityName === 'Land identification')!;
  assert.equal(on[0].activityName, 'Customer PO / LOA received');
  assert.equal(on[0].plannedStartDate, '2026-09-01');
  assert.equal(land(on).plannedStartDate, '2026-09-12'); // 11 days later
  assert.equal(land(off).plannedStartDate, '2026-09-01');
  assert.equal(land(on).sNo, 6);
});

test('the template has no project-specific names and every name is unique within its section', () => {
  assert.ok(!MASTER_ACTIVITIES.some((a) => /acres land pending/i.test(a.name)));
  for (const s of SECTION_NAMES) {
    const names = MASTER_ACTIVITIES.filter((a) => a.section === s).map((a) => a.name.toLowerCase());
    assert.equal(new Set(names).size, names.length, s);
  }
});
