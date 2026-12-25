'use strict';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token = sessionStorage.getItem('reeltalk-admin-token') || '';
let data = null;
const GENRES = ['Action','Animation','Comedy','Crime','Drama','Horror','Romance','Sci-Fi','Thriller'];
$('#mGenre').innerHTML = GENRES.map(g => `<option>${g}</option>`).join('');

async function api(path, options = {}) {
  const res = await fetch(path, { method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || ('Request failed: ' + res.status));
  return d;
}
function msg(t) { $('#msg').textContent = t; }

async function load() {
  data = await api('/api/admin/overview');
  $('#loginCard').classList.add('hidden'); $('#cabin').classList.remove('hidden');
  const s = data.stats;
  $('#stats').textContent = `${s.movies} movies · ${s.members} people · ${s.reviews} reviews · ${s.comments} comments · ${s.movieReactions + s.commentReactions} reactions`;
  $('#movieList').innerHTML = `<table><tr><th>Movie</th><th>Reviews</th><th>Reactions</th><th>Actions</th></tr>` +
    data.movies.map(m => `<tr><td><strong>${esc(m.title)}</strong> (${m.year})<br><small>${esc(m.genre)} · ${esc(m.director)}</small></td>
      <td>${m.reviewCount}</td><td>${Object.values(m.reactions||{}).reduce((a,b)=>a+b,0)}</td>
      <td><button class="btn small" data-edit-movie="${m.id}">Edit</button>
      <button class="btn small" data-clear-movie="${m.id}">Clear reactions</button>
      <button class="btn small" data-del-movie="${m.id}">Remove</button></td></tr>`).join('') + '</table>';
  $('#userList').innerHTML = `<table><tr><th>Person</th><th>Activity</th><th>Status</th><th>Actions</th></tr>` +
    data.users.map(u => `<tr><td><strong>${esc(u.displayName)}</strong><br><small>@${esc(u.username)}${u.demo?' · demo':''}</small></td>
      <td>${u.reviewCount} reviews · ${u.commentCount} comments</td><td>${u.suspended ? '🚫 Suspended' : 'Active'}</td>
      <td><button class="btn small" data-rename="${u.id}">Rename</button>
      <button class="btn small" data-suspend="${u.id}" data-val="${u.suspended?'0':'1'}">${u.suspended?'Unsuspend':'Suspend'}</button>
      <button class="btn small" data-del-user="${u.id}">Remove person</button></td></tr>`).join('') + '</table>';
  $('#reviewList').innerHTML = data.reviews.length ? `<table><tr><th>Review</th><th>By</th><th></th></tr>` +
    data.reviews.map(r => `<tr><td><strong>${esc(r.title)}</strong> (${r.rating}★ on ${esc(r.movieTitle)})<br><small>${esc(r.body)}</small></td>
      <td>${esc(r.author?.displayName||'?')}</td>
      <td><button class="btn small" data-del-review="${r.id}">Delete</button></td></tr>`).join('') + '</table>' : '<p>No reviews yet.</p>';
  $('#commentList').innerHTML = data.comments.length ? `<table><tr><th>Comment</th><th>By</th><th></th></tr>` +
    data.comments.map(c => `<tr><td>${esc(c.body)}</td><td>${esc(c.author?.displayName||'?')}</td>
      <td><button class="btn small" data-del-comment="${c.id}">Delete</button></td></tr>`).join('') + '</table>' : '<p>No comments yet.</p>';
  $('#pollQuestion').value = data.poll.question;
  $('#pollMovies').innerHTML = data.movies.map(m =>
    `<option value="${m.id}" ${data.poll.movieIds.includes(m.id)?'selected':''}>${esc(m.title)} (${m.year})</option>`).join('');
  bind();
}

function bind() {
  const on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b).catch(e => msg(e.message))));
  on('[data-del-movie]', async b => { if (confirm('Remove this movie and all its reviews/comments?')) { await api('/api/admin/movies/'+b.dataset.delMovie,{method:'DELETE'}); msg('Movie removed.'); load(); } });
  on('[data-clear-movie]', async b => { await api('/api/admin/reactions/clear',{method:'POST',body:{movieId:b.dataset.clearMovie}}); msg('Reactions cleared.'); load(); });
  on('[data-edit-movie]', async b => { const m = data.movies.find(x=>x.id===b.dataset.editMovie); if(!m) return;
    $('#mId').value=m.id; $('#mTitle').value=m.title; $('#mYear').value=m.year; $('#mGenre').value=m.genre;
    $('#mRuntime').value=m.runtime; $('#mScore').value=m.criticScore??''; $('#mDirector').value=m.director;
    $('#mCast').value=m.cast; $('#mSynopsis').value=m.synopsis; $('#movieFormTitle').textContent='Edit: '+m.title;
    window.scrollTo({top:0,behavior:'smooth'}); });
  on('[data-suspend]', async b => { await api(`/api/admin/users/${b.dataset.suspend}/suspend`,{method:'POST',body:{suspended:b.dataset.val==='1'}}); msg('Updated.'); load(); });
  on('[data-del-user]', async b => { if (confirm('Remove this person and everything they posted?')) { await api('/api/admin/users/'+b.dataset.delUser,{method:'DELETE'}); msg('Person removed.'); load(); } });
  on('[data-rename]', async b => { const u=data.users.find(x=>x.id===b.dataset.rename);
    const name=prompt('New display name', u?u.displayName:''); if(!name) return;
    await api('/api/admin/users/'+b.dataset.rename,{method:'PATCH',body:{displayName:name}}); msg('Renamed.'); load(); });
  on('[data-del-review]', async b => { if (confirm('Delete this review?')) { await api('/api/admin/reviews/'+b.dataset.delReview,{method:'DELETE'}); msg('Review deleted.'); load(); } });
  on('[data-del-comment]', async b => { if (confirm('Delete this comment?')) { await api('/api/admin/comments/'+b.dataset.delComment,{method:'DELETE'}); msg('Comment deleted.'); load(); } });
}

document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
  ['movies','people','reviews','comments','poll'].forEach(t => $('#tab-'+t).classList.toggle('hidden', t !== b.dataset.tab));
}));
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault(); $('#loginError').textContent = '';
  try { const d = await api('/api/admin/login', { method:'POST', body:{ password: $('#adminPassword').value } });
    token = d.token; sessionStorage.setItem('reeltalk-admin-token', token); $('#adminPassword').value=''; await load();
  } catch (err) { $('#loginError').textContent = err.message; }
});
$('#logoutBtn').addEventListener('click', async () => { try { await api('/api/admin/logout',{method:'POST'}); } catch {}
  token=''; sessionStorage.removeItem('reeltalk-admin-token'); location.reload(); });
$('#clearReactions').addEventListener('click', async () => {
  if (!confirm('Clear ALL movie and comment reactions?')) return;
  await api('/api/admin/reactions/clear',{method:'POST',body:{}}); msg('All reactions cleared.'); load(); });
$('#movieReset').addEventListener('click', () => { $('#movieForm').reset(); $('#mId').value=''; $('#movieFormTitle').textContent='Add a movie'; });
$('#movieForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { title:$('#mTitle').value, year:Number($('#mYear').value), genre:$('#mGenre').value,
    runtime:Number($('#mRuntime').value)||120, criticScore:$('#mScore').value,
    director:$('#mDirector').value, cast:$('#mCast').value, synopsis:$('#mSynopsis').value };
  try { if ($('#mId').value) await api('/api/admin/movies/'+$('#mId').value,{method:'PATCH',body});
    else await api('/api/admin/movies',{method:'POST',body});
    msg('Movie saved.'); $('#movieReset').click(); load();
  } catch (err) { msg(err.message); }
});
$('#pollForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ids = [...$('#pollMovies').selectedOptions].map(o=>o.value);
  try { await api('/api/admin/poll',{method:'PUT',body:{question:$('#pollQuestion').value,movieIds:ids}});
    msg('Poll saved, votes reset.'); load();
  } catch (err) { msg(err.message); }
});
if (token) load().catch(() => { token=''; sessionStorage.removeItem('reeltalk-admin-token'); });
