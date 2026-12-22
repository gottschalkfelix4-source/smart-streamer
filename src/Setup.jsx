import React, { useEffect, useState, useRef } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Speaker,
  Airplay,
  ArrowUpRight,
  Wifi,
  CircleCheck,
  X,
} from 'lucide-react'
import { Brand, labels } from './ui'

export function ServerLink({ data, children }) {
  const target = new URL(data.serverLink || location.href)
  if (!data.serverLink) {
    target.protocol = 'http:'
    target.port = '8095'
    target.pathname = '/'
    target.search = ''
    target.hash = ''
  }
  if (!['http:', 'https:'].includes(target.protocol)) return null
  return (
    <a href={target.href} target="_blank" rel="noreferrer">
      {children || 'Music Assistant öffnen'} <ArrowUpRight size={16} />
    </a>
  )
}
export function SourcesSetup({ data }) {
  return (
    <>
      <div className="sourceSetup">
        {Object.entries(labels).map(([k, label]) => {
          const on = data.providers.includes(k)
          return (
            <div key={k}>
              <Brand source={k} />
              <div className="copy">
                <strong>{label}</strong>
                <small>
                  {on
                    ? k === 'radiode'
                      ? 'Sendersuche verfügbar'
                      : 'Verbunden'
                    : k === 'tunein'
                      ? 'Benutzername erforderlich'
                      : 'Premium erforderlich'}
                </small>
              </div>
              {on ? (
                <CircleCheck className="ready" size={20} />
              ) : (
                <ServerLink data={data}>Verbinden</ServerLink>
              )}
            </div>
          )
        })}
      </div>
      <p>
        Öffne in Music Assistant die Einstellungen für Musikquellen und füge den
        Dienst hinzu. Teile die Quelle dort mit Smart Streamer. Nach deiner
        Rückkehr wird der Status aktualisiert.
      </p>
    </>
  )
}
export function SettingsPanel({ data, wizard }) {
  return (
    <div className="setup">
      <h3>
        {data.connection === 'online'
          ? 'Music Assistant verbunden'
          : 'Verbindung prüfen'}
      </h3>
      <p>
        {data.players.filter((p) => p.available).length} von{' '}
        {data.players.length} AirPlay-Geräten verfügbar
      </p>
      <button className="primary" onClick={wizard}>
        Einrichtung öffnen <ChevronRight size={17} />
      </button>
      <h3>Musikquellen</h3>
      <SourcesSetup data={data} />
      <ServerLink data={data} />
      <h3>Auf dem iPhone</h3>
      <p>
        Öffne die HTTPS-Adresse in Safari und wähle „Teilen“ → „Zu
        Home-Bildschirm hinzufügen“ → „Als Web-App öffnen“.
      </p>
    </div>
  )
}
const steps = ['Lautsprecher', 'Räume', 'Gruppen', 'Musikquellen']
const prompts = [
  'Welche Geräte möchtest du verwenden?',
  'In welchem Raum steht jeder Lautsprecher?',
  'Welche Räume sollen zusammen spielen?',
  'Was möchtest du hören?',
]
const simple = (s) => s.trim().toLowerCase()
export function Wizard({ data, refresh, save, api, busy, problem, close }) {
  const [step, setStep] = useState(0)
  const [rooms, setRooms] = useState({})
  const [group, setGroup] = useState('')
  const [wait, setWait] = useState(false)
  const [notice, setNotice] = useState('')
  const [pair, setPair] = useState(null)
  const [pin, setPin] = useState('')
  const online = data.connection === 'online'
  const selected = Object.keys(rooms)
  const used = (p) => data.rooms.find((r) => r.speakers.includes(p.id))
  const entries = selected.map((id) => data.players.find((p) => p.id === id))
  const invalid = entries.some((p) => !p?.available || used(p))
  const assignments = selected.map((speaker) => ({
    speaker,
    room: rooms[speaker].trim(),
  }))
  const names = [
    ...new Map(
      assignments.filter((x) => x.room).map((x) => [simple(x.room), x.room]),
    ).values(),
  ]
  const canGroup = names.length > 1
  const existing = data.rooms.some((r) => r.speakers.length)
  const allow =
    online &&
    !busy &&
    !wait &&
    !pair &&
    !invalid &&
    (selected.length > 0 || existing) &&
    (step === 0 || assignments.every((x) => x.room))
  const pending = busy || wait
  const conflict =
    step >= 2 &&
    canGroup &&
    group.trim() &&
    [
      ...names,
      ...data.rooms.map((r) => r.name),
      ...data.groups.map((g) => g.name),
    ].some((n) => simple(n) === simple(group))
  const pick = (p) => {
    const next = { ...rooms }
    if (Object.hasOwn(next, p.id)) delete next[p.id]
    else next[p.id] = ''
    setRooms(next)
  }
  function jump(n) {
    setNotice('')
    setStep(n)
    window.scrollTo(0, 0)
  }
  async function scan() {
    setWait(true)
    setNotice('')
    try {
      await Promise.all([refresh(), new Promise((r) => setTimeout(r, 600))])
      setNotice('Geräteliste aktualisiert')
    } finally {
      setWait(false)
    }
  }
  async function pairing(body, player) {
    setWait(true)
    setNotice('')
    try {
      const result = await api('pair', body)
      setPin('')
      if (result.done) {
        setPair(null)
        if (!body.cancel)
          setNotice('Kopplung abgeschlossen. Das Gerät wird aktualisiert.')
        await refresh()
      } else setPair({ ...result, player })
    } catch (e) {
      setPair(null)
      setPin('')
      setNotice(e.message)
    } finally {
      setWait(false)
    }
  }
  const pendingPair = useRef(null)
  pendingPair.current = pair
  useEffect(
    () => () => {
      if (pendingPair.current)
        api('pair', { ticket: pendingPair.current.ticket, cancel: true }).catch(
          () => {},
        )
    },
    [],
  )
  const count = data.players.filter((p) => p.available).length
  const sorted = [...data.players].sort(
    (a, b) =>
      Number(b.available) - Number(a.available) ||
      a.name.localeCompare(b.name, 'de'),
  )
  return (
    <div className="wizard">
      <header>
        <div className="wrap">
          <div className="logo">
            <img width="34" src="/mark.svg" alt="" />
            Smart Streamer
          </div>
          {online && (
            <button
              className="link"
              disabled={pending || !!pair}
              onClick={close}
            >
              {data.onboarded ? 'Schließen' : 'Später'} <X size={17} />
            </button>
          )}
        </div>
      </header>
      <main className="wizardGrid wrap">
        <aside>
          <img className="stereo" src="/stereo.svg" alt="" />
          <h2>Einrichtung</h2>
          <ol>
            {steps.map((s, i) => (
              <li
                key={s}
                aria-current={i === step ? 'step' : undefined}
                className={i < step ? 'done' : ''}
              >
                <span>{i < step ? <Check size={16} /> : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="mobileProgress">Schritt {step + 1} von 4</div>
        </aside>
        <section className="setupBody">
          {!online ? (
            <>
              <h1>
                {data.connection === 'setup'
                  ? 'Musikserver verbinden'
                  : 'Musikserver nicht erreichbar'}
              </h1>
              <p>
                {data.message ||
                  'Öffne Music Assistant und aktiviere AirPlay. Trage danach im Unraid-Template die Server-URL und einen Zugriffstoken aus deinem Profil ein und übernimm die Änderungen.'}
              </p>
              <ServerLink data={data} />
              <button className="primary" disabled={wait} onClick={scan}>
                <RefreshCw size={18} />
                Verbindung prüfen
              </button>
            </>
          ) : (
            <>
              <h1>{prompts[step]}</h1>
              {step === 0 && (
                <>
                  <div className="scan">
                    <span>
                      <Wifi size={18} />
                      {count} von {data.players.length} verfügbar
                    </span>
                    <button
                      className="link"
                      onClick={scan}
                      disabled={pending || !!pair}
                    >
                      <RefreshCw size={16} className={wait ? 'spin' : ''} />
                      Aktualisieren
                    </button>
                  </div>
                  {!data.airplay && (
                    <p>Aktiviere den AirPlay-Anbieter in Music Assistant.</p>
                  )}
                  {!sorted.length && (
                    <p>
                      Music Assistant sucht fortlaufend nach AirPlay-Geräten.
                      Schalte deine Lautsprecher ein und verbinde sie mit
                      demselben Netzwerk. Die erste Suche kann einige Minuten
                      dauern.
                    </p>
                  )}
                  <div className="speakerList">
                    {sorted.map((p) => {
                      const owner = used(p),
                        chosen = Object.hasOwn(rooms, p.id)
                      const subtitle = [
                        p.model && p.model !== p.name ? p.model : 'AirPlay',
                        owner?.name ||
                          (p.pairing
                            ? 'Kopplung nötig'
                            : p.available
                              ? 'Verfügbar'
                              : 'Offline'),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                      return (
                        <div
                          key={p.id}
                          className={'device' + (chosen ? ' chosen' : '')}
                        >
                          <button
                            className="selectDevice"
                            aria-pressed={chosen}
                            disabled={
                              !!pair ||
                              pending ||
                              (!chosen && (!p.available || !!owner))
                            }
                            onClick={() => pick(p)}
                          >
                            <Speaker size={25} />
                            <span className="copy">
                              <strong>{p.name}</strong>
                              <small>{subtitle}</small>
                            </span>
                            {p.available && !owner && (
                              <span className="tick">
                                {chosen && <Check size={16} />}
                              </span>
                            )}
                          </button>
                          {p.pairing === 'pairing_required' ? (
                            <button
                              disabled={pending || !!pair}
                              className="link"
                              onClick={() => pairing({ speaker: p.id }, p)}
                            >
                              Koppeln
                            </button>
                          ) : p.pairing ? (
                            <ServerLink data={data}>Einrichten</ServerLink>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                  {pair && (
                    <form
                      className="pin"
                      onSubmit={(e) => {
                        e.preventDefault()
                        pairing({ ticket: pair.ticket, pin }, pair.player)
                      }}
                    >
                      <label>
                        PIN von {pair.player.name}
                        <input
                          autoFocus
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          pattern="[0-9]{4}"
                          maxLength={4}
                          value={pin}
                          onChange={(e) =>
                            setPin(e.target.value.replace(/\D/g, ''))
                          }
                          required
                        />
                      </label>
                      {pair.retry && (
                        <p role="alert">
                          PIN abgelehnt. Bitte den neuen Code eingeben.
                        </p>
                      )}
                      <button
                        className="link"
                        type="button"
                        disabled={wait}
                        onClick={() =>
                          pairing(
                            { ticket: pair.ticket, cancel: true },
                            pair.player,
                          )
                        }
                      >
                        Abbrechen
                      </button>
                      <button
                        className="primary"
                        disabled={wait || pin.length !== 4}
                      >
                        PIN bestätigen
                      </button>
                    </form>
                  )}
                  {selected.some(
                    (id) => !data.players.some((p) => p.id === id),
                  ) && (
                    <button className="link" onClick={() => setRooms({})}>
                      Auswahl zurücksetzen
                    </button>
                  )}
                  <div className="networkInfo">
                    <Airplay size={17} />
                    <span>
                      Gerät fehlt? Prüfe AirPlay und das gemeinsame WLAN.{' '}
                      <ServerLink data={data} />
                    </span>
                  </div>
                </>
              )}
              {step === 1 && (
                <>
                  <p>
                    Gleiche Raumnamen fassen mehrere Lautsprecher zusammen. Du
                    kannst später weitere Geräte hinzufügen.
                  </p>
                  {entries.map((p, i) => (
                    <label className="assign" key={selected[i]}>
                      <strong>{p?.name || 'Gerät nicht mehr verfügbar'}</strong>
                      {p?.model && <small>{p.model}</small>}
                      <input
                        maxLength={50}
                        list="roomList"
                        placeholder="Raumname"
                        value={rooms[selected[i]]}
                        onChange={(e) =>
                          setRooms({ ...rooms, [selected[i]]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                  <datalist id="roomList">
                    {[
                      ...new Set([...data.rooms.map((r) => r.name), ...names]),
                    ].map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </>
              )}
              {step === 2 && (
                <>
                  <p>
                    {canGroup
                      ? 'Gib einen Gruppennamen ein, um diese Räume gemeinsam anzusteuern. Lass das Feld für getrennte Wiedergabe leer.'
                      : 'Für eine Gruppe brauchst du mindestens zwei Räume. Du kannst sie später unter „Räume“ verbinden.'}
                  </p>
                  {names.map((n) => (
                    <div key={n} className="roomSummary">
                      <Speaker size={20} />
                      <div className="copy">
                        <strong>{n}</strong>
                        <small>
                          {entries
                            .filter(
                              (p, i) =>
                                simple(rooms[selected[i]]) === simple(n),
                            )
                            .map((p) => p?.name)
                            .join(', ')}
                        </small>
                      </div>
                    </div>
                  ))}
                  {canGroup && (
                    <label className="assign">
                      Gruppenname (optional)
                      <input
                        placeholder="Gruppenname"
                        maxLength={50}
                        value={group}
                        onChange={(e) => setGroup(e.target.value)}
                      />
                    </label>
                  )}
                  {conflict && (
                    <p role="alert">Dieser Name ist schon vergeben.</p>
                  )}
                </>
              )}
              {step === 3 && (
                <>
                  <p>
                    radio.de ist direkt verfügbar. Weitere Konten kannst du
                    jetzt oder später verbinden.
                  </p>
                  <SourcesSetup data={data} />
                </>
              )}
              {invalid && (
                <p role="alert">
                  Die Geräteauswahl hat sich geändert.{' '}
                  <button
                    className="link"
                    onClick={() => {
                      setRooms({})
                      jump(0)
                    }}
                  >
                    Erneut auswählen
                  </button>
                </p>
              )}
              {notice && <p role="status">{notice}</p>}
              {problem && <p role="alert">{problem}</p>}
              {!pair && (
                <div className="wizardActions">
                  {step > 0 && (
                    <button
                      disabled={pending}
                      onClick={() =>
                        jump(step === 3 && !selected.length ? 0 : step - 1)
                      }
                    >
                      <ChevronLeft size={17} />
                      Zurück
                    </button>
                  )}
                  <button
                    className="primary"
                    disabled={!allow || !!conflict}
                    onClick={() =>
                      step < 3
                        ? jump(step === 0 && !selected.length ? 3 : step + 1)
                        : save({
                            assignments,
                            group:
                              canGroup && group.trim()
                                ? group.trim()
                                : undefined,
                          })
                    }
                  >
                    {step === 3
                      ? busy
                        ? 'Speichern …'
                        : 'Einrichtung abschließen'
                      : 'Weiter'}
                    {step < 3 && <ChevronRight size={18} />}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
