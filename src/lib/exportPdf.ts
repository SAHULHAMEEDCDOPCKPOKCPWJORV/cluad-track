'use client';
// Client PDF report: 4 landscape A4 pages, presentation style.
//  1. Project dashboard: overall S-curve (same as the website) with the progress details
//  2. Section-wise progress (rings and bars, actual vs planned %)
//  3. Section-wise S-curves (same as the website)
//  4. Work done in the last week and the week before, as charts
import { addDays, fmt } from './calendar';
import type { ExportCtx } from './exportExcel';
import { buildTimePhasedSCurve, type SCurveOptions, type SCurveResult } from './scurve';
import { chartPoints } from './scurveView';
import { sectionColorMap, trimCurve } from './sectionColors';
import { ringPng, siteSCurvePng, weekBarsPng, type WeekRow } from './reportCharts';
import type { Activity } from './types';

// Standard PDF fonts only cover WinAnsi; replace characters they cannot draw.
const clean = (v: unknown): string =>
  String(v ?? '').replace(/→/g, '->').replace(/←/g, '<-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/◆/g, '*').replace(/[^\x00-\xFF–—‘’“”•…€]/g, '');

type RGB = [number, number, number];
const rgb = (hex: string): RGB => { const h = hex.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB; };
const mix = (hex: string, a: number): RGB => rgb(hex).map((v) => Math.round(v + (255 - v) * a)) as RGB;
const INK: RGB = [15, 23, 42], MUTED: RGB = [100, 116, 139], LINE: RGB = [226, 232, 240], SOFT: RGB = [248, 250, 252];
const GREEN = '#10b981', BLUE = '#3b82f6', ROSE = '#f43f5e', AMBER = '#f59e0b';
const PX = 3.78; // canvas px per mm at 96 dpi
const pct = (v: number) => `${v.toFixed(2)}%`;
const pp = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)} pp`;
const ddmm = (d: string) => fmt(d).slice(0, 5);

async function logoDataUrl(): Promise<string | null> {
  try {
    const b = await (await fetch('/swelect-logo.png')).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(null); r.readAsDataURL(b); });
  } catch { return null; }
}

/** Value of a curve line on a date (the last checkpoint on or before it; 0 before the curve starts). */
function valueAt(r: SCurveResult, d: string, key: 'planned' | 'actual'): number {
  let v = 0;
  for (const p of r.points) { if (p.date > d) break; const x = p[key]; if (x != null) v = x; }
  return v;
}

export async function exportPdf(x: ExportCtx) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 10;
  const p = x.project, k = x.kpis, r = x.report, today = x.today;
  const logo = await logoDataUrl();
  const TOTAL = 4;

  // Same engine and options as the website dashboard.
  const scOpts: SCurveOptions = { cal: x.cal, today, hint: (a) => x.an.byId.get(a.activityId) };
  const sc = buildTimePhasedSCurve(x.activities, scOpts);
  const secKeys = x.sections.map((s) => s.key);
  const colors = sectionColorMap(secKeys);
  const w1 = addDays(today, -7), w2 = addDays(today, -14);
  const secs = x.sections.map((s, i) => {
    const acts = x.activities.filter((a) => a.section === s.key);
    const cr = buildTimePhasedSCurve(acts, scOpts);
    const wk = buildTimePhasedSCurve(acts, { ...scOpts, extraDates: [w1, w2] });
    return { s, i, acts, r: cr, wk, color: colors.get(s.key) ?? GREEN, curve: trimCurve(cr.points) };
  });
  const fcDelay = sc.forecastDate > sc.baselineTarget ? x.cal.workingDiff(sc.baselineTarget, sc.forecastDate) : 0;

  // ── shared page furniture ──────────────────────────────────────────────
  const text = (t: unknown, tx: number, ty: number, o: { size?: number; bold?: boolean; color?: RGB; align?: 'left' | 'center' | 'right'; maxWidth?: number } = {}) => {
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
    doc.setFontSize(o.size ?? 9);
    doc.setTextColor(...(o.color ?? INK));
    doc.text(clean(t), tx, ty, { align: o.align ?? 'left', maxWidth: o.maxWidth });
  };
  const card = (cx: number, cy: number, cw: number, ch: number, accent?: string) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...(accent ? mix(accent, 0.55) : LINE));
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, cy, cw, ch, 2.5, 2.5, 'FD');
    if (accent) { doc.setFillColor(...rgb(accent)); doc.roundedRect(cx, cy, cw, 1.6, 0.8, 0.8, 'F'); }
  };
  const page = (no: number, title: string, sub: string) => {
    if (no > 1) doc.addPage();
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, W, H, 'F');
    doc.setFillColor(11, 18, 32);
    doc.rect(0, 0, W, 17, 'F');
    doc.setFillColor(...rgb(GREEN));
    doc.rect(0, 17, W, 0.9, 'F');
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(M, 3.5, 33, 10, 2, 2, 'F');
    if (logo) doc.addImage(logo, 'PNG', M + 2.5, 4.6, 27.6, 8, 'logo', 'FAST');
    else text('SWELECT', M + 16.5, 10.5, { size: 11, bold: true, align: 'center', color: [11, 18, 32] });
    text(p.name, W - M, 8.2, { size: 10, bold: true, color: [255, 255, 255], align: 'right' });
    text(`Project Progress Report  |  ${fmt(today)}`, W - M, 13, { size: 8, color: [148, 163, 184], align: 'right' });
    // page title
    doc.setFillColor(...rgb(GREEN));
    doc.roundedRect(M, 22.5, 9, 7, 1.5, 1.5, 'F');
    text(String(no).padStart(2, '0'), M + 4.5, 27.4, { size: 10, bold: true, color: [255, 255, 255], align: 'center' });
    text(title, M + 12, 28, { size: 16, bold: true });
    text(sub, M + 12, 33, { size: 8.5, color: MUTED });
    // footer
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(M, H - 8, W - M, H - 8);
    text(`SWELECT Energy Systems Limited  •  Confidential  •  Generated ${fmt(today)} by ${x.user}`, M, H - 4, { size: 7, color: MUTED });
    text(`Page ${no} of ${TOTAL}`, W - M, H - 4, { size: 7, color: MUTED, align: 'right' });
  };
  const chip = (label: string, cx: number, cy: number, color: string, o: { fg?: RGB; size?: number } = {}) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(o.size ?? 7);
    const w = doc.getTextWidth(clean(label)) + 4;
    doc.setFillColor(...rgb(color));
    doc.roundedRect(cx, cy - 3.2, w, 4.4, 1.2, 1.2, 'F');
    text(label, cx + 2, cy, { size: o.size ?? 7, bold: true, color: o.fg ?? [255, 255, 255] });
    return w;
  };

  const healthHex = r.health === 'On Track' ? GREEN : r.health === 'At Risk' ? AMBER : ROSE;

  // ── Page 1: dashboard + overall S-curve ───────────────────────────────
  page(1, 'Project Dashboard', `${p.capacityMw} MW ${p.projectType}  |  ${[p.village, p.district, p.state].filter(Boolean).join(', ') || 'Location not set'}  |  Planned ${fmt(p.plannedStartDate)} to ${fmt(sc.baselineTarget)}`);
  doc.setFillColor(...rgb(healthHex));
  doc.roundedRect(W - M - 44, 22, 44, 10, 2.5, 2.5, 'F');
  text(`HEALTH: ${r.health.toUpperCase()}`, W - M - 22, 28.4, { size: 9.5, bold: true, color: [255, 255, 255], align: 'center' });

  const cY = 38, cW = 192, cH = 155;
  card(M, cY, cW, cH, GREEN);
  text('Overall Project S-Curve Progression', M + 5, cY + 8, { size: 12, bold: true });
  text('Baseline Target:', M + 5, cY + 13.5, { size: 8, color: MUTED });
  text(fmt(sc.baselineTarget), M + 28, cY + 13.5, { size: 8, bold: true, color: rgb('#b45309') });
  text('|   Forecast:', M + 45, cY + 13.5, { size: 8, color: MUTED });
  text(fmt(sc.forecastDate), M + 63, cY + 13.5, { size: 8, bold: true, color: rgb(sc.forecastDate > sc.baselineTarget ? '#e11d48' : '#059669') });
  chip('WEEKLY S-CURVE', M + cW - 32, cY + 9, BLUE);
  const overallPts = chartPoints(sc.points, { mode: 'week', today, baseline: sc.baselineTarget });
  const chW = cW - 6, chH = 110;
  doc.addImage(siteSCurvePng(overallPts, { width: chW * PX, height: chH * PX, today, baseline: sc.baselineTarget, forecast: sc.forecastDate }), 'PNG', M + 3, cY + 17, chW, chH, undefined, 'FAST');
  const tiles: [string, string, string][] = [
    ['Interval Precision', 'Weekly Tracking', '#0f172a'],
    ['Checkpoint Periods', `${overallPts.filter((q) => q.date && new Date(`${q.date}T00:00:00Z`).getUTCDay() === 0).length} Weeks`, '#b45309'],
    ['Approved Planned (today)', pct(sc.plannedToday), '#2563eb'],
    ['Verified Actual', pct(sc.actualToday), '#059669'],
  ];
  const tw = (cW - 10 - 9) / 4;
  tiles.forEach(([l, v, c], i) => {
    const tx = M + 5 + i * (tw + 3), ty = cY + cH - 21;
    doc.setFillColor(...SOFT); doc.setDrawColor(...LINE); doc.roundedRect(tx, ty, tw, 16, 2, 2, 'FD');
    text(l, tx + 3, ty + 5.5, { size: 7, color: MUTED });
    text(v, tx + 3, ty + 12, { size: 11, bold: true, color: rgb(c) });
  });

  // progress details
  const dX = M + cW + 5, dW = W - M - dX;
  card(dX, cY, dW, cH, GREEN);
  text('Progress Details', dX + 5, cY + 8, { size: 12, bold: true });
  text(`Data date ${fmt(today)}`, dX + 5, cY + 13.5, { size: 8, color: MUTED });
  const ring = 44;
  doc.addImage(ringPng(sc.actualToday, sc.plannedToday, GREEN, { size: ring * PX, big: true }), 'PNG', dX + (dW - ring) / 2, cY + 16, ring, ring, undefined, 'FAST');
  const rows: [string, string, string?][] = [
    ['Planned Progress', pct(sc.plannedToday), '#2563eb'],
    ['Schedule Variance', pp(sc.variance), sc.variance < -0.005 ? '#e11d48' : '#059669'],
    ['Planned COD', fmt(sc.baselineTarget), '#b45309'],
    ['Forecast Finish', `${fmt(sc.forecastDate)}${fcDelay > 0 ? `  (+${fcDelay} wd)` : ''}`, fcDelay > 0 ? '#e11d48' : '#059669'],
    ['Working Days Left', String(k.workingDaysRemaining)],
    ['Activities Complete', `${k.completed} / ${k.total}`, '#059669'],
    ['Critical Path Delays', String(k.criticalDelays), k.criticalDelays ? '#e11d48' : '#059669'],
  ];
  let ry = cY + 66;
  rows.forEach(([l, v, c], i) => {
    if (i % 2 === 0) { doc.setFillColor(...SOFT); doc.rect(dX + 3, ry - 4.3, dW - 6, 6.6, 'F'); }
    text(l, dX + 6, ry, { size: 8.5, color: [51, 65, 85] });
    text(v, dX + dW - 6, ry, { size: 9, bold: true, color: c ? rgb(c) : INK, align: 'right' });
    ry += 6.6;
  });
  // activity status distribution
  ry += 2;
  text('Activity Status', dX + 5, ry + 2, { size: 9, bold: true });
  const notStarted = Math.max(0, k.total - k.completed - k.inProgress - k.delayed - k.onHold);
  const parts: [string, number, string][] = [['Completed', k.completed, GREEN], ['In Progress', k.inProgress, BLUE], ['Delayed', k.delayed, ROSE], ['On Hold', k.onHold, AMBER], ['Not Started', notStarted, '#94a3b8']];
  const bx = dX + 5, bw = dW - 10, by = ry + 5;
  let acc = 0;
  doc.setFillColor(...LINE); doc.roundedRect(bx, by, bw, 5, 1.5, 1.5, 'F');
  for (const [, n, c] of parts) {
    if (!n) continue;
    const w = (bw * n) / Math.max(1, k.total);
    doc.setFillColor(...rgb(c)); doc.rect(bx + acc, by, w, 5, 'F'); acc += w;
  }
  parts.forEach(([l, n, c], i) => {
    const lx = bx + (i % 3) * (bw / 3), ly = by + 10 + Math.floor(i / 3) * 5;
    doc.setFillColor(...rgb(c)); doc.circle(lx + 1.2, ly - 1.1, 1.2, 'F');
    text(`${l} ${n}`, lx + 3.5, ly, { size: 7.2, color: [51, 65, 85] });
  });

  // ── Page 2: section-wise planned vs actual (one chart for all sections) ──
  const grid = (n: number) => { const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4; return { cols, rows: Math.max(1, Math.ceil(n / cols)) }; };
  page(2, 'Section-wise Progress', 'Planned vs actual % to date for every section');
  {
    const X0 = M, Y0 = 38, CW = W - 2 * M, CH = H - 10 - Y0 - 1;
    card(X0, Y0, CW, CH, GREEN);
    // columns
    // right-hand columns are placed from the card edge inwards, so they always fit
    const fcC = X0 + CW - 19, doneC = fcC - 27, varC = doneC - 25;
    const nameX = X0 + 5, barX = X0 + 84, barW = varC - 17 - barX;
    const headY = Y0 + 9;
    text('SECTION', nameX, headY, { size: 7.5, bold: true, color: MUTED });
    text('PLANNED vs ACTUAL PROGRESS', barX, headY, { size: 7.5, bold: true, color: MUTED });
    text('VARIANCE', varC, headY, { size: 7.5, bold: true, color: MUTED, align: 'center' });
    text('DONE', doneC, headY, { size: 7.5, bold: true, color: MUTED, align: 'center' });
    text('FORECAST FINISH', fcC, headY, { size: 7.5, bold: true, color: MUTED, align: 'center' });
    // legend (top right of the bar column)
    const lgY = headY - 0.2;
    doc.setFillColor(...mix(BLUE, 0.35)); doc.roundedRect(barX + barW - 52, lgY - 2.6, 6, 3, 1, 1, 'F');
    text('Planned %', barX + barW - 44.5, lgY, { size: 7.5, color: [51, 65, 85] });
    doc.setFillColor(...rgb(GREEN)); doc.roundedRect(barX + barW - 25, lgY - 2.6, 6, 3, 1, 1, 'F');
    text('Actual %', barX + barW - 17.5, lgY, { size: 7.5, color: [51, 65, 85] });
    doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.line(X0 + 3, headY + 3, X0 + CW - 3, headY + 3);

    const rowsAll = [
      ...secs.map(({ s, i, r: cr, color }) => ({ no: String(i + 1), name: s.key, color, planned: cr.plannedToday, actual: cr.actualToday, done: `${s.completed}/${s.total}`, fc: cr.forecastDate, late: cr.forecastDate > cr.baselineTarget, overall: false })),
      { no: '', name: 'OVERALL PROJECT', color: '#0f172a', planned: sc.plannedToday, actual: sc.actualToday, done: `${k.completed}/${k.total}`, fc: sc.forecastDate, late: sc.forecastDate > sc.baselineTarget, overall: true },
    ];
    const top = headY + 5, bottom = Y0 + CH - 12;
    const rh = (bottom - top) / rowsAll.length;
    const bh = Math.min(4.2, rh * 0.27);
    // gridlines + scale
    for (let t = 0; t <= 100; t += 25) {
      const gx = barX + (barW * t) / 100;
      doc.setDrawColor(...LINE); doc.setLineWidth(0.25); doc.setLineDashPattern([0.8, 0.8], 0);
      doc.line(gx, top, gx, bottom); doc.setLineDashPattern([], 0);
      text(`${t}%`, gx, bottom + 4.5, { size: 7, color: MUTED, align: 'center' });
    }
    rowsAll.forEach((r2, idx) => {
      const ry0 = top + idx * rh, cy = ry0 + rh / 2;
      if (r2.overall) { doc.setFillColor(...mix(GREEN, 0.9)); doc.rect(X0 + 1, ry0 + 0.6, CW - 2, rh - 1.2, 'F'); doc.setDrawColor(...mix(GREEN, 0.5)); doc.setLineWidth(0.4); doc.line(X0 + 3, ry0 + 0.6, X0 + CW - 3, ry0 + 0.6); }
      else if (idx % 2 === 1) { doc.setFillColor(...SOFT); doc.rect(X0 + 1, ry0, CW - 2, rh, 'F'); }
      // name
      doc.setFillColor(...rgb(r2.color)); doc.roundedRect(nameX - 1.5, cy - rh * 0.32, 1.3, rh * 0.64, 0.6, 0.6, 'F');
      let nx = nameX + 2;
      if (r2.no) nx += chip(r2.no, nameX + 2, cy + 1.1, r2.color, { size: 7.5 }) + 2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(r2.overall ? 9 : 8.2);
      const lines = (doc.splitTextToSize(clean(r2.name), barX - nx - 4) as string[]).slice(0, 2);
      lines.forEach((ln, j) => text(ln, nx, cy + 1.2 + (j - (lines.length - 1) / 2) * 3.5, { size: r2.overall ? 9 : 8.2, bold: true, color: r2.overall ? rgb('#065f46') : INK }));
      // bars
      const bar = (v: number, y: number, fill: RGB, label: RGB) => {
        doc.setFillColor(...mix('#94a3b8', 0.85)); doc.roundedRect(barX, y, barW, bh, bh / 2, bh / 2, 'F');
        const w = (barW * Math.max(0, Math.min(100, v))) / 100;
        if (w > 0) { doc.setFillColor(...fill); doc.roundedRect(barX, y, Math.max(bh, w), bh, bh / 2, bh / 2, 'F'); }
        const inside = w > 22;
        text(pct(v), inside ? barX + w - 1.8 : barX + Math.max(bh, w) + 1.8, y + bh - 1, { size: 7, bold: true, color: inside ? [255, 255, 255] : label, align: inside ? 'right' : 'left' });
      };
      bar(r2.planned, cy - bh - 0.6, mix(BLUE, 0.35), rgb('#1d4ed8'));
      bar(r2.actual, cy + 0.6, rgb(r2.overall ? GREEN : r2.color), rgb('#047857'));
      // variance pill
      const v = r2.actual - r2.planned, bad = v < -0.005;
      doc.setFillColor(...mix(bad ? ROSE : GREEN, 0.85)); doc.roundedRect(varC - 11, cy - 3, 22, 6, 3, 3, 'F');
      text(`${v > 0 ? '+' : ''}${v.toFixed(2)}`, varC, cy + 1.1, { size: 8, bold: true, color: rgb(bad ? '#be123c' : '#047857'), align: 'center' });
      text(r2.done, doneC, cy + 1.1, { size: 8.5, bold: true, align: 'center' });
      text(fmt(r2.fc), fcC, cy + 1.1, { size: 8.5, bold: true, color: rgb(r2.late ? '#e11d48' : '#059669'), align: 'center' });
    });
    text('Variance in percentage points (actual minus planned). Done = activities completed / total. Red forecast = later than the section\'s planned finish.', X0 + 5, Y0 + CH - 2.5, { size: 6.5, color: MUTED });
  }

  // ── Page 3: section-wise S-curves ─────────────────────────────────────
  page(3, 'Section-wise S-Curves', 'Planned baseline, actual earned and forecast for every section (weekly checkpoints, same as the website)');
  {
    const { cols, rows: rws } = grid(secs.length);
    const gx = M, gy = 38, gw = W - 2 * M, gh = H - 10 - gy - 1, gap = 4;
    const w = (gw - gap * (cols - 1)) / cols, h = (gh - gap * (rws - 1)) / rws;
    secs.forEach(({ s, i, r: cr, color, curve }) => {
      const cx = gx + (i % cols) * (w + gap), cy = gy + Math.floor(i / cols) * (h + gap);
      card(cx, cy, w, h, color);
      doc.setFillColor(...mix(color, 0.9)); doc.rect(cx + 0.3, cy + 1.6, w - 0.6, 9.4, 'F');
      const cw = chip(String(i + 1), cx + 3, cy + 6.6, color, { size: 7.5 });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.8);
      let nm = clean(s.key);
      while (doc.getTextWidth(nm) > w - cw - 8 && nm.length > 4) nm = `${nm.slice(0, -2)}…`;
      text(nm, cx + 5 + cw, cy + 6.6, { size: 7.8, bold: true, color: rgb(color).map((c) => Math.round(c * 0.75)) as RGB });
      text(`Baseline: ${fmt(cr.baselineTarget)}   |   Forecast: ${fmt(cr.forecastDate)}`, cx + 3, cy + 10, { size: 6.3, color: MUTED });
      const pts = chartPoints(curve, { mode: 'week', today, baseline: cr.baselineTarget });
      const chartH = h - 11.5 - 8;
      doc.addImage(siteSCurvePng(pts, { width: (w - 2) * PX, height: chartH * PX, today, baseline: cr.baselineTarget, forecast: cr.forecastDate, compact: true }), 'PNG', cx + 1, cy + 11.5, w - 2, chartH, undefined, 'FAST');
      const v = cr.actualToday - cr.plannedToday;
      const st: [string, string, string][] = [['Planned', pct(cr.plannedToday), '#2563eb'], ['Actual', pct(cr.actualToday), '#059669'], ['Variance', v.toFixed(2), v < -0.005 ? '#e11d48' : '#059669'], ['Forecast', fmt(cr.forecastDate), cr.forecastDate > cr.baselineTarget ? '#e11d48' : '#059669']];
      const sw = (w - 6 - 3 * 1.5) / 4;
      st.forEach(([l, val, c], j) => {
        const sx = cx + 3 + j * (sw + 1.5), sy = cy + h - 7.6;
        doc.setFillColor(...SOFT); doc.setDrawColor(...LINE); doc.roundedRect(sx, sy, sw, 6.4, 1, 1, 'FD');
        text(l.toUpperCase(), sx + sw / 2, sy + 2.5, { size: 4.8, color: MUTED, align: 'center' });
        text(val, sx + sw / 2, sy + 5.4, { size: 6.2, bold: true, color: rgb(c), align: 'center' });
      });
    });
  }

  // ── Page 4: last week and previous week ──────────────────────────────
  const lastFrom = addDays(today, -6), prevFrom = addDays(today, -13), prevTo = addDays(today, -7);
  page(4, 'Last Two Weeks Work', `Previous week ${fmt(prevFrom)} to ${fmt(prevTo)}   |   Last week ${fmt(lastFrom)} to ${fmt(today)}`);
  const wk = buildTimePhasedSCurve(x.activities, { ...scOpts, extraDates: [w1, w2] });
  const A0 = valueAt(wk, w2, 'actual'), A1 = valueAt(wk, w1, 'actual'), A2 = wk.actualToday;
  const P0 = valueAt(wk, w2, 'planned'), P1 = valueAt(wk, w1, 'planned'), P2 = wk.plannedToday;
  const inWin = (d: string | null | undefined, a: string, b: string) => !!d && d >= a && d <= b;
  type Item = { a: Activity; kind: 'Completed' | 'Started' | 'Updated'; date: string; note: string; week: 'last' | 'prev' };
  const items: Item[] = [];
  for (const a of x.activities) {
    for (const [from, to, week] of [[lastFrom, today, 'last'], [prevFrom, prevTo, 'prev']] as const) {
      if (Number(a.progressPercent) >= 100 && inWin(a.actualEndDate, from, to)) items.push({ a, kind: 'Completed', date: a.actualEndDate!, note: '100%', week });
      else if (inWin(a.actualStartDate, from, to)) items.push({ a, kind: 'Started', date: a.actualStartDate!, note: `${Number(a.progressPercent)}%`, week });
      else {
        const ev = (x.hist?.get(a.activityId) ?? []).filter((e) => inWin(e.date, from, to) && e.value > e.prev);
        // work finished before this week and only entered now is not this week's work
        const finishedEarlier = Number(a.progressPercent) >= 100 && !!a.actualEndDate && a.actualEndDate < from;
        if (ev.length && !finishedEarlier) items.push({ a, kind: 'Updated', date: ev[ev.length - 1].date, note: `${ev[0].prev}% -> ${ev[ev.length - 1].value}%`, week });
      }
    }
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  const count = (week: 'last' | 'prev', kind: Item['kind']) => items.filter((i) => i.week === week && i.kind === kind).length;

  // three summary cards
  const sy = 38, sh = 40, sgap = 4, sw3 = (W - 2 * M - 2 * sgap) / 3;
  const weekCard = (i: number, title: string, range: string, ach: number, plan: number, from: number, to: number, accent: string, counts?: [number, number, number]) => {
    const cx = M + i * (sw3 + sgap);
    card(cx, sy, sw3, sh, accent);
    text(title, cx + 5, sy + 8, { size: 10.5, bold: true });
    text(range, cx + sw3 - 5, sy + 8, { size: 7.5, color: MUTED, align: 'right' });
    text(`${ach >= 0 ? '+' : ''}${ach.toFixed(2)}%`, cx + 5, sy + 21, { size: 22, bold: true, color: rgb(ach + 0.005 >= plan ? '#059669' : '#e11d48') });
    text('achieved', cx + 5, sy + 26, { size: 7.5, color: MUTED });
    text(`Planned  +${plan.toFixed(2)}%`, cx + sw3 - 5, sy + 15.5, { size: 8.5, bold: true, color: rgb('#2563eb'), align: 'right' });
    text(`Progress ${from.toFixed(2)}% -> ${to.toFixed(2)}%`, cx + sw3 - 5, sy + 21, { size: 8, color: [51, 65, 85], align: 'right' });
    if (counts) text(`Completed ${counts[0]}   •   Started ${counts[1]}   •   Updated ${counts[2]}`, cx + sw3 - 5, sy + 26, { size: 7.5, color: [51, 65, 85], align: 'right' });
    // achieved vs planned bars
    const top = Math.max(plan, ach, 0.01);
    const bx0 = cx + 19, bw2 = sw3 - 24;
    text('Planned', cx + 5, sy + 32.1, { size: 6.5, color: MUTED });
    text('Achieved', cx + 5, sy + 36.1, { size: 6.5, color: MUTED });
    doc.setFillColor(...mix(BLUE, 0.6)); doc.roundedRect(bx0, sy + 30, Math.max(1, (bw2 * plan) / top), 2.6, 1.3, 1.3, 'F');
    doc.setFillColor(...rgb(GREEN)); doc.roundedRect(bx0, sy + 34, Math.max(ach > 0 ? 1 : 0.01, (bw2 * Math.max(0, ach)) / top), 2.6, 1.3, 1.3, 'F');
  };
  weekCard(0, 'Previous Week', `${ddmm(prevFrom)} - ${ddmm(prevTo)}`, A1 - A0, P1 - P0, A0, A1, '#94a3b8', [count('prev', 'Completed'), count('prev', 'Started'), count('prev', 'Updated')]);
  weekCard(1, 'Last Week', `${ddmm(lastFrom)} - ${ddmm(today)}`, A2 - A1, P2 - P1, A1, A2, GREEN, [count('last', 'Completed'), count('last', 'Started'), count('last', 'Updated')]);
  weekCard(2, 'Two Weeks Total', `${ddmm(prevFrom)} - ${ddmm(today)}`, A2 - A0, P2 - P0, A0, A2, BLUE, [count('prev', 'Completed') + count('last', 'Completed'), count('prev', 'Started') + count('last', 'Started'), count('prev', 'Updated') + count('last', 'Updated')]);

  // progress gained by section
  const by2 = sy + sh + 4, bh2 = H - 10 - by2 - 1, bw3 = 168;
  card(M, by2, bw3, bh2, GREEN);
  text('Progress Gained by Section', M + 5, by2 + 8, { size: 11, bold: true });
  text('Percentage points of each section earned in the week', M + 5, by2 + 12.5, { size: 7.5, color: MUTED });
  const wrows: WeekRow[] = secs.map(({ s, wk: sw, color }) => ({
    name: s.key, color,
    prev: Math.max(0, valueAt(sw, w1, 'actual') - valueAt(sw, w2, 'actual')),
    last: Math.max(0, sw.actualToday - valueAt(sw, w1, 'actual')),
  }));
  const imgW = bw3 - 6, imgH = bh2 - 17;
  doc.addImage(weekBarsPng(wrows, { width: imgW * PX, height: imgH * PX, prevLabel: `Previous week (${ddmm(prevFrom)} - ${ddmm(prevTo)})`, lastLabel: `Last week (${ddmm(lastFrom)} - ${ddmm(today)})` }), 'PNG', M + 3, by2 + 15, imgW, imgH, undefined, 'FAST');

  // activity list
  const lx = M + bw3 + 4, lw = W - M - lx;
  card(lx, by2, lw, bh2, BLUE);
  text('Work Done in the Last Two Weeks', lx + 5, by2 + 8, { size: 11, bold: true });
  text(`${items.length} activit${items.length === 1 ? 'y' : 'ies'} completed, started or updated`, lx + 5, by2 + 12.5, { size: 7.5, color: MUTED });
  const rowH = 5.6, maxRows = Math.floor((bh2 - 22) / rowH);
  const shown = items.length > maxRows ? items.slice(0, maxRows - 1) : items;
  let iy = by2 + 19;
  if (!items.length) text('No activity was completed, started or updated in these two weeks.', lx + 5, iy + 4, { size: 8, color: MUTED });
  const kindHex = { Completed: GREEN, Started: BLUE, Updated: AMBER } as const;
  shown.forEach((it, j) => {
    if (j % 2 === 0) { doc.setFillColor(...SOFT); doc.rect(lx + 2, iy - 3.9, lw - 4, rowH, 'F'); }
    doc.setFillColor(...rgb(colors.get(String(it.a.section)) ?? GREEN)); doc.rect(lx + 3, iy - 3.2, 1.2, 4, 'F');
    text(ddmm(it.date), lx + 6, iy, { size: 7, color: MUTED });
    text(it.a.activityId, lx + 15, iy, { size: 7, bold: true });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    let nm = clean(it.a.activityName);
    const nameW = lw - 15 - 13 - 34;
    while (doc.getTextWidth(nm) > nameW && nm.length > 4) nm = `${nm.slice(0, -2)}…`;
    text(nm, lx + 28, iy, { size: 7, color: [51, 65, 85] });
    const kw = chip(it.kind, lx + lw - 33, iy, kindHex[it.kind], { size: 5.8 });
    text(it.note, lx + lw - 33 + kw + 1.5, iy, { size: 6, color: MUTED });
    iy += rowH;
  });
  if (items.length > shown.length) text(`+ ${items.length - shown.length} more activities`, lx + 6, iy, { size: 7.5, bold: true, color: MUTED });

  doc.save(`SWELECT_${p.name.replace(/[^\w-]+/g, '_')}_Report_${today}.pdf`);
}
