import { useEffect, useState, type FormEvent } from "react"
import { Building2, ChartNoAxesColumnIncreasing, LockKeyhole, LogOut, Target, Trophy, Wallet } from "lucide-react"
import { date, post, request, staff } from "./api"
import "./broker.css"

type Project = { id: string; name: string }
type Referral = {
  id: number
  buyer: string
  project: string
  tagged_at: string
  expires_at: string
  booked_at: string | null
  unit: string | null
  commission_inr: number | null
  status: "Protected" | "Booked" | "Expired"
}
type Scorecard = {
  month: string
  protected: number
  booked: number
  total_commission_inr: number
  referrals: Referral[]
  leaderboard: { rank: number; broker: string; bookings: number; is_you: boolean }[]
}
const money = (value: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0,
}).format(value)

export function Broker({ signOut }: { signOut: () => Promise<void> }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [score, setScore] = useState<Scorecard>()
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState("All")
  const [mayRetry, setMayRetry] = useState(false)

  async function load() {
    setLoading(true)
    setError("")
    setMayRetry(false)
    try {
      const [projectList, scorecard] = await Promise.all([request("broker/projects"), request("broker/scorecard")])
      setProjects(projectList)
      setScore(scorecard)
    } catch (e) {
      setMayRetry(true)
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])
  useEffect(() => { document.title = "Broker workspace | Attract CRM" }, [])

  async function refer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setNotice("")
    setError("")
    setMayRetry(false)
    try {
      const result = await post("broker/referrals", {
        project_id: data.get("project_id"), name: data.get("name"), phone: data.get("phone"),
        email: data.get("email"), consent: data.has("consent"),
      })
      form.reset()
      setView("All")
      setNotice("Referral protected until " + date(result.expires_at) + ".")
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const referrals = score?.referrals.filter(item => view === "All" || item.status === view) ?? []
  return <div className="broker-workspace">
    <header className="broker-header">
      <div className="actions"><span className="logo"><Building2 size={20} /></span><strong>Attract CRM</strong></div>
      <div className="actions">
        {import.meta.env.VITE_SIMULATION === "true" && <span className="simulation-indicator">Simulation · Fictional data</span>}
        <button className="secondary" onClick={() => { void signOut().catch(e => setError(e.message)) }}>
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </header>
    <main className="workspace broker-main">
      <section className="broker-hero">
        <p className="broker-kicker">PARTNER WORKSPACE</p>
        <h1>Broker workspace</h1>
        <p>Welcome, {staff.name}. Register referrals and see which buyers have booked a sale.</p>
      </section>
      {error && <div className="broker-feedback" role="alert">
        {error} {mayRetry && <button className="secondary" onClick={() => void load()}>Try again</button>}
      </div>}
      {notice && <p className="broker-feedback broker-positive" role="status">{notice}</p>}
      {loading && !score && <p role="status">Loading broker scorecard…</p>}
      {score && <section className="broker-metrics" aria-label="My broker scorecard">
        <div><Target size={19} /><span>Protected referrals</span><strong>{score.protected}</strong></div>
        <div><ChartNoAxesColumnIncreasing size={19} /><span>Booked sales</span><strong>{score.booked}</strong></div>
        <div><Wallet size={19} /><span>Fictional commission · all time</span><strong>{money(score.total_commission_inr)}</strong></div>
      </section>}
      <div className="broker-grid">
        <section className="broker-panel">
          <h2>Register a referral</h2>
          <p>The first valid referral is protected for 60 days. Registering the same buyer again won’t extend it.</p>
          <form onSubmit={refer}>
            <label>Project
              <select name="project_id" required defaultValue="">
                <option disabled value="">Select a project</option>
                {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            <label>Buyer name<input name="name" required minLength={2} maxLength={160} /></label>
            <label>Indian mobile number<input name="phone" type="tel" required autoComplete="off" placeholder="+91" maxLength={24} /></label>
            <label>Buyer email (optional)<input name="email" type="email" autoComplete="off" maxLength={160} /></label>
            <label className="broker-checkbox">
              <input type="checkbox" name="consent" required />
              The buyer has agreed to be contacted about this referral.
            </label>
            <button className="primary" disabled={busy || loading || !projects.length} aria-busy={busy}>
              {busy ? "Registering…" : "Register referral"}
            </button>
          </form>
        </section>
        <section className="broker-panel">
          <div className="actions"><Trophy size={19} /><h2>Monthly leaderboard</h2></div>
          {score && <p>{score.month} · booked sales only · India time</p>}
          {score && (score.leaderboard.length ? <ol className="broker-ranking">
            {score.leaderboard.map(row => <li key={row.broker + row.rank}>
              <strong>{row.rank}. {row.broker}{row.is_you ? " (you)" : ""}
                <meter aria-label={row.broker + " monthly sales"} min={0}
                  max={Math.max(1, ...score.leaderboard.map(item => item.bookings))} value={row.bookings} />
              </strong>
              <span>{row.bookings} {row.bookings === 1 ? "sale" : "sales"}</span>
            </li>)}
          </ol> : <p className="broker-empty">No credited sales this month. Rankings appear when staff book a sale inside a referral’s protection window.</p>)}
          <p className="broker-note"><LockKeyhole size={16} /> Rankings share broker names and sales counts, not buyer details or commission.</p>
        </section>
      </div>
      <section className="broker-panel broker-history">
        <div className="broker-history-head">
          <div><h2>My referrals</h2><p>Commission applies only to a booked sale with a unit allocation. No payments are sent.</p></div>
          <label>Show <select value={view} onChange={e => setView(e.target.value)}>
            {["All", "Protected", "Booked", "Expired"].map(item => <option key={item}>{item}</option>)}
          </select></label>
        </div>
        {score && (referrals.length ? <ul className="broker-referrals">
          {referrals.map(referral => <li key={referral.id}>
            <div><strong>{referral.buyer}</strong><span>{referral.project}</span></div>
            <div><strong>{referral.status}</strong><span>Protection ends {date(referral.expires_at)}</span></div>
            {referral.booked_at && <div>
              <strong>{money(referral.commission_inr ?? 0)}</strong>
              <span>Booked {date(referral.booked_at)} · Unit {referral.unit}</span>
            </div>}
          </li>)}
        </ul> : <p className="broker-empty">{view === "All" ? "Your referrals will appear here after you register a buyer." : "No referrals match this filter."}</p>)}
      </section>
    </main>
  </div>
}
