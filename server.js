'use strict';
/*
 * ReelTalk server — zero-dependency Node.js.
 * Locally, data is stored in a JSON file (data/db.json, override with DB_PATH).
 * On Vercel (or any serverless host) a local file does not survive, so when
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, the same state is kept
 * in a single-row Supabase Postgres table instead (see supabase/schema.sql).
 * The service-role key is read from the environment only and never sent to
 * the browser.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DB_PATH = process.env.DB_PATH || path.join(ROOT, 'data', 'db.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const SESSION_DAYS = 30;
const MAX_BODY = 64 * 1024;

const GENRES = ['Action', 'Animation', 'Comedy', 'Crime', 'Drama', 'Horror', 'Romance', 'Sci-Fi', 'Thriller'];
const REACTIONS = ['loved', 'liked', 'meh', 'notforme'];
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

function seedMovies() {
  const m = (id, title, year, genre, runtime, director, cast, synopsis, hue, criticScore) =>
    ({ id, title, year, genre, runtime, director, cast, synopsis, hue, criticScore, addedBy: null, createdAt: '2026-01-01T00:00:00.000Z' });
  return [
    m('dune-part-two', 'Dune: Part Two', 2024, 'Sci-Fi', 166, 'Denis Villeneuve', 'Timothée Chalamet, Zendaya, Rebecca Ferguson', 'Paul Atreides unites with the Fremen and walks a knife-edge between love, revenge and a destiny he fears.', 32, 8.6),
    m('rrr', 'RRR', 2022, 'Action', 187, 'S. S. Rajamouli', 'N. T. Rama Rao Jr., Ram Charan, Alia Bhatt', 'Two revolutionaries forge an unbreakable bond, then discover they stand on opposite sides of the same fight.', 8, 8.4),
    m('parasite', 'Parasite', 2019, 'Thriller', 132, 'Bong Joon Ho', 'Song Kang-ho, Lee Sun-kyun, Cho Yeo-jeong', 'A poor family cons its way into a wealthy household, one job at a time, until a secret in the basement changes everything.', 140, 8.9),
    m('spider-verse', 'Spider-Man: Across the Spider-Verse', 2023, 'Animation', 140, 'Joaquim Dos Santos, Kemp Powers, Justin K. Thompson', 'Shameik Moore, Hailee Steinfeld, Oscar Isaac', 'Miles Morales catapults across the multiverse and clashes with a team of Spider-people over what a hero is allowed to save.', 265, 8.8),
    m('3-idiots', '3 Idiots', 2009, 'Comedy', 170, 'Rajkumar Hirani', 'Aamir Khan, R. Madhavan, Sharman Joshi', 'Three engineering students, one unforgettable friend, and a search ten years later that reopens every lesson college never taught.', 45, 8.7),
    m('interstellar', 'Interstellar', 2014, 'Sci-Fi', 169, 'Christopher Nolan', 'Matthew McConaughey, Anne Hathaway, Jessica Chastain', 'With Earth running out of time, explorers cross a wormhole looking for a new home — and a way back to the people they left.', 215, 8.7),
    m('whiplash', 'Whiplash', 2014, 'Drama', 106, 'Damien Chazelle', 'Miles Teller, J. K. Simmons', 'A young drummer and a ruthless conductor push each other toward greatness, whatever it costs.', 48, 8.5),
    m('kantara', 'Kantara', 2022, 'Thriller', 148, 'Rishab Shetty', 'Rishab Shetty, Sapthami Gowda, Kishore', 'A village, an ancient promise and a forest that remembers: a folk tale that builds to an electrifying final act.', 120, 8.3),
    m('your-name', 'Your Name', 2016, 'Romance', 106, 'Makoto Shinkai', 'Ryunosuke Kamiki, Mone Kamishiraishi', 'Two teenagers who have never met keep waking up in each other\u2019s lives, chasing a connection that time itself is erasing.', 320, 8.6),
    m('dark-knight', 'The Dark Knight', 2008, 'Action', 152, 'Christopher Nolan', 'Christian Bale, Heath Ledger, Aaron Eckhart', 'Batman, Gordon and Harvey Dent squeeze Gotham\u2019s mob — until the Joker turns their victory into a test of the city\u2019s soul.', 225, 9.0),
    m('coco', 'Coco', 2017, 'Animation', 105, 'Lee Unkrich', 'Anthony Gonzalez, Gael García Bernal', 'Aspiring musician Miguel journeys to the Land of the Dead to unlock the real story behind his family\u2019s ban on music.', 285, 8.6),
    m('vikram', 'Vikram', 2022, 'Action', 175, 'Lokesh Kanagaraj', 'Kamal Haasan, Vijay Sethupathi, Fahadh Faasil', 'A black-ops legend comes out of hiding to hunt a drug syndicate in a city where every player is hiding a second identity.', 0, 8.4),
    m('amelie', 'Amélie', 2001, 'Romance', 122, 'Jean-Pierre Jeunet', 'Audrey Tautou, Mathieu Kassovitz', 'A shy Parisian waitress quietly rearranges strangers\u2019 lives for the better, then has to learn to do the same for her own.', 95, 8.5),
    m('mad-max', 'Mad Max: Fury Road', 2015, 'Action', 120, 'George Miller', 'Tom Hardy, Charlize Theron', 'Furiosa flees a tyrant who controls the water; Max is swept into a two-hour chase across a burning wasteland.', 22, 8.7),
    m('dangal', 'Dangal', 2016, 'Drama', 161, 'Nitesh Tiwari', 'Aamir Khan, Fatima Sana Shaikh, Sanya Malhotra', 'A former wrestler trains his daughters to become world-class champions against every expectation around them.', 190, 8.5),
    m('baahubali-2', 'Baahubali 2: The Conclusion', 2017, 'Action', 167, 'S. S. Rajamouli', 'Prabhas, Rana Daggubati, Anushka Shetty', 'Why did Kattappa kill Baahubali? The answer unfolds into an epic of betrayal, love and a kingdom reclaimed.', 35, 8.7),
    m('jawan', 'Jawan', 2023, 'Action', 169, 'Atlee', 'Shah Rukh Khan, Nayanthara, Vijay Sethupathi', 'A jailer with a past hijacks a metro to force the system to listen, in a mass entertainer with a message.', 350, 8.0),
    m('animal', 'Animal', 2023, 'Crime', 201, 'Sandeep Reddy Vanga', 'Ranbir Kapoor, Anil Kapoor, Bobby Deol', 'A son who worships his distant father turns violent when that father is attacked.', 10, 7.8),
    m('12th-fail', '12th Fail', 2023, 'Drama', 147, 'Vidhu Vinod Chopra', 'Vikrant Massey, Medha Shankr', 'A boy from Chambal who failed class 12 restarts from zero to chase the UPSC dream.', 80, 9.0),
    m('manjummel-boys', 'Manjummel Boys', 2024, 'Thriller', 135, 'Chidambaram', 'Soubin Shahir, Sreenath Bhasi', 'Friends on a trip to Kodaikanal; one falls into the Guna caves and the rest refuse to leave without him.', 160, 8.8),
    m('premalu', 'Premalu', 2024, 'Romance', 156, 'Girish A. D.', 'Naslen, Mamitha Baiju', 'A jobless young man in Hyderabad falls for a girl far out of his league, with hilarious consequences.', 300, 8.4),
    m('hanu-man', 'Hanu-Man', 2024, 'Action', 158, 'Prasanth Varma', 'Teja Sajja, Amritha Aiyer', 'A petty thief gains the powers of Hanuman and must protect his village from a man who wants them.', 25, 8.2),
    m('pushpa-2', 'Pushpa 2: The Rule', 2024, 'Action', 200, 'Sukumar', 'Allu Arjun, Rashmika Mandanna, Fahadh Faasil', 'Pushpa expands his syndicate while a humiliated cop waits for one mistake.', 15, 8.1),
    m('kalki-2898', 'Kalki 2898 AD', 2024, 'Sci-Fi', 181, 'Nag Ashwin', 'Prabhas, Amitabh Bachchan, Deepika Padukone', 'In a dystopian Kashi, a bounty hunter crosses paths with an immortal warrior protecting a prophesied child.', 40, 8.3),
    m('devara', 'Devara: Part 1', 2024, 'Action', 178, 'Koratala Siva', 'N. T. Rama Rao Jr., Janhvi Kapoor, Saif Ali Khan', 'A coastal clan leader turns against the smuggling that feeds his people; his son inherits the fear he created.', 200, 7.9),
    m('leo', 'Leo', 2023, 'Action', 164, 'Lokesh Kanagaraj', 'Vijay, Trisha, Sanjay Dutt', 'A cafe owner in Himachal is forced to reveal a violent past when gangsters come looking for Leo Das.', 5, 8.0),
    m('jailer', 'Jailer', 2023, 'Action', 168, 'Nelson Dilipkumar', 'Rajinikanth, Mohanlal, Shiva Rajkumar', 'A retired jailer goes to war when his son disappears investigating an idol-smuggling racket.', 55, 8.2),
    m('avesham', 'Aavesham', 2024, 'Comedy', 158, 'Jithu Madhavan', 'Fahadh Faasil, Hipzster, Mithun Jai Shankar', 'Three students in Bengaluru befriend a local gangster who becomes their chaotic guardian.', 280, 8.5),
    m('oppenheimer', 'Oppenheimer', 2023, 'Drama', 180, 'Christopher Nolan', 'Cillian Murphy, Emily Blunt, Matt Damon', 'The man who led the Manhattan Project faces the moral and political fallout of the bomb he built.', 30, 8.8),
    m('barbie', 'Barbie', 2023, 'Comedy', 114, 'Greta Gerwig', 'Margot Robbie, Ryan Gosling', 'Barbie leaves Barbieland for the real world and discovers being human is messier than being plastic.', 330, 8.0),
    m('john-wick-4', 'John Wick: Chapter 4', 2023, 'Action', 169, 'Chad Stahelski', 'Keanu Reeves, Donnie Yen, Bill Skarsgard', 'John Wick fights across Osaka, Berlin and Paris for a way out of the High Table.', 260, 8.6),
    m('the-batman', 'The Batman', 2022, 'Crime', 176, 'Matt Reeves', 'Robert Pattinson, Zoe Kravitz, Paul Dano', 'A young Batman follows the Riddler\u2019s clues through a rain-soaked, corrupt Gotham.', 230, 8.5),
    m('top-gun-maverick', 'Top Gun: Maverick', 2022, 'Action', 130, 'Joseph Kosinski', 'Tom Cruise, Miles Teller, Jennifer Connelly', 'Maverick trains a new squad for an impossible mission, including the son of his late best friend.', 205, 8.8),
    m('everything-everywhere', 'Everything Everywhere All at Once', 2022, 'Sci-Fi', 139, 'Daniel Kwan, Daniel Scheinert', 'Michelle Yeoh, Ke Huy Quan, Stephanie Hsu', 'A laundromat owner must save the multiverse by living every life she could have had.', 290, 8.7),
    m('spirited-away', 'Spirited Away', 2001, 'Animation', 125, 'Hayao Miyazaki', 'Rumi Hiiragi, Miyu Irino', 'Chihiro wanders into a bathhouse for spirits and works to free herself and her parents.', 170, 9.1),
    m('inception', 'Inception', 2010, 'Sci-Fi', 148, 'Christopher Nolan', 'Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page', 'A thief who steals from dreams is hired to plant an idea inside one instead.', 210, 8.9),
    m('shawshank', 'The Shawshank Redemption', 1994, 'Drama', 142, 'Frank Darabont', 'Tim Robbins, Morgan Freeman', 'A banker sentenced to life builds hope, friendship and an escape over two decades.', 100, 9.3),
    m('godfather', 'The Godfather', 1972, 'Crime', 175, 'Francis Ford Coppola', 'Marlon Brando, Al Pacino', 'The Corleone family empire passes from father to reluctant son in the definitive crime saga.', 45, 9.2),
    m('pulp-fiction', 'Pulp Fiction', 1994, 'Crime', 154, 'Quentin Tarantino', 'John Travolta, Samuel L. Jackson, Uma Thurman', 'Hitmen, a boxer and a briefcase collide in interlocking stories told out of order.', 0, 8.9),
    m('get-out', 'Get Out', 2017, 'Horror', 104, 'Jordan Peele', 'Daniel Kaluuya, Allison Williams', 'A weekend meeting the girlfriend\u2019s parents turns into a nightmare hiding in plain sight.', 150, 8.4),
    m('la-la-land', 'La La Land', 2016, 'Romance', 128, 'Damien Chazelle', 'Ryan Gosling, Emma Stone', 'An actress and a jazz musician chase dreams in Los Angeles and each other.', 240, 8.5),
  ];
}

function seedDb() {
  const demo = (id, username, displayName) => ({
    id, username, displayName,
    // Demo reviewers cannot sign in; their password hash is random noise.
    passwordHash: crypto.randomBytes(32).toString('hex') + ':' + crypto.randomBytes(32).toString('hex'),
    createdAt: '2026-01-01T00:00:00.000Z', demo: true,
  });
  const users = [
    demo('u-meera', 'meera_watches', 'Meera'),
    demo('u-arjun', 'arjunframes', 'Arjun'),
    demo('u-sana', 'sana.reviews', 'Sana'),
    demo('u-kabir', 'kabir_cut', 'Kabir'),
  ];
  const r = (id, movieId, userId, rating, title, body, daysAgo, likes = []) => ({
    id, movieId, userId, rating, title, body, spoiler: false, likes,
    createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString(),
  });
  const reviews = [
    r('r1', 'dune-part-two', 'u-meera', 5, 'A blockbuster that actually feels huge', 'The sandworm ride had my whole theatre silent. Villeneuve makes scale feel physical, not just loud, and Zendaya carries the emotional weight of the ending.', 2, ['u-arjun', 'u-sana']),
    r('r2', 'dune-part-two', 'u-arjun', 4, 'Gorgeous, slightly cold', 'Every frame could be a poster and the sound design is unreal. I wanted ten more minutes with Chani before the final turn, but I will absolutely rewatch it.', 1, ['u-meera']),
    r('r3', 'rrr', 'u-kabir', 5, 'Maximum cinema', 'The interval block alone justifies the runtime. Two heroes, zero wasted energy, and a friendship arc that earns every slow-motion shot.', 4, ['u-meera', 'u-arjun', 'u-sana']),
    r('r4', 'parasite', 'u-sana', 5, 'Perfectly engineered', 'Funny, tense and quietly furious. On a rewatch you can see every domino being placed. The flood sequence is masterful.', 6, ['u-kabir']),
    r('r5', 'spider-verse', 'u-meera', 5, 'Animation showing off, in the best way', 'Six art styles in one film and it never feels messy. Miles vs. the Spider-Society is a better superhero debate than most live-action films manage.', 3, ['u-sana', 'u-kabir']),
    r('r6', '3-idiots', 'u-arjun', 5, 'Still the comfort film', 'Quotable, warm and smarter about education than it first looks. The Rancho reveal still lands every single time.', 8, ['u-meera']),
    r('r7', 'kantara', 'u-sana', 4, 'That final twenty minutes', 'Slow burn, then the climax hits like a drum. Rooted, raw and completely committed to its folklore.', 5, []),
    r('r8', 'whiplash', 'u-kabir', 5, 'My palms were sweating', 'A film about drumming edited like a thriller. The last scene is an argument, a duel and a love letter to obsession all at once.', 7, ['u-arjun']),
    r('r9', 'your-name', 'u-meera', 4, 'Beautiful and bittersweet', 'The comet scenes are stunning. I needed a minute after the train-platform ending.', 9, ['u-sana']),
    r('r10', 'vikram', 'u-arjun', 4, 'Style with a strong engine', 'Fahadh is magnetic, the action is staged cleanly, and the universe-building never stops the film to lecture you.', 2, []),
  ];
  const c = (id, reviewId, userId, body, daysAgo, likes = []) => ({
    id, reviewId, userId, body, likes, createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString(),
  });
  const comments = [
    c('c1', 'r1', 'u-arjun', 'The silence in our theatre during that ride was unreal too.', 1, ['u-meera']),
    c('c2', 'r3', 'u-meera', 'Naatu Naatu in a packed hall is a core memory now.', 3, ['u-kabir', 'u-sana']),
    c('c3', 'r4', 'u-kabir', 'Second watch is where it becomes a masterpiece, agreed.', 5, []),
    c('c4', 'r5', 'u-sana', 'Gwen\u2019s world shifting colour with her mood — genius.', 2, ['u-meera']),
  ];
  return {
    users, sessions: [], movies: seedMovies(), reviews, comments,
    watchlist: [], follows: [], movieReactions: [], commentReactions: [], adminSessions: [], pollVotes: [
      { userId: 'u-meera', movieId: 'dune-part-two' },
      { userId: 'u-arjun', movieId: 'rrr' },
      { userId: 'u-sana', movieId: 'spider-verse' },
      { userId: 'u-kabir', movieId: 'rrr' },
    ],
    poll: { question: 'Movie of the week — what should everyone watch this weekend?', movieIds: ['dune-part-two', 'rrr', 'spider-verse', 'kantara'] },
  };
}

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const useSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

let db;
let pendingSave = null;

function normalizeDb() {
  for (const k of ['users','sessions','movies','reviews','comments','watchlist','follows','pollVotes','movieReactions','commentReactions','adminSessions'])
    if (!Array.isArray(db[k])) db[k] = [];
  if (!db.poll) db.poll = { question: 'Movie of the week?', movieIds: db.movies.slice(0,4).map(m=>m.id) };
  // top up catalogue for older saved state
  const have = new Set(db.movies.map(m=>m.id));
  for (const m of seedMovies()) if (!have.has(m.id)) db.movies.push(m);
}
function loadDb() {
  try {
    db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    if (!db || !Array.isArray(db.movies)) throw new Error('bad db');
    normalizeDb();
  } catch {
    db = seedDb();
    saveDb();
  }
  return db;
}

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: 'Bearer ' + SUPABASE_KEY,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/* Reload state before each API request so separate serverless instances
 * never serve (or overwrite) a stale copy. */
async function ensureDb() {
  if (!useSupabase) return;
  if (pendingSave) await pendingSave.catch(() => {});
  const res = await fetch(SUPABASE_URL + '/rest/v1/reeltalk_state?id=eq.1&select=data', {
    headers: supabaseHeaders(),
  });
  if (!res.ok) throw new Error('Supabase load failed: ' + res.status);
  const rows = await res.json();
  if (rows.length && rows[0].data && Array.isArray(rows[0].data.movies)) {
    db = rows[0].data; normalizeDb();
  } else {
    db = seedDb();
    saveDb();
    await pendingSave;
  }
}

function saveDb() {
  if (useSupabase) {
    const snapshot = JSON.stringify(db);
    pendingSave = (pendingSave || Promise.resolve()).catch(() => {}).then(async () => {
      const res = await fetch(SUPABASE_URL + '/rest/v1/reeltalk_state?on_conflict=id', {
        method: 'POST',
        headers: supabaseHeaders({ Prefer: 'resolution=merge-duplicates' }),
        body: JSON.stringify([{ id: 1, data: JSON.parse(snapshot), updated_at: new Date().toISOString() }]),
      });
      if (!res.ok) throw new Error('Supabase save failed: ' + res.status);
    });
    return pendingSave;
  }
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const tmp = DB_PATH + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
  return Promise.resolve();
}

if (useSupabase) db = seedDb(); // placeholder until ensureDb() loads real state
else loadDb();

/* ---------- helpers ---------- */
const id = (prefix) => prefix + '-' + crypto.randomBytes(8).toString('hex');
const now = () => new Date().toISOString();
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const userById = (uid) => db.users.find((u) => u.id === uid);
const publicUser = (u) => u && ({ id: u.id, username: u.username, displayName: u.displayName, demo: !!u.demo, suspended: !!u.suspended });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions = db.sessions.filter((s) => s.expiresAt > Date.now());
  db.sessions.push({ tokenHash: sha256(token), userId, expiresAt: Date.now() + SESSION_DAYS * 864e5 });
  saveDb();
  return token;
}
function authUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const session = db.sessions.find((s) => s.tokenHash === sha256(token) && s.expiresAt > Date.now());
  return session ? userById(session.userId) : null;
}

/* Simple in-memory rate limit for auth + posting. */
const hits = new Map();
function rateLimited(key, limit, windowMs) {
  const t = Date.now();
  const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
  list.push(t);
  hits.set(key, list);
  return list.length > limit;
}

function movieStats(movieId) {
  const reviews = db.reviews.filter((r) => r.movieId === movieId);
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : null;
  return { reviewCount: reviews.length, communityRating: avg ? Math.round(avg * 10) / 10 : null };
}
function reactionCounts(list, key, idVal) {
  const counts = {}; for (const r of REACTIONS) counts[r] = 0;
  for (const x of list) if (x[key] === idVal && counts[x.reaction] !== undefined) counts[x.reaction]++;
  return counts;
}
function enrichMovie(movie, viewer) {
  const mine = viewer ? db.movieReactions.find((x) => x.movieId === movie.id && x.userId === viewer.id) : null;
  return { ...movie, ...movieStats(movie.id), reactions: reactionCounts(db.movieReactions, 'movieId', movie.id), myReaction: mine ? mine.reaction : null };
}
function enrichReview(review, viewer) {
  const author = userById(review.userId);
  return {
    ...review,
    author: publicUser(author),
    likeCount: review.likes.length,
    likedByMe: !!viewer && review.likes.includes(viewer.id),
    followingAuthor: !!viewer && db.follows.some((f) => f.followerId === viewer.id && f.followingId === review.userId),
    comments: db.comments
      .filter((c) => c.reviewId === review.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => ({
        ...c, author: publicUser(userById(c.userId)),
        likeCount: c.likes.length, likedByMe: !!viewer && c.likes.includes(viewer.id),
        reactions: reactionCounts(db.commentReactions, 'commentId', c.id),
        myReaction: viewer ? (db.commentReactions.find((x)=>x.commentId===c.id&&x.userId===viewer.id)||{}).reaction || null : null,
      })),
  };
}
function pollPayload(viewer) {
  const options = db.poll.movieIds.map((movieId) => {
    const movie = db.movies.find((m) => m.id === movieId);
    return { movie: movie ? enrichMovie(movie, viewer) : null, votes: db.pollVotes.filter((v) => v.movieId === movieId).length };
  }).filter((o) => o.movie);
  return {
    question: db.poll.question, options,
    totalVotes: db.pollVotes.length,
    myVote: viewer ? (db.pollVotes.find((v) => v.userId === viewer.id) || {}).movieId || null : null,
  };
}
function leaderboard() {
  return db.users.map((u) => {
    const reviews = db.reviews.filter((r) => r.userId === u.id);
    const likes = reviews.reduce((a, r) => a + r.likes.length, 0);
    const followers = db.follows.filter((f) => f.followingId === u.id).length;
    return { user: publicUser(u), reviewCount: reviews.length, likes, followers, score: reviews.length * 10 + likes * 3 + followers * 5 };
  }).filter((x) => x.reviewCount > 0).sort((a, b) => b.score - a.score).slice(0, 8);
}

/* ---------- HTTP plumbing ---------- */
async function sendJson(res, status, data) {
  // On serverless hosts the process may freeze once the response is sent,
  // so a queued Supabase save must finish first — and if it fails, say so
  // instead of reporting a success that was never stored.
  if (pendingSave) {
    try { await pendingSave; } catch {
      if (status < 400) { status = 500; data = { error: 'Could not save to the database. Please try again.' }; }
    }
    pendingSave = null;
  }
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  res.end(body);
}
const fail = (res, status, error) => sendJson(res, status, { error });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : (urlPath === '/admin' || urlPath === '/admin/') ? 'admin.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA-style fallback for unknown non-API paths.
    const index = path.join(PUBLIC_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'X-Content-Type-Options': 'nosniff' });
    return res.end(fs.readFileSync(index));
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
    'Cache-Control': rel === 'index.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(fs.readFileSync(filePath));
}

/* ---------- Admin cabin ---------- */
function adminAuthed(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return false;
  return db.adminSessions.some((s) => s.tokenHash === sha256(token) && s.expiresAt > Date.now());
}
function passwordMatches(given) {
  if (!ADMIN_PASSWORD) return false;
  const a = Buffer.from(sha256(String(given || ''))); const b = Buffer.from(sha256(ADMIN_PASSWORD));
  return crypto.timingSafeEqual(a, b);
}
function deleteMovieCascade(movieId) {
  const reviewIds = db.reviews.filter(r=>r.movieId===movieId).map(r=>r.id);
  db.comments = db.comments.filter(c=>!reviewIds.includes(c.reviewId));
  db.commentReactions = db.commentReactions.filter(x=>db.comments.some(c=>c.id===x.commentId));
  db.reviews = db.reviews.filter(r=>r.movieId!==movieId);
  db.movieReactions = db.movieReactions.filter(x=>x.movieId!==movieId);
  db.watchlist = db.watchlist.filter(w=>w.movieId!==movieId);
  db.pollVotes = db.pollVotes.filter(v=>v.movieId!==movieId);
  db.poll.movieIds = db.poll.movieIds.filter(id2=>id2!==movieId);
  db.movies = db.movies.filter(m=>m.id!==movieId);
}
function deleteUserCascade(userId) {
  const reviewIds = db.reviews.filter(r=>r.userId===userId).map(r=>r.id);
  db.comments = db.comments.filter(c=>c.userId!==userId && !reviewIds.includes(c.reviewId));
  db.reviews = db.reviews.filter(r=>r.userId!==userId);
  for (const r of db.reviews) r.likes = r.likes.filter(x=>x!==userId);
  for (const c of db.comments) c.likes = c.likes.filter(x=>x!==userId);
  db.movieReactions = db.movieReactions.filter(x=>x.userId!==userId);
  db.commentReactions = db.commentReactions.filter(x=>x.userId!==userId);
  db.watchlist = db.watchlist.filter(w=>w.userId!==userId);
  db.follows = db.follows.filter(f=>f.followerId!==userId && f.followingId!==userId);
  db.pollVotes = db.pollVotes.filter(v=>v.userId!==userId);
  db.sessions = db.sessions.filter(s2=>s2.userId!==userId);
  db.users = db.users.filter(u=>u.id!==userId);
}
async function handleAdmin(req, res, url, parts) {
  const method = req.method;
  if (method === 'POST' && parts[2] === 'login') {
    if (rateLimited('admin:' + req.socket.remoteAddress, 10, 10 * 60e3)) return fail(res, 429, 'Too many attempts. Try again in a few minutes.');
    if (!ADMIN_PASSWORD) return fail(res, 503, 'Admin password is not set on the server yet (ADMIN_PASSWORD environment variable).');
    const body = await readBody(req);
    if (!passwordMatches(body.password)) return fail(res, 401, 'Wrong admin password.');
    const token = crypto.randomBytes(32).toString('hex');
    db.adminSessions = db.adminSessions.filter(s=>s.expiresAt > Date.now());
    db.adminSessions.push({ tokenHash: sha256(token), expiresAt: Date.now() + 12*3600e3 });
    saveDb();
    return sendJson(res, 200, { token });
  }
  if (!adminAuthed(req)) return fail(res, 401, 'Admin sign-in required.');
  if (method === 'POST' && parts[2] === 'logout') {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    db.adminSessions = db.adminSessions.filter(s=>s.tokenHash !== sha256(token)); saveDb();
    return sendJson(res, 200, { ok: true });
  }
  if (method === 'GET' && parts[2] === 'overview') {
    return sendJson(res, 200, {
      stats: { movies: db.movies.length, reviews: db.reviews.length, comments: db.comments.length, members: db.users.length,
        movieReactions: db.movieReactions.length, commentReactions: db.commentReactions.length },
      movies: db.movies.map(m=>enrichMovie(m)),
      users: db.users.map(u=>({ ...publicUser(u), createdAt: u.createdAt,
        reviewCount: db.reviews.filter(r=>r.userId===u.id).length,
        commentCount: db.comments.filter(c=>c.userId===u.id).length })),
      reviews: [...db.reviews].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(r=>({
        id:r.id, movieId:r.movieId, movieTitle:(db.movies.find(m=>m.id===r.movieId)||{}).title||'?', rating:r.rating,
        title:r.title, body:r.body, spoiler:!!r.spoiler, likes:r.likes.length, createdAt:r.createdAt, author:publicUser(userById(r.userId)) })),
      comments: [...db.comments].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(c=>({
        id:c.id, reviewId:c.reviewId, body:c.body, likes:c.likes.length, createdAt:c.createdAt, author:publicUser(userById(c.userId)),
        reactions: reactionCounts(db.commentReactions,'commentId',c.id) })),
      poll: db.poll,
    });
  }
  if (parts[2] === 'movies') {
    if (method === 'POST' && !parts[3]) {
      const body = await readBody(req);
      const title = clean(body.title, 90); const year = Number(body.year);
      if (!title) return fail(res, 400, 'Give the movie a title.');
      if (!Number.isInteger(year) || year < 1888 || year > 2100) return fail(res, 400, 'Enter a valid year.');
      if (db.movies.some(m=>m.title.toLowerCase()===title.toLowerCase() && m.year===year)) return fail(res, 409, 'That movie already exists.');
      const movie = { id: id('movie'), title, year, genre: GENRES.includes(body.genre)?body.genre:'Drama',
        runtime: Math.min(600, Math.max(1, Number(body.runtime)||120)),
        director: clean(body.director,80)||'Unknown director', cast: clean(body.cast,160)||'Cast to be added',
        synopsis: clean(body.synopsis,600)||'No synopsis yet.', hue: Math.floor(Math.random()*360),
        criticScore: body.criticScore ? Math.min(10,Math.max(0,Number(body.criticScore))) : null, addedBy:'admin', createdAt: now() };
      db.movies.unshift(movie); saveDb();
      return sendJson(res, 201, { movie: enrichMovie(movie) });
    }
    const movie = db.movies.find(m=>m.id===parts[3]);
    if (!movie) return fail(res, 404, 'Movie not found.');
    if ((method === 'PUT' || method === 'PATCH') && parts[3]) {
      const body = await readBody(req);
      if (body.title !== undefined) movie.title = clean(body.title,90) || movie.title;
      if (body.year !== undefined && Number.isInteger(Number(body.year))) movie.year = Number(body.year);
      if (GENRES.includes(body.genre)) movie.genre = body.genre;
      if (body.runtime !== undefined) movie.runtime = Math.min(600, Math.max(1, Number(body.runtime)||movie.runtime));
      if (body.director !== undefined) movie.director = clean(body.director,80);
      if (body.cast !== undefined) movie.cast = clean(body.cast,160);
      if (body.synopsis !== undefined) movie.synopsis = clean(body.synopsis,600);
      if (body.criticScore !== undefined) movie.criticScore = body.criticScore === null || body.criticScore === '' ? null : Math.min(10,Math.max(0,Number(body.criticScore)));
      saveDb(); return sendJson(res, 200, { movie: enrichMovie(movie) });
    }
    if (method === 'DELETE' && parts[3]) { deleteMovieCascade(movie.id); saveDb(); return sendJson(res, 200, { ok: true }); }
  }
  if (method === 'DELETE' && parts[2] === 'reviews' && parts[3]) {
    if (!db.reviews.some(r=>r.id===parts[3])) return fail(res, 404, 'Review not found.');
    db.comments = db.comments.filter(c=>c.reviewId!==parts[3]);
    db.reviews = db.reviews.filter(r=>r.id!==parts[3]); saveDb();
    return sendJson(res, 200, { ok: true });
  }
  if (method === 'DELETE' && parts[2] === 'comments' && parts[3]) {
    if (!db.comments.some(c=>c.id===parts[3])) return fail(res, 404, 'Comment not found.');
    db.comments = db.comments.filter(c=>c.id!==parts[3]);
    db.commentReactions = db.commentReactions.filter(x=>x.commentId!==parts[3]); saveDb();
    return sendJson(res, 200, { ok: true });
  }
  if (method === 'POST' && parts[2] === 'reactions' && parts[3] === 'clear') {
    const body = await readBody(req);
    if (body.movieId) db.movieReactions = db.movieReactions.filter(x=>x.movieId!==body.movieId);
    else { db.movieReactions = []; db.commentReactions = []; }
    saveDb(); return sendJson(res, 200, { ok: true });
  }
  if (parts[2] === 'users' && parts[3]) {
    const user = userById(parts[3]);
    if (!user) return fail(res, 404, 'User not found.');
    if (method === 'POST' && parts[4] === 'suspend') {
      const body = await readBody(req);
      user.suspended = body.suspended !== undefined ? !!body.suspended : !user.suspended;
      if (user.suspended) db.sessions = db.sessions.filter(s2=>s2.userId!==user.id);
      saveDb(); return sendJson(res, 200, { user: publicUser(user) });
    }
    if ((method === 'PUT' || method === 'PATCH') && !parts[4]) {
      const body = await readBody(req);
      if (body.displayName !== undefined) user.displayName = clean(body.displayName,40) || user.displayName;
      saveDb(); return sendJson(res, 200, { user: publicUser(user) });
    }
    if (method === 'DELETE' && !parts[4]) { deleteUserCascade(user.id); saveDb(); return sendJson(res, 200, { ok: true }); }
  }
  if (method === 'PUT' && parts[2] === 'poll') {
    const body = await readBody(req);
    const ids = Array.isArray(body.movieIds) ? body.movieIds.filter(x=>db.movies.some(m=>m.id===x)).slice(0,6) : [];
    if (ids.length < 2) return fail(res, 400, 'Pick at least two poll movies.');
    db.poll = { question: clean(body.question,160) || db.poll.question, movieIds: ids };
    db.pollVotes = []; saveDb();
    return sendJson(res, 200, { poll: db.poll });
  }
  return fail(res, 404, 'Not found.');
}

/* ---------- API ---------- */
async function handleApi(req, res, url) {
  await ensureDb();
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const viewer = authUser(req);
  const method = req.method;
  const requireAuth = () => { if (!viewer) { fail(res, 401, 'Please sign in first.'); return false; } if (viewer.suspended) { fail(res, 403, 'Your account is suspended by the admin.'); return false; } return true; };

  if (parts[1] === 'health') return sendJson(res, 200, { ok: true, movies: db.movies.length, reviews: db.reviews.length, adminConfigured: !!ADMIN_PASSWORD });
  if (parts[1] === 'admin') return handleAdmin(req, res, url, parts);

  if (parts[1] === 'auth') {
    if (method === 'GET' && parts[2] === 'me') {
      if (!viewer) return sendJson(res, 200, { user: null });
      return sendJson(res, 200, {
        user: publicUser(viewer),
        watchlist: db.watchlist.filter((w) => w.userId === viewer.id).map((w) => w.movieId),
        following: db.follows.filter((f) => f.followerId === viewer.id).map((f) => f.followingId),
      });
    }
    if (method === 'POST' && (parts[2] === 'register' || parts[2] === 'login')) {
      if (rateLimited('auth:' + req.socket.remoteAddress, 20, 10 * 60e3)) return fail(res, 429, 'Too many attempts. Try again in a few minutes.');
      const body = await readBody(req);
      const username = clean(body.username, 24).toLowerCase();
      const password = String(body.password || '');
      if (!/^[a-z0-9_.]{3,24}$/.test(username)) return fail(res, 400, 'Username must be 3–24 characters: letters, numbers, dots or underscores.');
      if (parts[2] === 'register') {
        const displayName = clean(body.displayName, 40) || username;
        if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters.');
        if (db.users.some((u) => u.username === username)) return fail(res, 409, 'That username is taken.');
        const user = { id: id('u'), username, displayName, passwordHash: hashPassword(password), createdAt: now() };
        db.users.push(user);
        return sendJson(res, 201, { token: createSession(user.id), user: publicUser(user) });
      }
      const user = db.users.find((u) => u.username === username && !u.demo);
      if (!user || !verifyPassword(password, user.passwordHash)) return fail(res, 401, 'Wrong username or password.');
      if (user.suspended) return fail(res, 403, 'Your account is suspended by the admin.');
      return sendJson(res, 200, { token: createSession(user.id), user: publicUser(user) });
    }
    if (method === 'POST' && parts[2] === 'logout') {
      const token = (req.headers.authorization || '').replace('Bearer ', '');
      db.sessions = db.sessions.filter((s) => s.tokenHash !== sha256(token));
      saveDb();
      return sendJson(res, 200, { ok: true });
    }
  }

  if (parts[1] === 'movies' && method === 'GET' && !parts[2]) {
    const search = clean(url.searchParams.get('search'), 80).toLowerCase();
    const genre = clean(url.searchParams.get('genre'), 30);
    const sort = url.searchParams.get('sort') || 'popular';
    let movies = db.movies.map((m)=>enrichMovie(m, viewer));
    if (search) movies = movies.filter((m) => (m.title + ' ' + m.director + ' ' + m.cast).toLowerCase().includes(search));
    if (genre && genre !== 'All') movies = movies.filter((m) => m.genre === genre);
    const by = {
      popular: (a, b) => b.reviewCount - a.reviewCount || (b.communityRating || 0) - (a.communityRating || 0),
      rating: (a, b) => (b.communityRating || 0) - (a.communityRating || 0),
      newest: (a, b) => b.year - a.year,
      title: (a, b) => a.title.localeCompare(b.title),
    };
    movies.sort(by[sort] || by.popular);
    return sendJson(res, 200, { movies, genres: GENRES });
  }

  if (parts[1] === 'movies' && method === 'POST' && !parts[2]) {
    if (!requireAuth()) return;
    const body = await readBody(req);
    const title = clean(body.title, 90);
    const year = Number(body.year);
    const genre = GENRES.includes(body.genre) ? body.genre : 'Drama';
    if (title.length < 1) return fail(res, 400, 'Give the movie a title.');
    if (!Number.isInteger(year) || year < 1888 || year > 2100) return fail(res, 400, 'Enter a valid year.');
    if (db.movies.some((m) => m.title.toLowerCase() === title.toLowerCase() && m.year === year)) return fail(res, 409, 'That movie is already on ReelTalk.');
    const movie = {
      id: id('movie'), title, year, genre,
      runtime: Math.min(600, Math.max(1, Number(body.runtime) || 120)),
      director: clean(body.director, 80) || 'Unknown director',
      cast: clean(body.cast, 160) || 'Cast to be added',
      synopsis: clean(body.synopsis, 600) || 'No synopsis yet — be the first to review it.',
      hue: Math.floor(Math.random() * 360), criticScore: null,
      addedBy: viewer.id, createdAt: now(),
    };
    db.movies.unshift(movie); saveDb();
    return sendJson(res, 201, { movie: enrichMovie(movie) });
  }

  if (parts[1] === 'movies' && parts[2]) {
    const movie = db.movies.find((m) => m.id === parts[2]);
    if (!movie) return fail(res, 404, 'Movie not found.');
    if (method === 'GET' && !parts[3]) {
      const reviews = db.reviews.filter((r) => r.movieId === movie.id)
        .sort((a, b) => b.likes.length - a.likes.length || b.createdAt.localeCompare(a.createdAt))
        .map((r) => enrichReview(r, viewer));
      return sendJson(res, 200, {
        movie: enrichMovie(movie, viewer), reviews,
        inWatchlist: !!viewer && db.watchlist.some((w) => w.userId === viewer.id && w.movieId === movie.id),
      });
    }
    if (method === 'POST' && parts[3] === 'reviews') {
      if (!requireAuth()) return;
      if (rateLimited('post:' + viewer.id, 30, 10 * 60e3)) return fail(res, 429, 'Slow down a little — too many posts.');
      const body = await readBody(req);
      const rating = Number(body.rating);
      const title = clean(body.title, 110);
      const text = clean(body.body, 3000);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail(res, 400, 'Pick a star rating from 1 to 5.');
      if (title.length < 3 || text.length < 10) return fail(res, 400, 'Add a headline and at least a sentence or two.');
      const existing = db.reviews.find((r) => r.movieId === movie.id && r.userId === viewer.id);
      if (existing) {
        Object.assign(existing, { rating, title, body: text, spoiler: !!body.spoiler, editedAt: now() });
        saveDb();
        return sendJson(res, 200, { review: enrichReview(existing, viewer), updated: true });
      }
      const review = { id: id('r'), movieId: movie.id, userId: viewer.id, rating, title, body: text, spoiler: !!body.spoiler, likes: [], createdAt: now() };
      db.reviews.push(review); saveDb();
      return sendJson(res, 201, { review: enrichReview(review, viewer) });
    }
    if (method === 'POST' && parts[3] === 'react') {
      if (!requireAuth()) return;
      const body = await readBody(req);
      if (!REACTIONS.includes(body.reaction)) return fail(res, 400, 'Pick a reaction.');
      const i = db.movieReactions.findIndex(x=>x.movieId===movie.id && x.userId===viewer.id);
      let myReaction = body.reaction;
      if (i >= 0 && db.movieReactions[i].reaction === body.reaction) { db.movieReactions.splice(i,1); myReaction = null; }
      else if (i >= 0) db.movieReactions[i].reaction = body.reaction;
      else db.movieReactions.push({ movieId: movie.id, userId: viewer.id, reaction: body.reaction, createdAt: now() });
      saveDb();
      return sendJson(res, 200, { reactions: reactionCounts(db.movieReactions,'movieId',movie.id), myReaction });
    }
    if (method === 'POST' && parts[3] === 'watchlist') {
      if (!requireAuth()) return;
      const i = db.watchlist.findIndex((w) => w.userId === viewer.id && w.movieId === movie.id);
      if (i >= 0) db.watchlist.splice(i, 1); else db.watchlist.push({ userId: viewer.id, movieId: movie.id });
      saveDb();
      return sendJson(res, 200, { inWatchlist: i < 0 });
    }
  }

  if (parts[1] === 'reviews' && parts[2]) {
    const review = db.reviews.find((r) => r.id === parts[2]);
    if (!review) return fail(res, 404, 'Review not found.');
    if (method === 'POST' && parts[3] === 'like') {
      if (!requireAuth()) return;
      const i = review.likes.indexOf(viewer.id);
      if (i >= 0) review.likes.splice(i, 1); else review.likes.push(viewer.id);
      saveDb();
      return sendJson(res, 200, { likeCount: review.likes.length, likedByMe: i < 0 });
    }
    if (method === 'POST' && parts[3] === 'comments') {
      if (!requireAuth()) return;
      if (rateLimited('post:' + viewer.id, 30, 10 * 60e3)) return fail(res, 429, 'Slow down a little — too many posts.');
      const body = await readBody(req);
      const text = clean(body.body, 1000);
      if (text.length < 1) return fail(res, 400, 'Write a comment first.');
      const comment = { id: id('c'), reviewId: review.id, userId: viewer.id, body: text, likes: [], createdAt: now() };
      db.comments.push(comment); saveDb();
      return sendJson(res, 201, { comment: { ...comment, author: publicUser(viewer), likeCount: 0, likedByMe: false } });
    }
    if (method === 'DELETE' && !parts[3]) {
      if (!requireAuth()) return;
      if (review.userId !== viewer.id) return fail(res, 403, 'You can only delete your own review.');
      db.reviews = db.reviews.filter((r) => r.id !== review.id);
      db.comments = db.comments.filter((c) => c.reviewId !== review.id);
      saveDb();
      return sendJson(res, 200, { ok: true });
    }
  }

  if (parts[1] === 'comments' && parts[2] && method === 'POST' && parts[3] === 'react') {
    if (!requireAuth()) return;
    const comment = db.comments.find((c) => c.id === parts[2]);
    if (!comment) return fail(res, 404, 'Comment not found.');
    const body = await readBody(req);
    if (!REACTIONS.includes(body.reaction)) return fail(res, 400, 'Pick a reaction.');
    const i = db.commentReactions.findIndex(x=>x.commentId===comment.id && x.userId===viewer.id);
    let myReaction = body.reaction;
    if (i >= 0 && db.commentReactions[i].reaction === body.reaction) { db.commentReactions.splice(i,1); myReaction = null; }
    else if (i >= 0) db.commentReactions[i].reaction = body.reaction;
    else db.commentReactions.push({ commentId: comment.id, userId: viewer.id, reaction: body.reaction, createdAt: now() });
    saveDb();
    return sendJson(res, 200, { reactions: reactionCounts(db.commentReactions,'commentId',comment.id), myReaction });
  }
  if (parts[1] === 'comments' && parts[2] && method === 'POST' && parts[3] === 'like') {
    if (!requireAuth()) return;
    const comment = db.comments.find((c) => c.id === parts[2]);
    if (!comment) return fail(res, 404, 'Comment not found.');
    const i = comment.likes.indexOf(viewer.id);
    if (i >= 0) comment.likes.splice(i, 1); else comment.likes.push(viewer.id);
    saveDb();
    return sendJson(res, 200, { likeCount: comment.likes.length, likedByMe: i < 0 });
  }

  if (parts[1] === 'users' && parts[2] && method === 'POST' && parts[3] === 'follow') {
    if (!requireAuth()) return;
    if (parts[2] === viewer.id) return fail(res, 400, 'You cannot follow yourself.');
    if (!userById(parts[2])) return fail(res, 404, 'User not found.');
    const i = db.follows.findIndex((f) => f.followerId === viewer.id && f.followingId === parts[2]);
    if (i >= 0) db.follows.splice(i, 1); else db.follows.push({ followerId: viewer.id, followingId: parts[2] });
    saveDb();
    return sendJson(res, 200, { following: i < 0 });
  }

  if (parts[1] === 'community' && method === 'GET') {
    const recent = [...db.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
      .map((r) => ({ ...enrichReview(r, viewer), movie: enrichMovie(db.movies.find((m) => m.id === r.movieId)) }));
    return sendJson(res, 200, {
      leaderboard: leaderboard(), recent, poll: pollPayload(viewer),
      stats: { movies: db.movies.length, reviews: db.reviews.length, comments: db.comments.length, members: db.users.length },
    });
  }

  if (parts[1] === 'poll' && method === 'POST' && parts[2] === 'vote') {
    if (!requireAuth()) return;
    const body = await readBody(req);
    if (!db.poll.movieIds.includes(body.movieId)) return fail(res, 400, 'Pick one of the poll movies.');
    db.pollVotes = db.pollVotes.filter((v) => v.userId !== viewer.id);
    db.pollVotes.push({ userId: viewer.id, movieId: body.movieId });
    saveDb();
    return sendJson(res, 200, { poll: pollPayload(viewer) });
  }

  return fail(res, 404, 'Not found.');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET') return fail(res, 405, 'Method not allowed.');
    return serveStatic(req, res, decodeURIComponent(url.pathname));
  } catch (err) {
    return fail(res, err.status || 500, err.status ? err.message : 'Something went wrong on the server.');
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => console.log(`ReelTalk running at http://localhost:${PORT}`));
}
module.exports = { server };
