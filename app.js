'use strict';

/* The Mentalist fan guide
   Data: TVmaze API (no key needed). One request gets the show, every
   episode and the main cast. The answer is saved in localStorage for a day,
   so reloading the page does not call the API again. */

const API_URL =
  'https://api.tvmaze.com/singlesearch/shows?q=the%20mentalist&embed[]=episodes&embed[]=cast';

const KEYS = {
  cache: 'moovie:show-cache',
};
// Ratings, watched episodes and best scores are saved to your account
// (see account.js and supabase/schema.sql), not in the browser.

// The three game levels.
const LEVELS = {
  easy: {
    options: 3,
    sameSeason: false,
    hint: true,
    note: '3 options from different seasons, with the season and year as a hint.',
  },
  medium: {
    options: 4,
    sameSeason: false,
    hint: false,
    note: '4 options from any season.',
  },
  hard: {
    options: 4,
    sameSeason: true,
    hint: false,
    note: '4 options, all from the same season.',
  },
};

const CACHE_MAX_AGE = 24 * 60 * 60 * 1000; // one day
const ROUND_LENGTH = 10;

const $ = (selector) => document.querySelector(selector);

/* ---------- localStorage helpers (the page still works if storage is blocked) ---------- */

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      // Storage full or blocked: nothing is remembered, everything else works.
    }
  },
};

/* ---------- State ---------- */

const state = {
  show: null,
  episodes: [],
  cast: [],
  season: 1,          // a season number, or 'all'
  query: '',
  hideWatched: false,
  sort: 'airdate',
  watched: new Set(),   // filled from your account after signing in
  ratings: {},          // episode id -> 1..5 stars, from your account
};

const game = {
  round: 0,
  score: 0,
  best: { easy: 0, medium: 0, hard: 0 },   // from your account when signed in
  level: 'medium',
  used: new Set(),
  current: null,
  answered: false,
  finished: false,
};

/* ---------- Small formatting helpers ---------- */

// TVmaze summaries are HTML. Turn them into plain text so nothing from the API
// is ever inserted into the page as HTML.
function plainText(html) {
  if (!html) return '';
  return new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();
}

function formatDate(isoDate, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!isoDate) return 'Unknown date';
  return new Date(`${isoDate}T12:00:00`).toLocaleDateString('en-GB', options);
}

function episodeCode(ep) {
  return `${ep.season}×${String(ep.number).padStart(2, '0')}`;
}

function average(numbers) {
  const valid = numbers.filter((n) => typeof n === 'number');
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ---------- Data collection ---------- */

// Keep only the fields the page uses, so the saved copy stays small.
function trimShow(data) {
  const embedded = data._embedded || {};
  return {
    id: data.id,
    name: data.name,
    url: data.url,
    premiered: data.premiered,
    ended: data.ended,
    rating: data.rating ? data.rating.average : null,
    network: data.network ? data.network.name : null,
    episodes: (embedded.episodes || []).map((e) => ({
      id: e.id,
      name: e.name,
      season: e.season,
      number: e.number,
      airdate: e.airdate,
      airtime: e.airtime,
      runtime: e.runtime,
      rating: e.rating ? e.rating.average : null,
      summary: plainText(e.summary),
      url: e.url,
    })),
    cast: (embedded.cast || []).map((c) => ({
      actor: c.person.name,
      character: c.character.name,
      url: c.character.url || c.person.url,
    })),
  };
}

async function loadShow({ forceRefresh = false } = {}) {
  const cached = store.get(KEYS.cache, null);
  const cacheIsFresh = cached && Date.now() - cached.savedAt < CACHE_MAX_AGE;
  if (cacheIsFresh && !forceRefresh) {
    return { show: cached.show, source: 'cache', savedAt: cached.savedAt };
  }

  try {
    const response = await fetch(API_URL);
    if (!response.ok) throw new Error(`TVmaze answered with status ${response.status}`);
    const show = trimShow(await response.json());
    const savedAt = Date.now();
    store.set(KEYS.cache, { savedAt, show });
    return { show, source: 'live', savedAt };
  } catch (err) {
    // Offline or TVmaze down: fall back to the last saved copy if there is one.
    if (cached) return { show: cached.show, source: 'stale', savedAt: cached.savedAt };
    throw err;
  }
}

/* ---------- Hero ---------- */

function renderHero(source, savedAt) {
  const show = state.show;
  const seasons = new Set(state.episodes.map((e) => e.season)).size;
  const from = formatDate(show.premiered, { month: 'long', year: 'numeric' });
  const to = show.ended ? formatDate(show.ended, { month: 'long', year: 'numeric' }) : 'today';
  const rating = show.rating ? ` TVmaze viewers rate it ${show.rating} out of 10.` : '';

  $('#facts').textContent =
    `${seasons} seasons and ${state.episodes.length} episodes on ${show.network || 'TV'}, ` +
    `from ${from} to ${to}.${rating}`;

  const when = new Date(savedAt).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  $('#source').textContent =
    source === 'live' ? 'Loaded live from TVmaze just now.'
    : source === 'cache' ? `Using the copy saved on ${when}. It refreshes after a day.`
    : `TVmaze could not be reached, so this is the copy saved on ${when}.`;
}

/* ---------- Episodes ---------- */

function seasonNumbers() {
  return [...new Set(state.episodes.map((e) => e.season))].sort((a, b) => a - b);
}

function renderSeasons() {
  const box = $('#seasons');
  box.replaceChildren();

  const makeButton = (value, label, eps) => {
    const avg = average(eps.map((e) => e.rating));
    const watched = eps.filter((e) => state.watched.has(e.id)).length;

    const button = el('button', 'season');
    button.type = 'button';
    button.dataset.season = value;
    button.setAttribute('aria-pressed', String(state.season === value));

    button.append(el('span', 'season-name', label));
    const bar = el('span', 'season-bar');
    const fill = el('i');
    fill.style.width = `${avg ? avg * 10 : 0}%`;
    bar.append(fill);
    button.append(bar);
    button.append(el('span', 'season-meta', avg ? `TVmaze ${avg.toFixed(1)}` : 'No rating'));
    button.append(el('span', 'season-meta', `${watched} of ${eps.length} seen`));
    button.title = `${label}: average rating ${avg ? avg.toFixed(1) : 'unknown'}`;
    box.append(button);
  };

  for (const n of seasonNumbers()) {
    makeButton(n, `Season ${n}`, state.episodes.filter((e) => e.season === n));
  }
  makeButton('all', 'All', state.episodes);
}

function visibleEpisodes() {
  const q = state.query.trim().toLowerCase();
  let list = state.episodes.filter((e) => {
    if (state.season !== 'all' && e.season !== state.season) return false;
    if (state.hideWatched && state.watched.has(e.id)) return false;
    if (q && !e.name.toLowerCase().includes(q) && !e.summary.toLowerCase().includes(q)) return false;
    return true;
  });

  if (state.sort === 'rating') {
    list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  } else if (state.sort === 'mine') {
    // Your highest-rated first; unrated episodes keep air-date order at the end.
    list = [...list].sort((a, b) => myRating(b.id) - myRating(a.id));
  }
  return list;
}

function renderEpisodes() {
  const list = $('#episode-list');
  list.replaceChildren();
  const episodes = visibleEpisodes();

  for (const ep of episodes) {
    const item = el('li', 'ep');
    item.classList.toggle('is-watched', state.watched.has(ep.id));

    const code = el('div', 'ep-code', episodeCode(ep));
    code.setAttribute('aria-label', `Season ${ep.season}, episode ${ep.number}`);

    const main = el('div', 'ep-main');
    main.append(el('h3', 'ep-title', ep.name));

    const meta = el('p', 'ep-meta');
    meta.append(el('span', '', formatDate(ep.airdate)));
    if (ep.runtime) meta.append(el('span', '', `${ep.runtime} min`));
    if (ep.rating) {
      const rating = el('span', 'rating');
      const bar = el('span', 'rating-bar');
      const fill = el('i');
      fill.style.width = `${ep.rating * 10}%`;
      bar.append(fill);
      rating.append(document.createTextNode('TVmaze'), bar, document.createTextNode(ep.rating.toFixed(1)));
      rating.setAttribute('aria-label', `TVmaze rating ${ep.rating} out of 10`);
      meta.append(rating);
    }
    meta.append(fanBadge(ep.id));
    main.append(meta);

    const details = el('details');
    details.append(el('summary', '', 'Read the summary'));
    details.append(el('p', '', ep.summary || 'TVmaze has no summary for this episode yet.'));
    const link = el('a', '', 'Open on TVmaze');
    link.href = ep.url;
    link.target = '_blank';
    link.rel = 'noopener';
    details.append(link);
    main.append(details);

    const side = el('div', 'ep-side');
    side.append(renderStars(ep));

    const watch = el('label', 'check ep-watch');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = state.watched.has(ep.id);
    box.dataset.id = ep.id;
    box.setAttribute('aria-label', `Mark ${episodeCode(ep)} ${ep.name} as watched`);
    watch.append(box, el('span', '', 'Watched'));
    side.append(watch);

    item.dataset.id = ep.id;
    item.append(code, main, side);
    list.append(item);
  }

  const empty = $('#ep-empty');
  empty.hidden = episodes.length > 0;
  if (!episodes.length) {
    empty.textContent = state.query
      ? `No episodes match “${state.query}”. Try another word or clear the search.`
      : 'Every episode here is marked as watched. Untick "Hide watched" to see them again.';
  }
}

/* ---------- Your own ratings (1–5 stars) ---------- */

const STAR_PATH = 'M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.7L10 14.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z';

function myRating(id) {
  return state.ratings[id] || 0;
}

function renderStars(ep) {
  const current = myRating(ep.id);
  const wrap = el('div', 'your-rating');
  wrap.append(el('span', 'your-rating-label', current ? 'Your rating' : 'Rate it'));

  const stars = el('div', 'stars');
  stars.setAttribute('role', 'group');
  stars.setAttribute('aria-label',
    `Your rating for ${episodeCode(ep)} ${ep.name}: ${current ? `${current} of 5` : 'not rated'}`);

  for (let value = 1; value <= 5; value += 1) {
    const star = el('button', 'star');
    star.type = 'button';
    star.dataset.id = ep.id;
    star.dataset.value = value;
    star.classList.toggle('is-on', value <= current);
    star.setAttribute('aria-label',
      value === current ? `Remove your ${value}-star rating` : `Rate ${value} out of 5`);
    star.setAttribute('aria-pressed', String(value === current));
    star.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;
    stars.append(star);
  }
  wrap.append(stars);
  return wrap;
}

function setRating(id, value) {
  if (!Account.requireUser('Sign in to rate episodes. Your ratings are saved to your account.')) return;

  // Clicking your current rating again removes it.
  const before = { stars: myRating(id), watched: state.watched.has(id) };
  const stars = before.stars === value ? null : value;
  if (stars) state.ratings[id] = stars;
  else delete state.ratings[id];
  // Rating an episode means you have seen it.
  const alsoWatched = Boolean(stars) && !before.watched;
  if (alsoWatched) state.watched.add(id);
  redrawEpisode(id, value);

  (async () => {
    try {
      await Account.saveRating(id, stars);
      if (alsoWatched) await Account.saveWatched(id, true);
      await Account.refreshFans();
      updateFanBadge(id);
    } catch (error) {
      // Put the screen back the way it was, and say so.
      if (before.stars) state.ratings[id] = before.stars;
      else delete state.ratings[id];
      if (!before.watched) state.watched.delete(id);
      redrawEpisode(id, value);
      Account.toast('Your rating could not be saved. Check your connection and try again.');
    }
  })();
}

function redrawEpisode(id, focusValue) {
  renderSeasons();
  renderProgress();
  if (state.sort === 'mine' || state.hideWatched) {
    renderEpisodes();
    return;
  }
  // Redraw only this row, keeping keyboard focus on the same star.
  const row = document.querySelector(`.ep[data-id="${id}"]`);
  if (!row) return;
  const ep = state.episodes.find((e) => e.id === id);
  row.querySelector('.your-rating').replaceWith(renderStars(ep));
  row.querySelector('input[data-id]').checked = state.watched.has(id);
  row.classList.toggle('is-watched', state.watched.has(id));
  const again = row.querySelector(`.star[data-value="${focusValue}"]`);
  if (again && document.activeElement && document.activeElement.closest('.ep') === row) again.focus();
}

/* ---------- Community ratings from everyone with an account ---------- */

function fanBadge(id) {
  const badge = el('span', 'fans');
  badge.dataset.fans = id;
  fillFanBadge(badge, id);
  return badge;
}

function fillFanBadge(badge, id) {
  const fan = Account.fanRating(id);
  badge.replaceChildren();
  badge.hidden = !fan;
  if (!fan) return;
  badge.append('Fans ', el('strong', '', `${fan.average.toFixed(1)}/5`),
    ` (${fan.votes} ${fan.votes === 1 ? 'vote' : 'votes'})`);
  badge.setAttribute('aria-label',
    `Fans rate it ${fan.average.toFixed(1)} out of 5 from ${fan.votes} ${fan.votes === 1 ? 'vote' : 'votes'}`);
}

function updateFanBadge(id) {
  const badge = document.querySelector(`.fans[data-fans="${id}"]`);
  if (badge) fillFanBadge(badge, id);
}

function renderProgress() {
  const total = state.episodes.length;
  const done = state.episodes.filter((e) => state.watched.has(e.id)).length;
  $('#progress').hidden = false;
  const rated = Object.values(state.ratings);
  const ratedText = rated.length
    ? ` You rated ${rated.length}, ${(rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1)} stars on average.`
    : '';
  $('#progress-text').textContent = !Account.isSignedIn()
    ? 'Sign in to rate episodes and keep track of what you have watched.'
    : done
      ? `You have watched ${done} of ${total} episodes.${ratedText}`
      : `Rate episodes or tick them as you watch. All ${total} are waiting.`;
  $('#progress-bar').style.width = `${total ? (done / total) * 100 : 0}%`;
}

function toggleWatched(id, isWatched) {
  if (isWatched) state.watched.add(id);
  else state.watched.delete(id);
  redrawEpisode(id);
  Account.saveWatched(id, isWatched).catch(() => {
    if (isWatched) state.watched.delete(id);
    else state.watched.add(id);
    redrawEpisode(id);
    Account.toast('That change could not be saved. Check your connection and try again.');
  });
}

/* ---------- Game: guess the episode from its summary ---------- */

function maskTitle(summary, title) {
  // Hide the episode title if the summary happens to contain it.
  const parts = [];
  const lowerSummary = summary.toLowerCase();
  const lowerTitle = title.toLowerCase();
  let start = 0;
  let found = lowerSummary.indexOf(lowerTitle);
  while (found !== -1 && title.length > 3) {
    parts.push(summary.slice(start, found));
    parts.push(null); // a masked gap
    start = found + title.length;
    found = lowerSummary.indexOf(lowerTitle, start);
  }
  parts.push(summary.slice(start));
  return parts;
}

function startRound() {
  game.round = 0;
  game.score = 0;
  game.used.clear();
  game.finished = false;
  nextCase();
}

function nextCase() {
  if (game.round >= ROUND_LENGTH) {
    finishRound();
    return;
  }
  const pool = state.episodes.filter((e) => !game.used.has(e.id) && e.summary.length > 40);
  const answer = pool[Math.floor(Math.random() * pool.length)];
  game.used.add(answer.id);

  const level = LEVELS[game.level];
  let others = shuffle(state.episodes.filter((e) => e.id !== answer.id && e.name !== answer.name));
  if (level.sameSeason) {
    others = others.filter((e) => e.season === answer.season);
  } else if (level.hint) {
    // Easy: every option from a different season, so the hint narrows it down.
    const seasonsUsed = new Set([answer.season]);
    others = others.filter((e) => {
      if (seasonsUsed.has(e.season)) return false;
      seasonsUsed.add(e.season);
      return true;
    });
  }
  const options = shuffle([answer, ...others.slice(0, level.options - 1)]);

  game.round += 1;
  game.current = { answer, options };
  game.answered = false;
  renderGame();
}

function answerCase(chosenId) {
  if (game.answered) return;
  game.answered = true;
  const { answer } = game.current;
  const correct = chosenId === answer.id;
  if (correct) game.score += 1;

  for (const button of document.querySelectorAll('.option')) {
    const id = Number(button.dataset.id);
    button.disabled = true;
    if (id === answer.id) button.classList.add('is-right');
    else if (id === chosenId) button.classList.add('is-wrong');
    else button.classList.add('is-faded');
  }

  const verdict = $('#verdict');
  const where = `${episodeCode(answer)}, first aired ${formatDate(answer.airdate)}`;
  verdict.className = `verdict ${correct ? 'good' : 'bad'}`;
  verdict.textContent = correct
    ? `Correct. That is “${answer.name}”, ${where}.`
    : `Not this time. It was “${answer.name}”, ${where}.`;

  $('#next').disabled = false;
  $('#next').textContent = game.round >= ROUND_LENGTH ? 'See your score' : 'Next case';
  renderGameStatus();
  $('#next').focus();
}

function finishRound() {
  game.finished = true;
  const isBest = game.score > game.best[game.level];
  if (isBest) {
    game.best[game.level] = game.score;
    if (Account.isSignedIn()) {
      Account.saveBest(game.level, game.score)
        .catch(() => Account.toast('Your best score could not be saved. Check your connection.'));
    }
  }

  const clue = $('#clue');
  clue.textContent =
    game.score === ROUND_LENGTH ? `${game.score} out of ${ROUND_LENGTH}. Jane would be impressed.`
    : game.score >= 7 ? `${game.score} out of ${ROUND_LENGTH}. You read the room well.`
    : game.score >= 4 ? `${game.score} out of ${ROUND_LENGTH}. A solid consultant.`
    : `${game.score} out of ${ROUND_LENGTH}. Time for a rewatch.`;

  $('#options').replaceChildren();
  const verdict = $('#verdict');
  verdict.className = 'verdict';
  const levelName = game.level[0].toUpperCase() + game.level.slice(1);
  verdict.textContent = (isBest
    ? `That is your new best score on ${levelName}.`
    : `Your best on ${levelName} is still ${game.best[game.level]}.`) +
    (Account.isSignedIn() ? '' : ' Sign in to keep your best scores.');
  $('#hint').hidden = true;
  $('#next').textContent = 'Play again';
  $('#next').disabled = false;
  renderGameStatus();
}

function renderGameStatus() {
  const status = [
    ['#game-round', game.finished ? 'Round over' : 'Case ', game.finished ? '' : `${game.round} of ${ROUND_LENGTH}`],
    ['#game-score', 'Score ', String(game.score)],
    ['#game-best', 'Best ', String(game.best[game.level])],
  ];
  for (const [selector, label, value] of status) {
    const p = $(selector);
    p.replaceChildren(document.createTextNode(label));
    if (value) p.append(el('strong', '', value));
  }
}

function renderGame() {
  $('#game-box').hidden = false;
  const { answer, options } = game.current;

  const clue = $('#clue');
  clue.replaceChildren();
  for (const part of maskTitle(answer.summary, answer.name)) {
    if (part === null) {
      const gap = el('span', 'masked', 'hidden');
      gap.setAttribute('aria-label', 'title hidden');
      clue.append(gap);
    } else {
      clue.append(document.createTextNode(part));
    }
  }

  const level = LEVELS[game.level];
  const hint = $('#hint');
  hint.hidden = !level.hint;
  if (level.hint) {
    hint.replaceChildren(document.createTextNode('Hint: '),
      el('strong', '', `season ${answer.season}`),
      document.createTextNode(`, first aired in ${answer.airdate.slice(0, 4)}.`));
  }

  const box = $('#options');
  box.replaceChildren();
  box.classList.toggle('three', options.length === 3);
  for (const option of options) {
    const button = el('button', 'option', option.name);
    button.type = 'button';
    button.dataset.id = option.id;
    box.append(button);
  }

  const verdict = $('#verdict');
  verdict.className = 'verdict';
  verdict.textContent = '';
  $('#next').disabled = true;
  $('#next').textContent = game.round >= ROUND_LENGTH ? 'See your score' : 'Next case';
  renderGameStatus();
}

function renderLevels() {
  for (const button of document.querySelectorAll('.level')) {
    button.setAttribute('aria-pressed', String(button.dataset.level === game.level));
  }
  $('#level-note').textContent = LEVELS[game.level].note;
}

/* ---------- Cast ---------- */

function renderCast() {
  const list = $('#cast-list');
  list.replaceChildren();
  for (const member of state.cast) {
    const item = el('li');
    const name = el('a', 'cast-character', member.character);
    name.href = member.url;
    name.target = '_blank';
    name.rel = 'noopener';
    item.append(name, el('p', 'cast-actor', `played by ${member.actor}`));
    list.append(item);
  }
}

/* ---------- Wiring ---------- */

function bindEvents() {
  $('#seasons').addEventListener('click', (event) => {
    const button = event.target.closest('.season');
    if (!button) return;
    const value = button.dataset.season;
    state.season = value === 'all' ? 'all' : Number(value);
    renderSeasons();
    renderEpisodes();
  });

  $('#search').addEventListener('input', (event) => {
    state.query = event.target.value;
    renderEpisodes();
  });

  $('#hide-watched').addEventListener('change', (event) => {
    state.hideWatched = event.target.checked;
    renderEpisodes();
  });

  $('#sort').addEventListener('change', (event) => {
    state.sort = event.target.value;
    renderEpisodes();
  });

  $('#episode-list').addEventListener('change', (event) => {
    if (!event.target.matches('input[data-id]')) return;
    if (!Account.requireUser('Sign in to keep track of the episodes you have watched.')) {
      event.target.checked = !event.target.checked;   // undo the tick
      return;
    }
    toggleWatched(Number(event.target.dataset.id), event.target.checked);
  });

  $('#options').addEventListener('click', (event) => {
    const button = event.target.closest('.option');
    if (button) answerCase(Number(button.dataset.id));
  });

  $('#next').addEventListener('click', () => {
    if (game.finished) startRound();
    else nextCase();
  });

  $('#game-box').addEventListener('click', (event) => {
    const button = event.target.closest('.level');
    if (!button || button.dataset.level === game.level) return;
    game.level = button.dataset.level;
    renderLevels();
    startRound();
  });

  $('#episode-list').addEventListener('click', (event) => {
    const star = event.target.closest('.star');
    if (star) setRating(Number(star.dataset.id), Number(star.dataset.value));
  });

  $('#retry').addEventListener('click', () => init({ forceRefresh: true }));
}

function showError() {
  $('#facts').textContent = 'The case files could not be loaded.';
  $('#source').textContent = '';
  $('#notice').hidden = false;
  $('#notice-text').textContent =
    'TVmaze could not be reached, and there is no saved copy yet. Check your internet connection, then try again.';
  $('#retry').hidden = false;
}

async function init(options) {
  $('#notice').hidden = true;
  try {
    const { show, source, savedAt } = await loadShow(options);
    state.show = show;
    state.episodes = show.episodes;
    state.cast = show.cast;

    renderHero(source, savedAt);
    renderSeasons();
    $('#tools').hidden = false;
    renderEpisodes();
    renderProgress();
    renderCast();
    renderLevels();
    startRound();
  } catch (err) {
    console.error(err);
    showError();
  }
}

/* ---------- Your account's data arrives (or you sign out) ---------- */

function applyPersonalData(data) {
  state.ratings = data ? { ...data.ratings } : {};
  state.watched = new Set(data ? data.watched : []);
  game.best = { easy: 0, medium: 0, hard: 0, ...(data ? data.best : {}) };
  if (!state.episodes.length) return;   // the episodes are still loading
  renderSeasons();
  renderEpisodes();
  renderProgress();
  renderGameStatus();
}

bindEvents();
Account.start(applyPersonalData).then(() => {
  if (state.episodes.length) renderEpisodes();   // show community ratings
});
init();
