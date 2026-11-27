# RegPulse — Codegeist 2026 YouTube Demo Script (~3 min, English)

## Slide / Scene Plan
1. **0:00–0:25 — The Problem (Specialized Industries: MedTech & Life Sciences)**
   - Regulated medical device and biotech teams must maintain an audit-ready Design History File (DHF) under FDA 21 CFR Part 820, ISO 13485, and ISO 14971 FMEA risk management.
   - Spreadsheets drift out of sync with Jira and Confluence — one unsigned high-RPN hazard or missing verification link stalls FDA 510(k) clearance for months.
2. **0:25–1:15 — RegPulse DHF & Audit Command Center (`jira:projectPage`)**
   - Live Jira project showing our **Smart Insulin Infusion Pump v2.4** dataset (seeded in 1 click via **Seed ISO 13485 Demo**).
   - Audit Readiness Gauge (`62% — AUDIT GATE BLOCKED`), Traceability Coverage (`67%`), Critical/High FMEA counters, and clickable **5×5 ISO 14971 Risk Matrix Heatmap**.
   - Filtering the **DHF Traceability Matrix** (`User Needs → Design Inputs → Design Outputs → Hazards → Verification → CAPA`) and inspecting open compliance gaps (`PUMP-5` Critical RPN 80 unsigned & missing verification; `PUMP-7` open CAPA).
3. **1:15–1:55 — Live ISO 14971 FMEA & 21 CFR Part 11 Sign-Off (`jira:issuePanel`)**
   - Open `PUMP-5` in Jira → expand **RegPulse FMEA & Sign-Off** panel.
   - Adjust Severity / Occurrence / Detectability to compute live RPN, save mitigation controls to Forge KVS Storage, and record a **21 CFR Part 11 Electronic Sign-Off** generating an immutable SHA-256 integrity digest + automatic Jira audit comment.
4. **1:55–2:35 — Rovo Regulatory Auditor (`rovo:agent`) + Atlassian MCP (`rovo:mcp`) + Confluence Report**
   - Demonstrate **RegPulse Regulatory Auditor** calling live Forge Actions (`get-project-readiness`, `assess-issue-fmea`, `log-audit-signoff`, `create-capa-issue`).
   - Show the **Rovo Agent & MCP Tools** tab + `SKILL.md` exposing all 4 live Forge tools over **`rovo:mcp`** (`tag: regpulse`) for third-party AI coding agents (Claude Code, Cursor, Antigravity).
   - Click **Publish to Confluence** to generate a formatted FDA/ISO Audit Report page directly in Confluence, and **Export CSV** for auditor handoff.
5. **2:35–2:55 — Closing**
   - Built natively on Atlassian Forge (`nodejs22.x`, Custom UI, Forge KVS, Jira & Confluence REST APIs, `rovo:agent`, `rovo:mcp`).
   - Ready to install on any Jira/Confluence site with 1-click demo seeding.
