import { useEffect, useState, type ReactNode } from "react"
import { date, request, staff } from "./api"
import { RefreshCw } from "lucide-react"
import "./reports.css"

type Report = { sources: string[]; as_of: string; owners?: { id: string; name: string }[] }
export function ReportPage<T extends Report>({
  title,
  path,
  children,
  actions,
}: {
  title: string
  path: string
  children: (r: T) => ReactNode
  actions?: (reload: () => void) => ReactNode
}) {
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
  const [filters, set] = useState({
    from: today.slice(0, 8) + "01",
    to: today,
    source: "",
    owner_id: "",
  })
  const [data, show] = useState<T>()
  const [error, fail] = useState("")
  const [busy, wait] = useState(true)
  const [rev, bump] = useState(0)
  const reload = () => bump((n) => n + 1)
  useEffect(() => {
    let active = true
    wait(true)
    fail("")
    const params = new URLSearchParams(filters)
    if (!filters.owner_id) params.delete("owner_id")
    request("reports/" + path + "?" + params)
      .then((r) => {
        if (active) show(r)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
      .finally(() => {
        if (active) wait(false)
      })
    return () => {
      active = false
    }
  }, [filters, path, rev])
  return (
    <main className="workspace reports">
      <div className="bar">
        <div>
          <h1>{title}</h1>
          <p>Buyers acquired in this period · IST</p>
        </div>
        {actions?.(reload)}
      </div>
      <div className="actions scope">
        {(["from", "to"] as const).map((k) => (
          <label key={k}>
            {k === "from" ? "From" : "To"}
            <input
              type="date"
              value={filters[k]}
              onChange={(e) => set({ ...filters, [k]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Source
          <select value={filters.source} onChange={(e) => set({ ...filters, source: e.target.value })}>
            <option value="">All sources</option>
            {data?.sources.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {staff.role !== "rep" && data?.owners && (
          <label>
            Representative
            <select
              value={filters.owner_id}
              onChange={(e) => set({ ...filters, owner_id: e.target.value })}
            >
              <option value="">All representatives</option>
              {data.owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="secondary" onClick={reload} aria-label="Refresh report">
          <RefreshCw />
        </button>
      </div>
      {busy ? (
        <p>Loading report…</p>
      ) : error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : (
        data && (
          <>
            <small>Outcomes through {date(data.as_of)} IST · Original acquisition source</small>
            {children(data)}
          </>
        )
      )}
    </main>
  )
}
export function Card({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  hint?: string
}) {
  return (
    <div className="panel">
      <p className="actions">
        {icon}
        {label}
      </p>
      <strong>{value}</strong>
      <small>{hint}</small>
    </div>
  )
}
export function Bar({ value, max }: { value: number; max: number }) {
  return (
    <div className="track">
      <div style={{ width: (max ? (value / max) * 100 : 0) + "%" }} />
    </div>
  )
}
