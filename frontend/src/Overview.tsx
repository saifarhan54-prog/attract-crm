import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CalendarClock,
  CircleAlert,
  Clock3,
  CreditCard,
  RefreshCw,
  Sparkles,
  Users,
  Building2,
} from "lucide-react"
import { date, request } from "./api"
import "./overview.css"

const stageKeys = ["new", "contacted", "qualified", "visit_booked", "visit_done", "booked", "lost"] as const
type Stage = (typeof stageKeys)[number]
type StageIds = Record<Stage, number[]>
type FunnelGroup = {
  reached: StageIds
  current: StageIds
  conversion: Record<Stage, number | null>
  unanswered: number
}
type Funnel = {
  sources: string[]
  as_of: string
  total: FunnelGroup
  by_rep: { key: string | number; label: string; reached: StageIds; current: StageIds }[]
  daily_acquisitions: { day: string; count: number }[]
}
type Cost = {
  amount: number | null
  leads: number
  visits: number
  bookings: number
  cpl: number | null
  cpv: number | null
  coverage: number
  expected: number
}
type Spend = {
  sources: string[]
  as_of: string
  total: Cost
  rows: (Cost & { source: string })[]
  history: { day: string; source: string; amount: number }[]
}
type Visit = { id: number; lead_id: number; buyer: string; representative: string; project_id: string; starts: string; ends: string; state: string }
type Task = { id: number; lead_id: number; buyer: string; representative: string; title: string; due: string; state: string; overdue: boolean }
type Project = { id: string; name: string }
type Unit = { code: string; tower: string; status: string; lead_id: number | null }
type Representative = { id: number; name: string; active: boolean; buyers: number }
type Pulse = { open_count: number; open_buyer_count: number; missed_visit_recovery_count: number }
type AttentionData = {
  noFirstResponse: number
  awaitingResponse: number
  breached: number
  unmonitored: number
  overdueTasks: number
  recoveries: number
  pulseBuyers: number
  unread: number
}
type DashboardData = {
  funnel: Funnel
  spend: Spend
  visits: Visit[]
  tasks: Task[]
  projects: Project[]
  inventory: Record<string, Unit[]>
  representatives: Representative[]
  attention: AttentionData
}
type Activity = {
  key: string
  lead_id: number
  buyer: string
  representative: string
  at: string
  kind: "Site visit" | "Follow-up"
  title: string
  status: string
}
type ChartMode = "buyers" | "spend"
type FunnelMode = "cumulative" | "current"

const stageLabel: Record<Stage, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  visit_booked: "Visit booked",
  visit_done: "Visit done",
  booked: "Booked",
  lost: "Lost",
}
const stageColor: Record<Stage, string> = {
  new: "var(--crm-stage-new)",
  contacted: "var(--crm-stage-contacted)",
  qualified: "var(--crm-stage-qualified)",
  visit_booked: "var(--crm-stage-visit-booked)",
  visit_done: "var(--crm-stage-visit-done)",
  booked: "var(--crm-stage-booked)",
  lost: "var(--crm-stage-lost)",
}
const sourceColor: Record<string, string> = {
  "Google Ads": "var(--crm-chart-google)",
  "Meta Ads": "var(--crm-chart-meta)",
  "Property Portal": "var(--crm-chart-portal)",
  Referral: "var(--crm-chart-referral)",
  Website: "var(--crm-chart-website)",
}
const sourceColorFor = (source: string) => sourceColor[source] ?? "var(--crm-plum-dark)"
const money = (value: number | null, decimals = 2) =>
  value === null
    ? "Not recorded"
    : value.toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: Math.min(2, decimals),
        maximumFractionDigits: decimals,
      })
const count = (value: number) => value.toLocaleString("en-IN")
const shortDate = (value: string) =>
  new Date(value + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  })
const percent = (value: number | null) => value === null ? "N/A" : `${(value * 100).toFixed(2)}%`

function Panel({
  title,
  link,
  children,
  className = "",
}: {
  title: string
  link?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`panel overview-panel ${className}`}>
      <div className="overview-panel-head">
        <h2>{title}</h2>
        {link && <a href={link}>View all <ArrowRight size={14} /></a>}
      </div>
      {children}
    </section>
  )
}

function chartDate(value: string) {
  return new Date(value + "T12:00:00+05:30").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  })
}

function axisValue(value: number, mode: ChartMode) {
  if (mode === "buyers") return count(Math.round(value))
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`
  if (value >= 1000) return `₹${(value / 1000).toFixed(0)}k`
  return `₹${Math.round(value)}`
}

function AcquisitionChart({ days, values, mode }: { days: string[]; values: (number | null)[]; mode: ChartMode }) {
  const width = 820
  const height = 232
  const left = 54
  const right = 14
  const top = 16
  const bottom = 34
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const actual = values.filter((value): value is number => value !== null)
  const maximum = Math.max(1, ...actual)
  const point = (index: number, value: number) => ({
    x: left + (days.length <= 1 ? plotWidth / 2 : (index / (days.length - 1)) * plotWidth),
    y: top + plotHeight - (value / maximum) * plotHeight,
  })
  const runs: number[][] = []
  values.forEach((value, index) => {
    if (value === null) return
    const last = runs.at(-1)
    if (!last || values[index - 1] === null) runs.push([index])
    else last.push(index)
  })
  const tickIndexes = [...new Set([0, ...Array.from({ length: 4 }, (_, i) => Math.round((days.length - 1) * (i + 1) / 5)), days.length - 1])]
  const unit = mode === "buyers" ? "buyers" : "INR"
  const label = mode === "buyers" ? "Daily acquired buyers" : "Daily recorded advertising expenditure"
  if (!days.length || !actual.length) {
    return <p className="overview-empty-chart">{mode === "spend" ? "No expenditure records for these dates." : "No acquisition records for these dates."}</p>
  }
  return (
    <div className="overview-chart-wrap">
      <svg
        className="overview-line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${label}, ${chartDate(days[0])} through ${chartDate(days.at(-1)!)}`}
        preserveAspectRatio="none"
      >
        <title>{label}</title>
        <desc>Daily values shown in India Standard Time. Missing expenditure records remain gaps; a zero represents a recorded zero.</desc>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = top + plotHeight * (1 - fraction)
          return (
            <g key={fraction}>
              <line x1={left} y1={y} x2={width - right} y2={y} className="overview-chart-gridline" />
              <text x={left - 9} y={y + 4} textAnchor="end" className="overview-chart-label">
                {axisValue(maximum * fraction, mode)}
              </text>
            </g>
          )
        })}
        {runs.map((indexes, runIndex) => {
          const points = indexes.map((index) => point(index, values[index]!))
          const line = points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")
          const area = `${line} L${points.at(-1)!.x},${top + plotHeight} L${points[0].x},${top + plotHeight} Z`
          return (
            <g key={runIndex}>
              <path d={area} className="overview-chart-area" />
              <path d={line} className="overview-chart-line" />
            </g>
          )
        })}
        {values.map((value, index) => {
          if (value === null) return null
          const p = point(index, value)
          const tip = `${chartDate(days[index])}: ${mode === "buyers" ? `${count(value)} buyers` : money(value)}`
          return (
            <circle
              key={days[index]}
              cx={p.x}
              cy={p.y}
              r="3.4"
              className="overview-chart-point"
              tabIndex={0}
              aria-label={tip}
            >
              <title>{tip}</title>
            </circle>
          )
        })}
        {tickIndexes.filter((index) => days[index]).map((index) => {
          const x = left + (days.length <= 1 ? plotWidth / 2 : (index / (days.length - 1)) * plotWidth)
          return <text key={index} x={x} y={height - 8} textAnchor={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"} className="overview-chart-label">{chartDate(days[index])}</text>
        })}
      </svg>
      <p className="sr-only">Each point has a keyboard-accessible daily value label.</p>
    </div>
  )
}

function MarketingAllocation({ rows, total }: { rows: Spend["rows"]; total: number | null }) {
  const segments = rows.map((row) => ({ ...row, value: Number(row.amount ?? 0) }))
  const sum = segments.reduce((acc, row) => acc + row.value, 0)
  const radius = 55
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="overview-allocation">
      <div className="overview-donut-wrap">
        {sum > 0 ? (
          <svg viewBox="0 0 140 140" role="img" aria-label={`Marketing allocation total ${money(total)}`}>
            <title>Recorded expenditure by acquisition source</title>
            <circle cx="70" cy="70" r={radius} className="overview-donut-track" />
            {segments.filter((row) => row.value > 0).map((row) => {
              const length = (row.value / sum) * circumference
              const dashOffset = offset
              offset += length
              return (
                <circle
                  key={row.source}
                  cx="70"
                  cy="70"
                  r={radius}
                  stroke={sourceColorFor(row.source)}
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-dashOffset}
                  className="overview-donut-segment"
                >
                  <title>{`${row.source}: ${money(row.value)} (${((row.value / sum) * 100).toFixed(1)}%)`}</title>
                </circle>
              )
            })}
          </svg>
        ) : <div className="overview-donut-empty" aria-label="No recorded expenditure" />}
        <div className="overview-donut-centre"><strong>{money(total, 0)}</strong><span>Total spend</span></div>
      </div>
      <ul className="overview-source-legend" aria-label="Marketing spend by source">
        {segments.map((row) => {
          const style = { "--source-colour": sourceColorFor(row.source) } as CSSProperties
          return (
            <li key={row.source} style={style}>
              <span className="overview-source-name"><i />{row.source}</span>
              <strong>{money(row.amount)}</strong>
              <span className="overview-source-share">{sum > 0 ? `${((row.value / sum) * 100).toFixed(1)}%` : "N/A"}</span>
            </li>
          )
        })}
        {!segments.length && <li className="overview-empty-legend">No acquisition sources match this selection.</li>}
      </ul>
    </div>
  )
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  href,
}: {
  icon: typeof CreditCard
  label: string
  value: string | number
  detail: string
  href: string
}) {
  return (
    <a className="overview-kpi" href={href}>
      <span className="overview-kpi-label"><Icon size={18} aria-hidden="true" />{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </a>
  )
}

export function AdminOverview() {
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
  const [filter, setFilter] = useState({ from: today.slice(0, 8) + "01", to: today, source: "" })
  const [data, setData] = useState<DashboardData>()
  const [chartMode, setChartMode] = useState<ChartMode>("buyers")
  const [funnelMode, setFunnelMode] = useState<FunnelMode>("cumulative")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let active = true
    setBusy(true)
    setError("")
    const params = new URLSearchParams(filter)
    Promise.all([
      request("reports/funnel?" + params),
      request("reports/spend?" + params),
      request("visits"),
      request("tasks?view=upcoming"),
      request("tasks?view=today"),
      request("projects"),
      request("representatives"),
      request("leads?response=no_first_response&limit=1"),
      request("leads?response=awaiting&limit=1"),
      request("leads?response=overdue&limit=1"),
      request("pulse?limit=1"),
      request("notifications"),
    ])
      .then(async ([funnel, spend, visits, futureTasks, todayTasks, projects, representatives, noFirstResponse, awaitingResponse, breached, pulse, inbox]) => {
        const inventory = await Promise.all(
          (projects as Project[]).map(async (project) => [
            project.id,
            await request(`projects/${encodeURIComponent(project.id)}/units`),
          ] as const),
        )
        if (!active) return
        setData({
          funnel,
          spend,
          visits,
          tasks: [...todayTasks.items, ...futureTasks.items] as Task[],
          projects,
          inventory: Object.fromEntries(inventory),
          representatives,
          attention: {
            noFirstResponse: noFirstResponse.total,
            awaitingResponse: awaitingResponse.total,
            breached: breached.total,
            unmonitored: Math.max(0, noFirstResponse.total - awaitingResponse.total - breached.total),
            overdueTasks: futureTasks.counts.overdue,
            recoveries: pulse.missed_visit_recovery_count,
            pulseBuyers: pulse.open_buyer_count,
            unread: inbox.unread,
          },
        })
      })
      .catch((cause) => { if (active) setError((cause as Error).message) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [filter, revision])

  const days = useMemo(() => {
    const values: string[] = []
    const from = new Date(filter.from + "T12:00:00+05:30")
    const to = new Date(filter.to + "T12:00:00+05:30")
    for (let cursor = new Date(from); cursor <= to; cursor.setDate(cursor.getDate() + 1)) {
      values.push(cursor.toISOString().slice(0, 10))
    }
    return values
  }, [filter.from, filter.to])

  const funnel = data?.funnel
  const spend = data?.spend
  const cohort = funnel?.total
  const acquired = cohort?.reached.new.length ?? 0
  const acquisitionByDay = new Map((funnel?.daily_acquisitions ?? []).map((item) => [item.day, item.count]))
  const spendByDay = new Map<string, number>()
  spend?.history.forEach((item) => spendByDay.set(item.day, (spendByDay.get(item.day) ?? 0) + Number(item.amount)))
  const chartValues = chartMode === "buyers"
    ? days.map((day) => acquisitionByDay.get(day) ?? 0)
    : days.map((day) => spendByDay.get(day) ?? null)
  const stageIds = cohort?.[funnelMode === "cumulative" ? "reached" : "current"]
  const denominator = acquired
  const stageRows = stageKeys.map((key, index) => {
    const ids = stageIds?.[key] ?? []
    const base = funnelMode === "current"
      ? denominator
      : key === "new" || key === "lost"
        ? acquired
        : cohort?.reached[stageKeys[index - 1]]?.length ?? 0
    const rate = funnelMode === "current" ? (denominator ? ids.length / denominator : null) : cohort?.conversion[key] ?? null
    const priorStage = index > 0 ? stageLabel[stageKeys[index - 1]] : "acquired"
    const denominatorLabel = funnelMode === "current" || key === "lost" || key === "new"
      ? "of acquired buyers"
      : `of ${priorStage.toLowerCase()} buyers`
    return { key, ids, base, rate, denominatorLabel }
  })
  const stageMaximum = Math.max(1, ...stageRows.map((row) => row.ids.length))
  const projectNames = Object.fromEntries((data?.projects ?? []).map((project) => [project.id, project.name]))
  const units = Object.values(data?.inventory ?? {}).flat() as Unit[]
  const availableUnits = units.filter((unit) => unit.status === "available").length
  const allocatedUnits = units.filter((unit) => unit.status === "booked").length
  const totalUnits = units.length
  const maxAssignment = Math.max(1, ...(data?.representatives ?? []).map((rep) => rep.buyers))
  const completedVisitLeads = new Set((data?.visits ?? []).filter((visit) => visit.state === "completed").map((visit) => visit.lead_id))
  const sourceCount = spend?.rows.length ?? 0

  const activities: Activity[] = [
    ...(data?.visits ?? [])
      .filter((visit) => visit.state === "confirmed" && new Date(visit.ends) > new Date())
      .map((visit) => ({
        key: `visit-${visit.id}`,
        lead_id: visit.lead_id,
        buyer: visit.buyer,
        representative: visit.representative,
        at: visit.starts,
        kind: "Site visit" as const,
        title: projectNames[visit.project_id] ?? visit.project_id,
        status: "Confirmed",
      })),
    ...(data?.tasks ?? [])
      .filter((task) => task.state === "pending" && new Date(task.due) >= new Date())
      .map((task) => ({
        key: `task-${task.id}`,
        lead_id: task.lead_id,
        buyer: task.buyer,
        representative: task.representative,
        at: task.due,
        kind: "Follow-up" as const,
        title: task.title,
        status: "Scheduled",
      })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5)

  const dateRange = `${shortDate(filter.from)} – ${shortDate(filter.to)}`
  const allProjectTowers = new Set(units.map((unit) => unit.tower).filter(Boolean))

  return (
    <main className="workspace overview">
      <div className="overview-heading">
        <div>
          <h1>Business Overview</h1>
          <p>The Imperial Reserve, Guwahati</p>
        </div>
        <div className="overview-controls" aria-label="Overview filters and refresh">
          <label>
            <span>Date range from</span>
            <input aria-label="Date range from" type="date" value={filter.from} max={filter.to} onChange={(event) => setFilter({ ...filter, from: event.target.value })} />
          </label>
          <label>
            <span>To</span>
            <input aria-label="Date range to" type="date" value={filter.to} min={filter.from} max={today} onChange={(event) => setFilter({ ...filter, to: event.target.value })} />
          </label>
          <label>
            <span>Source</span>
            <select aria-label="Source" value={filter.source} onChange={(event) => setFilter({ ...filter, source: event.target.value })}>
              <option value="">All sources</option>
              {(funnel?.sources ?? spend?.sources ?? []).map((source) => <option key={source}>{source}</option>)}
            </select>
          </label>
          <button className="overview-refresh" aria-label="Refresh overview" disabled={busy} onClick={() => setRevision((value) => value + 1)}>
            <RefreshCw size={16} className={busy ? "overview-refreshing" : ""} />
          </button>
        </div>
      </div>

      {error ? <div className="overview-error" role="alert"><CircleAlert size={18} /><span>{error}</span><button className="secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button></div>
        : !data ? <p className="overview-loading" role="status">Loading business overview…</p>
          : <>
            <section className="overview-kpis" aria-label="Business performance summary">
              <MetricCard icon={CreditCard} label="Marketing spend" value={money(spend!.total.amount, 0)} detail={`${sourceCount} sources · ${spend!.total.coverage}/${spend!.total.expected} source-days recorded`} href="/marketing" />
              <MetricCard icon={Users} label="Acquired buyers" value={count(acquired)} detail={`${money(spend!.total.cpl)} cost per acquired buyer`} href="/buyers" />
              <MetricCard icon={CalendarCheck} label="Completed visits" value={count(spend!.total.visits)} detail={`${money(spend!.total.cpv)} cost per visiting buyer`} href="/visits" />
              <MetricCard icon={Building2} label="Bookings from buyers acquired in period" value={count(spend!.total.bookings)} detail={`${acquired ? ((spend!.total.bookings / acquired) * 100).toFixed(2) : "0.00"}% buyer-to-booking`} href="/pipeline" />
            </section>

            <div className="overview-grid">
              <Panel title="Acquisition trend" link="/performance" className="overview-acquisition">
                <div className="overview-chart-toolbar">
                  <span>{chartMode === "buyers" ? `${count(acquired)} buyers acquired` : money(spend!.total.amount)} <small>{dateRange} · IST</small></span>
                  <div className="overview-toggle" role="group" aria-label="Acquisition chart metric">
                    <button aria-pressed={chartMode === "buyers"} onClick={() => setChartMode("buyers")}>Daily acquisitions</button>
                    <button aria-pressed={chartMode === "spend"} onClick={() => setChartMode("spend")}>Ad expenditure</button>
                  </div>
                </div>
                <AcquisitionChart days={days} values={chartValues} mode={chartMode} />
              </Panel>

              <Panel title="Marketing allocation" link="/marketing" className="overview-marketing">
                <MarketingAllocation rows={spend!.rows} total={spend!.total.amount} />
              </Panel>

              <Panel title="Sales conversion funnel" link="/performance" className="overview-funnel-panel">
                <div className="overview-section-tools">
                  <div className="overview-toggle" role="group" aria-label="Sales funnel reporting mode">
                    <button aria-pressed={funnelMode === "cumulative"} onClick={() => setFunnelMode("cumulative")}>Cumulative progression</button>
                    <button aria-pressed={funnelMode === "current"} onClick={() => setFunnelMode("current")}>Current distribution</button>
                  </div>
                  <small>{count(acquired)} acquired buyers in this cohort</small>
                </div>
                <div className="overview-funnel-rows">
                  {stageRows.map(({ key, ids, base, rate, denominatorLabel }) => (
                    <a key={key} className="overview-funnel-row" href="/performance" aria-label={`${stageLabel[key]}: ${count(ids.length)} of ${count(base)} buyers, ${percent(rate)}`}>
                      <span>{stageLabel[key]}</span>
                      <span className="overview-funnel-track"><i style={{ width: `${(ids.length / stageMaximum) * 100}%`, background: stageColor[key] }} /></span>
                      <strong>{count(ids.length)}</strong>
                      <small>{percent(rate)} <span>{denominatorLabel}</span></small>
                    </a>
                  ))}
                </div>
                <p className="overview-chart-note">{funnelMode === "cumulative" ? "Rates show conversion from the prior stage; New and Lost are compared with all acquired buyers." : "Current distribution shows each stage as a share of acquired buyers. Lost is an exit stage."}</p>
              </Panel>

              <Panel title="Needs attention" link="/escalations" className="overview-attention-panel">
                <div className="overview-attention-list">
                  <AttentionLink icon={Clock3} label="No first response recorded" value={data.attention.noFirstResponse} href="/buyers?response=no_first_response" status="open" />
                  <AttentionLink icon={CalendarClock} label="Within response deadline" value={data.attention.awaitingResponse} href="/buyers?response=awaiting" status="open" />
                  <AttentionLink icon={CircleAlert} label="Response deadline breaches" value={data.attention.breached} href="/buyers?response=overdue" status="urgent" />
                  <AttentionLink icon={CalendarClock} label="Overdue follow-ups" value={data.attention.overdueTasks} href="/tasks?view=overdue" status="urgent" />
                  <AttentionLink icon={CalendarCheck} label="Missed visits needing recovery" value={data.attention.recoveries} href="/pulse" status="urgent" />
                  <AttentionLink icon={Sparkles} label="Pulse-flagged buyers" value={data.attention.pulseBuyers} href="/pulse" status="open" />
                  <AttentionLink icon={Bell} label="Unread notifications" value={data.attention.unread} href="/notifications" status="open" />
                </div>
                <p className="overview-chart-note">{count(data.attention.unmonitored)} are outside response monitoring; {count(data.attention.awaitingResponse + data.attention.breached)} are monitored ({count(data.attention.awaitingResponse)} within deadline, {count(data.attention.breached)} breached). Pulse counts distinct buyers.</p>
                <a className="overview-pulse-action" href="/pulse"><Sparkles size={16} /> Review Pulse priorities <ArrowRight size={15} /></a>
              </Panel>

              <Panel title="Team workload and performance" link="/performance" className="overview-team-panel">
                <div className="overview-team-table" role="table" aria-label="Representative workload and selected-period performance">
                  <div className="overview-team-row overview-team-header" role="row"><span role="columnheader">Representative</span><span role="columnheader">Assigned buyers</span><span role="columnheader">Visits</span><span role="columnheader">Bookings</span></div>
                  {data.representatives.filter((rep) => rep.active).map((rep) => {
                    const segment = funnel!.by_rep.find((row) => String(row.key) === String(rep.id))
                    const cohortIds = new Set(segment?.reached.new ?? [])
                    const visits = [...cohortIds].filter((id) => completedVisitLeads.has(id)).length
                    const bookings = segment?.reached.booked.length ?? 0
                    return (
                      <a className="overview-team-row" role="row" key={rep.id} href="/performance">
                        <span role="cell">{rep.name}</span>
                        <span role="cell" className="overview-assigned"><i><b style={{ width: `${(rep.buyers / maxAssignment) * 100}%` }} /></i><strong>{count(rep.buyers)}</strong></span>
                        <span role="cell">{count(visits)}</span>
                        <span role="cell">{count(bookings)}</span>
                      </a>
                    )
                  })}
                  {!data.representatives.some((rep) => rep.active) && <p className="overview-empty-row">No active representatives are configured.</p>}
                </div>
                <p className="overview-chart-note">Assigned buyers reflect current ownership. Visits and bookings reflect the selected acquisition cohort.</p>
              </Panel>

              <Panel title="Property inventory" link="/projects" className="overview-inventory-panel">
                <div className="overview-inventory-totals">
                  <div><strong>{count(availableUnits)}</strong><span>Available</span></div>
                  <div><strong>{count(allocatedUnits)}</strong><span>Allocated</span></div>
                  <div><strong>{count(totalUnits)}</strong><span>Total units</span></div>
                </div>
                <div className="overview-inventory-bar" role="img" aria-label={`${count(availableUnits)} available units and ${count(allocatedUnits)} allocated units out of ${count(totalUnits)} total`}>
                  <span style={{ width: `${totalUnits ? (availableUnits / totalUnits) * 100 : 0}%` }} />
                  <span style={{ width: `${totalUnits ? (allocatedUnits / totalUnits) * 100 : 0}%` }} />
                </div>
                <div className="overview-inventory-legend"><span><i className="overview-available-dot" />Available {count(availableUnits)} ({totalUnits ? `${((availableUnits / totalUnits) * 100).toFixed(1)}%` : "N/A"})</span><span><i className="overview-allocated-dot" />Allocated {count(allocatedUnits)} ({totalUnits ? `${((allocatedUnits / totalUnits) * 100).toFixed(1)}%` : "N/A"})</span></div>
                <p className="overview-property-summary">{data.projects.map((project) => `${project.name} · ${new Set((data.inventory[project.id] ?? []).map((unit) => unit.tower).filter(Boolean)).size} towers`).join("  /  ") || "No project inventory is configured."}</p>
              </Panel>

              <Panel title="Upcoming activity" link="/visits" className="overview-activity-panel">
                {activities.length ? (
                  <div className="overview-activity-list" role="table" aria-label="Upcoming site visits and follow-ups">
                    <div className="overview-activity-row overview-activity-header" role="row"><span role="columnheader">Date and time · IST</span><span role="columnheader">Buyer</span><span role="columnheader">Representative</span><span role="columnheader">Activity</span><span role="columnheader">Status</span></div>
                    {activities.map((activity) => (
                      <a className="overview-activity-row" role="row" key={activity.key} href={activity.kind === "Site visit" ? `/visits?focus=${activity.lead_id}` : `/buyers?buyer=${activity.lead_id}`}>
                        <time role="cell">{date(activity.at)}</time>
                        <span role="cell">{activity.buyer}</span>
                        <span role="cell">{activity.representative}</span>
                        <span role="cell"><small>{activity.kind}</small>{activity.title}</span>
                        <span role="cell"><i className={`overview-activity-status ${activity.kind === "Site visit" ? "confirmed" : "scheduled"}`}>{activity.status}</i></span>
                      </a>
                    ))}
                  </div>
                ) : <p className="overview-empty-activity">No upcoming confirmed site visits or scheduled follow-ups.</p>}
              </Panel>
            </div>
            <p className="overview-footnote">Acquisition, marketing and sales results use the selected period and original source attribution. Team ownership, attention counts and inventory show current operational records.</p>
          </>}
    </main>
  )
}

function AttentionLink({
  icon: Icon,
  label,
  value,
  href,
  status,
}: {
  icon: typeof Clock3
  label: string
  value: number
  href: string
  status: "open" | "urgent"
}) {
  return (
    <a className={`overview-attention-row ${status} ${value === 0 ? "clear" : ""}`} href={href}>
      <Icon size={17} aria-hidden="true" />
      <span>{label}</span>
      <strong>{count(value)}</strong>
      <small>{value ? status === "urgent" ? "Urgent" : "Open" : "Clear"}</small>
      <ArrowRight size={14} aria-hidden="true" />
    </a>
  )
}
