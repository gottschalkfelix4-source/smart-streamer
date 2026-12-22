import React, { useEffect, useRef, useState } from 'react'
import {
  BedDouble,
  CookingPot,
  Monitor,
  Sofa,
  Speaker,
  Layers,
  Check,
  X,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Heart,
  Airplay,
  Radio,
  Disc3,
  ChevronDown,
  ChevronRight,
  Plus,
  Pencil,
  AudioLines,
  Music2,
} from 'lucide-react'

export const labels = {
  spotify: 'Spotify',
  ytmusic: 'YouTube Music',
  radiode: 'radio.de',
  tunein: 'TuneIn',
}
export function Brand({ source }) {
  if (source === 'spotify')
    return (
      <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="16" fill="#1ed760" />
        <path
          d="M6 11Q16 8 26 13M7.5 16Q17 13 24 18M9 21Q16 19 22.5 22.5"
          stroke="#101c13"
          fill="none"
          strokeLinecap="round"
          strokeWidth="2.6"
        />
      </svg>
    )
  if (source === 'ytmusic')
    return (
      <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="16" fill="#f00019" />
        <circle cx="16" cy="16" r="10.5" stroke="white" fill="none" />
        <path d="M13 10L23 16 13 22Z" fill="white" />
      </svg>
    )
  if (source === 'radiode')
    return (
      <span className="radioLogo">
        r<span>.</span>
      </span>
    )
  if (source === 'tunein')
    return (
      <svg viewBox="0 0 32 32">
        <rect width="32" height="32" rx="6" fill="#11c4b9" />
        <path
          d="M4 13h12v10H4zM16 8h12v15H16z"
          stroke="#132729"
          fill="none"
          strokeWidth="2"
        />
        <path fill="#132729" d="M16 8h12v15H16z" />
        <text x="17" y="20" fontSize="8" fill="#14d2c7" fontWeight="900">
          IN
        </text>
      </svg>
    )
  return <Music2 />
}
export function Art({ item }) {
  const [failed, setFailed] = useState(null)
  return (
    <span className="art">
      {item?.image && failed !== item.image ? (
        <img src={item.image} onError={() => setFailed(item.image)} alt="" />
      ) : (
        <Disc3 size="48%" />
      )}
    </span>
  )
}
export function Sources({ active, select }) {
  return (
    <div className="sources">
      {Object.entries(labels).map(([id, title]) => (
        <button
          key={id}
          className={id === active ? 'active' : ''}
          onClick={() => select(id)}
        >
          <Brand source={id} />
          {title}
          <ChevronRight size={17} />
        </button>
      ))}
    </div>
  )
}
export function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <div className="heading">
          <h2>{title}</h2>
          <button aria-label="Schließen" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function roomIcon(t) {
  const s = t.name.toLowerCase()
  if (t.rooms) return Layers
  if (/wohn|lounge/.test(s)) return Sofa
  if (/küche|kueche|essen/.test(s)) return CookingPot
  if (/schlaf|bett|gast/.test(s)) return BedDouble
  if (/arbeit|büro|office/.test(s)) return Monitor
  return Speaker
}
export function OutputList({
  data,
  items = data.targets,
  selected,
  choose,
  edit,
}) {
  return (
    <div className="outputs">
      {items.map((t) => {
        const Icon = roomIcon(t)
        const all = t.speakers.map((k) => data.players.find((p) => p.id === k))
        const p = all[0]
        const owner = data.players.find((x) => x.id === p?.leader) || p
        const offline = all.some((x) => !x?.available)
        const active = t.id === selected
        const description = t.rooms
          ? t.rooms
              .map((k) => data.rooms.find((r) => r.id === k)?.name)
              .join(', ')
          : !all.length
            ? 'Keine Lautsprecher'
            : offline
              ? 'Offline'
              : all.length > 1
                ? all.length + ' Lautsprecher'
                : p.name
        return (
          <div key={t.id} className={'room ' + (active ? 'active' : '')}>
            <button
              className="row"
              onClick={() => choose(t)}
              aria-pressed={active}
            >
              <Icon size={23} />
              <span className="copy">
                <strong>{t.name}</strong>
                <small>{description}</small>
              </span>
              {owner?.playing && !offline ? (
                <AudioLines className="pulse" />
              ) : active ? (
                <Check className="accent" />
              ) : null}
            </button>
            {edit && !t.id.startsWith('solo-') ? (
              <button
                aria-label={t.name + ' bearbeiten'}
                onClick={() => edit(t)}
              >
                <Pencil size={17} />
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
export function Editor({ data, entry, save, remove, busy }) {
  const group = !!entry.rooms
  const [name, setName] = useState(entry.name || '')
  const [ids, set] = useState(entry.rooms || entry.speakers)
  const [confirm, ask] = useState(false)
  const options = group
    ? data.rooms
    : [
        ...data.players,
        ...ids
          .filter((k) => !data.players.some((p) => p.id === k))
          .map((id) => ({ id, name: id, available: false })),
      ]
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save({
          type: group ? 'group' : 'room',
          id: entry.id,
          name,
          [group ? 'rooms' : 'speakers']: ids,
        })
      }}
    >
      <label>
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={group ? 'z. B. Erdgeschoss' : 'z. B. Wohnzimmer'}
          maxLength="50"
          required
        />
      </label>
      <h3>{group ? 'Räume auswählen' : 'Lautsprecher'}</h3>
      {group && (
        <p>
          Mindestens zwei Räume auswählen. Die Gruppe wird beim Start der Musik
          verbunden.
        </p>
      )}
      {!options.length && (
        <p>
          {group
            ? 'Lege zuerst Räume an.'
            : 'Keine AirPlay-Geräte gefunden. Prüfe die Kopplung in Music Assistant.'}
        </p>
      )}
      {options.map((o) => {
        const assigned =
          !group &&
          data.rooms.find((r) => r.id !== entry.id && r.speakers.includes(o.id))
        return (
          <label className="check" key={o.id}>
            <input
              disabled={
                !!assigned || (!group && !ids.includes(o.id) && !o.available)
              }
              type="checkbox"
              checked={ids.includes(o.id)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...ids, o.id]
                    : ids.filter((k) => k !== o.id),
                )
              }
            />
            {o.name}
            <small>
              {assigned
                ? assigned.name
                : o.available === false
                  ? 'Offline'
                  : ''}
            </small>
          </label>
        )
      })}
      <button
        className="primary"
        disabled={busy || !name.trim() || (group && ids.length < 2)}
      >
        Speichern
      </button>
      {entry.id && (
        <button
          type="button"
          className="delete"
          disabled={busy}
          onClick={() => (confirm ? remove(entry.id) : ask(true))}
        >
          {confirm
            ? 'Endgültig löschen'
            : group
              ? 'Gruppe löschen'
              : 'Raum löschen'}
        </button>
      )}
    </form>
  )
}
const time = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
export function Levels({ data, output, control, busy }) {
  return output?.speakers.map((id) => {
    const p = data.players.find((x) => x.id === id)
    if (!p) return <p key={id}>Gerät offline</p>
    return (
      <div className="level" key={id}>
        <strong>{p.name}</strong>
        <div className="volume">
          <Volume2 size={19} />
          <Slider
            label={p.name}
            disabled={!p.available || p.volume == null || busy}
            value={p.volume || 0}
            change={(n) => control('volume', n, undefined, id)}
          />
          <span>
            {!p.available
              ? 'Offline'
              : p.volume == null
                ? 'Fest'
                : p.volume + '%'}
          </span>
        </div>
      </div>
    )
  })
}
function Slider({ value, max = 100, label, change, disabled }) {
  const [local, set] = useState()
  const current = Math.max(0, Math.min(max, local ?? value))
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  function commit(input) {
    clearTimeout(timer.current)
    const n = Number(input.value)
    set(n)
    Promise.resolve(change(n)).finally(() => set(undefined))
  }
  return (
    <input
      type="range"
      min="0"
      max={max}
      value={current}
      disabled={disabled}
      aria-label={label}
      style={{ '--value': (current / max) * 100 + '%' }}
      onChange={(e) => {
        set(Number(e.target.value))
        clearTimeout(timer.current)
        const el = e.target
        timer.current = setTimeout(() => commit(el), 550)
      }}
      onPointerUp={(e) => commit(e.currentTarget)}
      onPointerCancel={() => {
        clearTimeout(timer.current)
        set(undefined)
      }}
    />
  )
}
function Timeline({ p, control, disabled }) {
  const [now, tick] = useState(Date.now())
  useEffect(() => {
    if (!p?.playing) return
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [p?.playing])
  if (!p?.item?.duration)
    return (
      <div className="live">
        <Radio size={16} /> Live-Radio
      </div>
    )
  const max = p.item.duration
  const elapsed = Math.min(
    max,
    Math.floor(p.elapsed + (p.playing ? Math.max(0, now - p.stamp) / 1000 : 0)),
  )
  return (
    <div className="timeline">
      <Slider
        value={elapsed}
        max={max}
        label="Position"
        change={(n) => control('seek', n)}
        disabled={disabled}
      />
      <div>
        <span>{time(elapsed)}</span>
        <span>{time(max)}</span>
      </div>
    </div>
  )
}
export function Favorite({ data, item, toggle }) {
  const on = data.favorites.some((f) => f.id === item.id)
  return (
    <button
      aria-pressed={on}
      className={on ? 'accent' : ''}
      aria-label={on ? 'Aus Favoriten entfernen' : 'Als Favorit speichern'}
      onClick={() => toggle(item, !on)}
    >
      <Heart size={21} fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Player({
  data,
  output,
  player: p,
  control,
  open,
  go,
  toggle,
  busy,
}) {
  const item = p?.item
  const playing = p?.playing
  const volumes =
    output?.speakers
      .map((id) => data.players.find((x) => x.id === id)?.volume)
      .filter((v) => v != null) || []
  const volume = volumes.length
    ? Math.round(volumes.reduce((a, b) => a + b) / volumes.length)
    : 0
  return (
    <div className="player">
      <Art item={item} />
      <div className="deck">
        <div className="route">
          <button onClick={() => open('output')}>
            <Airplay size={18} />
            <span>{output?.name || 'Ausgabe wählen'}</span>
            <ChevronDown size={16} />
          </button>
          {item?.id && <Favorite {...{ data, item, toggle }} />}
        </div>
        {item ? (
          <>
            <div className="metadata">
              <h1>{item.title}</h1>
              <div className="by">
                <span>{item.artist || 'Unbekannter Interpret'}</span>
                {item.source && (
                  <>
                    <i>·</i>
                    <Brand source={item.source} />
                    {labels[item.source]}
                  </>
                )}
              </div>
            </div>
            <Timeline {...{ p, control }} disabled={busy} />
            <div className="transport">
              <button
                aria-label="Vorheriger Titel"
                disabled={busy || !item.duration}
                onClick={() => control('previous')}
              >
                <SkipBack fill="currentColor" />
              </button>
              <button
                className="play"
                aria-label={playing ? 'Pause' : 'Abspielen'}
                disabled={busy}
                onClick={() => control(playing ? 'pause' : 'play')}
              >
                {playing ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" />
                )}
              </button>
              <button
                aria-label="Nächster Titel"
                disabled={busy || !item.duration}
                onClick={() => control('next')}
              >
                <SkipForward fill="currentColor" />
              </button>
            </div>
          </>
        ) : (
          <div className="idle">
            <h1>{!output ? 'AirPlay einrichten' : 'Musik auswählen'}</h1>
            <p>
              {!output
                ? 'Kopple deine Lautsprecher in Music Assistant.'
                : 'Starte einen Titel oder Sender für diese Ausgabe.'}
            </p>
            <button
              className="primary"
              onClick={() => (!output ? open('settings') : go('search'))}
            >
              {!output ? 'Einrichtung' : 'Musik suchen'}
            </button>
          </div>
        )}
        <div className="volume">
          <Volume2 size={19} />
          <Slider
            label="Lautstärke"
            value={volume}
            disabled={
              !volumes.length ||
              volumes.length !== output?.speakers.length ||
              busy
            }
            change={(n) => control('volume', n)}
          />
          {output?.speakers.length > 1 ? (
            <button
              className="levels"
              aria-label="Lautsprecher einzeln regeln"
              onClick={() => open('levels')}
            >
              {volume}%<ChevronDown size={14} />
            </button>
          ) : (
            <span>{volume}%</span>
          )}
        </div>
      </div>
    </div>
  )
}
export function Tracks({ items, data, play, toggle, grid = false }) {
  return (
    <div className={grid ? 'shelf' : 'tracks'}>
      {items.map((i) => (
        <div key={i.id} className="track">
          <button onClick={() => play(i)}>
            <Art item={i} />
            <span className="copy">
              <strong>{i.title}</strong>
              <small>
                {grid ? (
                  <>
                    <Brand source={i.source} />
                    {labels[i.source]}
                  </>
                ) : (
                  i.artist +
                  (i.artist !== i.kind && i.kind ? ' · ' + i.kind : '')
                )}
              </small>
            </span>
          </button>
          {!grid && <Favorite item={i} data={data} toggle={toggle} />}
        </div>
      ))}
    </div>
  )
}
