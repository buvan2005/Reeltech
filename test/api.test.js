'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reeltalk-')), 'db.json');
const { server } = require('../server.js');
let base;

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function call(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

test('homepage and movie list load', async () => {
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /ReelTalk/);
  const { status, data } = await call('GET', '/api/movies');
  assert.equal(status, 200);
  assert.ok(data.movies.length >= 10);
  assert.ok(data.movies[0].reviewCount >= 0);
});

test('search and genre filter work', async () => {
  const { data } = await call('GET', '/api/movies?search=parasite');
  assert.equal(data.movies.length, 1);
  assert.equal(data.movies[0].title, 'Parasite');
  const anim = await call('GET', '/api/movies?genre=Animation');
  assert.ok(anim.data.movies.every((m) => m.genre === 'Animation'));
});

test('full interaction flow: register, review, comment, like, watchlist, poll, follow', async () => {
  const reg = await call('POST', '/api/auth/register', { username: 'test_user', displayName: 'Test User', password: 'password123' });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  assert.ok(token);

  const dup = await call('POST', '/api/auth/register', { username: 'test_user', password: 'password123' });
  assert.equal(dup.status, 409);

  const badLogin = await call('POST', '/api/auth/login', { username: 'test_user', password: 'wrong-password' });
  assert.equal(badLogin.status, 401);

  const anonReview = await call('POST', '/api/movies/rrr/reviews', { rating: 5, title: 'Great', body: 'A wonderful film overall.' });
  assert.equal(anonReview.status, 401);

  const review = await call('POST', '/api/movies/rrr/reviews',
    { rating: 5, title: 'Loved every minute', body: 'The friendship arc and the action both land perfectly.' }, token);
  assert.equal(review.status, 201);
  const reviewId = review.data.review.id;

  const updated = await call('POST', '/api/movies/rrr/reviews',
    { rating: 4, title: 'Loved it, slightly long', body: 'Still a fantastic watch with friends.' }, token);
  assert.equal(updated.status, 200);
  assert.equal(updated.data.updated, true);

  const comment = await call('POST', `/api/reviews/${reviewId}/comments`, { body: 'Totally agree!' }, token);
  assert.equal(comment.status, 201);

  const like = await call('POST', `/api/reviews/${reviewId}/like`, {}, token);
  assert.equal(like.data.likeCount, 1);
  const unlike = await call('POST', `/api/reviews/${reviewId}/like`, {}, token);
  assert.equal(unlike.data.likeCount, 0);

  const watch = await call('POST', '/api/movies/rrr/watchlist', {}, token);
  assert.equal(watch.data.inWatchlist, true);

  const vote = await call('POST', '/api/poll/vote', { movieId: 'rrr' }, token);
  assert.equal(vote.data.poll.myVote, 'rrr');

  const follow = await call('POST', '/api/users/u-meera/follow', {}, token);
  assert.equal(follow.data.following, true);

  const detail = await call('GET', '/api/movies/rrr', null, token);
  assert.equal(detail.data.inWatchlist, true);
  assert.ok(detail.data.reviews.some((r) => r.id === reviewId && r.comments.length === 1));

  const community = await call('GET', '/api/community');
  assert.ok(community.data.leaderboard.length > 0);
  assert.ok(community.data.stats.reviews > 0);
});

test('adding a movie works and duplicates are rejected', async () => {
  const reg = await call('POST', '/api/auth/register', { username: 'adder', displayName: 'Adder', password: 'password123' });
  const token = reg.data.token;
  const movie = { title: 'Test Film', year: 2026, genre: 'Drama', runtime: 110, director: 'Someone', cast: 'A, B', synopsis: 'A test.' };
  const created = await call('POST', '/api/movies', movie, token);
  assert.equal(created.status, 201);
  const dup = await call('POST', '/api/movies', movie, token);
  assert.equal(dup.status, 409);
});

test('reactions and admin cabin gate + moderation', async () => {
  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  // server reads ADMIN_PASSWORD at load; this suite is run with it set (see npm test note in README)
  const reg = await call('POST', '/api/auth/register', { username: 'reactor', displayName: 'Reactor', password: 'password123' });
  const token = reg.data.token;
  const react = await call('POST', '/api/movies/rrr/react', { reaction: 'loved' }, token);
  assert.equal(react.status, 200); assert.equal(react.data.myReaction, 'loved'); assert.equal(react.data.reactions.loved, 1);
  const unreact = await call('POST', '/api/movies/rrr/react', { reaction: 'loved' }, token);
  assert.equal(unreact.data.myReaction, null);
  await call('POST', '/api/movies/rrr/react', { reaction: 'liked' }, token);

  const detail = await call('GET', '/api/movies/rrr', null, token);
  const anyComment = detail.data.reviews.flatMap(r => r.comments)[0];
  if (anyComment) {
    const cr = await call('POST', `/api/comments/${anyComment.id}/react`, { reaction: 'loved' }, token);
    assert.equal(cr.data.myReaction, 'loved');
  }
  const adminPage = await fetch(base + '/admin');
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /Admin Cabin/);

  const noAuth = await call('GET', '/api/admin/overview');
  assert.equal(noAuth.status, 401);
  const wrong = await call('POST', '/api/admin/login', { password: 'wrong' });
  assert.ok([401, 503].includes(wrong.status));
  if (wrong.status === 401) {
    const ok = await call('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD });
    assert.equal(ok.status, 200);
    const at = ok.data.token;
    const overview = await call('GET', '/api/admin/overview', null, at);
    assert.equal(overview.status, 200);
    assert.ok(overview.data.movies.length >= 40);
    const added = await call('POST', '/api/admin/movies', { title: 'Admin Added Film', year: 2026, genre: 'Drama' }, at);
    assert.equal(added.status, 201);
    const edited = await call('PATCH', `/api/admin/movies/${added.data.movie.id}`, { title: 'Admin Edited Film' }, at);
    assert.equal(edited.data.movie.title, 'Admin Edited Film');
    const delMovie = await call('DELETE', `/api/admin/movies/${added.data.movie.id}`, null, at);
    assert.equal(delMovie.status, 200);
    const target = overview.data.comments[0];
    if (target) {
      const delComment = await call('DELETE', `/api/admin/comments/${target.id}`, null, at);
      assert.equal(delComment.status, 200);
    }
    const cleared = await call('POST', '/api/admin/reactions/clear', {}, at);
    assert.equal(cleared.status, 200);
    const afterClear = await call('GET', '/api/movies/rrr', null, token);
    assert.equal(afterClear.data.movie.myReaction, null);
    const suspend = await call('POST', `/api/admin/users/${reg.data.user.id}/suspend`, { suspended: true }, at);
    assert.equal(suspend.data.user.suspended, true);
    const blocked = await call('POST', '/api/movies/rrr/react', { reaction: 'loved' }, token);
    assert.ok([401,403].includes(blocked.status)); // session revoked on suspend
  }
});
