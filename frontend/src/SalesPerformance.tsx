import "./performance.css"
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
export type Segment = Group & { key: string | number; label: string }
export type Funnel = {
  sources: string[]
  owners: { id: string; name: string }[]
  as_of: string
  total: Group
  by_source: Segment[]
  by_rep: Segment[]
  buyers: Record<number, string>
}
const percent = (n: number | null) => (n === null ? "N/A" : (100 * n).toFixed(2) + "%")
export const duration = (n: number | null) =>
  n === null ? "N/A" : n < 60 ? n.toFixed(2) + " s" : (n / 60).toFixed(1) + " min"
const keys = Object.keys(stages)

function measure(group: Segment, metric: string) {
  return metric === "response" ? group.avg_seconds : group.reached[metric].length
}

function ReachChart({ title, groups, metric, inspect, peak }: {
  title: string
  groups: Segment[]
  metric: string
  peak: number
  inspect: (ids: number[], title: string) => void
}) {
  const timing = metric === "response"
  return <figure>
    <figcaption>{title}</figcaption>
    {groups.map(group => {
      const value = measure(group, metric)
      const content = <>
        <span>{group.label}</span>
        <i aria-hidden="true"><b style={{width: (peak ? (value ?? 0) / peak * 100 : 0) + "%"}} /></i>
        <strong>{timing ? duration(value) : value}</strong>
        <small>{timing ? group.responded + " replies" : percent(group.conversion[metric])}</small>
      </>
      return timing || !value
        ? <div className="reach-row" key={group.key}>{content}</div>
        : <button className="reach-row" key={group.key}
            onClick={() => inspect(group.reached[metric], group.label + " / " + stages[metric])}>
            {content}
          </button>
    })}
  </figure>
}

function Dashboard({ report: r }: { report: Funnel }) {
  const [list, open] = useState<{ title: string; ids: number[] }>()
  const [limit, more] = useState(20)
  const [metric, setMetric] = useState("visit_done")
  function inspect(ids: number[], title: string) {
    more(20)
    open({ title, ids })
  }
  const compared = staff.role === "rep" ? r.by_source : [...r.by_source, ...r.by_rep]
  const peak = Math.max(0, ...compared.map(group => measure(group, metric) ?? 0))
  const t = r.total
  const count = t.reached.new.length
  function drill(ids: number[], title: string) {
    return ids.length ? (
      <button
        className="link"
        aria-label={title + " · " + ids.length}
        onClick={() => inspect(ids, title)}
      >
        {ids.length}
      </button>
    ) : (
      0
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
          label="Bookings from buyers acquired in period"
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
      <section className="reach-panel" aria-label="Milestone comparisons">
        <div className="bar">
          <h2>Buyer progress</h2>
          <label>Compare
            <select value={metric} onChange={event => setMetric(event.target.value)}>
              {keys.map(key => <option key={key} value={key}>{stages[key]}</option>)}
              <option value="response">Average first response</option>
            </select>
          </label>
        </div>
        <p>{metric === "response" ? "Recorded responses only. Shorter bars mean faster replies." :
          "Buyers who ever reached this stage. Select a bar to see the buyers. " +
          (["new","lost"].includes(metric) ? "Percentages use all acquired buyers." :
          "Conversion from " + stages[keys[keys.indexOf(metric) - 1]] + ".")}</p>
        <div className="reach-grid">
          <ReachChart title="First source" groups={r.by_source} peak={peak} metric={metric} inspect={inspect} />
          {staff.role !== "rep" && <ReachChart title="Current representative" groups={r.by_rep} peak={peak} metric={metric} inspect={inspect} />}
        </div>
      </section>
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
