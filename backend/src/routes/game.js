const { randomUUID } = require('node:crypto')
const express = require('express')
const supabase = require('../config/supabase')
const getSupabaseAdmin = require('../config/supabaseAdmin')

const router = express.Router()
const BANANA_API_URL = 'https://marcconrad.com/uob/banana/api.php?out=json&base64=no'
const GAME_ROUNDS = 5
const ROUND_SECONDS = 30
const MAX_LIVES = 3
const MAX_LEVEL = 100
const GAME_LIFETIME_MS = 2 * 60 * 60 * 1000
const activeGames = new Map()

function getQuizXpReward(wrongAnswers) {
  if (wrongAnswers === 0) return 100
  if (wrongAnswers === 1) return 60
  if (wrongAnswers === 2) return 40
  return 10
}

function getLevelName(level) {
  if (level >= 100) return 'Banana Legend'
  if (level >= 75) return 'Banana Master'
  if (level >= 50) return 'Puzzle Champion'
  if (level >= 25) return 'Puzzle Pro'
  if (level >= 10) return 'Quick Thinker'
  if (level >= 5) return 'Bright Explorer'
  if (level >= 4) return 'Puzzle Pro'
  if (level >= 3) return 'Quick Thinker'
  if (level >= 2) return 'Bright Explorer'
  return 'Curious Cub'
}

async function authenticatePlayer(request, response, next) {
  const authorization = request.get('authorization') || ''
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]

  if (!accessToken) {
    return response.status(401).json({ message: 'Please log in to access game scores.' })
  }

  const { data, error } = await supabase.auth.getUser(accessToken)
  if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0)) {
    console.error('Could not verify explorer session:', error.message)
    return response.status(503).json({
      message: 'Account services are temporarily unavailable. Please try again.',
    })
  }
  if (error || !data.user) {
    return response.status(401).json({
      message: 'Your login session has expired. Please log in again.',
    })
  }

  request.player = data.user
  return next()
}

async function getBananaPuzzle() {
  const response = await fetch(BANANA_API_URL, {
    signal: AbortSignal.timeout(10000),
  })

  if (!response.ok) {
    throw new Error(`Banana API returned HTTP ${response.status}.`)
  }

  const puzzle = await response.json()

  if (
    typeof puzzle.question !== 'string' ||
    !Number.isInteger(puzzle.solution) ||
    puzzle.solution < 0 ||
    puzzle.solution > 9
  ) {
    throw new Error('Banana API returned an invalid puzzle.')
  }

  const questionUrl = new URL(puzzle.question)
  if (questionUrl.protocol !== 'https:') {
    throw new Error('Banana API returned an insecure puzzle image URL.')
  }

  return { question: questionUrl.href, solution: puzzle.solution }
}

function cleanExpiredGames() {
  const now = Date.now()
  for (const [gameId, game] of activeGames) {
    if (game.expiresAt <= now || game.finished) {
      activeGames.delete(gameId)
    }
  }
}

function getOwnedGame(request, response) {
  const { gameId } = request.body || {}
  if (typeof gameId !== 'string') {
    response.status(400).json({ message: 'A valid game ID is required.' })
    return null
  }

  const game = activeGames.get(gameId)
  if (!game || game.expiresAt <= Date.now()) {
    activeGames.delete(gameId)
    response.status(410).json({ message: 'This game has expired. Please start a new quest.' })
    return null
  }

  if (game.userId !== request.player.id) {
    response.status(403).json({ message: 'This game belongs to another explorer.' })
    return null
  }

  return game
}

async function synchronizeLives(gameOrUserId, lifeChange = 0) {
  const userId = typeof gameOrUserId === 'string' ? gameOrUserId : gameOrUserId.userId
  const admin = getSupabaseAdmin()
  const { data, error } = await admin.rpc('update_player_lives', {
    target_user_id: userId,
    life_change: lifeChange,
  })

  if (error) throw error

  const lifeState = Array.isArray(data) ? data[0] : data
  if (
    !lifeState ||
    !Number.isInteger(lifeState.lives) ||
    lifeState.lives < 0 ||
    lifeState.lives > MAX_LIVES
  ) {
    throw new Error('Supabase returned an invalid player life state.')
  }

  const nextLifeAt = lifeState.next_life_at
    ? Date.parse(lifeState.next_life_at)
    : null
  if (nextLifeAt !== null && !Number.isFinite(nextLifeAt)) {
    throw new Error('Supabase returned an invalid life recharge time.')
  }

  const synchronizedState = { lives: lifeState.lives, nextLifeAt }
  if (typeof gameOrUserId !== 'string') {
    Object.assign(gameOrUserId, synchronizedState)
  }
  return synchronizedState
}

function getLifeRechargeSeconds(game) {
  return game.nextLifeAt === null || game.nextLifeAt === undefined
    ? null
    : Math.max(0, Math.ceil((game.nextLifeAt - Date.now()) / 1000))
}

function getSafeNickname(user) {
  const nickname = user.user_metadata?.nickname
  if (
    typeof nickname === 'string' &&
    nickname.trim().length >= 2 &&
    nickname.trim().length <= 20 &&
    /^[\p{L}\p{N} _-]+$/u.test(nickname.trim())
  ) {
    return nickname.trim()
  }

  return 'Banana Explorer'
}

async function putPuzzleOnGame(game) {
  const puzzle = await getBananaPuzzle()
  game.currentPuzzle = {
    id: randomUUID(),
    question: puzzle.question,
    solution: puzzle.solution,
    expiresAt: Date.now() + ROUND_SECONDS * 1000,
    answered: false,
  }
}

function publicGame(game) {
  return {
    gameId: game.id,
    puzzleId: game.currentPuzzle.id,
    question: game.currentPuzzle.question,
    round: game.levelFailed ? game.roundsPlayed : game.roundsPlayed + 1,
    rounds: GAME_ROUNDS,
    level: game.level,
    score: game.score,
    correctAnswers: game.correctAnswers,
    lives: game.lives,
    nextLifeInSeconds: getLifeRechargeSeconds(game),
    xpEarned: game.xpEarned,
    levelFailed: game.levelFailed,
    levelCompleted: game.levelCompleted,
    streak: game.streak,
    bestStreak: game.bestStreak,
  }
}

router.post('/start', authenticatePlayer, async (request, response) => {
  try {
    cleanExpiredGames()
    const lifeState = await synchronizeLives(request.player.id)
    if (lifeState.lives < 1) {
      return response.status(409).json({
        message: 'A life must recharge before you can retry this level.',
        lives: lifeState.lives,
        nextLifeInSeconds: getLifeRechargeSeconds(lifeState),
      })
    }

    const admin = getSupabaseAdmin()
    const { data: progress, error: progressError } = await admin
      .from('profiles')
      .select('current_level')
      .eq('id', request.player.id)
      .single()

    if (progressError) throw progressError
    if (!Number.isInteger(progress.current_level) || progress.current_level < 1 || progress.current_level > MAX_LEVEL) {
      throw new Error('Supabase returned an invalid player level.')
    }

    const game = {
      id: randomUUID(),
      userId: request.player.id,
      nickname: getSafeNickname(request.player),
      level: progress.current_level,
      round: 1,
      score: 0,
      correctAnswers: 0,
      xpEarned: 0,
      currentQuizWrongAnswers: 0,
      levelFailed: false,
      levelCompleted: false,
      lives: lifeState.lives,
      nextLifeAt: lifeState.nextLifeAt,
      roundsPlayed: 0,
      streak: 0,
      bestStreak: 0,
      startedAt: new Date().toISOString(),
      expiresAt: Date.now() + GAME_LIFETIME_MS,
      currentPuzzle: null,
      finished: false,
      savedResult: null,
    }
    await putPuzzleOnGame(game)
    activeGames.set(game.id, game)
    return response.status(201).json(publicGame(game))
  } catch (error) {
    console.error('Could not start a Banana Quest:', error.message)
    return response.status(502).json({
      message: 'We could not start the quest. Check the Supabase setup and try again.',
    })
  }
})

router.post('/answer', authenticatePlayer, async (request, response) => {
  const game = getOwnedGame(request, response)
  if (!game) return

  const { puzzleId, answer } = request.body || {}
  if (
    typeof puzzleId !== 'string' ||
    !Number.isInteger(answer) ||
    answer < 0 ||
    answer > 9
  ) {
    return response.status(400).json({
      message: 'Choose a number from 0 to 9 to answer the puzzle.',
    })
  }

  if (game.finished || !game.currentPuzzle || game.currentPuzzle.id !== puzzleId) {
    return response.status(409).json({
      message: 'That puzzle is no longer active. Load the next puzzle to continue.',
    })
  }
  if (game.currentPuzzle.answered || game.currentPuzzle.processing) {
    return response.status(409).json({ message: 'This puzzle has already been answered.' })
  }

  game.currentPuzzle.processing = true
  const timedOut = game.currentPuzzle.expiresAt <= Date.now()
  const correct = !timedOut && answer === game.currentPuzzle.solution
  const secondsLeft = Math.max(
    0,
    Math.ceil((game.currentPuzzle.expiresAt - Date.now()) / 1000),
  )
  const points = correct ? 100 + secondsLeft * 2 : 0

  try {
    await synchronizeLives(game)
    if (game.lives <= 0) {
      game.currentPuzzle.processing = false
      return response.status(409).json({
        message: 'You are out of lives. Wait for one to recharge before answering.',
      })
    }
    await synchronizeLives(game, correct ? 1 : -1)
  } catch (error) {
    game.currentPuzzle.processing = false
    console.error('Could not update player lives:', error.message)
    return response.status(503).json({
      message: 'We could not update your lives. Check the Supabase setup and try again.',
    })
  }

  if (correct) {
    game.currentPuzzle.answered = true
    game.currentPuzzle.processing = false
    game.roundsPlayed += 1
    game.correctAnswers += 1
    game.score += points
    game.currentQuizXp = getQuizXpReward(game.currentQuizWrongAnswers)
    game.xpEarned += game.currentQuizXp
    game.currentQuizWrongAnswers = 0
    game.levelCompleted =
      game.roundsPlayed === GAME_ROUNDS &&
      game.correctAnswers === GAME_ROUNDS
    game.streak += 1
    game.bestStreak = Math.max(game.bestStreak, game.streak)
  } else {
    game.currentPuzzle.processing = false
    game.currentQuizWrongAnswers += 1
    game.streak = 0
    if (game.lives > 0) {
      game.currentPuzzle.expiresAt = Date.now() + ROUND_SECONDS * 1000
    } else {
      game.currentPuzzle.answered = true
      game.roundsPlayed += 1
      game.levelFailed = true
    }
  }

  return response.status(200).json({
    correct,
    timedOut,
    points,
    canRetry: !correct && game.lives > 0,
    quizXpAward: correct ? game.currentQuizXp : 0,
    score: game.score,
    correctAnswers: game.correctAnswers,
    lives: game.lives,
    nextLifeInSeconds: getLifeRechargeSeconds(game),
    xpEarned: game.xpEarned,
    levelFailed: game.levelFailed,
    levelCompleted: game.levelCompleted,
    level: game.level,
    roundsPlayed: game.roundsPlayed,
    streak: game.streak,
    bestStreak: game.bestStreak,
  })
})

router.post('/status', authenticatePlayer, async (request, response) => {
  const game = getOwnedGame(request, response)
  if (!game) return

  if (game.finished) {
    return response.status(409).json({ message: 'This quest has already been saved.' })
  }

  try {
    const wasOutOfLives = game.lives <= 0
    await synchronizeLives(game)
    if (wasOutOfLives && game.lives > 0 && game.currentPuzzle && !game.currentPuzzle.answered) {
      game.currentPuzzle.expiresAt = Date.now() + ROUND_SECONDS * 1000
    }
    return response.status(200).json(publicGame(game))
  } catch (error) {
    console.error('Could not refresh player lives:', error.message)
    return response.status(503).json({
      message: 'We could not refresh your lives. Check the Supabase setup and try again.',
    })
  }
})

router.post('/next', authenticatePlayer, async (request, response) => {
  const game = getOwnedGame(request, response)
  if (!game) return

  if (game.finished) {
    return response.status(409).json({ message: 'This quest has already been saved.' })
  }
  if (game.levelFailed || game.levelCompleted) {
    return response.status(409).json({ message: 'This level attempt is complete. Save the result to continue.' })
  }
  if (!game.currentPuzzle?.answered) {
    if (game.currentPuzzle?.processing) {
      return response.status(409).json({ message: 'The current puzzle is still being processed.' })
    }
    if (game.currentPuzzle?.expiresAt <= Date.now()) {
      game.currentPuzzle.processing = true
      try {
        await synchronizeLives(game, -1)
      } catch (error) {
        game.currentPuzzle.processing = false
        console.error('Could not update player lives:', error.message)
        return response.status(503).json({
          message: 'We could not update your lives. Check the Supabase setup and try again.',
        })
      }
      game.streak = 0
      if (game.lives > 0) {
        game.currentQuizWrongAnswers += 1
        game.currentPuzzle.expiresAt = Date.now() + ROUND_SECONDS * 1000
        game.currentPuzzle.processing = false
        return response.status(200).json(publicGame(game))
      }

      game.currentPuzzle.answered = true
      game.currentPuzzle.processing = false
      game.roundsPlayed += 1
      game.currentQuizWrongAnswers += 1
      game.levelFailed = true
      return response.status(200).json(publicGame(game))
    } else {
      return response.status(409).json({ message: 'Answer the current puzzle before continuing.' })
    }
  }
  if (game.roundsPlayed >= GAME_ROUNDS || game.levelCompleted) {
    return response.status(409).json({ message: 'All five rounds are complete. Save your results.' })
  }

  try {
    await putPuzzleOnGame(game)
    return response.status(200).json(publicGame(game))
  } catch (error) {
    console.error('Could not load the next Banana puzzle:', error.message)
    return response.status(502).json({
      message: 'We could not load the next puzzle. Please try again.',
    })
  }
})

router.post('/finish', authenticatePlayer, async (request, response) => {
  const game = getOwnedGame(request, response)
  if (!game) return

  if (game.finished) {
    return response.status(200).json(game.savedResult)
  }
  if (game.currentPuzzle?.processing) {
    return response.status(409).json({ message: 'The current puzzle is still being processed.' })
  }
  if (
    game.currentPuzzle &&
    !game.currentPuzzle.answered &&
    game.currentPuzzle.expiresAt <= Date.now()
  ) {
    game.currentPuzzle.processing = true
    try {
      await synchronizeLives(game, -1)
    } catch (error) {
      game.currentPuzzle.processing = false
      console.error('Could not update player lives:', error.message)
      return response.status(503).json({
        message: 'We could not update your lives. Check the Supabase setup and try again.',
      })
    }
    game.currentPuzzle.answered = true
    game.currentPuzzle.processing = false
    game.roundsPlayed += 1
    game.levelFailed = game.lives <= 0
    game.streak = 0
  }

  if (game.roundsPlayed === 0) {
    game.finished = true
    game.savedResult = { saved: false, message: 'No completed rounds to save yet.' }
    return response.status(200).json(game.savedResult)
  }

  try {
    const admin = getSupabaseAdmin()
    const { error } = await admin.from('game_scores').upsert(
      {
        game_id: game.id,
        user_id: game.userId,
        nickname: game.nickname,
        score: game.score,
        correct_answers: game.correctAnswers,
        rounds_played: game.roundsPlayed,
        best_streak: game.bestStreak,
        level_number: game.level,
        xp_earned: game.levelCompleted ? game.xpEarned : 0,
        created_at: game.startedAt,
      },
      { onConflict: 'game_id' },
    )

    if (error) throw error

    let currentLevel = game.level
    let experiencePoints = null
    if (game.levelCompleted) {
      const { data: progress, error: progressError } = await admin.rpc(
        'award_player_level',
        {
          target_user_id: game.userId,
          target_game_id: game.id,
        },
      )
      if (progressError) throw progressError
      const awardedProgress = Array.isArray(progress) ? progress[0] : progress
      if (
        !awardedProgress ||
        !Number.isInteger(awardedProgress.current_level) ||
        !Number.isFinite(Number(awardedProgress.experience_points))
      ) {
        throw new Error('Supabase returned invalid level progression data.')
      }
      currentLevel = awardedProgress.current_level
      experiencePoints = Number(awardedProgress.experience_points)
    }

    game.finished = true
    game.savedResult = {
      saved: true,
      score: game.score,
      correctAnswers: game.correctAnswers,
      roundsPlayed: game.roundsPlayed,
      bestStreak: game.bestStreak,
      level: game.level,
      currentLevel,
      levelCompleted: game.levelCompleted,
      levelFailed: game.levelFailed,
      xpEarned: game.levelCompleted ? game.xpEarned : 0,
      experiencePoints,
      lives: game.lives,
      nextLifeInSeconds: getLifeRechargeSeconds(game),
    }
    return response.status(200).json(game.savedResult)
  } catch (error) {
    console.error('Could not save Banana Quest score:', error.message)
    return response.status(503).json({
      message: 'We could not save your score. Check the Supabase game-score setup and try again.',
    })
  }
})

router.get('/stats', authenticatePlayer, async (request, response) => {
  try {
    const admin = getSupabaseAdmin()
    const [statsResult, rankResult, profileResult, completedLevelsResult] = await Promise.all([
      admin
        .from('player_rankings')
        .select('games_played,total_score,best_score,total_correct,best_streak')
        .eq('user_id', request.player.id)
        .maybeSingle(),
      admin.rpc('get_player_rank', { target_user_id: request.player.id }),
      admin
        .from('profiles')
        .select('current_level,experience_points')
        .eq('id', request.player.id)
        .single(),
      admin
        .from('game_scores')
        .select('level_number')
        .eq('user_id', request.player.id)
        .eq('xp_awarded', true),
    ])

    if (statsResult.error) throw statsResult.error
    if (rankResult.error) throw rankResult.error
    if (profileResult.error) throw profileResult.error
    if (completedLevelsResult.error) throw completedLevelsResult.error
    if (!Array.isArray(completedLevelsResult.data)) {
      throw new Error('Supabase returned invalid completed level data.')
    }

    const totalScore = Number(profileResult.data.experience_points)
    const level = profileResult.data.current_level
    if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
      throw new Error('Supabase returned an invalid player level.')
    }
    const completedLevels = [...new Set(
      completedLevelsResult.data
        .map((entry) => entry.level_number)
        .filter((completedLevel) => (
          Number.isInteger(completedLevel) &&
          completedLevel >= 1 &&
          completedLevel <= MAX_LEVEL
        )),
    )]
    return response.status(200).json({
      gamesPlayed: Number(statsResult.data?.games_played || 0),
      totalScore,
      bestScore: Number(statsResult.data?.best_score || 0),
      totalCorrect: Number(statsResult.data?.total_correct || 0),
      bestStreak: Number(statsResult.data?.best_streak || 0),
      rank: rankResult.data == null ? null : Number(rankResult.data),
      level,
      levelName: getLevelName(level),
      completedLevels,
    })
  } catch (error) {
    console.error('Could not load explorer stats:', error.message)
    return response.status(503).json({
      message: 'Could not load dashboard stats. Check the backend Supabase secret key and apply database/schema.sql.',
    })
  }
})

router.get('/leaderboard', authenticatePlayer, async (_request, response) => {
  try {
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('player_rankings')
      .select('user_id,nickname,games_played,total_score,best_score,total_correct')
      .order('total_score', { ascending: false })
      .order('best_score', { ascending: false })
      .order('nickname', { ascending: true })
      .order('user_id', { ascending: true })
      .limit(10)

    if (error) throw error

    return response.status(200).json({
      players: (data || []).map((entry, index) => ({
        rank: index + 1,
        userId: entry.user_id,
        nickname: entry.nickname,
        gamesPlayed: Number(entry.games_played),
        totalScore: Number(entry.total_score),
        bestScore: Number(entry.best_score),
        totalCorrect: Number(entry.total_correct),
      })),
    })
  } catch (error) {
    console.error('Could not load the Banana Quest leaderboard:', error.message)
    return response.status(503).json({
      message: 'Could not load the leaderboard. Check the backend Supabase secret key and apply database/schema.sql.',
    })
  }
})

module.exports = router
