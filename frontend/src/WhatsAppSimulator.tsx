import { useEffect, useRef, useState, type FormEvent } from "react"
import { MessageCircle, RotateCcw, Send } from "lucide-react"
import { post } from "./api"
import "./whatsapp.css"

function id() { return String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000000).padStart(7, "0") }
type Turn = { actor: "demo buyer" | "booking bot"; text: string }

export function WhatsAppSimulator() {
  const log = useRef<HTMLDivElement>(null)
  const [thread, setThread] = useState(id)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns])
  async function send(input: string) {
    if (!input.trim() || busy) return
    setBusy(true); setError("")
    try {
      const result = await post("whatsapp-simulator", { conversation: thread, text: input })
      setTurns(old => [...old, { actor: "demo buyer", text: input }, { actor: "booking bot", text: result.reply }])
      setText("")
    } catch (e) { setError((e as Error).message || "Try again.") }
    finally { setBusy(false) }
  }
  function submit(e: FormEvent) { e.preventDefault(); void send(text) }
  return <main className="workspace wa-page">
    <p className="wa-tag">LOCAL SIMULATOR · NO WHATSAPP MESSAGES SENT</p>
    <h1><MessageCircle aria-hidden="true" /> WhatsApp visit booking</h1>
    <p>Try the text-only assessment flow. A confirmation reserves a real slot in this isolated fictional CRM.</p>
    <section className="wa-chat" aria-label="Booking chat">
      <div className="wa-top">
        <div><strong>Imperial Reserve booking bot</strong><small>Simulation only</small></div>
        <button type="button" className="secondary" disabled={busy} onClick={() => {
          setThread(id()); setTurns([]); setError(""); setText("")
        }}><RotateCcw size={16} /> New conversation</button>
      </div>
      <div ref={log} className="wa-turns" role="log" aria-label="Booking messages">
        {!turns.length && <button type="button" className="secondary" onClick={() => void send("START")} disabled={busy}>Start booking</button>}
        {turns.map((turn, i) => <div className={"wa-turn " + (turn.actor === "demo buyer" ? "wa-sent" : "wa-in")} key={i}>
          <small>{turn.actor}</small><div>{turn.text}</div>
        </div>)}
      </div>
      {error && <p role="alert">{error}</p>}
      <form className="wa-compose" onSubmit={submit}>
        <label><span>Message</span><input value={text} onChange={e => setText(e.target.value)} maxLength={500} placeholder="Enter your reply" /></label>
        <button className="primary" disabled={busy || !text.trim()}><Send size={16} /> {busy ? "Sending…" : "Send"}</button>
      </form>
    </section>
  </main>
}
