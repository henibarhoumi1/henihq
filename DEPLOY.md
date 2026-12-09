# Putting HQ online

## 1. Supabase (done: project heni-hq, Frankfurt, schema applied)
1. Pause the `gecko-testing` project (Project settings > General > Pause) to free a free-plan slot.
2. New project `heni-hq`, region Frankfurt. Save the database password in a password manager.
3. SQL Editor > paste all of `supabase/setup.sql` > Run, once.
4. Authentication > URL Configuration: Site URL `https://hq.henibarhoumi.com`, redirect URL
   `https://hq.henibarhoumi.com/**`.
5. Authentication > Multi-Factor: TOTP on (it is by default).
6. Copy the Project URL and the anon (publishable) key. Never the service_role key.

## 2. Cloudflare
1. Workers & Pages > Create > Import a repository > this repo. Build `npm run build`, deploy
   `npx wrangler deploy` (worker `heni-hq`).
2. No build variables needed: the project URL and publishable key are already in the code and `wrangler.jsonc`.
3. Settings > Domains & Routes > custom domain `hq.henibarhoumi.com`.

## 3. First sign-in
Open hq.henibarhoumi.com > "First time: open your HQ" > your email and a long password > confirm the email >
sign in > scan the code with your authenticator app. You now own it; nobody else can claim it.
Then Supabase > Authentication > Sign In / Providers > turn off "Allow new users to sign up".

## Backups
Free projects have no backups. Export from Supabase > Database > Backups is not available on free, so run
`pg_dump` monthly, or move to Pro later ($25/month) for daily backups.
