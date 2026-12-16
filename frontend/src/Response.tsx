import { staff } from "./api"
import { useEffect, useState } from "react"
import { Bell, Clock3 } from "lucide-react"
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
type Inbox = { items: Notice[]; unread: number }
type Times = { alert_seconds: number; replace_seconds: number }

const stamp = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium",
  }) + " IST"
const duration = (seconds: number) =>
  seconds > 0 && seconds < 1 ? "<1s" : Math.floor(seconds / 60) + "m " + Math.floor(seconds % 60) + "s"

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
      setBox(await request("notifications"))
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
  const [issue, setIssue] = useState("")
  const items = box?.items.filter((n) => !onlyUnread || !n.seen)
  return (
    <main className="workspace timers">
      <div className="bar">
        <div>
          <h1>Notifications</h1>
          <p>
            {staff.role === "rep" ? "My inbox" : "Team inbox"} ·{" "}
            {box ? box.unread + " unread" : "Loading…"}
          </p>
        </div>
        <button className="secondary" onClick={() => setOnlyUnread(!onlyUnread)}>
          {onlyUnread ? "Show all" : "Unread only"}
        </button>
      </div>
      {(error || issue) && (
        <p className="error" role="alert">
          {error || issue}
        </p>
      )}
      <section className="panel">
        {items?.length === 0 && <p className="empty">No notifications to display</p>}
        {items?.map((n) => (
          <article key={n.id} className={n.seen ? "" : "fresh"}>
            <Bell size={18} />
            <div>
              <a href={"/?buyer=" + n.lead_id}>{n.buyer}</a>
              <p>{n.reason}</p>
              <small>
                {n.representative || "Unassigned"} ·{" "}
                {!n.kind.startsWith("visit_") && duration(n.elapsed) + " elapsed · "} {stamp(n.sent)}
              </small>
            </div>
            <button
              className="link"
              onClick={async () => {
                try {
                  await request("notifications/" + n.id + "?seen=" + !n.seen, { method: "PATCH" })
                  setIssue("")
                  await reload()
                } catch (err) {
                  setIssue((err as Error).message)
                }
              }}
            >
              {n.seen ? "Mark unread" : "Mark read"}
            </button>
          </article>
        ))}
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
