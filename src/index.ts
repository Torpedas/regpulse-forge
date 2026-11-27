import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import {
  ARTIFACT_LABELS,
  analyzeIssueGaps,
  buildConfluenceAuditXhtml,
  buildFmeaRecord,
  buildProjectReadinessReport,
  createPart11SignOff,
  inferArtifactType,
} from './core/compliance';
import type {
  AuditSignOff,
  FmeaRecord,
  JiraLinkedIssueRef,
  ProjectReadinessReport,
  RawJiraIssue,
} from './core/types';

const resolver = new Resolver();

const fmeaStorageKey = (issueKey: string) => `fmea:${issueKey.toUpperCase()}`;
const signOffStorageKey = (issueKey: string) => `signoffs:${issueKey.toUpperCase()}`;

function toPlainAdf(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line.length > 0 ? [{ type: 'text', text: line }] : [],
    })),
  };
}

interface JiraIssueApiShape {
  key: string;
  fields?: {
    summary?: string;
    status?: { name?: string };
    issuetype?: { name?: string };
    assignee?: { displayName?: string } | null;
    labels?: string[];
    updated?: string;
    issuelinks?: Array<{
      type?: { inward?: string; outward?: string };
      inwardIssue?: { key?: string; fields?: { summary?: string; status?: { name?: string } } };
      outwardIssue?: { key?: string; fields?: { summary?: string; status?: { name?: string } } };
    }>;
  };
}

function mapJiraIssue(raw: JiraIssueApiShape): RawJiraIssue {
  const fields = raw.fields ?? {};
  const links: JiraLinkedIssueRef[] = [];

  for (const link of fields.issuelinks ?? []) {
    if (link.outwardIssue?.key) {
      links.push({
        key: link.outwardIssue.key,
        summary: link.outwardIssue.fields?.summary ?? '',
        relation: link.type?.outward ?? 'relates to',
        status: link.outwardIssue.fields?.status?.name ?? 'Unknown',
      });
    }
    if (link.inwardIssue?.key) {
      links.push({
        key: link.inwardIssue.key,
        summary: link.inwardIssue.fields?.summary ?? '',
        relation: link.type?.inward ?? 'relates to',
        status: link.inwardIssue.fields?.status?.name ?? 'Unknown',
      });
    }
  }

  return {
    key: raw.key,
    summary: fields.summary ?? '(No summary)',
    status: fields.status?.name ?? 'To Do',
    issueType: fields.issuetype?.name ?? 'Task',
    assignee: fields.assignee?.displayName ?? 'Unassigned',
    labels: fields.labels ?? [],
    updated: fields.updated ?? new Date().toISOString(),
    links,
  };
}

async function fetchProjectIssues(projectKey: string): Promise<RawJiraIssue[]> {
  const cleanKey = projectKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!cleanKey) return [];

  const jql = `project = "${cleanKey}" ORDER BY updated DESC`;
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql,
      maxResults: 60,
      fields: ['summary', 'status', 'issuetype', 'assignee', 'labels', 'updated', 'issuelinks'],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira search failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { issues?: JiraIssueApiShape[] };
  return (data.issues ?? []).map(mapJiraIssue);
}

async function fetchSingleIssue(issueKey: string): Promise<RawJiraIssue> {
  const cleanKey = issueKey.trim().toUpperCase();
  const res = await api
    .asApp()
    .requestJira(
      route`/rest/api/3/issue/${cleanKey}?fields=summary,status,issuetype,assignee,labels,updated,issuelinks`,
      { headers: { Accept: 'application/json' } }
    );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Unable to fetch Jira issue ${cleanKey} (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as JiraIssueApiShape;
  return mapJiraIssue(data);
}

async function resolveUserDisplayName(accountId?: string): Promise<{ accountId: string; displayName: string }> {
  if (accountId) {
    try {
      const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const user = (await res.json()) as { accountId?: string; displayName?: string };
        return {
          accountId: user.accountId ?? accountId,
          displayName: user.displayName ?? 'Atlassian Reviewer',
        };
      }
    } catch {
      // Fall back cleanly
    }
    return { accountId, displayName: `User (${accountId.slice(0, 8)})` };
  }

  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const me = (await res.json()) as { accountId?: string; displayName?: string };
      return {
        accountId: me.accountId ?? 'system',
        displayName: me.displayName ?? 'Atlassian User',
      };
    }
  } catch {
    // Rovo/MCP app context may not have user impersonation token
  }

  return { accountId: 'regpulse-auditor', displayName: 'RegPulse Auditor' };
}

async function loadIssueComplianceData(issueKey: string): Promise<{
  fmea: FmeaRecord | null;
  signOffs: AuditSignOff[];
}> {
  const [fmea, signOffs] = await Promise.all([
    kvs.get<FmeaRecord>(fmeaStorageKey(issueKey)),
    kvs.get<AuditSignOff[]>(signOffStorageKey(issueKey)),
  ]);
  return {
    fmea: fmea ?? null,
    signOffs: Array.isArray(signOffs) ? signOffs : [],
  };
}

async function computeProjectReport(projectKey: string): Promise<ProjectReadinessReport> {
  const issues = await fetchProjectIssues(projectKey);
  const fmeaMap: Record<string, FmeaRecord> = {};
  const signOffMap: Record<string, AuditSignOff[]> = {};

  await Promise.all(
    issues.map(async (issue) => {
      const { fmea, signOffs } = await loadIssueComplianceData(issue.key);
      if (fmea) fmeaMap[issue.key] = fmea;
      if (signOffs.length > 0) signOffMap[issue.key] = signOffs;
    })
  );

  return buildProjectReadinessReport({
    projectKey: projectKey.toUpperCase(),
    issues,
    fmeaMap,
    signOffMap,
  });
}

async function saveFmeaInternal(params: {
  issueKey: string;
  artifactType: string;
  severity: number;
  occurrence: number;
  detectability: number;
  hazardCause: string;
  mitigationPlan: string;
  regulatoryRef?: string;
  accountId?: string;
}): Promise<FmeaRecord> {
  const user = await resolveUserDisplayName(params.accountId);
  const record = buildFmeaRecord({
    ...params,
    updatedBy: user.displayName,
  });
  await kvs.set(fmeaStorageKey(record.issueKey), record);
  return record;
}

async function recordSignOffInternal(params: {
  issueKey: string;
  meaning: string;
  note?: string;
  accountId?: string;
}): Promise<{ signOff: AuditSignOff; commentPosted: boolean }> {
  const issueKey = params.issueKey.trim().toUpperCase();
  const [user, issue, existing] = await Promise.all([
    resolveUserDisplayName(params.accountId),
    fetchSingleIssue(issueKey),
    loadIssueComplianceData(issueKey),
  ]);

  const artifactType = inferArtifactType(issue, existing.fmea);
  const rpnSnapshot = existing.fmea?.rpn ?? 0;

  const signOff = createPart11SignOff({
    issueKey,
    meaning: params.meaning,
    note: params.note,
    signedByName: user.displayName,
    signedByAccountId: user.accountId,
    rpnSnapshot,
    artifactTypeSnapshot: artifactType,
  });

  const updatedList = [signOff, ...existing.signOffs].slice(0, 30);
  await kvs.set(signOffStorageKey(issueKey), updatedList);

  let commentPosted = false;
  try {
    const commentText = [
      `[RegPulse 21 CFR Part 11 Electronic Sign-Off]`,
      `Signature ID: ${signOff.id}`,
      `Meaning: ${signOff.meaning}`,
      `Signed By: ${signOff.signedByName} (${signOff.signedByAccountId})`,
      `Timestamp (UTC): ${signOff.signedAt}`,
      `Artifact: ${ARTIFACT_LABELS[artifactType]} | RPN Snapshot: ${rpnSnapshot || 'N/A'}`,
      signOff.note ? `Audit Note: ${signOff.note}` : '',
      `SHA-256 Digest: ${signOff.sha256Digest}`,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: toPlainAdf(commentText) }),
    });
    commentPosted = res.ok;
  } catch {
    commentPosted = false;
  }

  return { signOff, commentPosted };
}

async function getDefaultIssueTypeId(projectKey: string): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Cannot read project ${projectKey} metadata (${res.status})`);
  }
  const proj = (await res.json()) as {
    issueTypes?: Array<{ id: string; name: string; subtask?: boolean }>;
  };
  const candidates = (proj.issueTypes ?? []).filter((t) => !t.subtask);
  const preferred =
    candidates.find((t) => t.name.toLowerCase() === 'task') ??
    candidates.find((t) => t.name.toLowerCase() === 'story') ??
    candidates[0];
  if (!preferred) {
    throw new Error(`No creatable issue types found in project ${projectKey}`);
  }
  return preferred.id;
}

async function createJiraIssue(params: {
  projectKey: string;
  issueTypeId: string;
  summary: string;
  description: string;
  labels: string[];
}): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: params.projectKey.toUpperCase() },
        issuetype: { id: params.issueTypeId },
        summary: params.summary,
        description: toPlainAdf(params.description),
        labels: params.labels,
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to create Jira issue (${res.status}): ${errText.slice(0, 220)}`);
  }
  const created = (await res.json()) as { key: string };
  return created.key;
}

async function linkJiraIssues(inwardKey: string, outwardKey: string): Promise<boolean> {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: { name: 'Relates' },
        inwardIssue: { key: inwardKey.toUpperCase() },
        outwardIssue: { key: outwardKey.toUpperCase() },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function createCapaInternal(params: {
  projectKey: string;
  sourceIssueKey: string;
  title: string;
  rootCause: string;
  accountId?: string;
}): Promise<{ capaKey: string; linkedTo: string; linked: boolean }> {
  const projectKey = params.projectKey.trim().toUpperCase();
  const sourceIssueKey = params.sourceIssueKey.trim().toUpperCase();
  const issueTypeId = await getDefaultIssueTypeId(projectKey);

  const cleanTitle = params.title.startsWith('[CAPA]') ? params.title : `[CAPA] ${params.title}`;
  const description = [
    `ISO 13485 Corrective & Preventive Action (CAPA)`,
    `Triggered From: ${sourceIssueKey}`,
    ``,
    `Root Cause & Remediation Plan:`,
    params.rootCause,
    ``,
    `Created via RegPulse Regulatory Design Control Copilot.`,
  ].join('\n');

  const capaKey = await createJiraIssue({
    projectKey,
    issueTypeId,
    summary: cleanTitle,
    description,
    labels: ['regpulse', 'capa', 'iso13485'],
  });

  const linked = await linkJiraIssues(capaKey, sourceIssueKey);

  await saveFmeaInternal({
    issueKey: capaKey,
    artifactType: 'CAPA',
    severity: 4,
    occurrence: 3,
    detectability: 2,
    hazardCause: `Triggered by compliance gap on ${sourceIssueKey}: ${params.title}`,
    mitigationPlan: params.rootCause,
    regulatoryRef: 'ISO 13485:2016 Clause 8.5.2 / FDA 21 CFR 820.100',
    accountId: params.accountId,
  });

  return { capaKey, linkedTo: sourceIssueKey, linked };
}

async function seedDemoDatasetInternal(projectKey: string, accountId?: string) {
  const cleanKey = projectKey.trim().toUpperCase();
  const issueTypeId = await getDefaultIssueTypeId(cleanKey);

  const unKey = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[UN] Continuous basal insulin delivery within ±2% accuracy for pediatric patients',
    description: 'Clinical User Need (FDA 21 CFR 820.30(c)): Smart Insulin Infusion Pump v2.4 shall deliver basal insulin with high volumetric precision and rapid occlusion detection.',
    labels: ['regpulse', 'user-need', 'dhf'],
  });

  const diKey = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[DI] Dual-sensor line pressure monitoring must trigger occlusion alarm within 15 seconds',
    description: 'Design Input Specification: Firmware watchdog and piezoelectric line pressure sensor must detect occlusion > 12 psi within 15 seconds and halt motor drive.',
    labels: ['regpulse', 'design-input', 'dhf'],
  });

  const doKey = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[DO] Motor controller firmware v2.4.1 dual-ADC pressure polling and hardware cutoff',
    description: 'Design Output Artifact: Embedded C++ motor driver module with independent hardware comparator fallback.',
    labels: ['regpulse', 'design-output', 'firmware'],
  });

  const haz1Key = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[HAZ] Undetected infusion line occlusion leading to hyperglycemia',
    description: 'ISO 14971 Hazard Analysis: Kinked catheter or crystallized insulin blocks flow; if sensor drift masks occlusion, patient misses basal dose.',
    labels: ['regpulse', 'hazard', 'fmea'],
  });

  const haz2Key = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[HAZ] Li-Ion battery thermal runaway during rapid USB-C charging',
    description: 'ISO 14971 Hazard Analysis: Faulty thermistor read allows over-current charging above 45C enclosure limit, posing skin burn hazard.',
    labels: ['regpulse', 'hazard', 'fmea', 'critical'],
  });

  const verKey = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[VER] Verification Protocol VP-104: Occlusion alarm latency & motor cutoff bench test',
    description: 'ISO 13485 Verification Test Protocol confirming 100/100 simulated occlusions trigger audible/haptic alarm within 9.2 seconds (limit: 15s).',
    labels: ['regpulse', 'verification', 'dhf'],
  });

  const capaKey = await createJiraIssue({
    projectKey: cleanKey,
    issueTypeId,
    summary: '[CAPA] Add redundant NTC thermistor channel and firmware thermal cutoff at 41C',
    description: 'Open CAPA addressing single-point failure in rapid-charge thermal protection identified during pre-510(k) FMEA audit.',
    labels: ['regpulse', 'capa', 'iso13485'],
  });

  // Establish realistic FDA DHF traceability links
  await Promise.all([
    linkJiraIssues(diKey, unKey),
    linkJiraIssues(doKey, diKey),
    linkJiraIssues(verKey, diKey),
    linkJiraIssues(verKey, haz1Key),
    linkJiraIssues(capaKey, haz2Key),
  ]);

  // Populate realistic ISO 14971 FMEA records
  await Promise.all([
    saveFmeaInternal({
      issueKey: unKey,
      artifactType: 'USER_NEED',
      severity: 3,
      occurrence: 2,
      detectability: 2,
      hazardCause: 'Clinical dosing inaccuracy across temperature & altitude ranges',
      mitigationPlan: 'Closed-loop encoder calibration verified per ISO 13485 design inputs.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: diKey,
      artifactType: 'DESIGN_INPUT',
      severity: 4,
      occurrence: 2,
      detectability: 2,
      hazardCause: 'Delayed occlusion notification exceeds 15-second clinical threshold',
      mitigationPlan: 'Dual-ADC polling at 50 Hz with hardware comparator interrupt.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: doKey,
      artifactType: 'DESIGN_OUTPUT',
      severity: 3,
      occurrence: 2,
      detectability: 2,
      hazardCause: 'Firmware race condition in DMA pressure buffer read',
      mitigationPlan: 'MISRA-C static analysis + 100% MC/DC unit test coverage.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: haz1Key,
      artifactType: 'HAZARD_FMEA',
      severity: 5,
      occurrence: 3,
      detectability: 2,
      hazardCause: 'Infusion line kink or blockage undetected by primary strain gauge',
      mitigationPlan: 'Dual independent pressure transducers + automatic motor stall current cross-check verified by VP-104.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: haz2Key,
      artifactType: 'HAZARD_FMEA',
      severity: 5,
      occurrence: 4,
      detectability: 4,
      hazardCause: 'Single NTC thermistor drift fails to throttle 2A fast-charge IC',
      mitigationPlan: 'Pending redundant thermistor PCB rev B and thermal chamber OQ verification.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: verKey,
      artifactType: 'VERIFICATION',
      severity: 2,
      occurrence: 1,
      detectability: 1,
      hazardCause: 'Bench fixture calibration drift',
      mitigationPlan: 'NIST-traceable pressure gauge calibration certificate attached to VP-104.',
      accountId,
    }),
    saveFmeaInternal({
      issueKey: capaKey,
      artifactType: 'CAPA',
      severity: 5,
      occurrence: 3,
      detectability: 3,
      hazardCause: 'Lack of secondary hardware thermal cutoff on charging regulator',
      mitigationPlan: 'Add independent analog thermal fuse + firmware 41C hard shutoff and re-run IEC 60601-1 thermal test.',
      accountId,
    }),
  ]);

  // Sign off the verified occlusion hazard & verification protocol (leaving thermal hazard + CAPA as live gaps for judges to inspect!)
  await recordSignOffInternal({
    issueKey: haz1Key,
    meaning: 'Risk Mitigation Verified',
    note: 'Verified against VP-104 bench protocol (100/100 pass, max latency 9.2s).',
    accountId,
  });
  await recordSignOffInternal({
    issueKey: verKey,
    meaning: 'Verification Protocol Passed',
    note: 'QA witnessed execution; zero deviations recorded.',
    accountId,
  });

  return {
    createdKeys: [unKey, diKey, doKey, haz1Key, haz2Key, verKey, capaKey],
  };
}

// ============================================================
// Custom UI Resolver Endpoints (jira:projectPage & jira:issuePanel)
// ============================================================

resolver.define('getProjectDashboard', async ({ payload, context }) => {
  const projectKey =
    (payload?.projectKey as string | undefined) ||
    (context?.extension?.project?.key as string | undefined) ||
    '';
  if (!projectKey) {
    throw new Error('Could not determine Jira projectKey from context.');
  }
  return await computeProjectReport(projectKey);
});

resolver.define('getIssueCompliance', async ({ payload, context }) => {
  const issueKey =
    (payload?.issueKey as string | undefined) ||
    (context?.extension?.issue?.key as string | undefined) ||
    '';
  if (!issueKey) {
    throw new Error('Could not determine Jira issueKey from context.');
  }

  const [issue, stored] = await Promise.all([
    fetchSingleIssue(issueKey),
    loadIssueComplianceData(issueKey),
  ]);

  const artifactType = inferArtifactType(issue, stored.fmea);
  const typeMap = new Map<string, typeof artifactType>([[issue.key, artifactType]]);
  const gaps = analyzeIssueGaps(issue, artifactType, stored.fmea, stored.signOffs, typeMap);

  return {
    issue,
    artifactType,
    fmea: stored.fmea,
    signOffs: stored.signOffs,
    gaps,
  };
});

resolver.define('saveIssueFmea', async ({ payload, context }) => {
  const issueKey =
    (payload?.issueKey as string | undefined) ||
    (context?.extension?.issue?.key as string | undefined) ||
    '';
  if (!issueKey) throw new Error('issueKey is required');

  return await saveFmeaInternal({
    issueKey,
    artifactType: String(payload?.artifactType || 'HAZARD_FMEA'),
    severity: Number(payload?.severity ?? 3),
    occurrence: Number(payload?.occurrence ?? 3),
    detectability: Number(payload?.detectability ?? 3),
    hazardCause: String(payload?.hazardCause || ''),
    mitigationPlan: String(payload?.mitigationPlan || ''),
    regulatoryRef: payload?.regulatoryRef ? String(payload.regulatoryRef) : undefined,
    accountId: context?.accountId,
  });
});

resolver.define('recordSignOff', async ({ payload, context }) => {
  const issueKey =
    (payload?.issueKey as string | undefined) ||
    (context?.extension?.issue?.key as string | undefined) ||
    '';
  if (!issueKey) throw new Error('issueKey is required');

  return await recordSignOffInternal({
    issueKey,
    meaning: String(payload?.meaning || 'Design Review Approved'),
    note: payload?.note ? String(payload.note) : '',
    accountId: context?.accountId,
  });
});

resolver.define('createCapa', async ({ payload, context }) => {
  const projectKey =
    (payload?.projectKey as string | undefined) ||
    (context?.extension?.project?.key as string | undefined) ||
    String(payload?.sourceIssueKey || '').split('-')[0];

  if (!projectKey || !payload?.sourceIssueKey) {
    throw new Error('projectKey and sourceIssueKey are required');
  }

  return await createCapaInternal({
    projectKey,
    sourceIssueKey: String(payload.sourceIssueKey),
    title: String(payload.title || `Remediate compliance gap on ${payload.sourceIssueKey}`),
    rootCause: String(
      payload.rootCause ||
        'Identified by RegPulse automated FDA 21 CFR Part 820 / ISO 14971 audit scan.'
    ),
    accountId: context?.accountId,
  });
});

resolver.define('seedDemoDataset', async ({ payload, context }) => {
  const projectKey =
    (payload?.projectKey as string | undefined) ||
    (context?.extension?.project?.key as string | undefined) ||
    '';
  if (!projectKey) throw new Error('projectKey is required');

  return await seedDemoDatasetInternal(projectKey, context?.accountId);
});

resolver.define('publishConfluenceReport', async ({ payload, context }) => {
  const projectKey =
    (payload?.projectKey as string | undefined) ||
    (context?.extension?.project?.key as string | undefined) ||
    '';
  if (!projectKey) throw new Error('projectKey is required');

  const report = await computeProjectReport(projectKey);
  const bodyHtml = buildConfluenceAuditXhtml(report);

  try {
    const spacesRes = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?limit=5`, {
      headers: { Accept: 'application/json' },
    });
    if (!spacesRes.ok) {
      return {
        published: false,
        message: 'Confluence space access unavailable on this site — downloaded audit report HTML instead.',
        xhtml: bodyHtml,
      };
    }

    const spacesJson = (await spacesRes.json()) as {
      results?: Array<{ id: string; key: string; name: string }>;
    };
    const targetSpace = spacesJson.results?.[0];
    if (!targetSpace) {
      return {
        published: false,
        message: 'No Confluence space found — create a Confluence space or use JSON/CSV export.',
        xhtml: bodyHtml,
      };
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const createRes = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spaceId: targetSpace.id,
        status: 'current',
        title: `RegPulse DHF Audit Report — ${projectKey} (${stamp} UTC)`,
        body: {
          representation: 'storage',
          value: bodyHtml,
        },
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      return {
        published: false,
        message: `Confluence publish returned ${createRes.status}: ${errText.slice(0, 160)}`,
        xhtml: bodyHtml,
      };
    }

    const page = (await createRes.json()) as {
      id: string;
      title: string;
      _links?: { webui?: string; base?: string };
    };
    const pageUrl =
      page._links?.base && page._links?.webui ? `${page._links.base}${page._links.webui}` : undefined;

    return {
      published: true,
      pageId: page.id,
      title: page.title,
      spaceName: targetSpace.name,
      pageUrl,
    };
  } catch (err) {
    return {
      published: false,
      message: `Confluence unavailable: ${err instanceof Error ? err.message : String(err)}`,
      xhtml: bodyHtml,
    };
  }
});

export const handler = resolver.getDefinitions();

// ============================================================
// Rovo Agent & Atlassian MCP (`rovo:mcp`) Action Handlers
// ============================================================

export async function actionGetProjectReadiness(payload: { projectKey?: string }) {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required (e.g. MED or PUMP).' };
  }
  const report = await computeProjectReport(projectKey);
  return {
    projectKey: report.projectKey,
    readinessScore: report.readinessScore,
    gateStatus: report.gateStatus,
    totalIssues: report.totalIssues,
    assessedCount: report.assessedCount,
    signedOffCount: report.signedOffCount,
    criticalHazardCount: report.criticalHazardCount,
    highHazardCount: report.highHazardCount,
    openCapaCount: report.openCapaCount,
    traceabilityCoveragePct: report.traceabilityCoveragePct,
    gaps: report.gaps.slice(0, 15),
    topRisks: report.items
      .filter((i) => i.fmea)
      .sort((a, b) => (b.fmea?.rpn ?? 0) - (a.fmea?.rpn ?? 0))
      .slice(0, 8)
      .map((i) => ({
        key: i.key,
        summary: i.summary,
        artifactType: i.artifactType,
        rpn: i.fmea?.rpn,
        riskBand: i.fmea?.riskBand,
        signedOff: i.signOffs.length > 0,
      })),
  };
}

export async function actionAssessIssueFmea(
  payload: {
    issueKey?: string;
    artifactType?: string;
    severity?: number;
    occurrence?: number;
    detectability?: number;
    hazardCause?: string;
    mitigationPlan?: string;
  },
  context?: { accountId?: string }
) {
  if (!payload?.issueKey) return { error: 'issueKey is required.' };
  const record = await saveFmeaInternal({
    issueKey: payload.issueKey,
    artifactType: payload.artifactType || 'HAZARD_FMEA',
    severity: Number(payload.severity ?? 3),
    occurrence: Number(payload.occurrence ?? 3),
    detectability: Number(payload.detectability ?? 3),
    hazardCause: payload.hazardCause || 'Unspecified failure mode',
    mitigationPlan: payload.mitigationPlan || 'Pending engineering risk control',
    accountId: context?.accountId,
  });
  return {
    saved: true,
    record,
  };
}

export async function actionLogAuditSignoff(
  payload: { issueKey?: string; meaning?: string; note?: string },
  context?: { accountId?: string }
) {
  if (!payload?.issueKey || !payload?.meaning) {
    return { error: 'issueKey and meaning are required.' };
  }
  return await recordSignOffInternal({
    issueKey: payload.issueKey,
    meaning: payload.meaning,
    note: payload.note,
    accountId: context?.accountId,
  });
}

export async function actionCreateCapaIssue(
  payload: { projectKey?: string; sourceIssueKey?: string; title?: string; rootCause?: string },
  context?: { accountId?: string }
) {
  if (!payload?.projectKey || !payload?.sourceIssueKey || !payload?.title) {
    return { error: 'projectKey, sourceIssueKey, and title are required.' };
  }
  return await createCapaInternal({
    projectKey: payload.projectKey,
    sourceIssueKey: payload.sourceIssueKey,
    title: payload.title,
    rootCause: payload.rootCause || 'Triggered via RegPulse Rovo/MCP compliance gate.',
    accountId: context?.accountId,
  });
}
