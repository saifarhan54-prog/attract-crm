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
        const [all, waiting, overdue, tasks, visits, team, performance] = await Promise.all([
          request("leads?limit=5"),
          request("leads?response=unanswered&limit=6"),
          request("leads?response=overdue&limit=1"),
          request("tasks"),
          request("visits"),
          manager ? request("representatives") : [],
          manager ? request("reports/funnel?from=" + today.slice(0, 8) + "01&to=" + today) : null,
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
            visits: visits.filter((v: Visit) => v.state === "confirmed"),
            team,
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
      <div className="bar">
        <div>
          <h1>{manager ? "Overview" : "My Day"}</h1>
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
      </div>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : !data ? (
        <p>Loading priorities…</p>
      ) : (
        <>
          <div className="metrics">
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
          </div>
          <div className="stage-panels">
            <section className="panel">
              <h2>
                <a href="/?response=unanswered">
                  First response <ArrowUpRight />
                </a>
              </h2>
              {!data.waiting.total && <p>No outstanding response timers.</p>}
              {data.waiting.items.map((l) => (
                <a key={l.id} href={"/?buyer=" + l.id} className="priority-row">
                  <strong>{l.name}</strong>
                  <span
                    className={
                      "v-tag " + (Date.parse(l.alert_due!) < Date.now() ? "no_show" : "priority")
                    }
                  >
                    <Clock3 />
                    {Date.parse(l.alert_due!) < Date.now() ? "Overdue" : "Alert due"} ·{" "}
                    {date(l.alert_due!)} IST
                  </span>
                </a>
              ))}
            </section>
            <section className="panel">
              <h2>
                <a href="/tasks">
                  Follow-ups <ArrowUpRight />
                </a>
              </h2>
              {!data.tasks.length && <p>No pending follow-ups.</p>}
              {data.tasks.slice(0, 6).map((t) => (
                <a key={t.id} href={"/?buyer=" + t.lead_id} className="priority-row">
                  <strong>
                    {t.buyer} · {t.title}
                  </strong>
                  <small>
                    {t.overdue ? "Overdue · " : ""}
                    {date(t.due)} IST
                  </small>
                </a>
              ))}
            </section>
            <section className="panel">
              <h2>
                <a href="/visits">
                  Site visits <ArrowUpRight />
                </a>
              </h2>
              {!data.visits.length && <p>No open appointments.</p>}
              {data.visits.slice(0, 6).map((v) => (
                <a key={v.id} className="priority-row" href={"/visits?focus=" + v.lead_id}>
                  <strong>{v.buyer}</strong>
                  <span
                    className={"v-tag " + (Date.parse(v.ends) < Date.now() ? "priority" : "confirmed")}
                  >
                    {Date.parse(v.ends) < Date.now() ? "Outcome due" : "Confirmed"} · {date(v.starts)}{" "}
                    IST
                  </span>
                </a>
              ))}
            </section>
            {manager && (
              <section className="panel">
                <h2>
                  <a href="/performance">
                    Team performance <ArrowUpRight />
                  </a>
                </h2>
                <p>Bookings from this month’s acquisitions</p>
                {data.team.map((r) => {
                  const group = data.performance.find((g) => g.key === r.id)
                  return (
                    <a key={r.name} className="priority-row" href={"/?owner_id=" + r.id}>
                      {r.name}
                      <b>
                        {group?.reached.booked.length || 0} booked / {group?.reached.new.length || 0}{" "}
                        acquired
                      </b>
                    </a>
                  )
                })}
              </section>
            )}
            {!manager && (
              <section className="panel">
                <h2>
                  <a href="/buyers">
                    Recent enquiries <ArrowUpRight />
                  </a>
                </h2>
                {!data.recent.length && <p>No buyers assigned.</p>}
                {data.recent.map((l) => (
                  <a className="priority-row" key={l.id} href={"/?buyer=" + l.id}>
                    <strong>{l.name}</strong>
                    <span data-stage={l.stage} className="stage">
                      {stages[l.stage]}
                    </span>
                  </a>
                ))}
              </section>
            )}
          </div>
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
