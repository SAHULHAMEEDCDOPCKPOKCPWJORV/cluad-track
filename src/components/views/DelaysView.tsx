'use client';
// Delays & Hold Impact: summary tiles and the Critical Activities section (the same view as the dashboard and
// PDF pages 5-6). Holds are applied / released from the Master Schedule (row edit window).
import { useMemo } from 'react';
import { AlertTriangle, PauseCircle, Crosshair, CalendarX2 } from 'lucide-react';
import { useApp } from '../AppShell';
import { C } from '../ui';
import { buildRisks } from '@/lib/report';
import { fmt } from '@/lib/calendar';
import { CriticalPanel } from '../DashboardExtras';
import { criticalView } from '@/lib/critical';
import { sectionColorMap } from '@/lib/sectionColors';
import { PageHeader, ProjectInfoBar } from '../Brand';

export default function DelaysView() {
  const { activities, model, project } = useApp();
  const m = model!;
  const risks = useMemo(() => buildRisks(activities, m.an), [activities, m]);
  const secKeys = useMemo(() => m.sections.map((s) => s.key), [m]);
  const secColors = useMemo(() => sectionColorMap(secKeys), [secKeys]);
  const cv = useMemo(() => criticalView(activities, m.an, secKeys, m.cal), [activities, m, secKeys]);
  const roots = risks.filter((r) => m.an.byId.get(r.activityId)!.rootCause);
  const holds = risks.filter((r) => r.status === 'On Hold');

  const stat = (label: string, value: string | number, icon: React.ReactNode, color: string, sub?: string) => (
    <div className="flex items-center gap-3 rounded-xl border border-dark-700 bg-dark-850/80 p-4">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg" style={{ background: `${color}22`, color }}>{icon}</div>
      <div><div className="text-[11px] uppercase tracking-wide text-slate-400">{label}</div><div className="text-2xl font-bold text-white">{value}</div>{sub && <div className="text-[11px]" style={{ color }}>{sub}</div>}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Delays & Hold Impact" />
      <ProjectInfoBar project={project!} days={m.cal.countWorking(project!.plannedStartDate, project!.plannedEndDate)} packages={activities.length} fmtDate={fmt} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stat('Delayed activities', m.kpis.delayed, <AlertTriangle className="h-5 w-5" />, C.rose, `max +${m.kpis.maxDelay} working days`)}
        {stat('Root causes', roots.length, <Crosshair className="h-5 w-5" />, C.orange, 'delay originates here')}
        {stat('On hold', holds.length, <PauseCircle className="h-5 w-5" />, C.amber, 'set in Master Schedule → Edit')}
        {stat('Project finish impact', m.kpis.projectDelay > 0 ? `+${m.kpis.projectDelay}d` : '0d', <CalendarX2 className="h-5 w-5" />, m.kpis.projectDelay > 0 ? C.rose : C.emerald, `forecast ${fmt(m.kpis.forecastFinish)}`)}
      </div>

      {/* Critical activities (same view as the dashboard and PDF pages 5-6) */}
      <CriticalPanel cv={cv} colors={secColors} />
    </div>
  );
}
