---
name: regpulse-medtech-compliance
description: Connect third-party AI coding agents to the RegPulse Atlassian MCP Server (`rovo:mcp`) to run FDA 21 CFR Part 820, ISO 13485 Design History File (DHF), ISO 14971 FMEA, and CAPA pre-merge compliance gates on Jira.
---

# RegPulse Regulatory Compliance Skill (Atlassian MCP)

Use this skill whenever an engineering or QA workflow touches regulated medical device, biotech, or safety-critical software tracked in Jira with **RegPulse** installed.

## Available MCP Tools (Exposed via `rovo:mcp`)

1. **`get-project-readiness`** (`projectKey`)
   - Audits the entire Jira project and returns the weighted **DHF Audit Readiness Score (0-100%)**, Gate Status (`AUDIT_READY`, `CONDITIONAL`, `BLOCKED`), ISO 14971 risk counts, and concrete traceability gaps.
2. **`assess-issue-fmea`** (`issueKey`, `artifactType`, `severity`, `occurrence`, `detectability`, `hazardCause`, `mitigationPlan`)
   - Persists an ISO 14971 FMEA risk score (`RPN = S × O × D`, 1-125) and mitigation control directly to Forge Storage on the Jira issue.
3. **`log-audit-signoff`** (`issueKey`, `meaning`, `note`)
   - Records an immutable 21 CFR Part 11 electronic sign-off with a SHA-256 content digest and posts a formatted audit comment to Jira.
4. **`create-capa-issue`** (`projectKey`, `sourceIssueKey`, `title`, `rootCause`)
   - Opens a linked ISO 13485 Corrective & Preventive Action (CAPA) ticket in Jira tied directly to the blocking hazard or requirement.

## Recommended Pre-Release Gate Workflow

1. Call `get-project-readiness` for the target Jira `projectKey` before approving a firmware or clinical software release PR.
2. If `gateStatus` is `BLOCKED` or any hazard has `RPN >= 50` without a verification link or electronic sign-off:
   - Summarize the exact blocking issue keys and RPN scores for the engineer.
   - Offer to call `create-capa-issue` for unmitigated critical hazards or `assess-issue-fmea` to record updated risk mitigations.
3. Once verification protocols pass, call `log-audit-signoff` with the protocol reference to seal the 21 CFR Part 11 audit trail.
