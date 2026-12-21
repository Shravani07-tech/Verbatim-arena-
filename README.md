# Verbatim Arena — the fact-checker that can't make things up

[![CI](https://github.com/Shravani07-tech/Verbatim-arena-/actions/workflows/ci.yml/badge.svg)](https://github.com/Shravani07-tech/Verbatim-arena-/actions/workflows/ci.yml)

> **Other AI fact-checkers can invent their evidence. VerbatimAI can't.**

VerbatimAI fact-checks live conversations (lectures, debates, meetings, podcasts).
An LLM may *propose* a verdict, but it must back it with a sentence copied from a
retrieved source. Deterministic code, the **Verbatim Gate**, then checks that the
sentence really exists in that source, that its numbers match the claim, and that it
is about the claim's subject. If any check fails, the verdict is downgraded to
`UNVERIFIABLE`. The gate can never upgrade a verdict.

**Discipline:** Code Olympics Winter Championship 2026 — **Endurance** track.

> The VerbatimAI concept was prototyped in an earlier project. This repository is a
> ground-up rebuild with a new architecture, written entirely during Code Olympics
> Winter 2026.

## Status

🚧 Under construction during the event. Sections below are filled in as each phase lands.

## Components

| # | Component | Tech |
|---|-----------|------|
| 1 | Web UI | Next.js + Tailwind |
| 2 | API service | Python, FastAPI, uvicorn, SSE |
| 3 | Pipeline | transcribe → extract → cache → retrieve → judge → **gate** |
| 4 | Storage and cache | SQLite |
| 5 | Eval harness | Python CLI, three-mode ablation |

## Setup

```bash
cp .env.example .env   # add GROQ_API_KEY and TAVILY_API_KEY
make up
```

## AI usage

Coding assistance: Claude Code (Anthropic) helped write code and tests under the
team's direction. Every module was reviewed by the team, who can explain it.
Runtime AI: Groq (Whisper for transcription, an LLM for claim extraction and judging).
