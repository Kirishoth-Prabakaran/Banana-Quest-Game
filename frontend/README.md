# Banana Quest

Banana Quest is a child-friendly quiz game. The first screen is an explorer
registration page built with React and Vite. Accounts use Supabase Auth; the
player's nickname is stored in a minimal profile row.

For the complete player journey, dashboard guide, and gameplay rules, see the
[main project README](../README.md#player-journey).

## Database setup

Run [`../database/schema.sql`](../database/schema.sql) in the Supabase SQL
Editor from top to bottom. It creates the profile and registration tables,
assigns sequential `Player001`-style IDs when accounts are created, backfills
existing accounts, configures row-level security, and creates the game-score
table and ranking view. Passwords remain in Supabase Auth and are never stored
in the game-score table. Re-run the schema after pulling changes. Supabase does
not allow the app's publishable key to create tables at runtime, so this SQL
must be applied once in the SQL Editor or as a deployment migration.

In Supabase Auth settings, enable email confirmations so new accounts verify
their email address before signing in. Add the frontend origin from
`FRONTEND_URL` (for example `http://localhost:5173`) to Supabase's allowed
redirect URLs so password recovery links return to the app.

## Run locally

1. Copy `backend/.env.example` to `backend/.env` and fill in the Supabase URL,
   publishable key, and backend-only secret/service-role key from your Supabase
   project. Never expose or commit the secret key.
2. Copy `frontend/.env.example` to `frontend/.env` if the API is not running at
   `http://localhost:3000`.
3. In `backend`, run `npm install`, then `npm run dev`.
4. In `frontend`, run `npm install`, then `npm run dev`.

The backend exposes `POST /api/auth/register`, `POST /api/auth/login`,
`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, and
`GET /api/health`. Password recovery sends a Supabase email link back to the
frontend; opening it lets the player choose a new password. Login returns a
Supabase session that the frontend keeps in the current browser tab's session
storage. Never put a Supabase secret key in frontend code or commit real `.env`
files.

## Banana puzzle game

The Play view runs five timed quizzes per level across 100 levels. A new
account starts with three lives, which are shared across attempts and stored in
the player's profile. A wrong answer or timeout uses one life and allows a
retry of the same quiz while lives remain; a correct answer restores one life
up to three. A missing life recharges every ten minutes, including while the
player is away. When the last life is used, the level attempt ends and is saved
as uncleared without XP or level advancement. The player can retry the same
level after at least one life recharges.

Each correctly passed quiz contributes XP based on its wrong attempts: 100 XP
with none, 60 XP after one, 40 XP after two, and 10 XP after three or more.
Quiz XP is held until all five quizzes in the level are passed. Clearing a
level adds the earned XP to the player's total and unlocks the next level, up
to level 100. Puzzle points are separate from XP. The dashboard and leaderboard
rank players by XP. Step 10 of the database schema adds five fictional players
with realistic-looking names to the leaderboard for presentation; these are
sample entries, not real accounts, and cannot sign in.

The Levels dashboard shows all 100 levels in a grid, marking finished levels,
the currently available level, and locked levels. Finished status is based on
the saved, XP-awarded level records.

The backend fetches each puzzle from the Banana API and keeps its solution
server-side. The frontend receives only the image URL and temporary IDs; the
backend checks answers and calculates points. Passing all five quizzes awards
the pending XP and advances the level. Stopping early saves an attempt if at
least one quiz was completed but does not award XP; stopping before a completed
quiz creates no score record. The dashboard displays XP, current level,
completed levels, attempts, best streak, personal rank, and the top-ten
leaderboard. Active attempts are held in backend memory for up to two hours, so
a server restart ends any attempt that was in progress; saved XP, level
progress, scores, and player lives remain in Supabase.

Game endpoints require the logged-in user's bearer token. The backend uses
`SUPABASE_SECRET_KEY` for validated score writes, player-life updates, and
leaderboard queries; the game-score table is not directly accessible to browser
clients.
