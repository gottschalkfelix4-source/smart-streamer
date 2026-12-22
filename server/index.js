import { createApp } from './app.js'
import { MusicAssistant } from './music.js'
const {
  HOST = '127.0.0.1',
  PORT = '3210',
  MA_URL,
  MA_TOKEN,
  DATA_DIR,
  PUBLIC_ORIGIN,
} = process.env
if (MA_TOKEN && !MA_URL) throw new Error('MA_URL fehlt.')
const engine = MA_URL ? new MusicAssistant(MA_URL, MA_TOKEN) : undefined
createApp({ engine, dir: DATA_DIR, origin: PUBLIC_ORIGIN }).listen(
  Number(PORT),
  HOST,
  () => {
    console.log(
      'Smart Streamer · ' +
        (engine ? 'Music Assistant' : 'Demo ohne Audio') +
        ' · http://' +
        HOST +
        ':' +
        PORT,
    )
  },
)
