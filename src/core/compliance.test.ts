import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConfluenceAuditXhtml,
  buildFmeaRecord,
  buildProjectReadinessReport,
  classifyRiskBand,
  computeRpn,
  createPart11SignOff,
  inferArtifactType,
} from './compliance';
import type { AuditSignOff, FmeaRecord, RawJiraIssue } from './types';

test('ISO 14971 RPN math and risk banding', () => {
  assert.equal(computeRpn(5, 4, 4), 80);
  assert.equal(computeRpn(99, -2, 3), 15); // clamped to 5 * 1 * 3
  assert.equal(classifyRiskBand(12), 'LOW');
  assert.equal(classifyRiskBand(24), 'MEDIUM');
  assert.equal(classifyRiskBand(60), 'HIGH');
  assert.equal(classifyRiskBand(80), 'CRITICAL');
  assert.equal(classifyRiskBand(125), 'CRITICAL');
});

test('21 CFR Part 11 sign-off produces deterministic SHA-256 integrity digest', () => {
  const s1 = createPart11SignOff({
    issueKey: 'med-4',
    meaning: 'Risk Mitigation Verified',
    note: 'VP-104 passed',
    signedByName: 'Dr. Elena Vance',
    signedByAccountId: 'acc-001',
    rpnSnapshot: 60,
    artifactTypeSnapshot: 'HAZARD_FMEA',
    signedAt: '2026-11-27T10:00:00.000Z',
  });
  const s2 = createPart11SignOff({
    issueKey: 'MED-4',
    meaning: 'Risk Mitigation Verified',
    note: 'VP-104 passed',
    signedByName: 'Dr. Elena Vance',
    signedByAccountId: 'acc-001',
    rpnSnapshot: 60,
    artifactTypeSnapshot: 'HAZARD_FMEA',
    signedAt: '2026-11-27T10:00:00.000Z',
  });
  assert.equal(s1.sha256Digest.length, 64);
  assert.equal(s1.sha256Digest, s2.sha256Digest);
  assert.match(s1.id, /^SIG-[A-F0-9]{10}$/);
});

test('DHF traceability analyzer detects gaps and transitions gate status', () => {
  const issues: RawJiraIssue[] = [
    {
      key: 'MED-1',
      summary: '[DI] Dual pressure sensor alarm < 15s',
      status: 'Done',
      issueType: 'Task',
      assignee: 'QA Lead',
      labels: ['design-input'],
      updated: '2026-11-27T08:00:00Z',
      links: [{ key: 'MED-3', summary: '[VER] VP-104 Occlusion test', relation: 'verified by', status: 'Done' }],
    },
    {
      key: 'MED-2',
      summary: '[HAZ] Battery thermal runaway during rapid charge',
      status: 'In Progress',
      issueType: 'Task',
      assignee: 'EE Lead',
      labels: ['hazard', 'fmea'],
      updated: '2026-11-27T08:05:00Z',
      links: [],
    },
    {
      key: 'MED-3',
      summary: '[VER] VP-104 Occlusion test',
      status: 'Done',
      issueType: 'Task',
      assignee: 'V&V Eng',
      labels: ['verification'],
      updated: '2026-11-27T08:10:00Z',
      links: [{ key: 'MED-1', summary: '[DI] Dual pressure sensor alarm < 15s', relation: 'verifies', status: 'Done' }],
    },
    {
      key: 'MED-4',
      summary: '[CAPA] Add redundant thermal cutoff',
      status: 'To Do',
      issueType: 'Task',
      assignee: 'EE Lead',
      labels: ['capa'],
      updated: '2026-11-27T08:15:00Z',
      links: [{ key: 'MED-2', summary: '[HAZ] Battery thermal runaway', relation: 'relates to', status: 'In Progress' }],
    },
  ];

  assert.equal(inferArtifactType(issues[0]), 'DESIGN_INPUT');
  assert.equal(inferArtifactType(issues[1]), 'HAZARD_FMEA');
  assert.equal(inferArtifactType(issues[2]), 'VERIFICATION');
  assert.equal(inferArtifactType(issues[3]), 'CAPA');

  const fmeaMap: Record<string, FmeaRecord> = {
    'MED-2': buildFmeaRecord({
      issueKey: 'MED-2',
      artifactType: 'HAZARD_FMEA',
      severity: 5,
      occurrence: 4,
      detectability: 4,
      hazardCause: 'Single NTC thermistor drift',
      mitigationPlan: 'Redundant NTC + analog thermal fuse at 41C',
      updatedBy: 'EE Lead',
    }),
  };

  // Before sign-off: MED-2 has Critical RPN 80, no verification link, no sign-off, MED-4 is open CAPA -> BLOCKED
  const blocked = buildProjectReadinessReport({
    projectKey: 'MED',
    issues,
    fmeaMap,
    signOffMap: {},
  });
  assert.equal(blocked.gateStatus, 'BLOCKED');
  assert.equal(blocked.criticalHazardCount, 1);
  assert.equal(blocked.openCapaCount, 1);
  assert.equal(blocked.traceabilityCoveragePct, 50);
  assert.ok(blocked.gaps.some((g) => g.code === 'HIGH_RPN_UNSIGNED' && g.issueKey === 'MED-2'));
  assert.ok(blocked.gaps.some((g) => g.code === 'MISSING_VERIFICATION_LINK' && g.issueKey === 'MED-2'));
  assert.ok(blocked.gaps.some((g) => g.code === 'OPEN_CAPA_UNRESOLVED' && g.issueKey === 'MED-4'));

  // After linking verification + signing off MED-2 and closing/signing MED-4 -> AUDIT_READY (100%)
  issues[1].links.push({
    key: 'MED-3',
    summary: '[VER] VP-104 Thermal & Occlusion Verification',
    relation: 'verified by',
    status: 'Done',
  });
  issues[3].status = 'Done';

  const signOffMap: Record<string, AuditSignOff[]> = {
    'MED-2': [
      createPart11SignOff({
        issueKey: 'MED-2',
        meaning: 'Risk Mitigation Verified',
        note: 'Verified in thermal chamber test',
        signedByName: 'QA Director',
        signedByAccountId: 'qa-1',
        rpnSnapshot: 80,
        artifactTypeSnapshot: 'HAZARD_FMEA',
      }),
    ],
  };

  const ready = buildProjectReadinessReport({
    projectKey: 'MED',
    issues,
    fmeaMap,
    signOffMap,
  });
  assert.equal(ready.gateStatus, 'AUDIT_READY');
  assert.equal(ready.readinessScore, 100);
  assert.equal(ready.traceabilityCoveragePct, 100);
  assert.equal(ready.gaps.length, 0);

  const xhtml = buildConfluenceAuditXhtml(ready);
  assert.ok(xhtml.includes('AUDIT READY'));
  assert.ok(xhtml.includes('MED-2'));
  assert.ok(xhtml.includes('SHA-256'));
});
