import { useEffect, useState, type FormEvent } from "react"
import { Bot, CircleHelp, LockKeyhole, RefreshCw, Save, Sparkles } from "lucide-react"
import { post, request, staff } from "./api"

const capabilities = ["trace", "guard", "recover", "insight", "audit", "ask"] as const
type Capability = (typeof capabilities)[number]
type AssistResult = {
  available: boolean
  state?: string
  detail?: string
  cached?: boolean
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
      <label className="actions">
        <input type="checkbox" checked={enabled} disabled={!ready} onChange={(e) => void change(e.target.checked)} />
        Allow optional AI assistance for my account
      </label>
      <small>This setting is personal and does not override administrator controls.</small>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function PulseAssist({
  leadId,
  capability,
  title,
}: {
  leadId?: number
  capability: Capability
  title: string
}) {
  const [question, setQuestion] = useState("")
  const [response, setResponse] = useState<AssistResult>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [preferenceReady, setPreferenceReady] = useState(false)
  const [employeeEnabled, setEmployeeEnabled] = useState(false)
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
    if (!preferenceReady || !employeeEnabled) return
    setBusy(true)
    setError("")
    setResponse(undefined)
    try {
      setResponse(await post("pulse/ai/assist", { capability, lead_id: leadId, question: question || undefined }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel pulse-ai-assist">
      <div className="bar">
        <div><h3><Sparkles size={17} /> {title}</h3><p>Optional assistance grounded in records you can access.</p></div>
      </div>
      <form onSubmit={(e) => void submit(e)}>
        {(capability === "ask" || capability === "audit") && (
          <label>
            {capability === "ask" ? "Ask about your accessible CRM records" : "Briefing focus (optional)"}
            <input value={question} onChange={(e) => setQuestion(e.target.value)} minLength={capability === "ask" ? 3 : undefined} maxLength={600} required={capability === "ask"} placeholder="For example, what recorded factors appear in overdue follow-ups?" />
          </label>
        )}
        <button className="secondary" disabled={busy || !preferenceReady || !employeeEnabled || (capability !== "ask" && capability !== "audit" && !leadId)}>
          <Bot size={16} /> {busy ? "Checking grounded evidence…" : capability === "recover" ? "Prepare reviewable draft" : capability === "insight" ? "Suggest an objection extraction" : capability === "guard" ? "Explain recorded risk" : capability === "trace" ? "Summarize recorded journey" : capability === "audit" ? "Prepare executive briefing" : "Ask Pulse"}
        </button>
      </form>
      {preferenceReady && !employeeEnabled && <p role="status" className="pulse-ai-state">AI is off for your account. You can change this in the Pulse Action Centre.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {response && !response.available && (
        <p role="status" className="pulse-ai-state"><CircleHelp size={16} /> {response.detail || "AI assistance is currently unavailable."}</p>
      )}
      {response?.result && (
        <div className="pulse-ai-result" role="status">
          <strong>{response.result.summary}</strong>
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
