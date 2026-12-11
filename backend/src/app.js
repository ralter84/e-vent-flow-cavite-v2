import express from 'express'
import cookieParser from 'cookie-parser'
import { prisma } from './config/prisma.js'
import routes from './routes/index.js'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = express()

app.disable('x-powered-by')
const parseJson = express.json({ limit: '16kb' })
const parseReviewJson = express.json({ limit: '80kb' })

app.use((req, res, next) => {
  const isReviewWrite =
    (req.method === 'POST' && /^\/api\/reviews\/?$/i.test(req.path)) ||
    (req.method === 'PATCH' && /^\/api\/reviews\/[^/]+\/?$/i.test(req.path))

  const parse = isReviewWrite ? parseReviewJson : parseJson
  return parse(req, res, next)
})
app.use(cookieParser())

app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

app.get('/api/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`
  res.json({ status: 'ok', database: 'connected' })
})

app.use('/api', routes)

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'API route not found.' })
})

if (process.env.NODE_ENV === 'production') {
  const frontendDist = fileURLToPath(
    new URL('../../frontend/dist/', import.meta.url),
  )

  app.use(express.static(frontendDist))

  app.get(/.*/, (req, res, next) => {
    const isSocketPath =
      req.path === '/socket.io' || req.path.startsWith('/socket.io/')

    if (isSocketPath || extname(req.path) || !req.accepts('html')) {
      return next()
    }

    return res.sendFile('index.html', { root: frontendDist })
  })
}

app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON request.' })
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large.' })
  }

  console.error(error.name, error.code ?? '')
  res.status(500).json({
    message: 'The server could not complete the request.',
  })
})

export default app