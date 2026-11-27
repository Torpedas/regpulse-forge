import { createHash } from 'node:crypto';
import type {
  AuditGateStatus,
  AuditSignOff,
  DhfArtifactType,
  EnrichedDhfItem,
  FmeaRecord,
  ProjectReadinessReport,
  RawJiraIssue,
  RiskBand,
  RiskMatrixCell,
  TraceabilityGap,
} from './types';

export const ARTIFACT_LABELS: Record<DhfArtifactType, string> = {
  USER_NEED: 'User Need',
  DESIGN_INPUT: 'Design Input',
  DESIGN_OUTPUT: 'Design Output',
  HAZARD_FMEA: 'Hazard / FMEA',
  VERIFICATION: 'Verification',
  CAPA: 'CAPA',
  UNCLASSIFIED: 'Unclassified',
};

export function clampRating(value: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(5, n));
}

export function computeRpn(severity: number, occurrence: number, detectability: number): number {
  return clampRating(severity) * clampRating(occurrence) * clampRating(detectability);
}

export function classifyRiskBand(rpn: number): RiskBand {
  if (rpn >= 80) return 'CRITICAL';
  if (rpn >= 50) return 'HIGH';
  if (rpn >= 20) return 'MEDIUM';
  return 'LOW';
}

export function normalizeArtifactType(raw?: string): DhfArtifactType {
  const normalized = (raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const valid: DhfArtifactType[] = [
    'USER_NEED',
    'DESIGN_INPUT',
    'DESIGN_OUTPUT',
    'HAZARD_FMEA',
    'VERIFICATION',
    'CAPA',
    'UNCLASSIFIED',
  ];
  return (valid.includes(normalized as DhfArtifactType)
    ? normalized
    : 'UNCLASSIFIED') as DhfArtifactType;
}

export function inferArtifactType(issue: RawJiraIssue, stored?: FmeaRecord | null): DhfArtifactType {
  if (stored && stored.artifactType !== 'UNCLASSIFIED') {
    return stored.artifactType;
  }

  const haystack = `${issue.summary} ${issue.labels.join(' ')} ${issue.issueType}`.toLowerCase();

  // Priority 1: Explicit DHF bracket tags take precedence over free-text keywords
  if (haystack.includes('[capa]')) return 'CAPA';
  if (haystack.includes('[ver]')) return 'VERIFICATION';
  if (haystack.includes('[haz]')) return 'HAZARD_FMEA';
  if (haystack.includes('[di]')) return 'DESIGN_INPUT';
  if (haystack.includes('[do]')) return 'DESIGN_OUTPUT';
  if (haystack.includes('[un]')) return 'USER_NEED';

  // Priority 2: Explicit labels / domain keywords
  if (/\b(capa|corrective|preventive)\b/.test(haystack)) {
    return 'CAPA';
  }
  if (/\b(verification|validation|test protocol|v&v|iq\/oq\/pq|test case)\b/.test(haystack)) {
    return 'VERIFICATION';
  }
  if (/\b(hazard|fmea|risk|harm|thermal|occlusion|alarm failure)\b/.test(haystack)) {
    return 'HAZARD_FMEA';
  }
  if (/\b(design input|requirement|spec|functional req)\b/.test(haystack)) {
    return 'DESIGN_INPUT';
  }
  if (/\b(design output|firmware|pcb|schematic|cad|implementation)\b/.test(haystack)) {
    return 'DESIGN_OUTPUT';
  }
  if (/\b(user need|clinical need|patient need|intended use)\b/.test(haystack)) {
    return 'USER_NEED';
  }
  return 'UNCLASSIFIED';
}

export function buildFmeaRecord(params: {
  issueKey: string;
  artifactType: string;
  severity: number;
  occurrence: number;
  detectability: number;
  hazardCause: string;
  mitigationPlan: string;
  regulatoryRef?: string;
  updatedBy: string;
  updatedAt?: string;
}): FmeaRecord {
  const severity = clampRating(params.severity);
  const occurrence = clampRating(params.occurrence);
  const detectability = clampRating(params.detectability);
  const rpn = computeRpn(severity, occurrence, detectability);

  return {
    issueKey: params.issueKey.toUpperCase(),
    artifactType: normalizeArtifactType(params.artifactType),
    severity,
    occurrence,
    detectability,
    rpn,
    riskBand: classifyRiskBand(rpn),
    hazardCause: params.hazardCause.trim(),
    mitigationPlan: params.mitigationPlan.trim(),
    regulatoryRef: (params.regulatoryRef || 'ISO 14971:2019 / FDA 21 CFR 820.30').trim(),
    updatedAt: params.updatedAt || new Date().toISOString(),
    updatedBy: params.updatedBy,
  };
}

export function createPart11SignOff(params: {
  issueKey: string;
  meaning: string;
  note?: string;
  signedByName: string;
  signedByAccountId: string;
  rpnSnapshot: number;
  artifactTypeSnapshot: DhfArtifactType;
  signedAt?: string;
}): AuditSignOff {
  const signedAt = params.signedAt || new Date().toISOString();
  const cleanKey = params.issueKey.toUpperCase();
  const cleanNote = (params.note || '').trim();
  const payload = [
    cleanKey,
    params.meaning.trim(),
    cleanNote,
    params.signedByAccountId,
    params.signedByName,
    String(params.rpnSnapshot),
    params.artifactTypeSnapshot,
    signedAt,
  ].join('|');

  const sha256Digest = createHash('sha256').update(payload).digest('hex');

  return {
    id: `SIG-${sha256Digest.slice(0, 10).toUpperCase()}`,
    issueKey: cleanKey,
    meaning: params.meaning.trim(),
    note: cleanNote,
    signedByName: params.signedByName,
    signedByAccountId: params.signedByAccountId,
    signedAt,
    rpnSnapshot: params.rpnSnapshot,
    artifactTypeSnapshot: params.artifactTypeSnapshot,
    sha256Digest,
  };
}

function isDoneStatus(status: string): boolean {
  const s = status.trim().toLowerCase();
  return s === 'done' || s === 'closed' || s === 'resolved' || s === 'verified' || s === 'approved';
}

export function analyzeIssueGaps(
  issue: RawJiraIssue,
  artifactType: DhfArtifactType,
  fmea: FmeaRecord | null,
  signOffs: AuditSignOff[],
  allTypesByKey: Map<string, DhfArtifactType>
): TraceabilityGap[] {
  const gaps: TraceabilityGap[] = [];
  const key = issue.key;

  if (artifactType === 'HAZARD_FMEA' && !fmea) {
    gaps.push({
      id: `${key}-NO-FMEA`,
      issueKey: key,
      severity: 'HIGH',
      code: 'MISSING_FMEA_ASSESSMENT',
      message: `${key} is classified as a Hazard/FMEA item but has no recorded ISO 14971 S×O×D assessment.`,
      recommendation: 'Record Severity, Occurrence, Detectability, and Mitigation Plan in the RegPulse FMEA panel.',
    });
  }

  if (fmea && fmea.rpn >= 50) {
    if (!fmea.mitigationPlan || fmea.mitigationPlan.length < 10) {
      gaps.push({
        id: `${key}-UNMITIGATED`,
        issueKey: key,
        severity: fmea.rpn >= 80 ? 'CRITICAL' : 'HIGH',
        code: 'HIGH_RPN_UNMITIGATED',
        message: `${key} has ${fmea.riskBand} RPN (${fmea.rpn}) with an incomplete mitigation plan.`,
        recommendation: 'Document engineering risk controls and open a CAPA if design changes are needed.',
      });
    }
    if (signOffs.length === 0) {
      gaps.push({
        id: `${key}-UNSIGNED`,
        issueKey: key,
        severity: fmea.rpn >= 80 ? 'CRITICAL' : 'HIGH',
        code: 'HIGH_RPN_UNSIGNED',
        message: `${key} has ${fmea.riskBand} RPN (${fmea.rpn}) and lacks a 21 CFR Part 11 electronic sign-off.`,
        recommendation: 'Review mitigation evidence and log a QA / Risk Mitigation Verified sign-off.',
      });
    }
  }

  if (artifactType === 'DESIGN_INPUT' || artifactType === 'HAZARD_FMEA') {
    const hasVerificationLink = issue.links.some((link) => {
      const targetType = allTypesByKey.get(link.key);
      return (
        targetType === 'VERIFICATION' ||
        /verif|valid|test|protocol|\[ver\]/i.test(link.summary)
      );
    });
    if (!hasVerificationLink) {
      gaps.push({
        id: `${key}-NO-VER`,
        issueKey: key,
        severity: artifactType === 'HAZARD_FMEA' && (fmea?.rpn ?? 0) >= 50 ? 'HIGH' : 'MEDIUM',
        code: 'MISSING_VERIFICATION_LINK',
        message: `${key} (${ARTIFACT_LABELS[artifactType]}) has no linked Verification Test protocol.`,
        recommendation: 'Link a Verification Protocol Jira issue to close the FDA 21 CFR 820.30 traceability chain.',
      });
    }
  }

  if (artifactType === 'CAPA' && !isDoneStatus(issue.status) && signOffs.length === 0) {
    gaps.push({
      id: `${key}-OPEN-CAPA`,
      issueKey: key,
      severity: 'HIGH',
      code: 'OPEN_CAPA_UNRESOLVED',
      message: `${key} is an open CAPA (${issue.status}) without QA release sign-off.`,
      recommendation: 'Complete root-cause remediation, verify effectiveness, and record QA sign-off.',
    });
  }

  return gaps;
}

export function buildProjectReadinessReport(params: {
  projectKey: string;
  issues: RawJiraIssue[];
  fmeaMap: Record<string, FmeaRecord>;
  signOffMap: Record<string, AuditSignOff[]>;
  generatedAt?: string;
}): ProjectReadinessReport {
  const { projectKey, issues, fmeaMap, signOffMap } = params;
  const generatedAt = params.generatedAt || new Date().toISOString();

  const typeMap = new Map<string, DhfArtifactType>();
  for (const issue of issues) {
    typeMap.set(issue.key, inferArtifactType(issue, fmeaMap[issue.key]));
  }

  const countsByType: Record<DhfArtifactType, number> = {
    USER_NEED: 0,
    DESIGN_INPUT: 0,
    DESIGN_OUTPUT: 0,
    HAZARD_FMEA: 0,
    VERIFICATION: 0,
    CAPA: 0,
    UNCLASSIFIED: 0,
  };

  const items: EnrichedDhfItem[] = [];
  const allGaps: TraceabilityGap[] = [];
  const allSignOffs: AuditSignOff[] = [];

  let assessedCount = 0;
  let signedOffCount = 0;
  let criticalHazardCount = 0;
  let highHazardCount = 0;
  let openCapaCount = 0;
  let traceableTotal = 0;
  let traceableCovered = 0;

  const matrixBuckets = new Map<string, RiskMatrixCell>();

  for (const issue of issues) {
    const artifactType = typeMap.get(issue.key) ?? 'UNCLASSIFIED';
    countsByType[artifactType] += 1;

    const fmea = fmeaMap[issue.key] ?? null;
    const signOffs = signOffMap[issue.key] ?? [];

    if (fmea) {
      assessedCount += 1;
      if (fmea.riskBand === 'CRITICAL') criticalHazardCount += 1;
      if (fmea.riskBand === 'HIGH') highHazardCount += 1;

      const cellKey = `${fmea.severity}-${fmea.occurrence}`;
      const existing = matrixBuckets.get(cellKey);
      if (existing) {
        existing.issueKeys.push(issue.key);
        existing.maxRpn = Math.max(existing.maxRpn, fmea.rpn);
      } else {
        matrixBuckets.set(cellKey, {
          severity: fmea.severity,
          occurrence: fmea.occurrence,
          issueKeys: [issue.key],
          maxRpn: fmea.rpn,
        });
      }
    }

    if (signOffs.length > 0) {
      signedOffCount += 1;
      allSignOffs.push(...signOffs);
    }

    if (artifactType === 'CAPA' && !isDoneStatus(issue.status)) {
      openCapaCount += 1;
    }

    const gaps = analyzeIssueGaps(issue, artifactType, fmea, signOffs, typeMap);
    allGaps.push(...gaps);

    if (artifactType === 'DESIGN_INPUT' || artifactType === 'HAZARD_FMEA') {
      traceableTotal += 1;
      if (!gaps.some((g) => g.code === 'MISSING_VERIFICATION_LINK')) {
        traceableCovered += 1;
      }
    }

    items.push({
      ...issue,
      artifactType,
      fmea,
      signOffs,
      gaps,
    });
  }

  const traceabilityCoveragePct =
    traceableTotal === 0 ? 100 : Math.round((traceableCovered / traceableTotal) * 100);

  // Weighted Audit Readiness Score (0..100)
  let readinessScore = 100;
  if (issues.length === 0) {
    readinessScore = 0;
  } else {
    const criticalGaps = allGaps.filter((g) => g.severity === 'CRITICAL').length;
    const highGaps = allGaps.filter((g) => g.severity === 'HIGH').length;
    const mediumGaps = allGaps.filter((g) => g.severity === 'MEDIUM').length;
    const penalty = criticalGaps * 20 + highGaps * 10 + mediumGaps * 5;
    const coverageAdjustment = Math.round((100 - traceabilityCoveragePct) * 0.25);
    readinessScore = Math.max(0, Math.min(100, 100 - penalty - coverageAdjustment));
  }

  let gateStatus: AuditGateStatus = 'AUDIT_READY';
  const hasCriticalGap = allGaps.some((g) => g.severity === 'CRITICAL');
  if (issues.length === 0 || hasCriticalGap || readinessScore < 65) {
    gateStatus = 'BLOCKED';
  } else if (allGaps.length > 0 || readinessScore < 88) {
    gateStatus = 'CONDITIONAL';
  }

  allSignOffs.sort((a, b) => b.signedAt.localeCompare(a.signedAt));
  allGaps.sort((a, b) => {
    const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
    return rank[a.severity] - rank[b.severity] || a.issueKey.localeCompare(b.issueKey);
  });

  return {
    projectKey,
    generatedAt,
    readinessScore,
    gateStatus,
    totalIssues: issues.length,
    assessedCount,
    signedOffCount,
    criticalHazardCount,
    highHazardCount,
    openCapaCount,
    traceabilityCoveragePct,
    countsByType,
    gaps: allGaps,
    items,
    recentSignOffs: allSignOffs.slice(0, 25),
    riskMatrix: [...matrixBuckets.values()],
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildConfluenceAuditXhtml(report: ProjectReadinessReport): string {
  const statusBadge =
    report.gateStatus === 'AUDIT_READY'
      ? 'AUDIT READY'
      : report.gateStatus === 'CONDITIONAL'
        ? 'CONDITIONAL'
        : 'BLOCKED';

  const rows = report.items
    .map((item) => {
      const rpn = item.fmea ? `${item.fmea.rpn} (${item.fmea.riskBand})` : '—';
      const signOff = item.signOffs[0]
        ? `${item.signOffs[0].meaning} (${item.signOffs[0].signedByName}, SHA-256 ${item.signOffs[0].sha256Digest.slice(0, 12)})`
        : 'Pending';
      const gapText = item.gaps.length === 0 ? 'Compliant' : item.gaps.map((g) => g.code).join(', ');
      return `<tr><td><strong>${escapeXml(item.key)}</strong></td><td>${escapeXml(ARTIFACT_LABELS[item.artifactType])}</td><td>${escapeXml(item.summary)}</td><td>${escapeXml(rpn)}</td><td>${escapeXml(signOff)}</td><td>${escapeXml(gapText)}</td></tr>`;
    })
    .join('');

  const gapList =
    report.gaps.length === 0
      ? '<p>No open regulatory traceability or FMEA gaps detected.</p>'
      : `<ul>${report.gaps
          .map(
            (g) =>
              `<li><strong>[${escapeXml(g.severity)}] ${escapeXml(g.issueKey)}</strong> — ${escapeXml(g.message)} <em>Recommendation: ${escapeXml(g.recommendation)}</em></li>`
          )
          .join('')}</ul>`;

  return [
    `<h1>RegPulse Design History File (DHF) &amp; ISO 14971 Audit Report — ${escapeXml(report.projectKey)}</h1>`,
    `<p><strong>Generated:</strong> ${escapeXml(report.generatedAt)} | <strong>Audit Gate:</strong> ${escapeXml(statusBadge)} | <strong>Readiness Score:</strong> ${report.readinessScore}% | <strong>Traceability Coverage:</strong> ${report.traceabilityCoveragePct}%</p>`,
    `<h2>Executive Summary</h2>`,
    `<ul>`,
    `<li>Total DHF Artifacts Tracked: <strong>${report.totalIssues}</strong></li>`,
    `<li>ISO 14971 FMEA Assessed: <strong>${report.assessedCount}</strong> (Critical: ${report.criticalHazardCount}, High: ${report.highHazardCount})</li>`,
    `<li>21 CFR Part 11 Electronic Sign-Offs Recorded: <strong>${report.signedOffCount}</strong></li>`,
    `<li>Open CAPA Items: <strong>${report.openCapaCount}</strong></li>`,
    `</ul>`,
    `<h2>Open Compliance &amp; Traceability Gaps (${report.gaps.length})</h2>`,
    gapList,
    `<h2>Design History File (DHF) Traceability Matrix</h2>`,
    `<table><thead><tr><th>Issue</th><th>Artifact</th><th>Summary</th><th>FMEA RPN</th><th>Latest Part 11 Sign-Off</th><th>Compliance</th></tr></thead><tbody>${rows}</tbody></table>`,
  ].join('\n');
}
