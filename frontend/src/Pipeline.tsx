import { staff } from "./api"
import { useCallback, useEffect, useState, type FormEvent } from "react"
import { ArrowUpRight, ChevronLeft, ChevronRight, CalendarClock, Plus, Search } from "lucide-react"
import { date, post, request, type Lead } from "./api"
import { VisitProfile } from "./Visits"
import { ContactCard } from "./Response"

export const stages: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  visit_booked: "Visit Booked",
  visit_done: "Visit Done",
  booked: "Booked",
  lost: "Lost",
}
const closed = (l: Lead) => ["lost", "booked"].includes(l.stage)
const profile = (id: number) => "/?buyer=" + id

function Move({ lead, changed }: { lead: Lead; changed: () => void }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  if (closed(lead)) return <small>Closed opportunity</small>
  if (!lead.owner_id) return <a href={profile(lead.id)}>Assign a representative first</a>
  if (!open)
    return (
      <button className="link" onClick={() => setOpen(true)}>
        Change stage
      </button>
    )
  return (
    <form
      className="flow-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError("")
        const data = Object.fromEntries(new FormData(e.currentTarget))
        try {
          await post("leads/" + lead.id + "/stages", { ...data, stage_version: lead.stage_version })
          setOpen(false)
          changed()
        } catch (e) {
          setError((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label>
        Next stage
        <select required name="stage" defaultValue="">
          <option value="">Select stage</option>
          {lead.stage === "new" && lead.first_contact && <option value="contacted">Contacted</option>}
          {lead.stage === "contacted" && <option value="qualified">Qualified</option>}
          <option value="lost">Lost</option>
        </select>
      </label>
      {lead.stage === "new" && !lead.first_contact && (
        <small>Use Record contact to move to Contacted.</small>
      )}
      {lead.stage === "qualified" && <small>A confirmed visit is required to advance.</small>}
      <label>
        Stage reason
        <textarea
          name="reason"
          required
          minLength={5}
          maxLength={500}
          placeholder="Why is the stage changing?"
        />
      </label>
      <small>Recorded by {staff.name}. Lost closes open tasks.</small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        <button disabled={busy} className="primary">
          Save stage
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Column({ stage, filters, refresh, reportTotal }: {
  stage: string; filters: string; refresh: () => void; reportTotal: (stage: string, total: number) => void
}) {
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<{ items: Lead[]; total: number }>()
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    document.getElementById("lane-" + stage)?.parentElement?.scrollTo({ top: 0 })
    const timer = setTimeout(
      () =>
        request("leads?stage=" + stage + "&limit=8&page=" + page + "&" + filters)
          .then((r) => {
            if (active) {
              setRows(r)
              reportTotal(stage, r.total)
            }
          })
          .catch((e) => {
            if (active) setError(e.message)
          }),
      200,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [page, filters, stage, reportTotal])
  return (
    <section id={"lane-" + stage} className={"lane lane-" + stage} aria-label={stages[stage]}>
      <h2>
        <span />
        {stages[stage]} <b>{rows?.total ?? "…"}</b>
      </h2>
      {error ? (
        <p role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </p>
      ) : !rows ? (
        <p>Loading…</p>
      ) : !rows.total ? (
        <p>No buyers</p>
      ) : (
        <>
          {rows.items.map((l) => (
            <article className="deal" key={l.id}>
              <a href={profile(l.id)}>
                {l.name}
                <ArrowUpRight />
              </a>
              <p>
                {l.project_id} · {l.configuration || "Preference open"}
              </p>
              <strong>{l.budget || "Budget unspecified"}</strong>
              <p className="owner-line">{l.owner || "Unassigned"}</p>
              {l.stage === "new" && !l.first_contact && l.owner_id && (
                <ContactCard lead={l} changed={refresh} />
              )}
              <Move lead={l} changed={refresh} />
              {l.stage === "qualified" && (
                <a className="link" href={"/visits?buyer=" + l.id}>
                  Reserve visit
                </a>
              )}
              {l.stage === "visit_booked" && (
                <a className="link" href={"/visits?focus=" + l.id}>
                  Manage visit
                </a>
              )}
              {l.stage === "visit_done" && (
                <a className="link" href={profile(l.id)}>
                  Select unit
                </a>
              )}
              {l.unit_code && <strong>{l.unit_code}</strong>}
            </article>
          ))}
          {rows.total > 8 && (
            <div className="pager">
              <button disabled={page === 1} aria-label="Previous" onClick={() => setPage(page - 1)}>
                <ChevronLeft />
              </button>
              {page} / {Math.ceil(rows.total / 8)}
              <button
                disabled={page * 8 >= rows.total}
                aria-label="Next"
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function Pipeline() {
  const [q, setQ] = useState("")
  const [rep, setRep] = useState("")
  const [reps, setReps] = useState<{ id: number; name: string }[]>([])
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState("")
  const filters = new URLSearchParams({ q, owner_id: rep }).toString()
  const scope = filters + ":" + revision
  const [snapshot, setSnapshot] = useState<{ scope: string; totals: Record<string, number> }>()
  const reportTotal = useCallback((stage: string, total: number) => {
    setSnapshot((old) => {
      const totals = old?.scope === scope ? old.totals : {}
      return totals[stage] === total ? old : { scope, totals: { ...totals, [stage]: total } }
    })
  }, [scope])
  const totals = snapshot?.scope === scope ? snapshot.totals : undefined
  const chartReady = totals && Object.keys(totals).length === Object.keys(stages).length
  const stageMax = Math.max(0, ...Object.values(totals ?? {}))
  useEffect(() => {
    request("representatives")
      .then(setReps)
      .catch((e) => setError(e.message))
  }, [])
  return (
    <main className="workspace board">
      <div className="bar">
        <div>
          <h1>{staff.role === "rep" ? "My Pipeline" : "Pipeline"}</h1>
          <p>Track buyers from enquiry to booking</p>
        </div>
        <a className="secondary" href="/tasks">
          <CalendarClock />
          Follow-ups
        </a>
      </div>
      <div className="tools">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search buyers"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, phone or email"
          />
        </label>
        <select aria-label="Representative" value={rep} onChange={(e) => setRep(e.target.value)}>
          <option value="">All representatives</option>
          <option value="unassigned">Unassigned</option>
          {reps.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Jump to stage" className="stage-links">
        {Object.entries(stages).map(([key, name]) => (
          <button
            key={key}
            onClick={() => {
              const lane = document.getElementById("lane-" + key)
              lane?.parentElement?.scrollTo({ left: lane.offsetLeft, top: 0 })
            }}
          >
            <span>{name}</span>
            {chartReady && <QueueBar value={totals[key]} max={stageMax} />}
          </button>
        ))}
      </nav>
      <div className="lanes" tabIndex={0} aria-label="Pipeline columns">
        {Object.keys(stages).map((s) => (
          <Column
            key={s + filters + revision}
            filters={filters}
            stage={s}
            refresh={() => setRevision((v) => v + 1)}
            reportTotal={reportTotal}
          />
        ))}
      </div>
    </main>
  )
}

type History = {
  actor: string
  at: string
  previous: string
  stage: string
  reason: string
  version: number
}
type Task = {
  id: number
  lead_id: number
  buyer: string
  title: string
  description: string
  due: string
  state: string
  version: number
  representative: string
  overdue: boolean
  closed_at: string | null
  history: { at: string; action: string; due: string; owner: string }[]
}
type Result = { items: Task[]; counts: Record<string, number> }

function dueIso(value: FormDataEntryValue | null) {
  return new Date(value + ":00+05:30").toISOString()
}

function TaskRow({
  task: t,
  reload,
  detail = false,
}: {
  task: Task
  reload: () => void
  detail?: boolean
}) {
  const [edit, setEdit] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function update(action: string, due?: string) {
    setBusy(true)
    setError("")
    try {
      await request("tasks/" + t.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, version: t.version, due }),
      })
      setEdit(false)
      reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="task-row">
      <div>
        <span className={t.overdue ? "attention" : "stage"}>{t.overdue ? "Overdue" : t.state}</span>
        {!detail && <a href={profile(t.lead_id)}>{t.buyer} ↗</a>}
      </div>
      <h4>{t.title}</h4>
      <p>{t.description}</p>
      <small>
        {t.representative} · Due {date(t.due)} IST
      </small>
      {t.closed_at && (
        <p>
          {t.state} · {date(t.closed_at)} IST
        </p>
      )}
      {detail && (
        <details>
          <summary>Task history</summary>
          {t.history.map((h, i) => (
            <p key={i}>
              {date(h.at)} IST · {h.action} · {h.owner} · Due {date(h.due)} IST
            </p>
          ))}
        </details>
      )}
      {t.state === "pending" && (
        <div className="actions">
          <button disabled={busy} className="secondary" onClick={() => update("completed")}>
            Complete
          </button>
          <button disabled={busy} className="link" onClick={() => setEdit(!edit)}>
            Reschedule
          </button>
          <button disabled={busy} onClick={() => update("cancelled")}>
            Cancel task
          </button>
        </div>
      )}
      {edit && (
        <form
          className="flow-form"
          onSubmit={(e) => {
            e.preventDefault()
            update("rescheduled", dueIso(new FormData(e.currentTarget).get("due")))
          }}
        >
          <label>
            New due time (IST)
            <input name="due" required type="datetime-local" />
          </label>
          <button disabled={busy} className="primary">
            Save new time
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </article>
  )
}

export function BuyerFlow({ lead, changed }: { lead: Lead; changed: (l: Lead) => void }) {
  const [history, setHistory] = useState<History[]>([])
  const [tasks, setTasks] = useState<Task[]>()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const path = "leads/" + lead.id
  const reload = () =>
    Promise.all([request(path + "/stages"), request("tasks?lead_id=" + lead.id)])
      .then(([h, t]) => {
        setHistory(h)
        setTasks(t.items)
        setError("")
      })
      .catch((e) => setError(e.message))
  useEffect(() => {
    void reload()
  }, [lead.id, lead.stage_version, lead.version])
  const next = tasks?.find((t) => t.state === "pending")
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    const data = new FormData(e.currentTarget)
    try {
      await post(path + "/tasks", { ...Object.fromEntries(data), due: dueIso(data.get("due")) })
      setAdding(false)
      await reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="buyer-flow">
      <p>
        {[lead.configuration, lead.budget, lead.timeline].filter(Boolean).join(" · ") ||
          "Qualification details not supplied"}
      </p>
      <p>{lead.notes}</p>
      <Move
        key={lead.stage_version}
        lead={lead}
        changed={() =>
          request(path)
            .then(changed)
            .catch((e) => setError(e.message))
        }
      />
      <VisitProfile lead={lead} changed={changed} />
      <h3>Stage history</h3>
      <p>New · {date(lead.created)} IST</p>
      {history.map((h) => (
        <div className="entry" key={h.version}>
          <strong>
            {stages[h.previous]} → {stages[h.stage]}
          </strong>
          <p>{h.reason}</p>
          <small>
            {h.actor} · {date(h.at)} IST
          </small>
        </div>
      ))}
      <div className="bar">
        <h3>Follow-ups</h3>
        {!closed(lead) && lead.owner && (
          <button className="secondary" onClick={() => setAdding(!adding)}>
            <Plus size={15} />
            Add follow-up
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {adding && (
        <form className="flow-form" onSubmit={add}>
          <p>Assigned to {lead.owner}</p>
          <label>
            Task title
            <input required name="title" maxLength={140} />
          </label>
          <label>
            Description
            <textarea name="description" required maxLength={2000} />
          </label>
          <label>
            Due time (IST)
            <input name="due" type="datetime-local" required />
          </label>
          <button className="primary" disabled={busy}>
            Save task
          </button>
        </form>
      )}
      {!tasks ? (
        "Loading…"
      ) : next ? (
        <p className="summary">
          Next · {next.title} · {date(next.due)} IST
        </p>
      ) : (
        <p>No pending follow-ups</p>
      )}
      {tasks?.map((t) => <TaskRow key={t.id} task={t} reload={reload} detail />)}
    </section>
  )
}

const taskViews = ["today", "upcoming", "overdue", "completed", "cancelled"] as const

function QueueBar({ value, max }: { value: number; max: number }) {
  return (
    <span className="queue-bar">
      <b>{value.toLocaleString("en-IN")}</b>
      <span className="queue-bar-track" aria-hidden="true">
        <span style={{ width: (max ? 100 * value / max : 0) + "%" }} />
      </span>
    </span>
  )
}

export function Tasks() {
  const [view, setView] = useState(location.search === "?view=overdue" ? "overdue" : "today")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Result>()
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision((n) => n + 1)
  const [counts, setCounts] = useState<Result["counts"]>()
  const queueMax = Math.max(0, ...taskViews.map((key) => counts?.[key] ?? 0))
  useEffect(() => {
    let active = true
    const load = () =>
      request("tasks?view=" + view + "&page=" + page)
        .then((r) => {
          if (active) {
            if (page > 1 && !r.items.length) setPage(page - 1)
            setData(r)
            setCounts(r.counts)
            setError("")
          }
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
    void load()
    const timer = setInterval(load, 15000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [page, view, revision])
  return (
    <main className="workspace follow">
      <div className="bar">
        <div>
          <h1>Follow-ups</h1>
          <p>All times in India Standard Time</p>
        </div>
        <a className="secondary" href="/buyers">
          Open leads
        </a>
      </div>
      <section className="panel">
        <div className="task-views">
          {taskViews.map((v) => (
            <button
              key={v}
              aria-pressed={v === view}
              onClick={() => {
                setData(undefined)
                setPage(1)
                setView(v)
                refresh()
              }}
            >
              <span>{v}</span>
              {counts && <QueueBar value={counts[v] ?? 0} max={queueMax} />}
            </button>
          ))}
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
            <button onClick={refresh}>Retry</button>
          </p>
        ) : !data ? (
          <p className="empty">Loading…</p>
        ) : !data.items.length ? (
          <p className="empty">No {view} tasks. Create a follow-up from a buyer profile.</p>
        ) : (
          data.items.map((t) => <TaskRow key={t.id} task={t} reload={refresh} />)
        )}
        {data && data.counts[view] > 30 && (
          <div className="pager">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            {page}
            <button disabled={page * 30 >= data.counts[view]} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
