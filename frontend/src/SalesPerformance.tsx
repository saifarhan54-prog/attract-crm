import { Comparison } from "./Comparison"
﻿import { staff } from "./api"
import { useState } from "react"
import { Users, Clock3, Building2, Percent, X, ArrowUpRight } from "lucide-react"
import { Bar, Card, ReportPage } from "./Reports"
import { stages } from "./Pipeline"

type Group = {
  reached: Record<string, number[]>
  current: Record<string, number[]>
  conversion: Record<string, number | null>
  responded: number
  unanswered: number
  avg_seconds: number | null
}
type Segment = Group & { key: string; label: string }
type Funnel = {
  sources: string[]
  owners: { id: string; name: string }[]
  as_of: string
  total: Group
  by_source: Segment[]
  by_rep: Segment[]
  buyers: Record<number, string>
}
const percent = (n: number | null) => (n === null ? "N/A" : (100 * n).toFixed(2) + "%")
const duration = (n: number | null) =>
  n === null ? "N/A" : n < 60 ? n.toFixed(2) + " s" : (n / 60).toFixed(1) + " min"
const keys = Object.keys(stages)

function Dashboard({ report: r }: { report: Funnel }) {
  const [list, open] = useState<{ title: string; ids: number[] }>()
  const [limit, more] = useState(20)
  const t = r.total
  const count = t.reached.new.length
  function drill(ids: number[], title: string) {
    return ids.length ? (
      <button
        className="link"
        aria-label={title + " · " + ids.length}
        onClick={() => {
          more(20)
          open({ title, ids })
        }}
      >
        {ids.length}
      </button>
    ) : (
      0
    )
  }
  function comparison(title: string, groups: Segment[]) {
    return (
      <section className="panel">
        <h2>{title} · ever reached</h2>
        <table>
          <thead>
            <tr>
              <th>{title}</th>
              {keys.map((k) => (
                <th key={k}>{stages[k]}</th>
              ))}
              <th>Avg. response</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key}>
                <td>{g.label}</td>
                {keys.map((k) => (
                  <td key={k}>
                    {drill(g.reached[k], g.label + " · " + stages[k])}
                    <br />
                    <small>{percent(g.conversion[k])}</small>
                  </td>
                ))}
                <td>
                  {duration(g.avg_seconds)}
                  <br />
                  <small>{g.responded} recorded</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    )
  }
  if (!count)
    return (
      <section className="panel">
        <h2>No buyers acquired</h2>
        <p>Try a wider date range or remove a filter. Rates and response times are unavailable.</p>
      </section>
    )
  return (
    <>
      <div className="metrics">
        <Card
          icon={<Users />}
          label="Acquired buyers"
          value={count}
          hint={t.unanswered + " without a recorded response"}
        />
        <Card
          icon={<Clock3 />}
          label="First response"
          value={duration(t.avg_seconds)}
          hint={"Average of " + t.responded + " recorded responses"}
        />
        <Card
          icon={<Building2 />}
          label="Property bookings"
          value={t.reached.booked.length}
          hint="Allocated buyers"
        />
        <Card
          icon={<Percent />}
          label="Buyer to booking"
          value={percent(t.reached.booked.length / count)}
          hint="Share of all acquired buyers"
        />
      </div>
      <div className="visual-pair">
        <Comparison title="Completed visitors by first source" rows={r.by_source.map(g => ({ label: g.label, value: g.reached.visit_done.length }))} />
        <Comparison title="Average first response (minutes)" rows={(staff.role === "rep" ? r.by_source : r.by_rep)
          .map(g => ({ label: g.label, value: g.avg_seconds == null ? null : g.avg_seconds / 60 }))} />
      </div>
      <div className="stage-panels">
        {(["reached", "current"] as const).map((mode) => (
          <section className="panel" key={mode}>
            <h2>{mode === "reached" ? "Cumulative progression" : "Current stage"}</h2>
            <p>
              {mode === "reached"
                ? "Each buyer counts once per stage reached."
                : "Each buyer counts in one stage only."}
            </p>
            {keys.map((k) => {
              const ids = t[mode][k]
              return (
                <div key={k} className={"stage-row " + k}>
                  <span>{stages[k]}</span>
                  <Bar value={ids.length} max={count} />
                  <span>{drill(ids, mode + " · " + stages[k])}</span>
                  <small>{percent(mode === "reached" ? t.conversion[k] : ids.length / count)}</small>
                </div>
              )
            })}
          </section>
        ))}
      </div>
      <p>
        Bars show share of acquired buyers. Progression rates use the preceding stage. New, Lost and
        current shares use all buyers in the group. Lost is a separate exit. N/A means no denominator or
        no recorded response. Select a count to inspect buyers.
      </p>
      {comparison("Source", r.by_source)}
      {comparison("Current representative", r.by_rep)}
      {list && (
        <dialog
          className="buyer-list"
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onClose={() => open(undefined)}
        >
          <div className="bar">
            <h2>
              {list.title} · {list.ids.length}
            </h2>
            <button aria-label="Close" onClick={() => open(undefined)}>
              <X />
            </button>
          </div>
          {list.ids.slice(0, limit).map((id) => (
            <a className="bar link" key={id} href={"/?buyer=" + id}>
              {r.buyers[id]} · #{id}
              <ArrowUpRight />
            </a>
          ))}
          {limit < list.ids.length && (
            <button className="secondary" onClick={() => more(limit + 20)}>
              Show more
            </button>
          )}
        </dialog>
      )}
    </>
  )
}
export function Overview() {
  return (
    <ReportPage<Funnel>
      title={
        staff.role === "manager"
          ? "Team Performance"
          : staff.role === "admin"
            ? "Sales Performance"
            : "My Performance"
      }
      path="funnel"
    >
      {(r) => <Dashboard report={r} />}
    </ReportPage>
  )
}
