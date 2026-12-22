import test from 'node:test'
import { seed, Demo } from './fixture.js'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
import {
  MusicAssistant,
  normalize,
  radioSearch,
  matches,
} from '../server/music.js'

function temp() {
  mkdirSync('.check', { recursive: true })
  return mkdtempSync('.check/api-')
}
async function client(t, dir = temp(), engine) {
  if (engine === undefined) engine = seed(dir)
  const server = createApp({ engine, dir }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return async (path, body, status = 200, headers = {}) => {
    const res = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/' + path,
      body
        ? {
            headers: {
              'content-type': 'application/json',
              'x-streamer': '1',
              ...headers,
            },
            method: 'POST',
            body: JSON.stringify(body),
          }
        : {},
    )
    const data = await res.json()
    assert.equal(res.status, status, JSON.stringify(data).slice(0, 150))
    return data
  }
}
test('Rooms and favorites survive server restart, conflicting assignments are rejected', async (t) => {
  const dir = temp(),
    api = await client(t, dir)
  await api('layout', { type: 'room', name: 'Bad', speakers: ['a'] }, 409)
  await api('layout', { type: 'room', name: 'Bad', speakers: ['unknown'] }, 409)
  await api('layout', { type: 'room', name: 'Bad', speakers: [] })
  await api('layout', { type: 'delete', id: 'r0' }, 409)
  await api('layout', { type: 'group', name: 'Haus', rooms: ['r1', 'r1'] }, 400)
  await api('layout', { type: 'group', name: 'Haus', rooms: ['r2', 'r3'] })
  await api('favorite', { item: 'sun', enabled: true })
  const restart = await client(t, dir)
  const state = await restart('state')
  assert.equal(state.rooms.at(-1).name, 'Bad')
  assert.deepEqual(state.targets.at(-1).speakers, ['d', 'e'])
  assert.equal(state.favorites[0].id, 'sun')
  await restart('layout', { type: 'delete', id: state.rooms.at(-1).id })
  assert.equal((await restart('state')).rooms.length, 4)
})
test('Group playback, single-speaker volume, parallel rooms and splitting', async (t) => {
  const api = await client(t)
  const cmd = (target, action, extra = {}, status = 200) =>
    api('control', { target, action, ...extra }, status)
  await cmd('g0', 'start', { item: 'jazz' })
  await cmd('r2', 'start', { item: 'flow' })
  await cmd('g0', 'volume', { value: 17 })
  await cmd('g0', 'volume', { value: 8, speaker: 'b' })
  await cmd('g0', 'volume', { value: 35, speaker: 'd' }, 409)
  await cmd('g0', 'volume', { value: 500 }, 400)
  await cmd('r1', 'pause', {}, 409)
  let { players } = await api('state')
  assert.deepEqual(
    players.slice(0, 3).map((p) => p.volume),
    [17, 8, 17],
  )
  assert.ok(matches(players, ['a', 'b', 'c']))
  await cmd('r1', 'start', { item: 'coast' })
  players = (await api('state')).players
  assert.ok(matches(players, ['a', 'b']))
  assert.equal(players[0].item.id, 'jazz')
  assert.equal(players[2].item.id, 'coast')
  assert.equal(players[3].item.id, 'flow')
  await cmd('r2', 'seek', { value: 64 })
  await cmd('r2', 'pause')
  assert.ok((await api('state')).players[3].elapsed >= 64)
})
test('Edited layout preserves access to the existing playback session', async (t) => {
  const api = await client(t)
  await api('layout', {
    type: 'room',
    id: 'r0',
    name: 'Wohnzimmer',
    speakers: ['a'],
  })
  const session = (await api('state')).targets.find((t) => t.session)
  assert.deepEqual(session.speakers, ['a', 'b'])
  await api('control', { action: 'pause', target: session.id })
  assert.equal((await api('state')).players[0].playing, false)
})
test('Rejects foreign origins, arbitrary streams and unknown commands', async (t) => {
  const api = await client(t)
  await api('control', { action: 'pause', target: 'r0' }, 403, {
    origin: 'http://other.example',
  })
  await api(
    'control',
    { action: 'start', target: 'r0', item: 'http://localhost/private' },
    404,
  )
  await api('control', { action: 'reset', target: 'r0' }, 400)
  await api('favorite', { enabled: true, item: 'nope' }, 404)
  await api('search?source=unknown&q=Test', null, 400)
})
test('Music Assistant API contract, connected providers and group confirmation before play', async (t) => {
  const raw = [
    {
      player_id: 'P1',
      name: 'Sofa',
      provider: 'multi',
      protocols: [{ domain: 'airplay' }],
      volume_level: 22,
    },
    {
      player_id: 'P2',
      name: 'Küche',
      provider: 'airplay--123',
      volume_level: 36,
    },
    { player_id: 'P3', name: 'TV', provider: 'cast' },
  ]
  const calls = []
  const ma = new MusicAssistant(
    'http://ma:8095',
    'secret',
    async (url, opts) => {
      assert.equal(url.href, 'http://ma:8095/api')
      assert.equal(opts.headers.Authorization, 'Bearer secret')
      const { command, args } = JSON.parse(opts.body)
      calls.push({ command, args })
      if (command === 'providers')
        return Response.json([
          { domain: 'spotify' },
          { domain: 'tunein' },
          { domain: 'ytmusic' },
        ])
      if (command === 'players/all') return Response.json(raw)
      if (command === 'music/search') {
        const provider = args.providers[0]
        return Response.json({
          [provider === 'tunein' ? 'radio' : 'tracks']: [
            {
              name: 'Test',
              uri: provider + '://' + args.media_types[0] + '/abc',
            },
          ],
        })
      }
      if (command === 'players/cmd/set_members') {
        assert.deepEqual(args, {
          target_player: 'P1',
          player_ids_to_add: ['P2'],
          player_ids_to_remove: [],
        })
        raw[0].group_members = ['P1', 'P2']
        raw[1].synced_to = 'P1'
      }
      return Response.json(null)
    },
  )
  const api = await client(t, temp(), ma)
  let state = await api('state')
  assert.equal(state.players.length, 2)
  assert.equal(state.connection, 'online')
  assert.equal(state.providers.length, 4)
  await api('layout', { type: 'room', name: 'Alle', speakers: ['P1', 'P2'] })
  state = await api('state')
  const target = state.rooms[0].id
  for (const source of ['spotify', 'ytmusic', 'tunein']) {
    const [media] = await api('search?source=' + source + '&q=test')
    assert.equal(media.uri, undefined)
    await api('control', { action: 'start', target, item: media.id })
    assert.deepEqual(calls.at(-1), {
      command: 'player_queues/play_media',
      args: {
        queue_id: 'P1',
        media:
          source + '://' + (source === 'tunein' ? 'radio' : 'track') + '/abc',
        option: 'replace',
      },
    })
  }
  assert.equal(calls.filter((c) => c.command.endsWith('set_members')).length, 1)
  await api('control', { action: 'volume', target, value: 30, speaker: 'P2' })
  assert.deepEqual(calls.at(-1).args, { player_id: 'P2', volume_level: 30 })
  raw[1].available = false
  await api(
    'control',
    { action: 'start', target, item: state.recent[0]?.id || 'id' },
    409,
  )
  assert.equal(calls.at(-1).command, 'players/all')
})
test('Preserves external groups and refuses an unconfirmed partial link', async () => {
  const raw = [
    { player_id: 'aa', provider: 'airplay', active_group: 'external' },
    { player_id: 'bb', provider: 'airplay' },
  ]
  const ma = new MusicAssistant('http://ma')
  ma.call = async (cmd) => {
    if (cmd === 'players/all') return raw
    assert.equal(cmd, 'players/cmd/set_members')
  }
  await assert.rejects(
    ma.play(['aa', 'bb'], {}, normalize(raw)),
    /externe Gruppe/,
  )
  delete raw[0].active_group
  await assert.rejects(
    ma.play(['aa', 'bb'], {}, normalize(raw)),
    /nicht bestätigt/,
  )
})
test('radio.de maps playable streams and prefers valid encrypted MP3', async () => {
  const items = await radioSearch('Test', async () =>
    Response.json({
      playables: [
        {
          id: 'a',
          name: 'Test',
          streams: [
            { status: 'VALID', url: 'http://test/a' },
            {
              status: 'VALID',
              url: 'https://test/b',
              contentFormat: 'audio/mpeg',
            },
          ],
        },
        {
          id: 'b',
          name: 'Offline',
          streams: [{ status: 'INVALID', url: 'https://test/x' }],
        },
      ],
    }),
  )
  assert.equal(items.length, 1)
  assert.equal(items[0].uri, 'https://test/b')
})
