# RegPulse — Regulatory Design Control, ISO 14971 FMEA & Rovo/MCP Audit Copilot

> Built on **Atlassian Forge** (`nodejs22.x`, Custom UI React 19 + Tailwind CSS 4, Forge KVS Storage, Jira & Confluence REST APIs, **Rovo Agent**, and **Atlassian MCP `rovo:mcp`**) for **Codegeist 2026** (*Apps for Specialized Industries* + *Best app with Atlassian MCP*).

**RegPulse** turns Jira and Confluence into an audit-ready **Design History File (DHF)** and **ISO 14971 Risk Management** command center for regulated medical device, biotech, and safety-critical engineering teams (FDA 21 CFR Part 820 / ISO 13485).

## Core Capabilities

1. **DHF & Audit Readiness Command Center (`jira:projectPage`)**
   - Scans live Jira issues across the project and computes a weighted **Audit Readiness Score (0–100%)**, **Audit Gate Status** (`AUDIT_READY`, `CONDITIONAL`, `BLOCKED`), and **Traceability Coverage %**.
   - Interactive **5×5 ISO 14971 Risk Matrix Heatmap** (Severity × Occurrence) with click-to-filter drilldown.
   - Live **DHF Traceability Matrix** (`User Needs → Design Inputs → Design Outputs → Hazards/FMEA → Verification → CAPA`) with automated FDA 21 CFR 820.30 gap detection and 1-click **Create Linked CAPA**.
   - **1-Click Publish to Confluence** (Confluence REST API v2) & **CSV Audit Export**, plus **1-Click Seed ISO 13485 Demo Dataset** (*Smart Insulin Infusion Pump v2.4*) so reviewers can test on any blank Jira project in seconds.
2. **ISO 14971 FMEA & 21 CFR Part 11 Issue Panel (`jira:issuePanel`)**
   - Interactive `Severity × Occurrence × Detectability = RPN (1–125)` calculator saved to Forge KVS Storage.
   - Immutable **21 CFR Part 11 Electronic Sign-Off** generating a deterministic **SHA-256 content digest** bound to the reviewer's Atlassian account + posting a formatted compliance audit comment on the Jira issue.
3. **RegPulse Regulatory Auditor (`rovo:agent` + `action`)**
   - Native Rovo Agent inside Jira & Confluence that runs live project compliance audits, saves FMEA assessments, records electronic sign-offs, and opens linked CAPA tickets via 4 Forge Actions.
4. **Atlassian MCP Server (`rovo:mcp`) + Open-Source `SKILL.md`**
   - Exposes all 4 live compliance actions (`get-project-readiness`, `assess-issue-fmea`, `log-audit-signoff`, `create-capa-issue`) via the official **`rovo:mcp`** module (`app.rovo.tag: regpulse`), enabling external AI coding agents (Claude Code, Cursor, Antigravity) to enforce pre-merge regulatory gates.

## Local Verification & Deployment

```bash
npm install && npm --prefix static/ui install
npm run verify       # TypeScript strict check + unit tests + production Custom UI build
forge lint           # Validate Forge manifest.yml (including rovo:agent & rovo:mcp)
forge deploy         # Deploy to Atlassian Forge
forge install        # Install onto Jira / Confluence dev site
```
