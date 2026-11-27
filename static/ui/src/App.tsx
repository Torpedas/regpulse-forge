import React, { useCallback, useEffect, useState } from 'react';
import { IssuePanel } from './components/IssuePanel';
import { ProjectDashboard } from './components/ProjectDashboard';
import { PREVIEW_ISSUE_COMPLIANCE, PREVIEW_PROJECT_REPORT } from './previewData';
import type {
  DhfArtifactType,
  IssueCompliancePayload,
  ProjectReadinessReport,
} from './types';

async function getBridge() {
  return await import('@forge/bridge');
}

type Mode = 'loading' | 'project' | 'issue';

interface ForgeContextShape {
  moduleKey?: string;
  extension?: {
    type?: string;
    project?: { key?: string };
    issue?: { key?: string };
  };
}

export const App: React.FC = () => {
  const [mode, setMode] = useState<Mode>('loading');
  const [isPreview, setIsPreview] = useState(false);
  const [projectKey, setProjectKey] = useState<string>('');
  const [issueKey, setIssueKey] = useState<string>('');
  const [report, setReport] = useState<ProjectReadinessReport | null>(null);
  const [issueData, setIssueData] = useState<IssueCompliancePayload | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);

  const loadProject = useCallback(async (pKey: string) => {
    const { invoke } = await getBridge();
    const res = await invoke<ProjectReadinessReport>('getProjectDashboard', { projectKey: pKey });
    setReport(res);
  }, []);

  const loadIssue = useCallback(async (iKey: string) => {
    const { invoke } = await getBridge();
    const res = await invoke<IssueCompliancePayload>('getIssueCompliance', { issueKey: iKey });
    setIssueData(res);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const params = new URLSearchParams(window.location.search);
      const previewParam = params.get('preview');
      const isStandalone = window.parent === window;

      if (previewParam === 'issue' || (isStandalone && previewParam === 'issue')) {
        setIsPreview(true);
        setIssueKey('PUMP-5');
        setIssueData(PREVIEW_ISSUE_COMPLIANCE);
        setMode('issue');
        return;
      }
      if (previewParam === 'project' || isStandalone) {
        setIsPreview(true);
        setProjectKey('PUMP');
        setReport(PREVIEW_PROJECT_REPORT);
        setMode('project');
        return;
      }

      try {
        const { view } = await getBridge();
        const ctx = (await view.getContext()) as ForgeContextShape;
        if (!active) return;

        const modKey = ctx.moduleKey || '';
        const extType = ctx.extension?.type || '';
        const isIssuePanel =
          modKey.includes('fmea-panel') ||
          extType.includes('issuePanel') ||
          Boolean(ctx.extension?.issue?.key && !extType.includes('projectPage'));

        if (isIssuePanel) {
          const iKey = ctx.extension?.issue?.key || '';
          setIssueKey(iKey);
          setMode('issue');
          await loadIssue(iKey);
        } else {
          const pKey = ctx.extension?.project?.key || '';
          setProjectKey(pKey);
          setMode('project');
          await loadProject(pKey);
        }
      } catch (err) {
        if (!active) return;
        setBanner({
          kind: 'error',
          text: `Failed to initialize Forge context: ${err instanceof Error ? err.message : String(err)}`,
        });
        setReport(PREVIEW_PROJECT_REPORT);
        setMode('project');
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [loadIssue, loadProject]);

  const handleRefresh = async () => {
    if (isPreview) return;
    setBusy('refresh');
    setBanner(null);
    try {
      await loadProject(projectKey);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handleSeedDemo = async () => {
    if (isPreview) {
      setBanner({ kind: 'info', text: 'Local preview mode already displays the ISO 13485 Smart Insulin Pump demo dataset.' });
      return;
    }
    setBusy('seed');
    setBanner(null);
    try {
      const { invoke } = await getBridge();
      const res = await invoke<{ createdKeys: string[] }>('seedDemoDataset', { projectKey });
      await loadProject(projectKey);
      setBanner({
        kind: 'success',
        text: `Seeded 7 linked ISO 13485 Design History File issues (${res.createdKeys.join(', ')}) with FMEA scores and 21 CFR Part 11 sign-offs.`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handlePublishConfluence = async () => {
    if (isPreview) {
      setBanner({ kind: 'success', text: 'Preview: Formatted XHTML Design History File Audit Report ready for Confluence Space publishing.' });
      return;
    }
    setBusy('confluence');
    setBanner(null);
    try {
      const { invoke } = await getBridge();
      const res = await invoke<{
        published: boolean;
        title?: string;
        spaceName?: string;
        message?: string;
      }>('publishConfluenceReport', { projectKey });
      if (res.published) {
        setBanner({
          kind: 'success',
          text: `Published Confluence audit page "${res.title}" in space "${res.spaceName}".`,
        });
      } else {
        setBanner({
          kind: 'info',
          text: res.message || 'Could not publish directly to Confluence; use Export CSV.',
        });
      }
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handleCreateCapa = async (sourceIssueKey: string, title: string, rootCause: string) => {
    if (isPreview) {
      setBanner({ kind: 'success', text: `Preview: Linked ISO 13485 CAPA ticket queued for ${sourceIssueKey}.` });
      return;
    }
    setBusy('capa');
    setBanner(null);
    try {
      const { invoke } = await getBridge();
      const res = await invoke<{ capaKey: string; linkedTo: string }>('createCapa', {
        projectKey,
        sourceIssueKey,
        title,
        rootCause,
      });
      await loadProject(projectKey);
      setBanner({
        kind: 'success',
        text: `Created linked ISO 13485 CAPA ticket ${res.capaKey} → linked to ${res.linkedTo}.`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveFmea = async (payload: {
    artifactType: DhfArtifactType;
    severity: number;
    occurrence: number;
    detectability: number;
    hazardCause: string;
    mitigationPlan: string;
    regulatoryRef: string;
  }) => {
    if (isPreview) {
      const rpn = payload.severity * payload.occurrence * payload.detectability;
      setBanner({ kind: 'success', text: `Preview: Saved ISO 14971 FMEA (RPN ${rpn}) for ${issueKey}.` });
      return;
    }
    setBusy('fmea');
    setBanner(null);
    try {
      const { invoke } = await getBridge();
      await invoke('saveIssueFmea', { issueKey, ...payload });
      await loadIssue(issueKey);
      setBanner({ kind: 'success', text: `Saved ISO 14971 FMEA record for ${issueKey}.` });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handleSignOff = async (meaning: string, note: string) => {
    if (isPreview) {
      setBanner({ kind: 'success', text: `Preview: Recorded 21 CFR Part 11 signature "${meaning}" on ${issueKey}.` });
      return;
    }
    setBusy('signoff');
    setBanner(null);
    try {
      const { invoke } = await getBridge();
      const res = await invoke<{ signOff: { id: string }; commentPosted: boolean }>('recordSignOff', {
        issueKey,
        meaning,
        note,
      });
      await loadIssue(issueKey);
      setBanner({
        kind: 'success',
        text: `Recorded electronic signature ${res.signOff.id}${res.commentPosted ? ' and posted Jira audit comment.' : '.'}`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  if (mode === 'loading' || (mode === 'project' && !report) || (mode === 'issue' && !issueData)) {
    return (
      <div className="flex min-h-[260px] items-center justify-center p-8 text-sm text-cyan-300">
        Loading RegPulse Regulatory Design Control…
      </div>
    );
  }

  if (mode === 'issue' && issueData) {
    return (
      <IssuePanel
        data={issueData}
        busy={busy}
        banner={banner ? { kind: banner.kind === 'error' ? 'error' : 'success', text: banner.text } : null}
        onSaveFmea={handleSaveFmea}
        onSignOff={handleSignOff}
      />
    );
  }

  return (
    <ProjectDashboard
      report={report!}
      busyAction={busy}
      banner={banner}
      onRefresh={handleRefresh}
      onSeedDemo={handleSeedDemo}
      onPublishConfluence={handlePublishConfluence}
      onCreateCapa={handleCreateCapa}
    />
  );
};
