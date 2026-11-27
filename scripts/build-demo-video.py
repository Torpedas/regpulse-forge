import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
WORK = DOCS / "video_build"
WORK.mkdir(parents=True, exist_ok=True)
OUT_MP4 = DOCS / "regpulse-codegeist2026-demo.mp4"

VOICE = "en-US-GuyNeural"

SCENES = [
    {
        "id": "01_intro",
        "image": "live-dashboard.png",
        "fallback": "preview-dashboard.png",
        "title": "RegPulse — FDA 21 CFR Part 820 & ISO 13485 Copilot for Jira",
        "text": (
            "Welcome to RegPulse, an Atlassian Forge app built for Codegeist 2026 in the Specialized Industries "
            "and Atlassian MCP tracks. Medical device and biotech engineering teams must maintain a complete "
            "Design History File and ISO 14971 risk analysis for FDA 510k clearance. When traceability lives in "
            "disconnected spreadsheets, a single unsigned hazard or missing verification test can stall a product launch for months. "
            "RegPulse brings live regulatory design control directly inside Jira, Confluence, Rovo, and Atlassian MCP."
        ),
    },
    {
        "id": "02_dashboard",
        "image": "live-dashboard.png",
        "fallback": "preview-dashboard.png",
        "title": "Live DHF Command Center & 5x5 ISO 14971 Risk Heatmap",
        "text": (
            "Here is RegPulse running live as a Jira Project Page. With one click on Seed ISO 13485 Demo, "
            "reviewers can populate a realistic Smart Insulin Infusion Pump Design History File with linked "
            "User Needs, Design Inputs, Design Outputs, Hazards, Verification Protocols, and CAPA tickets. "
            "RegPulse scans every real Jira issue and computes a weighted Audit Readiness Score, Traceability Coverage, "
            "and an interactive five-by-five ISO 14971 Risk Matrix heatmap where teams can click any cell to drill into high-RPN hazards."
        ),
    },
    {
        "id": "03_issue_fmea",
        "image": "live-issue-panel.png",
        "fallback": "preview-issue-panel.png",
        "title": "In-Issue FMEA Scoring & 21 CFR Part 11 Electronic Sign-Off",
        "text": (
            "Opening any Jira issue reveals the embedded RegPulse FMEA and Part 11 panel. "
            "Engineers classify the DHF artifact type, adjust Severity, Occurrence, and Detectability ratings to compute "
            "a live Risk Priority Number up to 125, and persist mitigation controls in Forge KVS Storage. "
            "When QA verifies the mitigation, recording a 21 CFR Part 11 electronic sign-off generates a deterministic "
            "SHA-256 integrity digest bound to the reviewer's Atlassian account and automatically posts an immutable audit comment on the issue."
        ),
    },
    {
        "id": "04_rovo_mcp",
        "image": "live-rovo-mcp.png",
        "fallback": "preview-dashboard.png",
        "title": "Rovo Regulatory Auditor, Atlassian MCP (rovo:mcp) & Confluence Export",
        "text": (
            "RegPulse is also built for AI-assisted engineering workflows. Four live Forge actions — "
            "get-project-readiness, assess-issue-fmea, log-audit-signoff, and create-capa-issue — are exposed "
            "through the official Atlassian rovo:mcp server module with an open-source SKILL.md, enabling Rovo Studio "
            "and third-party coding agents like Claude Code and Cursor to run pre-merge regulatory gates and open linked CAPA tickets automatically. "
            "Finally, clicking Publish to Confluence generates a formatted Design History File Audit Report page via Confluence REST API v2, "
            "or exports audit-ready CSV in one click."
        ),
    },
    {
        "id": "05_outro",
        "image": "live-confluence.png",
        "fallback": "preview-dashboard.png",
        "title": "Built Natively on Atlassian Forge — Ready to Install",
        "text": (
            "RegPulse runs 100 percent on Atlassian Forge with Node 22, Custom UI, Forge KVS Storage, Jira and Confluence REST APIs, "
            "and Atlassian MCP. Install it on any Jira site using our Forge share link, click Seed ISO 13485 Demo, "
            "and turn every sprint into an audit-ready Design History File. Thanks for watching!"
        ),
    },
]


async def synth_all():
    for s in SCENES:
        mp3 = WORK / f"{s['id']}.mp3"
        comm = edge_tts.Communicate(s["text"], VOICE, rate="+3%")
        await comm.save(str(mp3))


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    return float(json.loads(out)["format"]["duration"])


def build_video():
    asyncio.run(synth_all())
    clips = []
    for s in SCENES:
        img = DOCS / s["image"]
        if not img.exists():
            img = DOCS / s["fallback"]
        mp3 = WORK / f"{s['id']}.mp3"
        dur = probe_duration(mp3) + 0.6
        clip = WORK / f"{s['id']}.mp4"

        vf = (
            "scale=1920:1080:force_original_aspect_ratio=decrease,"
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#060911,"
            "format=yuv420p"
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loop",
                "1",
                "-i",
                str(img),
                "-i",
                str(mp3),
                "-c:v",
                "libx264",
                "-tune",
                "stillimage",
                "-r",
                "30",
                "-t",
                f"{dur:.2f}",
                "-vf",
                vf,
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-shortest",
                str(clip),
            ],
            check=True,
        )
        clips.append(clip)

    concat_txt = WORK / "concat.txt"
    concat_txt.write_text(
        "\n".join(f"file '{c.as_posix()}'" for c in clips),
        encoding="utf-8",
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-c",
            "copy",
            str(OUT_MP4),
        ],
        check=True,
    )
    total = probe_duration(OUT_MP4)
    print(f"SUCCESS: {OUT_MP4} ({OUT_MP4.stat().st_size} bytes, {total:.1f}s)")


if __name__ == "__main__":
    build_video()
