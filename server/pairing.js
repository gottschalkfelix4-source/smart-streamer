import { z } from 'zod'
import { Problem } from './music.js'
import { setTimeout as delay } from 'node:timers/promises'

// Keep Music Assistant flow IDs private. Only forward PINs for devices that
// require pairing, never arbitrary configuration fields or external flows.
export function installPairing(app, engine) {
  const sessions = new Map()
  const abort = async (state) => {
    sessions.delete(state.ticket)
    if (state.flow)
      await engine
        .call('config/flows/abort', { flow_id: state.flow })
        .catch(() => {})
  }
  const body = z.union([
    z.object({ speaker: z.string().min(1).max(256) }).strict(),
    z.object({ ticket: z.uuid(), pin: z.string().regex(/^\d{4}$/) }).strict(),
    z.object({ ticket: z.uuid(), cancel: z.literal(true) }).strict(),
  ])
  let busy = false
  app.post('/api/pair', async (req, res) => {
    if (busy) throw new Problem('Kopplung läuft bereits.', 409)
    const data = body.parse(req.body)
    busy = true
    let state
    try {
      for (const old of sessions.values())
        if (old.until < Date.now()) await abort(old)
      let step
      if (data.speaker) {
        const player = (await engine.players()).find(
          (p) => p.id === data.speaker,
        )
        if (player?.pairing !== 'pairing_required')
          throw new Problem('Dieses Gerät fordert keine PIN an.', 409)
        if ([...sessions.values()].some((s) => s.id === data.speaker))
          throw new Problem(
            'Eine Kopplung läuft bereits. Bitte kurz warten.',
            409,
          )
        state = {
          ticket: crypto.randomUUID(),
          id: data.speaker,
          until: Date.now() + 120000,
        }
        step = await engine.call('config/players/setup', {
          player_id: player.id,
        })
        state.flow = step.flow_id
      } else {
        state = sessions.get(data.ticket)
        if (!state)
          throw new Problem(
            'Die Kopplung ist abgelaufen. Bitte neu starten.',
            409,
          )
        if (data.cancel) {
          await abort(state)
          return res.json({ done: true })
        }
        step = await engine.call('config/flows/submit', {
          flow_id: state.flow,
          values: { pairing_pin: data.pin },
        })
      }
      for (let i = 0; i < 20; i++) {
        if (step.type === 'finish') {
          sessions.delete(state.ticket)
          return res.json({ done: true })
        }
        if (step.type === 'progress') {
          await delay(500)
          step = await engine.call('config/flows/get', { flow_id: state.flow })
        } else if (step.type === 'form' && step.step_id === 'control_offer') {
          step = await engine.call('config/flows/submit', {
            flow_id: state.flow,
            values: { pair_now: false },
          })
        } else if (
          step.type === 'form' &&
          step.step_id === 'pair_pin' &&
          step.entries?.some((x) => x.key === 'pairing_pin')
        ) {
          sessions.set(state.ticket, state)
          return res.json({
            ticket: state.ticket,
            retry: !!Object.keys(step.errors || {}).length,
          })
        } else break
      }
      throw new Problem(
        'Bitte die Kopplung direkt in Music Assistant abschließen.',
        409,
      )
    } catch (e) {
      if (state) await abort(state)
      throw e
    } finally {
      busy = false
    }
  })
}
