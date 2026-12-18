import { useEffect, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  Clock3,
  Columns3,
  FileCode2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  PanelLeft,
  Settings2,
  Users,
  UsersRound,
  Wallet,
  ArrowRight,
  LockKeyhole,
  Eye,
  EyeOff,
  Sparkles,
  type LucideIcon,
} from "lucide-react"
import { request, post, identify, staff, type Staff } from "./api"
import { Escalations, Notifications, useInbox, TimerSettings } from "./Response"
import { Tasks, Pipeline } from "./Pipeline"
import { Routing } from "./Routing"
import { Visits } from "./Visits"
import { Workspace } from "./Workspace"
import { AdminOverview } from "./Overview"
import { Overview } from "./SalesPerformance"
import { Marketing } from "./Marketing"
import { Imperial } from "./Enquiry"
import { Integrations } from "./Integrations"
import { Cable } from "lucide-react"
import { WhatsAppSimulator } from "./WhatsAppSimulator"
import { Broker } from "./Broker"
import { StatusPage } from "./StatusPage"
import { Pulse, PulseSummary } from "./Pulse"
import { PulseAISettings } from "./PulseAI"
import { Priorities, Projects, Reference } from "./Home"
import "./pipeline.css"
import "./style.css"
import "./intake.css"
import "./shell.css"
import "./design-system.css"
import "./responsive.css"

const roles = { admin: "Administrator", manager: "Manager", rep: "Sales representative" }
const simulationMode = import.meta.env.VITE_SIMULATION === "true"
type Link = [string, string, LucideIcon]
const navigation: Record<Staff["role"], Link[]> = {
  admin: [
    ["overview", "Overview", LayoutDashboard],
    ["buyers", "Buyers", Users],
    ["performance", "Sales Performance", BarChart3],
    ["marketing", "Marketing", Wallet],
    ["projects", "Projects & Units", Building2],
    ["team", "Team", UsersRound],
    ["settings", "Settings", Settings2],
    ["pulse", "Pulse Action Centre", Sparkles],
  ],
  manager: [
    ["overview", "Overview", LayoutDashboard],
    ["escalations", "Needs Attention", Clock3],
    ["buyers", "Buyers", Users],
    ["pipeline", "Pipeline", Columns3],
    ["visits", "Calendar", CalendarDays],
    ["performance", "Team Performance", BarChart3],
    ["pulse", "Pulse Action Centre", Sparkles],
  ],
  rep: [
    ["overview", "My Day", LayoutDashboard],
    ["buyers", "My Buyers", Users],
    ["pipeline", "My Pipeline", Columns3],
    ["tasks", "Follow-ups", ListChecks],
    ["visits", "My Calendar", CalendarDays],
    ["pulse", "Pulse Action Centre", Sparkles],
  ],
}
const contextual: Link[] = [
  ["notifications", "Notifications", Bell],
  ["tasks", "Follow-ups", ListChecks],
  ["pipeline", "Pipeline", Columns3],
  ["visits", "Calendar", CalendarDays],
  ["escalations", "Needs Attention", Clock3],
  ["performance", "My Performance", BarChart3],
  ["marketing", "Marketing", Wallet],
  ["routing", "Routing settings", Settings2],
  ["status", "System health", Activity],
  ["integrations", "Integrations", Cable],
  ["whatsapp", "WhatsApp Simulator", Cable],
  ["reference", "API reference", FileCode2],
]
const route = location.pathname.slice(1) || (location.search ? "buyers" : "overview")
const publicPage = route === "enquire"
const sessionChanges =
  !publicPage && "BroadcastChannel" in window ? new BroadcastChannel("attract-session") : null
sessionChanges?.addEventListener("message", () => location.reload())

function Logo() {
  return (
    <span className="logo">
      <Building2 size={20} />
    </span>
  )
}

function Login({ initial }: { initial: string }) {
  const [error, setError] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  return (
    <main className="sign-in">
      <section>
        <div className="actions">
          <Logo />
          <strong>Attract CRM</strong>
        </div>
        <h1>Welcome back</h1>
        <p>Sign in to your {route === "broker" ? "broker" : "sales"} workspace.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            setBusy(true)
            setError("")
            try {
              const form = e.currentTarget
              const values = Object.fromEntries(new FormData(form))
              const session = await post("login", values)
              sessionChanges?.postMessage("changed")
              location.replace(session.role === "broker" ? "/broker" : "/overview")
            } catch (err) {
              const message = (err as Error).message
              setError(message.toLowerCase().includes("required") || message.toLowerCase().includes("invalid")
                ? "We couldn't sign you in. Check your work email and password, then try again."
                : message)
              setBusy(false)
            }
          }}
        >
          <label>
            Work email
            <input
              type="email"
              name="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@example.com"
            />
          </label>
          <label>
            Password
            <span className="password-field">
              <input type={showPassword ? "text" : "password"} name="password" autoComplete="current-password" required />
              <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((show) => !show)}>
                {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </span>
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy} aria-busy={busy}>
            {busy ? <><span className="login-spinner" aria-hidden="true" /> Signing in…</> : <>Sign in <ArrowRight /></>}
          </button>
        </form>
        <small className="actions">
          <LockKeyhole size={14} />
          {route === "broker" ? "Broker access only" : "Staff access only"}
        </small>
      </section>
    </main>
  )
}
function Settings() {
  return (
    <main className="workspace timers">
      <h1>Settings</h1>
      <div className="actions mt-5">
        <a className="secondary" href="/routing">
          <Settings2 />
          Routing settings
        </a>
        <a className="secondary" href="/visits">
          <CalendarDays />
          Slots & reminders
        </a>
        <a className="secondary" href="/status">
          <Activity />
          System health
        </a>
        <a className="secondary" href="/integrations">
          <Cable />
          Integrations
        </a>
        <a className="secondary" href="/reference">
          <FileCode2 />
          API reference
        </a>
        <a className="secondary" href="/enquire">
          Public enquiry
        </a>
      </div>
      {import.meta.env.VITE_WHATSAPP_SIMULATOR === "true" && <a className="secondary mt-5" href="/whatsapp">WhatsApp simulator</a>}
      <TimerSettings />
      <PulseAISettings />
    </main>
  )
}
function Shell() {
  const inbox = useInbox()
  const [error, fail] = useState("")
  const [collapsed, toggle] = useState(() => innerWidth < 760)
  useEffect(() => {
    const narrow = matchMedia("(max-width:759px)")
    const change = () => toggle(narrow.matches)
    narrow.addEventListener("change", change)
    return () => narrow.removeEventListener("change", change)
  }, [])
  const role = staff.role
  const nav = navigation[role]
  const title = [...nav, ...contextual].find(([path]) => path === route)?.[1]
  const pages: Record<string, ReactNode> = {
    overview: role === "admin" ? <AdminOverview /> : <Priorities />,
    buyers: <Workspace />,
    pipeline: <Pipeline />,
    tasks: <Tasks />,
    visits: <Visits />,
    notifications: <Notifications inbox={inbox} />,
    performance: <Overview />,
    pulse: <Pulse />,
    ...(role !== "rep" && { marketing: <Marketing />, escalations: <Escalations /> }),
    ...(role === "admin" && {
      projects: <Projects />,
      team: <Routing settings={false} />,
      settings: <Settings />,
      routing: <Routing settings />,
      integrations: <Integrations />,
      reference: <Reference />,
      status: <StatusPage />,
      ...(import.meta.env.VITE_WHATSAPP_SIMULATOR === "true" && { whatsapp: <WhatsAppSimulator /> }),
    }),
  }
  const allowed = Object.hasOwn(pages, route)
  document.title = (allowed ? title : "Access unavailable") + " | Attract CRM"
  return (
    <div className="flex min-h-screen crm">
      <aside className={collapsed ? "compact" : ""} id="sidebar">
        <a href="/overview" className="brand">
          <Logo />
          {!collapsed && (
            <strong>
              Attract <span>CRM</span>
            </strong>
          )}
        </a>
        <nav aria-label={`${roles[role]} workspace`}>
          {nav.map(([path, label, Icon]) => (
            <a
              key={path}
              href={"/" + path}
              title={label}
              aria-label={label}
              aria-current={route === path ? "page" : undefined}
              className={route === path ? "nav active" : "nav"}
            >
              <Icon size={18} />
              {!collapsed && label}
            </a>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header>
          <button
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            aria-controls="sidebar"
            onClick={() => toggle(!collapsed)}
          >
            <PanelLeft size={18} />
          </button>
          <strong>{allowed ? title : "Access unavailable"}</strong>
          {simulationMode && <span className="simulation-indicator" role="status">Simulation · Fictional Data</span>}
          <a className="bell" href="/notifications" aria-label="Notifications">
            <Bell size={18} />
            {!!inbox.box?.unread && <span>{inbox.box.unread}</span>}
          </a>
          <details className="account">
            <summary aria-label="Account menu">
              <span className="initials">
                {staff.name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")}
              </span>
              <span>{staff.name}</span>
              <ChevronDown size={14} />
            </summary>
            <div className="panel">
              <strong>{staff.name}</strong>
              <p>{roles[role]}</p>
              <small>{staff.email}</small>
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await post("logout", {})
                    sessionChanges?.postMessage("changed")
                    location.replace("/login")
                  } catch (e) {
                    fail((e as Error).message)
                  }
                }}
              >
                <LogOut size={16} />
                Sign out
              </button>
              {error && <p role="alert">{error}</p>}
            </div>
          </details>
        </header>
        {allowed ? (
          pages[route]
        ) : (
          <main className="workspace">
            <h1>Page unavailable</h1>
            <a className="link" href="/overview">
              Return to my workspace
            </a>
          </main>
        )}
      </div>
    </div>
  )
}
function Gate() {
  const [state, set] = useState("loading")
  useEffect(() => {
    function expire() {
      set("Your session ended. Sign in again.")
    }
    window.addEventListener("expired", expire)
    let timer: number
    request("session")
      .then((user) => {
        if (route === "login" || (user.role === "broker" && route !== "broker") || (user.role !== "broker" && route === "broker")) {
          location.replace(user.role === "broker" ? "/broker" : "/overview")
          return
        }
        identify(user)
        timer = window.setTimeout(expire, Math.max(0, Date.parse(user.expires) - Date.now()))
        set(user.role === "broker" ? "broker" : "ready")
      })
      .catch((e) => set(e.message === "Sign in required" ? "" : e.message))
    return () => {
      window.removeEventListener("expired", expire)
      clearTimeout(timer)
    }
  }, [])
  if (state === "loading") return <main className="workspace">Opening workspace…</main>
  if (state === "broker") return <Broker signOut={async () => {
    await post("logout", {})
    sessionChanges?.postMessage("changed")
    location.replace("/broker")
  }} />
  return state === "ready" ? <Shell /> : <Login initial={state} />
}
document.title = publicPage ? "The Imperial Reserve | Guwahati" : "Sign in | Attract CRM"
window.addEventListener("pageshow", (e) => {
  if (e.persisted && !publicPage) location.reload()
})
createRoot(document.getElementById("root")!).render(publicPage ? <Imperial /> : <Gate />)
