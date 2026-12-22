import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export function seed(dir) {
  const file = join(dir, 'home.json')
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(initial))
  return new Demo()
}
import { sources, matches } from '../server/music.js'

export const library = [
  ['sun', 'Higher Ground', 'Nora Vale', 'spotify', 264],
  ['coast', 'Coastal Drive', 'Indie Pop', 'spotify', 198],
  ['jazz', 'Jazz Club', 'Late Night Jazz', 'tunein', 0],
  ['flow', 'Deep Focus', 'Ambient Essentials', 'ytmusic', 310],
  ['disco', 'Disco Radio', 'Funk & Soul', 'radiode', 0],
  ['botanic', 'Green Room', 'Acoustic Sessions', 'spotify', 229],
  ['night', 'After Hours', 'Electronic Mix', 'ytmusic', 251],
].map(([id, title, artist, source, duration]) => ({
  id,
  title,
  artist,
  source,
  duration,
  kind: duration ? 'Titel' : 'Radio',
}))
export const initial = {
  rooms: ['Wohnzimmer', 'Küche', 'Schlafzimmer', 'Büro'].map((name, i) => ({
    id: 'r' + i,
    name,
    speakers: i === 0 ? ['a', 'b'] : ['cde'[i - 1]],
  })),
  groups: [{ id: 'g0', name: 'Erdgeschoss', rooms: ['r0', 'r1'] }],
  favorites: ['coast', 'jazz', 'night'],
  recent: library.slice(1).map((x) => x.id),
  last: { a: 'sun' },
  catalog: library,
}

export class Demo {
  list = [
    'Stereo links',
    'Stereo rechts',
    'Küchenradio',
    'HomePod mini',
    'Schreibtisch',
  ].map((name, i) => ({
    id: 'abcde'[i],
    name,
    available: true,
    playing: i < 2,
    volume: [42, 42, 30, 22, 34][i],
    leader: i === 1 ? 'a' : null,
    members: i === 0 ? ['b'] : [],
    item: i < 2 ? library[0] : null,
    elapsed: i < 2 ? 83 : 0,
    at: Date.now(),
  }))
  async providers() {
    return [...sources, 'airplay']
  }
  async search(source, q) {
    return library.filter(
      (i) =>
        i.source === source &&
        [i.title, i.artist, i.kind]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
  }
  async players() {
    for (const p of this.list) {
      if (!p.playing) continue
      const seconds = Math.floor((Date.now() - p.at) / 1000)
      p.elapsed += seconds
      if (p.item?.duration) p.elapsed %= p.item.duration
      p.at += seconds * 1000
    }
    return this.list
  }
  async group(ids) {
    if (matches(this.list, ids)) return
    const [main, ...rest] = ids
    for (const p of this.list) {
      p.members = p.members.filter((id) => !ids.includes(id))
      if (ids.includes(p.leader))
        Object.assign(p, {
          leader: null,
          playing: false,
          item: null,
          elapsed: 0,
        })
      if (ids.includes(p.id))
        Object.assign(p, {
          leader: p.id === main ? null : main,
          members: p.id === main ? rest : [],
        })
    }
  }
  async play(ids, item) {
    await this.group(ids)
    for (const p of this.list)
      if (ids.includes(p.id))
        Object.assign(p, { playing: true, item, elapsed: 0, at: Date.now() })
  }
  async control(ids, action, value) {
    for (const p of this.list.filter((p) => ids.includes(p.id))) {
      if (action === 'volume') p.volume = value
      if (action === 'seek') p.elapsed = value
      if (action === 'pause') p.playing = false
      if (action === 'play') {
        p.playing = true
        p.at = Date.now()
      }
      if (['previous', 'next'].includes(action)) {
        const index = library.findIndex((i) => i.id === p.item?.id)
        p.item =
          library[
            (index + (action === 'next' ? 1 : -1) + library.length) %
              library.length
          ]
        p.elapsed = 0
      }
    }
  }
}
