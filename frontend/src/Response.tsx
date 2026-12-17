import { useEffect, useState } from "react"
import { ArrowRight, Bell, CalendarCheck, CalendarClock, Check, CheckCheck, Clock3, ShieldAlert } from "lucide-react"
import { post, request, type Lead } from "./api"
import "./response.css"

type Notice = {
  id: number
  buyer: string
  lead_id: number
  representative: string | null
  reason: string
  elapsed: number
  sent: string
  seen: string | null
  kind: string
}
type Inbox = { unread: number }
type NotificationPage = {
  items: Notice[]
  unread: number
  matching_unread: number
  total: number
  limit: number
  offset: number
  has_more: boolean
  categories: string[]
}
type Times = { alert_seconds: number; replace_seconds: number }

const stamp = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium",
  }) + " IST"
const duration = (seconds: number) =>
  seconds > 0 && seconds < 1 ? "<1s" : Math.floor(seconds / 60) + "m " + Math.floor(seconds % 60) + "s"

type NoticeCategory = "response" | "visits"

function noticeTitle(kind: string) {
  if (kind === "alert") return "First response deadline missed"
  if (kind === "reassigned") return "Buyer reassigned after missed deadline"
  if (kind === "blocked") return "Response escalation needs review"
  if (kind.startsWith("visit_confirmation:")) return "Site visit confirmed"
  if (kind.startsWith("visit_reminder:")) return "Site visit reminder"
  return "Notification update"
}

function noticeDescription(notice: Notice) {
  if (notice.kind === "alert") {
    return notice.representative
      ? `No first response was recorded by the deadline while assigned to ${notice.representative}.`
      : "No first response was recorded by the deadline; the buyer was unassigned."
  }
  if (notice.kind === "reassigned") {
    const assigned = notice.reason.match(/Assigned to (.+)$/)?.[1]
    return `The second response deadline was missed.${assigned ? ` Reassigned to ${assigned}.` : ""}${notice.representative ? ` Previous representative: ${notice.representative}.` : ""}`
  }
  if (notice.kind === "blocked") {
    return `The second response deadline was missed. No eligible representative was available.${notice.representative ? ` Previous representative: ${notice.representative}.` : ""} Manager review is required.`
  }
  if (notice.kind.startsWith("visit_")) {
    return notice.reason.split(" · ").slice(1).join(" · ") || notice.reason
  }
  return notice.reason
}

function noticeIcon(kind: string) {
  if (kind === "blocked") return ShieldAlert
  if (kind === "alert" || kind === "reassigned") return Clock3
  if (kind.startsWith("visit_confirmation:")) return CalendarCheck
  if (kind.startsWith("visit_reminder:")) return CalendarClock
  return Bell
}

function noticeLink(notice: Notice) {
  return notice.kind.startsWith("visit_")
    ? `/visits?focus=${notice.lead_id}`
    : `/?buyer=${notice.lead_id}`
}

function relativeTime(value: string) {
  const seconds = Math.round((Date.parse(value) - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second")
  const minutes = Math.round(seconds / 60)
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour")
  return formatter.format(Math.round(hours / 24), "day")
}

function istDay(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value))
}

function groupLabel(value: string) {
  const today = istDay(new Date().toISOString())
  const yesterday = new Date(`${today}T00:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const yesterdayKey = yesterday.toISOString().slice(0, 10)
  const day = istDay(value)
  return day === today ? "Today" : day === yesterdayKey ? "Yesterday" : "Earlier"
}

export function Indicator({ lead }: { lead: Lead }) {
  if (lead.first_contact)
    return <span className="available">Responded · {duration(lead.response_seconds!)}</span>
  if (["lost", "booked"].includes(lead.stage)) return <small>Closed</small>
  if (!lead.alert_due) return <small>Legacy · no timer</small>
  const overdue = Date.parse(lead.alert_due) <= Date.now()
  return (
    <span className={overdue ? "attention" : "stage"}>
      {lead.escalation === "blocked"
        ? "Manager review"
        : lead.escalation === "reassigned"
          ? "Reassigned · overdue"
          : overdue
            ? "Overdue"
            : "Due"}{" "}
      · {new Date(lead.alert_due).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
    </span>
  )
}

export function ContactCard({ lead, changed }: { lead: Lead; changed: (l: Lead) => void }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <section className="response-card">
      <h3>First response</h3>
      <Indicator lead={lead} />
      {lead.first_contact ? (
        <>
          <p>
            {stamp(lead.first_contact)} · {lead.contact_channel}
          </p>
          <p>{lead.contact_note}</p>
        </>
      ) : ["lost", "booked"].includes(lead.stage) ? null : (
        <>
          {lead.alert_due && lead.replace_due ? (
            <>
              <p>Alert due · {stamp(lead.alert_due)}</p>
              <p>Reassignment deadline · {stamp(lead.replace_due)}</p>
            </>
          ) : (
            <p>Predates response tracking. Prior contact is unknown.</p>
          )}
          {!open ? (
            <button className="primary" onClick={() => setOpen(true)}>
              Record contact
            </button>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setBusy(true)
                setError("")
                const data = Object.fromEntries(new FormData(e.currentTarget))
                try {
                  await post("leads/" + lead.id + "/contacts", {
                    ...data,
                    stage_version: lead.stage_version,
                  })
                  changed(await request("leads/" + lead.id))
                } catch (err) {
                  setError((err as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <p>Record a successful conversation only. This stops pending escalation.</p>
              <label>
                Channel
                <select name="channel">
                  <option>Phone</option>
                  <option>Email</option>
                  <option>In person</option>
                  <option>WhatsApp</option>
                </select>
              </label>
              <label>
                Contact note and stage reason
                <input required minLength={5} name="note" maxLength={500} />
              </label>
              <div className="actions">
                <button className="primary" disabled={busy}>
                  Confirm contact
                </button>
                <button type="button" disabled={busy} onClick={() => setOpen(false)}>
                  Cancel
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
            </form>
          )}
        </>
      )}
    </section>
  )
}

export function useInbox() {
  const [box, setBox] = useState<Inbox>()
  const [error, setError] = useState("")
  async function reload() {
    try {
      setBox(await request("notifications?limit=1"))
      setError("")
    } catch (err) {
      setError((err as Error).message)
    }
  }
  useEffect(() => {
    void reload()
    const timer = setInterval(reload, 5000)
    return () => clearInterval(timer)
  }, [])
  return { box, error, reload }
}

export function Notifications({ inbox }: { inbox: ReturnType<typeof useInbox> }) {
  const { box, error, reload } = inbox
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [category, setCategory] = useState<NoticeCategory | "all">("all")
  const [page, setPage] = useState<NotificationPage>()
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [issue, setIssue] = useState("")
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    const query = new URLSearchParams({ limit: "25", offset: "0", unread_only: String(onlyUnread) })
    if (category !== "all") query.set("category", category)
    request("notifications?" + query.toString()).then((result: NotificationPage) => {
      if (active) setPage(result)
    }).catch((err) => {
      if (active) setIssue((err as Error).message)
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [onlyUnread, category, version])
  async function changeRead(id: number, seen: boolean) {
    setIssue("")
    try {
      await request(`notifications/${id}?seen=${seen}`, { method: "PATCH" })
      await reload()
      setVersion((v) => v + 1)
    } catch (err) { setIssue((err as Error).message) }
  }
  async function loadMore() {
    if (!page) return
    setMore(true); setIssue("")
    const query = new URLSearchParams({ limit: "25", offset: String(page.items.length), unread_only: String(onlyUnread) })
    if (category !== "all") query.set("category", category)
    try {
      const next: NotificationPage = await request("notifications?" + query.toString())
      setPage({ ...next, items: [...page.items, ...next.items] })
    } catch (err) { setIssue((err as Error).message) } finally { setMore(false) }
  }
  const groups = (page?.items ?? []).reduce<Record<string, Notice[]>>((all, notice) => {
    const label = groupLabel(notice.sent)
    ;(all[label] ||= []).push(notice)
    return all
  }, {})
  return (
    <main className="workspace timers notification-workspace">
      <div className="bar notification-heading">
        <div>
          <h1>Notification inbox</h1>
          <p>My notifications · {box ? `${box.unread} unread` : "Loading unread count…"}</p>
        </div>
        <button className="secondary" disabled={!box?.unread} onClick={async () => {
          setIssue("")
          try {
            await post("notifications/read-all", {})
            await reload(); setVersion((v) => v + 1)
          } catch (err) { setIssue((err as Error).message) }
        }}><CheckCheck size={16} /> Mark all as read</button>
      </div>
      {error && <p className="error" role="alert">Unread count unavailable: {error}</p>}
      {issue && (
        <p className="error" role="alert">
          {issue} <button className="link" onClick={() => setVersion((v) => v + 1)}>Retry</button>
        </p>
      )}
      <nav className="notification-filters" aria-label="Notification filters">
        <div className="notification-tabs" role="group" aria-label="Read status">
          <button aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>All</button>
          <button aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Unread {(category === "all" ? box?.unread : page?.matching_unread) ? <span>{category === "all" ? box?.unread : page?.matching_unread}</span> : null}</button>
        </div>
        {(["all", ...(page?.categories ?? [])] as Array<NoticeCategory | "all">).map((key) => <button key={key} className="notification-category" aria-pressed={category === key} onClick={() => setCategory(key)}>{key === "all" ? "All types" : key === "response" ? "Response deadlines" : "Site visits"}</button>)}
      </nav>
      <section className="notification-list" aria-label="Notifications" aria-busy={loading}>
        {loading && !page && <p className="empty-state">Loading notifications…</p>}
        {!loading && page?.items.length === 0 && <div className="empty-state"><Bell size={20}/><p>{onlyUnread ? "You’re all caught up." : "No notifications match these filters."}</p></div>}
        {Object.entries(groups).map(([label, notices]) => <section className="notification-day" key={label} aria-label={label}>
          <h2>{label}</h2>
          {notices.map((n) => {
            const Icon = noticeIcon(n.kind)
            const exact = new Date(n.sent).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST"
            return <article key={n.id} className={`notification-row${n.seen ? "" : " is-unread"}`}>
              <span className={`notification-icon${n.kind === "alert" || n.kind === "blocked" ? " is-urgent" : ""}`}><Icon size={17} aria-hidden="true"/></span>
              {!n.seen && <span className="notification-unread-dot" aria-label="Unread"/>}
              <div className="notification-copy">
                <strong>{noticeTitle(n.kind)}</strong>
                <p><a href={noticeLink(n)}>{n.buyer}</a> · {noticeDescription(n)}</p>
                <small>{n.representative || "Unassigned"}{n.kind === "alert" && n.elapsed > 0 ? ` · ${duration(n.elapsed)} elapsed` : ""}</small>
              </div>
              <time dateTime={n.sent} title={exact} aria-label={exact}>{relativeTime(n.sent)}</time>
              <button className="notification-read" aria-label={n.seen ? `Mark ${n.buyer} notification unread` : `Mark ${n.buyer} notification read`} onClick={() => changeRead(n.id, !n.seen)}>{n.seen ? <Bell size={16}/> : <Check size={16}/>}</button>
            </article>
          })}
        </section>)}
        {page?.has_more && <button className="secondary notification-more" disabled={more} onClick={loadMore}>{more ? "Loading…" : "Load more notifications"} <ArrowRight size={15}/></button>}
        {page && <p className="notification-scope">Only notifications sent to this account are shown. Mark all as read affects this account only.</p>}
      </section>
    </main>
  )
}

export function TimerSettings() {
  const [times, setTimes] = useState<Times>()
  const [msg, setMsg] = useState("")
  useEffect(() => {
    request("timers")
      .then(setTimes)
      .catch((e) => setMsg(e.message))
  }, [])
  if (!times) return <p>{msg || "Loading thresholds…"}</p>
  function preset(alert_seconds: number, replace_seconds: number) {
    setTimes({ alert_seconds, replace_seconds })
    setMsg("")
  }
  return (
    <form
      className="panel thresholds"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await request("timers", {
            method: "PUT",
            body: JSON.stringify(times),
            headers: { "Content-Type": "application/json" },
          })
          setMsg("Saved for new buyers")
        } catch (err) {
          setMsg((err as Error).message)
        }
      }}
    >
      <h2>Response timers</h2>
      <p>Seconds from creation. Changes apply only to new buyers.</p>
      <div className="actions">
        <button type="button" className="link" onClick={() => preset(300, 600)}>
          Standard · 5 / 10 min
        </button>
        <button type="button" className="link" onClick={() => preset(30, 60)}>
          Demo · 30 / 60 sec
        </button>
      </div>
      <div className="actions">
        <label>
          Manager alert (s)
          <input
            type="number"
            required
            min={1}
            max={86399}
            value={times.alert_seconds || ""}
            onChange={(e) => preset(+e.target.value, times.replace_seconds)}
          />
        </label>
        <label>
          Reassignment (s)
          <input
            type="number"
            required
            min={times.alert_seconds + 1}
            max={86400}
            value={times.replace_seconds || ""}
            onChange={(e) => preset(times.alert_seconds, +e.target.value)}
          />
        </label>
        <button className="primary">Save timers</button>
        <span role="status">{msg}</span>
      </div>
    </form>
  )
}

export function Escalations() {
  const [rows, setRows] = useState<{ items: Lead[]; total: number }>()
  const [error, setError] = useState("")
  useEffect(() => {
    const load = () =>
      request("leads?response=overdue&limit=20")
        .then((data) => {
          setRows(data)
          setError("")
        })
        .catch((e) => setError(e.message))
    void load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [])
  return (
    <main className="workspace timers">
      <div className="bar">
        <div>
          <h1>Needs Attention</h1>
          <p>Overdue buyers awaiting first contact</p>
        </div>
        <a href="/notifications">Manager notifications →</a>
      </div>
      <section className="panel">
        <div className="bar">
          <h2>{rows ? rows.total + " overdue" : "Loading…"}</h2>
          <a href="/?response=blocked">Needs intervention</a>
          <a href="/?response=overdue">View all →</a>
        </div>
        {error && <p className="error">{error}</p>}
        {rows?.total === 0 && <p className="empty">No overdue buyers</p>}
        {rows?.items.map((l) => (
          <article key={l.id}>
            <Clock3 />
            <div>
              <a href={"/?buyer=" + l.id}>{l.name}</a>
              <p>
                {l.owner || "Unassigned"} · Alert due {stamp(l.alert_due!)}
              </p>
            </div>
            <Indicator lead={l} />
          </article>
        ))}
      </section>
    </main>
  )
}
