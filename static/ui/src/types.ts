export type DhfArtifactType =
  | 'USER_NEED'
  | 'DESIGN_INPUT'
  | 'DESIGN_OUTPUT'
  | 'HAZARD_FMEA'
  | 'VERIFICATION'
  | 'CAPA'
  | 'UNCLASSIFIED';

export type RiskBand = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AuditGateStatus = 'AUDIT_READY' | 'CONDITIONAL' | 'BLOCKED';

export interface FmeaRecord {
  issueKey: string;
  artifactType: DhfArtifactType;
  severity: number;
  occurrence: number;
  detectability: number;
  rpn: number;
  riskBand: RiskBand;
  hazardCause: string;
  mitigationPlan: string;
  regulatoryRef: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AuditSignOff {
  id: string;
  issueKey: string;
  meaning: string;
  note: string;
  signedByName: string;
  signedByAccountId: string;
  signedAt: string;
  rpnSnapshot: number;
  artifactTypeSnapshot: DhfArtifactType;
  sha256Digest: string;
}

export interface JiraLinkedIssueRef {
  key: string;
  summary: string;
  relation: string;
  status: string;
}

export interface TraceabilityGap {
  id: string;
  issueKey: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  code: string;
  message: string;
  recommendation: string;
}

export interface EnrichedDhfItem {
  key: string;
  summary: string;
  status: string;
  issueType: string;
  assignee: string;
  labels: string[];
  updated: string;
  links: JiraLinkedIssueRef[];
  artifactType: DhfArtifactType;
  fmea: FmeaRecord | null;
  signOffs: AuditSignOff[];
  gaps: TraceabilityGap[];
}

export interface RiskMatrixCell {
  severity: number;
  occurrence: number;
  issueKeys: string[];
  maxRpn: number;
}

export interface ProjectReadinessReport {
  projectKey: string;
  generatedAt: string;
  readinessScore: number;
  gateStatus: AuditGateStatus;
  totalIssues: number;
  assessedCount: number;
  signedOffCount: number;
  criticalHazardCount: number;
  highHazardCount: number;
  openCapaCount: number;
  traceabilityCoveragePct: number;
  countsByType: Record<DhfArtifactType, number>;
  gaps: TraceabilityGap[];
  items: EnrichedDhfItem[];
  recentSignOffs: AuditSignOff[];
  riskMatrix: RiskMatrixCell[];
}

export interface IssueCompliancePayload {
  issue: {
    key: string;
    summary: string;
    status: string;
    issueType: string;
    assignee: string;
    labels: string[];
    updated: string;
    links: JiraLinkedIssueRef[];
  };
  artifactType: DhfArtifactType;
  fmea: FmeaRecord | null;
  signOffs: AuditSignOff[];
  gaps: TraceabilityGap[];
}

export const ARTIFACT_META: Record<
  DhfArtifactType,
  { label: string; short: string; pillClass: string }
> = {
  USER_NEED: {
    label: 'User Need',
    short: 'UN',
    pillClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  },
  DESIGN_INPUT: {
    label: 'Design Input',
    short: 'DI',
    pillClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30',
  },
  DESIGN_OUTPUT: {
    label: 'Design Output',
    short: 'DO',
    pillClass: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
  },
  HAZARD_FMEA: {
    label: 'Hazard / FMEA',
    short: 'HAZ',
    pillClass: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  },
  VERIFICATION: {
    label: 'Verification',
    short: 'VER',
    pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
  CAPA: {
    label: 'CAPA',
    short: 'CAPA',
    pillClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  },
  UNCLASSIFIED: {
    label: 'Unclassified',
    short: '—',
    pillClass: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  },
};

export function riskBadgeClass(band?: RiskBand): string {
  switch (band) {
    case 'CRITICAL':
      return 'bg-rose-500/20 text-rose-200 border-rose-400/50';
    case 'HIGH':
      return 'bg-orange-500/20 text-orange-200 border-orange-400/50';
    case 'MEDIUM':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
    case 'LOW':
      return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40';
    default:
      return 'bg-slate-800 text-slate-400 border-slate-700';
  }
}
