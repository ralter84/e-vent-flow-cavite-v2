import app from './app.js'
import { attachChatSocket } from './middleware/chatSocket.js'

const httpServer = app.listen(4000, '127.0.0.1', () => {
  console.log('E-Vent Flow API running at http://127.0.0.1:4000')
})

attachChatSocket(httpServer)