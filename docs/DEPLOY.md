# Deployment guide

This guide puts Verbatim Arena online for free on **Vercel**, in about 20 minutes. It is written for a teammate
who has not worked on the code. Follow the sections in order.

The whole project is one Next.js app in `web/`, written in TypeScript. It serves both the pages and the API
(`web/app/api`), so there is one deployment and no separate server.

| Part | Where | Why |
|---|---|---|
| Web app + API (Next.js) | **Vercel**, Hobby plan (free) | Built for Next.js; redeploys on every push to GitHub |
| Database (Postgres) | **Neon**, free plan, added from Vercel's **Storage** tab | Vercel functions keep nothing between requests, so sessions, verdicts and live updates are stored here |

```
Browser ──► Vercel (pages + /api) ──► Neon Postgres (sessions, verdicts, live-update events)
                     │
                     └──► OpenRouter / NVIDIA NIM (AI), Tavily (search), optional speech-to-text
```

**Free-tier limits to know.**
- Each request, including the background check it starts, can run for at most 300 seconds. A very long
  transcript may stop with a clear error after 5 minutes.
- Uploads to a Vercel function are capped at **4.5 MB**. Bigger audio files are refused by Vercel. Short clips,
  recordings and live listening (a small file every 10 seconds) are fine.
- Neon's free database is small, but far more than a demo needs.

---

## 0. Before you start

**Accounts (all free):**
- GitHub: you're already a collaborator on `Shravani07-tech/Verbatim-arena-`.
- Vercel: at vercel.com, sign up **with GitHub**.
- Neon: nothing to do in advance. Vercel creates it for you in step 2.

**API keys.** Get them from Shravani, or create your own. Keys only ever go into the Vercel dashboard (or a
local `.env`, which git ignores). Never put a key in a commit, an issue, or a chat message.

| Variable | Needed? | Where to get it |
|---|---|---|
| `OPENROUTER_API_KEY` | At least one of these two | https://openrouter.ai/keys |
| `NVIDIA_API_KEY` | (both is better: the app switches to NVIDIA when OpenRouter's quota runs out) | https://build.nvidia.com |
| `TAVILY_API_KEY` | Yes | https://app.tavily.com |
| `DATABASE_URL` | Yes on Vercel | Set for you when you connect Neon (step 2) |
| `STT_BASE_URL`, `STT_API_KEY`, `STT_MODEL` | Optional | Any Whisper-style speech-to-text service. Without them, audio upload, recording and live listening are switched off with a clear message. Pasted text and links still work. |

Optional model settings: `OPENROUTER_MODELS` and `NVIDIA_MODELS`, comma-separated, tried in order. The defaults are
in `.env.example`.

---

## 1. Create the Vercel project

### 1.1 Let Vercel see the repository

Vercel can only import a GitHub repository its GitHub app has access to. The repo belongs to Shravani's account,
so **Shravani does this once**:

1. Sign in at vercel.com with GitHub.
2. Start **Add New → Project → Import Git Repository**. When asked, install or configure the Vercel GitHub app
   and give it access to `Verbatim-arena-`. An existing install can be changed later on GitHub under
   **Settings → Applications → Vercel → Configure**.

After that, either:
- **A. Shravani imports the project** and invites the deploying teammate under the project's **Settings →
  Members**. On the Hobby plan, team features are limited, so check what Vercel offers at the time.
- **B. The teammate deploys from their own computer** with the Vercel CLI (section 1.3).

### 1.2 Import (option A)

1. **Add New → Project**, then pick `Shravani07-tech/Verbatim-arena-`.
2. **Root Directory:** `web`. Vercel detects Next.js itself. Leave the build settings as they are.
3. **Environment Variables:** add `OPENROUTER_API_KEY` and/or `NVIDIA_API_KEY`, `TAVILY_API_KEY`, and the
   optional `STT_*` ones, with the exact names from the table.
4. Click **Deploy**. When it finishes you get a URL like `https://verbatim-arena-xxxx.vercel.app`.

Until the database is connected, data is only kept in memory and sessions break between requests, so do step 2
straight away.

### 1.3 Deploy with the CLI (option B)

```bash
npm i -g vercel
cd web
vercel login
vercel link                                   # create a new project; confirm the current folder (web) as its root
vercel env add OPENROUTER_API_KEY production  # paste the key when asked; repeat for each variable
vercel --prod
```

---

## 2. Connect the database (Neon)

1. Open the project on vercel.com, then the **Storage** tab.
2. **Create Database → Neon (Serverless Postgres)**. Accept the free plan, pick a region close to your users,
   and create it.
3. **Connect** it to the project for all environments. This adds `DATABASE_URL` (and some `POSTGRES_*`
   variables) to the project's Environment Variables. The app reads `DATABASE_URL`, or `POSTGRES_URL` if that is
   all there is.
4. **Deployments → the latest one → ⋯ → Redeploy**, so the new variable takes effect.

The app creates its tables the first time it runs. There is nothing to set up inside Neon.

---

## 3. Final check

Open `https://<your-project>.vercel.app/api/health`. You should see `"status":"ok"` and
`"keys_configured":true`. If `keys_configured` is `false`, a variable name is misspelled or no AI key is set:
fix it under **Settings → Environment Variables**, then redeploy.

Then open the site and run through this list:

- [ ] The home page loads. Under **Check the claims**, a line says which model judges and that Tavily searches.
- [ ] **Paste text → Use a sample debate → Check the claims.** Claims appear within seconds, and verdicts follow.
- [ ] Click a verdict. The evidence panel highlights the quote inside the source.
- [ ] **Open report → Copy share link**. The link opens in a private window. This proves the database works.
- [ ] **Link** tab with a news article works. YouTube links may fail, because YouTube often blocks cloud
      servers. The app then shows a clear message; that is expected, not a bug.
- [ ] Without `STT_*` set, **Upload audio** and **Record** show "speech-to-text isn't set up". That is expected.
- [ ] **Debate arena** runs a 1-round debate.

Then put the Vercel URL in the README's "Live link" line.

**Share-link previews.** Report links show a preview card when pasted into WhatsApp, Slack and similar apps. On
Vercel's own address this works without any setup. With a custom domain, also set `SITE_URL` =
`https://your-domain` and redeploy.

---

## 4. Running it locally (optional, good for testing first)

```bash
cp .env.example .env        # then paste the keys into .env (at the repo root)
cd web && npm ci && npm run dev
```

Open http://localhost:3000; the API is under http://localhost:3000/api. With `DATABASE_URL` empty, data is kept
in memory and is gone when you stop the server. To use the Neon database locally, copy its connection string
from Vercel (**Storage → your database**) into `DATABASE_URL` in `.env`.

With Docker instead: `docker compose up --build`.

---

## 5. Updating after code changes

| What changed | What to do |
|---|---|
| Any code | Nothing. Vercel redeploys on every push to `main` (with the GitHub integration) and builds a preview for every pull request. With the CLI, run `vercel --prod` again. |
| A key or variable | Change it under **Settings → Environment Variables**, then redeploy. |

---

## 6. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `/api/health` shows `keys_configured: false` | A variable name is wrong, or neither `OPENROUTER_API_KEY` nor `NVIDIA_API_KEY` is set. Redeploy after fixing. |
| A session stays on "Checking…", or a report link says it can't be found | `DATABASE_URL` isn't set, so each function kept its own memory. Do step 2 and redeploy. |
| Build fails with "No Next.js version detected" | The project's **Root Directory** isn't `web`. Fix it under **Settings → General**. |
| Audio upload fails with HTTP 413 | The file is over Vercel's 4.5 MB limit. Use a shorter clip, or paste the transcript. |
| Claims end as "Couldn't check" with HTTP 429 or 402 | The free AI quota is used up on every configured model. Add the other provider's key or wait for the daily reset. The app never guesses a verdict. |
| Checks are slow | Free tiers limit requests per minute, and the app waits instead of failing. Normal on free plans. |

---

## 7. For the teammate changing the UI

The UI lives in `web/`:
- `app/`: pages (`page.tsx` is home, `arena/`, `session/[id]/`). `app/api/` is the server; UI work doesn't
  need to touch it.
- `components/`: the evidence panel, badges, live session, report, scoreboard.
- `app/globals.css`: colours and fonts, as CSS variables.

Workflow:
1. Run it locally (section 4). One `npm run dev` gives you the pages and the API together.
2. Work on a branch and open a pull request. CI runs the type check, the tests and the build, and with the
   Vercel GitHub integration every pull request also gets its own preview URL.
3. Before pushing, run `npm run typecheck`, `npm test` and `npm run build` in `web/`.
4. Keep these rules. They're the point of the product:
   - The yellow highlight (`mark.hl`) is only for text that code found in the source.
   - Show the source's own words, never the AI's wording, as evidence.
   - Don't hide the "gate overruled the AI" state.
