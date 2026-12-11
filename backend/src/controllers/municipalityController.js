import { prisma } from '../config/prisma.js'

export async function listMunicipalities(_req, res) {
  const rates = await prisma.municipalityRate.findMany({
    where: { isSupported: true },
    orderBy: { municipality: 'asc' },
    select: {
      id: true,
      municipality: true,
      deliveryFee: true,
    },
  })

  res.json({
    municipalities: rates.map((rate) => ({
      ...rate,
      deliveryFee: rate.deliveryFee.toFixed(2),
    })),
  })
}