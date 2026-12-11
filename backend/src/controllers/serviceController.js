import { prisma } from '../config/prisma.js'

export async function listServices(_req, res) {
  const services = await prisma.service.findMany({
    where: { isActive: true },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      sector: true,
      name: true,
      description: true,
      packages: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          price: true,
          details: true,
          imageUrl: true,
        },
      },
    },
  })

  res.json({
    services: services.map((service) => ({
      ...service,
      packages: service.packages.map((item) => ({
        ...item,
        price: item.price.toFixed(2),
      })),
    })),
  })
}