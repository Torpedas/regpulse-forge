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
        "image": "preview-dashboard.png",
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
        "id": "02_gaps",
        "image": "preview-gaps.png",
        "fallback": "preview-dashboard.png",
        "title": "Live DHF Command Center, 5x5 Risk Matrix & Automated Gap Detection",
        "text": (
            "Inside any Jira project, RegPulse runs as a full Project Page. With one click on Seed ISO 13485 Demo, "
            "reviewers can populate a realistic Smart Insulin Infusion Pump Design History File with linked "
            "User Needs, Design Inputs, Design Outputs, Hazards, Verification Protocols, and CAPA tickets. "
            "RegPulse scans every real Jira issue to compute a weighted Audit Readiness Score, Traceability Coverage, "
            "and a clickable five-by-five ISO 14971 Risk Matrix heatmap. Here on the Audit Gaps tab, RegPulse immediately "
            "flags critical unsigned hazards and missing verification links, with one-click linked CAPA creation."
        ),
    },
    {
        "id": "03_issue_fmea",
        "image": "preview-issue-panel.png",
        "fallback": "preview-issue-panel.png",
        "title": "In-Issue FMEA Scoring & 21 CFR Part 11 Electronic Sign-Off",
        "text": (
            "Opening any Jira issue reveals the embedded RegPulse FMEA and Part 11 panel. "
            "Engineers classify the DHF artifact type, adjust Severity, Occurrence, and Detectability ratings to compute "
            "a live Risk Priority Number up to 125, and persist mitigation controls directly in Forge KVS Storage. "
            "When QA verifies the mitigation, recording a 21 CFR Part 11 electronic sign-off generates a deterministic "
            "SHA-256 integrity digest bound to the reviewer's Atlassian account and automatically posts an immutable audit comment on the issue."
        ),
    },
    {
        "id": "04_signoffs",
        "image": "preview-signoffs.png",
        "fallback": "preview-dashboard.png",
        "title": "21 CFR Part 11 Audit Trail Ledger & Confluence Export",
        "text": (
            "Every electronic signature is tracked in the tamper-evident Part 11 Ledger with signature ID, RPN snapshot, "
            "UTC timestamp, and SHA-256 hash. When it is time for a regulatory review, clicking Publish to Confluence "
            "creates a formatted Design History File Audit Report page directly in Confluence via REST API v2, "
            "or exports an auditor-ready CSV matrix in a single click."
        ),
    },
    {
        "id": "05_rovo_mcp",
        "image": "preview-rovo-mcp.png",
        "fallback": "preview-dashboard.png",
        "title": "Rovo Quality Copilot & Atlassian MCP Server (rovo:mcp)",
        "text": (
            "RegPulse is built for AI-assisted engineering workflows too. Four live Forge actions — "
            "get-project-readiness, assess-issue-fmea, log-audit-signoff, and create-capa-issue — power both our "
            "native Rovo Quality Copilot agent and the official Atlassian rovo:mcp server module with an open-source SKILL.md. "
            "External coding agents like Claude Code and Cursor can run pre-merge regulatory readiness gates and open linked CAPA tickets automatically. "
            "RegPulse v2.0 runs 100 percent on Atlassian Forge with Runs on Atlassian eligibility — install it today using our Forge share link. Thanks for watching!"
        ),
    },
]


async def synth_edge(text: str, out_path: Path):
    comm = edge_tts.Communicate(text, VOICE, rate="+3%")
    await comm.save(str(out_path))


def synth_sapi(text: str, out_wav: Path):
    safe = text.replace("'", "''")
    ps = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$en = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1; "
        "if ($en) { $s.SelectVoice($en.VoiceInfo.Name) }; "
        "$s.Rate = 1; "
        f"$s.SetOutputToWaveFile('{str(out_wav)}'); "
        f"$s.Speak('{safe}'); "
        "$s.Dispose()"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True)


def synth_all() -> dict[str, Path]:
    audio_map: dict[str, Path] = {}
    use_edge = True
    for s in SCENES:
        if use_edge:
            mp3 = WORK / f"{s['id']}.mp3"
            try:
                asyncio.run(synth_edge(s["text"], mp3))
                audio_map[s["id"]] = mp3
                continue
            except Exception as exc:
                print(f"edge_tts unavailable ({exc}), falling back to Windows SAPI English voice...")
                use_edge = False
        wav = WORK / f"{s['id']}.wav"
        synth_sapi(s["text"], wav)
        audio_map[s["id"]] = wav
    return audio_map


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
    audio_map = synth_all()
    clips = []
    for s in SCENES:
        img = DOCS / s["image"]
        if not img.exists():
            img = DOCS / s["fallback"]
        audio_file = audio_map[s["id"]]
        dur = probe_duration(audio_file) + 0.6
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
                str(audio_file),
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
