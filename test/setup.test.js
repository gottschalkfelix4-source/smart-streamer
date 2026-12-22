import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
import { Demo } from './fixture.js'

async function start(t, engine, dir) {
  mkdirSync('.check', { recursive: true })
  dir ??= mkdtempSync('.check/setup-')
  const server = createApp({ engine, dir }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return async (path, body, status = 200) => {
    const r = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/' + path,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Streamer': '1' },
            body: JSON.stringify(body),
          }
        : {},
    )
    assert.equal(r.status, status)
    return r.json()
  }
}
test('Unconfigured and unreachable installations never fall back to sample data', async (t) => {
  mkdirSync('.check', { recursive: true })
  const dir = mkdtempSync('.check/migrate-')
  writeFileSync(dir + '/demo.json', '{"rooms":["sample"]}')
  const api = await start(t, undefined, dir)
  const state = await api('state')
  assert.equal(state.connection, 'setup')
  for (const k of [
    'rooms',
    'players',
    'groups',
    'recent',
    'favorites',
    'providers',
  ])
    assert.deepEqual(state[k], [])
  await api('layout', {}, 503)
  const offline = await start(
    t,
    {
      players: async () => {
        throw Error('private token')
      },
      providers: async () => [],
    },
    dir,
  )
  const failed = await offline('state')
  assert.equal(failed.connection, 'offline')
  assert.ok(!JSON.stringify(failed).includes('private token'))
})
test('Onboarding saves rooms and groups together and cannot steal speakers', async (t) => {
  const engine = new Demo()
  const api = await start(t, engine)
  const assignments = [
    { speaker: 'a', room: 'Nord' },
    { speaker: 'b', room: 'nord ' },
    { speaker: 'c', room: 'Süd' },
  ]
  assert.equal((await api('state')).onboarded, false)
  await api('setup', { assignments, group: 'Nord' }, 409)
  assert.deepEqual((await api('state')).rooms, [])
  await api('setup', { assignments, group: 'Haus' })
  const state = await api('state')
  assert.equal(state.onboarded, true)
  assert.deepEqual(
    state.rooms.map((r) => r.speakers),
    [['a', 'b'], ['c']],
  )
  assert.deepEqual(
    state.groups[0].rooms,
    state.rooms.map((r) => r.id),
  )
  await api('setup', { assignments }, 409)
  await api('setup', { assignments: [{ speaker: 'd', room: 'Nord' }] })
  assert.deepEqual((await api('state')).rooms[0].speakers, ['a', 'b', 'd'])
})
test('Pairing is limited to known unpaired players and PIN-only sessions', async (t) => {
  const engine = new Demo()
  engine.list[2].pairing = 'pairing_required'
  let count = 0
  engine.call = async (command, args) => {
    count++
    if (command === 'config/players/setup')
      return {
        type: 'form',
        flow_id: 'sensitive',
        step_id: 'pair_pin',
        entries: [{ key: 'pairing_pin' }],
      }
    assert.equal(command, 'config/flows/submit')
    assert.deepEqual(args, {
      flow_id: 'sensitive',
      values: { pairing_pin: '0123' },
    })
    return { type: 'finish', result: { secret: 'private' } }
  }
  const api = await start(t, engine)
  await api('pair', { speaker: 'a' }, 409)
  const step = await api('pair', { speaker: 'c' })
  assert.ok(!JSON.stringify(step).includes('sensitive'))
  await api('pair', { ticket: step.ticket, pin: '123' }, 400)
  assert.deepEqual(await api('pair', { ticket: step.ticket, pin: '0123' }), {
    done: true,
  })
  await api('pair', { ticket: step.ticket, pin: '0123' }, 409)
  assert.equal(count, 2)
})
