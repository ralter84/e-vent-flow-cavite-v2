import cookieParser from 'cookie-parser'
import { Server } from 'socket.io'
import { prisma } from '../config/prisma.js'
import { readSession, sessionCookie } from './authMiddleware.js'

function parseRoomId(value) {
  return Number.isInteger(value) && value > 0 && value <= 2_147_483_647
    ? value
    : null
}

function roomName(customerRoomId) {
  return `customer-chat:${customerRoomId}`
}

function canAccessRoom(user, customerRoomId) {
  return user.role === 'ADMIN' ||
    (user.role === 'USER' && user.id === customerRoomId)
}

export function attachChatSocket(httpServer) {
  const allowedOrigins = new Set(
    (process.env.CHAT_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )

  const io = new Server(httpServer, {
    maxHttpBufferSize: 16 * 1024,
    allowRequest(req, callback) {
      const origin = req.headers.origin
      callback(null, origin === undefined || allowedOrigins.has(origin))
    },
  })

  io.engine.use(cookieParser())

  io.use(async (socket, next) => {
    try {
      const session = await readSession(socket.request.cookies?.[sessionCookie])

      if (!session || session.expiresAt <= Date.now()) {
        return next(new Error('Please sign in to use live chat.'))
      }

      socket.data.expiresAt = session.expiresAt
      return next()
    } catch (error) {
      console.error('Chat sign-in check failed:', error)
      return next(new Error('Could not connect to live chat.'))
    }
  })

  io.on('connection', (socket) => {
    const token = socket.request.cookies?.[sessionCookie]
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expiresAt - Date.now()),
    )

    socket.once('disconnect', () => clearTimeout(expiryTimer))

    let latestJoin = 0

    socket.on('join_room', async (payload, reply) => {
      if (typeof reply !== 'function') return

      const customerRoomId = parseRoomId(payload?.customerRoomId)

      if (customerRoomId === null) {
        return reply({ ok: false, message: 'Choose a valid customer thread.' })
      }

      const requestNumber = ++latestJoin

      try {
        const session = await readSession(token)

        if (!session) {
          reply({ ok: false, message: 'Please sign in again.' })
          return socket.disconnect(true)
        }

        if (!canAccessRoom(session.user, customerRoomId)) {
          return reply({ ok: false, message: 'You cannot open this chat.' })
        }

        if (session.user.role === 'ADMIN') {
          const customer = await prisma.user.findFirst({
            where: { id: customerRoomId, role: 'USER' },
            select: { id: true },
          })

          if (!customer) {
            return reply({ ok: false, message: 'Customer thread not found.' })
          }
        }

        if (!socket.connected || requestNumber !== latestJoin) {
          return reply({ ok: false, message: 'The selected thread changed.' })
        }

        const previousRoom = socket.data.customerRoomId

        if (previousRoom && previousRoom !== customerRoomId) {
          socket.leave(roomName(previousRoom))
        }

        socket.join(roomName(customerRoomId))
        socket.data.customerRoomId = customerRoomId

        return reply({ ok: true, customerRoomId })
      } catch (error) {
        console.error('Could not join chat room:', error)
        return reply({ ok: false, message: 'Could not open this chat.' })
      }
    })

    socket.on('send_message', async (payload, reply) => {
      if (typeof reply !== 'function') return

      const customerRoomId = parseRoomId(payload?.customerRoomId)
      const message = typeof payload?.message === 'string'
        ? payload.message.trim()
        : ''

      if (!customerRoomId || !message || message.length > 1000) {
        return reply({
          ok: false,
          message: 'Enter a message of up to 1,000 characters.',
        })
      }

      try {
        const session = await readSession(token)

        if (!session) {
          reply({ ok: false, message: 'Please sign in again.' })
          return socket.disconnect(true)
        }

        if (
          !socket.connected ||
          socket.data.customerRoomId !== customerRoomId ||
          !canAccessRoom(session.user, customerRoomId)
        ) {
          return reply({ ok: false, message: 'Open this chat before sending.' })
        }

        const saved = await prisma.chatMessage.create({
          data: { customerRoomId, senderId: session.user.id, message },
          select: {
            id: true,
            customerRoomId: true,
            senderId: true,
            message: true,
            createdAt: true,
          },
        })

        const result = { ...saved, role: session.user.role }

        io.to(roomName(customerRoomId)).emit('receive_message', result)
        return reply({ ok: true, message: result })
      } catch (error) {
        console.error('Could not save chat message:', error)
        return reply({ ok: false, message: 'Could not send your message.' })
      }
    })
  })

  return io
}