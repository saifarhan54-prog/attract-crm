import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight, Building2, CalendarClock, CircleAlert, Users, Wallet, RefreshCw } from "lucide-react"
import { date, request } from "./api"
import "./overview.css"

type Group = { reached: Record<string, number[]>; current: Record<string, number[]>; conversion: Record<string, number | null>; responded: number; unanswered: number; avg_seconds: number | null }
type Funnel = { sources: string[]; as_of: string; total: Group; by_source: { key: string; label: string; reached: Group["reached"]; current: Group["current"] }[]; by_rep: { key: string; label: string; current: Group["current"] }[]; daily_acquisitions: { day: string; count: number }[] }
type Spend = { sources: string[]; as_of: string; total: { amount: number | null; leads: number; visits: number; bookings: number; coverage: number; expected: number }; rows: { source: string; amount: number | null; leads: number; visits: number; bookings: number }[]; history: { day: string; source: string; amount: number }[] }
type Visit = { id: number; buyer: string; project_id: string; starts: string; state: string; lead_id: number }
type Project = { id: string; name: string }
const stages = ["new", "contacted", "qualified", "visit_booked", "visit_done", "booked", "lost"]
const labels: Record<string, string> = { new: "New", contacted: "Contacted", qualified: "Qualified", visit_booked: "Visit booked", visit_done: "Visited", booked: "Booked", lost: "Lost" }
const money = (n: number | null) => n === null ? "—" : n.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 })
const day = (s: string) => new Date(s + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
function Spark({ data, color, moneyMode = false }: { data: number[]; color: string; moneyMode?: boolean }) {
  const max = Math.max(1, ...data), pts = data.map((v, i) => `${data.length < 2 ? 50 : 4 + i * 92 / (data.length - 1)},${48 - v / max * 40}`).join(" ")
  return <svg className="overview-spark" viewBox="0 0 100 54" role="img" aria-label={moneyMode ? "Recorded expenditure by day" : "New buyers acquired by day"}><polyline points={pts} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"/><line x1="3" y1="50" x2="97" y2="50" stroke="#eaecf0"/></svg>
}
function Panel({ title, link, children }: { title: string; link?: string; children: ReactNode }) { return <section className="panel overview-panel"><div className="overview-panel-head"><h2>{title}</h2>{link && <a href={link}>View details <ArrowUpRight size={14}/></a>}</div>{children}</section> }
export function AdminOverview() {
  const now = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
  const [filter, setFilter] = useState({ from: now.slice(0, 8) + "01", to: now, source: "" })
  const [data, setData] = useState<{ funnel: Funnel; spend: Spend; visits: Visit[]; projects: Project[]; inventories: Record<string, {status:string}[]> }>()
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true; setBusy(true); setError("")
    const params = new URLSearchParams(filter)
    Promise.all([request("reports/funnel?" + params), request("reports/spend?" + params), request("visits"), request("projects")])
      .then(async ([funnel, spend, visits, projects]) => {
        const inventories = await Promise.all((projects as Project[]).map(async p => [p.id, await request(`projects/${encodeURIComponent(p.id)}/units`)] as const))
        if (active) setData({ funnel, spend, visits, projects, inventories: Object.fromEntries(inventories) })
      })
      .catch((e) => { if (active) setError(e.message) }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [filter, reload])
  const days = useMemo(() => { const out: string[] = []; const start = new Date(filter.from + "T12:00:00+05:30"); const end = new Date(filter.to + "T12:00:00+05:30"); for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out }, [filter.from, filter.to])
  const f = data?.funnel, s = data?.spend, g = f?.total, totalBuyers = g?.reached.new.length ?? 0
  const acquisition = days.map(d => f?.daily_acquisitions.find(x => x.day === d)?.count ?? 0)
  const expenditure = days.map(d => data?.spend.history.filter(x => x.day === d).reduce((n, x) => n + Number(x.amount), 0) ?? 0)
  const stageCounts = stages.map(k => [k, g?.current[k].length ?? 0] as const), stageTotal = stageCounts.reduce((n, x) => n + x[1], 0) || 1
  const projectNames = Object.fromEntries((data?.projects ?? []).map(p => [p.id, p.name]))
  const allUnits = Object.values(data?.inventories ?? {}).flat()
  const availableUnits = allUnits.filter(x => x.status === "available").length
  const bookedUnits = allUnits.filter(x => x.status === "booked").length
  const upcomingAll = (data?.visits ?? []).filter(v => v.state === "confirmed" && new Date(v.starts) > new Date()).sort((a,b) => a.starts.localeCompare(b.starts))
  const upcoming = upcomingAll.slice(0, 4)
  const sourceRows = s?.rows.slice().sort((a,b) => (b.leads - a.leads)).slice(0, 5) ?? []
  const team = f?.by_rep.slice().sort((a,b) => Object.values(b.current).reduce((n,x)=>n+x.length,0)-Object.values(a.current).reduce((n,x)=>n+x.length,0)).slice(0,5) ?? []
  return <main className="workspace overview">
    <div className="bar overview-title"><div><h1>Business overview</h1><p>Performance across buyers, marketing and operations</p></div><button className="secondary" aria-label="Refresh overview" onClick={()=>setReload(x=>x+1)}><RefreshCw size={15}/></button></div>
    <div className="actions overview-filter"><label>From<input type="date" value={filter.from} onChange={e=>setFilter({...filter,from:e.target.value})}/></label><label>To<input type="date" value={filter.to} onChange={e=>setFilter({...filter,to:e.target.value})}/></label><label>Source<select value={filter.source} onChange={e=>setFilter({...filter,source:e.target.value})}><option value="">All sources</option>{(f?.sources ?? s?.sources ?? []).map(x=><option key={x}>{x}</option>)}</select></label><span>All figures use recorded CRM data</span></div>
    {busy && !data ? <p className="loading-state">Loading business overview…</p> : error ? <p className="error-state" role="alert">{error}</p> : data && <>
      <div className="overview-kpis">
        <a className="overview-kpi" href="/buyers"><span><Users size={16}/> Buyers acquired</span><strong>{totalBuyers}</strong><small>In selected period</small></a>
        <a className="overview-kpi" href="/marketing"><span><Wallet size={16}/> Recorded spend</span><strong>{money(s?.total.amount ?? null)}</strong><small>{s?.total.coverage ?? 0} of {s?.total.expected ?? 0} source days recorded</small></a>
        <a className="overview-kpi" href="/pipeline"><span><Building2 size={16}/> Property bookings</span><strong>{s?.total.bookings ?? 0}</strong><small>{totalBuyers ? ((s!.total.bookings / totalBuyers) * 100).toFixed(1) : "0.0"}% buyer conversion</small></a>
        <a className="overview-kpi" href="/visits"><span><CalendarClock size={16}/> Upcoming appointments</span><strong>{upcomingAll.length}</strong><small>Confirmed, future visits</small></a>
      </div>
      <div className="overview-grid">
        <Panel title="Acquisition trend" link="/performance"><div className="overview-chart-meta"><strong>{totalBuyers} buyers</strong><span>{days.length ? `${day(days[0])} – ${day(days.at(-1)!)}` : "Selected period"}</span></div><Spark data={acquisition} color="#635bff"/><div className="overview-axis"><span>{days[0] ? day(days[0]) : ""}</span><span>{days.at(-1) ? day(days.at(-1)!) : ""}</span></div></Panel>
        <Panel title="Expenditure trend" link="/marketing"><div className="overview-chart-meta"><strong>{money(s?.total.amount ?? null)}</strong><span>Recorded daily totals</span></div><Spark data={expenditure} color="#15966a" moneyMode/><div className="overview-axis"><span>{days[0] ? day(days[0]) : ""}</span><span>{days.at(-1) ? day(days.at(-1)!) : ""}</span></div></Panel>
        <Panel title="Sales conversion funnel" link="/performance"><div className="overview-funnel">{stageCounts.map(([k,n])=><a key={k} href="/pipeline" aria-label={`${labels[k]}: ${n} buyers`}><span>{labels[k]}</span><i><b style={{width:`${Math.max(n ? 4 : 0,n/Math.max(1,totalBuyers)*100)}%`}}/></i><strong>{n}</strong></a>)}</div></Panel>
        <Panel title="Current pipeline" link="/pipeline"><div className="overview-distribution"><div className="overview-donut" style={{background:`conic-gradient(${stageCounts.map(([k,n],i)=>`${["#635bff","#837cff","#a5a0ff","#e9a23b","#18a987","#12966a","#d04b59"][i]} ${stageCounts.slice(0,i).reduce((v,x)=>v+x[1],0)/stageTotal*100}% ${stageCounts.slice(0,i+1).reduce((v,x)=>v+x[1],0)/stageTotal*100}%`).join(",")})`}}><div><strong>{stageTotal === 1 && !stageCounts.some(x=>x[1]) ? 0 : stageCounts.reduce((n,x)=>n+x[1],0)}</strong><small>buyers</small></div></div><div className="overview-legend">{stageCounts.filter(x=>x[1]).map(([k,n],i)=><div key={k}><span><i style={{background:["#635bff","#837cff","#a5a0ff","#e9a23b","#18a987","#12966a","#d04b59"][stages.indexOf(k)]}}/>{labels[k]}</span><b>{n}</b></div>)}</div></div></Panel>
        <Panel title="Marketing source performance" link="/marketing"><div className="overview-source-list">{sourceRows.map((r,i)=><div key={r.source}><div><span>{r.source}</span><b>{r.leads} buyers</b></div><i><b style={{width:`${Math.max(r.leads ? 3 : 0,r.leads/Math.max(1,...sourceRows.map(x=>x.leads))*100)}%`,background:["#635bff","#15966a","#e9a23b","#2894d0","#9b6bd3"][i%5]}}/></i><small>{money(r.amount)} spend · {r.visits} visited · {r.bookings} booked ({r.leads ? (100*r.bookings/r.leads).toFixed(1) : "0.0"}% conversion)</small></div>)}</div></Panel>
        <Panel title="Team workload" link="/team"><div className="overview-team">{team.map(r=>{const n=Object.values(r.current).reduce((a,x)=>a+x.length,0);return <div key={r.key}><span className="overview-avatar">{r.label.slice(0,1).toUpperCase()}</span><span>{r.label}</span><b>{n}</b></div>})}{!team.length&&<p>No assigned buyers in this period.</p>}</div></Panel>
        <Panel title="Property inventory" link="/projects"><div className="overview-inventory"><span><i className="available-dot"/>Available <b>{availableUnits}</b></span><span><i className="booked-dot"/>Booked <b>{bookedUnits}</b></span></div><p>{data.projects.length} active {data.projects.length === 1 ? "project" : "projects"}</p></Panel>
        <Panel title="Upcoming appointments" link="/visits">{upcoming.length ? <div className="overview-appointments">{upcoming.map(v=><a key={v.id} href={`/buyers?buyer=${v.lead_id}`}><span>{new Date(v.starts).toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"Asia/Kolkata"})}</span><div><b>{v.buyer}</b><small>{projectNames[v.project_id] ?? v.project_id}</small></div><ArrowUpRight size={14}/></a>)}</div> : <p className="overview-muted">No upcoming confirmed appointments.</p>}</Panel>
        <Panel title="Business attention" link="/escalations"><div className="overview-attention"><CircleAlert size={18}/><div><b>{g?.unanswered ?? 0} buyers without recorded response</b><small>Acquired in the selected period</small></div><a href="/escalations" aria-label="View buyers needing attention"><ArrowUpRight size={15}/></a></div><div className="overview-attention"><ArrowDownRight size={18}/><div><b>{s && s.total.expected > s.total.coverage ? s.total.expected-s.total.coverage : 0} missing spend records</b><small>Source days with no uploaded daily total</small></div><a href="/marketing" aria-label="Review marketing spend"><ArrowUpRight size={15}/></a></div></Panel>
      </div><p className="overview-footnote">Updated through {date(data.funnel.as_of)} IST. Sales stages count the selected acquisition cohort; pipeline distribution is current stage for that cohort.</p>
    </>}
  </main>
}
