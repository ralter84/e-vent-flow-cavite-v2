import { z } from 'zod'
import { prisma } from '../config/prisma.js'

const availabilityInput = z.object({
  serviceId: z.string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(2_147_483_647)),
  year: z.string().regex(/^[1-9]\d{3}$/).transform(Number),
  month: z.string().regex(/^(0?[1-9]|1[0-2])$/).transform(Number),
})

export async function listAvailability(req, res) {
  const input = availabilityInput.safeParse(req.query)

  if (!input.success) {
    return res.status(400).json({
      message: 'Provide a valid serviceId, year, and month from 1 to 12.',
    })
  }

  const { serviceId, year, month } = input.data
  const start = new Date(Date.UTC(year, month - 1, 1))
  const end = new Date(Date.UTC(year, month, 1))

  const service = await prisma.service.findFirst({
    where: { id: serviceId, isActive: true },
    select: {
      blockedDates: {
        where: { date: { gte: start, lt: end } },
        orderBy: { date: 'asc' },
        select: { date: true, reason: true },
      },
    },
  })

  if (!service) {
    return res.status(404).json({
      message: 'This service is currently unavailable.',
    })
  }

  res.json({
    dates: service.blockedDates.map(({ date, reason }) => ({
      date: date.toISOString().slice(0, 10),
      status: reason === 'BOOKED' ? 'BOOKED' : 'BLOCKED',
    })),
  })
}

const calendarId = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().max(2_147_483_647))

const blockInput = z.strictObject({
  serviceId: z.number().int().positive().max(2_147_483_647),
  date: z.iso.date(),
})

const philippineDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const manualBlock = {
  reason: 'ADMIN_BLOCKED',
  bookingId: null,
}

function blockResponse(block) {
  return {
    id: block.id,
    serviceId: block.serviceId,
    date: block.date.toISOString().slice(0, 10),
  }
}

export async function listManualBlocks(req, res) {
  const serviceId = calendarId.safeParse(req.query.serviceId)

  if (!serviceId.success) {
    return res.status(400).json({ message: 'Provide a valid serviceId.' })
  }

  const blocks = await prisma.blockedDate.findMany({
    where: { ...manualBlock, serviceId: serviceId.data },
    orderBy: { date: 'asc' },
    select: { id: true, serviceId: true, date: true },
  })

  res.json({ blocks: blocks.map(blockResponse) })
}

export async function blockDate(req, res) {
  const input = blockInput.safeParse(req.body)

  if (!input.success) {
    return res.status(400).json({
      message: 'Choose a service and enter a valid date.',
    })
  }

  const { serviceId, date } = input.data

  if (date < philippineDate.format(new Date())) {
    return res.status(400).json({
      message: 'Choose today or a future date in Philippine time.',
    })
  }

  try {
    const block = await prisma.blockedDate.create({
      data: {
        date: new Date(`${date}T00:00:00.000Z`),
        reason: 'ADMIN_BLOCKED',
        service: { connect: { id: serviceId } },
      },
    })

    return res.status(201).json({ block: blockResponse(block) })
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        message: 'That date is already booked or blocked for this service.',
      })
    }

    if (error.code === 'P2025') {
      return res.status(404).json({ message: 'Service not found.' })
    }

    throw error
  }
}

export async function unblockDate(req, res) {
  const id = calendarId.safeParse(req.params.id)

  if (!id.success) {
    return res.status(400).json({ message: 'Provide a valid block ID.' })
  }

  const removed = await prisma.blockedDate.deleteMany({
    where: { ...manualBlock, id: id.data },
  })

  if (removed.count === 0) {
    return res.status(404).json({
      message: 'This manual block could not be found. Booking locks stay in place.',
    })
  }

  res.status(204).end()
}
