# Banana Quest

Banana Quest is a child-friendly quiz game. The first screen is an explorer
registration page built with React and Vite. Accounts use Supabase Auth; the
player's nickname is stored in a minimal profile row.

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

The Play view runs a five-round timed puzzle challenge. Each quest starts with
three lives. A wrong answer or timeout uses one life and allows a retry of the
same puzzle while lives remain; a correct answer restores one life up to three.
When no lives remain, the player moves on to the next puzzle. The backend
fetches each puzzle from the Banana API and keeps its solution server-side. The
frontend receives only the image URL and temporary IDs; the backend checks
answers and calculates points. A completed or stopped quest with at least one
finished round is saved to Supabase. The dashboard displays cumulative score,
level progress, completed quests, best streak, personal rank, and the top-ten
leaderboard. Active rounds are held in backend memory, so a server restart
ends any quest that was in progress; saved scores remain in Supabase.

Game endpoints require the logged-in user's bearer token. The backend uses
`SUPABASE_SECRET_KEY` only for validated score writes and leaderboard queries;
the game-score table is not directly accessible to browser clients.
