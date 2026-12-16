import { useRef, useState, type FormEvent } from "react"
import { ArrowRight, CheckCircle2 } from "lucide-react"
import { post, unique, type Channel } from "./api"

type Props = {
  channels?: Channel[]
  projects?: { id: string; name: string }[]
  saved?: (result: string, id: number) => void
}

export function EnquiryForm({ channels = [], projects = [], saved }: Props) {
  const [campaign, setCampaign] = useState("")
  const [source, setSource] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const key = useRef(crypto.randomUUID())
  const choices = channels.filter((c) => c.campaign === campaign)
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError("")
    const data = Object.fromEntries(new FormData(e.currentTarget))
    try {
      if (saved) {
        const answer = await post("leads", data, key.current)
        saved(answer.result, answer.id)
      } else {
        const query = new URLSearchParams(location.search)
        for (const field of ["campaign", "source", "sub_source"]) {
          if (query.has(field)) data[field] = query.get(field)!
        }
        await post("public/enquiries", data)
        setDone(true)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (done)
    return (
      <div className="thanks" role="status">
        <CheckCircle2 />
        <h2>Thank you for your interest.</h2>
        <p>Your enquiry has been received.</p>
        <button onClick={() => setDone(false)}>Send another enquiry</button>
      </div>
    )
  return (
    <form
      className="fields"
      onSubmit={send}
      onChange={() => {
        key.current = crypto.randomUUID()
      }}
    >
      <label className="wide">
        Full name *<input name="name" required minLength={2} maxLength={160} autoComplete="name" />
      </label>
      <label>
        Mobile number *<input name="phone" required type="tel" placeholder="+91" autoComplete="tel" />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" />
      </label>
      {saved && (
        <>
          <label>
            Project *
            <select name="project_id" required>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Campaign *
            <select
              required
              name="campaign"
              value={campaign}
              onChange={(e) => {
                setCampaign(e.target.value)
                setSource("")
              }}
            >
              <option value="">Select campaign</option>
              {unique(channels.map((c) => c.campaign)).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Source *
            <select
              required
              disabled={!campaign}
              name="source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">Select source</option>
              {unique(choices.map((c) => c.source)).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Sub-source *
            <select key={campaign + source} required disabled={!source} name="sub_source">
              <option value="">Select sub-source</option>
              {choices
                .filter((c) => c.source === source)
                .map((c) => (
                  <option key={c.sub_source}>{c.sub_source}</option>
                ))}
            </select>
          </label>
        </>
      )}
      <label>
        Preferred residence
        <select name="configuration">
          <option value="">Undecided</option>
          <option>3 BHK</option>
          <option>4 BHK</option>
          <option>Penthouse</option>
        </select>
      </label>
      <label>
        Budget (INR)
        <input name="budget" placeholder="e.g. 1.5 crore" />
      </label>
      <label className="wide">
        Purchase timeline
        <select name="timeline">
          <option value="">Exploring options</option>
          <option>Within 3 months</option>
          <option>Within 6 months</option>
          <option>Within a year</option>
          <option>After a year</option>
        </select>
      </label>
      <label className="wide">
        {saved ? "Notes" : "Message"}
        <textarea name="notes" rows={2} maxLength={2000} />
      </label>
      {error && (
        <p className="wide error" role="alert">
          {error}
        </p>
      )}
      <button className="primary wide" disabled={busy}>
        {busy ? "Saving…" : saved ? "Save lead" : "Submit enquiry"}
        <ArrowRight size={17} />
      </button>
    </form>
  )
}

function Skyline() {
  return (
    <svg
      className="skyline"
      viewBox="0 0 540 205"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth=".85"
    >
      <circle cx="270" cy="113" r="106" strokeDasharray="1 3" />
      <path d="M0 174 Q76 122 137 159 T275 153 T410 154 T540 143 M0 186 L82 151 210 190 432 145 540 167" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={"translate(" + (109 + i * 117) + " " + (i === 1 ? 10 : 49) + ")"}>
          <path fill="#0b3932" d="M0 197V39L41 20V12H50V0H53V12H62V20L103 39V197Z" />
          <path d="M0 39L52 25L103 39M52 25V197 M6 39V197 M97 39V197" />
          {Array.from({ length: 15 }, (_, j) => (
            <path
              key={j}
              transform={"translate(0 " + j * 10 + ")"}
              d="M1 48L52 35L102 48M1 50L52 37L102 50"
            />
          ))}
          {[15, 26, 37, 67, 78, 89].map((x) => (
            <path key={x} d={"M" + x + " 36V197"} />
          ))}
        </g>
      ))}
    </svg>
  )
}

export function Imperial() {
  return (
    <main className="estate">
      <section className="identity">
        <div className="seal">
          <span>IR</span>
        </div>
        <p className="estate-label">Guwahati · Assam</p>
        <h1>
          The Imperial
          <br />
          <em>Reserve</em>
        </h1>
        <p className="tagline">A residence beyond the ordinary.</p>
        <Skyline />
        <p className="estate-label">Tower 1 Windsor · Tower 2 Sovereign · Tower 3 Regent</p>
        <dl>
          {[
            ["3 BHK", "₹1.2–1.6 crore"],
            ["4 BHK", "₹1.8–2.5 crore"],
            ["Penthouses", "₹3.2–4.5 crore"],
          ].map(([type, price]) => (
            <div key={type}>
              <dt>{type}</dt>
              <dd>{price}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="invitation">
        <div>
          <p className="estate-label">Ultra-luxury residences</p>
          <h2>Make an enquiry</h2>
          <p className="hint">Fictional project · Use fictional details only. * Required</p>
          <EnquiryForm />
        </div>
      </section>
    </main>
  )
}
