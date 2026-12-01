'use client';
// Manpower Management exports: Excel (every daily record + summaries) and PDF (project details + summaries).
import { downloadBlob } from './excelImport';
import { activityPct, actualPerDay, dayRecords, dmy, fmtCount, fmtPct, periodReport, totalsOf, type ActivityView, type CompanyHoliday, type Dashboard, type DayRow, type MPDaily } from './manpower';

export interface ManpowerExportCtx {
  project: { name: string; location: string; capacityMw: number };
  today: string;
  dashboard: Dashboard;
  views: ActivityView[];
  holidays: CompanyHoliday[];
  /** Filter description shown on the report, e.g. "01-12-2026 to 31-12-2026". */
  scope: string;
}

const fileBase = (x: ManpowerExportCtx) => `SWELECT_Manpower_${x.project.name.replace(/[^\w-]+/g, '_')}_${x.today}`;
const dayType = (d: DayRow) => (d.kind === 'sunday' ? 'SUNDAY' : d.kind === 'holiday' ? `HOLIDAY: ${d.holidayName}` : 'Working day');
const pctOf2 = (p: number | null) => (p == null ? '—' : Math.round(p * 10) / 10);
const pctOf = (d: DayRow) => (d.planned != null && d.planned > 0 && d.record?.actual != null ? (d.record.actual / d.planned) * 100 : null);
const allRecords = (x: ManpowerExportCtx) => x.views.flatMap((v) => dayRecords(v.days, v.activity.activityId));

export async function exportManpowerExcel(x: ManpowerExportCtx) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SWELECT Project Control';
  const navy = 'FF0F1B33', pink = 'FFFDE2E7', white = 'FFFFFFFF';
  const head = (ws: import('exceljs').Worksheet, cols: { h: string; w: number }[]) => {
    ws.columns = cols.map((c) => ({ header: c.h, width: c.w }));
    const r = ws.getRow(1);
    r.font = { bold: true, color: { argb: white } };
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
    r.alignment = { vertical: 'middle', wrapText: true };
    r.height = 30;
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };

  // 1. Summary
  const s = wb.addWorksheet('Summary');
  s.columns = [{ width: 34 }, { width: 46 }];
  const rows: [string, string | number][] = [
    ['Project', x.project.name], ['Location', x.project.location || '—'], ['Capacity (MW)', x.project.capacityMw],
    ['Report date', dmy(x.today)], ['Scope', x.scope], ['', ''],
    ['Total planned manpower (man-days)', x.dashboard.planned], ['Total actual manpower (man-days)', x.dashboard.actual],
    ['Overall manpower availability', fmtPct(x.dashboard.pct)], ['Active activities', x.dashboard.activeActivities],
    ['Activities below planned manpower', x.dashboard.belowPlanned], ['Site incharges', x.dashboard.siteIncharges], ['', ''],
    ['Manpower % rule', 'Activity: Actual Manpower / Day ÷ Planned Manpower / Day × 100. Totals: actual ÷ planned man-days over days where both were entered'],
    ['Colours', 'Green ≥ 100% · Orange 75% to below 100% · Red below 75% (manpower availability, not staff performance)'],
  ];
  s.addRow(['SWELECT Project Control – Manpower Management']).font = { bold: true, size: 14 };
  s.addRow(['Daily Manpower Planning & Actual Deployment – Civil and Site Execution']).font = { italic: true };
  s.addRow([]);
  for (const r of rows) { const row = s.addRow(r); row.getCell(1).font = { bold: true }; }

  // 2. Activities
  const a = wb.addWorksheet('Activity-wise');
  head(a, [{ h: 'S.No', w: 7 }, { h: 'Activity', w: 48 }, { h: 'Actual Start Date', w: 14 }, { h: 'Actual End Date', w: 14 }, { h: 'Planned Manpower / Day', w: 13 }, { h: 'Actual Manpower / Day', w: 13 }, { h: 'Manpower %', w: 12 }, { h: 'Site Incharge', w: 22 }, { h: 'Planned (man-days)', w: 12 }, { h: 'Actual (man-days)', w: 12 }, { h: 'Days reported', w: 10 }, { h: 'Notes', w: 30 }]);
  for (const v of x.views) {
    const r = a.addRow([v.activity.sNo, v.activity.activityName, v.range ? dmy(v.range.start) : '—', v.range ? (v.range.open ? `${dmy(v.range.end)} (open)` : dmy(v.range.end)) : '—', v.plannedManpower ?? '—', actualPerDay(v) ?? '—', pctOf2(activityPct(v)), v.siteIncharge ?? '', v.totals.planned, v.totals.actual, v.totals.daysReported, v.flagged ? `${v.flagged} record(s) outside current dates – review` : !v.range ? 'Not started (no actual start date)' : '']);
    const ap = activityPct(v);
    if (ap != null) r.getCell(7).font = { bold: true, color: { argb: ap >= 100 ? 'FF059669' : ap >= 75 ? 'FFD97706' : 'FFDC2626' } };
  }

  // 3. Every daily record (all days of every activity, Sundays and holidays included)
  const d = wb.addWorksheet('Daily Records');
  head(d, [{ h: 'Date', w: 12 }, { h: 'Day', w: 11 }, { h: 'Day Type', w: 30 }, { h: 'S.No', w: 7 }, { h: 'Activity', w: 44 }, { h: 'Planned Daily Manpower', w: 12 }, { h: 'Actual Daily Manpower', w: 12 }, { h: 'Manpower %', w: 11 }, { h: 'Site Incharge', w: 20 }, { h: 'Remarks', w: 30 }, { h: 'Off-day work', w: 10 }, { h: 'Last updated by', w: 24 }, { h: 'Flag', w: 26 }]);
  for (const v of x.views) for (const day of v.days) {
    const rec = day.record;
    const p = pctOf(day);
    const r = d.addRow([dmy(day.date), day.weekday, dayType(day), v.activity.sNo, v.activity.activityName, day.planned ?? '', rec?.actual ?? '', p == null ? '' : Math.round(p * 10) / 10, rec?.siteIncharge ?? '', rec?.remarks ?? '', rec?.offDayWork ? 'Yes' : '', rec?.updatedBy ?? '', day.outOfRange ? 'Outside current actual dates' : '']);
    if (day.kind !== 'work') r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pink } };
  }

  // 4–6. Daily / weekly / monthly reports
  const recs = allRecords(x);
  for (const [name, by] of [['Daily Report', 'day'], ['Weekly Report', 'week'], ['Monthly Report', 'month']] as const) {
    const w = wb.addWorksheet(name);
    head(w, [{ h: by === 'day' ? 'Date' : by === 'week' ? 'Week (Mon–Sun)' : 'Month', w: 26 }, { h: 'Planned (man-days)', w: 14 }, { h: 'Actual (man-days)', w: 14 }, { h: 'Manpower %', w: 12 }, { h: 'Days reported', w: 12 }]);
    for (const p of periodReport(recs, by)) w.addRow([p.label, p.planned, p.actual, p.pct == null ? '—' : Math.round(p.pct * 10) / 10, p.daysReported]);
    const t = totalsOf(recs);
    const tr = w.addRow(['Total', t.planned, t.actual, t.pct == null ? '—' : Math.round(t.pct * 10) / 10, t.daysReported]);
    tr.font = { bold: true };
  }

  // 7. Holiday calendar used
  const h = wb.addWorksheet('Holiday Calendar');
  head(h, [{ h: 'Date', w: 12 }, { h: 'Day', w: 11 }, { h: 'Holiday', w: 46 }, { h: 'Source', w: 24 }, { h: 'Reference', w: 46 }, { h: 'Status', w: 11 }, { h: 'Approved by', w: 24 }]);
  for (const x2 of x.holidays) h.addRow([dmy(x2.date), new Date(`${x2.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }), x2.name, x2.source, x2.reference ?? '', x2.status, x2.approvedBy ?? '']);

  downloadBlob(await wb.xlsx.writeBuffer(), `${fileBase(x)}.xlsx`);
}

const clean = (v: unknown) => String(v ?? '').replace(/[–—]/g, '-').replace(/[÷]/g, '/').replace(/[≥]/g, '>=').replace(/[^\x00-\xFF]/g, '');

export async function exportManpowerPdf(x: ManpowerExportCtx) {
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lastY = () => ((doc as any).lastAutoTable?.finalY ?? 40) as number;
  const navy: [number, number, number] = [15, 27, 51];
  const banner = () => {
    doc.setFillColor(...navy);
    doc.rect(0, 0, W, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('SWELECT Project Control - Manpower Management', 10, 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(clean(`${x.project.name}  |  ${dmy(x.today)}`), W - 10, 11.5, { align: 'right' });
    doc.setTextColor(30, 41, 59);
  };
  const heading = (t: string, y: number) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(clean(t), 10, y); return y + 3; };
  const colourPct = (cell: { text: string[] }, pct: number | null) => { void cell; return pct == null ? undefined : pct >= 100 ? [5, 150, 105] : pct >= 75 ? [217, 119, 6] : [220, 38, 38]; };

  banner();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(clean(`Daily Manpower Planning & Actual Deployment - Civil and Site Execution`), 10, 26);
  autoTable(doc, {
    startY: 30, theme: 'grid', styles: { fontSize: 9 }, headStyles: { fillColor: navy },
    head: [['Project', 'Location', 'Capacity', 'Scope']],
    body: [[clean(x.project.name), clean(x.project.location || '-'), `${x.project.capacityMw} MW`, clean(x.scope)]],
  });
  autoTable(doc, {
    startY: lastY() + 4, theme: 'grid', styles: { fontSize: 9, halign: 'center' }, headStyles: { fillColor: navy },
    head: [['Planned (man-days)', 'Actual (man-days)', 'Manpower availability', 'Active activities', 'Below planned', 'Site incharges']],
    body: [[x.dashboard.planned, x.dashboard.actual, fmtPct(x.dashboard.pct), x.dashboard.activeActivities, x.dashboard.belowPlanned, x.dashboard.siteIncharges]],
  });
  doc.setFontSize(8);
  doc.text('Activity Manpower % = Actual Manpower / Day / Planned Manpower / Day x 100. Green >= 100%, orange 75-99%, red < 75%. Measures manpower availability, not staff performance.', 10, lastY() + 5);

  let y = heading('Activity-wise manpower', lastY() + 12);
  autoTable(doc, {
    startY: y, theme: 'striped', styles: { fontSize: 8 }, headStyles: { fillColor: navy },
    head: [['S.No', 'Activity', 'Actual Start', 'Actual End', 'Planned Manpower / Day', 'Actual Manpower / Day', 'Manpower %', 'Site Incharge']],
    body: x.views.map((v) => [v.activity.sNo, clean(v.activity.activityName), v.range ? dmy(v.range.start) : '-', v.range ? dmy(v.range.end) + (v.range.open ? ' (open)' : '') : '-', fmtCount(v.plannedManpower), fmtCount(actualPerDay(v)), fmtPct(activityPct(v)), clean(v.siteIncharge ?? '')]),
    didParseCell: (c) => { if (c.section === 'body' && c.column.index === 6) { const col = colourPct(c.cell, activityPct(x.views[c.row.index])); if (col) { c.cell.styles.textColor = col as [number, number, number]; c.cell.styles.fontStyle = 'bold'; } } },
  });
  const recs = allRecords(x);
  for (const [title, by] of [['Weekly manpower', 'week'], ['Monthly manpower', 'month']] as const) {
    const rows = periodReport(recs, by);
    doc.addPage(); banner();
    y = heading(title, 28);
    autoTable(doc, {
      startY: y, theme: 'striped', styles: { fontSize: 9 }, headStyles: { fillColor: navy },
      head: [[by === 'week' ? 'Week (Mon-Sun)' : 'Month', 'Planned (man-days)', 'Actual (man-days)', 'Manpower %', 'Days reported']],
      body: rows.length ? rows.map((p) => [clean(p.label), p.planned, p.actual, fmtPct(p.pct), p.daysReported]) : [['No manpower recorded yet', '', '', '', '']],
    });
  }
  // Daily records that have numbers (planned or actual), with Sunday / holiday labels.
  doc.addPage(); banner();
  y = heading('Daily manpower records', 28);
  const daily = x.views.flatMap((v) => v.days.filter((d) => d.record?.actual != null || d.record?.planned != null).map((d) => ({ v, d })));
  autoTable(doc, {
    startY: y, theme: 'grid', styles: { fontSize: 7.5 }, headStyles: { fillColor: navy },
    head: [['Date', 'Day', 'Type', 'S.No', 'Activity', 'Planned', 'Actual', '%', 'Site Incharge', 'Remarks']],
    body: daily.length ? daily.map(({ v, d }) => [dmy(d.date), d.weekday, clean(dayType(d)), v.activity.sNo, clean(v.activity.activityName), d.planned ?? '', d.record!.actual ?? '', fmtPct(pctOf(d)), clean(d.record!.siteIncharge ?? ''), clean(d.record!.remarks ?? '')]) : [['No daily manpower recorded yet', '', '', '', '', '', '', '', '', '']],
    didParseCell: (c) => { if (c.section === 'body' && daily[c.row.index] && daily[c.row.index].d.kind !== 'work') c.cell.styles.fillColor = [253, 226, 231]; },
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Page ${i} of ${pages}  |  SWELECT Energy Systems Limited  |  Confidential`, W / 2, doc.internal.pageSize.getHeight() - 5, { align: 'center' }); }
  doc.save(`${fileBase(x)}.pdf`);
}
