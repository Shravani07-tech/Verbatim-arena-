# Deployment guide

This guide puts Verbatim Arena online for free, in about 30 minutes. It is written for a teammate who has not
worked on the code. Follow the sections in order.

| Part | Where | Why this host |
|---|---|---|
| API (FastAPI, live updates over SSE, SQLite) | **Hugging Face Spaces**, Docker, free CPU | Keeps a long-running container, which live updates and background checks need |
| Web app (Next.js) | **Vercel**, Hobby plan (free) | Built for Next.js; redeploys on every push to GitHub |

The browser loads the web app from Vercel, and the web app calls the API on Hugging Face directly.

```
Browser ──► Vercel (web app) ──────┐
   │                               │ link previews only
   └──────► Hugging Face Space (API) ──► OpenRouter / NVIDIA NIM (AI), Tavily (search)
```

**Free-tier trade-offs.**
- A Space goes to sleep after a period with no visitors. The first visit after that takes about a minute while it
  wakes up.
- The Space's disk is temporary, so saved checks disappear whenever it restarts or redeploys.
- For judging, `docker compose up` and the demo video are the dependable way to run the app. The live link is a
  bonus.

---

## 0. Before you start

**Accounts (all free):**
- GitHub: you're already a collaborator on `Shravani07-tech/Verbatim-arena-`.
- Hugging Face: sign up at huggingface.co.
- Vercel: at vercel.com, sign up **with GitHub**.

**API keys.** Get them from Shravani, or create your own. Keys only ever go into the hosting dashboards described
below. Never put a key in a commit, an issue, or a chat message.

| Variable | Needed? | Where to get it |
|---|---|---|
| `OPENROUTER_API_KEY` | At least one of these two | https://openrouter.ai/keys |
| `NVIDIA_API_KEY` | (both is better: the app switches to NVIDIA when OpenRouter's quota runs out) | https://build.nvidia.com |
| `TAVILY_API_KEY` | Yes | https://app.tavily.com |
| `STT_BASE_URL`, `STT_API_KEY`, `STT_MODEL` | Optional | Any Whisper-style speech-to-text service. Without them, audio upload, recording and live listening are switched off with a clear message. Pasted text and links still work. |

Optional model settings: `OPENROUTER_MODELS` and `NVIDIA_MODELS`, comma-separated, tried in order. The defaults are
in `.env.example`.

**On your computer:** Git, plus Python 3.12 and Node 22 if you want to run the app locally first (section 4).

---

## 1. API on Hugging Face Spaces

### 1.1 Create the Space

1. On huggingface.co, click your avatar, then **New Space**.
2. Fill in:
   - **Space name:** `verbatim-arena-api`
   - **SDK:** Docker, template **Blank**
   - **Hardware:** CPU basic (free)
   - **Visibility:** **Public**. The web app calls the Space from users' browsers, so a private Space won't work.
3. Click **Create Space**.

### 1.2 Add the keys as secrets

In the Space, go to **Settings → Variables and secrets → New secret**. Add each key from section 0 as a
**secret**, not a variable, so it stays hidden. Use the exact variable names from the table.

### 1.3 Make a Hugging Face access token

Go to **Settings → Access Tokens → Create new token**, choose type **Write**, and copy it. Git asks for it as
the password in the next step. It's a password, so don't share it.

### 1.4 Push the API code to the Space

The Space has its own git repository. Copy just the API into it. Run these from inside your clone of the GitHub
repo, and replace `<hf-user>` with your Hugging Face username.

**Windows (PowerShell):**
```powershell
git clone https://huggingface.co/spaces/<hf-user>/verbatim-arena-api ..\hf-space
Copy-Item deploy\hf-space\Dockerfile, deploy\hf-space\README.md ..\hf-space\ -Force
New-Item -ItemType Directory -Force ..\hf-space\api | Out-Null
Copy-Item api\requirements.txt ..\hf-space\api\ -Force
Copy-Item api\app ..\hf-space\api\ -Recurse -Force
Push-Location ..\hf-space; git add -A; git commit -m "Deploy Verbatim Arena API"; git push; Pop-Location
```

**macOS / Linux:**
```bash
git clone https://huggingface.co/spaces/<hf-user>/verbatim-arena-api ../hf-space
cp deploy/hf-space/Dockerfile deploy/hf-space/README.md ../hf-space/
mkdir -p ../hf-space/api
cp api/requirements.txt ../hf-space/api/
rm -rf ../hf-space/api/app && cp -R api/app ../hf-space/api/
(cd ../hf-space && git add -A && git commit -m "Deploy Verbatim Arena API" && git push)
```

When git asks for a username, give your Hugging Face username. For the password, give the token from 1.3.

### 1.5 Check it

The **Logs** tab of the Space shows the build, which takes 2 to 4 minutes. Then open:

```
https://<hf-user>-verbatim-arena-api.hf.space/health
```

You should see `"status":"ok"` and `"keys_configured":true`. If `keys_configured` is `false`, a secret name is
misspelled, or no AI key is set. Fix it in Settings; the Space restarts on its own.

---

## 2. Web app on Vercel

### 2.1 Let Vercel see the repository

Vercel can only import a GitHub repository its GitHub app has access to. The repo belongs to Shravani's account,
so **Shravani does this once**:

1. Sign in at vercel.com with GitHub.
2. Start **Add New → Project → Import Git Repository**. When asked, install or configure the Vercel GitHub app
   and give it access to `Verbatim-arena-`. An existing install can be changed later on GitHub under
   **Settings → Applications → Vercel → Configure**.

After that, either:
- **A. Shravani imports the project** and invites the deploying teammate under the project's **Settings →
  Members**. On the Hobby plan, team features are limited, so check what Vercel offers at the time.
- **B. The teammate deploys from their own computer** with the Vercel CLI. This needs no GitHub access at all.
  See 2.3.

### 2.2 Import and configure (option A)

1. **Add New → Project**, then pick `Shravani07-tech/Verbatim-arena-`.
2. **Root Directory:** `web`. Vercel detects the Next.js framework itself.
3. **Environment Variables:**

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://<hf-user>-verbatim-arena-api.hf.space` (no slash at the end) |

   This value is built into the page, so **redeploy after you change it**.
4. Click **Deploy**. When it finishes you get a URL like `https://verbatim-arena-xxxx.vercel.app`.

### 2.3 Deploy with the CLI (option B)

```bash
npm i -g vercel
cd web
vercel login
vercel link                      # create a new project, and confirm the current folder (web) as its root
vercel env add NEXT_PUBLIC_API_URL production    # paste https://<hf-user>-verbatim-arena-api.hf.space
vercel --prod
```

### 2.4 Share-link previews (optional)

Report links show a preview card when pasted into WhatsApp, Slack and similar apps. On Vercel's own address
this works without any setup. With a custom domain, also set `SITE_URL` = `https://your-domain` and redeploy.

---

## 3. Final check

Open the Vercel URL and run through this list:

- [ ] The home page loads. Under **Check the claims**, a line says which model judges and that Tavily searches.
      If the page says the checking service isn't reachable, the Space is probably waking up: wait a minute,
      then reload.
- [ ] **Paste text → Use a sample debate → Check the claims.** Claims appear within seconds, and verdicts follow.
- [ ] Click a verdict. The evidence panel highlights the quote inside the source.
- [ ] **Open report → Copy share link**. The link opens in a private window.
- [ ] **Link** tab with a news article works. YouTube links may fail on Hugging Face, because YouTube often
      blocks cloud servers. The app then shows a clear message; that is expected, not a bug.
- [ ] Without `STT_*` set, **Upload audio** and **Record** show "speech-to-text isn't set up". That is expected.
- [ ] **Debate arena** runs a 1-round debate.

Then put the Vercel URL in the README's "Live link" line.

---

## 4. Running it locally (optional, good for testing first)

With Docker:
```bash
cp .env.example .env        # then paste the keys into .env
docker compose up --build   # web on http://localhost:3000, API on http://localhost:8000
```

Without Docker (two terminals):
```bash
# terminal 1: API
python -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt      # Windows: .venv\Scripts\python
cd api && ../.venv/bin/python -m uvicorn app.main:app --port 8000

# terminal 2: web
cd web && npm ci && npm run dev
```

---

## 5. Updating after code changes

| What changed | What to do |
|---|---|
| Anything in `web/` | Nothing. Vercel redeploys on every push to `main` (with the GitHub integration). With the CLI, run `vercel --prod` again. |
| Anything in `api/` | Repeat step 1.4: copy the files into `../hf-space`, then commit and push. |
| A key | Change it in Space secrets or Vercel env vars. Redeploy Vercel if it was `NEXT_PUBLIC_API_URL`. |

---

## 6. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Space build fails with `COPY api/... not found` | The files weren't copied into an `api/` folder inside the Space repo. Redo 1.4 exactly. |
| `/health` shows `keys_configured: false` | A secret name is wrong, or neither `OPENROUTER_API_KEY` nor `NVIDIA_API_KEY` is set. |
| Web page: "checking service isn't reachable" | The Space is asleep (wait about a minute), `NEXT_PUBLIC_API_URL` is wrong or has a trailing slash, or the Space is private. |
| Claims end as "Couldn't check" with HTTP 429 or 402 | The free AI quota is used up on every configured model. Add the other provider's key or wait for the daily reset. The app never guesses a verdict. |
| Checks are slow | Free tiers limit requests per minute, and the app waits instead of failing. Normal on free plans. |
| Old checks disappeared | The Space restarted, and its disk is temporary. Expected on the free tier. |
| Git push to the Space asks for a password | Use the Hugging Face **write token** (1.3), not your account password. |

---

## 7. For the teammate changing the UI

The UI lives in `web/`:
- `app/`: pages (`page.tsx` is home, `arena/`, `session/[id]/`).
- `components/`: the evidence panel, badges, live session, report, scoreboard.
- `app/globals.css`: colours and fonts, as CSS variables.

Workflow:
1. Run it locally (section 4). Point it at a running API: your local one, or the Space, by setting
   `NEXT_PUBLIC_API_URL` in `web/.env.local`.
2. Work on a branch and open a pull request. CI checks that the web app builds, and with the Vercel GitHub
   integration every pull request also gets its own preview URL.
3. Before pushing, run `npm run typecheck` and `npm run build` in `web/`.
4. Keep these rules. They're the point of the product:
   - The yellow highlight (`mark.hl`) is only for text that code found in the source.
   - Show the source's own words, never the AI's wording, as evidence.
   - Don't hide the "gate overruled the AI" state.
