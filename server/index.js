import { createApp } from './app.js'
import { MusicAssistant } from './music.js'
import { readFileSync } from 'node:fs'
const {
  HOST = '127.0.0.1',
  PORT = '3210',
  MA_URL,
  MA_TOKEN,
  MA_TOKEN_FILE,
  MA_WEB_URL,
  DATA_DIR,
  PUBLIC_ORIGIN,
} = process.env
if (MA_WEB_URL) {
  const address = new URL(MA_WEB_URL)
  if (
    !['http:', 'https:'].includes(address.protocol) ||
    address.username ||
    address.password ||
    address.search ||
    address.hash
  )
    throw new Error(
      'MA_WEB_URL muss eine HTTP(S)-Adresse ohne Zugangsdaten sein.',
    )
}
const token =
  MA_TOKEN ||
  (MA_TOKEN_FILE ? readFileSync(MA_TOKEN_FILE, 'utf8').trim() : undefined)
const engine = MA_URL && token ? new MusicAssistant(MA_URL, token) : undefined
createApp({
  engine,
  dir: DATA_DIR,
  origin: PUBLIC_ORIGIN,
  webUrl: MA_WEB_URL,
}).listen(Number(PORT), HOST, () => {
  console.log(
    'Smart Streamer · ' +
      (engine ? 'Music Assistant' : 'Einrichtung erforderlich') +
      ' · http://' +
      HOST +
      ':' +
      PORT,
  )
})
