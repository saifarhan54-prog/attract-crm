import { staff } from "./api"
import { useEffect, useState, type FormEvent } from "react"
import {
  Bell,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  Clock3,
  Ellipsis,
  Plus,
  UserX,
  X,
} from "lucide-react"
import { date, post, request, type Lead } from "./api"
import "./visits.css"

type Range = { starts: string; ends: string }
type Slot = Range & {
  id: number
  capacity: number
  enabled: boolean
  available: number
  reserved: number
}
const statuses = {
  confirmed: ["Confirmed", CalendarCheck],
  completed: ["Completed", CircleCheck],
  no_show: ["No-show", UserX],
  cancelled: ["Cancelled", CircleMinus],
} as const
type Visit = Range & {
  id: number
  lead_id: number
  slot_id: number
  buyer: string
  representative: string
  state: keyof typeof statuses
  notes: string
  prior_id: number | null
  reserved: string
  reminder_state: string
  reminder_due: string
  history: { at: string; action: string; reason: string }[]
}
type Unit = { code: string; tower: string; configuration: string; status: string; allocated_at: string }
const query = new URLSearchParams(location.search)
const istDay = (ms = Date.now()) => new Date(ms + 19800000).toISOString().slice(0, 10)
const shift = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const dayLabel = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
const clock = (s: string) =>
  new Date(s).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    ...(new Date(s).getUTCSeconds() ? { second: "2-digit" } : {}),
  })
const range = (v: Range) =>
  clock(v.starts) +
  " – " +
  (istDay(Date.parse(v.starts)) !== istDay(Date.parse(v.ends))
    ? dayLabel(istDay(Date.parse(v.ends))) + " "
    : "") +
  clock(v.ends)
const update = (path: string, data: unknown, method = "PATCH") =>
  request(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
function Reason() {
  return (
    <label>
      Reason
      <textarea
        name="reason"
        required
        minLength={5}
        maxLength={500}
        rows={2}
        placeholder="Record the buyer’s decision or visit outcome"
      />
    </label>
  )
}
function Status({ visit: v }: { visit: Visit }) {
  const [name, Icon] = statuses[v.state]
  return (
    <span className={"v-tag " + v.state}>
      <Icon />
      {name}
    </span>
  )
}
function Details({ visit: v }: { visit: Visit }) {
  return (
    <div className="v-details">
      <Status visit={v} />
      <strong>
        {dayLabel(istDay(Date.parse(v.starts)))} · {range(v)} IST
      </strong>
      <p>
        Visit #{v.id} · {v.representative}
        {v.prior_id && " · Replaces #" + v.prior_id}
      </p>
      {v.notes && <p>{v.notes}</p>}
      <span className={"v-tag " + (v.reminder_state === "pending" ? "priority" : "")}>
        <Bell />
        Reminder {v.reminder_state}
        {v.reminder_state === "pending" && " · " + date(v.reminder_due) + " IST"}
      </span>
      <details>
        <summary>Visit history</summary>
        {v.history.map((h) => (
          <p key={h.action}>
            <b>{h.action.replace("_", " ")}</b> · {date(h.at)} IST
            <br />
            {h.reason}
          </p>
        ))}
      </details>
    </div>
  )
}

export function VisitProfile({ lead, changed }: { lead: Lead; changed: (l: Lead) => void }) {
  const [rows, setRows] = useState<Visit[]>()
  const [units, setUnits] = useState<Unit[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    Promise.all([
      request("visits?lead_id=" + lead.id),
      lead.stage === "visit_done" || lead.unit_code
        ? request("projects/" + lead.project_id + "/units")
        : [],
    ])
      .then(([v, u]) => {
        if (active) {
          setRows(v)
          setUnits(u)
        }
      })
      .catch((e) => setError(e.message))
    return () => {
      active = false
    }
  }, [lead.id, lead.stage_version])
  const unit = units.find((u) => u.code === lead.unit_code)
  async function allocate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const path = "leads/" + lead.id
    setBusy(true)
    setError("")
    try {
      await post(path + "/booking", {
        ...Object.fromEntries(new FormData(e.currentTarget)),
        stage_version: lead.stage_version,
      })
      changed(await request(path))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <h3>Site visits</h3>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {rows?.length === 0 && <p>No site visits recorded</p>}
      {rows
        ?.slice()
        .reverse()
        .map((v) => (
          <div key={v.id}>
            <Details visit={v} />
            {v.state === "confirmed" && (
              <a className="link" href={"/visits?focus=" + lead.id}>
                Manage visit
              </a>
            )}
          </div>
        ))}
      {["qualified", "visit_done"].includes(lead.stage) && (
        <a className="link" href={"/visits?buyer=" + lead.id}>
          {lead.stage === "qualified" ? "Reserve visit" : "Schedule repeat visit"}
        </a>
      )}
      {lead.stage === "visit_done" && (
        <form className="flow-form" onSubmit={allocate}>
          <label>
            Property unit
            <select name="unit_code" required defaultValue="">
              <option value="">Select available unit</option>
              {units.map((u) => (
                <option key={u.code} value={u.code} disabled={u.status !== "available"}>
                  {u.code} · {u.tower} · {u.configuration} · {u.status}
                </option>
              ))}
            </select>
          </label>
          <Reason />
          <button disabled={busy} className="primary">
            Book unit
          </button>
        </form>
      )}
      {unit && (
        <div className="summary">
          <b>Booked · {unit.code}</b>
          <p>
            {unit.tower} · {unit.configuration} · {date(unit.allocated_at)} IST
          </p>
        </div>
      )}
    </section>
  )
}

function BuyerPicker({ project }: { project: string }) {
  const [q, setQ] = useState("")
  const [list, setList] = useState<Lead[]>([])
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    const timer = setTimeout(
      () =>
        request(
          "leads?stage=qualified&project_id=" +
            encodeURIComponent(project) +
            "&q=" +
            encodeURIComponent(q),
        )
          .then((d) => {
            if (active) setList(d.items)
          })
          .catch((e) => setError(e.message)),
      180,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [q, project])
  return (
    <>
      <label>
        Find qualified buyer
        <input
          type="search"
          placeholder="Name, phone or email"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setList([])
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <label>
        Buyer
        <select required name="lead_id" defaultValue="">
          <option value="">{list.length ? "Select buyer" : "No matching buyers"}</option>
          {list.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} · {l.phone} · {l.owner}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
type Panel =
  | { mode: "add"; day: string }
  | { mode: "edit" | "reserve"; slot: Slot }
  | { mode: "settings" }
  | { mode: "visit"; visit: Visit }
const titles = {
  add: "Add slot",
  edit: "Slot settings",
  reserve: "Reserve visit",
  settings: "Visit reminders",
  visit: "Visit details",
}
export function Visits() {
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [project, setProject] = useState("")
  const [day, setDay] = useState(istDay())
  const [days, setDays] = useState(7)
  const [activity, setActivity] = useState("all")
  const [representative, setRepresentative] = useState("")
  const [search, setSearch] = useState("")
  const [followups, setFollowups] = useState<
    { id: number; lead_id: number; title: string; buyer: string; representative: string | null; due: string; overdue: boolean }[]
  >([])
  const admin = staff.role === "admin"
  const [slots, setSlots] = useState<Slot[]>()
  const [visits, setVisits] = useState<Visit[]>([])
  const [panel, open] = useState<Panel>()
  const [buyer, setBuyer] = useState<Lead>()
  const [prior, setPrior] = useState<number>()
  const [seconds, setSeconds] = useState<number>()
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [issue, setIssue] = useState("")
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState(false)
  const [revision, reload] = useState(0)
  const base = "projects/" + encodeURIComponent(project)
  const dates = Array.from({ length: days }, (_, i) => shift(day, i))
  const selected = Number(query.get("focus") || query.get("buyer"))
  useEffect(() => {
    Promise.all([
      request("projects"),
      admin ? request("visit-settings") : null,
      selected ? request("leads/" + selected) : null,
    ])
      .then(([p, s, l]) => {
        setProjects(p)
        setProject(l?.project_id || p[0]?.id || "")
        setSeconds(s?.reminder_seconds)
        if (query.has("buyer")) setBuyer(l)
      })
      .catch((e) => setError(e.message))
  }, [selected])
  useEffect(() => {
    if (!project) return
    let active = true
    setSlots(undefined)
    async function load() {
      try {
        const [tasks, s, v] = await Promise.all([
          request("tasks?day=" + day + "&days=" + days + "&project_id=" + encodeURIComponent(project)),
          request(base + "/slots?day=" + day + "&days=" + days),
          request("visits?project_id=" + encodeURIComponent(project)),
        ])
        if (active) {
          setFollowups(tasks.items)
          setSlots(s)
          setVisits(v)
          setError("")
        }
      } catch (e) {
        if (active) setError((e as Error).message)
      }
    }
    void load()
    const timer = setInterval(load, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [base, project, day, days, revision])
  useEffect(() => {
    if (query.has("focus")) {
      const v = visits.find((v) => v.lead_id === selected && v.state === "confirmed")
      if (v) {
        setDay(istDay(Date.parse(v.starts)))
        open({ mode: "visit", visit: v })
        query.delete("focus")
        window.history.replaceState(null, "", "/visits")
      }
    }
  }, [visits, selected])
  function clearBuyer() {
    query.delete("buyer")
    setBuyer(undefined)
    setPrior(undefined)
    window.history.replaceState(null, "", "/visits")
  }
  function close() {
    open(undefined)
    setIssue("")
  }
  async function reschedule(v: Visit) {
    setBusy(true)
    try {
      const l = await request("leads/" + v.lead_id)
      if (!["qualified", "visit_booked", "visit_done"].includes(l.stage))
        throw Error("This opportunity is closed.")
      setBuyer(l)
      setPrior(v.id)
      setMessage("")
      setDay(istDay())
      close()
      window.scrollTo(0, 0)
    } catch (e) {
      setIssue((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!panel || busy) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setIssue("")
    setMessage("")
    try {
      switch (panel.mode) {
        case "add": {
          const at = (t: FormDataEntryValue) => panel.day + "T" + t + "+05:30"
          await post(base + "/slots", {
            starts: at(data.start),
            ends: at(data.end),
            capacity: Number(data.capacity),
          })
          setMessage("Slot added · " + dayLabel(panel.day))
          break
        }
        case "edit":
          await update("slots/" + panel.slot.id, {
            capacity: Number(data.capacity),
            enabled: data.enabled === "on",
          })
          setMessage("Slot updated")
          break
        case "settings":
          await update("visit-settings", { reminder_seconds: Number(data.seconds) }, "PUT")
          setSeconds(Number(data.seconds))
          setMessage("Reminder saved for new reservations")
          break
        case "reserve": {
          const result = await post("visits", {
            lead_id: buyer?.id || Number(data.lead_id),
            slot_id: panel.slot.id,
            prior_id: prior,
            reason: data.reason,
            notes: data.notes,
          })
          setMessage("Visit #" + result.id + " confirmed · " + date(panel.slot.starts) + " IST")
          clearBuyer()
          setHistory(false)
          break
        }
        case "visit":
          await update("visits/" + panel.visit.id, { state: data.state, reason: data.reason })
          setMessage(panel.visit.buyer + " · " + statuses[data.state as keyof typeof statuses][0])
          setHistory(true)
          break
      }
      close()
      reload((n) => n + 1)
    } catch (e) {
      setIssue((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const v =
    panel?.mode === "visit" ? (visits.find((row) => row.id === panel.visit.id) ?? panel.visit) : null
  const names = new Set<string>()
  for (const item of [...visits, ...followups]) {
    if (item.representative) names.add(item.representative)
  }
  if (representative) names.add(representative)
  const term = search.trim().toLowerCase()
  const matches = (row: { buyer: string; representative: string | null }) =>
    (!representative || representative === row.representative) && row.buyer.toLowerCase().includes(term)
  const filtered = Boolean(term || representative || activity !== "all")
  const showVisits = !["tasks", "overdue", "available"].includes(activity)
  const shownVisits = visits.filter(a => showVisits && matches(a) &&
    (activity === "all" || activity === "visits" || a.state === activity))
  const shownTasks = followups.filter(t => matches(t) &&
    (activity === "all" || activity === "tasks" || (activity === "overdue" && t.overdue)))
  const occupied = new Set(shownVisits.map(a => a.slot_id))
  const workByDay = new Map(dates.map((d) => {
    const tasks = shownTasks.filter((t) => istDay(Date.parse(t.due)) === d)
    const visitCount = shownVisits.filter((v) => istDay(Date.parse(v.starts)) === d).length
    return [d, { tasks, visitCount }] as const
  }))
  const peakWork = Math.max(0, ...Array.from(workByDay.values(), ({ tasks, visitCount }) => tasks.length + visitCount))
  const agenda = shownVisits.filter(a =>
    activity === "all" || activity === "visits" ? (a.state === "confirmed") !== history : true)
  if (history) agenda.reverse()
  return (
    <main className="workspace visit-page">
      <div className="bar">
        <div>
          <h1>{staff.role === "rep" ? "My Calendar" : "Calendar"}</h1>
          <p>Site visits & pending follow-ups · IST</p>
        </div>
        <div className="actions">
          <select
            aria-label="Project"
            value={project}
            disabled={!!buyer}
            onChange={(e) => {
              setProject(e.target.value)
              setVisits([])
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {admin && (
            <>
              <button
                className="secondary"
                disabled={!seconds}
                onClick={() => open({ mode: "settings" })}
              >
                <Bell />
                Reminders
              </button>
              <button className="primary" disabled={!project} onClick={() => open({ mode: "add", day })}>
                <Plus />
                Add slot
              </button>
            </>
          )}
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <div className="summary actions" role="status">
          <CircleCheck />
          {message}
          <button aria-label="Dismiss" onClick={() => setMessage("")}>
            <X />
          </button>
        </div>
      )}
      {buyer && (
        <div className="summary bar">
          <strong>
            {prior ? "Reschedule #" + prior : "Reserve"} · {buyer.name} · Choose an available slot
          </strong>
          <button onClick={clearBuyer}>Cancel selection</button>
        </div>
      )}
      <section className="panel">
        <div className="bar v-toolbar">
          <div className="actions">
            <button className="secondary" onClick={() => setDay(istDay())}>
              Today
            </button>
            <button aria-label="Previous period" onClick={() => setDay(shift(day, -days))}>
              <ChevronLeft />
            </button>
            <button aria-label="Next period" onClick={() => setDay(shift(day, days))}>
              <ChevronRight />
            </button>
            <input
              aria-label="Calendar start"
              type="date"
              value={day}
              onChange={(e) => {
                if (e.target.value) setDay(e.target.value)
              }}
            />
          </div>
          <div className="v-switch">
            {[1, 7].map((n) => (
              <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
                {n === 1 ? "Day" : "Week"}
              </button>
            ))}
          </div>
        </div>
        <div className="v-filters" role="group" aria-label="Calendar filters">
          <select aria-label="Activity" value={activity} onChange={e => {
            setActivity(e.target.value)
            if (e.target.value === "available") {
              setSearch("")
              setRepresentative("")
            }
          }}>
            <option value="all">All activities</option>
            <option value="visits">Visits only</option>
            {Object.entries(statuses).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
            <option value="tasks">Follow-ups only</option>
            <option value="overdue">Overdue follow-ups</option>
            <option value="available">Available slots</option>
          </select>
          {activity !== "available" && <>
            {staff.role !== "rep" && <select aria-label="Representative" value={representative} onChange={e => setRepresentative(e.target.value)}>
              <option value="">All representatives</option>
              {[...names].sort().map(name => <option key={name}>{name}</option>)}
            </select>}
            <input type="search" aria-label="Search calendar by buyer" placeholder="Search buyer name" value={search} onChange={e => setSearch(e.target.value)} />
          </>}
          {filtered && <button className="link" onClick={() => {
            setActivity("all")
            setSearch("")
            setRepresentative("")
          }}>Clear filters</button>}
        </div>
        {!slots ? (
          <p className="empty">{error ? "Calendar unavailable" : "Loading calendar…"}</p>
        ) : (
          <div className={days === 7 ? "v-grid weekly" : "v-grid"}>
            {dates.map((d) => {
              const items = slots.filter(s => istDay(Date.parse(s.starts)) === d &&
                (!filtered || (activity === "available" ? s.available > 0 : occupied.has(s.id))))
              const workload = workByDay.get(d)
              return (
                <section className="v-day" key={d}>
                  <button
                    className="v-date"
                    aria-current={d === istDay() ? "date" : undefined}
                    onClick={() => {
                      setDay(d)
                      setDays(1)
                    }}
                  >
                    {dayLabel(d)}
                  </button>
                  {days === 7 && workload && peakWork > 0 && (
                    <div className="v-day-load">
                      <small>{workload.visitCount} visits · {workload.tasks.length} follow-ups</small>
                      <span className="v-day-load-track" aria-hidden="true">
                        <span style={{ width: 100 * workload.visitCount / peakWork + "%" }} />
                        <span style={{ width: 100 * workload.tasks.length / peakWork + "%" }} />
                      </span>
                    </div>
                  )}
                  {filtered && !items.length && !workload?.tasks.length && <small>No matches</small>}
                  {workload?.tasks
                    .map((t) => (
                      <a
                        className={"v-event " + (t.overdue ? "no_show" : "priority")}
                        key={t.id}
                        href={"/?buyer=" + t.lead_id}
                      >
                        <span className="actions">
                          <Clock3 />
                          {t.overdue ? "Overdue" : "Follow-up"} · {clock(t.due)}
                        </span>
                        <b>{t.buyer}</b>
                        {t.title}
                      </a>
                    ))}
                  {items.map((s) => (
                    <div key={s.id} className="v-slot">
                      <div className="bar">
                        <strong>{range(s)}</strong>
                        {admin && Date.parse(s.starts) > Date.now() && (
                          <button
                            aria-label={"Edit slot " + s.id}
                            onClick={() => open({ mode: "edit", slot: s })}
                          >
                            <Ellipsis />
                          </button>
                        )}
                      </div>
                      {shownVisits
                        .filter((a) => a.slot_id === s.id)
                        .map((a) => (
                          <button
                            key={a.id}
                            className={"v-event " + a.state}
                            onClick={() => open({ mode: "visit", visit: a })}
                          >
                            <Status visit={a} />
                            <b>{a.buyer}</b>
                            {a.reminder_state === "pending" && (
                              <span
                                className="v-tag priority"
                                aria-label={"Reminder " + date(a.reminder_due) + " IST"}
                                title={"Reminder " + date(a.reminder_due) + " IST"}
                              >
                                <Bell />
                                {clock(a.reminder_due)}
                              </span>
                            )}
                          </button>
                        ))}
                      {(!filtered || activity === "available") && (s.available > 0 ? (
                        <button className="v-free" onClick={() => open({ mode: "reserve", slot: s })}>
                          <CircleDashed />
                          {s.available} available
                        </button>
                      ) : (
                        <small>
                          {!s.enabled ? "Paused" : s.reserved === s.capacity ? "Full" : "Closed"}
                        </small>
                      ))}
                    </div>
                  ))}
                  {admin && (
                    <button
                      className="v-add"
                      aria-label={"Add slot " + d}
                      onClick={() => open({ mode: "add", day: d })}
                    >
                      <Plus />
                      Slot
                    </button>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </section>
      {showVisits && <section className="panel">
        <div className="bar v-toolbar">
          <h2 className="actions">
            <CalendarDays />
            Appointments · All dates
          </h2>
          {(activity === "all" || activity === "visits") && <div className="v-switch">
            <button aria-pressed={!history} onClick={() => setHistory(false)}>
              Upcoming & open
            </button>
            <button aria-pressed={history} onClick={() => setHistory(true)}>
              History
            </button>
          </div>}
        </div>
        {!agenda.length && (
          <p className="empty">{filtered ? "No matching appointments" : history ? "No visit history" : "No open reservations"}</p>
        )}
        {agenda.map((a) => (
          <button className="v-agenda" key={a.id} onClick={() => open({ mode: "visit", visit: a })}>
            <span>
              {dayLabel(istDay(Date.parse(a.starts)))} · {range(a)}
            </span>
            <strong>{a.buyer}</strong>
            <span>{a.representative}</span>
            <Status visit={a} />
            {a.state === "confirmed" && Date.parse(a.ends) <= Date.now() && (
              <span className="v-tag priority">
                <Clock3 />
                Outcome due
              </span>
            )}
            <ChevronRight />
          </button>
        ))}
      </section>}

      {panel && (
        <dialog
          aria-label={titles[panel.mode]}
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onCancel={close}
        >
          <div className="bar">
            <h2>{titles[panel.mode]}</h2>
            <button aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
          <form className="v-form" onSubmit={save}>
            {panel.mode === "settings" && (
              <>
                <label>
                  Seconds before start
                  <input
                    name="seconds"
                    type="number"
                    min={1}
                    max={86400}
                    required
                    defaultValue={seconds}
                  />
                </label>
                <p>Applies to new reservations. Use 900 for 15 minutes. In-app reminders only.</p>
              </>
            )}
            {panel.mode === "add" && (
              <>
                <strong>{dayLabel(panel.day)} · IST</strong>
                <div className="fields">
                  <label>
                    Start
                    <input type="time" name="start" step={1} required />
                  </label>
                  <label>
                    End
                    <input type="time" name="end" step={1} required />
                  </label>
                </div>
              </>
            )}
            {"slot" in panel && (
              <strong>
                {dayLabel(istDay(Date.parse(panel.slot.starts)))} · {range(panel.slot)} IST
              </strong>
            )}
            {(panel.mode === "add" || panel.mode === "edit") && (
              <label>
                Capacity
                <input
                  type="number"
                  name="capacity"
                  required
                  min={1}
                  max={100}
                  defaultValue={panel.mode === "edit" ? panel.slot.capacity : 1}
                />
              </label>
            )}
            {panel.mode === "edit" && (
              <label className="actions">
                <input name="enabled" type="checkbox" defaultChecked={panel.slot.enabled} />
                Accept new reservations
              </label>
            )}
            {panel.mode === "reserve" && (
              <>
                {buyer ? (
                  <strong>
                    {buyer.name} · {buyer.owner}
                  </strong>
                ) : (
                  <BuyerPicker project={project} />
                )}
                <label>
                  Notes (optional)
                  <textarea name="notes" maxLength={1000} />
                </label>
                <Reason />
              </>
            )}
            {v && (
              <>
                <a className="link" href={"/?buyer=" + v.lead_id}>
                  {v.buyer} ↗
                </a>
                <Details visit={v} />
                {v.state !== "completed" &&
                  !visits.some(
                    (a) =>
                      a.prior_id === v.id ||
                      (a.lead_id === v.lead_id && a.id !== v.id && a.state === "confirmed"),
                  ) && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => reschedule(v)}
                    >
                      <CalendarDays />
                      Reschedule
                    </button>
                  )}
                {v.state === "confirmed" && (
                  <>
                    <label>
                      Visit outcome
                      <select name="state" required defaultValue="">
                        <option value="">Choose outcome</option>
                        <option value="completed" disabled={Date.now() < Date.parse(v.starts)}>
                          Completed · from start
                        </option>
                        <option value="no_show" disabled={Date.now() < Date.parse(v.ends)}>
                          No-show · after end
                        </option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </label>
                    <Reason />
                  </>
                )}
              </>
            )}
            {issue && (
              <p className="error" role="alert">
                {issue}
              </p>
            )}
            {(!v || v.state === "confirmed") && (
              <button className="primary" disabled={busy}>
                {panel.mode === "reserve"
                  ? prior
                    ? "Confirm reschedule"
                    : "Confirm visit"
                  : v
                    ? "Save outcome"
                    : "Save"}
              </button>
            )}
          </form>
        </dialog>
      )}
    </main>
  )
}
