import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileCheck2,
  FileText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  ARTIFACT_META,
  riskBadgeClass,
  type DhfArtifactType,
  type ProjectReadinessReport,
} from '../types';

interface Props {
  report: ProjectReadinessReport;
  busyAction: string | null;
  banner: { kind: 'success' | 'info' | 'error'; text: string } | null;
  onRefresh: () => void;
  onSeedDemo: () => void;
  onPublishConfluence: () => void;
  onCreateCapa: (sourceIssueKey: string, title: string, rootCause: string) => void;
}

type TabKey = 'matrix' | 'gaps' | 'signoffs' | 'rovo';

function cellHeatColor(severity: number, occurrence: number): string {
  const score = severity * occurrence;
  if (score >= 16) return 'bg-rose-500/25 border-rose-500/40';
  if (score >= 10) return 'bg-orange-500/20 border-orange-500/35';
  if (score >= 6) return 'bg-amber-500/15 border-amber-500/30';
  return 'bg-emerald-500/10 border-emerald-500/20';
}

export const ProjectDashboard: React.FC<Props> = ({
  report,
  busyAction,
  banner,
  onRefresh,
  onSeedDemo,
  onPublishConfluence,
  onCreateCapa,
}) => {
  const initialTab = (() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'gaps' || t === 'signoffs' || t === 'rovo') return t;
    return 'matrix';
  })();
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [typeFilter, setTypeFilter] = useState<DhfArtifactType | 'ALL'>('ALL');
  const [cellFilter, setCellFilter] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    return report.items.filter((item) => {
      if (typeFilter !== 'ALL' && item.artifactType !== typeFilter) return false;
      if (cellFilter) {
        const [sev, occ] = cellFilter.split('-').map(Number);
        if (!item.fmea || item.fmea.severity !== sev || item.fmea.occurrence !== occ) return false;
      }
      return true;
    });
  }, [report.items, typeFilter, cellFilter]);

  const gateStyles =
    report.gateStatus === 'AUDIT_READY'
      ? {
          badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
          label: 'FDA / ISO 13485 AUDIT READY',
          ring: 'text-emerald-400',
        }
      : report.gateStatus === 'CONDITIONAL'
        ? {
            badge: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
            label: 'CONDITIONAL — GAPS OPEN',
            ring: 'text-amber-400',
          }
        : {
            badge: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
            label: 'AUDIT GATE BLOCKED',
            ring: 'text-rose-400',
          };

  const handleExportCsv = () => {
    const headers = [
      'IssueKey',
      'ArtifactType',
      'Summary',
      'Status',
      'Severity',
      'Occurrence',
      'Detectability',
      'RPN',
      'RiskBand',
      'SignOffCount',
      'OpenGaps',
    ];
    const rows = report.items.map((item) => [
      item.key,
      ARTIFACT_META[item.artifactType].label,
      `"${item.summary.replace(/"/g, '""')}"`,
      item.status,
      item.fmea?.severity ?? '',
      item.fmea?.occurrence ?? '',
      item.fmea?.detectability ?? '',
      item.fmea?.rpn ?? '',
      item.fmea?.riskBand ?? '',
      item.signOffs.length,
      `"${item.gaps.map((g) => g.code).join('; ')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `regpulse-dhf-${report.projectKey.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl px-5 py-6 text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-500/20 bg-slate-900/80 p-5 shadow-xl backdrop-blur">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-teal-400 to-indigo-500 text-slate-950 shadow-lg shadow-cyan-500/20">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-white">
                RegPulse <span className="font-normal text-cyan-300">DHF &amp; ISO 14971 Command Center</span>
              </h1>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${gateStyles.badge}`}>
                {gateStyles.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Project <span className="font-mono font-semibold text-slate-200">{report.projectKey}</span> · FDA 21 CFR Part 820 / ISO 13485 Design Control · Rovo Agent &amp; Atlassian MCP (`rovo:mcp`) Enabled
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onSeedDemo}
            disabled={!!busyAction}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busyAction === 'seed' ? 'Seeding ISO 13485 Issues...' : 'Seed ISO 13485 Demo'}
          </button>
          <button
            onClick={onPublishConfluence}
            disabled={!!busyAction}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            {busyAction === 'confluence' ? 'Publishing...' : 'Publish to Confluence'}
          </button>
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            onClick={onRefresh}
            disabled={!!busyAction}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'refresh' ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mt-4 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.kind === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : banner.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
          }`}
        >
          <span>{banner.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Audit Readiness
          </div>
          <div className={`mt-1.5 flex items-baseline gap-1.5 text-3xl font-bold ${gateStyles.ring}`}>
            {report.readinessScore}%
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
              style={{ width: `${report.readinessScore}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Traceability Coverage
          </div>
          <div className="mt-1.5 text-3xl font-bold text-cyan-300">{report.traceabilityCoveragePct}%</div>
          <div className="mt-1 text-xs text-slate-400">
            Inputs &amp; Hazards linked to V&amp;V
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Critical / High FMEA
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-rose-400">{report.criticalHazardCount}</span>
            <span className="text-sm font-semibold text-orange-300">/ {report.highHazardCount} High</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">RPN ≥ 80 Critical · ≥ 50 High</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Part 11 Sign-Offs
          </div>
          <div className="mt-1.5 text-3xl font-bold text-emerald-300">{report.signedOffCount}</div>
          <div className="mt-1 text-xs text-slate-400">
            SHA-256 verified · {report.assessedCount}/{report.totalIssues} assessed
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Open Compliance Gaps
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-amber-300">{report.gaps.length}</span>
            <span className="text-xs text-slate-400">({report.openCapaCount} open CAPA)</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">FDA 21 CFR 820.30 checks</div>
        </div>
      </div>

      {/* Main Split: Risk Matrix Heatmap + Tabbed Workspace */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: 5x5 ISO 14971 Heatmap */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">ISO 14971 Risk Matrix</h2>
              <p className="text-[11px] text-slate-400">Severity (rows) × Occurrence (cols) · Click cell to filter</p>
            </div>
            {cellFilter && (
              <button
                onClick={() => setCellFilter(null)}
                className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-cyan-300 hover:bg-slate-700"
              >
                Clear filter
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-6 gap-1.5 text-center text-[11px]">
            <div className="flex items-center justify-center font-semibold text-slate-500">S\O</div>
            {[1, 2, 3, 4, 5].map((occ) => (
              <div key={occ} className="font-semibold text-slate-400">
                O{occ}
              </div>
            ))}

            {[5, 4, 3, 2, 1].map((sev) => (
              <React.Fragment key={sev}>
                <div className="flex items-center justify-center font-semibold text-slate-400">
                  S{sev}
                </div>
                {[1, 2, 3, 4, 5].map((occ) => {
                  const bucket = report.riskMatrix.find(
                    (c) => c.severity === sev && c.occurrence === occ
                  );
                  const id = `${sev}-${occ}`;
                  const active = cellFilter === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setCellFilter(active ? null : id)}
                      title={
                        bucket
                          ? `${bucket.issueKeys.join(', ')} (Max RPN ${bucket.maxRpn})`
                          : `Severity ${sev}, Occurrence ${occ}`
                      }
                      className={`flex h-11 flex-col items-center justify-center rounded-lg border transition ${cellHeatColor(sev, occ)} ${
                        active ? 'ring-2 ring-cyan-400' : 'hover:brightness-125'
                      }`}
                    >
                      {bucket ? (
                        <>
                          <span className="text-xs font-bold text-white">{bucket.issueKeys.length}</span>
                          <span className="text-[9px] text-slate-200/80">RPN {bucket.maxRpn}</span>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-500/60">·</span>
                      )}
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>

          {/* DHF Breakdown Pills */}
          <div className="mt-4 border-t border-slate-800 pt-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Filter by DHF Artifact
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setTypeFilter('ALL')}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  typeFilter === 'ALL'
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                All ({report.totalIssues})
              </button>
              {(Object.keys(ARTIFACT_META) as DhfArtifactType[])
                .filter((k) => report.countsByType[k] > 0)
                .map((typeKey) => (
                  <button
                    key={typeKey}
                    onClick={() => setTypeFilter(typeFilter === typeKey ? 'ALL' : typeKey)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      typeFilter === typeKey
                        ? 'ring-1 ring-cyan-400 ' + ARTIFACT_META[typeKey].pillClass
                        : ARTIFACT_META[typeKey].pillClass + ' opacity-80 hover:opacity-100'
                    }`}
                  >
                    {ARTIFACT_META[typeKey].short}: {report.countsByType[typeKey]}
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Right: Tabbed Matrix / Gaps / Sign-Off Ledger / Rovo & MCP */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
            {[
              { id: 'matrix', label: `DHF Traceability (${filteredItems.length})`, icon: Database },
              { id: 'gaps', label: `Audit Gaps (${report.gaps.length})`, icon: ShieldAlert },
              { id: 'signoffs', label: `Part 11 Ledger (${report.recentSignOffs.length})`, icon: FileCheck2 },
              { id: 'rovo', label: 'Rovo Agent & MCP Tools', icon: Bot },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as TabKey)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === t.id
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: DHF Traceability Table */}
          {activeTab === 'matrix' && (
            <div className="mt-3 overflow-x-auto">
              {filteredItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center">
                  <ClipboardCheck className="mx-auto h-8 w-8 text-cyan-400" />
                  <p className="mt-2 text-sm font-semibold text-white">No DHF artifacts found yet</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Click <strong>Seed ISO 13485 Demo</strong> above to generate a complete Smart Insulin Pump Design History File in this Jira project.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-3">Issue</th>
                      <th className="py-2 pr-3">DHF Type</th>
                      <th className="py-2 pr-3">FMEA RPN</th>
                      <th className="py-2 pr-3">Links</th>
                      <th className="py-2 pr-3">Part 11</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredItems.map((item) => (
                      <tr key={item.key} className="hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-mono text-xs font-bold text-cyan-300">{item.key}</div>
                          <div className="max-w-xs truncate text-xs text-slate-200" title={item.summary}>
                            {item.summary}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ARTIFACT_META[item.artifactType].pillClass}`}
                          >
                            {ARTIFACT_META[item.artifactType].label}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          {item.fmea ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${riskBadgeClass(item.fmea.riskBand)}`}
                            >
                              {item.fmea.rpn} · {item.fmea.riskBand}
                            </span>
                          ) : (
                            <span className="text-slate-500">Unscored</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {item.links.length > 0 ? (
                            <span className="font-mono text-[11px] text-slate-300">
                              {item.links.map((l) => l.key).slice(0, 2).join(', ')}
                              {item.links.length > 2 ? ` +${item.links.length - 2}` : ''}
                            </span>
                          ) : (
                            <span className="text-rose-300/80">None</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {item.signOffs.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Signed
                            </span>
                          ) : (
                            <span className="text-slate-500">Pending</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          {item.gaps.length === 0 ? (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Compliant
                            </span>
                          ) : (
                            <button
                              onClick={() =>
                                onCreateCapa(
                                  item.key,
                                  `Remediate ${item.gaps[0].code} on ${item.key}`,
                                  item.gaps.map((g) => g.message).join(' ')
                                )
                              }
                              disabled={!!busyAction}
                              className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                            >
                              + Open CAPA ({item.gaps.length})
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Tab 2: Audit Gaps */}
          {activeTab === 'gaps' && (
            <div className="mt-3 space-y-2.5">
              {report.gaps.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center text-emerald-200">
                  <CheckCircle2 className="mx-auto h-7 w-7" />
                  <p className="mt-2 font-semibold">All FDA 21 CFR Part 820 &amp; ISO 14971 checks passed!</p>
                </div>
              ) : (
                report.gaps.map((gap) => (
                  <div
                    key={gap.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className={`h-4 w-4 ${gap.severity === 'CRITICAL' ? 'text-rose-400' : 'text-amber-400'}`}
                        />
                        <span className="font-mono text-xs font-bold text-cyan-300">{gap.issueKey}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            gap.severity === 'CRITICAL'
                              ? 'bg-rose-500/20 text-rose-200'
                              : 'bg-amber-500/20 text-amber-200'
                          }`}
                        >
                          {gap.severity} · {gap.code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200">{gap.message}</p>
                      <p className="text-[11px] text-slate-400">Recommended: {gap.recommendation}</p>
                    </div>
                    <button
                      onClick={() => onCreateCapa(gap.issueKey, `Remediate ${gap.code} on ${gap.issueKey}`, gap.message)}
                      disabled={!!busyAction}
                      className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      Create Linked CAPA
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 3: Part 11 Ledger */}
          {activeTab === 'signoffs' && (
            <div className="mt-3 space-y-2.5">
              {report.recentSignOffs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                  No 21 CFR Part 11 electronic sign-offs recorded yet. Open any Jira issue and sign off inside the <strong>RegPulse FMEA &amp; Sign-Off</strong> panel.
                </div>
              ) : (
                report.recentSignOffs.map((sig) => (
                  <div
                    key={sig.id}
                    className="rounded-xl border border-emerald-500/20 bg-slate-950/70 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-300">{sig.id}</span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                          {sig.issueKey}
                        </span>
                        <span className="text-xs font-semibold text-white">{sig.meaning}</span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{sig.signedAt}</span>
                    </div>
                    {sig.note && <p className="mt-1.5 text-xs text-slate-300">{sig.note}</p>}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>
                        Signer: <strong className="text-slate-200">{sig.signedByName}</strong> · RPN Snapshot: {sig.rpnSnapshot}
                      </span>
                      <span className="font-mono text-emerald-300/80">
                        SHA-256: {sig.sha256Digest.slice(0, 24)}…
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 4: Rovo & MCP */}
          {activeTab === 'rovo' && (
            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5">
                <div className="flex items-center gap-2 font-semibold text-cyan-200">
                  <Terminal className="h-4 w-4" />
                  Atlassian MCP Server (`rovo:mcp`) — Live Exposed Tools
                </div>
                <p className="mt-1 text-slate-300">
                  RegPulse exposes 4 authenticated Forge actions over Atlassian&apos;s Rovo MCP Server (`tag: regpulse`) so external coding agents (Claude Code, Cursor, Antigravity) and Rovo Studio agents can gate medical firmware PRs against live FDA/ISO compliance data:
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    ['get-project-readiness', 'GET', 'Computes DHF Audit Readiness %, gate status & traceability gaps'],
                    ['assess-issue-fmea', 'POST', 'Calculates & stores ISO 14971 S×O×D RPN and mitigation plan'],
                    ['log-audit-signoff', 'POST', 'Records SHA-256 21 CFR Part 11 sign-off + Jira audit comment'],
                    ['create-capa-issue', 'POST', 'Creates a linked ISO 13485 CAPA ticket directly in Jira'],
                  ].map(([name, verb, desc]) => (
                    <div key={name} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-300">
                          {verb}
                        </span>
                        <span className="font-mono font-semibold text-cyan-300">{name}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="font-semibold text-white">Try asking RegPulse Regulatory Auditor in Rovo Chat:</div>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-300">
                  <li>&ldquo;Audit project {report.projectKey} for FDA 510(k) / ISO 13485 readiness and list blocking gaps.&rdquo;</li>
                  <li>&ldquo;Assess {report.items[0]?.key || `${report.projectKey}-1`} with Severity 5, Occurrence 3, Detectability 2 and document dual-sensor mitigation.&rdquo;</li>
                  <li>&ldquo;Open a linked CAPA ticket for the highest-RPN unsigned hazard in {report.projectKey}.&rdquo;</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
