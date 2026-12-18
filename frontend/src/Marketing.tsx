import { Comparison } from "./Comparison"
import { staff } from "./api"
import { useState } from "react"
import { Wallet, Users, Building2, CalendarCheck, Download, Upload } from "lucide-react"
import { request, download } from "./api"
import { ReportPage, Card, Bar } from "./Reports"

type Cost = {
  amount: number | null
  leads: number
  enquiries: number
  visits: number
  bookings: number
  cpl: number | null
  cpv: number | null
  cpb: number | null
  coverage: number
  expected: number
}
type Spend = {
  sources: string[]
  as_of: string
  total: Cost
  rows: (Cost & { source: string })[]
  history: { day: string; source: string; amount: number }[]
}
const money = (n: number | null) =>
  n === null ? "N/A" : n.toLocaleString("en-IN", { style: "currency", currency: "INR" })
function Import({ reload }: { reload: () => void }) {
  const [message, set] = useState("")
  const [busy, wait] = useState(false)
  return (
    <div>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => download("templates/spend", "spend").catch((e) => set(e.message))}
        >
          <Download />
          Template
        </button>
        <button
          className="primary"
          disabled={busy}
          onClick={() => document.getElementById("csv")?.click()}
        >
          <Upload />
          Import CSV
        </button>
        <input
          hidden
          id="csv"
          type="file"
          accept=".csv"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ""
            wait(true)
            try {
              const r = await request("imports/spend", { method: "POST", body: file })
              set(
                r.inserted +
                  " inserted · " +
                  r.unchanged +
                  " unchanged · " +
                  r.rejected +
                  " rejected " +
                  r.errors
                    .map((x: { row: number; message: string }) => "Row " + x.row + " — " + x.message)
                    .join(" · "),
              )
              reload()
            } catch (err) {
              set((err as Error).message)
            } finally {
              wait(false)
            }
          }}
        />
      </div>
      <p role="status" className="max-h-32 overflow-auto">
        {message}
      </p>
    </div>
  )
}
export function Marketing({ home = false }: { home?: boolean }) {
  return (
    <ReportPage<Spend>
      title={home ? "Overview" : "Marketing"}
      path="spend"
      actions={
        home
          ? () => (
              <div className="actions">
                <a className="secondary" href="/pipeline">
                  Pipeline
                </a>
                <a className="secondary" href="/escalations">
                  Needs Attention
                </a>
                <a className="primary" href="/visits">
                  Calendar
                </a>
              </div>
            )
          : staff.role === "admin"
            ? (reload) => <Import reload={reload} />
            : undefined
      }
    >
      {({ total: t, rows, history }) => (
        <>
          <div className="metrics">
            <Card
              icon={<Wallet />}
              label="Recorded spend"
              value={money(t.amount)}
              hint={
                t.coverage +
                "/" +
                t.expected +
                " source-days recorded" +
                (t.coverage < t.expected ? " · Incomplete" : "")
              }
            />
            <Card
              icon={<Users />}
              label="Acquired buyers"
              value={t.leads}
              hint={money(t.cpl) + " per buyer"}
            />
            <Card
              icon={<CalendarCheck />}
              label="Buyers who visited"
              value={t.visits}
              hint={money(t.cpv) + " per visitor"}
            />
            <Card
              icon={<Building2 />}
              label="Bookings from buyers acquired in period"
              value={t.bookings}
              hint={
                money(t.cpb) +
                " per booking" +
                (home && t.leads
                  ? " · " + ((100 * t.bookings) / t.leads).toFixed(2) + "% converted"
                  : "")
              }
            />
          </div>
          <div className="visual-pair">
            <Comparison title="Cost per buyer" money rows={rows.map(r => ({ label: r.source, value: r.cpl }))} />
            <Comparison title="Cost per completed visit" money rows={rows.map(r => ({ label: r.source, value: r.cpv }))} />
          </div>
          <section className="panel">
            <h2>{home ? "Acquisition & conversion" : "Source comparison"}</h2>
            <table>
              <thead>
                <tr>
                  {[
                    "Source",
                    "Spend",
                    "Unique buyers",
                    "Enquiries",
                    "Visited",
                    "Booked",
                    "Per buyer",
                    "Per visitor",
                    "Per booking",
                    "Days",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.source}>
                    <td>{r.source}</td>
                    <td>
                      {money(r.amount)}
                      <Bar value={r.amount ?? 0} max={Math.max(...rows.map((x) => x.amount ?? 0))} />
                    </td>
                    <td>
                      {r.leads}
                      <Bar value={r.leads} max={Math.max(...rows.map((x) => x.leads))} />
                    </td>
                    <td>{r.enquiries}</td>
                    <td>{r.visits}</td>
                    <td>{r.bookings}</td>
                    <td>{money(r.cpl)}</td>
                    <td>{money(r.cpv)}</td>
                    <td>{money(r.cpb)}</td>
                    <td>
                      {r.coverage}/{r.expected}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Unique buyers are attributed to their original acquisition source. Enquiries count each
              submission by its event source, including merged returns and unresolved identity reviews.
              Costs use recorded spend only; missing days can understate costs.
            </p>
          </section>
          <section className="panel">
            <h2>Expenditure history</h2>
            {!history.length ? (
              <p>No expenditure recorded for this selection.</p>
            ) : (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Date · IST</th>
                      <th>Source</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.day + h.source}>
                        <td>{h.day}</td>
                        <td>{h.source}</td>
                        <td>{money(Number(h.amount))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </ReportPage>
  )
}
