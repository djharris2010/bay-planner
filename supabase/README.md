# Account sync setup (Supabase)

The page works without this. Until `supabase.url` and `supabase.anonKey` are set in `site/config.json`, there is no
sign-in box and everything stays in each browser, as before.

## DJ's steps (about 10 minutes)
1. Create a free project at https://supabase.com (any region in the US).
2. SQL Editor > New query > paste `supabase/schema.sql` > Run. This makes three tables (spots, feedback, results),
   each locked to the signed-in user by row level security.
3. Authentication > URL Configuration:
   - Site URL: `https://djharris2010.github.io/bay-planner/`
   - Redirect URLs: add `https://djharris2010.github.io/bay-planner/`
4. Authentication > Sign In / Providers: Email is on by default (magic link). Google is optional; it needs a Google
   Cloud OAuth client. Skip it for now if you like.
5. Project Settings > API Keys: send Claude the **Project URL** and the **publishable** key (or the legacy **anon**
   key). Both are safe in the page.
6. GitHub repo > Settings > Secrets and variables > Actions > New repository secret:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_SERVICE_KEY` = the **secret** key (or legacy service_role). Never paste this one into chat or the page.

## What syncs
- Dropped pins (with species), thumbs on suggestions, and the catch log (each entry keeps the conditions at the spot when the forecast covered that time).
- First sign-in on a device uploads what that browser already has (one-time import) and pulls down everything else.
- After that, a change on one device shows up on the next load or focus of another.
- Sign out keeps the data in that browser.

## What the spot finder reads
`collector/feedback.mjs` runs hourly in GitHub Actions with the secret key. It drops suggestions with a thumbs-down
from the public `candidates.json` and publishes counts only (thumbs and results per spot type) in
`data/feedback-summary.json`. No emails, user ids, pin locations or notes are published.
