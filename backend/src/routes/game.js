const { randomUUID } = require('node:crypto')
const express = require('express')

const router = express.Router()
const BANANA_API_URL = 'https://marcconrad.com/uob/banana/api.php?out=json&base64=no'
const PUZZLE_LIFETIME_MS = 10 * 60 * 1000
const pendingPuzzles = new Map()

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

router.get('/puzzle', async (_request, response) => {
  try {
    const puzzle = await getBananaPuzzle()
    const now = Date.now()

    for (const [id, pendingPuzzle] of pendingPuzzles) {
      if (pendingPuzzle.expiresAt <= now) {
        pendingPuzzles.delete(id)
      }
    }

    const puzzleId = randomUUID()
    pendingPuzzles.set(puzzleId, {
      solution: puzzle.solution,
      expiresAt: now + PUZZLE_LIFETIME_MS,
    })

    return response.status(200).json({
      puzzleId,
      question: puzzle.question,
    })
  } catch (error) {
    console.error('Could not load a Banana puzzle:', error.message)
    return response.status(502).json({
      message: 'We could not load a puzzle right now. Please try again.',
    })
  }
})

router.post('/answer', (request, response) => {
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

  const puzzle = pendingPuzzles.get(puzzleId)
  if (!puzzle) {
    return response.status(404).json({
      message: 'This puzzle has expired or has already been answered.',
    })
  }

  pendingPuzzles.delete(puzzleId)
  if (puzzle.expiresAt <= Date.now()) {
    return response.status(410).json({
      message: 'This puzzle has expired. Please load another one.',
    })
  }

  return response.status(200).json({
    correct: answer === puzzle.solution,
  })
})

module.exports = router
