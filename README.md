# The Mentalist fan guide (Project_Moovie)

A fan page for the TV series *The Mentalist*, built on the TVmaze API. It lists
all 151 episodes with dates, ratings and summaries, and has a small game,
**Read the case**, where you guess the episode from its summary, at three
difficulty levels. With a free account (email and password, confirmed by
email) you can rate episodes, track what you have watched and keep your best
scores on any device, and every episode shows the fans' average rating.

**Live page:** https://zsigmondabel40.github.io/Project_Moovie/

![The fan guide](docs/screenshot.png)

---

## Purpose

I wanted a single page where a fan can:

- browse every episode season by season, with air date, runtime, TVmaze rating
  and summary
- see how ratings change across the seven seasons (the bar under each season)
- search titles and summaries, sort by TVmaze rating or by your own rating,
  and hide episodes already seen
- create an account with email and password (confirmed by an email link), so
  ratings, watched episodes and best scores are saved to the account and
  follow you to any device
- give each episode your own rating from 1 to 5 stars, tick off watched
  episodes, and see your progress and average rating
- see the **fans' rating** of each episode: the average of everyone's stars
- play **Read the case**: 10 cases per round, each showing an episode summary
  with the title hidden. Three levels:
  - **Easy:** 3 options from different seasons, with the season and year as a hint
  - **Medium:** 4 options from any season
  - **Hard:** 4 options, all from the same season
- see the main cast and the characters they play

## Data collection

All show data comes from the public [TVmaze API](https://www.tvmaze.com/api).
No API key or account is needed.

The page makes one request when it opens:

```
GET https://api.tvmaze.com/singlesearch/shows?q=the%20mentalist&embed[]=episodes&embed[]=cast
```

`singlesearch` returns the best match for the name (show ID 116), and the two
`embed[]` parameters add every episode and the main cast to the same response,
so one call is enough. TVmaze sends the `Access-Control-Allow-Origin: *`
header, which is what allows a plain web page to call it directly from the
browser without a server in between.

Episode summaries arrive as HTML (`<p>…</p>`). `app.js` converts them to plain
text before showing them, so nothing from the API is inserted into the page as
HTML.

## Data persistence

Data is kept in two places.

**1. Supabase (accounts and what you save).** [Supabase](https://supabase.com)
provides the accounts and a Postgres database. Accounts live in Supabase Auth:
it hashes the passwords and sends the confirmation and password-reset emails
with its built-in email service. The page never stores a password itself.

What a signed-in person saves goes into three tables, created by
[`supabase/schema.sql`](supabase/schema.sql):

| Table | One row per | Holds |
| --- | --- | --- |
| `episode_ratings` | person and episode | the 1 to 5 stars you gave |
| `watched_episodes` | person and episode | that you watched it, and when |
| `game_scores` | person and level | your best score in Read the case |

**Row Level Security** is switched on for all three: a signed-in person can
read and change only rows with their own user id, and visitors who are not
signed in cannot read them at all. That is why the page can contain the
Supabase *publishable* key (in `config.js`): it is public by design and only
allows what these rules allow.

The fans' rating comes from a database function, `fan_ratings()`, which
returns only the average and the number of votes per episode, never who gave
which rating.

If you used an earlier version that kept progress in this browser, it is
moved into your account the first time you sign in.

**2. The browser's `localStorage` (a cache of the TVmaze data).**
`moovie:show-cache` holds a trimmed copy of the TVmaze answer and when it was
saved. Reloading within a day uses it instead of calling the API again, and if
TVmaze is unreachable the last copy is shown instead of an error.

## User interaction

- **Episodes:** pick a season (or All), open "Read the summary" on any episode,
  search, and sort by air date, TVmaze rating or your rating.
- **Rating:** click a star to rate an episode from 1 to 5. Rating an episode
  also marks it as watched. Click the same star again to remove your rating.
  You can also tick "Watched" without rating.
- **Read the case:** choose Easy, Medium or Hard, read the summary, click the
  title you think is right, then "Next case". After 10 cases you see your
  score and can play again. Changing the level starts a new round.
- **The team:** each character name links to its TVmaze page.
- **Account:** **Sign in** at the right of the section bar. **Create an
  account** with your email and a password of at least 8 characters, then open
  the confirmation link we email you (check spam). **Forgot your password?**
  sends a link to choose a new one. See Limitations for who receives these
  emails. Browsing and playing work without an
  account; rating, ticking "Watched" and keeping best scores need one.

The page works with a keyboard and on phones.

## Setup

**To use it:** open the live page. Nothing to install.

**To run this repository's page on your computer:** download or clone it and
double-click `index.html` (or run `python -m http.server` in the folder and
open http://localhost:8000). It uses the same Supabase project as the live
page. Email links always lead back to the live page.

**To connect your own Supabase project** (all free):

1. Create a project at supabase.com.
2. In **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql) and
   press **Run**. It creates the tables, the security rules and the
   `fan_ratings()` function.
3. In **Authentication → URL Configuration**, set the Site URL (and a
   Redirect URL) to the address where the page is published.
4. Emails: keep **Authentication → Sign In / Providers → Confirm email**
   switched on. This project uses only Supabase's built-in email service, which
   sends to the addresses of the project's own team, about twice an hour. To
   let anyone sign up, connect an email service (for example Brevo) under
   **Authentication → Emails → SMTP Settings**.
5. Copy the **Project URL** and **publishable key** from **Settings → API
   Keys** into `config.js`. Never put the secret key in the page.

An internet connection is needed for the TVmaze data, the accounts and the
fonts (Google Fonts; without them the page uses system fonts).

Files:

```
index.html   page structure
style.css    design (porcelain blue and gold, Bodoni Moda + DM Sans)
app.js       API call, cache, episode list, ratings, watched tracking, game
account.js   sign up / sign in / password reset, saving to Supabase
config.js    the Supabase project address and publishable key
supabase/    schema.sql: tables, Row Level Security rules, fan_ratings()
images/      header picture (official promotional artwork, see below)
docs/        screenshot for this README
AUDIT.md     publication audit
```

## Learning

Connecting to the TVmaze API showed me how a web page can load real data: one
request brings the show, all its episodes and the cast at once, and the page
saves it in the browser so it opens faster next time. I also connected
Supabase for email sign-up and for saving ratings, watched episodes and game
scores. The hardest part was the confirmation emails, because Supabase's own
email service only sends to the project team and only a couple of times an
hour, so I learned that a public site would need its own email service to
confirm everyone's address. I hope the Supabase setup keeps
working well, because I would like to use it in other projects too, and
building the guessing game with three difficulty levels together with AI was
the most fun part.

## Limitations and assistance

**Limitations**

- Supabase may pause a free project after a week without activity. The
  episodes still work, but sign-in and saving fail until the project is
  restored from the Supabase dashboard.
- Confirmation and password-reset emails come from Supabase's built-in email
  service, which only sends to the project's own team, about twice an hour.
  Anyone else who signs up does not receive the confirmation link, so they
  cannot sign in. Connecting an email service (Setup step 4) removes this
  limit.
- Without an account, best game scores last only until the page is closed.
- The game picks options at random, so in easy mode some answers can be
  guessed from the season alone. Many titles contain "Red", which makes hard
  mode genuinely hard.
- The header picture (`images/hero.webp`) is the show's official promotional
  artwork, © CBS / Warner Bros. Television. It is used for this non-commercial
  course project and credited on the page. It is not mine to license, so
  anyone reusing this repository should replace it. No other photos are used.
- Ratings and summaries are TVmaze's community data and can change.

**Assistance**

- Built with help from Claude (Anthropic), an AI assistant, which wrote most
  of the HTML, CSS and JavaScript from my brief, tested it in a headless
  browser, and helped write this README and the [audit](AUDIT.md).
- Data: [TVmaze API](https://www.tvmaze.com/api), licensed CC BY-SA.
- Header image: promotional artwork for *The Mentalist*, © CBS / Warner Bros.
  Television.
- Fonts: [Bodoni Moda](https://fonts.google.com/specimen/Bodoni+Moda) and
  [DM Sans](https://fonts.google.com/specimen/DM+Sans) from Google Fonts.
- Accounts and database: [Supabase](https://supabase.com), with
  [supabase-js](https://github.com/supabase/supabase-js) v2 (MIT licence)
  loaded from jsDelivr.
- No other external code or libraries.

*The Mentalist* is a CBS / Warner Bros. series. This is a fan project for a
university course and is not affiliated with them.
