import 'dotenv/config'
import argon2 from 'argon2'
import { z } from 'zod'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  }),
})

const services = [
  {
    sector: 'PROJECTOR_RENTAL_CAVITE',
    name: 'Projector Rental Cavite',
    description: 'Rental Projector · 4K projectors and event screens.',
  },
  {
    sector: 'SNOOPDOUGH_RENTAL_CART',
    name: 'SnoopDough Rental Cart',
    description: 'Snoop Dough · Pandesal snack carts for events.',
    initialPackage: {
      name: 'Package 2',
      price: '3999.00',
      details: '100 pieces of assorted pandesal flavors.',
    },
  },
  {
    sector: 'SUNDAY_COLOR_STUDIO',
    name: 'Sunday Color Studio',
    description: 'Golden Hour · Event photography and cinematography.',
    initialPackage: {
      name: 'Package 1',
      price: '3500.00',
      details: 'Golden Hour event photography and cinematography package.',
    },
  },
]

const rates = [
  { municipality: 'General Mariano Alvarez', deliveryFee: '1008.00' },
  { municipality: 'Amadeo', deliveryFee: '1010.00' },
  { municipality: 'Tanza', deliveryFee: '300.00' },
]
  const initialSlides = [
  {
    title: '3-Way Variant Booking\nfor Your Perfect Event!',
    description:
      'Book photography, food carts, and projector rentals across Cavite on one platform.',
    imageUrl: '/reception.webp',
    sortOrder: 10,
  },
  {
    title: 'Fresh Pandesal\nfor Your Celebration',
    description:
      'Bring an event snack cart to your celebration with Snoop Dough.',
    imageUrl: '/cart.webp',
    sortOrder: 20,
  },
  {
    title: 'Bring Your Event\nto the Big Screen',
    description: 'Explore 4K projector rentals and 9 × 12 ft screens.',
    imageUrl: '/projector.webp',
    sortOrder: 30,
  },
]
async function getAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
  const phoneNumber = process.env.SEED_ADMIN_PHONE?.trim()
  const password = process.env.SEED_ADMIN_PASSWORD

  if (!email && !phoneNumber && !password) return null

  const validEmail = z.email().safeParse(email).success
  const validPhone = /^(09|\+639)\d{9}$/.test(phoneNumber ?? '')

  if (!validEmail || !validPhone) {
    throw new Error('Enter a valid admin email and Philippine mobile number.')
  }

  if (!password || password.length < 15 || password.length > 128) {
    throw new Error('Choose an admin password of 15 to 128 characters.')
  }

  return {
    email,
    phoneNumber,
    fullName: process.env.SEED_ADMIN_NAME?.trim() || 'E-Vent Flow Admin',
    role: 'ADMIN',
    passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
  }
}

async function seed() {
  const admin = await getAdmin()

  const result = await db.$transaction(async (tx) => {
    // Run one seed at a time so simultaneous runs cannot duplicate packages.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(741025)::text AS lock`

    for (const { initialPackage, ...service } of services) {
      const { id } = await tx.service.upsert({
        where: { sector: service.sector },
        create: service,
        update: {},
        select: { id: true },
      })

      if (initialPackage) {
        const existing = await tx.servicePackage.findFirst({
          where: { serviceId: id, name: initialPackage.name },
          select: { id: true },
        })

        if (!existing) {
          await tx.servicePackage.create({
            data: { ...initialPackage, serviceId: id },
          })
        }
      }
    }

    for (const rate of rates) {
      await tx.municipalityRate.upsert({
        where: { municipality: rate.municipality },
        create: rate,
        update: {},
      })
    }

    const slideCount = await tx.carouselSlide.count()

    if (slideCount === 0) {
      await tx.carouselSlide.createMany({ data: initialSlides })
    }

    if (!admin) return 'Admin account skipped.'

    const existingAdmin = await tx.user.findUnique({
      where: { email: admin.email },
      select: { role: true },
    })

    if (existingAdmin?.role === 'ADMIN') {
      return 'Admin account already exists.'
    }

    if (existingAdmin) {
      throw new Error(
        'That email belongs to a customer. Choose a different admin email.',
      )
    }

    await tx.user.create({ data: admin })
    return 'Admin account created.'
 }, { maxWait: 20_000, timeout: 15_000 })

  console.log('Seed complete: 3 services, 2 sample packages, and 3 sample delivery rates.')
  console.log(result)
}

try {
  await seed()
} catch (error) {
  console.error('Seed failed:', error.message)
  process.exitCode = 1
} finally {
  await db.$disconnect()
}