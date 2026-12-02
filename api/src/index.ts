import cors from 'cors'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { requireAuth } from './auth.js'
import type { AuthenticatedRequest } from './auth.js'
import { pool } from './db.js'
import {
  addCandidateRecord,
  ApiError,
  createPeriodDraft,
  deleteCandidateRecord,
  finalizePeriodDecision,
  getFullState,
  loginEvaluator,
  logoutEvaluator,
  resetSystemData,
  runBordaConsensus,
  updateEvaluatorPassword,
  updateEvaluatorProfile,
  updateEvaluatorWeights,
  updateEvaluatorScores,
  updatePeriodQuota,
} from './gdssService.js'

const app = express()
const port = Number(process.env.PORT ?? 3000)

app.use(cors())
app.use(express.json({ limit: '4mb' }))

function asyncRoute(fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    void fn(req, res).catch(next)
  }
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1')
  res.json({ status: 'ok' })
}))

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { email, password, remember } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new ApiError(400, 'Email dan kata sandi wajib diisi.')
  }
  const result = await loginEvaluator(email, password, Boolean(remember))
  res.json(result)
}))

app.post('/api/auth/logout', requireAuth, asyncRoute(async (req, res) => {
  await logoutEvaluator(req.auth!.evaluatorId)
  res.json({ ok: true })
}))

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const state = await getFullState()
  res.json({
    evaluatorId: req.auth!.evaluatorId,
    profile: state.profiles[req.auth!.evaluatorId],
  })
}))

app.get('/api/state', requireAuth, asyncRoute(async (_req, res) => {
  res.json(await getFullState())
}))

app.put('/api/profile', requireAuth, asyncRoute(async (req, res) => {
  const { name, email, telephone, photo } = req.body ?? {}
  if (typeof name !== 'string' || typeof email !== 'string') {
    throw new ApiError(400, 'Nama dan email wajib diisi.')
  }
  const state = await updateEvaluatorProfile(req.auth!.userId, req.auth!.evaluatorId, {
    name,
    email,
    telephone: typeof telephone === 'string' ? telephone : '',
    photo: typeof photo === 'string' ? photo : null,
  })
  res.json(state)
}))

app.put('/api/password', requireAuth, asyncRoute(async (req, res) => {
  const { current, next } = req.body ?? {}
  if (typeof current !== 'string' || typeof next !== 'string') {
    throw new ApiError(400, 'Kata sandi saat ini dan kata sandi baru wajib diisi.')
  }
  const state = await updateEvaluatorPassword(req.auth!.userId, req.auth!.evaluatorId, current, next)
  res.json(state)
}))

app.post('/api/candidates', requireAuth, asyncRoute(async (req, res) => {
  const { name, nim, program, referenceScores } = req.body ?? {}
  if (typeof name !== 'string' || typeof nim !== 'string' || typeof program !== 'string' || !referenceScores) {
    throw new ApiError(400, 'Data kandidat belum lengkap.')
  }
  const state = await addCandidateRecord(req.auth!.evaluatorId, { name, nim, program, referenceScores })
  res.status(201).json(state)
}))

app.delete('/api/candidates/:code', requireAuth, asyncRoute(async (req, res) => {
  const state = await deleteCandidateRecord(req.auth!.evaluatorId, String(req.params.code))
  res.json(state)
}))

app.put('/api/sessions/weights', requireAuth, asyncRoute(async (req, res) => {
  const { weights } = req.body ?? {}
  if (!weights || typeof weights !== 'object') {
    throw new ApiError(400, 'Data bobot tidak valid.')
  }
  const state = await updateEvaluatorWeights(req.auth!.userId, req.auth!.evaluatorId, weights)
  res.json(state)
}))

app.put('/api/sessions/scores', requireAuth, asyncRoute(async (req, res) => {
  const { scores, lock } = req.body ?? {}
  if (!scores || typeof scores !== 'object') {
    throw new ApiError(400, 'Data matriks penilaian tidak valid.')
  }
  const state = await updateEvaluatorScores(req.auth!.userId, req.auth!.evaluatorId, scores, Boolean(lock))
  res.json(state)
}))

app.put('/api/period/quota', requireAuth, asyncRoute(async (req, res) => {
  const quota = Number(req.body?.quota)
  const state = await updatePeriodQuota(req.auth!.evaluatorId, quota)
  res.json(state)
}))

app.post('/api/periods', requireAuth, asyncRoute(async (req, res) => {
  const { code, name, startsOn, endsOn, quota } = req.body ?? {}
  const state = await createPeriodDraft(req.auth!.evaluatorId, {
    code: String(code ?? ''),
    name: String(name ?? ''),
    startsOn: String(startsOn ?? ''),
    endsOn: String(endsOn ?? ''),
    quota: Number(quota),
  })
  res.status(201).json(state)
}))

app.post('/api/consensus', requireAuth, asyncRoute(async (req, res) => {
  const state = await runBordaConsensus(req.auth!.evaluatorId)
  res.json(state)
}))

app.post('/api/finalize', requireAuth, asyncRoute(async (req, res) => {
  const state = await finalizePeriodDecision(req.auth!.userId, req.auth!.evaluatorId)
  res.json(state)
}))

app.post('/api/reset', requireAuth, asyncRoute(async (req, res) => {
  const state = await resetSystemData(req.auth!.userId, req.auth!.evaluatorId)
  res.json(state)
}))

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ message: err.message })
    return
  }
  console.error(err)
  res.status(500).json({ message: 'Terjadi kesalahan pada server.' })
})

app.listen(port, () => {
  console.log(`ScholarDecision API listening on port ${port}`)
})
