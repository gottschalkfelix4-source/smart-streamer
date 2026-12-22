import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export const sources = ['spotify', 'ytmusic', 'radiode', 'tunein']
const keyFor = (source, uri) =>
  createHash('sha256')
    .update(source + '|' + uri)
    .digest('hex')
    .slice(0, 32)
const https = (url) =>
  typeof url === 'string' && url.startsWith('https://') ? url : undefined

export async function radioSearch(query, request = fetch) {
  const url = new URL('https://prod.radio-api.net/stations/search')
  url.search = new URLSearchParams({ query, page: '1', count: '25' })
  const response = await request(url, { signal: AbortSignal.timeout(9000) })
  if (!response.ok) throw new Problem('radio.de ist nicht erreichbar.', 502)
  const { playables } = await response.json()
  return playables.flatMap((station) => {
    const streams = (station.streams || []).filter(
      (s) => s.status === 'VALID' && /^https?:\/\//i.test(s.url),
    )
    const stream =
      streams.find((s) => s.contentFormat === 'audio/mpeg' && https(s.url)) ||
      streams.find((s) => https(s.url)) ||
      streams[0]
    if (!stream) return []
    return [
      {
        id: keyFor('radiode', station.id),
        uri: stream.url,
        source: 'radiode',
        title: station.name,
        artist:
          [station.city, ...(station.genres || []).slice(0, 2)]
            .filter(Boolean)
            .join(' · ') || 'radio.de',
        image: https(station.logo300x300),
        kind: 'Radio',
      },
    ]
  })
}

export function normalize(raw) {
  const airplay = raw.filter(
    (p) =>
      p.type !== 'group' &&
      (p.provider?.split('--')[0] === 'airplay' ||
        p.protocols?.some((x) => x.domain === 'airplay') ||
        p.output_protocols?.some((x) => x.protocol_domain === 'airplay')),
  )
  return airplay.map((p) => {
    const media = p.current_media
    const since =
      p.playback_state === 'playing' && p.elapsed_time_last_updated
        ? Math.max(0, Date.now() / 1000 - p.elapsed_time_last_updated)
        : 0
    return {
      id: p.player_id,
      name: p.display_name || p.name || p.player_id,
      available: p.available !== false && !p.needs_setup,
      model:
        p.device_info?.model === 'Unknown model' ? null : p.device_info?.model,
      pairing: p.needs_setup ? p.setup_reason || 'setup' : null,
      compatible: p.can_group_with,
      volume: p.volume_level ?? null,
      playing: p.playback_state === 'playing',
      elapsed: Math.floor((p.elapsed_time || 0) + since),
      leader:
        p.synced_to ||
        p.active_group ||
        airplay.find(
          (other) =>
            other.player_id !== p.player_id &&
            other.group_members?.includes(p.player_id) &&
            !other.synced_to,
        )?.player_id ||
        null,
      members: (p.group_members || []).filter((id) => id !== p.player_id),
      item: media?.title
        ? {
            title: media.title,
            artist: media.artist || media.album || '',
            duration: Math.floor(media.duration || 0),
            image: https(media.image_url),
            uri: media.uri,
          }
        : null,
    }
  })
}

export class MusicAssistant {
  constructor(url, token, request = fetch) {
    this.endpoint = new URL('api', url.replace(/\/*$/, '/'))
    this.token = token
    this.request = request
  }
  async call(command, args = {}) {
    const headers = { 'Content-Type': 'application/json' }
    if (this.token) headers.Authorization = 'Bearer ' + this.token
    const response = await this.request(this.endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ message_id: crypto.randomUUID(), command, args }),
    })
    if ([401, 403].includes(response.status))
      throw new Problem(
        'Music Assistant verweigert den Zugriff. Token und Rechte prüfen.',
        502,
      )
    if (!response.ok)
      throw new Problem(
        'Music Assistant konnte „' +
          command +
          '“ nicht ausführen (' +
          response.status +
          ').',
        502,
      )
    if (response.status === 204) return null
    const data = await response.json()
    if (data?.error_code != null)
      throw new Problem(
        'Music Assistant meldet einen Fehler bei „' + command + '“.',
        502,
      )
    return data
  }
  async players() {
    return normalize(await this.call('players/all'))
  }
  async providers() {
    return (await this.call('providers')).map((p) => p.domain)
  }
  async search(source, query) {
    if (source === 'radiode') return radioSearch(query, this.request)
    const result = await this.call('music/search', {
      providers: [source],
      search_query: query,
      limit: 12,
      media_types:
        source === 'tunein' ? ['radio'] : ['track', 'playlist', 'album'],
    })
    const labels = {
      tracks: 'Titel',
      playlists: 'Playlist',
      albums: 'Album',
      radio: 'Radio',
    }
    return Object.entries(labels).flatMap(([key, kind]) =>
      (result[key] || [])
        .filter((i) => i.uri && i.available !== false)
        .map((i) => ({
          source,
          kind,
          id: keyFor(source, i.uri),
          uri: i.uri,
          title: i.name,
          duration: i.duration,
          artist: i.artists?.map((a) => a.name).join(', ') || i.owner || kind,
          image: https(
            i.metadata?.images?.find((x) => x.path?.startsWith('https://'))
              ?.path,
          ),
        })),
    )
  }
  async group(ids, players) {
    const [target, ...rest] = ids
    const leader = players.find((p) => p.id === target)
    const cmd = (name, args) => this.call('players/cmd/' + name, args)
    for (const id of ids) {
      const p = players.find((x) => x.id === id)
      if (
        (p.leader && !players.some((x) => x.id === p.leader)) ||
        p.members.some((x) => !players.some((y) => y.id === x))
      )
        throw new Problem(
          'Bitte zuerst die externe Gruppe in Music Assistant auflösen.',
          409,
        )
    }
    // Only reconfigure outputs taking part in this session. Leave unrelated rooms alone.
    for (const id of ids) {
      const p = players.find((x) => x.id === id)
      if (
        p.leader &&
        (id === target || (p.leader !== target && !ids.includes(p.leader)))
      )
        await cmd('ungroup', { player_id: id })
      if (id !== target && !p.leader && p.members.length)
        await cmd('set_members', {
          target_player: id,
          player_ids_to_remove: p.members,
        })
    }
    const add = rest.filter((id) => !leader.members.includes(id))
    const remove = leader.members.filter((id) => !rest.includes(id))
    if (add.length || remove.length)
      await cmd('set_members', {
        target_player: target,
        player_ids_to_add: add,
        player_ids_to_remove: remove,
      })
    for (let i = 0; i < 10; i++) {
      const now = await this.players()
      if (matches(now, ids)) return
      await delay(300)
    }
    throw new Problem(
      'Die AirPlay-Gruppe wurde nicht bestätigt. Bitte Geräte und Protokolle prüfen.',
      409,
    )
  }
  async play(ids, item, players) {
    if (!matches(players, ids)) await this.group(ids, players)
    await this.call('player_queues/play_media', {
      queue_id: ids[0],
      media: item.uri,
      option: 'replace',
    })
  }
  async control(ids, action, value) {
    if (action === 'volume') {
      const results = await Promise.allSettled(
        ids.map((player_id) =>
          this.call('players/cmd/volume_set', {
            player_id,
            volume_level: value,
          }),
        ),
      )
      if (results.some((r) => r.status === 'rejected'))
        throw new Problem(
          'Lautstärke konnte nicht an allen Lautsprechern geändert werden.',
          502,
        )
      return
    }
    await this.call('players/cmd/' + action, {
      player_id: ids[0],
      ...(action === 'seek' ? { position: value } : {}),
    })
  }
}
export function matches(players, [id, ...others]) {
  const main = players.find((p) => p.id === id)
  return (
    main?.available &&
    !main.leader &&
    main.members.length === others.length &&
    others.every(
      (x) =>
        main.members.includes(x) &&
        players.some(
          (p) => p.id === x && p.available && (!p.leader || p.leader === id),
        ),
    ) &&
    !players.some((p) => p.leader === id && !others.includes(p.id))
  )
}
