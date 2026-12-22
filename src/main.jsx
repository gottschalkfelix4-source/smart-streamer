import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  Search,
  Heart,
  Speaker,
  Settings,
  Layers,
  Plus,
  ChevronRight,
  Pause,
  Play,
  Airplay,
  RefreshCw,
  AudioLines,
} from 'lucide-react'
import {
  Art,
  Editor,
  Levels,
  Modal,
  OutputList,
  Player,
  Sources,
  Tracks,
  labels,
} from './ui'
import '@fontsource-variable/manrope'
import './style.css'

async function api(path, body, signal) {
  const r = await fetch('/api/' + path, {
    signal: signal || AbortSignal.timeout(45000),
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Streamer': '1' },
          body: JSON.stringify(body),
        }
      : {}),
  })
  if (!r.ok) throw Error((await r.json()).error || 'Anfrage fehlgeschlagen.')
  return r.json()
}
const tabs = [
  ['home', 'Zuhause', House],
  ['search', 'Suchen', Search],
  ['favorites', 'Favoriten', Heart],
  ['rooms', 'Räume', Speaker],
]
function Discover({ data, source, select, play, toggle, open }) {
  const [q, set] = useState('')
  const [result, display] = useState(null)
  const connected = data.providers.includes(source)
  useEffect(() => {
    display(null)
    if (!connected || (!q.trim() && !data.demo)) return
    const c = new AbortController()
    const timer = setTimeout(
      () =>
        api(
          'search?' + new URLSearchParams({ source, q: q.trim() }),
          null,
          c.signal,
        )
          .then((items) => {
            if (!c.signal.aborted) display({ items })
          })
          .catch((e) => {
            if (!c.signal.aborted) display({ error: e.message })
          }),
      260,
    )
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [q, source, connected, data.demo])
  return (
    <>
      <h1>Musik suchen</h1>
      <Sources
        active={source}
        select={(s) => {
          set('')
          select(s)
        }}
      />
      {connected ? (
        <>
          <label className="search">
            <Search size={20} />
            <input
              autoFocus
              type="search"
              maxLength="120"
              placeholder={labels[source] + ' durchsuchen'}
              aria-label="Musik suchen"
              onChange={(e) => set(e.target.value)}
              value={q}
            />
          </label>
          {data.demo && <p>Demo ohne Ton · Suche in Beispieltiteln</p>}
          {result?.items?.length ? (
            <Tracks {...{ data, play, toggle }} items={result.items} />
          ) : (
            <p>
              {result?.error ||
                (result
                  ? 'Keine Treffer.'
                  : q.trim() || data.demo
                    ? 'Suche …'
                    : 'Suche nach einem Titel oder Sender.')}
            </p>
          )}
        </>
      ) : (
        <>
          <p>{labels[source]} ist noch nicht mit Music Assistant verbunden.</p>
          <button className="link" onClick={() => open('settings')}>
            Einrichtung öffnen
          </button>
        </>
      )}
    </>
  )
}
function Setup({ data }) {
  return (
    <div className="setup">
      <h3>{data.demo ? 'Demo ohne Audio' : 'Mit Music Assistant verbunden'}</h3>
      <p>
        {data.demo
          ? 'Du steuerst simulierte Geräte. Für die Wiedergabe im Heimnetz MA_URL und MA_TOKEN in der .env des Servers setzen und neu starten.'
          : 'Musikquellen und AirPlay-Kopplung verwaltest du in Music Assistant.'}
      </p>
      {Object.entries(labels).map(([k, name]) => (
        <div key={k}>
          {name}
          <small>
            {data.demo
              ? 'Demo'
              : !data.providers.includes(k)
                ? 'Nicht eingerichtet'
                : k === 'radiode'
                  ? 'Sendersuche'
                  : 'Verbunden'}
          </small>
        </div>
      ))}
      <h3>AirPlay</h3>
      <p>
        Aktiviere AirPlay in Music Assistant und kopple die Geräte, falls eine
        PIN erforderlich ist. Weise sie unter „Räume“ einem Raum zu. Bei
        mehreren Protokollen AirPlay als Ausgabe wählen.
      </p>
      <h3>Auf dem iPhone</h3>
      <p>
        Öffne die HTTPS-Adresse in Safari und wähle „Teilen“ → „Zum
        Home-Bildschirm“ → „Als Web-App öffnen“.
      </p>
    </div>
  )
}
function App() {
  const [data, setData] = useState()
  const [page, setPage] = useState('home')
  const [source, select] = useState('spotify')
  const [modal, open] = useState('')
  const [entry, editEntry] = useState()
  const [selection, choose] = useState(() => localStorage.getItem('output'))
  const [problem, report] = useState('')
  const [offline, fail] = useState('')
  const [busy, wait] = useState(false)
  const pending = useRef(false)
  const request = useRef(0)
  async function refresh() {
    const current = ++request.current
    try {
      const d = await api('state', null, AbortSignal.timeout(19000))
      if (current !== request.current) return
      d.players.forEach((p) => (p.stamp = Date.now()))
      setData(d)
      fail('')
    } catch (e) {
      if (current === request.current)
        fail(
          e.message === 'Failed to fetch'
            ? 'Keine Verbindung zum Smart Streamer.'
            : e.message,
        )
    }
  }
  useEffect(() => {
    let timer,
      active = true
    async function poll() {
      if (!document.hidden && !pending.current) await refresh()
      if (active) timer = setTimeout(poll, 5000)
    }
    function resume() {
      if (!document.hidden) refresh()
    }
    poll()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [])
  useEffect(() => {
    const t = setTimeout(() => report(''), 5500)
    return () => clearTimeout(t)
  }, [problem])
  if (!data)
    return (
      <div className="loading">
        <img src="/mark.svg" width="46" alt="" />
        <h2>Smart Streamer</h2>
        {offline ? (
          <>
            <p>{offline}</p>
            <button className="link" onClick={refresh}>
              <RefreshCw />
              Erneut versuchen
            </button>
          </>
        ) : (
          <p>Verbindung wird hergestellt …</p>
        )}
      </div>
    )
  const output =
    data.targets.find((t) => t.id === selection) ||
    data.targets.find((t) => t.session) ||
    data.targets.find((t) => t.speakers.length) ||
    data.targets[0]
  const [main, ...rest] = output?.speakers || []
  const player = data.players.find(
    (p) =>
      p.id === main &&
      !p.leader &&
      p.members.length === rest.length &&
      rest.every((k) => p.members.includes(k)),
  )
  const props = {
    data,
    selected: output?.id,
    choose: (t) => {
      localStorage.setItem('output', t.id)
      choose(t.id)
      go('home')
    },
  }
  function go(id) {
    setPage(id)
    open('')
    report('')
    window.scrollTo(0, 0)
  }
  function edit(t) {
    editEntry(t)
    open('editor')
    report('')
  }
  async function mutate(url, body) {
    if (pending.current) return false
    pending.current = true
    wait(true)
    report('')
    try {
      await api(url, body)
      await refresh()
      if (url === 'control' && body.action === 'start')
        setTimeout(refresh, 1200)
      return true
    } catch (e) {
      report(e.message)
      await refresh()
      return false
    } finally {
      pending.current = false
      wait(false)
    }
  }
  async function save(change) {
    if (await mutate('layout', change)) open('')
  }
  const control = (action, value, item, speaker) =>
    mutate('control', { target: output?.id, action, value, item, speaker })
  const toggle = (item, enabled) =>
    mutate('favorite', { item: item.id, enabled })
  async function play(item) {
    if (!output?.speakers.length) {
      open('output')
      return
    }
    if (await control('start', undefined, item.id)) go('home')
  }
  const trackProps = { data, play, toggle }
  function nav() {
    return (
      <nav>
        {tabs.map(([id, text, Icon]) => (
          <button
            key={id}
            onClick={() => go(id)}
            aria-current={page === id ? 'page' : undefined}
          >
            <Icon size={20} />
            {text}
          </button>
        ))}
      </nav>
    )
  }
  const rooms = data.targets.filter((t) => !t.rooms && !t.session)
  const sessions = data.targets.filter((t) => t.session)
  const heading = page === 'favorites' ? 'Favoriten' : 'Zuletzt gehört'
  const list = page === 'favorites' ? data.favorites : data.recent
  return (
    <>
      <header>
        <div className="wrap">
          <button className="logo" onClick={() => go('home')}>
            <img src="/mark.svg" width="34" alt="" />
            Smart Streamer
          </button>
          {nav()}
          <div className="tools">
            {data.demo && (
              <button className="demo" onClick={() => open('settings')}>
                Demo
              </button>
            )}
            <button aria-label="Einstellungen" onClick={() => open('settings')}>
              <Settings size={22} />
            </button>
          </div>
        </div>
      </header>
      {offline && (
        <div className="error" role="alert">
          {offline} <button onClick={refresh}>Erneut verbinden</button>
        </div>
      )}
      <main className="wrap" aria-busy={busy}>
        {page !== 'home' && (
          <button className="target" onClick={() => open('output')}>
            <Airplay size={18} />
            {output?.name || 'Ausgabe wählen'}
            <ChevronRight size={16} />
          </button>
        )}
        {page === 'home' ? (
          <>
            <div className="overview">
              <section>
                <div className="heading">
                  <h2>Jetzt läuft</h2>
                  {player?.playing && (
                    <AudioLines size={21} className="accent" />
                  )}
                </div>
                <Player
                  key={output?.id}
                  {...{ data, output, player, control, open, go, toggle, busy }}
                />
              </section>
              <section className="roomPreview">
                <div className="heading">
                  <h2>Räume</h2>
                  <button className="link" onClick={() => open('output')}>
                    <Layers size={17} />
                    Gruppen
                  </button>
                </div>
                <div className="roomBox">
                  {rooms.length ? (
                    <OutputList {...props} items={rooms} />
                  ) : (
                    <p>Noch keine Räume eingerichtet.</p>
                  )}
                  <button className="manage" onClick={() => go('rooms')}>
                    Räume verwalten
                    <ChevronRight size={16} />
                  </button>
                </div>
              </section>
            </div>
            <section>
              <div className="heading">
                <h2>Musikquellen</h2>
              </div>
              <Sources
                select={(s) => {
                  select(s)
                  go('search')
                }}
              />
            </section>
            {data.recent.length > 0 && (
              <section>
                <div className="heading">
                  <h2>Zuletzt gehört</h2>
                  <button className="link" onClick={() => go('recent')}>
                    Alle anzeigen
                    <ChevronRight size={16} />
                  </button>
                </div>
                <Tracks {...trackProps} grid items={data.recent.slice(0, 6)} />
              </section>
            )}
          </>
        ) : page === 'rooms' ? (
          <div className="narrow">
            <div className="heading">
              <h1>Räume</h1>
              <button className="link" onClick={() => edit({ speakers: [] })}>
                <Plus />
                Raum anlegen
              </button>
            </div>
            {!!sessions.length && <OutputList {...props} items={sessions} />}
            {!data.rooms.length && (
              <p>
                Lege einen Raum an und wähle die zugehörigen Lautsprecher aus.
              </p>
            )}
            <OutputList
              {...props}
              items={rooms.filter((t) => !t.id.startsWith('solo-'))}
              edit={edit}
            />
            <div className="heading">
              <h2>Gruppen</h2>
              <button className="link" onClick={() => edit({ rooms: [] })}>
                <Plus />
                Gruppe anlegen
              </button>
            </div>
            {!data.groups.length && (
              <p>Fasse mehrere Räume für gemeinsame Wiedergabe zusammen.</p>
            )}
            <OutputList
              {...props}
              items={data.targets.filter((t) => t.rooms)}
              edit={edit}
            />
            {rooms.some((t) => t.id.startsWith('solo-')) && (
              <>
                <h2>Ohne Raum</h2>
                <OutputList
                  {...props}
                  items={rooms.filter((t) => t.id.startsWith('solo-'))}
                />
              </>
            )}
          </div>
        ) : page === 'search' ? (
          <Discover {...{ source, select, open }} {...trackProps} />
        ) : (
          <div className="narrow">
            <h1>{heading}</h1>
            {list.length ? (
              <Tracks items={list} {...trackProps} />
            ) : (
              <p>
                {page === 'favorites'
                  ? 'Tippe bei einem Titel oder Sender auf das Herz, um ihn hier zu speichern.'
                  : 'Noch keine Wiedergabe.'}
              </p>
            )}
          </div>
        )}
      </main>
      <footer>
        {page !== 'home' && player?.item && (
          <div className="mini wrap">
            <button onClick={() => go('home')}>
              <Art item={player.item} />
              <span className="copy">
                <strong>{player.item.title}</strong>
                <small>{output.name}</small>
              </span>
            </button>
            <button
              aria-label={player.playing ? 'Pause' : 'Abspielen'}
              disabled={busy}
              onClick={() => control(player.playing ? 'pause' : 'play')}
            >
              {player.playing ? (
                <Pause fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
            </button>
          </div>
        )}
        {nav()}
      </footer>
      {modal && (
        <Modal
          key={modal}
          close={() => {
            open('')
            report('')
          }}
          title={
            modal === 'levels'
              ? 'Lautstärke'
              : modal === 'settings'
                ? 'Einstellungen'
                : modal === 'output'
                  ? 'Ausgabe wählen'
                  : (entry.rooms ? 'Gruppe' : 'Raum') +
                    (entry.id ? ' bearbeiten' : ' anlegen')
          }
        >
          {modal === 'levels' ? (
            <Levels {...{ data, output, control, busy }} />
          ) : modal === 'settings' ? (
            <Setup data={data} />
          ) : modal === 'output' ? (
            <>
              <OutputList {...props} />
              <button className="primary" onClick={() => edit({ rooms: [] })}>
                <Plus />
                Gruppe anlegen
              </button>
              <button className="manage" onClick={() => go('rooms')}>
                Räume verwalten
                <ChevronRight />
              </button>
            </>
          ) : (
            <Editor
              {...{ data, entry, save, busy }}
              remove={(id) => save({ type: 'delete', id })}
            />
          )}
          {problem && (
            <div className="error" role="alert">
              {problem}
            </div>
          )}
        </Modal>
      )}
      {problem && !modal && (
        <div className="toast" role="alert">
          {problem}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register('/sw.js')
