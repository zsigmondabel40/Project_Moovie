# The Mentalist fan guide (Project_Moovie)

A fan page for the TV series *The Mentalist*, built on the TVmaze API. It lists
all 151 episodes with dates, ratings and summaries, lets you rate episodes and
track which ones you have watched, and has a small game, **Read the case**,
where you guess the episode from its summary, at three difficulty levels.

![The fan guide](docs/screenshot.png)

---

## Purpose

I wanted a single page where a fan can:

- browse every episode season by season, with air date, runtime, TVmaze rating
  and summary
- see how ratings change across the seven seasons (the bar under each season)
- search titles and summaries, sort by TVmaze rating or by your own rating,
  and hide episodes already seen
- give each episode your own rating from 1 to 5 stars, tick off watched
  episodes, and see your progress and average rating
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

Everything is stored in the browser's `localStorage`, on the user's own
device. Nothing is sent anywhere.

| Key | What | Why |
| --- | --- | --- |
| `moovie:show-cache` | A trimmed copy of the TVmaze answer (only the fields the page uses) and the time it was saved | Reloading the page within a day uses this copy instead of calling the API again. If TVmaze is unreachable, the last saved copy is shown instead of an error. |
| `moovie:watched` | The IDs of episodes ticked as watched | Progress stays after closing the browser. |
| `moovie:ratings` | Your star rating (1 to 5) for each episode you rated | Your ratings stay, and you can sort by them. |
| `moovie:best-scores` | The best score in Read the case, one per level | Gives each level its own score to beat. |

`localStorage` was chosen because the data is small, belongs to one person and
needs no login. The limitation is that it lives in one browser on one device:
progress does not follow you to your phone. Clearing browser data resets it.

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

The page works with a keyboard and on phones.

## Setup

No installation, no dependencies, no build step.

1. Download or clone this repository.
2. Open `index.html` in a browser (double-click it).

An internet connection is needed the first time, to fetch the data from
TVmaze. The fonts (Bodoni Moda and DM Sans) load from Google Fonts. Without
internet the page falls back to system fonts.

There is no configuration and no API key.

Files:

```
index.html   page structure
style.css    design (porcelain blue and gold, Bodoni Moda + DM Sans)
app.js       API call, cache, episode list, ratings, watched tracking, game
images/      header picture (official promotional artwork, see below)
docs/        screenshot for this README
```

## Learning

> **To do before submitting:** write this section yourself, in your own words.
> It is graded on what *you* learned and can explain. Some points you could
> cover:
>
> - How one API call with `embed[]` replaced several calls.
> - What CORS is and why it decides whether a plain HTML page can call an API
>   (compare with Project_Job, where two portals did not allow it).
> - Why the page caches the response for a day, and what happens offline.
> - A challenge you hit and how you approached it.

## Limitations and assistance

**Limitations**

- Ratings, progress and best scores are stored per browser. They do not sync
  between devices, and other visitors cannot see your ratings. Sharing ratings
  between people would need a server and a database.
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
  of the HTML, CSS and JavaScript from my brief and tested it in a headless
  browser.
- Data: [TVmaze API](https://www.tvmaze.com/api), licensed CC BY-SA.
- Header image: promotional artwork for *The Mentalist*, © CBS / Warner Bros.
  Television.
- Fonts: [Bodoni Moda](https://fonts.google.com/specimen/Bodoni+Moda) and
  [DM Sans](https://fonts.google.com/specimen/DM+Sans) from Google Fonts.
- No other external code or libraries.

*The Mentalist* is a CBS / Warner Bros. series. This is a fan project for a
university course and is not affiliated with them.
