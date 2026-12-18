import { staff } from "./api"
import { useEffect, useState } from "react"
import { ArrowRight, Settings2, UsersRound, Globe, Building2 } from "lucide-react"
import { date, post, request, type Lead } from "./api"
import "./routing.css"
import { duration, type Funnel } from "./SalesPerformance"
import { Comparison } from "./Comparison"

export type Rep = { id: number; name: string; email: string; active: boolean; buyers: number }
type Settings = {
  mode: "round_robin" | "project"
  version: number
  active_ids: number[]
  global_ids: number[]
  projects: Record<string, number[]>
}
type State = Omit<Settings, "active_ids"> & {
  representatives: Rep[]
  actors: { id: number; name: string; role: string }[]
  cursors: { project_id: string | null; last_rep_id: number | null }[]
  unassigned: number
}
type Assignment = {
  id: number
  assigned_at: string
  previous_id: number | null
  rep_id: number
  method: string
  reason: string
  actor: string | null
  previous: string | null
  representative: string | null
  actor_id: number | null
  mode: string
}

function draft(s: State): Settings {
  return {
    mode: s.mode,
    version: s.version,
    projects: s.projects,
    global_ids: s.global_ids,
    active_ids: s.representatives.filter((r) => r.active).map((r) => r.id),
  }
}
function toggle(ids: number[], id: number) {
  return ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]
}

function TeamResults() {
  const [report, setReport] = useState<Funnel>()
  const [error, fail] = useState("")
  useEffect(() => {
    const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    request("reports/funnel?from=" + today.slice(0, 8) + "01&to=" + today)
      .then(setReport).catch(e => fail(e.message))
  }, [])
  if (error) return <p role="alert">{error}</p>
  if (!report) return <p>Loading performance...</p>
  const { total, by_rep } = report
  const count = total.reached.new.length
  const waiting = by_rep.filter(g => g.unanswered > 0)
    .sort((a,b) => b.unanswered - a.unanswered)
  return <section className="team-results">
    <div className="bar"><h2>Buyers acquired this month</h2>
      <a className="link" href="/performance">Explore performance <ArrowRight size={15} /></a>
    </div>
    {!count ? <p>No buyers acquired this month.</p> : <>
      <p>{count} buyers, {total.reached.visit_done.length} completed visitors and {total.reached.booked.length} sales.
        {" "}Average first response {duration(total.avg_seconds)} across {total.responded} replies.</p>
      <div className="visual-pair">
        <Comparison title="Completed visitors by assigned rep" rows={by_rep.map(g => ({ label:g.label, value:g.reached.visit_done.length }))} />
        <Comparison title="Sales by assigned rep" rows={by_rep.map(g => ({ label:g.label, value:g.reached.booked.length }))} />
      </div>
      <p>Both charts group buyers by their current sales rep. After a transfer, a sale appears under the new rep even if someone else closed it.</p>
      <div className="team-attention">
        <strong>{total.unanswered} without a recorded first response</strong>
        {waiting.map(g => <a key={g.key} href={"/buyers?response=no_first_response&owner_id=" + (g.key || "unassigned")}>
          {g.label} ({g.unanswered}) <ArrowRight size={14} /></a>)}
        {!!waiting.length && <small>Open an owner's unanswered buyers across all dates.</small>}
      </div>
    </>}
  </section>
}

function Team({ state }: { state: State }) {
  const maxAssigned = Math.max(0, ...state.representatives.map((r) => r.buyers))
  const review =
    state.unassigned + state.representatives.reduce((n, r) => n + (r.active ? 0 : r.buyers), 0)
  return (
    <>
      <div className="bar">
        <div>
          <h1>Sales team</h1>
          <p>Current ownership across all buyer profiles</p>
        </div>
        <a href="/routing" className="primary">
          <Settings2 />
          Routing settings
        </a>
      </div>
      <div className="overview">
        <div>
          <small>Active policy</small>
          <strong>{state.mode === "project" ? "Project-based" : "Round-robin"}</strong>
        </div>
        <a href="/?owner_id=unassigned">
          <small>Unassigned</small>
          <strong>
            {state.unassigned} buyers <ArrowRight />
          </strong>
        </a>
        <a href="/?owner_id=review">
          <small>Manager review</small>
          <strong>
            {review} buyers <ArrowRight />
          </strong>
        </a>
      </div>
      <TeamResults />
      <h2>Administration & supervision</h2>
      <div className="actions">
        {state.actors.map((a) => (
          <span className="summary" key={a.id}>
            {a.name} · {a.role === "admin" ? "Administrator" : "Manager"}
          </span>
        ))}
      </div>
      <h2>Representatives</h2>
      <p>Manager review includes unassigned buyers and buyers with inactive representatives.</p>
      <div className="rep-grid">
        {state.representatives.map((r) => (
          <section className="panel" key={r.id}>
            <div className="rep-head">
              <span className="avatar">
                {r.name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")}
              </span>
              <div>
                <h3>{r.name}</h3>
                <p>{r.email}</p>
              </div>
            </div>
            <div className="bar">
              <span className={r.active ? "available" : "attention"}>
                {r.active ? "Active" : "Inactive"}
              </span>
              <span>{state.global_ids.includes(r.id) ? "In global pool" : "Outside global pool"}</span>
            </div>
            <small>Project membership</small>
            <p>
              {Object.keys(state.projects)
                .filter((key) => state.projects[key].includes(r.id))
                .join(", ") || "None"}
            </p>
            <a href={"/?owner_id=" + r.id} className="bar">
              {r.buyers} assigned buyers <ArrowRight />
            </a>
            <div className="rep-workload-track" aria-hidden="true">
              <span style={{ width: (maxAssigned ? r.buyers / maxAssigned * 100 : 0) + "%" }} />
            </div>
          </section>
        ))}
      </div>
      {!state.representatives.length && <p>No representatives available.</p>}
    </>
  )
}

function Editor({ state, update }: { state: State; update: (s: State) => void }) {
  const [form, setForm] = useState(() => draft(state))
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [error, setError] = useState("")
  function edit(changes: Partial<Settings>) {
    setForm({ ...form, ...changes })
    setFeedback("")
    setError("")
  }
  const pools = [
    { id: null, label: "Global pool", ids: form.global_ids },
    ...Object.entries(form.projects).map(([id, ids]) => ({ id, label: id, ids })),
  ]
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError("")
        setFeedback("")
        try {
          const next = await request("routing", {
            method: "PUT",
            body: JSON.stringify(form),
            headers: { "Content-Type": "application/json" },
          })
          update(next)
          setForm(draft(next))
          setFeedback("Routing settings saved")
        } catch (err) {
          setError((err as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="bar">
        <div>
          <h1>Routing settings</h1>
          <p>New enquiries use the saved rules. Existing buyers keep their representative.</p>
        </div>
        <a href="/team" className="secondary">
          <UsersRound />
          Sales team
        </a>
      </div>
      <fieldset disabled={busy}>
        <legend>Distribution mode</legend>
        <div className="policy-options">
          {(["round_robin", "project"] as const).map((mode) => (
            <label className={mode === form.mode ? "selected" : ""} key={mode}>
              {mode === "round_robin" ? <Globe /> : <Building2 />}
              <span>
                <b>{mode === "round_robin" ? "Round-robin" : "Project-based"}</b>
                <p>
                  {mode === "round_robin"
                    ? "Rotate through the global pool."
                    : "Use a separate rotation for each project."}
                </p>
              </span>
              <input
                name="mode"
                type="radio"
                value={mode}
                checked={form.mode === mode}
                onChange={() => edit({ mode })}
              />
            </label>
          ))}
        </div>
        <h2>Availability</h2>
        <p>Inactive representatives keep their buyers and receive no new assignments.</p>
        <div className="rep-checks">
          {state.representatives.map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                aria-label={"Active " + r.name}
                checked={form.active_ids.includes(r.id)}
                onChange={() => edit({ active_ids: toggle(form.active_ids, r.id) })}
              />
              {r.name}
            </label>
          ))}
        </div>
        <h2>Assignment pools</h2>
        <p>
          Choose members in each pool. Rotation follows the displayed order and skips inactive members.
        </p>
        {pools.map(({ id, label, ids }) => {
          const cursor = state.cursors.find((c) => c.project_id === id)?.last_rep_id
          const last = state.representatives.find((r) => r.id === cursor)
          const inUse = (form.mode === "project") === (id !== null)
          return (
            <section className="routing-pool" key={label}>
              <div className="bar">
                <b>
                  {label} {inUse && <span className="stage">Selected</span>}
                </b>
                <small>Last turn · {last?.name || "No assignments"}</small>
              </div>
              <div className="rep-checks">
                {state.representatives.map((r) => (
                  <label key={r.id}>
                    <input
                      aria-label={label + " " + r.name}
                      type="checkbox"
                      checked={ids.includes(r.id)}
                      onChange={() =>
                        edit(
                          id === null
                            ? { global_ids: toggle(ids, r.id) }
                            : { projects: { ...form.projects, [id]: toggle(ids, r.id) } },
                        )
                      }
                    />
                    {r.name}
                    {!form.active_ids.includes(r.id) && <small>Inactive</small>}
                  </label>
                ))}
              </div>
              {inUse && !ids.some((i) => form.active_ids.includes(i)) && (
                <p className="attention">No active members. New buyers will be unassigned.</p>
              )}
            </section>
          )
        })}
      </fieldset>
      <div className="save-bar">
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => edit(draft(state))}>
          Discard edits
        </button>
        {error ? (
          <p role="alert" className="error">
            {error}{" "}
            <button type="button" onClick={() => location.reload()}>
              Reload
            </button>
          </p>
        ) : (
          <p role="status">{feedback}</p>
        )}
      </div>
    </form>
  )
}

export function Routing({ settings }: { settings: boolean }) {
  const [state, setState] = useState<State>()
  const [error, setError] = useState("")
  useEffect(() => {
    request("routing")
      .then(setState)
      .catch((e) => setError(e.message))
  }, [])
  return (
    <main className="workspace routing">
      {error ? (
        <p role="alert">
          {error}{" "}
          <button className="link" onClick={() => location.reload()}>
            Retry
          </button>
        </p>
      ) : !state ? (
        "Loading team…"
      ) : settings ? (
        <Editor state={state} update={setState} />
      ) : (
        <Team state={state} />
      )}
    </main>
  )
}

export function Ownership({ lead, changed }: { lead: Lead; changed: (data: Lead) => void }) {
  const [state, setState] = useState<State>()
  const [history, setHistory] = useState<Assignment[]>([])
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const path = "leads/" + lead.id
  const load = () =>
    Promise.all([staff.role === "rep" ? null : request("routing"), request(path + "/assignments")]).then(
      ([s, events]) => {
        setState(s)
        setHistory(events)
      },
    )
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [lead.id])
  if (!state && staff.role !== "rep") return <p>{error || "Loading ownership…"}</p>
  const ids = !state
    ? []
    : state.mode === "project"
      ? state.projects[lead.project_id] || []
      : state.global_ids
  const choices = (state?.representatives || []).filter(
    (r) => r.active && ids.includes(r.id) && r.id !== lead.owner_id,
  )

  return (
    <section className="ownership">
      <div className="bar">
        <div>
          <small>Current representative</small>
          <h4>{lead.owner || "Unassigned"}</h4>
          {!lead.owner_active && (
            <span className="attention">
              Manager review · {lead.owner ? "Inactive owner" : "No owner"}
            </span>
          )}
        </div>
        {state && !editing && (
          <button
            className="secondary"
            onClick={() => {
              setEditing(true)
              setSaved(false)
            }}
          >
            {lead.owner ? "Reassign" : "Assign"}
          </button>
        )}
      </div>
      {editing && (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            setBusy(true)
            setError("")
            try {
              await post(path + "/assignments", {
                rep_id: Number(fields.get("rep")),
                reason: fields.get("reason"),
                version: lead.version,
              })
              setEditing(false)
              setSaved(true)
              const updated = await request(path)
              changed(updated)
              await load()
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <h4>Change ownership for {lead.name}</h4>
          {choices.length ? (
            <>
              <label>
                New representative
                <select required name="rep">
                  <option value="">Choose representative</option>
                  {choices.map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Reason
                <input
                  required
                  minLength={5}
                  maxLength={500}
                  name="reason"
                  list="reasons"
                  placeholder="Choose or enter a reason"
                />
              </label>
              <datalist id="reasons">
                {[
                  "Representative unavailable",
                  "Buyer requested another representative",
                  "Project expertise required",
                  "Manager-directed workload redistribution",
                ].map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
              <button disabled={busy} className="primary">
                Confirm assignment
              </button>
            </>
          ) : (
            <p>No eligible replacements. Review routing settings.</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setEditing(false)
              setError("")
            }}
          >
            Cancel
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saved && <p role="status">Assignment saved</p>}
      <h3>Assignment history</h3>
      {!history.length && <p>No assignments recorded</p>}
      {history.map((a) => (
        <div className="entry" key={a.id}>
          <small>
            {date(a.assigned_at)} IST · {a.method} · {a.mode === "project" ? "Project" : "Round-robin"}
          </small>
          <h4>
            {a.previous || "Unassigned"} → {a.representative || "Unassigned"}
          </h4>
          <p>
            {a.reason} · {a.actor_id ? a.actor || "#" + a.actor_id : "System"}
          </p>
        </div>
      ))}
    </section>
  )
}
