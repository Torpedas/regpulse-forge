import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Lock,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  ARTIFACT_META,
  riskBadgeClass,
  type DhfArtifactType,
  type IssueCompliancePayload,
  type RiskBand,
} from '../types';

interface Props {
  data: IssueCompliancePayload;
  busy: string | null;
  banner: { kind: 'success' | 'error'; text: string } | null;
  onSaveFmea: (payload: {
    artifactType: DhfArtifactType;
    severity: number;
    occurrence: number;
    detectability: number;
    hazardCause: string;
    mitigationPlan: string;
    regulatoryRef: string;
  }) => void;
  onSignOff: (meaning: string, note: string) => void;
}

function liveBand(rpn: number): RiskBand {
  if (rpn >= 80) return 'CRITICAL';
  if (rpn >= 50) return 'HIGH';
  if (rpn >= 20) return 'MEDIUM';
  return 'LOW';
}

export const IssuePanel: React.FC<Props> = ({
  data,
  busy,
  banner,
  onSaveFmea,
  onSignOff,
}) => {
  const [artifactType, setArtifactType] = useState<DhfArtifactType>(
    data.fmea?.artifactType ?? data.artifactType
  );
  const [severity, setSeverity] = useState<number>(data.fmea?.severity ?? 4);
  const [occurrence, setOccurrence] = useState<number>(data.fmea?.occurrence ?? 3);
  const [detectability, setDetectability] = useState<number>(data.fmea?.detectability ?? 3);
  const [hazardCause, setHazardCause] = useState<string>(data.fmea?.hazardCause ?? '');
  const [mitigationPlan, setMitigationPlan] = useState<string>(data.fmea?.mitigationPlan ?? '');
  const [regulatoryRef, setRegulatoryRef] = useState<string>(
    data.fmea?.regulatoryRef ?? 'ISO 14971:2019 / FDA 21 CFR 820.30'
  );

  const [meaning, setMeaning] = useState<string>('Risk Mitigation Verified');
  const [note, setNote] = useState<string>('');

  const rpn = severity * occurrence * detectability;
  const band = liveBand(rpn);

  return (
    <div className="p-4 text-slate-100">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-slate-900/90 p-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-cyan-300">{data.issue.key}</span>
              <span className="text-xs font-semibold text-white">ISO 14971 FMEA &amp; Part 11 Panel</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Linked Issues: <strong className="text-slate-200">{data.issue.links.length}</strong> · Sign-Offs:{' '}
              <strong className="text-emerald-300">{data.signOffs.length}</strong> · Open Gaps:{' '}
              <strong className={data.gaps.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                {data.gaps.length}
              </strong>
            </p>
          </div>
        </div>
        <div className={`rounded-lg border px-3 py-1.5 text-center ${riskBadgeClass(band)}`}>
          <div className="text-[10px] font-semibold uppercase tracking-wider">Live RPN</div>
          <div className="font-mono text-lg font-bold leading-tight">
            {rpn} <span className="text-xs font-semibold">({band})</span>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
            banner.kind === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Active Compliance Gaps */}
      {data.gaps.length > 0 && (
        <div className="mt-3 space-y-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
          {data.gaps.map((g) => (
            <div key={g.id} className="flex items-start gap-2 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{g.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* FMEA Editor */}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
            1. ISO 14971 FMEA Assessment
          </h3>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400">DHF Artifact Type</label>
              <select
                value={artifactType}
                onChange={(e) => setArtifactType(e.target.value as DhfArtifactType)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                {(Object.keys(ARTIFACT_META) as DhfArtifactType[]).map((k) => (
                  <option key={k} value={k}>
                    {ARTIFACT_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400">Regulatory Standard</label>
              <input
                value={regulatoryRef}
                onChange={(e) => setRegulatoryRef(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { label: 'Severity (S)', value: severity, set: setSeverity },
              { label: 'Occurrence (O)', value: occurrence, set: setOccurrence },
              { label: 'Detectability (D)', value: detectability, set: setDetectability },
            ].map((axis) => (
              <div key={axis.label} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{axis.label}</span>
                  <span className="font-mono font-bold text-cyan-300">{axis.value}/5</span>
                </div>
                <div className="mt-1.5 flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => axis.set(n)}
                      className={`flex-1 rounded py-1 font-mono text-[11px] font-bold transition ${
                        axis.value === n
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3">
            <label className="block text-[11px] text-slate-400">Hazard Cause / Failure Mode</label>
            <textarea
              rows={2}
              value={hazardCause}
              onChange={(e) => setHazardCause(e.target.value)}
              placeholder="e.g., Single NTC thermistor drift fails to throttle 2A charging..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="mt-2.5">
            <label className="block text-[11px] text-slate-400">Engineering Mitigation &amp; Verification Plan</label>
            <textarea
              rows={2}
              value={mitigationPlan}
              onChange={(e) => setMitigationPlan(e.target.value)}
              placeholder="e.g., Dual independent pressure sensors + hardware cutoff verified via VP-104..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
            />
          </div>

          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              onSaveFmea({
                artifactType,
                severity,
                occurrence,
                detectability,
                hazardCause,
                mitigationPlan,
                regulatoryRef,
              })
            }
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-teal-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {busy === 'fmea' ? 'Saving FMEA to Forge Storage...' : 'Save FMEA Assessment'}
          </button>
        </div>

        {/* 21 CFR Part 11 Electronic Sign-Off */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-3.5">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <Lock className="h-3.5 w-3.5" />
              2. 21 CFR Part 11 Electronic Sign-Off
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Generates an immutable SHA-256 integrity hash bound to your Atlassian account and posts an audit trail comment to {data.issue.key}.
            </p>

            <div className="mt-3">
              <label className="block text-[11px] text-slate-400">Signature Meaning</label>
              <select
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="Risk Mitigation Verified">Risk Mitigation Verified</option>
                <option value="Design Review Approved">Design Review Approved</option>
                <option value="Verification Protocol Passed">Verification Protocol Passed</option>
                <option value="QA Release Sign-Off">QA Release Sign-Off</option>
              </select>
            </div>

            <div className="mt-2.5">
              <label className="block text-[11px] text-slate-400">Verification Evidence / Audit Note</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Witnessed VP-104 thermal chamber run — 0 deviations"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
              />
            </div>

            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                onSignOff(meaning, note);
                setNote('');
              }}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              {busy === 'signoff' ? 'Signing & Hashing...' : 'Record 21 CFR Part 11 Sign-Off'}
            </button>
          </div>

          <div className="mt-4 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold text-slate-300">
              Recorded Signatures ({data.signOffs.length})
            </div>
            <div className="mt-2 max-h-36 space-y-2 overflow-y-auto">
              {data.signOffs.length === 0 ? (
                <div className="text-[11px] text-slate-500">No electronic signatures recorded on this issue yet.</div>
              ) : (
                data.signOffs.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-lg border border-emerald-500/20 bg-slate-950/70 p-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {s.meaning}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">{s.id}</span>
                    </div>
                    <div className="mt-0.5 text-slate-300">
                      {s.signedByName} · RPN {s.rpnSnapshot}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-emerald-400/75">
                      SHA-256: {s.sha256Digest.slice(0, 20)}…
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
