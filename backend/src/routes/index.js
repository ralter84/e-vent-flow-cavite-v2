import { Router } from 'express'
import { prisma } from '../config/prisma.js'
import { listMunicipalities } from '../controllers/municipalityController.js'
import { listServices } from '../controllers/serviceController.js'
import { rateLimit } from 'express-rate-limit'
import { login, logout, register } from '../controllers/authController.js'
import adminCatalogRoutes from './adminCatalogRoutes.js'
import carouselRoutes from './carouselRoutes.js'
import sharp from 'sharp'
import { Prisma } from '@prisma/client'
import {
  cancelBooking,
  completeBooking,
  confirmBooking,
  editBooking,
  getBooking,
  listBookings,
  mockCheckout,
  quoteBooking,
  requireCustomer,
} from '../controllers/bookingController.js'
import {
  blockDate,
  listAvailability,
  listManualBlocks,
  unblockDate,
} from '../controllers/calendarController.js'
import {
  recoverPassword,
  resetPassword,
} from '../controllers/recoveryController.js'
import { requireAuth } from '../middleware/authMiddleware.js'
import { requireAdmin } from '../middleware/roleMiddleware.js'

const router = Router()

const limitAuth = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again in 15 minutes.' },
})

const limitRecovery = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many reset requests. Please try again in 15 minutes.' },
})

function requireJson(req, res, next) {
  if (!req.is('application/json')) {
    return res.status(415).json({
      message: 'Send an application/json request.',
    })
  }

  next()
}

router.post('/auth/register', requireJson, limitAuth, register)
router.post('/auth/login', requireJson, limitAuth, login)
router.post('/auth/recover', requireJson, limitRecovery, recoverPassword)
router.post('/auth/reset-password', requireJson, limitAuth, resetPassword)
router.get('/services', listServices)
router.get('/municipalities', listMunicipalities)
router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})
router.use('/carousel', carouselRoutes)
router.use(adminCatalogRoutes)
router.post('/auth/logout', requireJson, logout)
router.get('/calendar/availability', listAvailability)
router.get('/calendar/blocks', requireAuth, requireAdmin, listManualBlocks)
router.post('/calendar/block', requireAuth, requireAdmin, requireJson, blockDate)
router.delete('/calendar/block/:id', requireAuth, requireAdmin, unblockDate)
router.get('/bookings', requireAuth, listBookings)
router.get('/bookings/:id', requireAuth, getBooking)
router.patch('/bookings/:id/confirm', requireAuth, requireAdmin, requireJson, confirmBooking)
router.patch('/bookings/:id/complete', requireAuth, requireAdmin, requireJson, completeBooking)
router.patch('/bookings/:id/cancel', requireAuth, requireJson, cancelBooking)
router.post(
  '/bookings/quote',
  requireAuth,
  requireCustomer,
  requireJson,
  quoteBooking,
)

router.post(
  '/payments/mock-checkout',
  requireAuth,
  requireCustomer,
  requireJson,
  mockCheckout,
)
router.get('/admin/check', requireAuth, requireAdmin, (_req, res) => {
  res.json({ message: 'Admin access granted.' })
})

router.get('/chat/customers', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const customers = await prisma.user.findMany({
      where: { role: 'USER' },
      select: { id: true, fullName: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    })

    return res.json({ customers })
  } catch (error) {
    return next(error)
  }
})

function parseChatHistoryId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null

  const id = Number(value)
  return id <= 2_147_483_647 ? id : null
}

router.get('/chat/:customerRoomId/messages', requireAuth, async (req, res, next) => {
  const customerRoomId = parseChatHistoryId(req.params.customerRoomId)
  const before = req.query.before === undefined ? undefined : parseChatHistoryId(req.query.before)

  if (customerRoomId === null || before === null) {
    return res.status(400).json({ message: 'Choose a valid conversation and message cursor.' })
  }

  const isAdmin = req.user.role === 'ADMIN'
  if (!isAdmin && (req.user.role !== 'USER' || req.user.id !== customerRoomId)) {
    return res.status(403).json({ message: 'You cannot open this chat.' })
  }

  try {
    if (isAdmin) {
      const customer = await prisma.user.findFirst({
        where: { id: customerRoomId, role: 'USER' },
        select: { id: true },
      })

      if (!customer) {
        return res.status(404).json({ message: 'Customer thread not found.' })
      }
    }

    const pageSize = 50
    const rows = await prisma.chatMessage.findMany({
      where: { customerRoomId, ...(before === undefined ? {} : { id: { lt: before } }) },
      orderBy: { id: 'desc' },
      take: pageSize + 1,
      select: {
        id: true,
        customerRoomId: true,
        senderId: true,
        message: true,
        createdAt: true,
        sender: { select: { role: true } },
      },
    })
    const page = rows.slice(0, pageSize)

    return res.json({
      messages: page.map(({ sender, ...message }) => ({ ...message, role: sender.role })).reverse(),
      nextBefore: rows.length > pageSize ? page.at(-1).id : null,
    })
  } catch (error) {
    return next(error)
  }
})

function formatProfitReportTotals(revenue, expenses, completedBookings) {
  const profit = revenue.minus(expenses)
  const profitMargin = revenue.gt(0)
    ? profit.dividedBy(revenue).times(100).toFixed(2)
    : '0.00'

  return {
    revenue: revenue.toFixed(2),
    expenses: expenses.toFixed(2),
    profit: profit.toFixed(2),
    profitMargin,
    completedBookings,
  }
}

router.get('/reports/profit', requireAuth, requireAdmin, async (req, res, next) => {
  const { year, month, serviceId: serviceValue } = req.query

  if (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year)) {
    return res.status(400).json({ message: 'Enter a four-digit year.' })
  }

  if (
    month !== undefined &&
    (typeof month !== 'string' || !/^(0?[1-9]|1[0-2])$/.test(month))
  ) {
    return res.status(400).json({ message: 'Choose a month from 1 to 12.' })
  }

  const serviceFilter = {}

  if (serviceValue !== undefined) {
    if (
      typeof serviceValue !== 'string' ||
      !/^[1-9]\d*$/.test(serviceValue) ||
      Number(serviceValue) > 2147483647
    ) {
      return res.status(400).json({ message: 'Choose a valid service sector.' })
    }

    serviceFilter.serviceId = Number(serviceValue)
  }

  const selectedYear = Number(year)
  const selectedMonth = month === undefined ? null : Number(month)
  const startMonth = selectedMonth === null ? 0 : selectedMonth - 1
  const endMonth = selectedMonth === null ? 12 : startMonth + 1

  const dateRange = {
    gte: new Date(Date.UTC(selectedYear, startMonth, 1)),
    lt: new Date(Date.UTC(selectedYear, endMonth, 1)),
  }

  try {
    const [services, bookingGroups, expenseGroups] = await prisma.$transaction(
      [
        prisma.service.findMany({
          where: serviceFilter.serviceId === undefined
            ? {}
            : { id: serviceFilter.serviceId },
          select: { id: true, name: true },
          orderBy: { id: 'asc' },
        }),
        prisma.booking.groupBy({
          by: ['serviceId'],
          where: {
            ...serviceFilter,
            status: 'COMPLETED',
            eventDate: dateRange,
          },
          _sum: { rentalFee: true, deliveryFee: true },
          _count: { _all: true },
        }),
        prisma.expense.groupBy({
          by: ['serviceId'],
          where: { ...serviceFilter, expenseDate: dateRange },
          _sum: { amount: true },
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    )

    if (serviceFilter.serviceId !== undefined && services.length === 0) {
      return res.status(404).json({ message: 'Service sector not found.' })
    }

    const bookingsByService = new Map(
      bookingGroups.map((group) => [group.serviceId, group]),
    )
    const expensesByService = new Map(
      expenseGroups.map((group) => [group.serviceId, group]),
    )

    let totalRevenue = new Prisma.Decimal(0)
    let totalExpenses = new Prisma.Decimal(0)
    let totalCompletedBookings = 0

    const sectors = services.map((service) => {
      const bookings = bookingsByService.get(service.id)
      const expenseGroup = expensesByService.get(service.id)

      const revenue = new Prisma.Decimal(bookings?._sum.rentalFee ?? 0)
        .plus(bookings?._sum.deliveryFee ?? 0)
      const expenses = new Prisma.Decimal(expenseGroup?._sum.amount ?? 0)
      const completedBookings = bookings?._count._all ?? 0

      totalRevenue = totalRevenue.plus(revenue)
      totalExpenses = totalExpenses.plus(expenses)
      totalCompletedBookings += completedBookings

      return {
        serviceId: service.id,
        serviceName: service.name,
        ...formatProfitReportTotals(revenue, expenses, completedBookings),
      }
    })

    return res.json({
      period: { year: selectedYear, month: selectedMonth },
      summary: formatProfitReportTotals(
        totalRevenue,
        totalExpenses,
        totalCompletedBookings,
      ),
      sectors,
    })
  } catch (error) {
    return next(error)
  }
})

router.get('/expenses', requireAuth, requireAdmin, async (req, res, next) => {
  const { year, month, serviceId } = req.query
  const where = {}

  if (
    (year !== undefined &&
      (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year))) ||
    (month !== undefined &&
      (year === undefined ||
        typeof month !== 'string' ||
        !/^(0?[1-9]|1[0-2])$/.test(month)))
  ) {
    return res.status(400).json({
      message: 'Enter a four-digit year and an optional month from 1 to 12.',
    })
  }

  if (serviceId !== undefined) {
    if (
      typeof serviceId !== 'string' ||
      !/^[1-9]\d*$/.test(serviceId) ||
      Number(serviceId) > 2147483647
    ) {
      return res.status(400).json({ message: 'Choose a valid service sector.' })
    }

    where.serviceId = Number(serviceId)
  }

  if (year !== undefined) {
    const selectedYear = Number(year)
    const firstMonth = month === undefined ? 0 : Number(month) - 1
    const endMonth = month === undefined ? 12 : firstMonth + 1

    where.expenseDate = {
      gte: new Date(Date.UTC(selectedYear, firstMonth, 1)),
      lt: new Date(Date.UTC(selectedYear, endMonth, 1)),
    }
  }

  try {
    const expenses = await prisma.expense.findMany({
      where,
      select: {
        id: true,
        serviceId: true,
        description: true,
        amount: true,
        expenseDate: true,
        service: { select: { name: true } },
      },
      orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
    })

    return res.json({ expenses })
  } catch (error) {
    return next(error)
  }
})

router.patch('/bookings/:id', requireAuth, requireCustomer, requireJson, editBooking)

function parseReviewInput(body) {
  const { rating, comment, isAnonymous = false } = body ?? {}
  const trimmedComment = typeof comment === 'string' ? comment.trim() : ''

  if (
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5 ||
    !trimmedComment ||
    trimmedComment.length > 2000 ||
    typeof isAnonymous !== 'boolean'
  ) {
    return null
  }

  return { rating, comment: trimmedComment, isAnonymous }
}

const reviewInputError =
  'Choose a rating from 1 to 5 and enter a comment of up to 2,000 characters.'

const reviewPhotoPrefix = 'data:image/jpeg;base64,'

class InvalidReviewPhotos extends Error {}

async function prepareReviewPhotos(photos, existing = []) {
  if (photos === undefined) return existing

  if (!Array.isArray(photos) || photos.length > 2) {
    throw new InvalidReviewPhotos('Choose up to two review photos.')
  }

  return Promise.all(photos.map(async (photo) => {
    if (Number.isInteger(photo) && photo >= 0 && photo < existing.length) {
      return existing[photo]
    }

    if (typeof photo !== 'string' || !photo.startsWith(reviewPhotoPrefix)) {
      throw new InvalidReviewPhotos('Choose a valid review photo.')
    }

    const base64 = photo.slice(reviewPhotoPrefix.length)

    if (!base64 || base64.length > 34200 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new InvalidReviewPhotos('The review photo is too large or invalid.')
    }

    const bytes = Buffer.from(base64, 'base64')

    if (bytes.length > 25 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new InvalidReviewPhotos('Choose a valid review photo.')
    }

    try {
      const jpeg = await sharp(bytes, { limitInputPixels: 640 * 640 })
        .resize({
          width: 480,
          height: 480,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 65 })
        .toBuffer()

      return reviewPhotoPrefix + jpeg.toString('base64')
    } catch {
      throw new InvalidReviewPhotos('This photo could not be read. Try another image.')
    }
  }))
}

router.get('/reviews', async (_req, res, next) => {
  try {
    const reviews = await prisma.review.findMany({
      where: { booking: { status: 'COMPLETED' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: {
        id: true,
        rating: true,
        comment: true,
        imageUrls: true,
        isAnonymous: true,
        createdAt: true,
        user: { select: { fullName: true } },
      },
    })

    return res.json({
      reviews: reviews.map(({ user, isAnonymous, ...review }) => ({
        ...review,
        displayName: isAnonymous ? 'Anonymous customer' : user.fullName,
      })),
    })
  } catch (error) {
    return next(error)
  }
})

router.post(
  '/reviews',
  requireAuth,
  requireCustomer,
  requireJson,
  async (req, res, next) => {
    const bookingId = req.body?.bookingId
    const reviewInput = parseReviewInput(req.body)

    if (!Number.isInteger(bookingId) || bookingId <= 0 || bookingId > 2_147_483_647) {
      return res.status(400).json({ message: 'Choose a valid booking.' })
    }

    if (!reviewInput) {
      return res.status(400).json({ message: reviewInputError })
    }

    try {
      const booking = await prisma.booking.findFirst({
        where: { id: bookingId, userId: req.user.id },
        select: { id: true, status: true },
      })

      if (!booking) {
        return res.status(404).json({ message: 'Booking not found.' })
      }

      if (booking.status !== 'COMPLETED') {
        return res.status(409).json({
          message: 'You can review this booking after it is completed.',
        })
      }

      const imageUrls = await prepareReviewPhotos(req.body.photos)

      const review = await prisma.review.create({
        data: {
          ...reviewInput,
          bookingId: booking.id,
          userId: req.user.id,
          imageUrls,
        },
        select: { id: true, bookingId: true, imageUrls: true },
      })

      return res.status(201).json({ review })
    } catch (error) {
      if (error instanceof InvalidReviewPhotos) {
        return res.status(400).json({ message: error.message })
      }

      if (error.code === 'P2002') {
        return res.status(409).json({
          message: 'You already reviewed this booking. Edit your existing review.',
        })
      }

      return next(error)
    }
  },
)

router.patch(
  '/reviews/:id',
  requireAuth,
  requireCustomer,
  requireJson,
  async (req, res, next) => {
    const id = Number(req.params.id)
    const reviewInput = parseReviewInput(req.body)

    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2_147_483_647) {
      return res.status(400).json({ message: 'Choose a valid review.' })
    }

    if (!reviewInput) {
      return res.status(400).json({ message: reviewInputError })
    }

    try {
      const where = {
        id,
        userId: req.user.id,
        booking: { userId: req.user.id, status: 'COMPLETED' },
      }

      const existing = await prisma.review.findFirst({
        where,
        select: { imageUrls: true, updatedAt: true },
      })

      if (!existing) {
        return res.status(404).json({
          message: 'No editable review was found for this booking.',
        })
      }

      const imageUrls = await prepareReviewPhotos(
        req.body.photos,
        existing.imageUrls,
      )

      const { count } = await prisma.review.updateMany({
        where: { ...where, updatedAt: existing.updatedAt },
        data: { ...reviewInput, imageUrls },
      })

      if (count === 0) {
        return res.status(409).json({
          message: 'This review changed. Refresh My Bookings and try again.',
        })
      }

      return res.json({ review: { id, ...reviewInput, imageUrls } })
    } catch (error) {
      if (error instanceof InvalidReviewPhotos) {
        return res.status(400).json({ message: error.message })
      }

      return next(error)
    }
  },
)

export default router