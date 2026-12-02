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

test('PO section ON: Project Initiation & Planning (14) is section 1, then the 9 standard sections; S.No shifts by 14', () => {
  const t = templateActivities(true);
  assert.equal(PO_SECTION, 'Project Initiation & Planning');
  assert.equal(t.length, 184);
  assert.deepEqual(sectionsInOrder(t), [PO_SECTION, ...STANDARD.map(([s]) => s)]);
  assert.deepEqual(t.slice(0, 14).map((a) => a.sNo), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.equal(t[0].name, 'Project kick-off & charter approval');
  assert.equal(t[13].name, 'Planning baseline sign-off');
  assert.equal(t[13].isMilestone, true);
  assert.deepEqual(t[13].predecessors, ['PO-05', 'PO-06', 'PO-08', 'PO-10', 'PO-12', 'PO-13']);
  assert.equal(t[14].name, 'Land identification');
  assert.equal(t[14].sNo, 15);
  assert.equal(t[183].sNo, 184);
  // Land starts after the PO section
  assert.equal(PO_SPAN_DAYS, 23);
  assert.equal(t[14].startDay, PO_SPAN_DAYS);
  assert.ok(t.slice(0, 14).every((a) => a.finishDay < PO_SPAN_DAYS));
  assert.equal(SECTION_NAMES[0], PO_SECTION);
});

test('new project dates follow the Viruksha plan shape from the start date', () => {
  const cal = new WorkCalendar([]);
  const acts = generateFromMaster('P', '2026-09-01', cal);
  const by = new Map(acts.map((a) => [a.activityName, a]));
  // 01-09 .. 07-09 = 7 days: Sunday 06-09 counts as a working day
  assert.deepEqual([by.get('Land identification')!.plannedStartDate, by.get('Land identification')!.plannedEndDate, by.get('Land identification')!.plannedDuration], ['2026-09-01', '2026-09-07', 7]);
  for (const a of acts) if (!a.isMilestone) assert.equal(a.plannedDuration, cal.countWorking(a.plannedStartDate, a.plannedEndDate), a.activityName);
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
  assert.equal(on[0].activityName, 'Project kick-off & charter approval');
  assert.equal(on[0].plannedStartDate, '2026-09-01');
  assert.equal(land(on).plannedStartDate, '2026-09-24'); // 23 days later
  assert.equal(land(off).plannedStartDate, '2026-09-01');
  assert.equal(land(on).sNo, 15);
});

test('the template has no project-specific names and every name is unique within its section', () => {
  assert.ok(!MASTER_ACTIVITIES.some((a) => /acres land pending/i.test(a.name)));
  for (const s of SECTION_NAMES) {
    const names = MASTER_ACTIVITIES.filter((a) => a.section === s).map((a) => a.name.toLowerCase());
    assert.equal(new Set(names).size, names.length, s);
  }
});

test('every section heading has its own colour, the same in every project', async () => {
  const { sectionColorMap } = await import('../../src/lib/sectionColors');
  const on = sectionColorMap(SECTION_NAMES);
  const off = sectionColorMap(SECTION_NAMES.slice(1));
  assert.equal(new Set(on.values()).size, on.size); // no repeated colour
  for (const [k, v] of off) assert.equal(on.get(k), v, k); // PO on/off does not change colours
  const withCustom = sectionColorMap([...SECTION_NAMES, 'Custom / Project-Specific', 'Civil & Infrastructure Works', 'Some imported heading']);
  assert.equal(new Set(withCustom.values()).size, withCustom.size);
});
