import { useEffect, useState } from 'react'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'
const GAME_ROUNDS = 5
const ROUND_SECONDS = 30
const ANSWER_CHOICES = Array.from({ length: 10 }, (_, index) => index)
const EMPTY_FORM = {
  nickname: '',
  email: '',
  password: '',
  confirmPassword: '',
}

function getStoredPlayer() {
  try {
    const session = JSON.parse(sessionStorage.getItem('bananaQuestSession') || 'null')
    return session?.accessToken && session.user?.email ? session.user : null
  } catch {
    return null
  }
}

function App() {
  const [mode, setMode] = useState('register')
  const [form, setForm] = useState(EMPTY_FORM)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [player, setPlayer] = useState(getStoredPlayer)
  const [dashboardView, setDashboardView] = useState('home')
  const [gameStatus, setGameStatus] = useState('idle')
  const [gameError, setGameError] = useState('')
  const [puzzle, setPuzzle] = useState(null)
  const [currentRound, setCurrentRound] = useState(1)
  const [remainingTime, setRemainingTime] = useState(ROUND_SECONDS)
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [answerFeedback, setAnswerFeedback] = useState(null)
  const [isCheckingAnswer, setIsCheckingAnswer] = useState(false)
  const [score, setScore] = useState(0)
  const [correctAnswers, setCorrectAnswers] = useState(0)
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)

  useEffect(() => {
    if (gameStatus !== 'playing' || answerFeedback || isCheckingAnswer) {
      return undefined
    }

    const timer = setTimeout(() => {
      if (remainingTime <= 1) {
        setRemainingTime(0)
        setAnswerFeedback({ correct: false, points: 0, timedOut: true })
        setStreak(0)
        return
      }

      setRemainingTime(remainingTime - 1)
    }, 1000)

    return () => clearTimeout(timer)
  }, [answerFeedback, gameStatus, isCheckingAnswer, remainingTime])

  function updateForm(event) {
    setForm((currentForm) => ({
      ...currentForm,
      [event.target.name]: event.target.value,
    }))
    setMessage('')
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setMessage('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setMessage('')

    if (mode === 'register' && form.password !== form.confirmPassword) {
      setMessageType('error')
      setMessage('Those passwords do not match. Try again!')
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch(`${API_URL}/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'register'
            ? {
                nickname: form.nickname,
                email: form.email,
                password: form.password,
              }
            : { email: form.email, password: form.password },
        ),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message || 'We could not complete your request.')
      }

      if (mode === 'login') {
        if (!result.session?.accessToken || !result.session?.refreshToken) {
          throw new Error('The login response did not include a valid session.')
        }
        sessionStorage.setItem('bananaQuestSession', JSON.stringify(result.session))
        setPlayer(result.session.user)
        setDashboardView('home')
      }

      setMessageType('success')
      setMessage(result.message)
      setForm(EMPTY_FORM)
    } catch (error) {
      setMessageType('error')
      setMessage(
        error instanceof TypeError
          ? 'We could not reach the game server. Please try again in a moment.'
          : error.message,
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleLogout() {
    sessionStorage.removeItem('bananaQuestSession')
    setPlayer(null)
    setDashboardView('home')
    setMessageType('success')
    setMessage('You have logged out. Come back soon, explorer!')
  }

  async function loadPuzzle(round) {
    setGameStatus('loading')
    setGameError('')
    setPuzzle(null)
    setAnswerFeedback(null)
    setSelectedAnswer('')

    try {
      const response = await fetch(`${API_URL}/api/game/puzzle`)
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message || 'We could not load a puzzle.')
      }
      if (!result.puzzleId || !result.question) {
        throw new Error('The game server returned an invalid puzzle.')
      }

      setPuzzle(result)
      setCurrentRound(round)
      setRemainingTime(ROUND_SECONDS)
      setGameStatus('playing')
    } catch (error) {
      setGameError(
        error instanceof TypeError
          ? 'We could not reach the game server. Please try again.'
          : error.message,
      )
      setGameStatus('error')
    }
  }

  function startGame() {
    setScore(0)
    setCorrectAnswers(0)
    setStreak(0)
    setBestStreak(0)
    setCurrentRound(1)
    loadPuzzle(1)
  }

  async function submitPuzzleAnswer(event) {
    event.preventDefault()
    if (
      !puzzle ||
      selectedAnswer === '' ||
      answerFeedback ||
      isCheckingAnswer ||
      remainingTime === 0
    ) {
      return
    }

    setIsCheckingAnswer(true)
    setGameError('')

    try {
      const response = await fetch(`${API_URL}/api/game/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          puzzleId: puzzle.puzzleId,
          answer: Number(selectedAnswer),
        }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message || 'We could not check that answer.')
      }

      const points = result.correct ? 100 + remainingTime * 2 : 0
      const nextStreak = result.correct ? streak + 1 : 0
      setScore((total) => total + points)
      setCorrectAnswers((total) => total + Number(result.correct))
      setStreak(nextStreak)
      setBestStreak((best) => Math.max(best, nextStreak))
      setAnswerFeedback({ correct: result.correct, points, timedOut: false })
    } catch (error) {
      setGameError(
        error instanceof TypeError
          ? 'We could not reach the game server. Please try again.'
          : error.message,
      )
    } finally {
      setIsCheckingAnswer(false)
    }
  }

  function continueGame() {
    if (currentRound === GAME_ROUNDS) {
      setGameStatus('complete')
      return
    }

    loadPuzzle(currentRound + 1)
  }

  function stopGame() {
    setGameStatus('idle')
    setPuzzle(null)
    setAnswerFeedback(null)
    setSelectedAnswer('')
    setGameError('')
  }

  const isRegistering = mode === 'register'
  const playerName = player?.nickname || 'Explorer'

  function renderGameContent() {
    if (gameStatus === 'idle') {
      return (
        <section className="game-panel game-intro">
          <span className="dashboard-panel-icon" aria-hidden="true">🍌</span>
          <p className="dashboard-eyebrow">THE BANANA BRAIN-TEASER</p>
          <h2>Ready for the Banana Quest?</h2>
          <p>Solve five picture puzzles. You have 30 seconds for each one, and faster correct answers earn more points.</p>
          <div className="game-rules">
            <span>🧩 5 puzzles</span>
            <span>⏱️ 30 seconds each</span>
            <span>⭐ Up to 160 points each</span>
          </div>
          <button className="dashboard-play-button" onClick={startGame} type="button">
            <span aria-hidden="true">▶</span> Start the quest
          </button>
        </section>
      )
    }

    if (gameStatus === 'loading') {
      return (
        <section aria-live="polite" className="game-panel game-message">
          <span className="dashboard-panel-icon" aria-hidden="true">🍌</span>
          <h2>Finding your next puzzle...</h2>
          <p>Get your explorer brain ready!</p>
        </section>
      )
    }

    if (gameStatus === 'error') {
      return (
        <section aria-live="polite" className="game-panel game-message">
          <span className="dashboard-panel-icon" aria-hidden="true">🌧️</span>
          <h2>We hit a banana peel</h2>
          <p className="game-error">{gameError}</p>
          <button className="dashboard-play-button" onClick={() => loadPuzzle(currentRound)} type="button">
            Try loading the puzzle again
          </button>
        </section>
      )
    }

    if (gameStatus === 'complete') {
      return (
        <section className="game-panel game-results">
          <span className="dashboard-panel-icon" aria-hidden="true">{correctAnswers >= 3 ? '🏆' : '🌟'}</span>
          <p className="dashboard-eyebrow">QUEST COMPLETE</p>
          <h2>{correctAnswers >= 3 ? 'Amazing exploring!' : 'Great effort, explorer!'}</h2>
          <p>You solved <strong>{correctAnswers}</strong> out of {GAME_ROUNDS} puzzles and earned <strong>{score}</strong> points.</p>
          <div className="game-result-stats">
            <div><strong>{score}</strong><span>Total points</span></div>
            <div><strong>{correctAnswers}/{GAME_ROUNDS}</strong><span>Correct answers</span></div>
            <div><strong>{bestStreak}</strong><span>Best streak</span></div>
          </div>
          <div className="game-result-actions">
            <button className="dashboard-play-button" onClick={startGame} type="button">
              Play again
            </button>
            <button className="dashboard-secondary-button" onClick={() => setGameStatus('idle')} type="button">
              Back to game intro
            </button>
          </div>
        </section>
      )
    }

    const timerPercentage = (remainingTime / ROUND_SECONDS) * 100

    return (
      <section aria-label="Banana puzzle game" className="game-panel game-round">
        <div className="game-topline">
          <div>
            <p className="dashboard-eyebrow">BANANA BRAIN-TEASER</p>
            <h2>Round {currentRound} <span>of {GAME_ROUNDS}</span></h2>
          </div>
          <div aria-label={`Current score: ${score} points`} className="game-score">
            <span>⭐</span> {score}
          </div>
        </div>

        <div
          aria-label={`${remainingTime} seconds remaining`}
          aria-valuemax={ROUND_SECONDS}
          aria-valuemin="0"
          aria-valuenow={remainingTime}
          className="game-timer-track"
          role="progressbar"
        >
          <span className={remainingTime <= 10 ? 'game-timer-low' : ''} style={{ width: `${timerPercentage}%` }} />
        </div>

        {puzzle && (
          <img
            alt={`Banana puzzle for round ${currentRound}`}
            className="puzzle-image"
            src={puzzle.question}
          />
        )}

        <form className="game-answer-form" onSubmit={submitPuzzleAnswer}>
          <fieldset disabled={Boolean(answerFeedback) || isCheckingAnswer}>
            <legend>Which number completes the puzzle?</legend>
            <div className="answer-choices">
              {ANSWER_CHOICES.map((answer) => (
                <button
                  aria-pressed={selectedAnswer === String(answer)}
                  className={`answer-choice${selectedAnswer === String(answer) ? ' selected' : ''}`}
                  key={answer}
                  onClick={() => setSelectedAnswer(String(answer))}
                  type="button"
                >
                  {answer}
                </button>
              ))}
            </div>
          </fieldset>
          {gameError && <p className="game-error" role="alert">{gameError}</p>}
          {answerFeedback && (
            <p aria-live="polite" className={`answer-feedback${answerFeedback.correct ? ' correct' : ' incorrect'}`}>
              {answerFeedback.timedOut
                ? 'Time’s up! Keep going, explorer.'
                : answerFeedback.correct
                  ? `Correct! You earned ${answerFeedback.points} points.`
                  : 'Not quite, but keep going!'}
            </p>
          )}
          {answerFeedback ? (
            <button className="dashboard-play-button game-action-button" onClick={continueGame} type="button">
              {currentRound === GAME_ROUNDS ? 'See your results' : 'Next puzzle'}
            </button>
          ) : (
            <button
              className="dashboard-play-button game-action-button"
              disabled={selectedAnswer === '' || isCheckingAnswer || remainingTime === 0}
              type="submit"
            >
              {isCheckingAnswer ? 'Checking answer...' : 'Lock in answer'}
            </button>
          )}
        </form>

        <div className="game-round-footer">
          <span>🔥 Streak: {streak}</span>
          <span>{remainingTime}s remaining</span>
          <button className="dashboard-secondary-button stop-game-button" onClick={stopGame} type="button">
            Stop game
          </button>
        </div>
      </section>
    )
  }

  function renderDashboardContent() {
    if (dashboardView === 'leaderboard') {
      return (
        <section className="dashboard-panel empty-state">
          <span className="dashboard-panel-icon" aria-hidden="true">🏆</span>
          <p className="dashboard-eyebrow">THE TOP EXPLORERS</p>
          <h2>Leaderboard</h2>
          <p>Scores will appear here after explorers start completing quizzes.</p>
          <button className="dashboard-secondary-button" onClick={() => setDashboardView('home')} type="button">
            Back to dashboard
          </button>
        </section>
      )
    }

    if (dashboardView === 'profile') {
      return (
        <section className="dashboard-panel profile-panel">
          <span className="dashboard-panel-icon" aria-hidden="true">🐼</span>
          <p className="dashboard-eyebrow">YOUR EXPLORER CARD</p>
          <h2>{playerName}</h2>
          <p className="profile-email">{player.email}</p>
          <div className="profile-detail">
            <span>Current level</span>
            <strong>Level 1 · Curious Cub</strong>
          </div>
          <div className="profile-detail">
            <span>Quizzes completed</span>
            <strong>0</strong>
          </div>
        </section>
      )
    }

    if (dashboardView === 'levels') {
      return (
        <section className="dashboard-panel levels-panel">
          <span className="dashboard-panel-icon" aria-hidden="true">⭐</span>
          <p className="dashboard-eyebrow">YOUR LEARNING JOURNEY</p>
          <h2>Level 1: Curious Cub</h2>
          <p>Complete quizzes to earn stars and unlock your next level.</p>
          <div className="progress-label">
            <span>Level progress</span>
            <strong>0 / 100 XP</strong>
          </div>
          <div
            aria-label="0 percent progress toward Level 2"
            className="progress-track"
            role="progressbar"
            aria-valuemax="100"
            aria-valuemin="0"
            aria-valuenow="0"
          >
            <span className="progress-fill" />
          </div>
          <p className="progress-caption">Your adventure is just getting started!</p>
        </section>
      )
    }

    if (dashboardView === 'play') {
      return renderGameContent()
    }

    return (
      <>
        <section className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">YOUR ADVENTURE STARTS HERE</p>
            <h1>Hi, {playerName} <span aria-hidden="true">👋</span></h1>
            <p>Ready to explore, learn, and have some fun?</p>
            <button className="dashboard-play-button" onClick={() => setDashboardView('play')} type="button">
              <span aria-hidden="true">▶</span> Play a quiz
            </button>
          </div>
          <div className="dashboard-welcome-panda" role="img" aria-label="Your panda quiz buddy">
            🐼
          </div>
          <span className="welcome-sparkle welcome-sparkle-one" aria-hidden="true">✦</span>
          <span className="welcome-sparkle welcome-sparkle-two" aria-hidden="true">✦</span>
        </section>

        <section aria-label="Your game stats" className="dashboard-stat-grid">
          <article className="dashboard-stat-card">
            <span className="stat-icon level-icon" aria-hidden="true">⭐</span>
            <div><p>YOUR LEVEL</p><strong>Level 1</strong><span>Curious Cub</span></div>
          </article>
          <article className="dashboard-stat-card">
            <span className="stat-icon quiz-icon" aria-hidden="true">🧩</span>
            <div><p>QUIZZES PLAYED</p><strong>0</strong><span>Every expert starts somewhere!</span></div>
          </article>
          <article className="dashboard-stat-card">
            <span className="stat-icon star-icon" aria-hidden="true">✨</span>
            <div><p>STARS EARNED</p><strong>0</strong><span>Your first star is waiting</span></div>
          </article>
        </section>

        <section className="dashboard-lower-grid">
          <article className="dashboard-panel progress-panel">
            <div className="panel-heading">
              <div><p className="dashboard-eyebrow">KEEP GROWING</p><h2>Level progress</h2></div>
              <span className="level-chip">LEVEL 1</span>
            </div>
            <div className="progress-label"><span>XP to next level</span><strong>0 / 100 XP</strong></div>
            <div
              aria-label="0 percent progress toward Level 2"
              className="progress-track"
              role="progressbar"
              aria-valuemax="100"
              aria-valuemin="0"
              aria-valuenow="0"
            >
              <span className="progress-fill" />
            </div>
            <p className="progress-caption">Play quizzes to earn XP and level up!</p>
          </article>

          <button className="dashboard-panel leaderboard-card" onClick={() => setDashboardView('leaderboard')} type="button">
            <span className="leaderboard-trophy" aria-hidden="true">🏆</span>
            <span className="dashboard-eyebrow">FRIENDLY CHALLENGE</span>
            <strong>Leaderboard</strong>
            <span>See how explorers are doing</span>
            <span className="leaderboard-arrow" aria-hidden="true">→</span>
          </button>
        </section>
      </>
    )
  }

  return (
    <main className={`register-page${player ? ' dashboard-page' : ''}`}>
      <div className="sunburst" aria-hidden="true" />
      <div className="floating-fruit fruit-one" aria-hidden="true">🍌</div>
      <div className="floating-fruit fruit-two" aria-hidden="true">⭐</div>
      <div className="floating-fruit fruit-three" aria-hidden="true">🍊</div>

      {player ? (
        <section aria-label="Explorer dashboard" className="dashboard">
          <header className="dashboard-header">
            <a className="brand" href="/" aria-label="Banana Quest dashboard">
              <span className="brand-icon" aria-hidden="true">🍌</span>
              <span>banana quest</span>
            </a>
            <nav aria-label="Dashboard navigation" className="dashboard-nav">
              {[
                ['home', 'Home'],
                ['play', 'Play'],
                ['leaderboard', 'Leaderboard'],
                ['levels', 'Levels'],
                ['profile', 'Profile'],
              ].map(([view, label]) => (
                <button
                  aria-current={dashboardView === view ? 'page' : undefined}
                  className={`dashboard-nav-button${dashboardView === view ? ' active' : ''}`}
                  key={view}
                  onClick={() => setDashboardView(view)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </nav>
            <button className="logout-button" onClick={handleLogout} type="button">Log out</button>
          </header>
          <div className="dashboard-content">
            {renderDashboardContent()}
          </div>
        </section>
      ) : (
      <section className="register-layout" aria-labelledby="welcome-heading">
        <div className="welcome-panel">
          <a className="brand" href="/" aria-label="Banana Quest home">
            <span className="brand-icon" aria-hidden="true">🍌</span>
            <span>banana quest</span>
          </a>

          <div className="welcome-copy">
            <p className="eyebrow">READY, SMART EXPLORER?</p>
            <h1 id="welcome-heading">
              Big brains.
              <br />
              <span>Banana</span> fun!
            </h1>
            <p className="welcome-description">
              Make your explorer profile and jump into quizzes, curious
              challenges, and a whole bunch of banana-powered fun.
            </p>
          </div>

          <div className="mascot" role="img" aria-label="A cheerful panda mascot">
            <span className="mascot-sparkle sparkle-left" aria-hidden="true">✦</span>
            <span className="mascot-panda" aria-hidden="true">🐼</span>
            <span className="mascot-sparkle sparkle-right" aria-hidden="true">✦</span>
            <span className="mascot-caption">Your next adventure awaits!</span>
          </div>
        </div>

        <div className="form-card">
              <div className="auth-tabs" aria-label="Account options">
                <button
                  aria-pressed={isRegistering}
                  className={`auth-tab${isRegistering ? ' active' : ''}`}
                  onClick={() => changeMode('register')}
                  type="button"
                >
                  Create account
                </button>
                <button
                  aria-pressed={!isRegistering}
                  className={`auth-tab${!isRegistering ? ' active' : ''}`}
                  onClick={() => changeMode('login')}
                  type="button"
                >
                  Log in
                </button>
              </div>

              <div className="card-heading">
                <span className="step-badge">
                  {isRegistering ? '🌟 YOUR ADVENTURE STARTS HERE' : '🐼 YOUR ADVENTURE CONTINUES'}
                </span>
                <h2>{isRegistering ? 'Create your explorer' : 'Welcome back, explorer!'}</h2>
                <p>
                  {isRegistering
                    ? 'Pick a nickname, then you’re ready to go!'
                    : 'Log in and hop back into the fun.'}
                </p>
              </div>

              <form onSubmit={handleSubmit}>
                {isRegistering && (
                  <>
                    <label htmlFor="nickname">Explorer nickname</label>
                    <input
                      autoComplete="nickname"
                      id="nickname"
                      maxLength={20}
                      minLength={2}
                      name="nickname"
                      onChange={updateForm}
                      placeholder="e.g. BananaBuddy"
                      required
                      value={form.nickname}
                    />
                  </>
                )}

                <label htmlFor="email">Email address</label>
                <input
                  autoComplete="email"
                  id="email"
                  name="email"
                  onChange={updateForm}
                  placeholder="you@example.com"
                  required
                  type="email"
                  value={form.email}
                />

                <label htmlFor="password">{isRegistering ? 'Make a password' : 'Password'}</label>
                <input
                  autoComplete={isRegistering ? 'new-password' : 'current-password'}
                  id="password"
                  maxLength={72}
                  minLength={8}
                  name="password"
                  onChange={updateForm}
                  placeholder={isRegistering ? 'At least 8 characters' : 'Your password'}
                  required
                  type="password"
                  value={form.password}
                />

                {isRegistering && (
                  <>
                    <label htmlFor="confirmPassword">Type it one more time</label>
                    <input
                      autoComplete="new-password"
                      id="confirmPassword"
                      maxLength={72}
                      minLength={8}
                      name="confirmPassword"
                      onChange={updateForm}
                      placeholder="Your password again"
                      required
                      type="password"
                      value={form.confirmPassword}
                    />
                    <p className="privacy-note">
                      Please ask a grown-up before sharing personal information online.
                    </p>
                  </>
                )}

                <button className="submit-button" disabled={isSubmitting} type="submit">
                  {isSubmitting
                    ? isRegistering
                      ? 'Making your explorer...'
                      : 'Finding your explorer...'
                    : isRegistering
                      ? 'Let’s play!'
                      : 'Log in and play!'}
                  <span aria-hidden="true"> →</span>
                </button>

                <p
                  aria-live="polite"
                  className={`form-message ${messageType}`}
                  role={messageType === 'error' ? 'alert' : 'status'}
                >
                  {message}
                </p>
              </form>

              <div className="card-footer">
                <span aria-hidden="true">🍌</span>
                One small signup. One giant adventure.
              </div>
        </div>
      </section>
      )}

      <footer className="page-footer">
        Made for curious minds <span aria-hidden="true">♥</span>
      </footer>
    </main>
  )
}

export default App
