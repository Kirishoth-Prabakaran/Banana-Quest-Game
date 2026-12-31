# Banana Quest

Banana Quest is a responsive visual puzzle and quiz game developed by **Kirishoth Prabakaran**. Players progress through 100 levels, solve five banana-based puzzles per level, manage a limited number of lives, collect XP, and compete on a leaderboard.

The project combines a React frontend, an Express API, Supabase authentication and PostgreSQL, and the Marc Conrad Banana puzzle API.

## Table of Contents

- [Game Overview](#game-overview)
- [Features](#features)
- [How to Play](#how-to-play)
- [Gameplay Rules](#gameplay-rules)
- [Pages](#pages)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Local Setup](#local-setup)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [API Overview](#api-overview)
- [Development Guide](#development-guide)
- [Production Notes](#production-notes)
- [Troubleshooting](#troubleshooting)
- [Developer](#developer)

## Game Overview

Banana Quest presents a picture puzzle to the player. The player examines the image, calculates the missing number, chooses an answer from 0 to 9, and submits it within 30 seconds.

Each level contains five puzzles:

- Five correct answers clear the level.
- A wrong answer or timeout consumes one life.
- The wrong-answer count on a puzzle determines how much XP it contributes.
- XP is only awarded after the complete level is cleared.
- Clearing a level advances the player to the next level.
- Progress continues through level 100.

## Features

### Gameplay

- 100 progressive levels
- Five timed puzzles per level
- Visual puzzles from the Banana API
- Ten answer choices, numbered 0 through 9
- 30-second timer for every puzzle
- Persistent three-life system
- Automatic life recharge every 10 minutes
- XP rewards based on first-attempt performance
- Separate puzzle-points and XP systems
- Player streak tracking
- Completed, available, and locked level states
- Server-side puzzle answer validation

### Accounts

- Nickname, email, and password registration
- Supabase authentication
- Optional email verification
- Login and logout
- Forgot-password email flow
- Password reset flow
- Session storage for the active browser session

### Dashboard

- Home overview
- Current level and level name
- Level attempt totals
- Puzzle and XP statistics
- Top-ten leaderboard
- Completed-level grid
- Player profile
- Leaderboard rank
- Live life and recharge countdown

## How to Play

1. Register an account or log in.
2. Open the **Home** page and select **Play**.
3. Study the puzzle image.
4. Choose a number from 0 to 9.
5. Submit the answer before the 30-second timer expires.
6. Continue to the next puzzle after a correct answer.
7. Retry the same puzzle after a wrong answer if a life remains.
8. Clear all five puzzles to receive the level XP and unlock the next level.

The player must have at least one life to start a level attempt.

## Gameplay Rules

### Levels

- There are 100 levels.
- One level always consists of five puzzles.
- A level is only marked complete after five correct answers.
- A cleared level unlocks the following level.
- Level 100 is the final level; progression does not continue beyond it.

### Lives

Every new account starts with three lives.

- A wrong answer consumes one life.
- A timeout consumes one life.
- A correct answer restores one life, up to the maximum of three.
- Lives recharge by one every ten minutes while below the maximum.
- Recharge time continues while the player is away.
- The player cannot start or continue an attempt with zero lives.
- Losing the final life ends the attempt and records it as uncleared.
- The attempt must be restarted after at least one life is available.

Lives are stored in the Supabase profile and synchronized by the backend. Restarting the Express server does not reset the player's saved lives.

### XP

XP depends on how many wrong attempts are made on an individual puzzle:

| Wrong Attempts on the Puzzle | XP Awarded |
| ---: | ---: |
| 0 | 100 XP |
| 1 | 60 XP |
| 2 | 40 XP |
| 3 or more | 10 XP |

Puzzle XP is accumulated during the level but is only added to the player's profile after all five puzzles are passed.

If a level is failed or stopped early, no XP is awarded for that attempt.

### Puzzle Points

Puzzle points are separate from XP and leaderboard XP.

For a correct answer:

```text
Puzzle points = 100 + (seconds remaining × 2)
```

Remaining seconds are rounded up. A wrong answer or timeout awards no puzzle points.

Puzzle points contribute to the player's recorded best puzzle score. The leaderboard ranking is primarily based on total XP.

### Streaks

- A streak increases after each correct answer.
- A wrong answer resets the current streak.
- A timeout resets the current streak.
- The best streak is saved with the attempt.

### Ending an Attempt

An attempt may end by:

- Clearing all five puzzles
- Running out of lives
- Using the **Stop game** button

Passing all five puzzles saves the clear, awards XP, and advances the level.

Running out of lives saves the attempt as uncleared and awards no XP.

Stopping early:

- Saves a record only if at least one puzzle was completed.
- Does not award XP.
- Does not advance the level.
- Creates no score record if stopped before the first completed puzzle.

Active attempts are kept in Express server memory for up to two hours. Restarting the backend removes active attempts, but Supabase retains player progress, lives, XP, and saved attempt records.

## Pages

### Home

The Home page presents:

- Welcome message
- Current level
- Level name
- Saved level attempt count
- Total XP
- Best streak
- Leaderboard shortcut
- Play shortcut

### Play

The Play page provides:

- Visual puzzle
- 30-second countdown
- Answer buttons from 0 to 9
- Current puzzle points
- Correct-answer count
- Lives remaining
- Current and best streak
- XP earned during the attempt
- Correct, incorrect, retry, timeout, and result feedback

### Levels

The Levels page contains a grid for all 100 levels.

- **Completed:** awarded and saved as cleared
- **Available:** the player's current level
- **Locked:** a level beyond the player's current level

### Leaderboard

The leaderboard shows the top ten players by:

1. Total XP
2. Best puzzle score
3. Nickname
4. User ID, for deterministic tie-breaking

The database also contains five fictional sample players for presentation purposes. These entries are not Supabase accounts and cannot log in.

### Profile

The Profile page shows:

- Nickname
- Email
- Current level
- Saved level attempts
- Total XP
- Leaderboard rank

## Technology Stack

| Area | Technology |
| --- | --- |
| Frontend framework | React 19 |
| Frontend build tool | Vite 8 |
| Routing | React state-based dashboard navigation |
| HTTP requests | Fetch API |
| Backend framework | Express 5 |
| Authentication | Supabase Auth |
| Database | Supabase PostgreSQL |
| Puzzle source | Marc Conrad Banana API |
| Environment configuration | dotenv |
| Backend development | Nodemon |
| Frontend linting | Oxlint |

## Project Structure

```text
Banana-Quest/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── supabase.js
│   │   │   └── supabaseAdmin.js
│   │   ├── routes/
│   │   │   ├── auth.js
│   │   │   └── game.js
│   │   ├── app.js
│   │   └── server.js
│   ├── .env.example
│   └── package.json
├── database/
│   └── schema.sql
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Local Setup

### Requirements

- Node.js 20 or newer is recommended
- npm
- A Supabase project
- Internet access for Supabase and the Banana API

### 1. Clone the Repository

```powershell
git clone https://github.com/Kirishoth-Prabakaran/Banana-Quest-Game.git
Set-Location Banana-Quest-Game
```

### 2. Configure the Backend

```powershell
Set-Location backend
Copy-Item .env.example .env
npm install
```

Edit `backend/.env` with your Supabase project values.

### 3. Configure the Frontend

```powershell
Set-Location ..\frontend
Copy-Item .env.example .env
npm install
```

Update `VITE_API_URL` if the backend is not running on port 3000.

### 4. Apply the Database Schema

Open `database/schema.sql` and run it in the Supabase SQL Editor. Apply all steps in order.

### 5. Start the Backend

In one terminal:

```powershell
Set-Location backend
npm run dev
```

The API uses `http://localhost:3000` by default.

### 6. Start the Frontend

In a second terminal:

```powershell
Set-Location frontend
npm run dev
```

The Vite frontend normally uses `http://localhost:5173`.

### 7. Open the Game

Visit:

```text
http://localhost:5173
```

You can check that the API is running at:

```text
http://localhost:3000/api/health
```

## Environment Variables

### Backend: `backend/.env`

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
SUPABASE_SECRET_KEY=your-supabase-secret-key
FRONTEND_URL=http://localhost:5173
PORT=3000
```

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase client/publishable key |
| `SUPABASE_SECRET_KEY` | Backend-only secret key used for privileged operations |
| `FRONTEND_URL` | Frontend origin allowed by CORS and password recovery |
| `PORT` | Express server port |

### Frontend: `frontend/.env`

```env
VITE_API_URL=http://localhost:3000
```

Never expose `SUPABASE_SECRET_KEY` through `VITE_*` variables or commit real `.env` files.

## Database Setup

Run [database/schema.sql](database/schema.sql) in the Supabase SQL Editor.

The schema creates:

- `profiles`
- `register`
- `game_scores`
- `player_rankings`
- Profile creation trigger
- Existing-user backfill logic
- Life recharge function
- Level progression fields
- XP award function
- Player rank function
- Row-level security policies
- Five fictional leaderboard entries

Password credentials remain in Supabase Auth. They are not stored in Banana Quest database tables.

In Supabase Authentication settings:

1. Enable email confirmation if verification is required.
2. Add `http://localhost:5173` to the allowed frontend redirect URLs.
3. Add the production frontend URL before deployment.

## API Overview

### Health

| Method | Endpoint | Authentication | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | No | Check backend availability |

### Authentication

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Register an account |
| `POST` | `/api/auth/login` | Authenticate and receive a session |
| `POST` | `/api/auth/forgot-password` | Send a password recovery email |
| `POST` | `/api/auth/reset-password` | Update a password using a recovery token |

### Game

All game routes require a Supabase bearer access token.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/game/start` | Start a level attempt |
| `POST` | `/api/game/answer` | Submit an answer |
| `POST` | `/api/game/status` | Recalculate and return life status |
| `POST` | `/api/game/next` | Load the next puzzle or level result |
| `POST` | `/api/game/finish` | Save a stopped or completed attempt |
| `GET` | `/api/game/stats` | Get dashboard statistics |
| `GET` | `/api/game/leaderboard` | Get the top-ten leaderboard |

## Development Guide

### Backend Scripts

```powershell
Set-Location backend
npm run dev    # Run with Nodemon
npm start      # Run with Node
```

### Frontend Scripts

```powershell
Set-Location frontend
npm run dev
npm run lint
npm run build
npm run preview
```

For a frontend build:

```powershell
npm run build
```

The generated production files are placed in `frontend/dist`.

### Important Logic

- `frontend/src/App.jsx`
  - Account forms
  - Dashboard navigation
  - Session storage
  - Timer behavior
  - Answer submission
  - Game result screens
- `backend/src/routes/game.js`
  - Token authentication
  - Puzzle retrieval
  - Life synchronization
  - XP calculation
  - Attempt state
  - Score persistence
- `backend/src/routes/auth.js`
  - Registration
  - Login
  - Password recovery
- `database/schema.sql`
  - Profiles
  - Lives
  - XP
  - Level progression
  - Leaderboard and ranks

## Production Notes

Before deployment:

- Set `FRONTEND_URL` to the deployed frontend origin.
- Set `VITE_API_URL` to the deployed backend URL.
- Enable HTTPS for both applications.
- Add the production recovery redirect URL to Supabase.
- Keep `SUPABASE_SECRET_KEY` only on the backend server.
- Apply `database/schema.sql` to the production Supabase project.
- Restrict CORS to the intended frontend origin.
- Configure the external Banana API availability monitoring.
- Store active gameplay state in an external store or database for multiple backend instances.

The current Express implementation keeps active games in memory. It is suitable for local development and a single backend process. A horizontally scaled deployment would need shared game state.

## Troubleshooting

### The frontend cannot reach the backend

- Confirm the backend is running.
- Open `http://localhost:3000/api/health`.
- Verify `VITE_API_URL` in `frontend/.env`.
- Restart Vite after changing `VITE_API_URL`.

### Registration or login fails

- Verify all backend Supabase environment variables.
- Confirm the Supabase project URL and keys.
- Apply `database/schema.sql`.
- Check whether email confirmation is enabled.
- Confirm the request is not blocked by CORS.

### Supabase operations fail

- Confirm `SUPABASE_SECRET_KEY` belongs to the backend environment.
- Confirm the key has service-role privileges.
- Run or re-run the required sections of `database/schema.sql`.
- Check the Supabase SQL logs and Express terminal output.

### Password recovery does not return to the game

- Add `FRONTEND_URL` to Supabase redirect URLs.
- Confirm `FRONTEND_URL=http://localhost:5173` locally.
- Open the recovery link in the same frontend origin.

### Puzzles do not load

- Confirm internet access.
- Verify that the Marc Conrad Banana API is available.
- Check the Express terminal for puzzle validation or HTTP errors.

### Lives do not recharge

- Confirm `update_player_lives` was created by the database schema.
- Verify `next_life_at` is updated in the player's profile.
- Wait for the recharge request to synchronize after the countdown reaches zero.

## Developer

**Developed by Kirishoth Prabakaran**

Repository:

[https://github.com/Kirishoth-Prabakaran/Banana-Quest-Game](https://github.com/Kirishoth-Prabakaran/Banana-Quest-Game)
