# Publication audit

This repository was audited with the course audit prompt, run by an AI
coding assistant (Claude) from the repository root. The audit itself was
read-only: it did not change files, run project code, commit or push. Fixes
were made afterwards; the audit file was added through a pull request.
Secret values and personal details are not reproduced here.

## Run 1 — before fixes (2026-11-30)

### What was checked

- All 11 tracked files on `main`, the branches `supabase-login` and
  `learning-section`, and every file version in the Git history (9 commits).
- Git status, untracked and ignored files, commit author and committer
  emails.
- Secrets: Supabase secret and service-role keys, tokens, SMTP keys,
  passwords, private keys.
- Personal data: name, email, phone number, school, employer, local file
  paths, CV details, and metadata inside the images.
- How text from the TVmaze API is put on the page, and how passwords are
  handled.
- Files that should be excluded, `.gitignore` rules, setup instructions,
  configuration, and the README against the seven required topics.

### Issues found

| # | Type | Finding | Location |
|---|---|---|---|
| C1 | Confirmed | No audit record | `AUDIT.md` |
| C2 | Confirmed | The database script had not been applied to the Supabase project, so the live page could not find the tables and signed-in users could not save anything | Supabase project, `supabase/schema.sql` |
| C3 | Confirmed (found while fixing C2) | The Supabase Site URL was still the default `http://localhost:3000` and no redirect URL was allowed, so links in confirmation and password-reset emails would not lead back to the page | Supabase Authentication settings |
| C4 | Confirmed (found while fixing C2) | Custom SMTP (Brevo, README Setup step 4) was not switched on, so Supabase's built-in sender only emails the project's own team, about twice an hour | Supabase Authentication settings |
| R1 | Improvement | The README screenshot was taken before the account feature, so the sign-in button is not visible | `docs/screenshot.png` |
| R2 | Improvement | `config.js` holds the real Supabase project URL and key, while the course asks for placeholder configuration; the reason should be stated | `config.js` |

### Checked, no action needed

- No secrets in the files or the history: only the Supabase *publishable*
  key, which is meant to be public. No secret or service-role key, no SMTP
  key.
- No personal data in the files, the history or the image metadata. All
  commits use the GitHub noreply address.
- Text from TVmaze is turned into plain text before it is shown; the only
  HTML the code writes itself is a fixed star icon.
- Passwords are handled only by Supabase Auth; the page never stores them.
  Email confirmation is required.
- The header picture is official promotional artwork, credited in the README
  and on the page.

## Fixes made

| Finding | Fix |
|---|---|
| C1 | This file, added through a pull request. |
| C2 | `supabase/schema.sql` was run in the Supabase SQL Editor ("Success. No rows returned"). |
| C3 | Site URL set to the live page and `https://zsigmondabel40.github.io/Project_Moovie/**` added as the only redirect URL, matching the address the page sends to Supabase. |
| C4 | The owner decided to use only Supabase's built-in email service, with **Confirm email** switched on, and no separate email service. The README (Setup, Limitations, Learning) describes this. Trade-off: confirmation and password-reset emails only reach the project's own team, so other people cannot finish signing up. |
| R1 | Kept: it still shows the page as it looks; the only difference is the **Sign in** button added to the tab bar later. A sharper replacement could not be captured in this environment. |
| R2 | Kept on purpose and explained: the project URL and the *publishable* key are public by design (they are visible in every visitor's browser anyway), and the published page needs them to work. What they can do is limited by the Row Level Security rules in `supabase/schema.sql`. This is stated in `config.js`, in the README (Data persistence, Setup) and here. Someone running their own copy replaces both values with their own project's (README, Setup step 5). |

## Run 2 — after fixes (2026-11-30)

Same prompt and checks after the fixes.

- Files and history: no secrets, no personal data, GitHub noreply addresses
  only; working tree clean.
- From the live page, as a visitor who is not signed in: reading or writing
  any of the three tables is refused (`42501`, permission denied);
  `fan_ratings()` answers (empty list, no votes yet) and reveals no user ids.
- Inside the database: Row Level Security is on for all three tables, each
  has one policy for signed-in users that only matches their own rows, and
  the `anon` role has no table privileges.
- Supabase settings: Site URL and redirect URL point to the live page;
  Confirm email is on (`mailer_autoconfirm: false` in the public auth
  settings) and only the built-in email service is used (C4).
- README contains all seven sections.

## Remaining limitations

- Confirmation and password-reset emails only reach the project's own team
  (C4, README Limitations).
- Sign-up and the confirmation email were tested by the owner with a real
  account on the live page. That each person sees only their own data was
  checked through the database rules, not by trying to read another real
  account.
- Supabase settings live outside the repository, so a later change there is
  not visible in the code.
- Finding no issues does not prove the project is safe.
