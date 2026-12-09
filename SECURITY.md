# Security notes

## Who can see what
- Every table: only the owner, only from a trusted device (password + 6-digit code + question, once per device).
- Five wrong codes lock HQ for 15 minutes, longer each time, and send a phone alert. A newly trusted device sends one too.
- Shared links (pages, whiteboards, invoices) are long random tokens, expire after the time chosen (30 days by default),
  can be turned off at any moment, and are limited to 120 opens a minute in total.
- The browser may only run HQ's own code and talk to HQ's database and Open Food Facts (Content-Security-Policy in
  `index.html`, written at build time). Whiteboard fonts may come from esm.sh: fonts only.

## Functions with extra rights (Supabase's check lists these)
Run as the database owner on purpose; each checks who is calling.
- Used inside the table rules, so signed-in users must be able to run them: `is_owner`, `device_ok`, `can_use`.
- The lock: `claim_office` (first sign-in only), `lock_status`, `set_lock`, `unlock_device`, `device_seen`, `my_devices`,
  `forget_device`. Each refuses anyone but the owner.
- Money and invoices: `mark_invoice_paid`, `next_document_number` (owner only, checked inside).
- Public on purpose, with the token as the key and the rate limit: `get_public_invoice`, `get_shared_page`,
  `get_shared_board`, `save_shared_board` (edit links only), `submit_inquiry` (the website form, with a trap field).
- Server only, no app access: `take_due_reminders`, `take_money_digest`, `take_alerts`, `link_hit`, the `notify_keys`,
  `notify_log`, `alerts` and `link_hits` tables.
- Closed: `mfa_ok` (replaced by the device lock).

## Your part
- Supabase → Authentication → Password security: turn on "Leaked password protection".
- Settings → Change code and question: use a question nobody can look up.
