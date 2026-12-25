'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const state = {
  token: localStorage.getItem('reeltalk_token') || '',
  user: null,
  watchlist: new Set(),
  following: new Set(),
  movies: [],
  genres: ['All'],
  genre: 'All',
  search: '',
  sort: 'popular',
  currentMovieId: null,
  authMode: 'register',
  myRating: 0,
};

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, 3200);
}
async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
function stars(rating) {
  if (!rating) return '<span class="muted">No ratings yet</span>';
  const full = Math.round(rating);
  return `<span class="stars" aria-label="${rating} out of 5">${'★'.repeat(full)}${'☆'.repeat(5 - full)}</span>`;
}
const REACTION_LABELS = { loved:'😍 Loved it', liked:'👍 Liked', meh:'😐 Meh', notforme:'👎 Not for me' };
function reactionBar(movie) {
  return `<div class="reaction-bar" aria-label="React to this movie">${Object.entries(REACTION_LABELS).map(([k,label]) =>
    `<button class="btn small ${movie.myReaction===k?'on':''}" data-react-movie="${movie.id}" data-reaction="${k}">${label} ${movie.reactions?.[k]||0}</button>`).join('')}</div>`;
}
function commentReactions(c) {
  return `<span class="comment-reactions">${Object.entries(REACTION_LABELS).map(([k,label]) =>
    `<button class="linklike ${c.myReaction===k?'on':''}" data-react-comment="${c.id}" data-reaction="${k}" title="${label}">${label.split(' ')[0]} ${c.reactions?.[k]||0}</button>`).join('')}</span>`;
}
function initials(title) {
  return title.replace(/^(The|A|An)\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function poster(movie, extra = '') {
  return `<div class="poster" style="--hue:${Number(movie.hue) || 0}" ${extra}>
    <div class="initials">${esc(initials(movie.title))}</div>
    <div class="p-title">${esc(movie.title)}</div>
    <div class="p-meta">${movie.year} · ${esc(movie.genre)} · ${movie.runtime} min</div>
  </div>`;
}
function timeAgo(iso) {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 3600) return Math.max(1, Math.floor(s / 60)) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 30) return Math.floor(s / 86400) + 'd ago';
  return new Date(iso).toLocaleDateString();
}
function requireLogin(action) {
  if (state.user) return true;
  toast(`Sign in to ${action}.`);
  openAuth('register');
  return false;
}

/* ---------- views ---------- */
function show(view) {
  for (const v of ['discover', 'movie', 'community', 'watchlist']) {
    $('#view-' + v).hidden = v !== view;
  }
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$$('[data-nav]').forEach((el) => el.addEventListener('click', (e) => {
  e.preventDefault();
  const view = el.dataset.nav;
  if (view === 'community') loadCommunity();
  if (view === 'watchlist') renderWatchlist();
  show(view);
}));

/* ---------- auth ---------- */
function renderAuth() {
  const area = $('#authArea');
  if (state.user) {
    area.innerHTML = `<span class="user-chip"><span class="avatar">${esc(state.user.displayName[0].toUpperCase())}</span>${esc(state.user.displayName)}</span>
      <button class="btn ghost small" id="logoutBtn">Sign out</button>`;
    $('#logoutBtn').addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* token cleared locally anyway */ }
      state.token = ''; state.user = null; state.watchlist.clear(); state.following.clear();
      localStorage.removeItem('reeltalk_token');
      renderAuth(); renderMovies(); toast('Signed out. See you at the movies.');
      show('discover');
    });
  } else {
    area.innerHTML = '<button class="btn primary" id="loginBtn">Join / Sign in</button>';
    $('#loginBtn').addEventListener('click', () => openAuth('register'));
  }
}
function openAuth(mode) {
  state.authMode = mode;
  $('#authModal').hidden = false;
  $('#tabRegister').classList.toggle('active', mode === 'register');
  $('#tabLogin').classList.toggle('active', mode === 'login');
  $('#displayNameRow').hidden = mode === 'login';
  $('#authTitle').textContent = mode === 'register' ? 'Join ReelTalk' : 'Welcome back';
  $('#authSubmit').textContent = mode === 'register' ? 'Create my account' : 'Sign in';
  $('#authError').textContent = '';
  $('#authUsername').focus();
}
$('#tabRegister').addEventListener('click', () => openAuth('register'));
$('#tabLogin').addEventListener('click', () => openAuth('login'));
$$('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('.modal').hidden = true; }));
$$('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));

$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#authError').textContent = '';
  try {
    const data = await api('/api/auth/' + state.authMode, {
      method: 'POST',
      body: {
        displayName: $('#authDisplayName').value,
        username: $('#authUsername').value,
        password: $('#authPassword').value,
      },
    });
    state.token = data.token;
    localStorage.setItem('reeltalk_token', data.token);
    await loadMe();
    $('#authModal').hidden = true;
    renderAuth(); renderMovies();
    toast(state.authMode === 'register' ? `Welcome to ReelTalk, ${state.user.displayName}!` : `Welcome back, ${state.user.displayName}!`);
    if (state.currentMovieId && !$('#view-movie').hidden) openMovie(state.currentMovieId);
  } catch (err) {
    $('#authError').textContent = err.message;
  }
});
async function loadMe() {
  const data = await api('/api/auth/me');
  state.user = data.user;
  state.watchlist = new Set(data.watchlist || []);
  state.following = new Set(data.following || []);
  if (!data.user && state.token) { state.token = ''; localStorage.removeItem('reeltalk_token'); }
}

/* ---------- discover ---------- */
function movieCard(movie) {
  const saved = state.watchlist.has(movie.id);
  return `<article class="card">
    <div data-open="${movie.id}">${poster(movie)}</div>
    <div class="card-body">
      <h3 data-open="${movie.id}">${esc(movie.title)}</h3>
      <div class="meta">${movie.year} · ${esc(movie.genre)} · dir. ${esc(movie.director)}</div>
      <div class="score">${stars(movie.communityRating)} ${movie.communityRating ? movie.communityRating.toFixed(1) : ''}
        <span class="muted">(${movie.reviewCount} review${movie.reviewCount === 1 ? '' : 's'})</span></div>
      <div class="card-actions">
        <button class="btn small primary" data-open="${movie.id}">Discuss</button>
        <button class="btn small ${saved ? 'saved' : ''}" data-watch="${movie.id}">${saved ? '✓ Watchlist' : '＋ Watchlist'}</button>
      </div>
    </div>
  </article>`;
}
function bindCards(root) {
  $$('[data-open]', root).forEach((el) => el.addEventListener('click', () => openMovie(el.dataset.open)));
  $$('[data-watch]', root).forEach((el) => el.addEventListener('click', () => toggleWatchlist(el.dataset.watch)));
}
async function toggleWatchlist(movieId) {
  if (!requireLogin('save movies to your watchlist')) return;
  try {
    const data = await api(`/api/movies/${movieId}/watchlist`, { method: 'POST' });
    if (data.inWatchlist) state.watchlist.add(movieId); else state.watchlist.delete(movieId);
    toast(data.inWatchlist ? 'Saved to your watchlist.' : 'Removed from your watchlist.');
    renderMovies();
    if (!$('#view-watchlist').hidden) renderWatchlist();
    if (!$('#view-movie').hidden && state.currentMovieId === movieId) openMovie(movieId);
  } catch (err) { toast(err.message); }
}
function renderMovies() {
  const grid = $('#movieGrid');
  grid.innerHTML = state.movies.map(movieCard).join('');
  $('#emptyState').hidden = state.movies.length > 0;
  bindCards(grid);
  const featured = [...state.movies].sort((a, b) => b.reviewCount - a.reviewCount)[0];
  if (featured) {
    $('#heroCard').innerHTML = poster(featured) +
      `<p class="muted small" style="text-align:center">Most discussed right now — tap to join in</p>`;
    $('#heroCard').onclick = () => openMovie(featured.id);
  }
}
function renderChips() {
  $('#genreChips').innerHTML = state.genres.map((g) =>
    `<button class="chip ${g === state.genre ? 'active' : ''}" data-genre="${esc(g)}">${esc(g)}</button>`).join('');
  $$('[data-genre]').forEach((b) => b.addEventListener('click', () => {
    state.genre = b.dataset.genre; renderChips(); loadMovies();
  }));
}
async function loadMovies() {
  const params = new URLSearchParams({ search: state.search, genre: state.genre, sort: state.sort });
  const data = await api('/api/movies?' + params);
  state.movies = data.movies;
  if (state.genres.length === 1) {
    state.genres = ['All', ...data.genres];
    renderChips();
    $('#mGenre').innerHTML = data.genres.map((g) => `<option>${esc(g)}</option>`).join('');
  }
  renderMovies();
}
async function loadStats() {
  const data = await api('/api/community');
  const s = data.stats;
  $('#stats').innerHTML = `
    <span><strong>${s.movies}</strong>movies</span>
    <span><strong>${s.reviews}</strong>reviews</span>
    <span><strong>${s.comments}</strong>comments</span>
    <span><strong>${s.members}</strong>members</span>`;
}
$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.search = $('#searchInput').value.trim();
  loadMovies();
});
$('#searchInput').addEventListener('input', (e) => {
  state.search = e.target.value.trim();
  clearTimeout(e.target._t);
  e.target._t = setTimeout(loadMovies, 300);
});
$('#sortSelect').addEventListener('change', (e) => { state.sort = e.target.value; loadMovies(); });

/* ---------- movie detail + reviews ---------- */
function reviewHtml(review, movie) {
  const mine = state.user && review.userId === state.user.id;
  const following = state.following.has(review.userId);
  return `<article class="review" id="review-${review.id}">
    <div class="review-head">
      <span class="avatar">${esc((review.author?.displayName || '?')[0].toUpperCase())}</span>
      <div class="who"><strong>${esc(review.author?.displayName || 'Member')}</strong>
        <small>@${esc(review.author?.username || '')} · ${timeAgo(review.createdAt)}${movie ? ' · on <strong>' + esc(movie.title) + '</strong>' : ''}</small></div>
      ${stars(review.rating)}
      ${review.spoiler ? '<span class="spoiler-tag">Spoilers</span>' : ''}
      ${!mine && state.user ? `<button class="btn small ${following ? 'saved' : ''}" data-follow="${review.userId}">${following ? 'Following' : 'Follow'}</button>` : ''}
    </div>
    <h4>${esc(review.title)}</h4>
    <p class="${review.spoiler ? 'spoiler-body' : ''}" ${review.spoiler ? 'title="Tap to reveal spoilers" data-spoiler' : ''}>${esc(review.body)}</p>
    <div class="review-actions">
      <button class="btn small ${review.likedByMe ? 'liked' : ''}" data-like-review="${review.id}">♥ ${review.likeCount}</button>
      <button class="btn small" data-toggle-comments="${review.id}">💬 ${review.comments.length} comment${review.comments.length === 1 ? '' : 's'}</button>
      ${mine ? `<button class="btn small" data-delete-review="${review.id}">Delete my review</button>` : ''}
    </div>
    <div class="comments" id="comments-${review.id}">
      ${review.comments.map((c) => `<div class="comment">
        <span class="avatar">${esc((c.author?.displayName || '?')[0].toUpperCase())}</span>
        <div class="bubble"><strong>${esc(c.author?.displayName || 'Member')}</strong> <small>${timeAgo(c.createdAt)}</small>
          <div>${esc(c.body)}</div>
          <button class="linklike" data-like-comment="${c.id}">♥ ${c.likeCount}</button> ${commentReactions(c)}
        </div></div>`).join('')}
      <form class="comment-form" data-comment-form="${review.id}">
        <input name="body" maxlength="1000" placeholder="${state.user ? 'Reply to this review…' : 'Sign in to reply…'}" aria-label="Write a comment">
        <button class="btn small primary" type="submit">Reply</button>
      </form>
    </div>
  </article>`;
}
function bindReviews(root, movieId) {
  $$('[data-spoiler]', root).forEach((el) => el.addEventListener('click', () => el.classList.toggle('revealed')));
  $$('[data-like-review]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!requireLogin('like reviews')) return;
    try {
      const d = await api(`/api/reviews/${b.dataset.likeReview}/like`, { method: 'POST' });
      b.textContent = '♥ ' + d.likeCount;
      b.classList.toggle('liked', d.likedByMe);
    } catch (err) { toast(err.message); }
  }));
  $$('[data-like-comment]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!requireLogin('like comments')) return;
    try {
      const d = await api(`/api/comments/${b.dataset.likeComment}/like`, { method: 'POST' });
      b.textContent = '♥ ' + d.likeCount;
    } catch (err) { toast(err.message); }
  }));
  $$('[data-react-comment]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!requireLogin('react to comments')) return;
    try { await api(`/api/comments/${b.dataset.reactComment}/react`, { method:'POST', body:{ reaction:b.dataset.reaction } });
      if (movieId) openMovie(movieId); else loadCommunity();
    } catch (err) { toast(err.message); }
  }));
  $$('[data-follow]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!requireLogin('follow reviewers')) return;
    try {
      const d = await api(`/api/users/${b.dataset.follow}/follow`, { method: 'POST' });
      if (d.following) state.following.add(b.dataset.follow); else state.following.delete(b.dataset.follow);
      toast(d.following ? 'Following this reviewer.' : 'Unfollowed.');
      if (movieId) openMovie(movieId); else loadCommunity();
    } catch (err) { toast(err.message); }
  }));
  $$('[data-delete-review]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete your review and its comments?')) return;
    try {
      await api(`/api/reviews/${b.dataset.deleteReview}`, { method: 'DELETE' });
      toast('Review deleted.');
      if (movieId) openMovie(movieId); loadMovies(); loadStats();
    } catch (err) { toast(err.message); }
  }));
  $$('[data-comment-form]', root).forEach((form) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!requireLogin('comment')) return;
    const body = new FormData(form).get('body');
    try {
      await api(`/api/reviews/${form.dataset.commentForm}/comments`, { method: 'POST', body: { body } });
      toast('Comment posted.');
      if (movieId) openMovie(movieId); else loadCommunity();
      loadStats();
    } catch (err) { toast(err.message); }
  }));
  $$('[data-toggle-comments]', root).forEach((b) => b.addEventListener('click', () => {
    const box = $('#comments-' + b.dataset.toggleComments);
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.querySelector('input')?.focus();
  }));
}

async function openMovie(movieId) {
  state.currentMovieId = movieId;
  show('movie');
  $('#movieDetail').innerHTML = '<p class="muted">Loading…</p>';
  try {
    const data = await api('/api/movies/' + movieId);
    const m = data.movie;
    const myReview = state.user && data.reviews.find((r) => r.userId === state.user.id);
    state.myRating = myReview ? myReview.rating : 0;
    $('#movieDetail').innerHTML = `
      <div class="detail-head">
        ${poster(m)}
        <div>
          <p class="eyebrow">${esc(m.genre)} · ${m.year}</p>
          <h2>${esc(m.title)}</h2>
          <div class="score">${stars(m.communityRating)} ${m.communityRating ? m.communityRating.toFixed(1) + ' / 5' : ''}
            <span class="muted">from ${m.reviewCount} community review${m.reviewCount === 1 ? '' : 's'}${m.criticScore ? ' · Critics ' + m.criticScore.toFixed(1) + '/10' : ''}</span></div>
          <p class="synopsis">${esc(m.synopsis)}</p>
          <p class="meta"><strong>Director:</strong> ${esc(m.director)}<br><strong>Cast:</strong> ${esc(m.cast)}<br><strong>Runtime:</strong> ${m.runtime} minutes</p>
          <div class="detail-actions">
            <button class="btn ${data.inWatchlist ? 'saved' : ''}" data-watch="${m.id}">${data.inWatchlist ? '✓ In your watchlist' : '＋ Add to watchlist'}</button>
            <button class="btn primary" id="jumpReview">${myReview ? 'Edit my review' : 'Write a review'}</button>
            <button class="btn ghost" id="shareBtn">Share</button>
          </div>
          ${reactionBar(m)}
        </div>
      </div>

      <div class="write-review" id="writeReview">
        <h3>${myReview ? 'Your review' : 'What did you think?'}</h3>
        ${state.user ? `
        <form id="reviewForm">
          <div class="star-picker" id="starPicker" role="radiogroup" aria-label="Your rating">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n <= state.myRating ? 'on' : ''}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}
          </div>
          <label>Headline <input id="rTitle" required maxlength="110" placeholder="Sum it up in a line" value="${esc(myReview?.title || '')}"></label>
          <label>Your review <textarea id="rBody" required rows="4" maxlength="3000" placeholder="What worked, what didn't, who should watch it…">${esc(myReview?.body || '')}</textarea></label>
          <label class="check"><input type="checkbox" id="rSpoiler" ${myReview?.spoiler ? 'checked' : ''}> This review contains spoilers</label>
          <p id="reviewError" class="error" role="alert"></p>
          <button class="btn primary" type="submit">${myReview ? 'Update review' : 'Post review'}</button>
        </form>` : `<p class="muted">Join ReelTalk to rate this film and join the discussion.</p>
          <button class="btn primary" id="joinToReview">Join / Sign in</button>`}
      </div>

      <h3 class="subhead">Community reviews (${data.reviews.length})</h3>
      <div id="reviewList">${data.reviews.length ? data.reviews.map((r) => reviewHtml(r)).join('') : '<p class="empty">No reviews yet — yours could be the first.</p>'}</div>`;

    bindCards($('#movieDetail'));
    bindReviews($('#movieDetail'), movieId);
    $$('[data-react-movie]', $('#movieDetail')).forEach((b) => b.addEventListener('click', async () => {
      if (!requireLogin('react to movies')) return;
      try { await api(`/api/movies/${b.dataset.reactMovie}/react`, { method:'POST', body:{ reaction:b.dataset.reaction } }); openMovie(movieId); }
      catch (err) { toast(err.message); }
    }));
    $('#jumpReview').addEventListener('click', () => $('#writeReview').scrollIntoView({ behavior: 'smooth' }));
    $('#shareBtn').addEventListener('click', async () => {
      const text = `${m.title} (${m.year}) on ReelTalk — ${m.communityRating ? m.communityRating.toFixed(1) + '/5 from ' + m.reviewCount + ' reviews' : 'be the first to review it'}`;
      if (navigator.share) { try { await navigator.share({ title: 'ReelTalk', text, url: location.href }); } catch { /* dismissed */ } }
      else { await navigator.clipboard.writeText(text + ' ' + location.href); toast('Link copied — share it anywhere.'); }
    });
    const join = $('#joinToReview');
    if (join) join.addEventListener('click', () => openAuth('register'));
    $$('#starPicker [data-star]').forEach((b) => b.addEventListener('click', () => {
      state.myRating = Number(b.dataset.star);
      $$('#starPicker [data-star]').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= state.myRating));
    }));
    const form = $('#reviewForm');
    if (form) form.addEventListener('submit', async (e) => {
      e.preventDefault();
      $('#reviewError').textContent = '';
      if (!state.myRating) { $('#reviewError').textContent = 'Pick a star rating first.'; return; }
      try {
        const d = await api(`/api/movies/${movieId}/reviews`, {
          method: 'POST',
          body: { rating: state.myRating, title: $('#rTitle').value, body: $('#rBody').value, spoiler: $('#rSpoiler').checked },
        });
        toast(d.updated ? 'Review updated.' : 'Review posted — thanks for contributing!');
        openMovie(movieId); loadMovies(); loadStats();
      } catch (err) { $('#reviewError').textContent = err.message; }
    });
  } catch (err) {
    $('#movieDetail').innerHTML = `<p class="empty">${esc(err.message)}</p>`;
  }
}
$('#backBtn').addEventListener('click', () => show('discover'));

/* ---------- community ---------- */
async function loadCommunity() {
  try {
    const data = await api('/api/community');
    $('#leaderboard').innerHTML = data.leaderboard.map((x, i) => `<li>
      <span class="rank">${i + 1}</span>
      <span class="avatar">${esc(x.user.displayName[0].toUpperCase())}</span>
      <div class="who"><strong>${esc(x.user.displayName)}</strong><small>@${esc(x.user.username)} · ${x.reviewCount} reviews · ♥ ${x.likes} · ${x.followers} followers</small></div>
      ${state.user && x.user.id !== state.user.id ? `<button class="btn small ${state.following.has(x.user.id) ? 'saved' : ''}" data-follow="${x.user.id}">${state.following.has(x.user.id) ? 'Following' : 'Follow'}</button>` : ''}
    </li>`).join('') || '<li class="muted">No reviewers yet.</li>';
    renderPoll(data.poll);
    $('#recentReviews').innerHTML = data.recent.map((r) => reviewHtml(r, r.movie)).join('');
    bindReviews($('#view-community'), null);
    $$('#recentReviews [data-open]'); // reviews link via title text only
  } catch (err) { toast(err.message); }
}
function renderPoll(poll) {
  $('#pollQuestion').textContent = poll.question;
  $('#pollOptions').innerHTML = poll.options.map((o) => {
    const pct = poll.totalVotes ? Math.round((o.votes / poll.totalVotes) * 100) : 0;
    return `<button class="poll-option ${poll.myVote === o.movie.id ? 'mine' : ''}" data-vote="${o.movie.id}" style="--pct:${pct}%">
      <span class="bar"></span>
      <span class="row"><strong>${esc(o.movie.title)} (${o.movie.year})</strong><span>${o.votes} vote${o.votes === 1 ? '' : 's'} · ${pct}%</span></span>
    </button>`;
  }).join('');
  $('#pollMeta').textContent = poll.totalVotes + ' votes so far' + (poll.myVote ? ' · you voted — tap another film to change your vote' : ' · sign in and tap a film to vote');
  $$('[data-vote]').forEach((b) => b.addEventListener('click', async () => {
    if (!requireLogin('vote in the poll')) return;
    try {
      const d = await api('/api/poll/vote', { method: 'POST', body: { movieId: b.dataset.vote } });
      renderPoll(d.poll);
      toast('Vote counted.');
    } catch (err) { toast(err.message); }
  }));
}

/* ---------- watchlist ---------- */
async function renderWatchlist() {
  if (!state.user) {
    $('#watchlistGrid').innerHTML = '';
    $('#watchlistEmpty').hidden = false;
    $('#watchlistEmpty').innerHTML = 'Sign in to build your watchlist. <button class="linklike" onclick="document.querySelector(\'#loginBtn\')?.click()">Join / Sign in</button>';
    return;
  }
  const data = await api('/api/movies?sort=title');
  const saved = data.movies.filter((m) => state.watchlist.has(m.id));
  $('#watchlistGrid').innerHTML = saved.map(movieCard).join('');
  $('#watchlistEmpty').hidden = saved.length > 0;
  if (!saved.length) $('#watchlistEmpty').textContent = 'Nothing saved yet — tap “＋ Watchlist” on any movie.';
  bindCards($('#watchlistGrid'));
}

/* ---------- add movie ---------- */
function openMovieModal() {
  if (!requireLogin('add movies')) return;
  $('#movieModal').hidden = false;
  $('#mTitle').focus();
}
$('#addMovieBtn').addEventListener('click', openMovieModal);
$('#emptyAdd').addEventListener('click', openMovieModal);
$('#movieForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#movieError').textContent = '';
  try {
    const data = await api('/api/movies', {
      method: 'POST',
      body: {
        title: $('#mTitle').value, year: Number($('#mYear').value), genre: $('#mGenre').value,
        runtime: Number($('#mRuntime').value), director: $('#mDirector').value,
        cast: $('#mCast').value, synopsis: $('#mSynopsis').value,
      },
    });
    $('#movieModal').hidden = true;
    e.target.reset();
    toast('Movie added — now write the first review!');
    await loadMovies(); loadStats();
    openMovie(data.movie.id);
  } catch (err) { $('#movieError').textContent = err.message; }
});

/* ---------- boot ---------- */
(async function boot() {
  try {
    await loadMe();
    renderAuth();
    await loadMovies();
    loadStats();
  } catch (err) {
    toast('Could not reach the ReelTalk server. Is it running?');
  }
})();
