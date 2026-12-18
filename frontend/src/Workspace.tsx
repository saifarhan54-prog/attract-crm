import { staff } from "./api"
import { ContactCard, Indicator } from "./Response"
import { BuyerFlow, stages } from "./Pipeline"
import { Ownership, type Rep } from "./Routing"
import { useEffect, useState, useRef, type ReactNode } from "react"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
} from "lucide-react"
import {
  date,
  download,
  post,
  request,
  unique,
  type Activity,
  type Channel,
  type Conflict,
  type Lead,
  type Report,
} from "./api"
import { EnquiryForm } from "./Enquiry"
import { PulseTimeline } from "./Pulse"
import { PulseAssist } from "./PulseAI"

function Panel({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog className="buyer-dialog" ref={ref} onCancel={close} aria-label={title}>
      <div className="bar">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="buyer-scroll">{children}</div>
    </dialog>
  )
}

function Importer({ refresh }: { refresh: () => void }) {
  const [report, setReport] = useState<Report>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const key = useRef(crypto.randomUUID())
  return (
    <>
      <p>
        Upload a UTF-8 CSV with up to 1,000 rows (2 MiB). Each upload records new enquiries, including
        returns.
      </p>
      <button
        className="link"
        onClick={() => download("imports/leads/template", "template").catch((e) => setError(e.message))}
      >
        Download template
      </button>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const file = new FormData(e.currentTarget).get("file") as File
          setBusy(true)
          setError("")
          setReport(undefined)
          try {
            const result = await request("imports/leads?batch_id=" + key.current, {
              method: "POST",
              body: file,
            })
            setReport(result)
            refresh()
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <input
          type="file"
          aria-label="Lead CSV"
          required
          accept=".csv"
          name="file"
          disabled={busy}
          onChange={() => {
            key.current = crypto.randomUUID()
            setReport(undefined)
          }}
        />
        <button className="primary" disabled={busy || !!report}>
          {busy ? "Importing…" : "Import enquiries"}
        </button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {report && (
        <section className="summary" role="status">
          <strong>
            {report.total} processed · {report.new} new · {report.merged} merged · {report.invalid}{" "}
            invalid · {report.conflict} conflicts
          </strong>
          {report.errors.map((e) => (
            <p key={e.row}>
              Row {e.row} · {e.message || "Identity conflict — see Review"}
            </p>
          ))}
        </section>
      )}
    </>
  )
}

function Profile({ id, refresh }: { id: number; refresh: () => void }) {
  const [lead, setLead] = useState<Lead>()
  const [events, setEvents] = useState<Activity[]>([])
  const [error, setError] = useState("")
  const [interactionError, setInteractionError] = useState("")
  const [historyVersion, setHistoryVersion] = useState(0)
  useEffect(() => {
    let active = true
    const load = () =>
      Promise.all([request("leads/" + id), request("leads/" + id + "/events")])
        .then(([data, history]) => {
          if (!active) return
          setLead(data)
          setEvents(history)
          setError("")
        })
        .catch((e) => {
          if (active) {
            setLead(undefined)
            setEvents([])
            setError(e.message)
          }
        })
    void load()
    const timer = setInterval(load, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [id])
  if (!lead)
    return (
      <p className={error ? "error-state" : "loading-state"} role={error ? "alert" : undefined}>
        {error || "Loading profile…"}
      </p>
    )
  const responseDuration =
    lead.response_seconds == null
      ? null
      : lead.response_seconds < 1
        ? "<1 sec"
        : lead.response_seconds < 60
          ? `${Math.round(lead.response_seconds)} sec`
          : `${Math.round(lead.response_seconds / 60)} min`
  return (
    <div className="buyer-profile">
      <div className="profile-hero">
        <div className="profile-avatar" aria-hidden="true">
          {lead.name
            .split(/\s+/)
            .slice(0, 2)
            .map((name) => name[0])
            .join("")
            .toUpperCase()}
        </div>
        <div className="profile-heading">
          <div className="profile-tags">
            <span className="stage" data-stage={lead.stage}>
              {stages[lead.stage]}
            </span>
            <span className="profile-source">First source · {lead.source}</span>
          </div>
          <h2>{lead.name}</h2>
          <p>{lead.project_id} · The Imperial Reserve, Guwahati</p>
        </div>
        <span className="profile-repeats">
          {lead.duplicates} repeat {lead.duplicates === 1 ? "enquiry" : "enquiries"}
        </span>
      </div>
      <section className="profile-facts" aria-label="Buyer details">
        <div className="profile-fact">
          <small>Contact</small>
          {lead.contacts.length ? (
            lead.contacts.map((contact) => <p key={contact.value}>{contact.value}</p>)
          ) : (
            <p>No contact detail recorded</p>
          )}
          <small>Contact details supplied by buyer · Unverified</small>
        </div>
        <div className="profile-fact">
          <small>Property preference</small>
          <p>{[lead.configuration, lead.budget, lead.timeline].filter(Boolean).join(" · ") || "Not supplied"}</p>
          <small>Recorded in enquiry history</small>
        </div>
        <div className="profile-fact">
          <small>Assigned representative</small>
          <p>{lead.owner || "Unassigned"}</p>
          <small>Created {date(lead.created)} IST</small>
        </div>
        <div className="profile-fact">
          <small>First response</small>
          <p>{lead.first_contact ? `${date(lead.first_contact)} IST` : "Not recorded"}</p>
          <small>
            {responseDuration ? `Response time · ${responseDuration}` : "No response duration recorded"}
          </small>
        </div>
        <div className="profile-fact">
          <small>Latest recorded enquiry</small>
          <p>{date(lead.latest)} IST</p>
        </div>
      </section>
      <BuyerFlow
        lead={lead}
        changed={(next) => {
          setLead(next)
          refresh()
        }}
      />
      <ContactCard
        lead={lead}
        changed={(next) => {
          setLead(next)
          refresh()
        }}
      />
      <Ownership
        key={lead.version}
        lead={lead}
        changed={(next) => {
          setLead(next)
          refresh()
        }}
      />
      <section className="profile-section">
        <div className="profile-section-heading">
          <div>
            <h3>Enquiry history</h3>
            <p>Recorded submissions and returning-buyer activity</p>
          </div>
          <span>{events.length} recorded</span>
        </div>
        {error && <p role="alert" className="error-state">{error}</p>}
        {!events.length && !error ? (
          <p className="empty-state">No enquiry submissions recorded.</p>
        ) : (
          <ol className="profile-timeline">
            {events.map(({ id, received, fields: f, result, origin }) => (
              <li key={id} className="entry">
                <small>{date(received)} IST · {origin}</small>
                <h4>{result === "new" ? "Buyer created" : "Enquiry merged"} · {f.source}</h4>
                <p>{f.campaign} / {f.source} / {f.sub_source}</p>
                <p>{[f.name, f.phone, f.email].filter(Boolean).join(" · ")}</p>
                <p>{[f.project_id, f.configuration, f.budget, f.timeline].filter(Boolean).join(" · ")}</p>
                <p className="whitespace-pre-wrap">{f.notes}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      {lead.stage !== "booked" && lead.stage !== "lost" && <form className="panel pulse-form" onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        const values = new FormData(form)
        try {
          await post(`pulse/interactions/${id}`, { kind: values.get("kind"), note: values.get("note") })
          form.reset()
          setInteractionError("")
          setHistoryVersion((n) => n + 1)
        } catch (reason) { setInteractionError((reason as Error).message) }
      }}>
        <h3>Record an interaction</h3>
        {!lead.first_contact && <p>Use Record Contact above for the first successful response. This form is for later interactions and does not change response timing.</p>}
        <label>Interaction type<select name="kind"><option>Phone call</option><option>Email</option><option>Meeting</option><option>Message</option><option>Other</option></select></label>
        <label>Recorded outcome<textarea name="note" minLength={5} maxLength={2000} required placeholder="Add a factual note about the interaction" /></label>
        {interactionError && <p className="error" role="alert">{interactionError}</p>}
        <button className="secondary" disabled={!lead.first_contact}>Save to journey</button>
      </form>}
      <section className="profile-section"><div className="profile-section-heading"><div><h3>Buyer Journey</h3><p>Recorded interactions and explainable Pulse context</p></div></div><PulseTimeline key={historyVersion} leadId={id} /></section>
      <section className="pulse-ai-profile" aria-label="Optional AI assistance">
        <h3>Optional Pulse assistance</h3>
        <div className="pulse-ai-grid">
          <PulseAssist leadId={id} capability="trace" title="Trace · Journey summary" />
          <PulseAssist leadId={id} capability="guard" title="Guard · Explain recorded risks" />
          <PulseAssist leadId={id} capability="recover" title="Recover · Reviewable follow-up draft" />
          <PulseAssist leadId={id} capability="insight" title="Insight · Human-confirmed objection candidate" />
        </div>
      </section>
    </div>
  )
}

function CompareBuyers({ conflict }: { conflict: Conflict }) {
  const [profiles, setProfiles] = useState<Lead[]>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  async function compare() {
    setLoading(true)
    setError("")
    try {
      setProfiles(await Promise.all([conflict.phone_match, conflict.email_match].map(id => request("leads/" + id))))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }
  return <>
    <p>Phone matches #{conflict.phone_match} ({conflict.fields.phone})</p>
    <p>Email matches #{conflict.email_match} ({conflict.fields.email})</p>
    {!profiles && <button type="button" className="secondary" disabled={loading} onClick={compare}>
      {loading ? "Loading profiles..." : "Compare both buyers"}
    </button>}
    {error && <p role="alert">{error}</p>}
    {profiles && <div className="conflict-comparison">
      {profiles.map((lead, index) => <section key={lead.id}>
        <strong>{index === 0 ? "Phone" : "Email"} match · #{lead.id}</strong>
        <h4>{lead.name}</h4>
        <p>{lead.phone || "No phone recorded"}</p>
        <p>{lead.email || "No email recorded"}</p>
        <p>{lead.project_id} · {stages[lead.stage]} · {lead.owner || "Unassigned"}</p>
        <p>Latest enquiry {date(lead.latest)}</p>
        <a className="link" href={"/buyers?buyer=" + lead.id} target="_blank" rel="noopener noreferrer">Open full profile in new tab</a>
      </section>)}
    </div>}
  </>
}

function Review() {
  const [items, setItems] = useState<Conflict[]>()
  const [saving, setSaving] = useState<number>()
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const reload = () =>
    request("conflicts")
      .then(setItems)
      .catch((e) => setError(e.message))
  useEffect(() => {
    void reload()
  }, [])
  return (
    <>
      <p>
        Phone and email point to different buyers. Inspect both profiles, record your decision and submit
        corrected details separately. Review never merges buyers.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {items?.length === 0 && <div className="summary">No open conflicts</div>}
      {items?.map((c) => (
        <form
          key={c.id}
          className="entry"
          onSubmit={async (e) => {
            e.preventDefault()
            setError("")
            setMessage("")
            setSaving(c.id)
            try {
              await post("conflicts/" + c.id + "/review", {
                note: new FormData(e.currentTarget).get("note"),
              })
              setMessage("Review saved for " + c.fields.name + ". Both profiles are unchanged.")
              setItems(rows => rows?.filter(row => row.id !== c.id))
              await reload()
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setSaving(undefined)
            }
          }}
        >
          <h4>
            {c.fields.name} · {date(c.received)}
          </h4>
          <p>
            {[
              c.fields.campaign,
              c.fields.source,
              c.fields.sub_source,
              c.fields.configuration,
              c.fields.budget,
              c.fields.timeline,
              c.fields.notes,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <CompareBuyers conflict={c} />
          <input
            name="note"
            aria-label="Review note"
            placeholder="Record which details need correction and why"
            maxLength={500}
            required
          />
          <button className="secondary" disabled={saving !== undefined}>{saving === c.id ? "Saving..." : "Mark reviewed"}</button>
        </form>
      ))}
    </>
  )
}

const initial = {
  response: "",
  owner_id: "",
  q: "",
  project_id: "",
  campaign: "",
  source: "",
  stage: "",
}

export function Workspace() {
  const [reps, setReps] = useState<Rep[]>([])
  const [channels, setChannels] = useState<Channel[]>([])
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [filters, setFilters] = useState({
    ...initial,
    response: new URLSearchParams(location.search).get("response") || "",
    owner_id: new URLSearchParams(location.search).get("owner_id") || "",
  })
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ key: "name" | "latest" | "source"; direction: "asc" | "desc" }>({ key: "latest", direction: "desc" })
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ items: Lead[]; total: number }>()
  const buyer = Number(new URLSearchParams(location.search).get("buyer"))
  const [panel, setPanel] = useState(buyer ? "Buyer profile" : "")
  const [id, setId] = useState(buyer)
  useEffect(() => {
    if (buyer) window.history.replaceState(null, "", "/buyers")
  }, [])
  useEffect(() => {
    const timer = setInterval(() => setRevision((n) => n + 1), 10000)
    return () => clearInterval(timer)
  }, [])
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [catalogError, setCatalogError] = useState("")
  const params = new URLSearchParams(filters).toString()
  function open(id: number) {
    setId(id)
    setPanel("Buyer profile")
  }
  function refresh() {
    setRevision((n) => n + 1)
  }
  function reset() {
    setFilters(initial)
    setPage(1)
  }
  const sortedItems = [...(result?.items || [])].sort((a, b) => {
    const left = sort.key === "latest" ? a.latest : a[sort.key]
    const right = sort.key === "latest" ? b.latest : b[sort.key]
    const order = String(left || "").localeCompare(String(right || ""), undefined, { numeric: true })
    return sort.direction === "asc" ? order : -order
  })
  function sortBy(key: "name" | "latest" | "source") {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
    }))
  }
  function selectSort(value: string) {
    const [key, direction] = value.split(":") as ["name" | "latest" | "source", "asc" | "desc"]
    setSort({ key, direction })
  }
  const activeFilterCount = Object.entries(filters).filter(([key, value]) => key !== "q" && Boolean(value)).length
  useEffect(() => {
    Promise.all([request("channels"), request("projects"), request("representatives")])
      .then(([c, p, team]) => {
        setReps(team)
        if (!p.length || !c.length) throw Error("Load the project catalogue before intake.")
        setChannels(c)
        setProjects(p)
        setCatalogError("")
      })
      .catch((e) => setCatalogError(e.message))
  }, [revision])
  useEffect(() => {
    let active = true
    // Retain visible rows while refreshing deadlines.
    setError("")
    const timer = setTimeout(
      () =>
        request("leads?" + params + "&page=" + page)
          .then((r) => {
            if (active) {
              if (page > 1 && !r.items.length) setPage(1)
              else setResult(r)
            }
          })
          .catch((e) => {
            if (active) setError(e.message)
          }),
      180,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [params, page, revision])
  const options = [
    ["project_id", "projects", projects.map((p) => [p.id, p.name])],
    ["campaign", "campaigns", unique(channels.map((c) => c.campaign)).map((v) => [v, v])],
    ["source", "sources", unique(channels.map((c) => c.source)).map((v) => [v, v])],
    [
      "owner_id",
      "representatives",
      [
        ["unassigned", "Unassigned"],
        ["review", "Manager review"],
        ...reps.map((r) => [String(r.id), r.name]),
      ],
    ],
    [
      "response",
      "responses",
      [
        ["no_first_response", "No first response recorded"],
        ["awaiting", "Within response deadline"],
        ["unanswered", "Unanswered · actively monitored"],
        ["overdue", "Response deadline breached"],
        ["blocked", "Needs intervention"],
        ["contacted", "Contacted"],
        ["legacy", "Legacy"],
      ],
    ],
    ["stage", "stages", Object.entries(stages)],
  ] as const
  return (
    <main className="workspace">
      <div className="bar">
        <div>
          <h1>{staff.role === "rep" ? "My Buyers" : "Buyers"}</h1>
          <p>Buyer profiles and enquiry history</p>
        </div>
        <div className="actions">
          {staff.role === "admin" && (
            <button className="secondary" onClick={() => setPanel("Import CSV")}>
              <ArrowUpFromLine />
              Import CSV
            </button>
          )}
          {staff.role !== "rep" && (
            <>
              <button
                className="secondary"
                onClick={() =>
                  download("exports/leads?" + params, "leads").catch((e) => setError(e.message))
                }
              >
                <ArrowDownToLine />
                Export
              </button>
              <button
                className="primary"
                disabled={!channels.length}
                onClick={() => setPanel("Add lead")}
              >
                <Plus />
                Add lead
              </button>
            </>
          )}
        </div>
      </div>
      {notice && (
        <div role="status" className="summary">
          {notice}
          {id > 0 && (
            <button className="link" onClick={() => open(id)}>
              View profile
            </button>
          )}
        </div>
      )}
      {(error || catalogError) && (
        <p className="error" role="alert">
          {error || catalogError} <button onClick={refresh}>Retry</button>
        </p>
      )}
      <section className="panel">
        <div className="tools">
          <label>
            <Search size={17} />
            <input
              type="search"
              aria-label="Search leads"
              placeholder="Search name, phone or email"
              value={filters.q}
              onChange={(e) => {
                setFilters({ ...filters, q: e.target.value })
                setPage(1)
              }}
            />
          </label>
          {staff.role !== "rep" && (
            <button className="link" onClick={() => setPanel("Review conflicts")}>
              Review conflicts
            </button>
          )}
        </div>
        <details className="advanced-filters" open={activeFilterCount > 0}>
          <summary>
            Filters <span>{activeFilterCount ? `${activeFilterCount} active` : staff.role === "rep" ? "Stage, response, project and source" : "Stage, response, project, source and owner"}</span>
          </summary>
          <div className="filters">
            {options
              .filter(([key]) => key !== "owner_id" || staff.role !== "rep")
              .map(([key, label, values]) => (
                <select
                  key={key}
                  aria-label={label}
                  value={filters[key]}
                  onChange={(e) => {
                    setFilters({ ...filters, [key]: e.target.value })
                    setPage(1)
                  }}
                >
                  <option value="">All {label}</option>
                  {values.map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              ))}
            <button className="link" onClick={reset}>
              Reset
            </button>
          </div>
        </details>
        <div className="buyer-list-meta">
          <span>
            {result ? `${result.total} buyers` : "Loading buyer list"} · sorted {sort.key === "latest" ? "by latest enquiry" : `by ${sort.key}`} on this page
          </span>
          <label>
            Sort this page
            <select aria-label="Sort buyers on this page" value={`${sort.key}:${sort.direction}`} onChange={(e) => selectSort(e.target.value)}>
              <option value="latest:desc">Latest enquiry · newest</option>
              <option value="latest:asc">Latest enquiry · oldest</option>
              <option value="name:asc">Buyer name · A–Z</option>
              <option value="name:desc">Buyer name · Z–A</option>
              <option value="source:asc">Source · A–Z</option>
              <option value="source:desc">Source · Z–A</option>
            </select>
          </label>
        </div>
        {result?.items.length ? (
          <table>
            <thead>
              <tr>
                <th aria-sort={sort.key === "name" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}><button className="table-sort" onClick={() => sortBy("name")}>Buyer <span aria-hidden="true">↕</span></button></th>
                <th>Project</th>
                <th aria-sort={sort.key === "source" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}><button className="table-sort" onClick={() => sortBy("source")}>First source <span aria-hidden="true">↕</span></button></th>
                <th>Representative</th>
                <th>Stage / response</th>
                <th>Repeats</th>
                <th aria-sort={sort.key === "latest" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}><button className="table-sort" onClick={() => sortBy("latest")}>Latest enquiry · IST <span aria-hidden="true">↕</span></button></th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map((l) => (
                <tr key={l.id}>
                  <td>
                    <button
                      className="buyer"
                      onClick={() => {
                        setNotice("")
                        open(l.id)
                      }}
                    >
                      <span className="avatar">
                        {l.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((n) => n[0])
                          .join("")}
                      </span>
                      <span>
                        {l.name}
                        <small>{l.phone}</small>
                        {l.email && <small>{l.email}</small>}
                      </span>
                    </button>
                  </td>
                  <td>
                    {l.project_id}
                    <small>{[l.configuration, l.budget].filter(Boolean).join(" · ") || "Preference not supplied"}</small>
                  </td>
                  <td>
                    {l.source}
                    <small>{l.campaign}</small>
                  </td>
                  <td>
                    {l.owner || "Unassigned"}
                    {!l.owner_active && (
                      <small className="attention">
                        {l.owner ? "Inactive · review" : "Manager review"}
                      </small>
                    )}
                  </td>
                  <td>
                    <span className="stage" data-stage={l.stage}>
                      {stages[l.stage]}
                    </span>
                    <div>
                      <Indicator lead={l} />
                    </div>
                  </td>
                  <td>
                    {l.duplicates}
                    <span className="mobile-only"> repeats</span>
                  </td>
                  <td>{date(l.latest)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">
            {error
              ? "Unable to load leads"
              : result
                ? "No buyers found. Add a lead or adjust the filters."
                : "Loading leads…"}
          </p>
        )}
        <div className="pager">
          {result && (
            <>
              {result.total} {result.total === 1 ? "buyer" : "buyers"} · Page {page} of{" "}
              {Math.max(1, Math.ceil(result.total / 20))}
            </>
          )}
          <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </button>
          <button
            aria-label="Next page"
            disabled={!result || page * 20 >= result.total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </section>
      {panel && (
        <Panel title={panel} close={() => setPanel("")}>
          {panel === "Import CSV" && <Importer refresh={refresh} />}
          {panel === "Review conflicts" && <Review />}
          {panel === "Buyer profile" && <Profile id={id} refresh={refresh} />}
          {panel === "Add lead" && (
            <EnquiryForm
              projects={projects}
              channels={channels}
              saved={(outcome, id) => {
                setPanel("")
                setId(id || 0)
                reset()
                refresh()
                setNotice(
                  outcome === "new"
                    ? "Buyer created"
                    : outcome === "merged"
                      ? "Enquiry merged into existing profile"
                      : "Identity conflict. Open Review conflicts to inspect both profiles.",
                )
              }}
            />
          )}
        </Panel>
      )}
    </main>
  )
}
