import 'dotenv/config'
import { createHmac } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { prisma } from '../config/prisma.js'

const secret = process.env.SESSION_SECRET ?? ''

if (!/^[a-f0-9]{64}$/i.test(secret)) {
  throw new Error('Set SESSION_SECRET in backend/.env to a 32-byte hex secret.')
}

const key = Buffer.from(secret, 'hex')
const issuer = 'e-vent-flow-cavite'
const audience = 'e-vent-flow-web'

export const sessionCookie = 'eventflow_session'

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
}

export const publicUserFields = {
  id: true,
  fullName: true,
  email: true,
  role: true,
}

function passwordVersion(passwordHash) {
  return createHmac('sha256', key)
    .update('eventflow-password-version:')
    .update(passwordHash)
    .digest('hex')
}

export async function createSession(res, userId, passwordHash) {
  const token = await new SignJWT({ ver: passwordVersion(passwordHash) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(key)

  res.cookie(sessionCookie, token, {
    ...cookieOptions,
    maxAge: 8 * 60 * 60 * 1000,
  })
}

export async function readSession(token) {
  if (!token) return null

  let payload

  try {
    ({ payload } = await jwtVerify(token, key, {
      issuer,
      audience,
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'exp'],
    }))
  } catch {
    return null
  }

  const id = Number(payload.sub)

  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) {
    return null
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { ...publicUserFields, passwordHash: true },
  })

  if (!user || payload.ver !== passwordVersion(user.passwordHash)) {
    return null
  }

  const { passwordHash: _passwordHash, ...publicUser } = user

  return {
    user: publicUser,
    expiresAt: payload.exp * 1000,
  }
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[sessionCookie]

  if (!token) {
    return res.status(401).json({ message: 'Please sign in.' })
  }

  try {
    const session = await readSession(token)

    if (!session) {
      return res.status(401).json({ message: 'Please sign in again.' })
    }

    req.user = session.user
    return next()
  } catch (error) {
    return next(error)
  }
}