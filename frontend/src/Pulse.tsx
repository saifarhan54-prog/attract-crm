import { Comparison } from "./Comparison"
import { useEffect, useMemo, useState } from "react"
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Clock3, Lightbulb, RefreshCw, Sparkles } from "lucide-react"
import { post, request, staff } from "./api"
import "./pulse.css"
import { EmployeeAIPreference, PulseAssist } from "./PulseAI"

type Item = { key:string; capability:string; priority:number; lead_id:number; buyer:string; owner_id:number|null; owner?:string; source:string; reason:string; evidence:string; action:string; target:string; status:string; resolution:string|null; visit_id?:number; resolution_history:Array<{status:string;note:string;actor:string;at:string}> }
type Snapshot = { items:Item[]; total:number; open_count:number; limit:number; offset:number; risk:{amount:number|null;buyers:number;available:boolean;basis:string}; recovery:{open_tasks:number;completed_tasks:number;cancelled_tasks:number;task_completion_rate:number|null;eligible_no_shows:number;rescheduled_visits:number;completed_recoveries:number;conversion_rate:number|null;sample_size:number}; thresholds:{stalled_days:number}; as_of:string }
type Audit = { window_days:number; measures:Array<{key:string;label:string;finding:string;action:string|null;sample_size:number;value?:number|null;value_seconds?:number|null;previous_value?:number|null;previous_value_seconds?:number|null;previous_sample_size?:number;threshold?:number|string;denominator?:number;progression?:{counts:Record<string,number>;conversion:Record<string,number|null>;denominator:string};current_distribution?:Record<string,number>;sources?:Array<{source:string;spend:number;buyers:number;cost_per_buyer:number|null;previous_spend:number;previous_buyers:number;previous_cost_per_buyer:number|null;high_cost:boolean}>;categories?:Array<{name:string;objections:number}>}> }
type Objection = {id:number;lead_id:number;buyer:string;project_id:string;stage:string;owner_id:number|null;source:string;category:string;note:string;status:string;resolution:string|null;actor:string;created_at:string}
type ObjectionReport = {total_objections:number;unique_buyers:number;by_category:Array<{name:string;objections:number;unique_buyers:number}>;by_source:Array<{name:string;objections:number;unique_buyers:number}>;by_project:Array<{name:string;objections:number;unique_buyers:number}>;by_stage:Array<{name:string;objections:number;unique_buyers:number}>;by_representative:Array<{name:string;objections:number;unique_buyers:number}>}
type BuyerOption = {id:number;name:string;stage:string;project_id:string}

function QuickFacts({ audit }: { audit: Audit }) {
  return <div className="quick-facts">
    <b>CRM answers without AI</b>
    {audit.measures.filter(m => ["response", "visits", "unanswered", "followups"].includes(m.key)).map(m => {
      const value = m.key === "response"
        ? m.value_seconds == null ? "No recorded responses" : (m.value_seconds / 60).toFixed(1) + " min"
        : m.key === "visits"
          ? m.value == null ? "No visit outcomes" : (m.value * 100).toFixed(1) + "%"
          : null
      return <details key={m.key}>
        <summary>{m.label}</summary>
        {value && <strong>{value} (last 30 days, sample {m.sample_size})</strong>}
        <p>{m.finding}. {m.action}</p>
      </details>
    })}
  </div>
}

function stamp(value:string) { return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(value))+" IST" }

const objectionGroups = [
 ["by_category", "Category"], ["by_source", "Source"], ["by_project", "Project"],
 ["by_stage", "Stage"], ["by_representative", "Representative"],
] as const

function ObjectionChart({ report }: { report?: ObjectionReport }) {
 const [group, select] = useState<(typeof objectionGroups)[number][0]>("by_category")
 const rows = [...(report?.[group] ?? [])].sort((a, b) => b.objections - a.objections || a.name.localeCompare(b.name))
 const max = rows[0]?.objections ?? 0
 return <section className="panel pulse-note" aria-label="Recorded objection breakdown">
  <div className="bar">
   <div><h3>Recorded objections</h3>{report && <p>{report.total_objections} records · {report.unique_buyers} unique buyers</p>}</div>
   <label>Group by <select value={group} onChange={e => select(e.target.value as typeof group)}>
    {objectionGroups.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
   </select></label>
  </div>
  {!report ? <p>Loading recorded patterns…</p> : !rows.length ? <p>No objection records for this breakdown.</p> :
   <ul className="pulse-objection-chart" aria-label="Objection counts">
    {rows.map(row => <li key={row.name}>
     <div><strong>{row.name.replaceAll("_", " ")}</strong><span>{row.objections} · {row.unique_buyers} buyers</span></div>
     <span aria-hidden="true"><i style={{ width: (max ? row.objections / max * 100 : 0) + "%" }} /></span>
    </li>)}
   </ul>}
 </section>
}

export function Pulse() {
 const [data,setData]=useState<Snapshot>(); const [audit,setAudit]=useState<Audit>(); const [objections,setObjections]=useState<Objection[]>([]); const [objectionReport,setObjectionReport]=useState<ObjectionReport>()
 const [buyerQuery,setBuyerQuery]=useState(""); const [buyerOptions,setBuyerOptions]=useState<BuyerOption[]>([])
 const [objectionState,setObjectionState]=useState("all"); const [objectionCategory,setObjectionCategory]=useState("all")
 const [offset,setOffset]=useState(0)
 const [recommendationQuery,setRecommendationQuery]=useState("")
 const [view,setView]=useState("priority"); const [error,setError]=useState(""); const [busy,setBusy]=useState(""); const [notice,setNotice]=useState("")
 useEffect(() => {
   if (view !== "ask") return
   const reveal = () => document.querySelector(".pulse-ask-panel")?.scrollIntoView({block:"start"})
   reveal()
   window.addEventListener("resize", reveal)
   return () => window.removeEventListener("resize", reveal)
 }, [view])
 const [priorityFilter,setPriorityFilter]=useState("all"); const [categoryFilter,setCategoryFilter]=useState("all")
 const reload=()=>Promise.all([request(`pulse?limit=20&offset=${offset}&q=${encodeURIComponent(recommendationQuery)}`),request("pulse/audit"),request("pulse/objections"),request("pulse/objections/analytics")]).then(([p,a,o,report])=>{setData(p);setAudit(a);setObjections(o);setObjectionReport(report);setError("")}).catch(e=>setError(e.message))
 useEffect(()=>{void reload()},[])
 useEffect(()=>{const timer=setTimeout(()=>request("pulse/buyers?q="+encodeURIComponent(buyerQuery)).then(setBuyerOptions).catch(()=>setBuyerOptions([])),180);return()=>clearTimeout(timer)},[buyerQuery])
 useEffect(()=>{const timer=setTimeout(()=>request(`pulse?limit=20&offset=${offset}&q=${encodeURIComponent(recommendationQuery)}`).then(setData).catch(e=>setError(e.message)),150);return()=>clearTimeout(timer)},[recommendationQuery,offset])
 function pageTo(next:number){setOffset(next)}
 const pageItems=useMemo(()=>data?.items??[],[data])
 const visible=useMemo(()=> pageItems.filter(i=>(priorityFilter==="all"||String(i.priority)===priorityFilter)&&(categoryFilter==="all"||i.capability.toLowerCase()===categoryFilter)),[pageItems,priorityFilter,categoryFilter])
 async function resolve(i:Item,status:string){const note=window.prompt("Add a short reason for this update:");if(!note)return;setBusy(i.key);try{await request("pulse/recommendations/"+encodeURIComponent(i.key),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,note})});await reload()}catch(e){setError((e as Error).message)}finally{setBusy("")}}
 async function recovery(i:Item){const due=new Date(Date.now()+24*3600_000).toISOString();setBusy(i.key);try{await post(`pulse/recover/${i.lead_id}`,{visit_id:i.visit_id,due,description:"Follow up after the missed visit and agree on a suitable next step."});setNotice("Recovery follow-up created and linked to the buyer.");await reload()}catch(e){setError((e as Error).message)}finally{setBusy("")}}
 async function objection(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const fd=new FormData(form);try{await post(`pulse/objections/${fd.get("lead_id")}`,{category:fd.get("category"),note:fd.get("note")});form.reset();setNotice("Objection recorded with your staff identity.");await reload()}catch(err){setError((err as Error).message)}}
 async function closeObjection(id:number){const resolution=window.prompt("Record the resolution:");if(!resolution)return;try{await request(`pulse/objections/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({resolution})});await reload()}catch(e){setError((e as Error).message)}}
 return <main className="workspace pulse-page">
  <div className="bar"><div><h1>Pulse Action Centre</h1><p>{staff.role === "rep" ? "Your buyer priorities and recorded insights." : "Business priorities and recorded buyer insights."}</p></div><button className="secondary" onClick={()=>void reload()}><RefreshCw size={16}/> Refresh</button></div>
  {error&&<p role="alert" className="error">{error} <button onClick={()=>void reload()}>Retry</button></p>}{notice&&<p role="status" className="summary">{notice}</p>}
  <nav className="pulse-tabs" aria-label="Pulse workspaces">{[["priority","Priorities · Guard"],["recover","Recovery · Recover"],["insight","Buyer Insights · Insight"],["audit","Business Insights · Audit"],["ask","Ask Pulse · AI"]].map(([key,label])=><button key={key} type="button" aria-pressed={view===key} className={view===key?"selected":""} onClick={()=>setView(key)}>{label}</button>)}</nav>
  {view!=="ask" && (!data?<section className="panel pulse-empty"><Activity/><p>Loading recorded CRM intelligence…</p></section>:<>
   {view!=="ask"&&<section className="pulse-metrics">
    <article className="panel"><span>Open recommendations</span><strong>{data.open_count}</strong><small>Role-scoped recommendations</small></article>
    <article className="panel"><span>Estimated spend on flagged buyers</span><strong>{data.risk.amount===null?"N/A":`₹${data.risk.amount.toLocaleString("en-IN")}`}</strong><small>{data.risk.buyers} flagged buyers · 30-day cohort</small><details className="pulse-formula"><summary>How estimated</summary><p>{data.risk.basis}</p></details></article>
    <article className="panel"><span>Recovery follow-ups</span><strong>{data.recovery.open_tasks}</strong><small>{data.recovery.completed_tasks} completed of {data.recovery.open_tasks+data.recovery.completed_tasks+data.recovery.cancelled_tasks} recovery tasks</small></article>
    <article className="panel"><span>Stage stall rule</span><strong>{data.thresholds.stalled_days} days</strong><small>Current deterministic review threshold</small></article>
   </section>}
  </>)}
  <div className={`pulse-workspace ${view === "ask" ? "pulse-workspace-ask" : ""}`}>
   <div className="pulse-records" hidden={view === "ask"}>
   {view === "recover" && data && <Comparison title="Recovery follow-ups by status" rows={[
     {label:"Open",value:data.recovery.open_tasks}, {label:"Completed",value:data.recovery.completed_tasks},
     {label:"Cancelled",value:data.recovery.cancelled_tasks},
   ]} />}
   {view === "audit" && <details className="panel pulse-briefing"><summary>Prepare optional AI briefing</summary><PulseAssist capability="audit" title="Audit · Optional executive briefing" /></details>}
   {data && <>
   {staff.role==="admin"&&view==="priority"&&<details className="pulse-rule"><summary>Stage stall rule settings</summary><form className="panel pulse-setting" onSubmit={async e=>{e.preventDefault();const value=Number(new FormData(e.currentTarget).get("stalled_days"));try{await request("pulse/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({stalled_days:value})});setNotice("Stage stall threshold saved.");await reload()}catch(err){setError((err as Error).message)}}}><label>Stage stall threshold in days<input type="number" name="stalled_days" min="1" max="365" defaultValue={data.thresholds.stalled_days}/></label><button className="secondary">Save rule</button><small>Recommendations use the latest recorded transition time.</small></form></details>}
   {view==="priority"&&<label className="pulse-recommendation-search">Search buyer priorities<input type="search" value={recommendationQuery} onChange={e=>{setRecommendationQuery(e.target.value);setOffset(0)}} placeholder="Search buyer name"/></label>}
   {view==="priority"&&<div className="pulse-filters"><label>Urgency<select value={priorityFilter} onChange={e=>setPriorityFilter(e.target.value)}><option value="all">All priorities</option><option value="1">Urgent</option><option value="2">Review</option></select></label><label>Capability<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All capabilities</option>{[...new Set((data?.items??[]).map(i=>i.capability.toLowerCase()))].map(c=><option key={c} value={c}>{c}</option>)}</select></label><small>Filters apply to this page; total recommendations: {data.total}.</small></div>}
   {view==="priority"&&<section className="pulse-list" aria-label="Actionable recommendations">{visible.length===0?<div className="panel pulse-empty"><CheckCircle2/><h2>No current recommendations</h2><p>Pulse found no qualifying issues in your accessible records.</p></div>:visible.map(i=><article className="panel pulse-item" key={i.key}><span className={`pulse-priority p${i.priority}`}>{i.priority===1?<AlertTriangle size={15}/>:<Clock3 size={15}/>} Priority {i.priority}</span><span className="pulse-capability">{i.capability}</span><h2>{i.buyer}</h2><p>{i.reason}</p><details className="pulse-evidence"><summary>Why recommended ? evidence</summary><p>{i.evidence}</p><small>Acquisition source: {i.source} ? Representative: {i.owner||"Unassigned"}</small></details><div className="pulse-actions"><a className="secondary" href={i.target==="buyers"?`/buyers?buyer=${i.lead_id}`:`/${i.target}`}><ArrowRight size={15}/>{i.action}</a>{i.visit_id!==undefined&&<button className="primary" disabled={busy===i.key} onClick={()=>void recovery(i)}>Create recovery task</button>}<button className="link" disabled={busy===i.key} onClick={()=>void resolve(i,"resolved")}>Mark resolved</button><button className="link" disabled={busy===i.key} onClick={()=>void resolve(i,"dismissed")}>Dismiss</button>{i.resolution&&<small>Resolution: {i.resolution}</small>}{i.resolution_history?.map((h,index)=><small key={index}>{h.status} · {stamp(h.at)} · {h.actor}: {h.note}</small>)}</div></article>)}<div className="pulse-pagination"><span>Showing {data.offset+1}–{Math.min(data.offset+data.limit,data.total)} of {data.total}</span><button className="secondary" disabled={data.offset===0} onClick={()=>void pageTo(Math.max(0,data.offset-20))}>Previous</button><button className="secondary" disabled={data.offset+data.limit>=data.total} onClick={()=>void pageTo(data.offset+20)}>Next</button></div></section>}
   {view==="recover"&&<section className="pulse-columns"><div><h2>Recovery queue</h2><p>Missed visits without an active recovery activity, plus stalled opportunities flagged by recorded stage dates.</p>{pageItems.filter(i=>i.capability==="Recover"||i.key.startsWith("stalled:")).map(i=><article className="panel pulse-item" key={i.key}><span className="pulse-capability">{i.capability}</span><h3>{i.buyer}</h3><p>{i.reason}</p><small>{i.evidence}</small><div className="pulse-actions"><a className="secondary" href={`/buyers?buyer=${i.lead_id}`}>Open buyer</a>{i.key.startsWith("missed_visit:")&&<button className="primary" onClick={()=>void recovery(i)}>Create recovery task</button>}<a className="link" href="/visits">Review or reschedule visit</a></div></article>)}</div><aside className="panel pulse-note"><h3>Recorded recovery outcomes</h3><p>{data.recovery.completed_recoveries} completed replacement visits from {data.recovery.eligible_no_shows} eligible missed visits.</p><p>Recovery visit conversion: {data.recovery.conversion_rate===null?"N/A":`${(data.recovery.conversion_rate*100).toFixed(1)}%`} · {data.recovery.rescheduled_visits} rescheduled</p><p>Task completion: {data.recovery.task_completion_rate===null?"N/A":`${(data.recovery.task_completion_rate*100).toFixed(1)}%`} of recorded recovery follow-ups. Cancelled tasks are tracked separately.</p></aside></section>}
   {view==="insight"&&<section className="pulse-columns"><div><h2>Buyer objections</h2><form className="panel pulse-form" onSubmit={objection}><label>Find buyer<input type="search" value={buyerQuery} onChange={e=>setBuyerQuery(e.target.value)} placeholder="Search buyer name"/></label><label>Buyer profile<select name="lead_id" required defaultValue=""><option value="" disabled>Select a buyer</option>{buyerOptions.map(b=><option key={b.id} value={b.id}>{b.name} · {b.project_id} · {b.stage.replaceAll("_"," ")}</option>)}</select></label><label>Category<select name="category" required>{["Pricing","Financing","Location","Property configuration","Availability","Purchase timeline","Competitor preference","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>Recorded buyer statement or context<textarea name="note" minLength={5} maxLength={2000} required/></label><button className="primary">Record objection</button></form><ObjectionChart report={objectionReport} /><div className="pulse-filters"><label>Status<select value={objectionState} onChange={e=>setObjectionState(e.target.value)}><option value="all">All records</option><option value="open">Open</option><option value="resolved">Resolved</option></select></label><label>Category<select value={objectionCategory} onChange={e=>setObjectionCategory(e.target.value)}><option value="all">All categories</option>{[...new Set(objections.map(o=>o.category))].map(c=><option key={c}>{c}</option>)}</select></label></div>{objections.filter(o=>(objectionState==="all"||o.status===objectionState)&&(objectionCategory==="all"||o.category===objectionCategory)).map(o=><article className="panel pulse-item" key={o.id}><span className="pulse-capability">{o.category} · {o.status}</span><h3><a href={`/buyers?buyer=${o.lead_id}`}>{o.buyer}</a></h3><p>{o.note}</p><small>{o.source} · {o.project_id} · {o.stage} · Recorded by {o.actor} · {stamp(o.created_at)}</small>{o.resolution&&<p>Resolution: {o.resolution}</p>}{o.status==="open"&&<button className="secondary" onClick={()=>void closeObjection(o.id)}>Record resolution</button>}</article>)}</div><div className="panel pulse-note"><h3>Human-confirmed records</h3><p>Objections are manually recorded by authenticated staff. Future assisted extraction will require employee review and confirmation.</p></div></section>}
   {view==="audit"&&<section className="pulse-audit"><p>Thresholds identify review candidates; they do not establish causation. Each result includes its recorded sample count and window.</p>{audit?.measures.map(m=><article className="panel pulse-audit-row" key={m.key}><div><span className="pulse-capability">{m.key}</span><h2>{m.label}</h2><p>{m.finding}</p>{m.progression&&<div><small>Cumulative reached · current pipeline</small><p>{Object.keys(m.progression.counts).map(stage=>`${stage.replaceAll("_"," ")}: ${m.progression!.counts[stage]} (${m.progression!.conversion[stage]===null?"N/A":`${(m.progression!.conversion[stage]!*100).toFixed(1)}%`}) · ${m.current_distribution?.[stage]??0} current`).join(" · ")}</p><small>Stage conversion denominator: {m.progression.denominator}</small></div>}{m.categories&&<p>Recent categories: {m.categories.map(x=>`${x.name}: ${x.objections}`).join(" · ")||"None recorded"}</p>}</div><div className="pulse-audit-stat"><strong>{m.value_seconds!==undefined&&m.value_seconds!==null?`${(m.value_seconds/60).toFixed(1)} min`:m.value!==undefined&&m.value!==null?m.key==="visits"?`${(m.value*100).toFixed(1)}%`:m.value:String(m.sample_size)}</strong><small>Sample: {m.sample_size}{m.denominator!==undefined?` / ${m.denominator}`:""}{m.threshold?` · Review: ${m.threshold}`:""}</small>{m.previous_value_seconds!==undefined&&<small>Prior 30-day average: {m.previous_value_seconds===null?"N/A":`${(m.previous_value_seconds/60).toFixed(1)} min`} · sample {m.previous_sample_size}</small>}{m.previous_value!==undefined&&<small>Prior 30-day no-show share: {m.previous_value===null?"N/A":`${(m.previous_value*100).toFixed(1)}%`} · sample {m.previous_sample_size}</small>}</div>{m.sources&&<div className="pulse-source-table"><b>Source cost comparison (INR)</b>{m.sources.map(s=><div key={s.source}><span>{s.source}{s.high_cost?" · review":""}</span><span>{s.buyers} buyers · {s.spend.toLocaleString("en-IN")} spend · {s.cost_per_buyer===null?"N/A":s.cost_per_buyer.toLocaleString("en-IN")} per buyer</span><small>Prior 30 days: {s.previous_buyers} buyers · {s.previous_spend.toLocaleString("en-IN")} spend · {s.previous_cost_per_buyer===null?"N/A":s.previous_cost_per_buyer.toLocaleString("en-IN")} per buyer</small></div>)}</div>}{m.action&&<p className="pulse-action-hint"><Lightbulb size={15}/>{m.action}</p>}</article>)}</section>}
   </>}
   </div>
   <div className="pulse-ask-panel" role="complementary" aria-label="Ask Pulse workspace">
    <PulseAssist capability="ask" title="Ask Pulse" quickFacts={audit && <QuickFacts audit={audit} />} settings={<EmployeeAIPreference />} />
   </div>
  </div>
  <footer className="pulse-foot"><Sparkles size={14}/> Deterministic rules using recorded CRM data · No predictive AI or automatic customer communication · Updated {data?stamp(data.as_of):""}</footer>
 </main>
}

export function PulseTimeline({leadId}:{leadId:number}) {
 const [items,setItems]=useState<Array<{at:string;kind:string;label:string;detail:string;actor?:string}>>([]);const [filter,setFilter]=useState("all");const [error,setError]=useState("")
 useEffect(()=>{request(`pulse/timeline/${leadId}`).then(x=>setItems(x.items)).catch(e=>setError(e.message))},[leadId])
 const kinds=["all",...new Set(items.map(x=>x.kind))];const shown=filter==="all"?items:items.filter(x=>x.kind===filter)
 const originalIndex=(event:typeof items[number])=>items.indexOf(event)
 const elapsed=(seconds:number)=>{const hours=Math.floor(seconds/3600);const days=Math.floor(hours/24);return days?`${days}d ${Math.floor(hours%24)}h`:hours?`${hours}h ${Math.floor(seconds/60)%60}m`:`${Math.floor(seconds/60)}m`}
 return <section className="pulse-timeline"><div className="bar"><div><h3>Journey timeline</h3><p>Recorded events in chronological order. Gaps describe elapsed time only.</p></div><select aria-label="Filter buyer timeline" value={filter} onChange={e=>setFilter(e.target.value)}>{kinds.map(k=><option key={k} value={k}>{k==="all"?"All events":k.replaceAll("_"," ")}</option>)}</select></div>{error&&<p role="alert">{error}</p>}{!error&&items.length===0?<p>No interaction history is recorded yet.</p>:<ol>{shown.map((x,i)=>{const index=originalIndex(x);const previous=items[index-1];const gap=previous?Math.max(0,(new Date(x.at).getTime()-new Date(previous.at).getTime())/1000):null;return <li key={`${x.kind}-${x.at}-${i}`}><time>{stamp(x.at)}</time><b>{x.label}</b><span>{x.detail}</span>{x.actor&&<small>{x.actor}</small>}{gap!==null&&<small>{elapsed(gap)} after previous recorded event</small>}</li>})}</ol>}</section>
}

export function PulseSummary(){
 const [data,setData]=useState<Snapshot>()
 useEffect(()=>{request("pulse").then(setData).catch(()=>setData(undefined))},[])
 if(!data)return null
 const open=data.items.filter(x=>x.status==="open")
 const label=staff.role==="admin"?"Business health":staff.role==="manager"?"Team watchlist":"My next actions"
 return <section className="panel pulse-summary"><div><span className="eyebrow">ATTRACT PULSE · {label}</span><h2>{data.open_count} open recommendations</h2><p>Role-scoped recommendations · {data.risk.buyers} distinct buyers</p></div><div className="pulse-actions">{open.slice(0,1).map(x=><a key={x.key} className="secondary" href={x.target==="buyers"?`/buyers?buyer=${x.lead_id}`:`/${x.target}`}>{x.buyer} · {x.action}</a>)}<a className="primary" href="/pulse">Review priorities</a></div></section>
}
