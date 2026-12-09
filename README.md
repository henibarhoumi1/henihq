# HQ

Heni Barhoumi's back office, at hq.henibarhoumi.com. Private: one owner, 2-step sign-in, every row locked
to that owner in the database itself.

Same building blocks as gecko-ops: React, TypeScript and Vite, Supabase for data and sign-in, and a
Cloudflare Worker that serves the app.

## Built so far
- **Today**: safe to spend, money due, bills coming, a check-in.
- **Money**: accounts in any currency, entries in and out with receipt photos, a split-this-month planner
  with sliders and saved setups that become budgets, goals with pace and dates, income by hat
  (Freelance, Gecko, Agency work, Personal).
- **Invoices and quotes**: English or French, TND with VAT, stamp duty and withholding, or EUR/USD.
  PDF, a private link for the client, WhatsApp, quote → invoice, paid → income recorded automatically.

- **Training**: 880 exercises with pictures (free-exercise-db, public domain) plus your own machines with a
  photo; a workout builder; session mode for the phone (last time's numbers, suggested weight, rest timer,
  works without signal, screen stays on); records and progress per exercise.

- **Contacts**: everyone in one place with roles, day rates, keep-in-touch rhythm, birthdays; WhatsApp,
  email and Instagram in one tap.
- **Leads**: board and list from New to Won, follow-up dates, message templates filled with their name and
  sent by WhatsApp, email or Instagram (logged automatically), outreach sessions through everyone due,
  won → client → quote. Inquiries from henibarhoumi.com/contact arrive here.

- **Brain**: every idea, thought, decision, goal, dream and journal page as a graph (Obsidian-style), people
  from Contacts in it too; suggested links between notes close in meaning (Supabase's built-in gte-small
  model, run inside Supabase by `supabase/functions/embed`), shared tags or people; a daily collision of two
  notes written months apart.
- **Journal**: daily check-in (mood, energy, anxiety, sleep, habits you name), decisions you come back to
  judge, goals and dreams, and plain-sentence patterns (sleep, training, habits, spending against mood).

- **Pages**: a clean writing surface (type / for headings, lists, to-dos, quotes, callouts), templates for
  briefs, treatments, meeting notes and call sheets, PDF, and a view-only share link.
- **Whiteboards**: Excalidraw on white, saved as you draw; share to view or to draw together (changes merge
  every few seconds, no account needed for guests).
- **Productions**: reels, videos, shoots, campaigns and films from idea to delivered; brief, checklists per
  phase, shot list, crew from Contacts with day rates (costs go to Money as planned payments), gear, day
  schedule, a printable call sheet, linked treatment page and moodboard.
- **Gallery**: private, full-quality photos with camera, lens and settings read from each file; albums,
  favourites, a full-screen viewer.

- **Nutrition**: a calorie calculator with sliders (weight, height, age, activity, weekly pace from −1 to
  +0.75 kg, protein per kg) giving rest, maintenance, target and macros; a food log by meal with starter
  Tunisian foods, your own foods, Open Food Facts search and barcodes; water and creatine each day; weight
  log with trend.
- **Cardio and calories burned**: runs, rides, rowing, padel, football and more, with calories from MET
  values and your weight (pace-based for running and walking); weight sessions get their own estimate.
- **Vault**: passwords and private notes encrypted on the device (Argon2id 64 MiB, AES-256-GCM, bound to
  each item); auto-lock; import from Bitwarden, 1Password or Chrome; encrypted backup; sealed journal notes
  and habits (S) use the same key.
- **Money dashboard**: twelve months in and out, budgets against spending, the next 30 days with one-tap
  paid, recurring bills and income that plan themselves, rates, cushion and categories in settings.
- Every record can be deleted (tap twice to confirm), every list edited.

Not touched this round: productions and whiteboards stay as they are.

Next: (Brain graph), Studio, Vault. The plan and designs are on the
"Heni Office — Design" board.

## Work on it
```sh
cp .env.example .env.local   # project URL and anon key
npm install
npm run dev
npm test                     # money and invoice arithmetic
npm run test:db              # database rules on a local Postgres 16 (port 5433)
```

## Where things live
```
src/lib/money.ts        every money calculation, tested
src/invoices/model.ts   invoice totals and the words in EN/FR, tested
src/auth/AuthGate.tsx   sign in → claim → 2-step
supabase/migrations/    the database, one file per change; setup.sql = all of them
supabase/tests/         rules: who can read and write what
worker/index.ts         serves the app, daily keep-alive
```

## Putting it online
See DEPLOY.md.
