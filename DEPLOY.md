# Put ReelTalk online — GitHub + Vercel + Supabase

ReelTalk is a real public website (not an app page). People get their own UI
to browse 41 movies, review, comment and react. Buvan gets a separate
**Admin cabin** at `/admin`, protected by his own admin password, to control
movies, reviews, comments, reactions and people.

> ⚠️ Without Supabase, the site will load on Vercel but **nothing will
> persist** — Vercel functions have no lasting disk, so accounts, reviews,
> comments and reactions would vanish between visits. Supabase (free tier)
> is required for a working public site.

## Step 1 — GitHub (one manual step for Buvan)

Muse's GitHub app cannot create repositories (GitHub returns
`403 Resource not accessible by integration`), so Buvan creates the empty
repo once, from his phone browser:

1. Go to https://github.com/new (sign in as **buvan2005**)
2. Repository name: `reeltalk-movie-reviews`, Public
3. **Do not** tick README / .gitignore / licence — completely empty
4. Create, then tell Muse "repo created" — Muse pushes all files and
   verifies they landed. (If GitHub asks which repositories Muse can
   access, include this one.)

## Step 2 — Supabase (database)

1. Open your Supabase project → SQL Editor
2. Paste in `supabase/schema.sql` from this repo and run it once
3. Project Settings → API: copy the **Project URL** and the
   **service_role** key (keep the key secret — Vercel only, never in code,
   never send it to anyone)

## Step 3 — Vercel (hosting)

1. Go to https://vercel.com and sign in (Continue with GitHub)
2. **Add New → Project** → import `buvan2005/reeltalk-movie-reviews`
3. No build settings needed (framework: Other, defaults are fine)
4. Before deploying, add **Environment Variables**:
   - `ADMIN_PASSWORD` — a password **you invent**; this is your admin cabin
     password for `/admin`. Only you know it.
   - `SUPABASE_URL` — Project URL from Step 2
   - `SUPABASE_SERVICE_ROLE_KEY` — service_role key from Step 2
5. **Deploy**. Your public link will look like
   `https://reeltalk-movie-reviews.vercel.app` (Vercel shows the exact URL).
6. Open `<your-url>/admin`, sign in with your `ADMIN_PASSWORD`, and you
   control everything from the cabin.

## Local development

```bash
npm start                                   # http://localhost:3000 (JSON file storage)
ADMIN_PASSWORD=choose-one npm start         # enables /admin locally
ADMIN_PASSWORD=test-admin-pass npm test     # full test suite
```

Without `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, state is a local JSON
file (`data/db.json`, gitignored). With them set, state lives in Supabase
Postgres — same site, data that survives serverless hosting.
