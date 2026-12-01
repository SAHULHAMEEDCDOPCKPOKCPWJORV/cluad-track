// Manpower Management rules: daily rows, Sundays, holidays, percentages and aggregation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityRange, activityViews, bandOf, buildDays, cleanCount, dashboardOf, isManpowerSection, manpowerActivities, manpowerPct,
  periodReport, totalsOf, approvedHolidayMap, orphanRecords, type CompanyHoliday, type MPDaily,
} from '../../src/lib/manpower';
import type { Activity } from '../../src/lib/types';

const act = (id: string, section: string, as: string | null, ae: string | null, extra: Partial<Activity> = {}) =>
  ({ activityId: id, activityName: `Act ${id}`, sNo: Number(id.replace(/\D/g, '')) || 1, section, actualStartDate: as, actualEndDate: ae, progressPercent: 50, plannedStartDate: '2026-12-01', plannedEndDate: '2026-12-31', plannedDuration: 10 }) as unknown as Activity & typeof extra;
const rec = (activityId: string, date: string, planned: number | null, actual: number | null, extra: Partial<MPDaily> = {}): MPDaily =>
  ({ activityId, date, planned, actual, siteIncharge: null, remarks: null, offDayWork: false, ...extra });
const hol = (date: string, name: string, status: CompanyHoliday['status']): CompanyHoliday => ({ date, name, source: 'Company', reference: null, status });

test('only Civil & Site Execution sections are included', () => {
  assert.ok(isManpowerSection('CIVIL AND SITE EXECUTION'));
  assert.ok(isManpowerSection('Civil & Infrastructure Works'));
  assert.ok(isManpowerSection('Site Execution'));
  for (const s of ['PROCUREMENT & MATERIALS', 'ENGINEERING, DESIGN AND DRAWINGS', 'LAND AND SITE DEVELOPMENT', 'OHTL – OVERHEAD TRANSMISSION LINE', 'Mechanical Installation'])
    assert.ok(!isManpowerSection(s), s);
  const list = manpowerActivities([act('A3', 'PROCUREMENT & MATERIALS', null, null), act('A2', 'CIVIL AND SITE EXECUTION', null, null), act('A1', 'CIVIL AND SITE EXECUTION', null, null)]);
  assert.deepEqual(list.map((a) => a.activityId), ['A1', 'A2']); // Master Schedule order
});

test('daily rows: every date from actual start to actual end, Sundays identified, none skipped', () => {
  // The example: 01-12-2026 (Tuesday) to 07-12-2026 (Monday).
  const days = buildDays(act('A1', 'CIVIL', '2026-12-01', '2026-12-07'), [], new Map(), '2026-12-01');
  assert.deepEqual(days.map((d) => `${d.date} ${d.weekday}`), [
    '2026-12-01 Tuesday', '2026-12-02 Wednesday', '2026-12-03 Thursday', '2026-12-04 Friday', '2026-12-05 Saturday', '2026-12-06 Sunday', '2026-12-07 Monday',
  ]);
  assert.deepEqual(days.filter((d) => d.kind === 'sunday').map((d) => d.date), ['2026-12-06']);
  assert.equal(days.find((d) => d.kind === 'sunday')!.normalEntry, false); // closed by default
});

test('every Sunday of a long range is identified', () => {
  const days = buildDays(act('A1', 'CIVIL', '2026-11-01', '2027-01-31'), [], new Map(), '2026-12-01');
  const sundays = days.filter((d) => d.kind === 'sunday').map((d) => d.date);
  assert.equal(sundays.length, 14);
  assert.ok(sundays.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0));
});

test('only APPROVED holidays close a day, with their exact name', () => {
  const map = approvedHolidayMap([hol('2026-12-25', 'Christmas', 'approved'), hol('2026-12-24', 'Pending day', 'pending'), hol('2026-12-23', 'Rejected day', 'rejected')]);
  const days = buildDays(act('A1', 'CIVIL', '2026-12-22', '2026-12-26'), [], map, '2026-12-01');
  const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
  assert.equal(byDate['2026-12-25'].kind, 'holiday');
  assert.equal(byDate['2026-12-25'].holidayName, 'Christmas');
  assert.equal(byDate['2026-12-24'].kind, 'work');
  assert.equal(byDate['2026-12-23'].kind, 'work');
});

test('in progress without actual end: rows up to today; not started: no rows', () => {
  assert.deepEqual(activityRange(act('A', 'CIVIL', '2026-11-28', null), '2026-12-01'), { start: '2026-11-28', end: '2026-12-01', open: true });
  assert.equal(activityRange(act('A', 'CIVIL', null, null), '2026-12-01'), null);
  assert.equal(buildDays(act('A', 'CIVIL', null, null), [], new Map(), '2026-12-01').length, 0);
});

test('records outside the new actual dates are kept and flagged, never dropped', () => {
  const days = buildDays(act('A1', 'CIVIL', '2026-12-03', '2026-12-04'), [rec('A1', '2026-12-01', 10, 9), rec('A1', '2026-12-03', 5, 5)], new Map(), '2026-12-10');
  assert.equal(days.length, 3);
  assert.equal(days.find((d) => d.date === '2026-12-01')!.outOfRange, true);
  assert.equal(days.find((d) => d.date === '2026-12-03')!.outOfRange, false);
});

test('manpower %: actual / planned × 100, never Infinity or NaN', () => {
  assert.equal(manpowerPct(10, 8), 80);
  assert.equal(manpowerPct(10, 12), 120);
  assert.equal(manpowerPct(0, 5), null);
  assert.equal(manpowerPct(null, 5), null);
  assert.equal(manpowerPct(10, null), null);
  assert.equal(bandOf(100), 'green');
  assert.equal(bandOf(120), 'green');
  assert.equal(bandOf(99.9), 'orange');
  assert.equal(bandOf(75), 'orange');
  assert.equal(bandOf(74.9), 'red');
  assert.equal(bandOf(null), null);
});

test('aggregation: totals are sums; % only over days with both planned and actual', () => {
  const t = totalsOf([rec('A', '2026-12-01', 10, 8), rec('A', '2026-12-02', 10, 10), rec('A', '2026-12-03', 12, null), rec('A', '2026-12-04', 0, 3)]);
  assert.equal(t.planned, 32);
  assert.equal(t.actual, 21);
  assert.equal(t.pct, 90); // (8+10) / (10+10): the unreported day and the day with 0 planned are left out
  assert.equal(t.daysReported, 3);
  assert.equal(totalsOf([]).pct, null);
});

test('each day keeps its own numbers (no automatic repetition)', () => {
  const v = activityViews([act('C1', 'CIVIL', '2026-12-01', '2026-12-03')], [rec('C1', '2026-12-02', 7, 6)], [], [], '2026-12-03')[0];
  assert.deepEqual(v.days.map((d) => d.record?.planned ?? null), [null, 7, null]);
});

test('dashboard figures come only from saved records', () => {
  const acts = [act('C1', 'CIVIL', '2026-11-28', '2026-12-05'), act('C2', 'CIVIL', '2026-11-20', '2026-11-25', { progressPercent: 100 }), act('P1', 'PROCUREMENT', '2026-11-20', '2026-12-05')];
  const daily = [rec('C1', '2026-11-30', 10, 7, { siteIncharge: 'Ravi' }), rec('C2', '2026-11-24', 5, 5), rec('P1', '2026-11-24', 99, 99)];
  const views = activityViews(acts, daily, [{ activityId: 'C2', siteIncharge: 'Kumar' }], [], '2026-12-01');
  const d = dashboardOf(views, [{ name: 'Ravi', phone: null, active: true }]);
  assert.equal(d.planned, 15);
  assert.equal(d.actual, 12);
  assert.equal(d.pct, 80);
  assert.equal(d.activeActivities, 1); // C1 runs today; C2 finished
  assert.equal(d.belowPlanned, 1); // C1 at 70%
  assert.equal(d.siteIncharges, 2); // Ravi, Kumar (no duplicates)
  assert.equal(orphanRecords(acts, daily).length, 1); // the procurement record is not a manpower activity
});

test('weekly (Monday–Sunday) and monthly reports', () => {
  const r = [rec('A', '2026-11-29', 4, 4), rec('A', '2026-11-30', 10, 5), rec('A', '2026-12-06', 2, 2), rec('A', '2026-12-07', 1, 1)];
  const w = periodReport(r, 'week');
  assert.deepEqual(w.map((x) => [x.from, x.to, x.planned, x.actual]), [['2026-11-23', '2026-11-29', 4, 4], ['2026-11-30', '2026-12-06', 12, 7], ['2026-12-07', '2026-12-13', 1, 1]]);
  const m = periodReport(r, 'month');
  assert.deepEqual(m.map((x) => [x.key, x.planned, x.actual]), [['2026-11', 14, 9], ['2026-12', 3, 3]]);
});

test('input counts: whole numbers 0..10000 or blank', () => {
  assert.equal(cleanCount(''), null);
  assert.equal(cleanCount(null), null);
  assert.equal(cleanCount('12'), 12);
  assert.equal(cleanCount(0), 0);
  for (const bad of ['-1', '2.5', 'abc', 10001, Infinity]) assert.equal(cleanCount(bad), 'invalid', String(bad));
});
