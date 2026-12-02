# Banana Quest

Banana Quest is a responsive, child-friendly visual quiz game. Players solve
banana puzzles, manage a shared supply of lives, earn XP, and progress through
100 levels. The application uses a React and Vite frontend, an Express API,
Supabase Auth and Postgres, and the external Banana puzzle API.

## Game at a glance

- 100 levels, with five correctly answered quizzes required to clear each level.
- A 30-second timer for each quiz.
- Up to three persistent lives, shared across quiz attempts and levels.
- One life is restored every ten minutes while below the three-life limit.
- XP depends on wrong attempts, but is awarded only after all five quizzes in
  the level are passed.
- A level grid shows completed, currently available, and locked levels.
- Dashboard pages show player stats, a top-ten XP leaderboard, and a profile.

## Player journey

1. **Register or sign in.** Create an account with a nickname, email, and
   password, or sign into an existing account. Supabase Auth manages account
   credentials and email verification.
2. **Open Home.** The Home dashboard summarizes the current level, recorded
   level attempts, total XP, and a link to the leaderboard.
3. **Check Levels.** The Levels page displays levels 1–100. Completed levels
   are marked complete, the current level is available, and later levels are
   locked until progression reaches them.
4. **Start Play.** A new attempt starts at the player's saved current level.
   At least one life is required to begin.
5. **Solve five quizzes.** Each quiz presents a visual puzzle, ten possible
   number answers (0–9), a 30-second timer, the current score, and the lives
   remaining. On wide screens, the puzzle is beside the answer panel; on small
   screens, the layout stacks vertically.
6. **Review the result.** Passing all five quizzes clears the level, awards its
   earned XP, and advances the player. Running out of lives ends and saves the
   attempt as uncleared, with no XP awarded. The player can retry the same
   level after at least one life recharges.
7. **Compare progress.** The Leaderboard ranks players by total XP. The Profile
   page shows the signed-in player's level, attempts, XP, and rank.

## Gameplay rules

### Levels and quizzes

- There are 100 levels. Each level consists of five quizzes.
- A quiz counts as passed only when the player answers it correctly.
- Wrong answers do not advance to the next quiz. The same quiz can be retried
  while the player has lives remaining; each retry starts a fresh 30-second
  timer.
- A level is cleared only after all five quizzes have been answered correctly.
- Clearing a level awards its accumulated XP and unlocks the next level. Level
  progression stops at level 100; there is no level 101.
- If an attempt ends before the fifth quiz is passed, the current level does
  not advance and no XP from that attempt is added to the player's total.

### Lives and the timer

- A new account starts with three lives. Lives are stored in the player's
  profile and are shared across attempts and levels; starting another attempt
  does not refill them.
- An incorrect answer uses one life. A timeout also uses one life when the
  player continues or ends the expired quiz.
- If at least one life remains, the player may retry the same quiz.
- A correct answer restores one life, up to the maximum of three.
- Below the maximum, one life recharges every ten minutes. Recharge continues
  while the player is away, and the timer is shown in the game.
- When a mistake consumes the last life, the level attempt is ended and saved
  as uncleared. The player must wait until at least one life has recharged
  before starting another attempt.

### XP and puzzle points

Each correctly passed quiz contributes pending XP according to the number of
wrong attempts made on that quiz:

| Wrong attempts on the quiz | XP for that quiz |
|---:|---:|
| 0 | 100 XP |
| 1 | 60 XP |
| 2 | 40 XP |
| 3 or more | 10 XP |

Pending quiz XP is awarded to the player's total only when the full five-quiz
level is cleared. If the level is not cleared, that attempt awards zero XP.
Wrong answers themselves award no XP.

The score shown during a puzzle is **puzzle points**, not XP. A correct answer
earns 100 base points plus two points for each second remaining on the timer;
remaining seconds are rounded up for this calculation. A wrong answer earns
zero puzzle points. Puzzle points are recorded separately and do not determine
the XP leaderboard ranking.

### Ending an attempt

- Passing the fifth quiz finishes the level and displays the level result and
  XP award.
- Losing the last life automatically finishes and saves the attempt as
  uncleared.
- The **Stop game** button ends the current attempt early. If at least one quiz
  was completed, the attempt is saved, but it does not award XP or advance the
  level. An attempt stopped before any quiz is completed does not create a
  score record.
- Active attempts are held in backend memory for up to two hours. Restarting
  the backend ends any active attempt; saved profile progress, XP, attempt
  records, and lives remain in Supabase.

## Dashboard pages

### Home

The Home page welcomes the player and summarizes:

- Current level and its level name.
- Number of saved level attempts.
- Total XP.
- Best streak recorded on a saved attempt.
- A shortcut to the XP leaderboard.

### Play

The Play page contains the quest introduction, puzzle, answer choices, timer,
score, lives, feedback, and result screens. Select one answer and submit it
before the timer expires. The game reports whether it was correct and offers a
retry or the next quiz as appropriate.

If the player runs out of lives, the result screen shows the life-recharge
countdown and disables retry until at least one life is available.

### Levels

The Levels page shows all 100 levels in a responsive grid:

- **Completed:** the level has a saved, XP-awarded clear.
- **Available:** the player's current level.
- **Locked:** a level beyond the current progression.

The page also shows the number of completed levels and the player's current XP.

### Leaderboard

The top-ten leaderboard sorts players by total XP, then uses best puzzle score
and nickname as tie-breakers. The database's Step 10 adds five fictional
sample names for presentation. They are leaderboard-only entries, not real
people or sign-in accounts.

### Profile

The Profile page displays the signed-in player's nickname and email, current
level, number of saved level attempts, total XP, and leaderboard rank.

## Accounts and password recovery

- Nicknames must be 2–20 characters and use letters, numbers, spaces,
  underscores, or hyphens.
- Passwords must be 8–72 characters. A special character is not required by
  the application's validation.
- If email confirmation is enabled in Supabase Auth, a new player must verify
  their email before signing in.
- The **Forgot password** flow emails a Supabase recovery link. Opening the link
  in the configured frontend lets the player choose a new password.
- The browser stores the active Supabase session in session storage. Logging
  out removes that browser session.

## Local development

### Requirements

- Node.js and npm.
- A Supabase project with Auth enabled.
- Network access to the Banana puzzle API.

### Configure Supabase

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and the backend-only
   `SUPABASE_SECRET_KEY` to values from your Supabase project.
3. Set `FRONTEND_URL` to the frontend origin, normally
   `http://localhost:5173`.
4. In Supabase Auth settings, enable email confirmations if desired and add
   `FRONTEND_URL` to the allowed redirect URLs for password recovery.
5. Run [`database/schema.sql`](database/schema.sql) in the Supabase SQL Editor
   from top to bottom. This creates the tables, security policies, life
   recharge function, XP progression fields, leaderboard view, and sample
   leaderboard rows. SQL is not applied automatically by the app.

Never put the Supabase secret key in frontend configuration or commit real
`.env` files.

### Install and run

Clone the repository first:

```powershell
git clone https://github.com/Kirishoth-Prabakaran/Banana-Quest-Game.git
Set-Location Banana-Quest-Game
```

In one terminal:

```powershell
Set-Location backend
npm install
npm run dev
```

In another terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

The frontend defaults to the API at `http://localhost:3000`. If the API uses a
different URL, copy `frontend/.env.example` to `frontend/.env` and set
`VITE_API_URL`.

### Useful frontend checks

Run from the repository root:

```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Architecture and data

- **Frontend:** React and Vite render the registration, dashboard, quiz, and
  results screens.
- **Backend:** Express authenticates requests and manages active quiz
  attempts, lives, answers, scores, and progression.
- **Supabase Auth:** Stores player credentials and issues login/recovery
  sessions.
- **Supabase Postgres:** Stores profiles, persistent lives and recharge times,
  level/XP progress, and saved attempt records.
- **Banana API:** Supplies puzzle images and solutions. The backend validates
  the puzzle response and keeps each solution server-side; the browser receives
  the image and a temporary puzzle ID, not the answer.

Game endpoints require the player's bearer token. Validated score, life, and
progress updates use the backend-only Supabase secret key. The game-score
table and ranking view are not directly writable by browser clients.
