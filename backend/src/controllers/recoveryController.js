import 'dotenv/config'
import { createHash, randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { prisma } from '../config/prisma.js'
import { cookieOptions, sessionCookie } from '../middleware/authMiddleware.js'

const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173'
const from = 'E-Vent Flow Cavite <no-reply@eventflow.local>'

const mailer = nodemailer.createTransport({
  host: '127.0.0.1',
  port: 1025,
  secure: false,
  connectionTimeout: 5_000,
  greetingTimeout: 5_000,
  socketTimeout: 10_000,
})

const recoverInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
})

const resetInput = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: z.string().min(15).max(128),
})

function tokenDigest(token) {
  return createHash('sha256').update(token).digest('hex')
}

function logMailFailure(error) {
  console.error('Recovery email failed:', error.code ?? error.name)
}

async function sendResetLink(email) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })

  if (!user) return

  const token = randomBytes(32).toString('hex')
  const tokenHash = tokenDigest(token)
  const expiresAt = new Date(Date.now() + 20 * 60 * 1000)

  await prisma.passwordResetToken.upsert({
    where: { userId: user.id },
    create: { userId: user.id, tokenHash, expiresAt },
    update: { tokenHash, expiresAt },
  })

  const link = new URL(frontendUrl)
  link.hash = new URLSearchParams({ reset: token }).toString()

  await mailer.sendMail({
    from,
    to: email,
    subject: 'Reset your E-Vent Flow Cavite password',
    text: [
      'Open this link to reset your password:',
      link.href,
      'This link expires in 20 minutes.',
      'If you did not request a reset, you can ignore this email.',
    ].join('\n\n'),
  })
}

export function recoverPassword(req, res) {
  const input = recoverInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({ message: 'Enter a valid email address.' })
  }

  res.status(202).json({
    message: 'If an account exists for that email, a reset link will be sent.',
  })

  void sendResetLink(input.data.email).catch(logMailFailure)
}

export async function resetPassword(req, res) {
  const input = resetInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({
      message: 'Use a valid reset link and a password of 15 to 128 characters.',
    })
  }

  const tokenHash = tokenDigest(input.data.token)
  const reset = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  })
  const invalidLink = {
    message: 'This reset link is invalid or expired. Request a new one.',
  }

  if (!reset || reset.expiresAt <= new Date()) {
    return res.status(400).json(invalidLink)
  }

  const passwordHash = await argon2.hash(input.data.password, {
    type: argon2.argon2id,
  })

  const user = await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.deleteMany({
      where: { tokenHash, expiresAt: { gt: new Date() } },
    })

    if (consumed.count !== 1) return null

    return tx.user.update({
      where: { id: reset.userId },
      data: { passwordHash },
      select: { email: true },
    })
  })

  if (!user) return res.status(400).json(invalidLink)

  res.clearCookie(sessionCookie, cookieOptions)
  res.status(204).end()

  void mailer.sendMail({
    from,
    to: user.email,
    subject: 'Your E-Vent Flow Cavite password was reset',
    text: 'Your password was changed. If you did not make this change, request a new reset link.',
  }).catch(logMailFailure)
}