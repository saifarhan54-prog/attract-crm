import { useState, useEffect } from "react"
import { Server, Database, CircleCheck, CircleAlert, LoaderCircle, RefreshCw } from "lucide-react"
import { api } from "./api"
const services = [
  { label: "Backend API", icon: Server, path: "/api/health", expected: "ok", detail: "FastAPI" },
  { label: "Database", icon: Database, path: "/api/ready", expected: "ready", detail: "PostgreSQL" },
]

async function check(service: (typeof services)[number]) {
  try {
    const response = await fetch(api + service.path, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    })
    if (response.ok && (await response.json()).status === service.expected) return "Connected"
    if (response.status === 503) return "Unavailable"
  } catch {
    // A failed request cannot establish the underlying database state.
  }
  return "Unverified"
}

export function StatusPage() {
  const [busy, setBusy] = useState(true)
  const [states, setStates] = useState<string[]>([])
  const [checked, setChecked] = useState("")
  async function refresh() {
    setBusy(true)
    setStates(await Promise.all(services.map(check)))
    setChecked(new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }))
    setBusy(false)
  }
  useEffect(() => {
    void refresh()
  }, [])
  const healthy = states.every((state) => state === "Connected")
  const Status = busy ? LoaderCircle : healthy ? CircleCheck : CircleAlert

  return (
    <main id="status" className="mx-auto max-w-5xl px-5 py-10 sm:px-12 sm:py-16">
      <div className="eyebrow text-indigo-700">Administrator</div>
      <div className="my-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">System status</h1>
        <button className="refresh" onClick={refresh} disabled={busy}>
          <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
          Check again
        </button>
      </div>
      <p className="text-slate-600">
        Check the connection between this browser, the API and PostgreSQL.
      </p>
      <section aria-live="polite" className="panel mt-8">
        <div className="flex flex-wrap items-center gap-3 bg-slate-50/70 p-6">
          <Status className={busy ? "animate-spin" : healthy ? "text-emerald-700" : "text-amber-700"} />
          <h2 className="font-semibold text-base">
            {busy
              ? "Checking services"
              : healthy
                ? "Both connections verified"
                : "Check service connections"}
          </h2>
          {!busy && <span className="ml-auto text-xs text-slate-600">Checked at {checked} IST</span>}
        </div>
        {services.map(({ label, icon: Icon, detail, path }, i) => (
          <div className="row" key={path}>
            <span className="tile">
              <Icon size={21} />
            </span>
            <div>
              <h3 className="font-semibold">{label}</h3>
              <p className="text-slate-500">{detail}</p>
            </div>
            <code className="ml-auto hidden text-xs text-slate-500 lg:block">GET {path}</code>
            <span className="badge" data-ok={!busy && states[i] === "Connected"}>
              {busy ? "Checking" : states[i]}
            </span>
          </div>
        ))}
      </section>
      {!busy && !healthy && (
        <p className="mt-5">Verify the API is running before checking database readiness.</p>
      )}
    </main>
  )
}
