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

export type SignOffMeaning =
  | 'Design Review Approved'
  | 'Risk Mitigation Verified'
  | 'Verification Protocol Passed'
  | 'QA Release Sign-Off';

export interface FmeaRecord {
  issueKey: string;
  artifactType: DhfArtifactType;
  severity: number; // 1..5
  occurrence: number; // 1..5
  detectability: number; // 1..5
  rpn: number; // 1..125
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

export interface RawJiraIssue {
  key: string;
  summary: string;
  status: string;
  issueType: string;
  assignee: string;
  labels: string[];
  updated: string;
  links: JiraLinkedIssueRef[];
}

export interface TraceabilityGap {
  id: string;
  issueKey: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  code:
    | 'HIGH_RPN_UNMITIGATED'
    | 'HIGH_RPN_UNSIGNED'
    | 'MISSING_VERIFICATION_LINK'
    | 'MISSING_FMEA_ASSESSMENT'
    | 'OPEN_CAPA_UNRESOLVED';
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
  readinessScore: number; // 0..100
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
