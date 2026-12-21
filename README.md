# Verbatim Arena: the fact-checker that can't make things up

[![CI](https://github.com/Shravani07-tech/Verbatim-arena-/actions/workflows/ci.yml/badge.svg)](https://github.com/Shravani07-tech/Verbatim-arena-/actions/workflows/ci.yml)

> **Other AI fact-checkers can invent their evidence. VerbatimAI can't.**

VerbatimAI fact-checks live conversations: lectures, debates, meetings, podcasts. An LLM may *propose* a
verdict, but it must back it with a sentence copied from a retrieved web source. Deterministic code, the
**Verbatim Gate**, then checks that the sentence really exists in that source, that its numbers match the
claim, and that it is about the claim's subject. If any check fails, the verdict is downgraded to
`UNVERIFIABLE`. The gate can never upgrade a verdict, and the evidence on screen is always the source's own
text, located by code.

**Measured:** on 40 labeled claims, a plain LLM fact-checker put evidence on screen that isn't in its source
5.7% of the time with `gpt-oss-120b` and 14.7% with `gpt-oss-20b`. With the Verbatim Gate: 0% for both.

> The VerbatimAI concept was prototyped in an earlier project. This repository is a ground-up rebuild with a
> new architecture, written entirely during Code Olympics Winter 2026.

**Ways in:** paste a transcript · upload audio · record · **listen live** (claims checked every 10 seconds while
you talk) · **paste a link** (news article, or a YouTube video via its captions) · watch two AIs debate. Every
report has a share link with a preview card.

**Live link:** [Live App](https://verbatim-arena-ten.vercel.app/)· Deployment guide (Vercel + Neon, free): [`docs/DEPLOY.md`](docs/DEPLOY.md)

---

## Discipline: Endurance

A complete system of five components that work together and start with one command:

| # | Component | Tech | What it does |
|---|-----------|------|--------------|
| 1 | Web UI | Next.js 16, Tailwind 4, EventSource | Paste / upload / record / live mic / link input, live claim feed over SSE, evidence view with the quote highlighted inside its source and corroborating sites, printable and shareable report with an Open Graph preview |
| 2 | API service | Next.js route handlers (TypeScript), `after()` background jobs | Sessions, uploads, live audio chunks, links, SSE stream with replay, starts the pipeline |
| 3 | Pipeline | TypeScript modules | Transcribe → extract claims → cache → retrieve → judge → **gate** |
| 4 | Storage + cache | Postgres (Neon) or in-memory | Sessions, segments, claims, sources, verdicts with every check result, events; verified claims reused |
| 5 | Eval harness | TypeScript CLI (`tsx`) | 40 labeled claims, three-mode ablation, `eval/results.md` |

External services: an LLM for claim extraction and judging, through **OpenRouter** first and **NVIDIA NIM** when
OpenRouter's quota runs out (models set in `.env`; the client falls back across models and providers), and
**Tavily** for web search with raw page text. Speech-to-text is optional: any Whisper-style
`/audio/transcriptions` endpoint set with `STT_*` in `.env`. Without it, audio upload, recording and live listening
are switched off with a clear message, and pasted text and links still work.

## Architecture

```
┌──────────────────────────── WEB (Next.js) ────────────────────────────┐
│ Paste | Upload | Record | Live mic | Link · Claim feed · Evidence     │
└──────────────┬─────────────────────────────────────▲──────────────────┘
               │ REST (create session, upload)       │ SSE (replay via Last-Event-ID)
               ▼                                     │
┌─────────────────────── API (Next.js app/api) ──────┴──────────────────┐
│  PIPELINE (one background job per session, 3 claim checks at once)    │
│  ① Ingest (text, audio, 10 s live chunks, article, YouTube captions)  │
│  ─► ② Speech-to-text (optional) ─► ③ Extract claims (LLM) ─► ④ Cache  │
│  ⑤ Retrieve (Tavily, most credible site first) ─► ⑥ Judge (LLM)      │
│  ─► ⑦ VERBATIM GATE (plain code) + corroboration ─► ⑧ Persist + emit  │
└──────────────┬────────────────────────────────────────────────────────┘
               ▼
   Postgres / memory: sessions · segments · claims · sources · verdicts · events · cache
   Eval harness: eval/claims.jsonl → baseline vs gated → eval/results.md
```

## The Verbatim Gate

[`web/lib/server/gate.ts`](web/lib/server/gate.ts), plain deterministic code with no LLM calls.

1. **Existence.** The quote must be in the cited source: an exact match after normalizing case, unicode
   quotes/dashes and whitespace; then a punctuation-insensitive match; then a fuzzy match (≥ 95), allowed only if
   the matched span has *exactly* the same digits and the same number of negation words. Matches must start and
   end on word boundaries ("possible" never matches inside "impossible"). The UI shows the source's own text at
   the located span, never the model's version.
2. **Entity anchor.** At least one named thing from the claim (person, place, organization, acronym) must appear
   in the evidence, the source title, or the sentence just before or after the quote in the source itself
   ("Chandrayaan-3 launched in July. Its lander Vikram touched down…"). Acronyms match case-sensitively.
3. **Numbers.** Each number in the claim is checked on its own: percentages, years, fiscal years (FY24,
   2023-24), money, million/billion, lakh/crore, with rounding tolerance at the claim's own precision. Units are
   converted first (km/m/ft, km/s and m/s, km/h and mph, kg/g/tonnes, °C/°F), and a length never matches a speed.
4. **Event.** If the claim names an event ("built") and the quote names only a different one ("fell"), a
   SUPPORTED verdict becomes UNVERIFIABLE even when the year matches.

After the gate, two things are added that never change a verdict:

- **Source type.** Sources are ranked official → research → news → reference → other from the web address alone,
  so the judge reads the most credible page first, and the evidence shows a tag ("Official source").
- **Corroboration.** Code scans the *other* retrieved sites for a sentence that passes the same subject, number
  and event checks, and shows up to 3 as "Also found on N other sites". No extra AI calls.

Decision table (fixed precedence: existence → entity → numbers):

| Model verdict | Numbers | Subject | Final |
|---|---|---|---|
| SUPPORTED | match or n/a | pass | SUPPORTED (UNVERIFIABLE if the quote describes a different event) |
| SUPPORTED | mismatch | any | UNVERIFIABLE: numbers disagree |
| SUPPORTED | absent | any | UNVERIFIABLE: figure not in quote |
| CONTRADICTED | mismatch or n/a | pass | CONTRADICTED |
| CONTRADICTED | match | pass | UNVERIFIABLE: quote agrees with the claim's numbers, **unless** the quote also states a different figure of the same kind or contains a negation (then CONTRADICTED, meaning LLM-judged) |
| CONTRADICTED | absent | pass | CONTRADICTED (meaning LLM-judged) |
| any | any | fail | UNVERIFIABLE: quote isn't about the claim's subject |

### What the gate guarantees, and what it doesn't

| Property | How it's enforced |
|---|---|
| Cited evidence exists in the source | **Guaranteed in code** (existence check; displayed text is cut from the source) |
| Numbers in the claim match the evidence | Checked in code (number check) |
| Evidence is about the claim's subject | Checked in code, approximately (entity anchor) |
| Evidence actually supports or contradicts the claim's meaning | LLM-judged, measured by accuracy on the benchmark |
| The source itself is trustworthy | Not checked. The site type is labelled and used for ordering, as a hint only |

## Benchmark

40 hand-labeled claims: 15 true, 15 false, 5 traps (right subject, wrong year or event), 5 unverifiable; 21
contain numbers. One web search and one judge call per claim (`openai/gpt-oss-120b`), then scored three ways on
the **same sources and the same judge output**. Run with `make eval`.

> **Provider note.** These runs were judged by `gpt-oss-120b` and `gpt-oss-20b` served by Groq, the app's
> original provider. The app now uses OpenRouter and NVIDIA NIM with different default models, which have **not
> been benchmarked yet**. The gate is the same code whichever model judges, so the made-up-evidence guarantee
> holds; accuracy and abstention may differ. Measure a new judge with
> `npm run eval -- --provider nvidia --model <model>` (from `web/`). The saved judgments re-score with no API calls.

| Mode | Made-up evidence on screen | Accuracy (answered) | Abstention | Overall accuracy | Answered |
|---|---|---|---|---|---|
| A. Baseline: judge output shown as-is | **5.7%** (2 of 35) | 97.1% | 12.5% | 95.0% | 35/40 |
| B. + Existence check | **0%** | 97.1% | 12.5% | 95.0% | 35/40 |
| C. VerbatimAI, full gate | **0%** | 97.1% | 12.5% | 95.0% | 35/40 |

Median latency per claim in this run: ~16 s on Groq's free tier (mostly rate-limit waits; about 2 s when not throttled). The
gate itself takes milliseconds.

**What this run shows, stated plainly:**

- **The gate removed every quote that wasn't really in its source, at no cost in accuracy.** The baseline
  displayed 2 quotes that are not in the cited page. In this run both were *near*-verbatim (the model added
  markdown `**bold**` marks in one and changed punctuation in the other), not invented sentences. The gate located
  the real sentence in both cases and showed the source's own text instead. An outright invented quote, stitched
  from fragments with "…", did occur during live testing ("Humans only use 10% of their brains"), where the gate
  rejected it and the UI shows the rejected quote struck through.
- **The relevance checks did not change any verdict in the final run.** The judge model handled the trap claims
  itself (it abstained on one and correctly contradicted the others). The number and entity checks are a safety
  net for weaker models or harder transcripts; this benchmark does not show them improving accuracy.
- **Run 1 (before the fix described in "Fixes to the original spec" #11)** scored the full gate at 86.7% overall
  accuracy with 20% abstention versus the baseline's 96.7%: the spec's decision-table row discarded 3 correct
  denials. That run also lost 10 claims to rate limits. Its full output is kept in
  [`eval/results_run1_before_fix.md`](eval/results_run1_before_fix.md).

#### Same benchmark, smaller judge (`gpt-oss-20b`)

Weaker models are where a gate should matter most, so the same 40 claims were run with `openai/gpt-oss-20b` as the
judge (same cached search results, no model fallback, nothing tuned afterwards).

| Mode | Made-up evidence on screen | Accuracy (answered) | Abstention | Overall accuracy | Answered |
|---|---|---|---|---|---|
| A. Baseline | **14.7%** (5 of 34) | 100% | 15.0% | 97.5% | 34/40 |
| B. + Existence check | **0%** | 100% | 15.0% | 97.5% | 34/40 |
| C. VerbatimAI, full gate | **0%** | 100% | 20.0% | 92.5% | 32/40 |

- The smaller model put a quote that isn't in its source on screen **one answer in seven**. The existence check
  replaced every one with the source's real sentence or rejected it, and lost no accuracy.
- The full gate's relevance checks cost 2 correct answers here, both cautious calls on quotes that don't settle
  the claim directly (a population table with no year; "after a failed attempt in 2019, India landed…").
- **Rules changed after this run, reported openly.** The first scoring cost 3 answers (90.0% overall); the third
  was light speed given in m/s against a claim in km/s. We then added unit conversion (failure 6 below) and
  re-scored the *same cached* judgments, so no answer was re-asked: 90.0% → 92.5%. Because this rule was written
  after seeing the result, treat that gain as a fixed bug, not as fresh evidence. The 120b results did not change.
  The first scoring is kept in [`eval/results_gpt-oss-20b_gate_v1_before_units.md`](eval/results_gpt-oss-20b_gate_v1_before_units.md).

Full per-claim results: [`eval/results.md`](eval/results.md) (120b) and
[`eval/results_gpt-oss-20b.md`](eval/results_gpt-oss-20b.md) (20b). Reproduce with
`npm run eval -- --model openai/gpt-oss-20b` (from `web/`).

### Where VerbatimAI fails

1. **"India's GDP grew 8.2% in FY22" (trap): abstained instead of CONTRADICTED.** The sources gave FY22 growth
   of 8.7%, but the judge would not commit. A safe failure (no wrong answer), but a missed contradiction. *Fix:*
   let code compare the figures: when the claim's number mismatches a same-subject figure for the same year,
   propose CONTRADICTED from code and let the judge confirm.
2. **"There are exactly 4,217 public libraries in Maharashtra": labelled UNVERIFIABLE, system said CONTRADICTED**
   citing a source that gives 12,191. Arguably our label was wrong: a published figure does contradict the claim.
   We kept the label as written before the run rather than change it afterwards.
3. **A relation trap the number check cannot catch.** "The Berlin Wall was built in 1989" only passes because
   the quote also says 1961. A quote that mentioned 1989 alone (when it *fell*) would pass the number check, and
   the verdict would rest on the LLM's reading. *Fixed after the run:* the event check above (built vs fell).
4. **Spec rule failure, found and fixed:** "CONTRADICTED + numbers match → UNVERIFIABLE" discarded 3 correct
   denials in run 1 (see above).
5. **Rate limits are the real operational failure:** on free tiers, 10 of 40 claims failed in run 1 and were
   reported as errors, never as guessed verdicts. The client now falls back across models when a daily quota
   runs out. *Further fix:* a second provider (for example NVIDIA NIM).
6. **No unit conversion in the number check (20b run).** "299,792 kilometres per second" against a quote saying
   "299,792,458 m/s" read as a mismatch, so a correct SUPPORTED became UNVERIFIABLE. Safe, but wrong. *Fixed after
   the run:* units are converted before comparing (see the 20b note above).

**Honesty notes.** Numbers are reported exactly as the run produced them. Gate thresholds (95 fuzzy, 25-char
minimum quote, 1% number tolerance) were fixed in Phase 1, *before* the benchmark claims were written, and were
not tuned on them. The benchmark is small (40 claims) and the claims were written by the team, so treat it as a
sanity check of the mechanism, not a leaderboard number. Search results change over time; `eval/cache/`
(git-ignored, it holds third-party page text) makes local reruns reproducible.

## Setup

**One command (Docker):**

```bash
cp .env.example .env      # add OPENROUTER_API_KEY and/or NVIDIA_API_KEY, and TAVILY_API_KEY
make up                   # or: docker compose up --build
```

Open http://localhost:3000. The API is part of the same app, under http://localhost:3000/api (`/api/health` shows
whether keys are configured, never the keys themselves). Without keys the app starts and shows a clear "add API keys" message; there is no
demo or fake data anywhere.

**Without Docker** (Node 20+): one process serves the UI and the API.

```bash
cd web && npm install && npm run dev     # reads ../.env
```

Without `DATABASE_URL` the data is kept in memory and is gone on restart. Set it to a Postgres connection string
(Neon on Vercel) to keep it; the tables are created on first use. Deploying: [`docs/DEPLOY.md`](docs/DEPLOY.md).

Check one claim from the terminal: `cd web && npm run check -- "India's GDP grew 8.2% in FY24"`.

**Tests and eval:**

```bash
make test        # 833 vitest tests; all external APIs are faked, the Postgres store runs on PGlite
make typecheck   # tsc, as CI runs it
make eval        # npm run eval  (add -- --fresh to re-query the APIs, -- --check to compare with the published results)
```

## Technical decisions

- **Why a code gate?** An LLM that writes both the verdict and the evidence can invent both. Splitting them
  turns "did the model hallucinate the citation?" into a string search, which is cheap and certain. The model
  keeps the part only it can do: reading meaning.
- **Why show the source's span instead of the model's quote?** Even a 95% fuzzy match could differ by a word.
  Cutting the displayed evidence out of the source by offsets makes made-up evidence impossible on screen.
- **Why abstain?** `UNVERIFIABLE` is an honest answer. The benchmark reports abstention and overall accuracy
  next to answered accuracy, so the system can't win by abstaining on everything.
- **Why a safer cache than the spec?** `token_set_ratio` scores "X is Y" vs "X is not Y" at 100 (subset match)
  and "8.2%" vs "7.2%" around 96. A cache hit here also needs identical numbers and negations.
- **Why SSE over WebSockets?** Traffic is one-way (server → browser), SSE reconnects automatically, and with a
  per-session event log plus `Last-Event-ID` a late or reconnecting tab replays everything it missed.
- **Why Postgres (Neon)?** Vercel functions have no lasting disk and many can run at once, so sessions, verdicts
  and the event log live in a shared database; Neon's free tier connects to Vercel in a few clicks. Without it, an
  in-memory store keeps local runs at zero setup. Both stores pass the same contract tests. The schema stores
  every check result so the UI badges and the benchmark read the same data.
- **Why TypeScript only?** One language and one deploy: the UI and the API are one Next.js app on Vercel. The
  port from Python was checked against the original: the fuzzy matcher reproduces rapidfuzz on 606 cases, and the
  benchmark re-scores to byte-identical `eval/results*.md` and `.json`.
- **Why passages for the judge?** The judge reads the top passages of each page (small prompt, fewer rate-limit
  hits); the gate still checks the quote against the full page text.
- **Model choice.** The spec named `llama-3.3-70b-versatile` on Groq, which Groq has retired. The benchmark used
  `openai/gpt-oss-120b` on Groq. The app now defaults to free models on OpenRouter (`OPENROUTER_MODELS`) with NVIDIA
  NIM as fallback (`NVIDIA_MODELS`), so it keeps working after one provider's daily quota runs out.

## Fixes to the original spec

Found while analysing the build spec, before and during the build:

1. "0% made-up evidence by construction" was false with a plain fuzzy match; fixed with digit/negation guards and
   by displaying source text cut by offsets.
2. Highlight offsets were computed on normalized text but drawn on raw text; fixed with an index map.
3. Judge saw only the first 4k characters while the gate checked 20k; fixed with passage selection.
4. The fuzzy cache could return the opposite verdict for a negated or re-numbered claim; fixed.
5. Entity check ignored sentence-initial names ("India's GDP…"); fixed. Units like "Celsius" are not subjects.
6. Number check was all-or-nothing; now per number, with FY and range parsing.
7. Decision table had no precedence; now fixed and fully tested.
8. A single in-memory queue per session lost events for late subscribers; replaced with a replayable event log.
9. The eval measured made-up evidence with the gate itself; it now uses an independent strict checker.
10. Exact substring matches could start or end inside a word; now require word boundaries.
11. **Found by the benchmark:** the spec's rule "CONTRADICTED + numbers match → UNVERIFIABLE" threw out correct
    denials that repeat the claimed figure ("built in 1961 … fell in 1989", "no evidence we use only 10%"). It
    caused 3 of the 4 misses in run 1. Such quotes now stay CONTRADICTED when they also state a different figure
    or negate. This change was made *after* seeing benchmark results, so both runs are reported below.

## Known limitations

- Paywalled or JavaScript-only pages return little text, so the claim is often `UNVERIFIABLE`.
- Speaker labels come from `Name:` prefixes in pasted text; audio has no diarization.
- Free AI tiers have small daily limits. The client tries every model on OpenRouter, then every model on NVIDIA NIM,
  skipping any that report a used-up quota (HTTP 429 or 402), and waits on per-minute limits. Heavy use can still
  end in honest ERRORs, never guessed verdicts.
- Models without a strict JSON mode are asked again in plain text, and their reply is parsed after removing
  reasoning tags and code fences.
- Speech-to-text needs a separate Whisper-style service; neither OpenRouter nor NVIDIA NIM provides one here.
- The entity check is approximate (capitalization heuristics), and a quote can pass every code check yet still
  not mean what the model says it means; that last step is LLM-judged and measured, not guaranteed.
- Numbers written as words ("three moons") are not parsed.
- Links: only the first ~3,000 characters of an article and at most 12 factual claims are checked, to stay inside
  the free AI quota. YouTube captions are fetched from YouTube directly, which some cloud hosts block; then the
  message says so and uploading the audio works instead.
- Live listening sends a complete audio file every 10 seconds, so a sentence cut at a boundary can be split in two.
- Source-type tags come from the web address only (for example `.gov` → Official). They are a hint, not a
  judgement of any page.

## Future scope

Honesty leaderboard of LLMs via Arena · speaker diarization for audio · a claim firewall SDK that gates any agent's factual statements · browser
overlay for YouTube/Meet · recomputing number claims from official datasets · speaker self-consistency checks.

## AI usage

- **Coding assistant:** Claude Code (Anthropic) analysed the build spec, proposed the fixes above, and wrote code
  and tests phase by phase under the team's direction. The team reviewed every module and can explain it.
- **Runtime AI:** an LLM on OpenRouter or NVIDIA NIM (claim extraction, judging) and, if configured, a Whisper-style
  speech-to-text service. Neither is trusted for evidence: the gate checks every quote in plain code.
- **Benchmark labels** were written and checked by the team.

## Repository layout

```
web/app/                   pages (/, /arena, /session/[id], /session/[id]/report) and the API (app/api)
web/app/api/               route handlers: sessions, transcript, audio, live, link, arena, SSE events, health
web/lib/server/            ingest, extract, cache, retrieve, judge, gate, numbers, entity, eventCheck,
                           credibility, fuzz, run, arena
web/lib/server/clients/    OpenRouter/NVIDIA chat, optional speech-to-text, Tavily; bounded retries
web/lib/server/store/      Postgres (Neon) and in-memory stores, one interface; replayable event log
web/scripts/check.ts       check one claim from the terminal
web/test/                  vitest suite (fakes only, no network)
eval/                      claims.jsonl, run.ts, results.md
```
