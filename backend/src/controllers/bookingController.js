import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../config/prisma.js'

const id = z.number().int().positive().max(2_147_483_647)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

const quoteInput = z.strictObject({
  serviceId: id,
  packageId: id,
  municipalityRateId: id,
})

const checkoutInput = quoteInput.extend({
  requestId: z.uuid(),
  eventDate: z.iso.date(),
  startTime: time,
  endTime: time,
  venueAddress: z.string().trim().min(1).max(300),
  eventDescription: z.string().trim().max(2000).default(''),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  termsAccepted: z.literal(true),
  mockGcashNumber: z.literal('09170000000'),
  expectedTotalCents: z.number().int().nonnegative().max(9_999_999_999),
})

const manilaDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

class BookingError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function cents(amount) {
  return amount.times(100).toNumber()
}

async function calculateQuote(db, input) {
  const item = await db.servicePackage.findFirst({
    where: {
      id: input.packageId,
      serviceId: input.serviceId,
      service: { isActive: true },
    },
    select: { price: true },
  })

  const rate = await db.municipalityRate.findFirst({
    where: { id: input.municipalityRateId, isSupported: true },
    select: { deliveryFee: true },
  })

  if (!item || !rate) {
    throw new BookingError(
      400,
      'INVALID_CATALOG',
      'Choose an available package and a supported municipality.',
    )
  }

  const rentalFee = item.price
  const deliveryFee = rate.deliveryFee
  const taxAmount = rentalFee.times('0.12')
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)

  const totalAmount = rentalFee.plus(deliveryFee).plus(taxAmount)

  if (totalAmount.gt('99999999.99')) {
    throw new BookingError(400, 'QUOTE_LIMIT', 'The total exceeds the booking limit.')
  }

  const downpaymentAmount = totalAmount.div(2)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)

  return { rentalFee, deliveryFee, taxAmount, totalAmount, downpaymentAmount }
}

function receiptFor(booking, payment) {
  return {
    bookingCode: booking.bookingCode,
    reference: payment.receiptReference,
    bookingStatus: booking.status,
    paymentStatus: payment.status,
    totalCents: cents(booking.totalAmount),
    downpaymentCents: cents(payment.amountPaid),
    balanceCents: cents(booking.totalAmount.minus(payment.amountPaid)),
  }
}

function sendBookingError(error, res) {
  if (!(error instanceof BookingError)) throw error

  return res.status(error.status).json({
    code: error.code,
    message: error.message,
  })
}

export function requireCustomer(req, res, next) {
  if (req.user?.role !== 'USER') {
    return res.status(403).json({
      message: 'A customer account is required to book a service.',
    })
  }

  next()
}

export async function quoteBooking(req, res) {
  const input = quoteInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({
      message: 'Choose a service, package, and municipality.',
    })
  }

  try {
    const quote = await calculateQuote(prisma, input.data)

    return res.json({
      rentalCents: cents(quote.rentalFee),
      deliveryCents: cents(quote.deliveryFee),
      taxCents: cents(quote.taxAmount),
      totalCents: cents(quote.totalAmount),
      downpaymentCents: cents(quote.downpaymentAmount),
    })
  } catch (error) {
    return sendBookingError(error, res)
  }
}

export async function mockCheckout(req, res) {
  const input = checkoutInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({
      message: 'Check the booking details, accept the terms, and use the demo GCash number.',
      fields: input.error.issues.map(({ path, message }) => ({
        field: path.join('.'),
        message,
      })),
    })
  }

  const data = input.data
  const userId = req.user.id
  const requestKey = createHash('sha256')
    .update(`${userId}:${data.requestId}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase()

  const bookingCode = `BK-${requestKey}`
  const eventDate = new Date(`${data.eventDate}T00:00:00.000Z`)
  const latitude = new Prisma.Decimal(data.latitude).toDecimalPlaces(7)
  const longitude = new Prisma.Decimal(data.longitude).toDecimalPlaces(7)

  async function findReceipt() {
    const booking = await prisma.booking.findUnique({
      where: { bookingCode },
      include: { payment: true },
    })

    if (!booking) return null

    if (
      booking.userId !== userId || !booking.payment ||
      booking.serviceId !== data.serviceId ||
      booking.packageId !== data.packageId ||
      booking.municipalityRateId !== data.municipalityRateId ||
      booking.eventDate.getTime() !== eventDate.getTime() ||
      booking.startTime !== data.startTime ||
      booking.endTime !== data.endTime ||
      booking.venueAddress !== data.venueAddress ||
      booking.eventDescription !== data.eventDescription ||
      !booking.latitude.equals(latitude) ||
      !booking.longitude.equals(longitude) ||
      cents(booking.totalAmount) !== data.expectedTotalCents
    ) {
      throw new BookingError(
        409,
        'CHECKOUT_CHANGED',
        'This checkout was already used with different details.',
      )
    }

    return receiptFor(booking, booking.payment)
  }

  try {
    const saved = await findReceipt()
    if (saved) return res.json({ receipt: saved })

    if (
      data.eventDate < manilaDate.format(new Date()) ||
      data.endTime <= data.startTime
    ) {
      throw new BookingError(
        400,
        'INVALID_SCHEDULE',
        'Choose an upcoming date and an end time after the start time.',
      )
    }

    const receipt = await prisma.$transaction(async (tx) => {
      const quote = await calculateQuote(tx, data)

      if (cents(quote.totalAmount) !== data.expectedTotalCents) {
        throw new BookingError(
          409,
          'QUOTE_CHANGED',
          'The quote has changed. Refresh the page and review the new price.',
        )
      }

      const lock = await tx.blockedDate.create({
        data: {
          serviceId: data.serviceId,
          date: eventDate,
          reason: 'BOOKED',
        },
      })

      const booking = await tx.booking.create({
        data: {
          bookingCode,
          userId,
          serviceId: data.serviceId,
          packageId: data.packageId,
          municipalityRateId: data.municipalityRateId,
          eventDate,
          startTime: data.startTime,
          endTime: data.endTime,
          venueAddress: data.venueAddress,
          eventDescription: data.eventDescription,
          latitude,
          longitude,
          termsAccepted: true,
          status: 'PENDING',
          ...quote,
        },
      })

      await tx.blockedDate.update({
        where: { id: lock.id },
        data: { bookingId: booking.id },
      })

      const payment = await tx.payment.create({
        data: {
          bookingId: booking.id,
          gcashNumber: data.mockGcashNumber,
          amountPaid: quote.downpaymentAmount,
          status: 'DOWNPAYMENT_PAID',
          receiptReference: `DEMO-${requestKey}`,
          paidAt: new Date(),
        },
      })

      return receiptFor(booking, payment)
    })

    return res.status(201).json({ receipt })
  } catch (error) {
    if (error.code === 'P2002') {
      try {
        const saved = await findReceipt()
        if (saved) return res.json({ receipt: saved })
      } catch (retryError) {
        return sendBookingError(retryError, res)
      }

      return res.status(409).json({
        code: 'DATE_UNAVAILABLE',
        message: 'That provider is already booked or blocked for this date. Choose another date.',
      })
    }

    return sendBookingError(error, res)
  }
}

const bookingIdParam = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(id)

const bookingReadFields = {
  id: true,
  bookingCode: true,
  status: true,
  eventDate: true,
  startTime: true,
  endTime: true,
  venueAddress: true,
  eventDescription: true,
  updatedAt: true,
  rentalFee: true,
  deliveryFee: true,
  taxAmount: true,
  totalAmount: true,
  service: { select: { name: true } },
  package: { select: { name: true } },
  municipalityRate: { select: { municipality: true } },
  payment: {
    select: {
      receiptReference: true,
      status: true,
      amountPaid: true,
      paidAt: true,
    },
  },
}

function bookingView(booking) {
  return {
    id: booking.id,
    bookingCode: booking.bookingCode,
    status: booking.status,
    serviceName: booking.service.name,
    packageName: booking.package.name,
    eventDate: booking.eventDate.toISOString().slice(0, 10),
    startTime: booking.startTime,
    endTime: booking.endTime,
    venueAddress: booking.venueAddress,
    eventDescription: booking.eventDescription,
    updatedAt: booking.updatedAt.toISOString(),
    municipality: booking.municipalityRate.municipality,
    rentalCents: cents(booking.rentalFee),
    deliveryCents: cents(booking.deliveryFee),
    taxCents: cents(booking.taxAmount),
    totalCents: cents(booking.totalAmount),
    receipt: booking.payment?.paidAt
      ? receiptFor(booking, booking.payment)
      : null,
  }
}

function bookingAccess(user) {
  return user.role === 'ADMIN' ? {} : { userId: user.id }
}

const bookingListInput = z.object({
  cursor: bookingIdParam.optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED']).optional(),
  serviceId: bookingIdParam.optional(),
  search: z.string().trim().max(120).optional(),
})

export async function listBookings(req, res) {
  const input = bookingListInput.safeParse(req.query)

  if (!input.success) {
    return res.status(400).json({ message: 'Invalid booking filters.' })
  }

  const { cursor, status, serviceId, search } = input.data
  const isAdmin = req.user.role === 'ADMIN'
  const pageSize = 20

  const rows = await prisma.booking.findMany({
    where: {
      ...bookingAccess(req.user),
      ...(cursor ? { id: { lt: cursor } } : {}),
      ...(status ? { status } : {}),
      ...(serviceId ? { serviceId } : {}),
      ...(search ? {
        OR: [
          { bookingCode: { contains: search, mode: 'insensitive' } },
          { venueAddress: { contains: search, mode: 'insensitive' } },
          { user: { fullName: { contains: search, mode: 'insensitive' } } },
        ],
      } : {}),
    },
    orderBy: { id: 'desc' },
    take: pageSize + 1,
    select: {
      ...bookingReadFields,
      ...(isAdmin ? {
        user: { select: { fullName: true } },
      } : {
        review: {
          select: {
            id: true,
            rating: true,
            comment: true,
            isAnonymous: true,
            imageUrls: true,
          },
        },
      }),
    },
  })

  const page = rows.slice(0, pageSize)

  res.json({
    bookings: page.map((booking) => ({
      ...bookingView(booking),
      ...(booking.user ? { customerName: booking.user.fullName } : {}),
      ...(isAdmin ? {} : { review: booking.review ?? null }),
    })),
    nextCursor: rows.length > pageSize ? page.at(-1).id : null,
  })
}

export async function getBooking(req, res) {
  const input = bookingIdParam.safeParse(req.params.id)

  if (!input.success) {
    return res.status(400).json({ message: 'Invalid booking ID.' })
  }

  const booking = await prisma.booking.findFirst({
    where: { id: input.data, ...bookingAccess(req.user) },
    select: bookingReadFields,
  })

  if (!booking) {
    return res.status(404).json({ message: 'Booking not found.' })
  }

  res.json({ booking: bookingView(booking) })
}   

async function transitionBooking(req, res, fromStatuses, nextStatus) {
  const input = bookingIdParam.safeParse(req.params.id)

  if (!input.success) {
    return res.status(400).json({ message: 'Invalid booking ID.' })
  }

  const id = input.data
  const where = { id, ...bookingAccess(req.user) }

  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.booking.updateMany({
      where: { ...where, status: { in: fromStatuses } },
      data: { status: nextStatus },
    })

    if (changed.count !== 1) {
      const current = await tx.booking.findFirst({
        where,
        select: { status: true },
      })

      if (!current) {
        return { httpStatus: 404, body: { message: 'Booking not found.' } }
      }

      if (current.status !== nextStatus) {
        return {
          httpStatus: 409,
          body: {
            message: `A ${current.status.toLowerCase()} booking cannot be changed to ${nextStatus.toLowerCase()}.`,
          },
        }
      }

      return { httpStatus: 200, body: { id, status: current.status } }
    }

    if (nextStatus === 'CANCELLED') {
      await tx.payment.updateMany({
        where: { bookingId: id, status: 'DOWNPAYMENT_PAID' },
        data: { status: 'FORFEITED' },
      })

      await tx.blockedDate.deleteMany({
        where: { bookingId: id, reason: 'BOOKED' },
      })
    }

    return { httpStatus: 200, body: { id, status: nextStatus } }
  })

  res.status(result.httpStatus).json(result.body)
}

export function confirmBooking(req, res) {
  return transitionBooking(req, res, ['PENDING'], 'CONFIRMED')
}

export function completeBooking(req, res) {
  return transitionBooking(req, res, ['CONFIRMED'], 'COMPLETED')
}

export function cancelBooking(req, res) {
  return transitionBooking(req, res, ['PENDING', 'CONFIRMED'], 'CANCELLED')
}
const bookingEditInput = z.strictObject({
  expectedUpdatedAt: z.iso.datetime(),
  eventDate: z.iso.date().optional(),
  startTime: time.optional(),
  endTime: time.optional(),
  eventDescription: z.string().trim().max(2000).optional(),
}).refine(
  ({ expectedUpdatedAt: _version, ...changes }) => Object.keys(changes).length > 0,
  'Provide at least one booking detail to update.',
)

export async function editBooking(req, res) {
  const bookingId = bookingIdParam.safeParse(req.params.id)
  const input = bookingEditInput.safeParse(req.body)

  if (!bookingId.success || !input.success) {
    return res.status(400).json({
      message: 'Check the booking date, times, and event description.',
    })
  }

  const where = { id: bookingId.data, userId: req.user.id }
  const data = input.data

  try {
    const saved = await prisma.$transaction(async (tx) => {
      const current = await tx.booking.findFirst({
        where,
        select: {
          id: true,
          status: true,
          eventDate: true,
          startTime: true,
          endTime: true,
          serviceId: true,
          updatedAt: true,
          service: { select: { isActive: true } },
        },
      })

      if (!current) {
        throw new BookingError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (!['PENDING', 'CONFIRMED'].includes(current.status)) {
        throw new BookingError(
          409,
          'BOOKING_CLOSED',
          'Only pending or confirmed bookings can be edited.',
        )
      }

      if (current.updatedAt.getTime() !== Date.parse(data.expectedUpdatedAt)) {
        throw new BookingError(
          409,
          'BOOKING_CHANGED',
          'The booking changed. Refresh the page before editing again.',
        )
      }

      const originalDate = current.eventDate.toISOString().slice(0, 10)
      const nextDate = data.eventDate ?? originalDate
      const dateChanged = nextDate !== originalDate
      const startTime = data.startTime ?? current.startTime
      const endTime = data.endTime ?? current.endTime

      if (endTime <= startTime) {
        throw new BookingError(
          400,
          'INVALID_TIME',
          'End time must be later than start time.',
        )
      }

      if (dateChanged && nextDate < manilaDate.format(new Date())) {
        throw new BookingError(
          400,
          'PAST_DATE',
          'Choose today or a future date in Philippine time.',
        )
      }

      if (dateChanged && !current.service.isActive) {
        throw new BookingError(
          409,
          'SERVICE_UNAVAILABLE',
          'This provider is currently unavailable for rescheduling.',
        )
      }

      const eventDate = new Date(`${nextDate}T00:00:00.000Z`)

      const changed = await tx.booking.updateMany({
        where: {
          ...where,
          status: current.status,
          updatedAt: current.updatedAt,
        },
        data: {
          eventDate,
          startTime,
          endTime,
          ...(data.eventDescription === undefined ? {} : {
            eventDescription: data.eventDescription,
          }),
          updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1)),
        },
      })

      if (changed.count !== 1) {
        throw new BookingError(
          409,
          'BOOKING_CHANGED',
          'The booking changed. Refresh the page before editing again.',
        )
      }

      if (dateChanged) {
        const moved = await tx.blockedDate.updateMany({
          where: {
            bookingId: current.id,
            serviceId: current.serviceId,
            date: current.eventDate,
            reason: 'BOOKED',
          },
          data: { date: eventDate },
        })

        if (moved.count !== 1) {
          throw new BookingError(
            409,
            'LOCK_MISSING',
            'The original reservation lock could not be verified.',
          )
        }
      }

      return tx.booking.findUniqueOrThrow({
        where: { id: current.id },
        select: bookingReadFields,
      })
    })

    return res.json({ booking: bookingView(saved) })
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        code: 'DATE_UNAVAILABLE',
        message: 'That date is booked or blocked for this provider. Your original date is still reserved.',
      })
    }

    return sendBookingError(error, res)
  }
}