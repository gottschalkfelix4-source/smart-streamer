import express from 'express'
import { z } from 'zod'
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { join } from 'node:path'
import { installPairing } from './pairing.js'
import { Problem, matches, sources } from './music.js'

const id = z.string().min(1).max(256)
const name = z.string().trim().min(1).max(50)
const list = z
  .array(id)
  .max(128)
  .refine((a) => a.length === new Set(a).size)
const fields = { id: id.optional(), name }
const layout = z.discriminatedUnion('type', [
  z.object({ type: z.literal('room'), ...fields, speakers: list }),
  z.object({ type: z.literal('group'), ...fields, rooms: list.min(2) }),
  z.object({ type: z.literal('delete'), id }),
])
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), target: id, item: id }),
  z.object({
    action: z.literal('volume'),
    target: id,
    speaker: id.optional(),
    value: z.int().min(0).max(100),
  }),
  z.object({
    action: z.literal('seek'),
    target: id,
    value: z.int().min(0).max(86400),
  }),
  z.object({
    action: z.enum(['play', 'pause', 'next', 'previous']),
    target: id,
  }),
])
function ensure(ok, message, status = 409) {
  if (!ok) throw new Problem(message, status)
}
function saveLayout(db, change, players) {
  const { type, id: current } = change
  const room = db.rooms.find((r) => r.id === current)
  const group = db.groups.find((g) => g.id === current)
  if (type === 'delete') {
    ensure(room || group, 'Eintrag bereits gelöscht.')
    ensure(
      !db.groups.some((g) => g.rooms.includes(current)),
      'Bitte zuerst den Raum aus den Gruppen entfernen.',
    )
    db.rooms = db.rooms.filter((r) => r !== room)
    db.groups = db.groups.filter((g) => g !== group)
    return
  }
  const { name, ...rest } = change
  ensure(
    ![...db.rooms, ...db.groups].some(
      (r) => r.id !== current && r.name.toLowerCase() === name.toLowerCase(),
    ),
    'Der Name ist bereits vergeben.',
  )
  const record = type === 'room' ? room : group
  ensure(!current || record, 'Eintrag nicht mehr verfügbar.')
  if (type === 'room') {
    for (const speaker of rest.speakers) {
      ensure(
        players.some((p) => p.id === speaker) ||
          room?.speakers.includes(speaker),
        'Unbekannter Lautsprecher.',
      )
      ensure(
        !db.rooms.some((r) => r !== room && r.speakers.includes(speaker)),
        'Lautsprecher ist bereits einem Raum zugeordnet.',
      )
    }
  } else
    ensure(
      rest.rooms.every((k) => db.rooms.some((r) => r.id === k)),
      'Raum nicht gefunden.',
    )
  const data = {
    name,
    id: current || crypto.randomUUID(),
    ...(type === 'room' ? { speakers: rest.speakers } : { rooms: rest.rooms }),
  }
  if (record) Object.assign(record, data)
  else db[type + 's'].push(data)
}
export function targets(db, players) {
  const rooms = db.rooms
  const groups = db.groups.map((g) => ({
    ...g,
    speakers: g.rooms.flatMap((k) => rooms.find((r) => r.id === k).speakers),
  }))
  const solo = players
    .filter((p) => !rooms.some((r) => r.speakers.includes(p.id)))
    .map((p) => ({ id: 'solo-' + p.id, name: p.name, speakers: [p.id] }))
  const configured = [...rooms, ...groups, ...solo]
  // A layout edit never changes playback. Keep orphaned sessions controllable.
  const sessions = players
    .filter(
      (p) =>
        !p.leader &&
        p.item &&
        !configured.some(
          (t) => t.speakers[0] === p.id && matches(players, t.speakers),
        ),
    )
    .map((p) => ({
      id: 'session-' + p.id,
      name: 'Aktiv · ' + p.name,
      session: true,
      speakers: [p.id, ...p.members],
    }))
    .filter((t) => matches(players, t.speakers))
  return [...configured, ...sessions]
}
function visible({ uri, ...item }) {
  return item
}
export function createApp({ engine, dir = 'data', origin, webUrl } = {}) {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'home.json')
  let db = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {
        rooms: [],
        groups: [],
        favorites: [],
        recent: [],
        last: {},
        catalog: [],
      }
  const cache = new Map()
  function lookup(id) {
    const item = cache.get(id) || db.catalog.find((i) => i.id === id)
    ensure(item, 'Titel nicht mehr im Speicher. Bitte erneut suchen.', 404)
    return item
  }
  function change(update) {
    const next = structuredClone(db)
    update(next)
    const keys = new Set([
      ...next.favorites,
      ...next.recent,
      ...Object.values(next.last),
    ])
    next.catalog = Array.from(keys, lookup)
    writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 })
    renameSync(file + '.tmp', file)
    db = next
  }
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    res.set('Referrer-Policy', 'no-referrer')
    if (req.path.startsWith('/api/')) {
      res.set('Cache-Control', 'no-store')
      const expected = origin || req.protocol + '://' + req.get('host')
      if (
        req.get('sec-fetch-site') === 'cross-site' ||
        (req.get('origin') && req.get('origin') !== expected) ||
        (req.method !== 'GET' &&
          (!req.is('application/json') || req.get('x-streamer') !== '1'))
      )
        return res
          .status(403)
          .json({ error: 'Zugriff verweigert. Adresse prüfen.' })
    }
    next()
  })
  app.use(express.json({ limit: '16kb' }))
  app.get('/api/state', async (req, res) => {
    let players = [],
      providers = [],
      connection = engine ? 'online' : 'setup',
      message = ''
    if (engine) {
      try {
        ;[players, providers] = await Promise.all([
          engine.players(),
          engine.providers(),
        ])
      } catch (error) {
        connection = 'offline'
        message =
          error instanceof Problem
            ? error.message
            : 'Music Assistant ist nicht erreichbar. Prüfe Netzwerk und Server.'
      }
    }
    const output = players.map((p) => {
      let item = p.item
      if (item) {
        const prev = db.catalog.find((i) => i.id === db.last[p.leader || p.id])
        const match =
          db.catalog.find(
            (i) =>
              (item.id && i.id === item.id) || (item.uri && item.uri === i.uri),
          ) ||
          (prev && (item.title === prev.title || prev.kind === 'Radio')
            ? prev
            : null)
        item = visible({
          ...match,
          ...item,
          artist: item.artist || match?.artist,
          image: item.image || match?.image,
        })
      }
      return { ...p, item }
    })
    res.json({
      connection,
      message,
      airplay: providers.includes('airplay'),
      serverLink: webUrl || null,
      onboarded: db.onboarded ?? db.rooms.length > 0,
      players: output,
      providers: [
        ...new Set([
          ...providers,
          ...(connection === 'online' ? ['radiode'] : []),
        ]),
      ].filter((s) => sources.includes(s)),
      rooms: db.rooms,
      groups: db.groups,
      targets: targets(db, players),
      recent: db.recent.map((k) => visible(lookup(k))),
      favorites: db.favorites.map((k) => visible(lookup(k))),
    })
  })
  app.use('/api', (req, res, next) => {
    if (!engine)
      return res
        .status(503)
        .json({ error: 'Bitte zuerst Music Assistant verbinden.' })
    next()
  })
  installPairing(app, engine)
  app.get('/api/search', async (req, res) => {
    const { source, q } = z
      .object({
        source: z.enum(sources),
        q: z.string().trim().min(1).max(120),
      })
      .parse(req.query)
    const results = await engine.search(source, q)
    for (const item of results) cache.set(item.id, item)
    while (cache.size > 1000) cache.delete(cache.keys().next().value)
    res.json(results.map(visible))
  })
  app.post('/api/favorite', (req, res) => {
    const { item, enabled } = z
      .object({ item: id, enabled: z.boolean() })
      .parse(req.body)
    change((d) => {
      d.favorites = d.favorites.filter((k) => k !== item)
      if (enabled) d.favorites.unshift(item)
    })
    res.json({ ok: true })
  })
  let busy = false
  const exclusive = (fn) => async (req, res) => {
    ensure(!busy, 'Eine Änderung läuft noch. Bitte kurz warten.')
    busy = true
    try {
      await fn(req.body)
      res.json({ ok: true })
    } finally {
      busy = false
    }
  }
  app.post(
    '/api/setup',
    exclusive(async (body) => {
      const { assignments, group } = z
        .object({
          assignments: z.array(z.object({ speaker: id, room: name })).max(128),
          group: name.optional(),
        })
        .parse(body)
      const players = await engine.players()
      change((d) => {
        const affected = new Set()
        for (const { speaker, room } of assignments) {
          const player = players.find((p) => p.id === speaker)
          ensure(
            player?.available,
            'Ein ausgewählter Lautsprecher ist nicht mehr verfügbar.',
          )
          ensure(
            !d.rooms.some((r) => r.speakers.includes(speaker)),
            'Ein Gerät wurde bereits zugewiesen. Bitte Auswahl aktualisieren.',
          )
          const found = d.rooms.find(
            (r) => r.name.toLowerCase() === room.toLowerCase(),
          )
          saveLayout(
            d,
            {
              type: 'room',
              id: found?.id,
              name: found?.name || room,
              speakers: [...(found?.speakers || []), speaker],
            },
            players,
          )
          affected.add((found || d.rooms.at(-1)).id)
        }
        if (group) {
          ensure(
            affected.size >= 2,
            'Eine Gruppe braucht mindestens zwei Räume.',
          )
          saveLayout(
            d,
            { type: 'group', name: group, rooms: [...affected] },
            players,
          )
        }
        ensure(
          d.rooms.some((r) => r.speakers.length),
          'Bitte mindestens einen Lautsprecher zuordnen.',
        )
        d.onboarded = true
      })
    }),
  )
  app.post(
    '/api/layout',
    exclusive(async (body) => {
      const data = layout.parse(body)
      const players = await engine.players()
      change((d) => saveLayout(d, data, players))
    }),
  )
  app.post(
    '/api/control',
    exclusive(async (body) => {
      const cmd = action.parse(body)
      const players = await engine.players()
      const target = targets(db, players).find((t) => t.id === cmd.target)
      ensure(
        target?.speakers.length &&
          !target.rooms?.some(
            (k) => !db.rooms.find((r) => r.id === k).speakers.length,
          ),
        'Bitte jedem Raum einen Lautsprecher zuweisen.',
      )
      if (cmd.speaker)
        ensure(
          target.speakers.includes(cmd.speaker),
          'Der Lautsprecher gehört nicht zur Ausgabe.',
        )
      const ids = cmd.speaker ? [cmd.speaker] : target.speakers
      ensure(
        ids.every((k) => players.some((p) => p.id === k && p.available)),
        'Mindestens ein Lautsprecher ist offline.',
      )
      if (cmd.action === 'volume')
        ensure(
          ids.every((k) => players.find((p) => p.id === k).volume != null),
          'Mindestens ein Gerät hat keine regelbare Lautstärke.',
        )
      if (cmd.action === 'start') {
        const leader = players.find((p) => p.id === ids[0])
        if (Array.isArray(leader.compatible) && !matches(players, ids))
          ensure(
            ids.slice(1).every((id) => leader.compatible.includes(id)),
            'Diese Geräte können aktuell nicht synchron spielen. Bitte Ausgabeprotokolle prüfen.',
          )
        const item = lookup(cmd.item)
        await engine.play(ids, item, players)
        change((d) => {
          d.recent = [item.id, ...d.recent.filter((k) => k !== item.id)].slice(
            0,
            30,
          )
          d.last[ids[0]] = item.id
        })
      } else {
        ensure(
          cmd.action === 'volume' || matches(players, ids),
          'Die Gruppierung hat sich geändert. Bitte Musik für diese Ausgabe starten.',
        )
        await engine.control(ids, cmd.action, cmd.value)
      }
    }),
  )
  app.use(express.static('dist', { index: 'index.html', maxAge: 0 }))
  app.use((error, req, res, next) => {
    const invalid =
      error instanceof z.ZodError ||
      error.status === 400 ||
      error.status === 413
    res
      .status(error instanceof Problem ? error.status : invalid ? 400 : 502)
      .json({
        error:
          error instanceof Problem
            ? error.message
            : invalid
              ? 'Eingabe ungültig. Bitte Auswahl prüfen.'
              : 'Verbindung fehlgeschlagen. Bitte Musikserver, Zugang und Netzwerk prüfen.',
      })
    if (!invalid && !(error instanceof Problem))
      console.error(error.name, error.cause?.code || error.code)
  })
  return app
}
