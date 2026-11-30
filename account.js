'use strict';

/* Accounts for the fan guide, using Supabase.

   - Sign up with email and password. Supabase emails a confirmation link;
     the account works after that link is opened.
   - Sign in, sign out, and reset a forgotten password by email.
   - Save ratings, watched episodes and best game scores to the account
     (tables and security rules: supabase/schema.sql).
   - Read the community average rating of every episode.

   app.js talks to this file only through the Account object at the bottom. */

const Account = (() => {
  const config = window.MOOVIE_CONFIG || {};
  const configured =
    /^https:\/\/\S+/.test(config.supabaseUrl || '') &&
    /^(sb_publishable_|eyJ)/.test(config.supabasePublishableKey || '');

  // Read what an email link put in the address before Supabase tidies it up.
  const linkParams = new URLSearchParams(location.hash.slice(1));
  const cameFromConfirmLink = linkParams.get('type') === 'signup';
  const linkError = linkParams.get('error_description');

  const client = configured && window.supabase
    ? window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey)
    : null;

  const PAGE_URL = location.origin + location.pathname;
  const MIN_PASSWORD = 8;
  const $ = (selector) => document.querySelector(selector);

  let user = null;
  let onPersonalData = () => {};
  let fans = new Map();          // episode id -> { average, votes }
  let currentView = 'signin';
  let pendingEmail = '';

  /* ---------- Small helpers ---------- */

  function toast(message) {
    const box = $('#toast');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { box.hidden = true; }, 6000);
  }

  function friendlyError(error) {
    const text = String((error && error.message) || '').toLowerCase();
    if (text.includes('invalid login')) {
      return 'That email and password do not match. Try again, or reset your password.';
    }
    if (text.includes('not confirmed')) {
      return 'Confirm your email first: open the link we sent you. You can send it again below.';
    }
    if (text.includes('already registered') || text.includes('already been registered')) {
      return 'There is already an account with this email. Sign in instead.';
    }
    if ((error && error.status === 429) || text.includes('rate limit')) {
      return 'Too many emails were sent in a short time. Wait a few minutes and try again.';
    }
    if (text.includes('password should') || text.includes('weak password')) {
      return `Choose a stronger password: at least ${MIN_PASSWORD} characters.`;
    }
    if (text.includes('fetch') || text.includes('network')) {
      return 'The account service could not be reached. Check your connection and try again.';
    }
    return (error && error.message) || 'Something went wrong. Try again.';
  }

  /* ---------- The account dialog ---------- */

  const VIEWS = {
    signin: {
      title: 'Sign in',
      fields: ['email', 'password'],
      passwordAutocomplete: 'current-password',
      submit: 'Sign in',
      links: [['signup', 'Create an account'], ['forgot', 'Forgot your password?']],
    },
    signup: {
      title: 'Create an account',
      fields: ['email', 'password', 'password2'],
      passwordAutocomplete: 'new-password',
      submit: 'Create account',
      links: [['signin', 'I already have an account']],
    },
    forgot: {
      title: 'Reset your password',
      fields: ['email'],
      submit: 'Send reset link',
      links: [['signin', 'Back to sign in']],
    },
    reset: {
      title: 'Choose a new password',
      fields: ['password', 'password2'],
      passwordAutocomplete: 'new-password',
      submit: 'Save new password',
      links: [],
    },
    sent: {
      title: 'Check your email',
      fields: [],
      links: [['signin', 'Back to sign in']],
    },
  };

  function showView(view, { note = '', message = '', error = '' } = {}) {
    currentView = view;
    const spec = VIEWS[view];
    $('#account-title').textContent = spec.title;

    const noteBox = $('#account-note');
    noteBox.textContent = note;
    noteBox.hidden = !note;

    const form = $('#account-form');
    form.hidden = spec.fields.length === 0;
    for (const name of ['email', 'password', 'password2']) {
      $(`#field-${name}`).hidden = !spec.fields.includes(name);
      $(`#acc-${name}`).required = spec.fields.includes(name);
    }
    $('#acc-password').autocomplete = spec.passwordAutocomplete || 'current-password';
    $('#acc-password').value = '';
    $('#acc-password2').value = '';
    $('#account-submit').textContent = spec.submit || '';
    $('#account-submit').disabled = false;
    $('#account-error').textContent = error;

    const messageBox = $('#account-message');
    messageBox.textContent = message;
    messageBox.hidden = !message;

    const links = $('#account-links');
    links.replaceChildren();
    for (const [target, label] of spec.links) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'link-btn';
      button.dataset.view = target;
      button.textContent = label;
      links.append(button);
    }
    if (view === 'sent' && pendingEmail) addResendButton();
  }

  function addResendButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-btn';
    button.dataset.action = 'resend';
    button.textContent = 'Send the confirmation link again';
    $('#account-links').prepend(button);
  }

  function open(view = 'signin', note = '') {
    showView(view, { note });
    const dialog = $('#account');
    if (!dialog.open) dialog.showModal();
    const first = dialog.querySelector('.field:not([hidden]) input');
    if (first) first.focus();
  }

  function close() {
    const dialog = $('#account');
    if (dialog.open) dialog.close();
  }

  function setBusy(busy, label) {
    const button = $('#account-submit');
    button.disabled = busy;
    if (label) button.textContent = label;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const email = $('#acc-email').value.trim();
    const password = $('#acc-password').value;
    const password2 = $('#acc-password2').value;
    const spec = VIEWS[currentView];
    const showError = (text) => { $('#account-error').textContent = text; };

    if (spec.fields.includes('email') && !$('#acc-email').checkValidity()) {
      showError('Enter a valid email address, like name@example.com.');
      return;
    }
    if (spec.fields.includes('password') && password.length < MIN_PASSWORD) {
      showError(`Your password needs at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (spec.fields.includes('password2') && password !== password2) {
      showError('The two passwords do not match.');
      return;
    }
    showError('');

    try {
      if (currentView === 'signin') {
        setBusy(true, 'Signing in…');
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        close();
        toast('You are signed in.');
      } else if (currentView === 'signup') {
        setBusy(true, 'Creating account…');
        const { data, error } = await client.auth.signUp({
          email, password, options: { emailRedirectTo: PAGE_URL },
        });
        if (error) throw error;
        if (data.session) {           // email confirmation switched off
          close();
          toast('Your account is ready and you are signed in.');
        } else {
          pendingEmail = email;
          showView('sent', {
            message: `We sent a confirmation link to ${email}. Open it to activate your account; ` +
              'it brings you back here, signed in. If it has not arrived in a few minutes, check your spam folder.',
          });
        }
      } else if (currentView === 'forgot') {
        setBusy(true, 'Sending…');
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: PAGE_URL });
        if (error) throw error;
        pendingEmail = '';
        showView('sent', {
          message: `If there is an account for ${email}, we sent it a link to choose a new password. ` +
            'Check your spam folder too.',
        });
      } else if (currentView === 'reset') {
        setBusy(true, 'Saving…');
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        close();
        toast('Your new password is saved. You are signed in.');
      }
    } catch (error) {
      setBusy(false, spec.submit);
      showError(friendlyError(error));
      if (currentView === 'signin' && String(error.message).toLowerCase().includes('not confirmed')) {
        pendingEmail = email;
        if (!$('#account-links [data-action="resend"]')) addResendButton();
      }
    }
  }

  async function resend() {
    const { error } = await client.auth.resend({
      type: 'signup', email: pendingEmail, options: { emailRedirectTo: PAGE_URL },
    });
    $('#account-error').textContent = error ? friendlyError(error) : '';
    if (!error) {
      showView('sent', { message: `We sent a new confirmation link to ${pendingEmail}.` });
    }
  }

  /* ---------- The bar in the section tabs ---------- */

  function renderBar() {
    const who = $('#account-who');
    const button = $('#account-button');
    if (!client) {
      who.hidden = true;
      button.textContent = 'Sign in';
      return;
    }
    who.hidden = !user;
    who.textContent = user ? user.email : '';
    button.textContent = user ? 'Sign out' : 'Sign in';
  }

  /* ---------- Data saved to the account ---------- */

  async function loadPersonal() {
    const [ratings, watched, scores] = await Promise.all([
      client.from('episode_ratings').select('episode_id, stars'),
      client.from('watched_episodes').select('episode_id'),
      client.from('game_scores').select('level, best'),
    ]);
    for (const result of [ratings, watched, scores]) {
      if (result.error) throw result.error;
    }
    return {
      ratings: Object.fromEntries(ratings.data.map((r) => [r.episode_id, r.stars])),
      watched: watched.data.map((w) => w.episode_id),
      best: Object.fromEntries(scores.data.map((s) => [s.level, s.best])),
    };
  }

  // Earlier versions kept progress in this browser only. Move it into the
  // account the first time someone signs in here, then forget the local copy.
  async function importLocalProgress(data) {
    const read = (key, fallback) => {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
    };
    const localRatings = read('moovie:ratings', {});
    const localWatched = read('moovie:watched', []);
    const localBest = read('moovie:best-scores', {});
    const newRatings = Object.entries(localRatings)
      .filter(([id]) => !(id in data.ratings))
      .map(([id, stars]) => ({ user_id: user.id, episode_id: Number(id), stars }));
    const newWatched = localWatched
      .filter((id) => !data.watched.includes(id))
      .map((id) => ({ user_id: user.id, episode_id: id }));
    const betterBest = Object.entries(localBest)
      .filter(([level, best]) => best > (data.best[level] || 0))
      .map(([level, best]) => ({ user_id: user.id, level, best }));
    if (!newRatings.length && !newWatched.length && !betterBest.length) return data;

    const results = await Promise.all([
      newRatings.length ? client.from('episode_ratings').upsert(newRatings) : { error: null },
      newWatched.length ? client.from('watched_episodes').upsert(newWatched) : { error: null },
      betterBest.length ? client.from('game_scores').upsert(betterBest) : { error: null },
    ]);
    if (results.some((r) => r.error)) return data;   // keep the local copy, try next time
    for (const key of ['moovie:ratings', 'moovie:watched', 'moovie:best-scores']) {
      try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    }
    toast('The progress saved in this browser was added to your account.');
    return loadPersonal();
  }

  async function afterAuthChange(event, session) {
    const next = session ? session.user : null;
    if (linkError && event === 'INITIAL_SESSION') {
      // An expired or already-used email link brought the visitor here.
      const message = `${linkError}. ${next ? 'You are still signed in.' : 'Sign in, or ask for a new link.'}`;
      if (next) toast(message);
      else open('signin', message);
    }
    if (event === 'PASSWORD_RECOVERY') {
      user = next;
      renderBar();
      open('reset', 'You opened a password reset link. Choose a new password for your account.');
    }
    if ((next && next.id) === (user && user.id) && event !== 'INITIAL_SESSION') return;
    user = next;
    renderBar();
    if (!user) {
      onPersonalData(null);
      return;
    }
    if (cameFromConfirmLink && event === 'INITIAL_SESSION') toast('Your email is confirmed. Welcome!');
    try {
      onPersonalData(await importLocalProgress(await loadPersonal()));
    } catch (error) {
      onPersonalData(null);
      toast('Your saved progress could not be loaded. Reload the page to try again.');
    }
  }

  async function refreshFans() {
    if (!client) return;
    const { data, error } = await client.rpc('fan_ratings');
    if (error || !Array.isArray(data)) return;
    fans = new Map(data.map((row) => [row.episode_id, { average: Number(row.average), votes: row.votes }]));
  }

  /* ---------- What app.js uses ---------- */

  function start(onData) {
    onPersonalData = onData;
    $('#account-form').addEventListener('submit', handleSubmit);
    $('#account-links').addEventListener('click', (event) => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.dataset.action === 'resend') resend();
      else if (target.dataset.view) open(target.dataset.view);
    });
    $('#account-button').addEventListener('click', async () => {
      if (!client) {
        toast('Accounts are not set up yet: add the Supabase details to config.js (see the README).');
      } else if (user) {
        await client.auth.signOut();
        toast('You are signed out.');
      } else {
        open('signin');
      }
    });
    renderBar();

    if (linkError) history.replaceState(null, '', PAGE_URL);
    if (!client) {
      onPersonalData(null);
      return Promise.resolve();
    }
    client.auth.onAuthStateChange((event, session) => {
      // Supabase advises not to await other Supabase calls inside this callback.
      setTimeout(() => afterAuthChange(event, session), 0);
    });
    return refreshFans();
  }

  // Returns true if someone is signed in; otherwise explains why to sign in.
  function requireUser(reason) {
    if (user) return true;
    if (!client) {
      toast('Accounts are not set up yet: add the Supabase details to config.js (see the README).');
    } else {
      open('signin', reason);
    }
    return false;
  }

  async function check(promise) {
    const { error } = await promise;
    if (error) throw error;
  }

  return {
    start,
    requireUser,
    isSignedIn: () => Boolean(user),
    toast,
    refreshFans,
    fanRating: (episodeId) => fans.get(episodeId) || null,
    saveRating: (episodeId, stars) => check(stars
      ? client.from('episode_ratings').upsert({
        user_id: user.id, episode_id: episodeId, stars, updated_at: new Date().toISOString(),
      })
      : client.from('episode_ratings').delete().eq('episode_id', episodeId)),
    saveWatched: (episodeId, watched) => check(watched
      ? client.from('watched_episodes').upsert({ user_id: user.id, episode_id: episodeId })
      : client.from('watched_episodes').delete().eq('episode_id', episodeId)),
    saveBest: (level, best) => check(
      client.from('game_scores').upsert({
        user_id: user.id, level, best, updated_at: new Date().toISOString(),
      })),
  };
})();
