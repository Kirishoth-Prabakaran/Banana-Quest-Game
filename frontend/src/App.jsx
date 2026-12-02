import { useEffect, useState } from 'react'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'
const GAME_ROUNDS = 5
const ROUND_SECONDS = 30
const MAX_LIVES = 3
const ANSWER_CHOICES = Array.from({ length: 10 }, (_, index) => index)
const EMPTY_STATS = {
  gamesPlayed: 0,
  totalScore: 0,
  bestScore: 0,
  totalCorrect: 0,
  bestStreak: 0,
  rank: null,
  level: 1,
  levelName: 'Curious Cub',
  completedLevels: [],
}
const EMPTY_FORM = {
  nickname: '',
  email: '',
  password: '',
  confirmPassword: '',
}

function getStoredSession() {
  try {
    return JSON.parse(sessionStorage.getItem('bananaQuestSession') || 'null')
  } catch {
    return null
  }
}

function getStoredPlayer() {
  const session = getStoredSession()
  return session?.accessToken && session.user?.email ? session.user : null
}

function getPasswordRecoveryToken() {
  const params = new URLSearchParams(window.location.hash.slice(1))
  return params.get('type') === 'recovery' ? params.get('access_token') : null
}

function hasPasswordRecoveryError() {
  return new URLSearchParams(window.location.search).has('error')
}

async function gameApi(path, options = {}) {
  const session = getStoredSession()
  if (!session?.accessToken) {
    throw new Error('Your login session has expired. Please log in again.')
  }

  const response = await fetch(`${API_URL}/api/game${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${session.accessToken}`,
      ...options.headers,
    },
  })
  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.message || 'The game request could not be completed.')
  }

  return result
}

async function fetchDashboardData() {
  const [stats, leaderboard] = await Promise.all([
    gameApi('/stats'),
    gameApi('/leaderboard'),
  ])
  return { stats, leaderboard: leaderboard.players }
}

function App() {
  const [recoveryToken, setRecoveryToken] = useState(getPasswordRecoveryToken)
  const [mode, setMode] = useState(() => (
    recoveryToken ? 'reset' : hasPasswordRecoveryError() ? 'login' : 'register'
  ))
  const [form, setForm] = useState(EMPTY_FORM)
  const [message, setMessage] = useState(() => (
    hasPasswordRecoveryError()
      ? 'This password reset link is invalid or has expired. Request a new one.'
      : ''
  ))
  const [messageType, setMessageType] = useState(() => (
    hasPasswordRecoveryError() ? 'error' : ''
  ))
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [player, setPlayer] = useState(getStoredPlayer)
  const [dashboardView, setDashboardView] = useState('home')
  const [dashboardStats, setDashboardStats] = useState(EMPTY_STATS)
  const [leaderboard, setLeaderboard] = useState([])
  const [dashboardLoading, setDashboardLoading] = useState(() => Boolean(getStoredPlayer()))
  const [dashboardError, setDashboardError] = useState('')
  const [gameStatus, setGameStatus] = useState('idle')
  const [gameError, setGameError] = useState('')
  const [gameId, setGameId] = useState(null)
  const [gameSummaryMessage, setGameSummaryMessage] = useState('')
  const [puzzle, setPuzzle] = useState(null)
  const [currentRound, setCurrentRound] = useState(1)
  const [remainingTime, setRemainingTime] = useState(ROUND_SECONDS)
  const [level, setLevel] = useState(1)
  const [selectedAnswer, setSelectedAnswer] = useState('')
  const [answerFeedback, setAnswerFeedback] = useState(null)
  const [isCheckingAnswer, setIsCheckingAnswer] = useState(false)
  const [score, setScore] = useState(0)
  const [correctAnswers, setCorrectAnswers] = useState(0)
  const [lives, setLives] = useState(MAX_LIVES)
  const [nextLifeInSeconds, setNextLifeInSeconds] = useState(null)
  const [xpEarned, setXpEarned] = useState(0)
  const [levelCompleted, setLevelCompleted] = useState(false)
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)

  useEffect(() => {
    if (
      (gameStatus !== 'playing' && gameStatus !== 'complete' && gameStatus !== 'idle') ||
      lives >= MAX_LIVES ||
      nextLifeInSeconds === null
    ) {
      return undefined
    }

    if (nextLifeInSeconds === 0) {
      if (gameStatus !== 'playing') return undefined

      let active = true
      gameApi('/status', {
        method: 'POST',
        body: JSON.stringify({ gameId }),
      })
        .then((result) => {
          if (!active) return
          setLives(result.lives)
          setNextLifeInSeconds(result.nextLifeInSeconds)
          setGameError('')
        })
        .catch((error) => {
          if (!active) return
          setGameError(error.message)
          setNextLifeInSeconds(5)
        })

      return () => {
        active = false
      }
    }

    const timer = setTimeout(() => {
      setNextLifeInSeconds((seconds) => (
        seconds === null ? null : Math.max(0, seconds - 1)
      ))
    }, 1000)

    return () => clearTimeout(timer)
  }, [gameId, gameStatus, lives, nextLifeInSeconds])

  useEffect(() => {
    if (recoveryToken || hasPasswordRecoveryError()) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [recoveryToken])

  useEffect(() => {
    if (
      gameStatus !== 'playing' ||
      answerFeedback ||
      isCheckingAnswer ||
      lives <= 0
    ) {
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
  }, [answerFeedback, gameStatus, isCheckingAnswer, lives, remainingTime])

  useEffect(() => {
    if (!player) return undefined

    let active = true
    fetchDashboardData()
      .then(({ stats, leaderboard: players }) => {
        if (!active) return
        setDashboardStats(stats)
        setLeaderboard(players)
      })
      .catch((error) => {
        if (active) setDashboardError(error.message)
      })
      .finally(() => {
        if (active) setDashboardLoading(false)
      })

    return () => {
      active = false
    }
  }, [player])

  async function refreshDashboardData() {
    const { stats, leaderboard: players } = await fetchDashboardData()
    setDashboardStats(stats)
    setLeaderboard(players)
    setDashboardError('')
  }

  async function retryDashboardData() {
    setDashboardLoading(true)
    setDashboardError('')
    try {
      await refreshDashboardData()
    } catch (error) {
      setDashboardError(error.message)
    } finally {
      setDashboardLoading(false)
    }
  }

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

    if (
      (mode === 'register' || mode === 'reset') &&
      form.password !== form.confirmPassword
    ) {
      setMessageType('error')
      setMessage('Those passwords do not match. Try again!')
      return
    }

    setIsSubmitting(true)

    try {
      const endpoint =
        mode === 'forgot'
          ? 'forgot-password'
          : mode === 'reset'
            ? 'reset-password'
            : mode
      const body =
        mode === 'register'
          ? {
              nickname: form.nickname,
              email: form.email,
              password: form.password,
            }
          : mode === 'forgot'
            ? { email: form.email }
            : mode === 'reset'
              ? { accessToken: recoveryToken, password: form.password }
              : { email: form.email, password: form.password }

      const response = await fetch(`${API_URL}/api/auth/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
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
        setDashboardLoading(true)
        setDashboardError('')
        setPlayer(result.session.user)
        setDashboardView('home')
      }

      setMessageType('success')
      setMessage(result.message)
      setForm(EMPTY_FORM)
      if (mode === 'reset') {
        sessionStorage.removeItem('bananaQuestSession')
        setPlayer(null)
        setDashboardLoading(false)
        setRecoveryToken(null)
        setMode('login')
      }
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
    setDashboardStats(EMPTY_STATS)
    setLeaderboard([])
    setDashboardLoading(false)
    setMessageType('success')
    setMessage('You have logged out. Come back soon, explorer!')
  }

  function showGameRequestError(error) {
    setGameError(
      error instanceof TypeError
        ? 'We could not reach the game server. Please try again.'
        : error.message,
    )
    setGameStatus('error')
  }

  async function loadNextPuzzle() {
    setGameStatus('loading')
    setGameError('')
    setPuzzle(null)
    setAnswerFeedback(null)
    setSelectedAnswer('')

    try {
      const result = await gameApi('/next', {
        method: 'POST',
        body: JSON.stringify({ gameId }),
      })
      if (result.levelFailed || result.levelCompleted) {
        setLevel(result.level)
        setScore(result.score)
        setCorrectAnswers(result.correctAnswers)
        setLives(result.lives)
        setNextLifeInSeconds(result.nextLifeInSeconds)
        setXpEarned(result.xpEarned)
        setLevelCompleted(result.levelCompleted)
        await finishGame(true)
        return
      }
      setPuzzle(result)
      setCurrentRound(result.round)
      setLevel(result.level)
      setScore(result.score)
      setCorrectAnswers(result.correctAnswers)
      setLives(result.lives)
      setNextLifeInSeconds(result.nextLifeInSeconds)
      setXpEarned(result.xpEarned)
      setLevelCompleted(result.levelCompleted)
      setStreak(result.streak)
      setBestStreak(result.bestStreak)
      setRemainingTime(ROUND_SECONDS)
      setGameStatus('playing')
    } catch (error) {
      showGameRequestError(error)
    }
  }

  async function startGame() {
    if (lives <= 0 && nextLifeInSeconds > 0) return

    const showingResults = gameStatus === 'complete'
    setGameStatus('loading')
    setGameError('')

    try {
      const result = await gameApi('/start', { method: 'POST' })
      setScore(0)
      setCorrectAnswers(0)
      setXpEarned(0)
      setLevelCompleted(false)
      setStreak(0)
      setBestStreak(0)
      setCurrentRound(1)
      setGameSummaryMessage('')
      setGameId(result.gameId)
      setPuzzle(result)
      setCurrentRound(result.round)
      setLevel(result.level)
      setLives(result.lives)
      setNextLifeInSeconds(result.nextLifeInSeconds)
      setRemainingTime(ROUND_SECONDS)
      setGameStatus('playing')
    } catch (error) {
      setGameError(error.message)
      setGameStatus(showingResults ? 'complete' : 'error')
    }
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
      const result = await gameApi('/answer', {
        method: 'POST',
        body: JSON.stringify({
          gameId,
          puzzleId: puzzle.puzzleId,
          answer: Number(selectedAnswer),
        }),
      })
      setScore(result.score)
      setCorrectAnswers(result.correctAnswers)
      setLives(result.lives)
      setNextLifeInSeconds(result.nextLifeInSeconds)
      setLevel(result.level)
      setXpEarned(result.xpEarned)
      setLevelCompleted(result.levelCompleted)
      setStreak(result.streak)
      setBestStreak(result.bestStreak)
      setAnswerFeedback({
        correct: result.correct,
        points: result.points,
        timedOut: result.timedOut,
        canRetry: result.canRetry,
        quizXpAward: result.quizXpAward,
        levelFailed: result.levelFailed,
        levelCompleted: result.levelCompleted,
      })
      if (result.levelFailed) {
        await finishGame(true)
      }
    } catch (error) {
      setGameError(error.message)
    } finally {
      setIsCheckingAnswer(false)
    }
  }

  function retryCurrentPuzzle() {
    setRemainingTime(ROUND_SECONDS)
    setSelectedAnswer('')
    setAnswerFeedback(null)
    setGameError('')
  }

  async function continueGame() {
    if (answerFeedback?.timedOut) {
      setIsCheckingAnswer(true)
      setGameError('')
      try {
        const result = await gameApi('/answer', {
          method: 'POST',
          body: JSON.stringify({
            gameId,
            puzzleId: puzzle.puzzleId,
            answer: 0,
          }),
        })
        setLives(result.lives)
        setNextLifeInSeconds(result.nextLifeInSeconds)
        setLevel(result.level)
        setXpEarned(result.xpEarned)
        setLevelCompleted(result.levelCompleted)
        setStreak(result.streak)
        if (result.canRetry) {
          retryCurrentPuzzle()
          return
        }
        if (result.levelFailed || result.levelCompleted) {
          finishGame(true)
          return
        }
      } catch (error) {
        setGameError(error.message)
        return
      } finally {
        setIsCheckingAnswer(false)
      }
    } else if (answerFeedback?.levelFailed || answerFeedback?.levelCompleted) {
      finishGame(true)
      return
    } else if (answerFeedback?.canRetry) {
      retryCurrentPuzzle()
      return
    }

    if (currentRound === GAME_ROUNDS) {
      finishGame(true)
      return
    }

    loadNextPuzzle()
  }

  async function finishGame(showResults) {
    setGameStatus('saving')
    setGameError('')
    try {
      const result = await gameApi('/finish', {
        method: 'POST',
        body: JSON.stringify({ gameId }),
      })
      setGameSummaryMessage(
        result.levelCompleted
          ? `Level ${result.level} cleared! You earned ${result.xpEarned} XP and advanced to Level ${result.currentLevel}.`
          : result.saved
            ? `Level ${result.level} was not cleared. You need to pass all five quizzes to earn XP and advance.`
            : 'Pass all five quizzes in the level to earn XP and advance.',
      )
      setXpEarned(result.xpEarned || 0)
      setLevelCompleted(Boolean(result.levelCompleted))
      setLevel(result.level || level)
      setLives(result.lives ?? lives)
      setNextLifeInSeconds(result.nextLifeInSeconds ?? nextLifeInSeconds)
      setGameStatus(showResults ? 'complete' : 'idle')
      if (!showResults) {
        setGameId(null)
        setPuzzle(null)
        setAnswerFeedback(null)
        setSelectedAnswer('')
      }
      retryDashboardData()
    } catch (error) {
      setGameError(
        error instanceof TypeError
          ? 'We could not reach the game server. Please try saving again.'
          : error.message,
      )
      setGameStatus(showResults ? 'complete' : 'playing')
    }
  }

  function stopGame() {
    if (!gameId) {
      setGameStatus('idle')
      return
    }
    finishGame(lives <= 0)
  }

  const isRegistering = mode === 'register'
  const isRequestingReset = mode === 'forgot'
  const isResettingPassword = mode === 'reset'
  const playerName = player?.nickname || 'Explorer'

  function renderGameContent() {
    if (gameStatus === 'idle') {
      return (
        <section className="game-panel game-intro">
          <span className="dashboard-panel-icon" aria-hidden="true">🍌</span>
          <p className="dashboard-eyebrow">THE BANANA BRAIN-TEASER</p>
          <h2>Ready for the Banana Quest?</h2>
          <p>Clear five quizzes to advance from Level {dashboardStats.level}. Each correct quiz earns XP based on wrong attempts; level XP is awarded only after all five are passed. Lives carry between levels, and one recharges every 10 minutes while below the three-life limit.</p>
          {lives <= 0 && nextLifeInSeconds !== null && (
            <p className="game-error" role="status">
              A life recharges in {Math.floor(nextLifeInSeconds / 60)}:
              {String(nextLifeInSeconds % 60).padStart(2, '0')}. You need at least one life to retry this level.
            </p>
          )}
          <div className="game-rules">
            <span>🧩 5 quizzes per level</span>
            <span>⏱️ 30 seconds each</span>
            <span>❤️ Up to 3 lives</span>
            <span>⭐ Levels 1–100</span>
          </div>
          {gameSummaryMessage && <p className="game-save-message">{gameSummaryMessage}</p>}
          <button
            className="dashboard-play-button"
            disabled={lives <= 0 && nextLifeInSeconds !== 0}
            onClick={startGame}
            type="button"
          >
            <span aria-hidden="true">▶</span> {lives <= 0 ? 'Retry level' : 'Start the quest'}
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

    if (gameStatus === 'saving') {
      return (
        <section aria-live="polite" className="game-panel game-message">
          <span className="dashboard-panel-icon" aria-hidden="true">💾</span>
          <h2>Saving your explorer score...</h2>
          <p>Your completed rounds are being added to your game record.</p>
        </section>
      )
    }

    if (gameStatus === 'error') {
      return (
        <section aria-live="polite" className="game-panel game-message">
          <span className="dashboard-panel-icon" aria-hidden="true">🌧️</span>
          <h2>We hit a banana peel</h2>
          <p className="game-error">{gameError}</p>
          <button
            className="dashboard-play-button"
            onClick={gameId ? (answerFeedback?.timedOut ? continueGame : loadNextPuzzle) : startGame}
            type="button"
          >
            Try again
          </button>
        </section>
      )
    }

    if (gameStatus === 'complete') {
      return (
        <section className="game-panel game-results">
          <span className="dashboard-panel-icon" aria-hidden="true">{levelCompleted ? '🏆' : '🌟'}</span>
          <p className="dashboard-eyebrow">{levelCompleted ? 'LEVEL CLEARED' : 'LEVEL NOT CLEARED'}</p>
          <h2>{levelCompleted ? 'Level complete!' : 'Keep practicing, explorer!'}</h2>
          <p>
            You passed <strong>{correctAnswers}</strong> of {GAME_ROUNDS} quizzes in Level {level}.
            {levelCompleted
              ? <> You earned <strong>{xpEarned} XP</strong> and unlocked Level {Math.min(100, level + 1)}.</>
              : lives <= 0
                ? ' Your level attempt ended when you ran out of lives. You can retry after at least one life recharges.'
                : ' Pass all five quizzes in the same level to earn XP and advance.'}
          </p>
          {gameError && <p className="game-error" role="alert">{gameError}</p>}
          {gameSummaryMessage && <p className="game-save-message">{gameSummaryMessage}</p>}
          <div className="game-result-stats">
            <div><strong>{xpEarned}</strong><span>XP earned</span></div>
            <div><strong>{correctAnswers}/{GAME_ROUNDS}</strong><span>Quizzes passed</span></div>
            <div><strong>{bestStreak}</strong><span>Best streak</span></div>
          </div>
          <div className="game-result-actions">
            {gameError && (
              <button className="dashboard-secondary-button" onClick={() => finishGame(true)} type="button">
                Retry saving
              </button>
            )}
            <button
              className="dashboard-play-button"
              disabled={lives <= 0 && nextLifeInSeconds !== 0}
              onClick={startGame}
              type="button"
            >
              {lives <= 0
                ? nextLifeInSeconds === 0
                  ? 'Retry level'
                  : `Retry in ${Math.floor((nextLifeInSeconds || 0) / 60)}:${String((nextLifeInSeconds || 0) % 60).padStart(2, '0')}`
                : 'Play again'}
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
            <h2>Level {level} <span>· Quiz {currentRound} of {GAME_ROUNDS}</span></h2>
          </div>
          <div aria-label={`Current score: ${score} points`} className="game-score">
            <span>⭐</span> {score}
          </div>
          <div aria-label={`${lives} lives remaining`} className="game-lives">
            <span aria-hidden="true">❤️</span> {lives}/{MAX_LIVES} lives
            {lives < MAX_LIVES && nextLifeInSeconds !== null && (
              <span className="game-life-countdown">
                Next life in {Math.floor(nextLifeInSeconds / 60)}:
                {String(nextLifeInSeconds % 60).padStart(2, '0')}
              </span>
            )}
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
          <fieldset disabled={Boolean(answerFeedback) || isCheckingAnswer || lives <= 0}>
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
          {lives <= 0 && nextLifeInSeconds !== null && (
            <p className="game-error" role="status">
              No lives left. A life recharges in {Math.floor(nextLifeInSeconds / 60)}:
              {String(nextLifeInSeconds % 60).padStart(2, '0')}. You can continue this quiz when it recharges.
            </p>
          )}
          {gameError && <p className="game-error" role="alert">{gameError}</p>}
          {answerFeedback && (
            <p aria-live="polite" className={`answer-feedback${answerFeedback.correct ? ' correct' : ' incorrect'}`}>
              {answerFeedback.timedOut
                ? 'Time’s up!'
                : answerFeedback.correct
                  ? `Correct! +${answerFeedback.quizXpAward} level XP (awarded when all 5 quizzes are passed).`
                  : `Not quite. No XP for this attempt. ${lives} ${lives === 1 ? 'life' : 'lives'} remaining.`}
            </p>
          )}
          {answerFeedback ? (
            <button
              className="dashboard-play-button game-action-button"
              disabled={isCheckingAnswer}
              onClick={continueGame}
              type="button"
            >
              {answerFeedback.levelFailed
                ? 'See level results'
                : answerFeedback.levelCompleted
                  ? 'Finish level and claim XP'
                  : answerFeedback.canRetry
                    ? 'Retry this quiz'
                    : answerFeedback.timedOut && lives > 1
                      ? 'Use a life and retry'
                      : currentRound === GAME_ROUNDS
                        ? 'See your results'
                        : 'Next puzzle'}
            </button>
          ) : (
            <button
              className="dashboard-play-button game-action-button"
              disabled={selectedAnswer === '' || isCheckingAnswer || remainingTime === 0 || lives <= 0}
              type="submit"
            >
              {lives <= 0
                ? 'Waiting for a life...'
                : isCheckingAnswer
                  ? 'Checking answer...'
                  : 'Lock in answer'}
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
        <section className="dashboard-panel leaderboard-panel">
          <div className="panel-heading">
            <div>
              <p className="dashboard-eyebrow">THE TOP EXPLORERS</p>
              <h2>Leaderboard</h2>
            </div>
            <button className="dashboard-secondary-button" onClick={retryDashboardData} type="button">
              Refresh
            </button>
          </div>
          <p className="leaderboard-description">Players are ranked by XP earned from fully clearing levels.</p>
          {dashboardLoading ? (
            <p className="dashboard-load-message">Loading explorer rankings...</p>
          ) : dashboardError ? (
            <p className="dashboard-load-message">Rankings are temporarily unavailable. Use Refresh to try again.</p>
          ) : leaderboard.length === 0 ? (
            <div className="leaderboard-empty">
              <span aria-hidden="true">🌱</span>
              <p>No scores yet. Clear a level to claim the first spot!</p>
              <button className="dashboard-play-button" onClick={() => setDashboardView('play')} type="button">
                Play a quiz
              </button>
            </div>
          ) : (
            <div className="leaderboard-table-wrap">
              <table className="leaderboard-table">
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Explorer</th>
                    <th scope="col">Level tries</th>
                    <th scope="col">Correct</th>
                    <th scope="col">Total XP</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((entry) => (
                    <tr className={entry.userId === player.id ? 'current-player-row' : ''} key={entry.userId}>
                      <td>
                        <span className={`rank-badge${entry.rank <= 3 ? ` rank-${entry.rank}` : ''}`}>
                          {entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : entry.rank}
                        </span>
                      </td>
                      <td>
                        {entry.nickname}
                        {entry.userId === player.id && <span className="you-badge">YOU</span>}
                      </td>
                      <td>{entry.gamesPlayed}</td>
                      <td>{entry.totalCorrect}</td>
                      <td><strong>{entry.totalScore}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
            <strong>Level {dashboardStats.level} · {dashboardStats.levelName}</strong>
          </div>
          <div className="profile-detail">
            <span>Level attempts</span>
            <strong>{dashboardStats.gamesPlayed}</strong>
          </div>
          <div className="profile-detail">
            <span>Total XP</span>
            <strong>{dashboardStats.totalScore} XP</strong>
          </div>
          <div className="profile-detail">
            <span>Leaderboard rank</span>
            <strong>{dashboardStats.rank ? `#${dashboardStats.rank}` : 'Unranked'}</strong>
          </div>
        </section>
      )
    }

    if (dashboardView === 'levels') {
      const completedLevels = new Set(dashboardStats.completedLevels)
      const levels = Array.from({ length: 100 }, (_, index) => {
        const levelNumber = index + 1
        const completed = completedLevels.has(levelNumber) || levelNumber < dashboardStats.level
        const available = !completed && levelNumber === dashboardStats.level
        const state = completed ? 'completed' : available ? 'available' : 'locked'

        return { levelNumber, state }
      })
      const completedCount = levels.filter(({ state }) => state === 'completed').length

      return (
        <section className="dashboard-panel levels-panel">
          <span className="dashboard-panel-icon" aria-hidden="true">⭐</span>
          <p className="dashboard-eyebrow">YOUR LEARNING JOURNEY</p>
          <h2>Level {dashboardStats.level}: {dashboardStats.levelName}</h2>
          <p>You have earned {dashboardStats.totalScore} XP. Pass all five quizzes in an available level to finish it and unlock the next one.</p>
          <div className="progress-label">
            <span>Completed levels</span>
            <strong>{completedCount} / 100</strong>
          </div>
          <div aria-label="Level status" className="level-grid-legend">
            <span><i className="level-status-dot completed" />Completed</span>
            <span><i className="level-status-dot available" />Available</span>
            <span><i className="level-status-dot locked" />Locked</span>
          </div>
          <ol aria-label="All 100 levels" className="level-grid">
            {levels.map(({ levelNumber, state }) => (
              <li
                aria-label={`Level ${levelNumber}: ${state}`}
                className={`level-grid-item ${state}`}
                key={levelNumber}
                title={`Level ${levelNumber}: ${state}`}
              >
                <span className="level-grid-number">{levelNumber}</span>
                <span aria-hidden="true" className="level-grid-state">
                  {state === 'completed' ? '✓' : state === 'locked' ? '🔒' : '●'}
                </span>
              </li>
            ))}
          </ol>
          <p className="progress-caption">
            {dashboardStats.rank ? `You are ranked #${dashboardStats.rank} by XP on the leaderboard.` : 'Clear a level to earn XP and get ranked!'}
          </p>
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
            <div><p>YOUR LEVEL</p><strong>Level {dashboardStats.level}</strong><span>{dashboardStats.levelName}</span></div>
          </article>
          <article className="dashboard-stat-card">
            <span className="stat-icon quiz-icon" aria-hidden="true">🧩</span>
            <div><p>LEVEL ATTEMPTS</p><strong>{dashboardStats.gamesPlayed}</strong><span>{dashboardStats.rank ? `Leaderboard rank #${dashboardStats.rank}` : 'Clear a level to be ranked'}</span></div>
          </article>
          <article className="dashboard-stat-card">
            <span className="stat-icon star-icon" aria-hidden="true">✨</span>
            <div><p>TOTAL XP</p><strong>{dashboardStats.totalScore}</strong><span>Best quest: {dashboardStats.bestScore} points</span></div>
          </article>
        </section>
        <section className="dashboard-lower-grid">
          <article className="dashboard-panel progress-panel">
            <div className="panel-heading">
              <div><p className="dashboard-eyebrow">KEEP GROWING</p><h2>Level progress</h2></div>
              <span className="level-chip">LEVEL {dashboardStats.level}</span>
            </div>
            <div className="level-progress-copy">
              <strong>Pass all 5 quizzes in Level {dashboardStats.level}</strong>
              <span>Earn XP for correct answers and unlock the next level.</span>
            </div>
            <p className="progress-caption">Best streak: {dashboardStats.bestStreak} correct in a row.</p>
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

      {player && !isResettingPassword ? (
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
            {dashboardError && (
              <p className="dashboard-load-error" role="alert">
                {dashboardError}{' '}
                <button className="dashboard-inline-retry" onClick={retryDashboardData} type="button">
                  Retry
                </button>
              </p>
            )}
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
          {!isRequestingReset && !isResettingPassword && (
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
          )}

              <div className="card-heading">
                <span className="step-badge">
                  {isRegistering
                    ? '🌟 YOUR ADVENTURE STARTS HERE'
                    : isRequestingReset || isResettingPassword
                      ? '🔐 ACCOUNT RECOVERY'
                      : '🐼 YOUR ADVENTURE CONTINUES'}
                </span>
                <h2>
                  {isRegistering
                    ? 'Create your explorer'
                    : isRequestingReset
                      ? 'Reset your password'
                      : isResettingPassword
                        ? 'Choose a new password'
                        : 'Welcome back, explorer!'}
                </h2>
                <p>
                  {isRegistering
                    ? 'Pick a nickname, then you’re ready to go!'
                    : isRequestingReset
                      ? 'Enter your email and we’ll send a secure reset link if there’s an account for it.'
                      : isResettingPassword
                        ? 'Choose a new password for your explorer account.'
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

                {!isResettingPassword && (
                  <>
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
                  </>
                )}

                {!isRequestingReset && (
                  <>
                    <label htmlFor="password">
                      {isResettingPassword
                        ? 'New password'
                        : isRegistering
                          ? 'Make a password'
                          : 'Password'}
                    </label>
                    <input
                      autoComplete={isResettingPassword || isRegistering ? 'new-password' : 'current-password'}
                      id="password"
                      maxLength={72}
                      minLength={8}
                      name="password"
                      onChange={updateForm}
                      placeholder={isRegistering || isResettingPassword ? 'At least 8 characters' : 'Your password'}
                      required
                      type="password"
                      value={form.password}
                    />
                  </>
                )}

                {(isRegistering || isResettingPassword) && (
                  <>
                    <label htmlFor="confirmPassword">
                      {isResettingPassword ? 'Confirm your new password' : 'Type it one more time'}
                    </label>
                    <input
                      autoComplete="new-password"
                      id="confirmPassword"
                      maxLength={72}
                      minLength={8}
                      name="confirmPassword"
                      onChange={updateForm}
                      placeholder={isResettingPassword ? 'New password again' : 'Your password again'}
                      required
                      type="password"
                      value={form.confirmPassword}
                    />
                    {isRegistering && (
                      <p className="privacy-note">
                        Please ask a grown-up before sharing personal information online.
                      </p>
                    )}
                  </>
                )}

                {mode === 'login' && (
                  <button
                    className="auth-text-button"
                    onClick={() => changeMode('forgot')}
                    type="button"
                  >
                    Forgot password?
                  </button>
                )}

                <button className="submit-button" disabled={isSubmitting} type="submit">
                  {isSubmitting
                    ? isRequestingReset
                      ? 'Sending reset link...'
                      : isResettingPassword
                        ? 'Updating password...'
                        : isRegistering
                          ? 'Making your explorer...'
                          : 'Finding your explorer...'
                    : isRequestingReset
                      ? 'Send reset link'
                      : isResettingPassword
                        ? 'Save new password'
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

              {(isRequestingReset || isResettingPassword) && (
                <button
                  className="auth-text-button auth-back-button"
                  onClick={() => {
                    setRecoveryToken(null)
                    changeMode('login')
                  }}
                  type="button"
                >
                  Back to log in
                </button>
              )}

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
