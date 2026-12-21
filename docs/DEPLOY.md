# Free deployment

Two free services, no credit card needed for either at the time of writing (check their current terms):

| Part | Where | Why |
|---|---|---|
| API (FastAPI + SSE + SQLite) | **Hugging Face Spaces**, Docker SDK, free CPU | Runs a long-lived container, so SSE streaming and background pipeline tasks work |
| Web (Next.js) | **Vercel**, Hobby plan | Made for Next.js; deploys from GitHub on every push |

Free-tier trade-offs, also stated in the README: a Space goes to sleep after a period without traffic and takes
a minute to wake, and its disk is temporary, so session history resets when it restarts. `docker compose up`
plus the demo video remains the reliable way for judges to run it.

## 1. API on Hugging Face Spaces

1. Sign in at huggingface.co, then **New Space**: name `verbatim-arena-api`, SDK **Docker**, template **Blank**,
   hardware **CPU basic (free)**, visibility **Public**.
2. In the Space: **Settings → Variables and secrets → New secret**. Add `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`
   and `TAVILY_API_KEY` (paste them there yourself; never commit them). For audio features also add `STT_BASE_URL`,
   `STT_API_KEY` and `STT_MODEL` for a Whisper-style speech-to-text service.
3. Push the API to the Space (run from the repo root; replace `<hf-user>`). When git asks for a password, use a
   Hugging Face access token with write permission.

   ```powershell
   git clone https://huggingface.co/spaces/<hf-user>/verbatim-arena-api ..\hf-space
   Copy-Item deploy\hf-space\Dockerfile, deploy\hf-space\README.md ..\hf-space\ -Force
   New-Item -ItemType Directory -Force ..\hf-space\api | Out-Null
   Copy-Item api\requirements.txt ..\hf-space\api\ -Force
   Copy-Item api\app ..\hf-space\api\ -Recurse -Force
   cd ..\hf-space; git add -A; git commit -m "Deploy Verbatim Arena API"; git push
   ```

4. Wait for the build, then open `https://<hf-user>-verbatim-arena-api.hf.space/health`. It should show
   `"keys_configured": true`.

## 2. Web on Vercel

1. Sign in at vercel.com with GitHub, **Add New → Project**, import `Shravani07-tech/Verbatim-arena-`.
2. Set **Root Directory** to `web`. Framework preset: Next.js (detected).
3. Add the environment variable `NEXT_PUBLIC_API_URL` = `https://<hf-user>-verbatim-arena-api.hf.space`
   (no trailing slash). It is built into the page, so redeploy after changing it.
4. **Deploy**. Put the resulting URL in the README's "Live link".
5. Optional: share-link previews use Vercel's production address automatically. On a custom domain, also set
   `SITE_URL` = `https://your-domain` so preview images get absolute links.

## Checking it

Open the Vercel URL. When the page can reach the API, the line next to **Check the claims** names the models
in use. If the Space is asleep, the first request wakes it and the page says the checking service isn't
reachable until it is up, so reload after a minute.
