import { duration, type Segment } from "./SalesPerformance"
import { Comparison } from "./Comparison"
import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowRight, Building2, CalendarDays, ChevronRight, Clock3, ListChecks, Users, Wallet,
} from "lucide-react"
import { request, staff, date, type Lead } from "./api"
import { stages } from "./Pipeline"
import "./workspaces.css"

type Item = { id: number; buyer: string; lead_id: number; representative: string }
type Task = Item & { title: string; due: string; overdue: boolean }
type Visit = Item & { starts: string; state: string; ends: string }
type Priority = { key: string; lead_id: number; buyer: string; reason: string; action: string; status: string }
type Summary = {
  month: { reached: Record<string, number[]>; responded: number; unanswered: number; avg_seconds: number | null }
  assigned: number
  recent: Lead[]
  performance: Segment[]
  waiting: { total: number; items: Lead[] }
  overdue: number
  tasks: Task[]
  upcoming: Task[]
  counts: Record<string, number>
  visits: Visit[]
  team: { id: number; name: string; buyers: number }[]
  pulse: { items: Priority[]; open_count: number }
}

function Choices({ label, options, value, change }: {
  label: string; options: string[]; value: string; change: (option: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="work-choices">
      {options.map(option => (
        <button key={option} type="button" aria-pressed={value === option}
          onClick={() => change(option)}>{option}</button>
      ))}
    </div>
  )
}

function WorkPanel({ title, link, href, children }: {
  title: string; link: string; href: string; children: ReactNode
}) {
  return (
    <section className="card work-panel" aria-label={title}>
      <div className="work-heading">
        <h2>{title}</h2>
        <a href={href}>{link} <ArrowRight /></a>
      </div>
      {children}
    </section>
  )
}

function WorkRow({ href, name, detail, children }: {
  href: string; name: string; detail: string; children?: ReactNode
}) {
  return (
    <a className="work-row" href={href}>
      <span><strong>{name}</strong><small>{detail}</small></span>
      {children}
      <ChevronRight aria-hidden="true" />
    </a>
  )
}

const buyerLink = (id: number) => "/buyers?buyer=" + id

function ActionQueue({ data, manager }: { data: Summary; manager: boolean }) {
  const [view, setView] = useState("All")
  const responses = data.waiting.items.map(lead => {
    const due = lead.alert_due!
    const late = Date.parse(due) <= Date.now()
    return {
      key: "response" + lead.id, lead: lead.id, buyer: lead.name, due, late,
      detail: manager ? lead.owner || "Unassigned" : lead.project_id,
      label: late ? "Response overdue" : "First response",
    }
  })
  const tasks = data.tasks.map(task => ({
    key: "task" + task.id, lead: task.lead_id, buyer: task.buyer, due: task.due, late: task.overdue,
    detail: manager ? task.representative + " · " + task.title : task.title,
    label: task.overdue ? "Follow-up overdue" : "Due today",
  }))
  responses.sort((a, b) => Date.parse(a.due) - Date.parse(b.due))
  // Keep both kinds of work visible even when one queue has a long backlog.
  const shown = view === "Responses" ? responses.slice(0, 5)
    : view === "Follow-ups" ? tasks.slice(0, 5)
    : [...responses.slice(0, 2), ...tasks.slice(0, 2), ...responses.slice(2), ...tasks.slice(2)].slice(0, 4)
  const taskLink = data.counts.overdue ? "/tasks?view=overdue" : "/tasks?view=today"
  const responseLink = "/buyers?response=unanswered"
  const showTasks = view === "Follow-ups" || (view === "All" && !responses.length)
  return (
    <WorkPanel title={manager ? "Needs intervention" : "Next actions"}
      link={showTasks ? (data.counts.overdue ? "Overdue tasks" : "Today’s tasks") : "Awaiting response"}
      href={showTasks ? taskLink : responseLink}>
      <Choices label="Action type" options={["All", "Responses", "Follow-ups"]} value={view} change={setView} />
      {shown.map(item => (
        <WorkRow key={item.key} href={buyerLink(item.lead)} name={item.buyer} detail={item.detail}>
          <span className="work-due">
            <span className="status-indicator" data-status={item.late ? "danger" : "warning"}>{item.label}</span>
            <time dateTime={item.due}>{date(item.due)} IST</time>
          </span>
        </WorkRow>
      ))}
      {!shown.length && <p className="empty-state">{view === "Responses" ? "No buyers awaiting a first response."
        : view === "Follow-ups" ? "No overdue follow-ups or follow-ups due today." : "No responses or follow-ups due right now."}</p>}
    </WorkPanel>
  )
}

function Schedule({ data, manager }: { data: Summary; manager: boolean }) {
  const entries = [
    ...data.visits.map(v => ({
      key: "visit" + v.id, buyer: v.buyer, at: v.starts, href: "/visits?focus=" + v.lead_id,
      detail: manager ? "Site visit · " + v.representative : "Confirmed site visit", icon: CalendarDays,
    })),
    ...data.upcoming.map(t => ({
      key: "task" + t.id, buyer: t.buyer, at: t.due, href: buyerLink(t.lead_id),
      detail: "Follow-up · " + t.title, icon: ListChecks,
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return (
    <WorkPanel title={manager ? "Upcoming team visits" : "Next appointments"} link="Calendar" href="/visits">
      {entries.slice(0, 4).map(({ key, buyer, detail, at, href, icon: Icon }) => (
        <WorkRow key={key} href={href} name={buyer} detail={detail}>
          <time dateTime={at}><Icon />{date(at)} IST</time>
        </WorkRow>
      ))}
      {!entries.length && <p className="empty-state">{manager ? "No upcoming confirmed visits." : "No upcoming visits or follow-ups."}</p>}
    </WorkPanel>
  )
}

function RoleSummary({ data, manager }: { data: Summary; manager: boolean }) {
  const pulse = data.pulse.items.filter(item => item.status === "open").slice(0, 4)
  const stats = [
    { label: manager ? "Team buyers" : "My buyers", value: data.assigned, href: "/buyers", icon: Users },
    { label: "Awaiting response", value: data.waiting.total, href: "/buyers?response=unanswered", icon: Clock3,
      note: data.overdue && data.overdue === data.waiting.total ? "All overdue" : data.overdue + " overdue" },
    { label: "Overdue follow-ups", value: data.counts.overdue, href: "/tasks?view=overdue", icon: ListChecks },
    { label: "Confirmed visits", value: data.visits.length, href: "/visits", icon: CalendarDays },
  ]
  return (
    <>
      <div className="work-stats">
        {stats.map(({ label, value, icon: Icon, href, note }) => (
          <a className="card" key={label} href={href}>
            <span><Icon />{label}</span>
            <strong>{value}</strong>{note && <small>{note}</small>}
          </a>
        ))}
      </div>
      <section className="visual-pair">
        <Comparison title={manager ? "Team buyers acquired this month" : "My buyers acquired this month"}
          rows={["new", "qualified", "visit_done", "booked"].map(key => ({
            label: key === "new" ? "Acquired" : stages[key], value: data.month.reached[key].length,
          }))} />
        {manager ? <Comparison title="Current workload by rep" rows={data.team.map(rep => ({ label: rep.name, value: rep.buyers }))} />
          : <Comparison title="First response for this month's buyers" rows={[
            { label: "Responded", value: data.month.responded },
            { label: "Waiting", value: data.month.unanswered },
          ]} />}
      </section>
      <div className="work-grid">
        <div className="work-column">
          <ActionQueue data={data} manager={manager} />
          <a className="work-today" href="/tasks?view=today">
            <ListChecks /> Follow-ups due today <b>{data.counts.today}</b><ChevronRight />
          </a>
        </div>
        {manager ? (
          <WorkPanel title="Team results" link="Team performance" href="/performance">
            <p className="work-note">Buyers acquired this month, grouped by currently assigned rep</p>
            {data.team.map(rep => {
              const group = data.performance.find(item => item.key === rep.id)
              return (
                <WorkRow key={rep.id} name={rep.name} detail={group ? group.reached.visit_done.length + " visitors / " + duration(group.avg_seconds) + " avg. reply / " + group.unanswered + " unanswered" : "No buyers acquired this month"} href={"/buyers?owner_id=" + rep.id}>
                  <span className="work-bookings">{group?.reached.booked.length ?? 0} booked</span>
                </WorkRow>
              )
            })}
            {!data.team.length && <p className="empty-state">No representatives available.</p>}
          </WorkPanel>
        ) : <Schedule data={data} manager={false} />}
        {manager ? <Schedule data={data} manager /> : (
          <WorkPanel title="Recent enquiries" link="My pipeline" href="/pipeline">
            {data.recent.slice(0, 4).map(lead => (
              <WorkRow key={lead.id} name={lead.name} detail={date(lead.latest) + " IST"} href={buyerLink(lead.id)}>
                <span data-stage={lead.stage} className="stage">{stages[lead.stage]}</span>
              </WorkRow>
            ))}
            {!data.recent.length && <p className="empty-state">No assigned buyers yet.</p>}
          </WorkPanel>
        )}
        <WorkPanel title="Pulse priorities" link={data.pulse.open_count + " open"} href="/pulse">
          {pulse.map(item => (
            <WorkRow key={item.key} name={item.buyer} detail={item.reason} href={buyerLink(item.lead_id)}>
              <span className="work-action">{item.action}</span>
            </WorkRow>
          ))}
          {!pulse.length && <p className="empty-state">No open recommendations.</p>}
        </WorkPanel>
      </div>
    </>
  )
}

export function Priorities() {
  const [data, set] = useState<Summary>()
  const [error, fail] = useState("")
  const [revision, retry] = useState(0)
  const manager = staff.role === "manager"
  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
        const [all, waiting, overdue, tasks, dueToday, upcoming, visits, team, performance, pulse] = await Promise.all([
          request("leads?limit=5"),
          request("leads?response=unanswered&limit=5"),
          request("leads?response=overdue&limit=5"),
          request("tasks?view=overdue"),
          request("tasks?view=today"),
          manager ? null : request("tasks?view=upcoming"),
          request("visits"),
          manager ? request("representatives") : [],
          request("reports/funnel?from=" + today.slice(0, 8) + "01&to=" + today),
          request("pulse?limit=5"),
        ])
        if (active) {
          fail("")
          const byId = new Map<number, Lead>()
          for (const lead of [...overdue.items, ...waiting.items]) byId.set(lead.id, lead)
          set({
            assigned: all.total,
            month: performance.total,
            recent: all.items,
            performance: performance?.by_rep || [],
            waiting: { total: waiting.total, items: [...byId.values()] },
            overdue: overdue.total,
            tasks: [...tasks.items, ...dueToday.items],
            upcoming: manager ? [] : [...dueToday.items, ...upcoming.items],
            counts: tasks.counts,
            visits: visits.filter((v: Visit) => v.state === "confirmed" && Date.parse(v.ends) > Date.now()),
            team,
            pulse,
          })
        }
      } catch (e) {
        if (active) fail((e as Error).message)
      }
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [manager, revision])
  return (
    <main className="workspace work-page">
      <div className="bar work-title">
        <div>
          <h1>{manager ? "Team Operations" : "My Day"}</h1>
          <p>{!manager && staff.name.split(" ")[0] + " · "}
            {new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" })} · IST
          </p>
        </div>
        <div className="actions">
          {manager && <a href="/marketing" className="secondary"><Wallet />Marketing</a>}
          {manager ? <a className="primary" href="/escalations"><Clock3 />Review alerts</a>
            : <a className="primary" href="/visits"><CalendarDays />My calendar</a>}
        </div>
      </div>
      {error ? <p role="alert" className="error-state">{error} <button className="link" onClick={() => retry(revision + 1)}>Retry</button></p>
        : !data ? <p className="loading-state">Loading priorities…</p>
        : <RoleSummary data={data} manager={manager} />}
    </main>
  )
}

type Unit = { code: string; tower: string; configuration: string; status: "available" | "booked"; lead_id: number | null }
type Project = { id: string; name: string; units: Unit[] }

function Inventory({ project }: { project: Project }) {
  const [status, setStatus] = useState("All")
  const [tower, setTower] = useState("")
  const towers = [...new Set(project.units.map(unit => unit.tower))]
  const units = project.units.filter(unit => !tower || tower === unit.tower)
  const available = units.filter(unit => unit.status === "available").length
  const shown = units.filter(unit => status === "All" || unit.status === status.toLowerCase())
  return (
    <section className="card work-panel inventory" aria-label={project.name}>
      <div className="work-heading">
        <h2><Building2 />{project.name}</h2>
        <span>{project.id}</span>
      </div>
      <div className="inventory-tools">
        <Choices label="Unit availability" options={["All", "Available", "Booked"]} value={status} change={setStatus} />
        <select aria-label="Tower" value={tower} onChange={event => setTower(event.target.value)}>
          <option value="">All towers</option>
          {towers.map(name => <option key={name}>{name}</option>)}
        </select>
        <p role="status">Current inventory · {shown.length} of {units.length} units · {available} available · {units.length - available} booked across all dates</p>
      </div>
      {units.length > 0 && (
        <div className="inventory-share" aria-hidden="true">
          <span title={available + " available"} style={{ width: available / units.length * 100 + "%" }} />
          <span title={(units.length - available) + " booked"} style={{ width: (units.length - available) / units.length * 100 + "%" }} />
        </div>
      )}
      <ul>
        {shown.map(unit => (
          <li key={unit.code}>
            <strong>{unit.code}</strong>
            <span>{unit.tower} · {unit.configuration}</span>
            <span className="status-indicator" data-status={unit.status === "available" ? "success" : undefined}>
              {unit.status === "available" ? "Available" : "Booked"}
            </span>
            {unit.lead_id && <a href={buyerLink(unit.lead_id)} aria-label={"View buyer for " + unit.code}>View buyer <ArrowRight /></a>}
          </li>
        ))}
      </ul>
      {!shown.length && <p className="empty-state">{project.units.length ? "No units match these filters." : "No units recorded."}</p>}
    </section>
  )
}

export function Projects() {
  const [list, set] = useState<Project[]>()
  const [error, fail] = useState("")
  const [revision, retry] = useState(0)
  useEffect(() => {
    fail("")
    request("projects")
      .then((projects: Pick<Project, "id" | "name">[]) =>
        Promise.all(projects.map(async project => ({
          ...project,
          units: await request("projects/" + project.id + "/units"),
        }))),
      )
      .then(set)
      .catch((e) => fail(e.message))
  }, [revision])
  return (
    <main className="workspace work-page">
      <div className="bar work-title">
        <div>
          <h1>Projects & Units</h1>
          <p>Check availability or open the buyer linked to a booking.</p>
        </div>
        <a href="/visits" className="primary"><CalendarDays />Manage calendar</a>
      </div>
      {error ? <p role="alert" className="error-state">{error} <button className="link" onClick={() => retry(revision + 1)}>Retry</button></p>
        : !list ? <p className="loading-state">Loading inventory…</p>
        : !list.length ? <p className="empty-state">No projects recorded.</p>
        : list.map(project => <Inventory key={project.id} project={project} />)}
    </main>
  )
}

type ApiExample = {
  url: string
  headers?: Record<string, string>
  body?: unknown
  status: number
  response: unknown
}
type Operation = { "x-example"?: ApiExample }
type Routes = Record<string, Record<string, Operation>>

export function Reference() {
  const [paths, set] = useState<Routes>()
  const [query, search] = useState("")
  const [error, fail] = useState("")
  useEffect(() => {
    request("reference")
      .then((r) => set(r.paths))
      .catch((e) => fail(e.message))
  }, [])
  const routes = Object.entries(paths || {}).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, spec]) => ({
      label: method.toUpperCase() + " " + path,
      spec,
    })),
  ).filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <main className="workspace reports api-reference">
      <h1>API reference</h1>
      <p>Search by method or path. Examples use fictional records and show selected response fields.
        Replace IDs, dates and placeholders before use.</p>
      <label>Find an endpoint
        <input type="search" placeholder="Try /external/leads" value={query}
          onChange={(e) => search(e.target.value)} />
      </label>
      {error ? <p role="alert">{error}</p> : !paths ? <p>Loading routes...</p> : (
        <section className="panel">
          <p role="status">{routes.length} matching operations</p>
          {routes.map(({ label, spec }) => {
            const { "x-example": example, ...schema } = spec
            return (
              <details key={label}>
                <summary>{label}</summary>
                {example && <>
                  <h3>Request</h3>
                  <pre>{[label.split(" ")[0] + " " + example.url,
                    ...Object.entries(example.headers || {}).map(([key, value]) => key + ": " + value),
                    typeof example.body === "string" ? example.body : example.body && JSON.stringify(example.body, null, 2),
                  ].filter(Boolean).join("\n")}</pre>
                  <h3>Response &middot; {example.status}</h3>
                  <pre>{typeof example.response === "string" ? example.response : JSON.stringify(example.response, null, 2)}</pre>
                </>}
                <details>
                  <summary>OpenAPI operation</summary>
                  <pre>{JSON.stringify(schema, null, 2)}</pre>
                </details>
              </details>
            )
          })}
        </section>
      )}
    </main>
  )
}
