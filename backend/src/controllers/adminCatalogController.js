import { z } from 'zod'
import { prisma } from '../config/prisma.js'

const idInput = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().max(2_147_483_647))

const moneyInput = z.union([
  z.string().trim(),
  z.number().transform(String),
]).pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/))

const serviceInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
  isActive: z.boolean(),
})

const packageInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  price: moneyInput,
  details: z.string().trim().min(1).max(2000),
  imageUrl: z.url({ protocol: /^https?$/ }).max(2048).nullable().optional(),
})

const municipalityInput = z.strictObject({
  municipality: z.string().trim().min(1).max(120),
  deliveryFee: moneyInput,
  isSupported: z.boolean().optional(),
})

function patchInput(schema) {
  return schema.partial().refine(
    (value) => Object.keys(value).length > 0,
    'Supply at least one field to update.',
  )
}

function formatPackage(item) {
  return { ...item, price: item.price.toFixed(2) }
}

function formatRate(item) {
  return { ...item, deliveryFee: item.deliveryFee.toFixed(2) }
}

export async function listAdminCatalog(_req, res) {
  const [services, municipalities] = await Promise.all([
    prisma.service.findMany({
      orderBy: { id: 'asc' },
      include: { packages: { orderBy: { id: 'asc' } } },
    }),
    prisma.municipalityRate.findMany({
      orderBy: { municipality: 'asc' },
    }),
  ])

  res.json({
    services: services.map((service) => ({
      ...service,
      packages: service.packages.map(formatPackage),
    })),
    municipalities: municipalities.map(formatRate),
  })
}

export async function updateService(req, res) {
  const id = idInput.parse(req.params.id)
  const data = patchInput(serviceInput).parse(req.body)

  const service = await prisma.service.update({ where: { id }, data })
  res.json({ service })
}

export async function deactivateService(req, res) {
  const id = idInput.parse(req.params.id)

  const service = await prisma.service.update({
    where: { id },
    data: { isActive: false },
  })

  res.json({ service })
}

export async function createPackage(req, res) {
  const serviceId = idInput.parse(req.params.serviceId)
  const data = packageInput.parse(req.body)

  const item = await prisma.servicePackage.create({
    data: {
      ...data,
      service: { connect: { id: serviceId } },
    },
  })

  res.status(201).json({ package: formatPackage(item) })
}

export async function updatePackage(req, res) {
  const id = idInput.parse(req.params.id)
  const data = patchInput(packageInput).parse(req.body)

  const item = await prisma.servicePackage.update({ where: { id }, data })
  res.json({ package: formatPackage(item) })
}

export async function deletePackage(req, res) {
  const id = idInput.parse(req.params.id)

  try {
    await prisma.servicePackage.delete({ where: { id } })
  } catch (error) {
    if (error.code !== 'P2003') throw error

    return res.status(409).json({
      message: 'This package is linked to a booking and cannot be deleted.',
    })
  }

  res.status(204).end()
}

export async function createMunicipalityRate(req, res) {
  const data = municipalityInput.parse(req.body)
  const rate = await prisma.municipalityRate.create({ data })

  res.status(201).json({ rate: formatRate(rate) })
}

export async function updateMunicipalityRate(req, res) {
  const id = idInput.parse(req.params.id)
  const data = patchInput(municipalityInput).parse(req.body)

  const rate = await prisma.municipalityRate.update({ where: { id }, data })
  res.json({ rate: formatRate(rate) })
}

export function handleCatalogError(error, _req, res, next) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({
      message: 'Check the catalog fields.',
      fields: error.issues.map(({ path, message }) => ({
        field: path.join('.'),
        message,
      })),
    })
  }

  if (error.code === 'P2025') {
    return res.status(404).json({ message: 'Catalog record not found.' })
  }

  if (error.code === 'P2002') {
    return res.status(409).json({
      message: 'A catalog record with that value already exists.',
    })
  }

  next(error)
}