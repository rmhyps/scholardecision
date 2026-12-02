import bcrypt from 'bcryptjs'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { evaluatorIds } from './types.js'
import type { EvaluatorId } from './types.js'

const jwtSecret = process.env.JWT_SECRET ?? 'gdss-scholardecision-secret-2026'

export interface AuthClaims {
  userId: number
  evaluatorId: EvaluatorId
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthClaims
}

export function signAuthToken(claims: AuthClaims, remember: boolean) {
  return jwt.sign(claims, jwtSecret, { expiresIn: remember ? '7d' : '12h' })
}

export function verifyAuthToken(token: string): AuthClaims | null {
  try {
    const decoded = jwt.verify(token, jwtSecret) as Partial<AuthClaims>
    if (
      typeof decoded.userId === 'number'
      && typeof decoded.evaluatorId === 'string'
      && evaluatorIds.includes(decoded.evaluatorId as EvaluatorId)
    ) {
      return { userId: decoded.userId, evaluatorId: decoded.evaluatorId as EvaluatorId }
    }
    return null
  } catch {
    return null
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : ''
  const claims = token ? verifyAuthToken(token) : null
  if (!claims) {
    res.status(401).json({ message: 'Sesi login tidak valid atau telah berakhir.' })
    return
  }
  req.auth = claims
  next()
}

export async function comparePassword(plain: string, hash: string) {
  const normalized = hash.startsWith('$2y$') ? '$2b$' + hash.slice(4) : hash
  return bcrypt.compare(plain, normalized)
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10)
}
