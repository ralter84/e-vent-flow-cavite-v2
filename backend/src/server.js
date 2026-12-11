import { createServer } from 'node:http'
import app from './app.js'
import { attachChatSocket } from './middleware/chatSocket.js'

const port = Number(process.env.PORT || 4000)
const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'

const httpServer = createServer(app)
attachChatSocket(httpServer)

httpServer.listen(port, host, () => {
  console.log(`E-Vent Flow server listening on ${host}:${port}`)
})