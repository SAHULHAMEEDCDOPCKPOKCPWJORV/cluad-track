// S-curve lines must stop on their own finish dates, with no extra dates after the work ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimePhasedSCurve } from '../../src/lib/scurve';
import { endLinesAtFinish } from '../../src/lib/sectionColors';
import type { Activity } from '../../src/lib/types';

const cal = { isWorking: (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0 }; // Sundays off
const act = (id: string, ps: string, pe: string, dur: number, p: number, extra: Partial<Activity> = {}) =>
  ({ activityId: id, activityName: id, section: 'S', plannedStartDate: ps, plannedEndDate: pe, plannedDuration: dur, progressPercent: p, ...extra }) as Activity;

// Planned finish 2026-03-14; the second activity is late, so the forecast runs to 2026-04-30.
const acts = [
  act('A', '2026-01-05', '2026-01-31', 20, 100, { actualStartDate: '2026-01-05', actualEndDate: '2026-01-31' }),
  act('B', '2026-02-02', '2026-03-14', 30, 40, { actualStartDate: '2026-02-10', actualEndDate: '2026-04-30' }),
];
const r = buildTimePhasedSCurve(acts, { cal, today: '2026-02-20' });

test('no checkpoint dates after the last finish', () => {
  assert.equal(r.baselineTarget, '2026-03-14');
  assert.equal(r.forecastDate, '2026-04-30');
  assert.equal(r.points[r.points.length - 1].date, '2026-04-30');
});

test('planned (blue) line stops on the planned finish date', () => {
  const d = endLinesAtFinish(r.points);
  const lastPlanned = d.filter((p) => p.planned != null).pop()!;
  assert.equal(lastPlanned.date, '2026-03-14');
  assert.equal(lastPlanned.planned, 100);
  assert.ok(d.filter((p) => p.date > '2026-03-14').every((p) => p.planned == null));
});

test('forecast line stops on the forecast finish date', () => {
  const d = endLinesAtFinish(r.points);
  const lastForecast = d.filter((p) => p.forecast != null).pop()!;
  assert.equal(lastForecast.date, '2026-04-30');
  assert.equal(lastForecast.forecast, 100);
});

test('actual line stops when the work is complete', () => {
  const done = buildTimePhasedSCurve([act('A', '2026-01-05', '2026-01-31', 20, 100, { actualStartDate: '2026-01-05', actualEndDate: '2026-01-24' })], { cal, today: '2026-02-20' });
  const d = endLinesAtFinish(done.points);
  const lastActual = d.filter((p) => p.actual != null).pop()!;
  assert.equal(lastActual.actual, 100);
  assert.ok(lastActual.date < '2026-02-20', `actual should stop at completion, not run on to today (${lastActual.date})`);
});

test('"Physical progress %" (S-curve actual today) equals the overall progress KPI', async () => {
  const { earnedPct } = await import('../../src/lib/schedule');
  const mixed = [
    act('A', '2026-01-05', '2026-01-31', 20, 100, { actualStartDate: '2026-01-05', actualEndDate: '2026-01-31', weightage: 30 }),
    act('B', '2026-02-02', '2026-03-14', 30, 40, { actualStartDate: '2026-02-10', weightage: 50 }),
    act('C', '2026-02-02', '2026-02-02', 0, 100, { actualStartDate: '2026-02-02', actualEndDate: '2026-02-02', weightage: 0 }),
    act('M', '2026-03-14', '2026-03-14', 0, 0, { isMilestone: true, weightage: 20 }),
  ];
  const sc = buildTimePhasedSCurve(mixed, { cal, today: '2026-02-20' });
  assert.equal(Math.round(sc.actualToday * 1000) / 1000, Math.round(earnedPct(mixed) * 1000) / 1000);
  assert.equal(Math.round(earnedPct(mixed) * 1000) / 1000, 50); // 30*100% + 50*40% + 0 + 20*0% = 50
});
