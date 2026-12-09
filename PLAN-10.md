# HQ → 10/10 plan (one batch)

Not started. Run as one batch on a branch `hq-10`, merged to main (and deployed) only when every check passes.

## Order
0. Guardrails: Prettier + ESLint (no empty catch, hooks), Playwright suite moved into repo (tests/e2e, fake Supabase), GitHub Actions CI (typecheck, unit, DB tests, e2e, bundle budget, style lint). Deploy only from green main.
1. Structure: 26 sections → 11. Hidden sections keep their data, reachable via ⌘K and Settings → "Extra sections".
   Daily: Today, To-do (+Lists tab), Food (+Recipes tab), Gym · Money (Overview, Entries, Plan, Stats, Goals & wishlist) · Brain (Map, Timeline, Journal, Ventures) · Studio (Whiteboards, Pages, Gallery, Library, Films & music) · Work (depends on Gecko decision) · Vault · Tools · Settings.
   Sub-pages = segmented tabs in the page header, one pattern everywhere.
2. Visual system v2: tokens (type scale 12/14/16/20/28/44, weights 400/560/700; colour roles text-1 white, text-2 one lilac, accent one violet for active/interactive, mint positive, coral negative, 4-colour chart set, 4-colour identity tint set for accounts/apps only; spacing 4/8/12/16/24/32/48; radius 12/22/pill; motion 160ms desktop, none phone). Remove duplicate tokens. Components: Button, Card, Stat, SectionHeader, Tabs, ListRow, EmptyState, Sheet, Toast, Board. Hidden /styleguide page. Style lint: fails on grey hex, text opacity < 1, font-size outside scale, raw colours outside tokens.
   No-grey fixes: done = strikethrough lilac; disabled = outline + lilac text.
   Money format: no decimals on balances/totals, decimals only where they matter; tabular numerals.
   Local app icons (no favicon service).
3. Apply everywhere: every page on the new components; designed empty states; layouts = "dashboard" grid (max 1240) or "list" column (760) — never one card in a void; boards scroll with edge fade, nothing cut off; sidebar fits a MacBook screen with no scroll.
4. Phone: To-do tab = to-do + calendar only (tools behind a button, no clocks); fix Money buttons wrap + To-do header; 44px targets, 14px min body; tab tap → top, scroll memory per tab; tab bar hides with keyboard; queue new expenses/income offline (create only); "Couldn't send" list with retry/discard; scanner manual-entry field always visible; notifications: quiet hours, "next reminder" line, push on new device/lockout.
5. Speed: budgets in CI (phone start ≤ 120 KB gz incl. React, Lighthouse mobile ≥ 95); SW precaches the 5 phone tabs; exercise list loaded on search, not whole; virtualise long lists; add 19 missing FK indexes.
6. Security: personal question → private one (or dropped, decision); leaked-password check on (dashboard toggle, Heni); shared links view-only by default, expiry + revoke; rate limit public RPCs; pg_net out of public; review 18 flagged definer functions, revoke unused, document the rest; CSP + security headers; push alert on new device / lockout; owner-only `errors` table + Settings → Problems (replaces 48 silent catches).
7. Code: format whole codebase, split files > 300 lines, generated Supabase types, short ARCHITECTURE.md, private usage counter in Settings.
8. Verify: e2e across all sections at 1440/1280/390/375, zero console errors/overflow, advisors clean except documented, then Heni's 10-minute iPhone checklist.

## Decisions (defaults used if unanswered)
1. Sections to hide — default: the grouping above.
2. Gecko vs HQ for clients — default: Gecko owns clients/production/invoices; HQ hides Leads, Contacts, Productions, Invoices.
3. Personal question — default: keep 3 factors, prompt to change question.
4. Identity colours on accounts/apps — default: keep, as a defined 4-tint set.
5. Phone To-do tab — default: to-do + calendar only.
