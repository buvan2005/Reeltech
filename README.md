# ReelTalk 🎬

A real public movie-review website, built for Buvan.

- **People's UI** (`/`): browse/search/filter 41 movies (Indian + world
  cinema, CSS poster art — no hotlinked images), star reviews with spoiler
  blur, comments, reactions to movies and comments (😍 Loved it / 👍 Liked /
  😐 Meh / 👎 Not for me), likes, follows, watchlist, weekly poll, leaderboard.
- **Admin cabin** (`/admin`): Buvan's separate space, gated by his own
  `ADMIN_PASSWORD` environment variable. Add/edit/remove movies, delete
  reviews/comments, clear reactions, rename/suspend/remove people, set the
  weekly poll.
- **Hosting**: Vercel (serverless) + Supabase Postgres for persistence.
  Locally it runs on a JSON file with zero dependencies. See **DEPLOY.md**.

```bash
npm start                                # http://localhost:3000
ADMIN_PASSWORD=choose-one npm start      # enables /admin
ADMIN_PASSWORD=test-admin-pass npm test  # tests
```

---

# ReelTalk 🎬

A community **movie review website** where people don't just read reviews — they interact.

Built with Buvan ([@buvan2005](https://github.com/buvan2005)).

## What people can do

- **Discover** — browse 15 seeded films, search by title/director/actor, filter by genre, sort by most discussed / highest rated / newest.
- **Accounts** — register and sign in (passwords hashed with scrypt, sessions are hashed tokens).
- **Review** — 1–5 star rating, headline, full review, spoiler tag with tap-to-reveal blur. One review per person per film; posting again edits it.
- **Interact** — comment on any review, like reviews and comments, follow reviewers, delete your own review.
- **Watchlist** — save films for later.
- **Community page** — top-reviewer leaderboard, latest reviews, and a **weekly poll** everyone can vote in (and change their vote).
- **Add movies** — any signed-in member can add a film for the community to review.
- **Share** — native share sheet on mobile, copy-link elsewhere.

## Run it

No dependencies — just Node.js 18+.

```bash
npm start          # http://localhost:3000
npm test           # API test suite (node --test)
npm run dev        # auto-restart while editing
```

Environment variables:

| Variable  | Default         | Meaning                        |
|-----------|-----------------|--------------------------------|
| `PORT`    | `3000`          | Port to listen on              |
| `HOST`    | `0.0.0.0`       | Interface to bind              |
| `DB_PATH` | `data/db.json`  | Where the JSON database lives  |

On first run the database is created and seeded with movies, demo reviewers,
reviews, comments and a poll, so the site feels alive immediately.
Demo reviewers (Meera, Arjun, Sana, Kabir) can't sign in — they're seed content.

## Put it online (so other people can really interact)

**Vercel + Supabase** is the prepared path — see [DEPLOY.md](DEPLOY.md).
Vercel serves `public/` and runs the API from `api/index.js`; when
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, state lives in the
Supabase table from `supabase/schema.sql` instead of the local JSON file
(serverless hosts have no lasting disk).

Any always-on Node host (Render / Railway / Fly.io) also works with
`npm start`; set `DB_PATH` to a persistent disk there, or use the same
Supabase settings.

## Project layout

```
server.js          Zero-dependency Node server: REST API + static files + JSON store
public/index.html  Page structure (Discover / Movie / Community / Watchlist)
public/styles.css  Cinema-dark responsive design
public/app.js      Frontend logic (auth, reviews, comments, likes, poll…)
test/api.test.js   End-to-end API tests
data/db.json       Created on first run (git-ignored)
```

## API sketch

```
GET    /api/movies?search=&genre=&sort=     list + filter movies
GET    /api/movies/:id                      movie + reviews + comments
POST   /api/movies                          add a movie            (auth)
POST   /api/movies/:id/reviews              post/edit your review  (auth)
POST   /api/movies/:id/watchlist            toggle watchlist       (auth)
POST   /api/reviews/:id/like                toggle like            (auth)
POST   /api/reviews/:id/comments            comment on a review    (auth)
DELETE /api/reviews/:id                     delete your review     (auth)
POST   /api/comments/:id/like               toggle comment like    (auth)
POST   /api/users/:id/follow                toggle follow          (auth)
GET    /api/community                       leaderboard, recent, poll, stats
POST   /api/poll/vote                       vote in weekly poll    (auth)
POST   /api/auth/register | login | logout
GET    /api/auth/me
```

## Ideas to build next together

- Real poster images via TMDB API
- Email verification + password reset
- Notifications when someone comments on your review
- Moderation tools (report / hide) and an admin role
- Postgres database + deployment with a custom domain
