import { randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import { z } from 'zod'
import { prisma } from '../config/prisma.js'
import {
  cookieOptions,
  createSession,
  publicUserFields,
  sessionCookie,
} from '../middleware/authMiddleware.js'

const email = z.string().trim().toLowerCase().pipe(z.email().max(254))

const loginInput = z.object({
  email,
  password: z.string().min(1).max(128),
})

const registrationInput = loginInput.extend({
  fullName: z.string().trim().min(1).max(120),
  phoneNumber: z.string().trim().regex(/^(09|\+639)\d{9}$/),
  password: z.string().min(15).max(128),
})

const argonOptions = { type: argon2.argon2id }

// Run password verification even when the email is unknown.
const dummyHash = await argon2.hash(randomBytes(32), argonOptions)

export async function register(req, res) {
  const input = registrationInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({
      message: 'Enter your name, a valid email, a Philippine mobile number, and a password of 15 to 128 characters.',
    })
  }

  const { password, ...details } = input.data
  const passwordHash = await argon2.hash(password, argonOptions)

  try {
    const user = await prisma.user.create({
      data: { ...details, passwordHash, role: 'USER' },
      select: publicUserFields,
    })

    return res.status(201).json({ user })
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        message: 'Could not create an account with these details.',
      })
    }

    throw error
  }
}

export async function login(req, res) {
  const input = loginInput.safeParse(req.body)
  const message = 'Invalid email or password.'

  if (!input.success) {
    return res.status(401).json({ message })
  }

  const user = await prisma.user.findUnique({
    where: { email: input.data.email },
    select: { ...publicUserFields, passwordHash: true },
  })

  const matches = await argon2.verify(
    user?.passwordHash ?? dummyHash,
    input.data.password,
  )

  if (!user || !matches) {
    return res.status(401).json({ message })
  }

  const { passwordHash: _passwordHash, ...publicUser } = user

  await createSession(res, user.id, user.passwordHash)
res.json({ user: publicUser })
  
}

export function logout(_req, res) {
  res.clearCookie(sessionCookie, cookieOptions)
  res.status(204).end()
}