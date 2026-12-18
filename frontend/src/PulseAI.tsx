import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Bot, CircleHelp, Copy, LockKeyhole, RefreshCw, Save, Sparkles } from "lucide-react"
import { post, request, staff } from "./api"

const capabilities = ["trace", "guard", "recover", "insight", "audit", "ask"] as const
type Capability = (typeof capabilities)[number]
type AssistResult = {
  available: boolean
  state?: string
  detail?: string
  cached?: boolean
  records?: AssistResult["result"]
  result?: {
    summary: string
    findings: { statement: string; evidence_ids: string[] }[]
    evidence_ids: string[]
    draft?: string | null
    objection_category?: string | null
    buyer_quote?: string | null
    limitations: string[]
  }
}

type AskTurn = { question: string } & (
  | { answer: NonNullable<AssistResult["result"]> }
  | { status: string; records?: AssistResult["records"] }
)

// HTTP errors arrive as the gateway's detail text. A 200 can also carry a
// structured reason instead of an answer.
function assistStatus({ state, detail }: Pick<AssistResult, "state" | "detail">): string {
  const busy = "Pulse AI is busy. Please retry shortly."
  const timeout = "Pulse AI timed out. Please try again."
  const rejected = "Pulse couldn't verify the AI output, so it was withheld."
  switch (state) {
    case "disabled": return "An administrator has disabled AI assistance."
    case "capability_disabled": return "An administrator has disabled this feature."
    case "employee_disabled": return "AI is off for your account. Check your personal setting in Pulse."
    case "insufficient_data":
    case "no_evidence": return detail || "There isn't enough recorded evidence to answer this question."
    case "busy": return busy
    case "timeout": return timeout
    case "rejected":
    case "validation_failed": return rejected
  }
  const message = detail?.trim() || ""
  if (/failed validation or is unavailable|failed or timed out/i.test(message)) return message
  if (/busy/i.test(message)) return busy
  if (/time limit|timed? ?out/i.test(message)) return timeout
  if (/inconsistent|denied recorded|without eligible/i.test(message)) return rejected
  if (/not cited|not present in a recorded statement|provider (cited|did not cite|omitted)/i.test(message)) return rejected
  if (/structured content|required structure|validation|rejected/i.test(message)) return rejected
  if (state === "unavailable" || /unavailable|failed to fetch|local inference failed/i.test(message)) {
    return "Pulse AI is unavailable. Please try again later."
  }
  return message || "Pulse couldn't provide an answer. Please try again."
}

let preferenceValue: boolean | undefined
let preferenceLoad: Promise<boolean> | undefined
function loadPreference(): Promise<boolean> {
  if (preferenceValue !== undefined) return Promise.resolve(preferenceValue)
  if (!preferenceLoad) {
    preferenceLoad = request("pulse/ai/preference").then((data) => {
      preferenceValue = data.enabled
      return data.enabled
    }).finally(() => { preferenceLoad = undefined })
  }
  return preferenceLoad
}
function announcePreference(value: boolean) {
  preferenceValue = value
  window.dispatchEvent(new CustomEvent("pulse-ai-preference", { detail: value }))
}

export function EmployeeAIPreference() {
  const [enabled, setEnabled] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    loadPreference()
      .then((value) => {
        setEnabled(value)
        setReady(true)
      })
      .catch((e) => {
        setError((e as Error).message)
        setEnabled(false)
        setReady(true)
      })
  }, [])
  async function change(value: boolean) {
    setError("")
    try {
      const data = await request("pulse/ai/preference", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: value }),
      })
      setEnabled(data.enabled)
      announcePreference(data.enabled)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <section className="panel pulse-ai-preference">
      <div><b>Optional AI assistance</b><small> Personal setting; administrator policy still applies.</small></div>
      <button type="button" className={`ai-switch ${enabled ? "on" : ""}`} role="switch" aria-checked={enabled} aria-label="Enable optional AI for my account" disabled={!ready} onClick={() => void change(!enabled)}><span/></button>
      <span role="status" className="ai-preference-status">{!ready ? "Loading preference" : enabled ? "Enabled for your account · provider checked when you ask" : "Disabled for your account"}</span>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function PulseAssist({
  leadId,
  capability,
  title,
  settings,
  quickFacts,
}: {
  leadId?: number
  capability: Capability
  title: string
  settings?: ReactNode
  quickFacts?: ReactNode
}) {
  const [pending, setPending] = useState("")
  const composer = useRef<HTMLTextAreaElement>(null)
  const [question, setQuestion] = useState("")
  const [response, setResponse] = useState<AssistResult>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [preferenceReady, setPreferenceReady] = useState(false)
  const [employeeEnabled, setEmployeeEnabled] = useState(false)
  const [history, setHistory] = useState<AskTurn[]>([])
  const [copied, setCopied] = useState(false)
  const transcript = useRef<HTMLDivElement>(null)
  const isAsk = capability === "ask"
  useEffect(() => {
    const panel = transcript.current
    if (panel) panel.scrollTop = panel.scrollHeight
  }, [history.length, busy])
  const suggestions = staff.role === "admin"
    ? ["Summarize the current pipeline by stage and cite the counts.", "Which acquisition sources have the highest cost per buyer?"]
    : staff.role === "manager"
      ? ["How many enquiries are unanswered? Cite the sample size.", "What share of visits were no-shows? Give the numerator and denominator."]
      : ["How many of my enquiries are unanswered?", "How many of my follow-ups are overdue? Suggest one next action."]
  useEffect(() => {
    let active = true
    loadPreference()
      .then((value) => { if (active) { setEmployeeEnabled(value); setPreferenceReady(true) } })
      .catch((e) => { if (active) setError((e as Error).message) })
    const listener = (event: Event) => {
      const enabled = (event as CustomEvent<boolean>).detail
      setEmployeeEnabled(enabled)
      if (!enabled) setResponse(undefined)
    }
    window.addEventListener("pulse-ai-preference", listener)
    return () => { active = false; window.removeEventListener("pulse-ai-preference", listener) }
  }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !preferenceReady || !employeeEnabled || (isAsk && question.trim().length < 3)) return
    if (isAsk) {
      setPending(question)
      setQuestion("")
    }
    setBusy(true)
    setError("")
    setResponse(undefined)
    try {
      const reply: AssistResult = await post("pulse/ai/assist", { include_records_on_failure: true, capability, lead_id: leadId, question: question || undefined })
      if (capability === "ask") {
        const turn: AskTurn = reply.available && reply.result
          ? { question, answer: reply.result }
          : { question, status: assistStatus(reply), records: reply.records }
        setHistory((items) => [...items, turn])
      } else {
        setResponse(reply)
      }
    } catch (e) {
      const status = assistStatus({ detail: (e as Error).message })
      if (capability === "ask") setHistory((items) => [...items, { question, status }])
      else setError(status)
    } finally {
      setBusy(false)
      if (isAsk) {
        setPending("")
        if (document.activeElement === document.body) composer.current?.focus({ preventScroll: true })
      }
    }
  }
  return (
    <section className={`panel pulse-ai-assist ${isAsk ? "pulse-ask-assist" : ""}`}>
      <div className="bar">
        <div><h3><Sparkles size={17} /> {title}</h3><p>{isAsk ? "Read-only answers from accessible CRM records. Each question is independent." : "Read-only and grounded in records you can access."}</p></div>
      </div>
      {settings && <details className="ask-settings"><summary>AI preference</summary>{settings}</details>}
      {isAsk && (
        <div className="ask-transcript" ref={transcript} tabIndex={0} aria-label="Ask Pulse transcript">
          {history.length === 0 && !busy && <div className="ask-welcome">
            <h4>What would you like to review?</h4>
            {quickFacts}
            <p>Choose a question to edit before sending it to AI.</p>
            <div className="ask-suggestions" aria-label="Suggested questions">
              {suggestions.map(item => <button className="secondary" key={item} type="button" disabled={busy} onClick={() => { setQuestion(item); composer.current?.focus() }}>{item}</button>)}
            </div>
          </div>}
          <ol className="ask-history" aria-label="This page's Ask Pulse history" aria-live="polite">
            {history.map((turn, index) => (
              <li key={index}>
                <div className="ask-question"><b>You</b><p>{turn.question}</p></div>
                {"status" in turn
                  ? <div>
                      <p className="pulse-ai-state"><CircleHelp size={16} /> {turn.status}</p>
                      <RecordedFacts records={turn.records} />
                      <button type="button" className="link" disabled={busy || !!question}
                        onClick={() => { setQuestion(turn.question); composer.current?.focus() }}>Reuse question</button>
                    </div>
                  : <AskAnswer answer={turn.answer} />}
              </li>
            ))}
          </ol>
          {busy && <div className="ask-pending" role="status">
            <div className="ask-question"><b>You</b><p>{pending}</p></div>
            <span className="pulse-thinking">Checking CRM records<i /><i /><i /></span>
          </div>}
        </div>
      )}
      <form onSubmit={(e) => void submit(e)} className={isAsk ? "ask-composer" : undefined}>
        {isAsk && preferenceReady && !employeeEnabled && <p role="status" className="pulse-ai-state">AI is off for your account. Open AI preference above to change it.</p>}
        {isAsk && error && <p role="alert" className="error">{error}</p>}
        {(capability === "ask" || capability === "audit") && (
          <label>
            {capability === "ask" ? "Ask about your accessible CRM records" : "Briefing focus (optional)"}
            {isAsk ? <textarea ref={composer} value={question} onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (!busy) e.currentTarget.form?.requestSubmit()
                }
              }} minLength={3} maxLength={600} required rows={2} placeholder="Ask about buyers, visits, follow-ups or pipeline measures…" /> : <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={600} placeholder="For example, what recorded factors appear in overdue follow-ups?" />}
          </label>
        )}
        <button className={isAsk ? "primary" : "secondary"} disabled={busy || !preferenceReady || !employeeEnabled || (isAsk && question.trim().length < 3) || (capability !== "ask" && capability !== "audit" && !leadId)}>
          <Bot size={16} /> {busy ? (isAsk ? "Thinking..." : <span className="pulse-thinking">Reviewing<i /><i /><i /></span>) : capability === "recover" ? "Prepare reviewable draft" : capability === "insight" ? "Suggest an objection extraction" : capability === "guard" ? "Explain recorded risk" : capability === "trace" ? "Summarize recorded journey" : capability === "audit" ? "Prepare executive briefing" : "Ask Pulse"}
        </button>
      </form>
      {!isAsk && preferenceReady && !employeeEnabled && <p role="status" className="pulse-ai-state">AI is off for your account. You can change this in the Pulse Action Centre.</p>}
      {!isAsk && error && <p role="alert" className="error">{error}</p>}
      {response && (!response.available || !response.result) && (
        <p role="status" className="pulse-ai-state"><CircleHelp size={16} /> {assistStatus(response)}</p>
      )}
      <RecordedFacts records={response?.records} />
      {response?.available && response.result && (
        <div className="pulse-ai-result" role="status">
          <strong>{response.result.summary}</strong>
          <button type="button" className="secondary" onClick={()=>{const text=[response.result!.summary,...response.result!.findings.map(f=>f.statement),"Evidence: "+response.result!.evidence_ids.join(", ")].join("\n");void navigator.clipboard.writeText(text).then(()=>setCopied(true))}}><Copy size={15}/>{copied?"Copied":"Copy answer"}</button>
          {response.cached && <small>Permission-scoped cached result; its source records were checked again.</small>}
          {response.result.findings.map((finding, index) => <p key={index}>{finding.statement} <small>Evidence: {finding.evidence_ids.join(", ")}</small></p>)}
          {response.result.evidence_ids.length > 0 && <small>Evidence: {response.result.evidence_ids.join(", ")}</small>}
          {response.result.objection_category && <div className="summary"><b>Proposed category · {response.result.objection_category}</b><p>Candidate quotation: “{response.result.buyer_quote}”</p><small>Confirm the source and category before recording it in the CRM.</small></div>}
          {response.result.draft && <label>Editable draft — review before use<textarea defaultValue={response.result.draft} rows={5} /></label>}
          {response.result.limitations.map((limitation, index) => <small key={index}>Limitation: {limitation}</small>)}
          <p><LockKeyhole size={14} /> Drafts and summaries are not sent to buyers and do not change CRM records.</p>
        </div>
      )}
    </section>
  )
}

function RecordedFacts({ records }: Pick<AssistResult, "records">) {
  if (!records) return null
  return (
    <div className="pulse-ai-result">
      <strong>CRM records only · No AI answer</strong>
      <p>{records.summary}</p>
      {records.findings.map(finding => (
        <p key={finding.evidence_ids.join(",")}>{finding.statement} <small>Evidence: {finding.evidence_ids.join(", ")}</small></p>
      ))}
    </div>
  )
}

function AskAnswer({ answer }: { answer: NonNullable<AssistResult["result"]> }) {
  const references = answer.evidence_ids.length
    ? answer.evidence_ids
    : answer.findings.flatMap(finding => finding.evidence_ids)
  const copy = () => navigator.clipboard.writeText([
    answer.summary,
    ...answer.findings.map(finding => finding.statement),
    "Evidence: " + references.join(", "),
  ].join("\n"))
  return (
    <div className="ask-answer">
      <div className="ask-answer-heading">
        <b>Pulse · independently grounded answer</b>
        <button type="button" className="secondary" onClick={() => void copy()}><Copy size={14} />Copy</button>
      </div>
      <p>{answer.summary}</p>
      {answer.findings.map((finding, index) => <p key={index}>{finding.statement} <small>Evidence: {finding.evidence_ids.join(", ")}</small></p>)}
      <small>Evidence references: {references.join(", ")}</small>
      {answer.limitations.map((limitation, index) => <small key={index}>Limitation: {limitation}</small>)}
    </div>
  )
}

type Policy = {
  enabled: boolean
  provider: string
  base_url: string
  model: string
  capabilities: Record<Capability, boolean>
  daily_request_limit: number
  monthly_cost_limit_inr: number | null
}
const initialPolicy: Policy = {
  enabled: false, provider: "ollama", base_url: "http://host.docker.internal:11434", model: "qwen3:1.7b",
  capabilities: Object.fromEntries(capabilities.map((key) => [key, false])) as Record<Capability, boolean>,
  daily_request_limit: 100, monthly_cost_limit_inr: null,
}

export function PulseAISettings() {
  const [policy, setPolicy] = useState<Policy>(initialPolicy)
  const [status, setStatus] = useState<{ configured: boolean; available: boolean; reason: string; model?: string }>()
  const [usage, setUsage] = useState<{ total_requests: number; recorded_cost_inr: number; cost_basis: string; capabilities: { capability: string; requests: number; prompt_tokens: number; completion_tokens: number; cache_hits: number; latency_ms_total: number; recorded_cost_inr: number }[] }>()
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function load() {
    const [config, actualUsage] = await Promise.all([request("pulse/ai/settings"), request("pulse/ai/usage")])
    setPolicy(config)
    setUsage(actualUsage)
  }
  useEffect(() => { void load().catch((e) => setError((e as Error).message)) }, [])
  function patch<K extends keyof Policy>(key: K, value: Policy[K]) { setPolicy((current) => ({ ...current, [key]: value })) }
  async function save() {
    setBusy(true); setError(""); setMessage("")
    try {
      const result = await request("pulse/ai/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(policy) })
      setPolicy(result); setMessage("AI controls saved. Normal Pulse continues to work when AI is off.")
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  async function check() {
    setBusy(true); setError("")
    try { setStatus(await request("pulse/ai/status")) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  if (staff.role !== "admin") return null
  return (
    <section className="panel pulse-ai-settings">
      <h2><Bot size={18} /> Attract Pulse AI controls</h2>
      <p>AI is off by default. Only local Ollama inference is implemented. No hosted provider or paid API is configured.</p>
      {message && <p className="summary" role="status">{message}</p>}{error && <p className="error" role="alert">{error}</p>}
      <label className="actions"><input type="checkbox" checked={policy.enabled} onChange={(e) => patch("enabled", e.target.checked)} /> Enable optional AI for staff</label>
      <label>Local Ollama address<input value={policy.base_url} onChange={(e) => patch("base_url", e.target.value)} /></label>
      <label>Model name<input value={policy.model} onChange={(e) => patch("model", e.target.value)} /></label>
      <fieldset><legend>Individual capabilities</legend>{capabilities.map((capability) => <label className="actions" key={capability}><input type="checkbox" checked={policy.capabilities[capability]} disabled={!policy.enabled} onChange={(e) => patch("capabilities", { ...policy.capabilities, [capability]: e.target.checked })} /> {capability === "ask" ? "Ask Pulse" : capability}</label>)}</fieldset>
      <label>Maximum inference requests per day<input type="number" min={1} max={10000} value={policy.daily_request_limit} onChange={(e) => patch("daily_request_limit", Number(e.target.value))} /></label>
      <label>Maximum recorded provider expenditure per month (INR; Ollama reports no API charge)<input type="number" min={0} step="0.01" value={policy.monthly_cost_limit_inr ?? ""} onChange={(e) => patch("monthly_cost_limit_inr", e.target.value === "" ? null : Number(e.target.value))} /></label>
      <div className="actions"><button className="primary" disabled={busy} onClick={() => void save()}><Save size={15} /> Save controls</button><button className="secondary" disabled={busy} onClick={() => void check()}><RefreshCw size={15} /> Check local provider</button></div>
      {status && <p role="status" className={status.available ? "summary" : "error"}>Ollama {status.available ? "available" : "unavailable"}: {status.reason} · {status.model || policy.model}</p>}
      <h3>Actual usage (last 30 days)</h3>
      {!usage ? <p>Loading usage records…</p> : <><p>{usage.total_requests} recorded requests · ₹{usage.recorded_cost_inr.toLocaleString("en-IN")} recorded direct provider charges</p><small>{usage.cost_basis}</small>{usage.capabilities.map((item) => <p key={item.capability}>{item.capability}: {item.requests} requests · {item.prompt_tokens + item.completion_tokens} reported tokens · {item.cache_hits} cache hits · {item.latency_ms_total} ms recorded inference time</p>)}</>}
      <small>Monthly estimates cover direct provider charges only. Local electricity and hardware costs are not measured here.</small>
    </section>
  )
}
