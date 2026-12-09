# How HQ is put together

One person's private back office: React app on Cloudflare, data in Supabase, phone app from the Home Screen.

## The app (`src/`)
- `main.tsx`: starts everything. Each section loads when first opened (`loaders`); the phone preloads only its five tabs.
- `shell/`: the side menu, phone tabs, search (⌘K), Settings. `sections.ts` is the one list of sections and their tabs.
- One folder per section: `today`, `todo`, `money`, `body` (food), `training` (gym), `mind` (brain, journal),
  `studio` (whiteboards, pages, gallery, productions), `life` (library, films, wishlist), `ventures`, `work`, `vault`, `tools`.
- `components/`: shared pieces (Sheet, Toast, Icon, Thumb, Empty). `styleguide/` shows all of them at `/styleguide`.
- `lib/`: the database client, money maths, the offline queue (`queue.ts`), the saved copy for instant start (`persist.ts`),
  push notifications (`push.ts`), the problem reporter (`report.ts`), the pastel set for canvas (`palette.ts`).

## Look
`src/styles/office.css` holds every rule. The tokens at the top (`:root`) are the only colours, sizes and spacing allowed:
six text sizes plus the page title, weights 400/600/700, white and lilac text only. `npm run style` fails the build when a
screen breaks a rule.

## Data and safety
- Every table is the owner's only (`own_table()`), and only from a trusted device (`can_use()` = owner + device token).
- Migrations live in `supabase/migrations`; `npm run test:db` applies them all to a fresh Postgres and runs `supabase/tests/rules.sql`.
- The `notify` edge function sends phone notifications; a database job calls it every minute. It makes its own keys.
- See `SECURITY.md` for the functions that run with extra rights and why.

## Offline
The service worker (`public/sw.js`) keeps the app; `persist.ts` keeps the last data; `queue.ts` keeps food, water, creatine,
to-dos, gym sets and new expenses/income until there's a connection. Refused changes wait in Settings → Problems.

## Checks
`npm run check` (types, code checks, style rules, unit tests, build, size limits) and `npm run e2e` (every section opened at
four screen sizes against a fake database, with the security policy on). GitHub runs all of it, plus the database tests, on
every push (`.github/workflows/check.yml`).
