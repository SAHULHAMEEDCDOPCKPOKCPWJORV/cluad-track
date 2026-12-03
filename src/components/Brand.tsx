'use client';
import type { ReactNode } from 'react';

// SWELECT company logo (public/swelect-logo.png).
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const h = size === 'sm' ? 'h-7' : size === 'lg' ? 'h-16' : 'h-10';
  return (
    <div className="inline-flex items-center justify-center rounded-lg bg-white px-2.5 py-1.5 shadow">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/swelect-logo.png" alt="swelect - Powering the world responsibly" className={`${h} w-auto`} />
    </div>
  );
}

/** The one logo inside the app: top-left of the sidebar, large and sharp on white. */
export function SidebarLogo() {
  return (
    <div className="flex items-center justify-center rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-black/5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/swelect-logo.png" alt="swelect - Powering the world responsibly" width={349} height={101} className="h-[52px] w-auto [image-rendering:auto]" />
    </div>
  );
}

export function PageHeader({ title, badge, subtitle, right }: { title: string; badge?: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="min-w-[min(100%,15rem)] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-bold leading-tight text-white md:text-2xl">{title}</h2>
          {badge && <span className="rounded-md border border-solar-amber/40 bg-solar-amber/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-solar-gold">{badge}</span>}
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400 md:truncate md:text-sm">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

/** Project identity strip shown under page titles: name, Project ID, capacity, timeline, duration and work packages. */
export function ProjectInfoBar({ project, days, packages, fmtDate }: { project: { name: string; projectCode?: string; capacityMw: number; plannedStartDate: string; plannedEndDate: string; village?: string; district?: string; state?: string }; days: number; packages: number; fmtDate: (d: string) => string }) {
  const loc = [project.village, project.district, project.state].filter(Boolean).join(', ');
  const cells: { l: string; v: ReactNode; c?: string }[] = [
    { l: 'Capacity', v: `${project.capacityMw} MW`, c: 'text-solar-gold' },
    { l: 'Timeline', v: <>{fmtDate(project.plannedStartDate)} <span className="text-slate-500">→</span> {fmtDate(project.plannedEndDate)}</>, c: 'text-slate-100' },
    { l: 'Duration', v: `${days} Days`, c: 'text-cyan-300' },
    { l: 'Work Packages', v: String(packages), c: 'text-violet-300' },
  ];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-dark-700 bg-dark-850 xl:grid-cols-[minmax(220px,1fr)_auto_auto_auto_auto_auto]">
      <div className="col-span-2 min-w-0 border-b border-dark-700 px-4 py-3 xl:col-span-1 xl:border-b-0 xl:border-r">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Project</div>
        <div className="line-clamp-2 text-base font-bold leading-snug text-white" title={project.name}>{project.name}</div>
        {loc && <div className="truncate text-xs text-slate-400">{loc}</div>}
      </div>
      <div className="border-b border-r border-dark-700 px-4 py-2.5 xl:border-b-0 xl:px-5 xl:py-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Project ID</div>
        <div className="mt-1 inline-flex rounded-lg border border-brand-emerald/40 bg-brand-emerald/10 px-2.5 py-1 font-mono text-sm font-bold tracking-wide text-emerald-300">{project.projectCode || '—'}</div>
      </div>
      {cells.map((c, i) => (
        <div key={c.l} className={`border-dark-700 px-4 py-2.5 xl:border-b-0 xl:px-5 xl:py-3 ${['border-b xl:border-r', 'col-span-2 border-b xl:col-span-1 xl:border-r', 'border-r', ''][i] ?? ''}`}>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{c.l}</div>
          <div className={`mt-1 whitespace-nowrap font-mono text-sm font-bold ${c.c ?? 'text-white'}`}>{c.v}</div>
        </div>
      ))}
    </div>
  );
}
