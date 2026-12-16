import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronRight,
  CircleCheck,
  CircleAlert,
  Database,
  FileCode2,
  Laptop,
  LoaderCircle,
  PanelLeft,
  RefreshCw,
  Server,
} from "lucide-react"
import { Routing } from "./Routing"
import { Users, ExternalLink, UsersRound, Settings2 } from "lucide-react"
import { api } from "./api"
import { Escalations, Notifications, useInbox } from "./Response"
import { Pipeline, Tasks } from "./Pipeline"
import "./pipeline.css"
import { CalendarDays } from "lucide-react"
import { Overview } from "./Overview"
import { LayoutDashboard } from "lucide-react"
import { Marketing } from "./Marketing"
import { Wallet } from "lucide-react"
import { Visits } from "./Visits"
import { Bell, Clock3, Columns3, ListChecks } from "lucide-react"
import { Workspace } from "./Workspace"
import { Imperial } from "./Enquiry"
import "./style.css"
import "./intake.css"

const statusPage = location.pathname === "/status"
const publicPage = location.pathname === "/enquire"
const teamPage = location.pathname === "/team"
const settingsPage = location.pathname === "/routing"
const escalations = location.pathname === "/escalations"
const notifications = location.pathname === "/notifications"
const pipeline = location.pathname === "/pipeline"
const tasks = location.pathname === "/tasks"
const visits = location.pathname === "/visits"
const marketing = location.pathname === "/marketing"
const overview = location.pathname === "/overview"
const section = overview
  ? "Overview"
  : marketing
    ? "Marketing"
    : visits
      ? "Site visits"
      : pipeline
        ? "Sales pipeline"
        : tasks
          ? "Follow-ups"
          : escalations
            ? "Escalations"
            : notifications
              ? "Notifications"
              : teamPage
                ? "Sales team"
                : settingsPage
                  ? "Routing settings"
                  : statusPage
                    ? "System status"
                    : "Leads"
document.title = publicPage ? "The Imperial Reserve | Guwahati" : section + " | Attract CRM"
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

function App() {
  const inbox = useInbox()
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 760)
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 759px)")
    const adapt = () => setCollapsed(narrow.matches)
    narrow.addEventListener("change", adapt)
    return () => narrow.removeEventListener("change", adapt)
  }, [])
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
    if (statusPage) void refresh()
  }, [])
  const healthy = states.every((state) => state === "Connected")
  const Status = busy ? LoaderCircle : healthy ? CircleCheck : CircleAlert

  return (
    <div className="flex min-h-screen">
      <aside id="sidebar" className={collapsed ? "compact" : ""}>
        <div className="brand">
          <span className="logo">
            <Building2 size={21} />
          </span>
          {!collapsed && (
            <strong>
              Attract <span className="text-indigo-600">CRM</span>
            </strong>
          )}
        </div>
        <div className="flex-1 px-3 pt-8">
          {!collapsed && <div className="eyebrow px-3 pb-3">Workspace</div>}
          <a href="/overview" title="Overview" className={overview ? "nav active" : "nav"}>
            <LayoutDashboard />
            {!collapsed && "Overview"}
          </a>
          <a className={section === "Leads" ? "nav active" : "nav"} href="/" title="Leads">
            <Users size={18} />
            {!collapsed && "Leads"}
          </a>
          <a href="/marketing" title="Marketing" className={marketing ? "nav active" : "nav"}>
            <Wallet />
            {!collapsed && "Marketing"}
          </a>
          <a className={visits ? "nav active" : "nav"} href="/visits" title="Site visits">
            <CalendarDays />
            {!collapsed && "Site visits"}
          </a>
          <a className={pipeline ? "nav active" : "nav"} href="/pipeline" title="Sales pipeline">
            <Columns3 size={18} />
            {!collapsed && "Sales pipeline"}
          </a>
          <a className={tasks ? "nav active" : "nav"} href="/tasks" title="Follow-ups">
            <ListChecks size={18} />
            {!collapsed && "Follow-ups"}
          </a>
          <a className={escalations ? "nav active" : "nav"} href="/escalations" title="Escalations">
            <Clock3 size={18} />
            {!collapsed && "Escalations"}
          </a>
          <a
            className={notifications ? "nav active" : "nav"}
            href="/notifications"
            title="Notifications"
          >
            <Bell size={18} />
            {!collapsed && (
              <>Notifications {inbox.box && <span className="inbox-count">{inbox.box.unread}</span>}</>
            )}
          </a>
          <a className={teamPage ? "nav active" : "nav"} href="/team" title="Sales team">
            <UsersRound size={18} />
            {!collapsed && "Sales team"}
          </a>
          <a className={settingsPage ? "nav active" : "nav"} href="/routing" title="Routing settings">
            <Settings2 size={18} />
            {!collapsed && "Routing settings"}
          </a>
          <a className="nav" href="/enquire" target="_blank" rel="noreferrer" title="Public enquiry">
            <ExternalLink size={18} />
            {!collapsed && "Public enquiry"}
          </a>
          <a className={statusPage ? "nav active" : "nav"} href="/status" title="System status">
            <Activity size={18} />
            {!collapsed && "System status"}
          </a>
          <a
            className="nav"
            href={api + "/docs"}
            target="_blank"
            rel="noreferrer"
            title="API documentation"
          >
            <FileCode2 size={18} />
            {!collapsed && (
              <>
                API reference <ArrowUpRight className="ml-auto" size={15} />
              </>
            )}
          </a>
        </div>
        <div className="nav m-3 border-t border-slate-100 py-5" title="Local development">
          <Laptop size={18} />
          {!collapsed && "Local development"}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-3 bg-white px-5 sm:px-8">
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-controls="sidebar"
            aria-expanded={!collapsed}
            aria-label="Toggle sidebar"
          >
            <PanelLeft size={19} />
          </button>
          <span className="text-slate-500">Attract CRM</span>
          <ChevronRight size={14} />
          <span>{section}</span>
        </header>
        {overview ? (
          <Overview />
        ) : marketing ? (
          <Marketing />
        ) : visits ? (
          <Visits />
        ) : pipeline ? (
          <Pipeline />
        ) : tasks ? (
          <Tasks />
        ) : notifications ? (
          <Notifications inbox={inbox} />
        ) : escalations ? (
          <Escalations />
        ) : teamPage || settingsPage ? (
          <Routing settings={settingsPage} />
        ) : !statusPage ? (
          <Workspace />
        ) : (
          <main id="status" className="mx-auto max-w-5xl px-5 py-10 sm:px-12 sm:py-16">
            <div className="eyebrow text-indigo-700">Local workspace</div>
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
                <Status
                  className={busy ? "animate-spin" : healthy ? "text-emerald-700" : "text-amber-700"}
                />
                <h2 className="font-semibold text-base">
                  {busy
                    ? "Checking services"
                    : healthy
                      ? "Both connections verified"
                      : "Check service connections"}
                </h2>
                {!busy && (
                  <span className="ml-auto text-xs text-slate-600">Checked at {checked} IST</span>
                )}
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
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(publicPage ? <Imperial /> : <App />)
