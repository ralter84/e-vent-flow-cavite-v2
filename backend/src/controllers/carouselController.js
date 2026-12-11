import { z } from 'zod'
import { prisma } from '../config/prisma.js'

const idInput = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().max(2_147_483_647))

const imageUrl = z.string().trim().max(2048).pipe(z.union([
  z.url({ protocol: /^https$/ }),
  z.string().regex(
    /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i,
  ),
]))

const slideInput = z.strictObject({
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().min(1).max(500),
  imageUrl,
  sortOrder: z.number().int().min(-2_147_483_648).max(2_147_483_647).optional(),
})

const slidePatch = slideInput.partial().refine(
  (data) => Object.keys(data).length > 0,
  'Supply at least one slide field to update.',
)

export async function listCarouselSlides(_req, res) {
  const slides = await prisma.carouselSlide.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      description: true,
      imageUrl: true,
      sortOrder: true,
    },
  })

  res.json({ slides })
}

export async function createCarouselSlide(req, res) {
  const data = slideInput.parse(req.body)
  const slide = await prisma.carouselSlide.create({ data })

  res.status(201).json({ slide })
}

export async function updateCarouselSlide(req, res) {
  const id = idInput.parse(req.params.id)
  const data = slidePatch.parse(req.body)
  const slide = await prisma.carouselSlide.update({ where: { id }, data })

  res.json({ slide })
}

export async function deleteCarouselSlide(req, res) {
  const id = idInput.parse(req.params.id)
  await prisma.carouselSlide.delete({ where: { id } })

  res.status(204).end()
}