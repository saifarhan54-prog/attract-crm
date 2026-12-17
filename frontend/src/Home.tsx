import { useEffect, useState } from "react"
import {
  ArrowUpRight,
  CalendarDays,
  Clock3,
  ListChecks,
  Users,
  ChartNoAxesCombined,
  Wallet,
} from "lucide-react"
import { request, staff, date, type Lead } from "./api"
import { Card } from "./Reports"

import { stages } from "./Pipeline"
type Item = { id: number; buyer: string; lead_id: number }
type Task = Item & { state: string; title: string; due: string; overdue: boolean }
type Visit = Item & { starts: string; state: string; ends: string }
type Priority = { key: string; priority: number; lead_id: number; buyer: string; reason: string; action: string; target: string; status: string }
type Summary = {
  assigned: number
  recent: Lead[]
  performance: { key: number; reached: { booked: number[]; new: number[] } }[]
  waiting: { total: number; items: Lead[] }
  overdue: number
  tasks: Task[]
  counts: Record<string, number>
  visits: Visit[]
  team: { id: number; name: string; buyers: number }[]
  pulse: { items: Priority[]; open_count: number }
}

export function Priorities() {
  const [data, set] = useState<Summary>()
  const [error, fail] = useState("")
  const manager = staff.role === "manager"
  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
        const [all, waiting, overdue, tasks, visits, team, performance, pulse] = await Promise.all([
          request("leads?limit=5"),
          request("leads?response=unanswered&limit=6"),
          request("leads?response=overdue&limit=1"),
          request("tasks"),
          request("visits"),
          manager ? request("representatives") : [],
          manager ? request("reports/funnel?from=" + today.slice(0, 8) + "01&to=" + today) : null,
          request("pulse?limit=5"),
        ])
        if (active) {
          fail("")
          set({
            assigned: all.total,
            recent: all.items,
            performance: performance?.by_rep || [],
            waiting,
            overdue: overdue.total,
            tasks: tasks.items.filter((t: Task) => t.state === "pending"),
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
  }, [manager])
  return (
    <main className="workspace reports priorities">
      {manager ? <div className="bar">
        <div>
          <h1>{manager ? "Team Operations" : "My Day"}</h1>
          <p>
            {manager ? "Team priorities" : "Welcome, " + staff.name.split(" ")[0]} ·{" "}
            {new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" })}
          </p>
        </div>
        <div className="actions">
          {manager && (
            <a href="/marketing" className="secondary">
              <Wallet />
              Marketing
            </a>
          )}
          <a className="primary" href="/performance">
            <ChartNoAxesCombined />
            {manager ? "Team Performance" : "My Performance"}
          </a>
        </div>
      </div> : <div className="bar"><div><span className="eyebrow">MY WORKSPACE</span><h1>My Day</h1><p>Welcome, {staff.name.split(" ")[0]} · {new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" })}</p></div><div className="actions"><a className="primary" href="/visits"><CalendarDays/>Open my calendar</a></div></div>}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : !data ? (
        <p>Loading priorities…</p>
      ) : (
        <>
          {manager ? <div className="metrics">
            <a href="/buyers">
              <Card
                icon={<Users />}
                label={manager ? "Team buyers" : "Assigned buyers"}
                value={data.assigned}
              />
            </a>
            <a href={manager ? "/escalations" : "/?response=unanswered"}>
              <Card
                icon={<Clock3 />}
                label="Unanswered"
                value={data.waiting.total}
                hint={data.overdue + " past alert deadline"}
              />
            </a>
            <a href="/tasks?view=overdue">
              <Card
                icon={<ListChecks />}
                label="Overdue follow-ups"
                value={data.counts.overdue}
                hint={data.counts.today + " more due today"}
              />
            </a>
            <a href="/visits">
              <Card
                icon={<CalendarDays />}
                label="Open visits"
                value={data.visits.length}
                hint="Confirmed · awaiting outcome"
              />
            </a>
          </div> : <div className="metrics">
            <a href="/buyers"><Card icon={<Users/>} label="My buyers" value={data.assigned}/></a>
            <a href="/?response=unanswered"><Card icon={<Clock3/>} label="Need first response" value={data.waiting.total} hint={data.overdue+" past alert deadline"}/></a>
            <a href="/tasks?view=today"><Card icon={<ListChecks/>} label="Follow-ups today" value={data.counts.today}/></a>
            <a href="/visits"><Card icon={<CalendarDays/>} label="Upcoming visits" value={data.visits.length}/></a>
          </div>}
          {manager ? <div className="home-manager-grid">
            <section className="panel home-urgent"><div className="bar"><h2>Needs intervention</h2><a href="/escalations">Open queue <ArrowUpRight size={16}/></a></div>
              {!data.waiting.items.length&&!data.counts.overdue?<p className="empty-state">No unanswered buyers or overdue response alerts.</p>:data.waiting.items.slice(0,5).map(l=><a className="priority-row" href={"/?buyer="+l.id} key={l.id}><strong>{l.name}</strong><span className="status-indicator" data-status={Date.parse(l.alert_due||"")<Date.now()?"danger":"warning"}>{Date.parse(l.alert_due||"")<Date.now()?"Response overdue":"Response due"} · {date(l.alert_due||"")} IST</span></a>)}
            </section>
            <section className="panel"><div className="bar"><h2>Team workload</h2><a href="/performance">Performance <ArrowUpRight size={16}/></a></div>{data.team.map(r=>{const g=data.performance.find(x=>x.key===r.id);return <a className="priority-row" key={r.id} href={"/?owner_id="+r.id}><strong>{r.name}</strong><span>{r.buyers} buyers</span><b>{g?.reached.booked.length||0} booked</b></a>})}</section>
            <section className="panel"><div className="bar"><h2>Upcoming team schedule</h2><a href="/visits">Calendar <ArrowUpRight size={16}/></a></div>{data.visits.slice(0,5).map(v=><a className="priority-row" key={v.id} href={"/visits?focus="+v.lead_id}><strong>{v.buyer}</strong><span>{date(v.starts)} IST</span></a>)}{!data.visits.length&&<p className="empty-state">No confirmed upcoming visits.</p>}</section>
            <section className="panel"><div className="bar"><h2>Pulse watchlist</h2><a href="/pulse">{data.pulse.open_count} open <ArrowUpRight size={16}/></a></div>{data.pulse.items.slice(0,3).map(i=><a className="priority-row" key={i.key} href={i.target==="buyers"?"/?buyer="+i.lead_id:"/"+i.target}><strong>{i.buyer}</strong><span>{i.reason}</span></a>)}</section>
          </div> : <div className="home-rep-grid">
            <section className="panel"><div className="bar"><div><h2>Next actions</h2><p>{data.pulse.open_count} open recommendations across your assigned buyers</p></div><a href="/pulse">View all <ArrowUpRight size={16}/></a></div>
              {data.waiting.items.slice(0,2).map(l=><a className="priority-row" href={"/?buyer="+l.id} key={l.id}><span className="status-indicator" data-status="danger">First response</span><strong>{l.name}</strong><span>Review buyer history →</span></a>)}
              {data.tasks.filter(t=>t.overdue||new Date(t.due).toDateString()===new Date().toDateString()).slice(0,2).map(t=><a className="priority-row" href={"/?buyer="+t.lead_id} key={"task"+t.id}><span className="status-indicator" data-status={t.overdue?"danger":"warning"}>{t.overdue?"Overdue":"Due today"}</span><strong>{t.buyer} · {t.title}</strong><span>Open follow-up →</span></a>)}
              {data.pulse.items.slice(0,1).map(i=><a className="priority-row" href={i.target==="buyers"?"/?buyer="+i.lead_id:"/"+i.target} key={i.key}><span className="status-indicator" data-status={i.priority===1?"danger":"info"}>Pulse · P{i.priority}</span><strong>{i.buyer}</strong><span>{i.action} →</span></a>)}
              {!data.waiting.items.length&&!data.tasks.length&&!data.pulse.items.length&&<p className="empty-state">You’re clear for now. Check your calendar for upcoming appointments.</p>}
            </section>
            <section className="panel"><div className="bar"><h2>Today & next up</h2><a href="/visits">My calendar <ArrowUpRight size={16}/></a></div>{data.visits.slice(0,5).map(v=><a className="priority-row" href={"/visits?focus="+v.lead_id} key={v.id}><span className="status-indicator" data-status="info">Site visit</span><strong>{v.buyer}</strong><time>{date(v.starts)} IST</time></a>)}{data.tasks.slice(0,5).map(t=><a className="priority-row" href={"/?buyer="+t.lead_id} key={"task"+t.id}><span className="status-indicator" data-status={t.overdue?"danger":"warning"}>Follow-up</span><strong>{t.buyer} · {t.title}</strong><time>{date(t.due)} IST</time></a>)}{!data.visits.length&&!data.tasks.length&&<p className="empty-state">No scheduled visits or pending follow-ups.</p>}</section>
            <section className="panel"><div className="bar"><h2>My pipeline</h2><a href="/pipeline">Open pipeline <ArrowUpRight size={16}/></a></div>{data.recent.slice(0,5).map(l=><a className="priority-row" key={l.id} href={"/?buyer="+l.id}><strong>{l.name}</strong><span data-stage={l.stage} className="stage">{stages[l.stage]}</span></a>)}</section>
          </div>}

        </>
      )}
    </main>
  )
}

type Unit = {
  code: string
  tower: string
  configuration: string
  status: string
  lead_id: number | null
}
export function Projects() {
  const [list, set] = useState<{ name: string; units: Unit[] }[]>()
  const [error, fail] = useState("")
  useEffect(() => {
    request("projects")
      .then((p: { id: string; name: string }[]) =>
        Promise.all(
          p.map(async (project) => ({
            ...project,
            units: await request("projects/" + project.id + "/units"),
          })),
        ),
      )
      .then(set)
      .catch((e) => fail(e.message))
  }, [])
  return (
    <main className="workspace reports">
      <div className="bar">
        <h1>Projects & Units</h1>
        <a href="/visits" className="primary">
          <CalendarDays />
          Manage calendar
        </a>
      </div>
      {error || (!list && "Loading inventory…")}
      {list?.map((p) => (
        <section className="panel" key={p.name}>
          <h2>{p.name}</h2>
          <table>
            <thead>
              <tr>
                <th>Unit</th>
                <th>Tower</th>
                <th>Configuration</th>
                <th>Availability</th>
              </tr>
            </thead>
            <tbody>
              {p.units.map((u) => (
                <tr key={u.code}>
                  <td>{u.code}</td>
                  <td>{u.tower}</td>
                  <td>{u.configuration}</td>
                  <td>
                    {u.lead_id ? (
                      <a className="link" href={"/?buyer=" + u.lead_id}>
                        Booked ↗
                      </a>
                    ) : (
                      <span className="available">Available</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  )
}
export function Reference() {
  const [paths, set] = useState<Record<string, unknown>>()
  const [error, fail] = useState("")
  useEffect(() => {
    request("reference")
      .then((r) => set(r.paths))
      .catch((e) => fail(e.message))
  }, [])
  return (
    <main className="workspace reports">
      <h1>API reference</h1>
      <p>OpenAPI · Attract CRM</p>
      {error || (!paths && "Loading routes…")}
      <section className="panel">
        {Object.entries(paths || {}).map(([path, spec]) => (
          <details key={path}>
            <summary className="py-2">{path}</summary>
            <pre>{JSON.stringify(spec, null, 2)}</pre>
          </details>
        ))}
      </section>
    </main>
  )
}
