import { useState, useEffect } from "react"
import { KeyRound, Send, Webhook, FileCode2 } from "lucide-react"
import { request, post, date } from "./api"

const base = "integrations"
type Hook = { id: number; url: string; enabled: boolean; events: string[] }
type State = {
  targets: string[]
  events: string[]
  scopes: string[]
  keys: { id: number; label: string; revoked: boolean; scopes: string[] }[]
  hooks: Hook[]
  deliveries: {
    id: number
    event_id: number
    event: string
    hook_id: number
    state: string
    due: string | null
    attempts: { at: string; status: number | string }[]
  }[]
}
function Choices({ items, selected = [] }: { items: string[]; selected?: string[] }) {
  return (
    <div className="actions my-4">
      {items.map((s) => (
        <label key={s} className="actions">
          <input
            style={{ width: 16, height: 16 }}
            type="checkbox"
            name="choices"
            defaultChecked={selected.includes(s)}
            value={s}
          />
          {s}
        </label>
      ))}
    </div>
  )
}
export function Integrations() {
  const [data, set] = useState<State>()
  const [secret, reveal] = useState("")
  const [target, select] = useState("")
  const [msg, notify] = useState("")
  const [error, fail] = useState("")
  const [busy, wait] = useState(false)
  async function load() {
    const r = await request(base)
    set(r)
  }
  useEffect(() => {
    const refresh = () => load().catch((e) => fail(e.message))
    void refresh()
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [])
  async function act(action: () => Promise<string>) {
    if (busy) return
    wait(true)
    fail("")
    notify("")
    try {
      notify(await action())
      await load()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const url = target || data?.targets[0]
  const hook = data?.hooks.find((h) => h.url === url)
  return (
    <main className="workspace reports">
      <div className="bar">
        <div>
          <h1>Integrations</h1>
          <p>Settings · External access and delivery</p>
        </div>
        <a className="secondary" href="/reference">
          <FileCode2 />
          API reference
        </a>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {msg && (
        <div className="summary" role="status">
          {msg}
        </div>
      )}
      {!data ? (
        <p>Loading integrations…</p>
      ) : (
        <>
          <div className="stage-panels mt-5">
            <section className="panel">
              <h2 className="actions">
                <KeyRound />
                API keys
              </h2>
              <p>Grant only the permissions the partner needs. Keys apply across the business.</p>
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  void act(async () => {
                    if (!form.has("choices")) throw Error("Select at least one scope.")
                    const result = await post(base + "/keys", {
                      label: form.get("label"),
                      scopes: form.getAll("choices"),
                    })
                    reveal(result.key)
                    return "Key created"
                  })
                }}
              >
                <label>
                  Key label
                  <input
                    required
                    name="label"
                    minLength={2}
                    maxLength={80}
                    placeholder="Imperial portal"
                  />
                </label>
                <Choices items={data.scopes} />
                <button className="primary" disabled={busy || !!secret}>
                  Create key
                </button>
              </form>
              {secret && (
                <div className="summary">
                  <b>Save this key now. It is shown only once.</b>
                  <code className="block select-all py-2 break-all">{secret}</code>
                  <button className="link" onClick={() => reveal("")}>
                    Done
                  </button>
                </div>
              )}
              {data.keys.map((k) => (
                <div key={k.id} className="priority-row">
                  <div>
                    <strong>
                      #{k.id} · {k.label}
                    </strong>
                    <p>{k.scopes.join(", ")}</p>
                  </div>
                  {k.revoked ? (
                    <small>Revoked</small>
                  ) : (
                    <button
                      className="link"
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Revoke this key permanently?"))
                          void act(async () => {
                            await post(base + "/keys/" + k.id + "/revoke", {})
                            reveal("")
                            return "Key revoked"
                          })
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </section>
            <section className="panel">
              <h2 className="actions">
                <Webhook />
                Webhooks
              </h2>
              <p>
                Choose a server-approved destination. Property booking events share the buyer’s phone.
                Tests contain no buyer details.
              </p>
              {url ? (
                <form
                  key={url}
                  className="mt-4"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const form = new FormData(e.currentTarget)
                    void act(async () => {
                      if (!form.has("choices")) throw Error("Select at least one event.")
                      await request(base + "/hooks", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          url,
                          enabled: form.has("enabled"),
                          events: form.getAll("choices"),
                        }),
                      })
                      return "Webhook saved"
                    })
                  }}
                >
                  <label>
                    Destination
                    <select value={url} onChange={(e) => select(e.target.value)}>
                      {[...new Set([...data.targets, ...data.hooks.map((h) => h.url)])].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <Choices items={data.events} selected={hook?.events} />
                  <label className="actions">
                    <input
                      style={{ width: 16, height: 16 }}
                      name="enabled"
                      type="checkbox"
                      defaultChecked={hook?.enabled ?? true}
                    />
                    Enabled
                  </label>
                  <div className="actions my-4">
                    <button className="primary" disabled={busy}>
                      Save webhook
                    </button>
                    {hook?.enabled && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            const r = await post(base + "/hooks/" + hook.id + "/test", {})
                            return "Test queued · Event #" + r.event_id
                          })
                        }
                      >
                        <Send />
                        Test webhook
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <p>Configure a destination on the server first.</p>
              )}
              {data.hooks.map((h) => (
                <div className="priority-row" key={h.id}>
                  <strong>
                    #{h.id} · {h.url}
                  </strong>
                  <span>{h.enabled ? "Enabled" : "Disabled"}</span>
                </div>
              ))}
            </section>
          </div>
          <section className="panel">
            <h2>Delivery history</h2>
            <p>Latest 100 deliveries · IST · Updates every five seconds</p>
            {!data.deliveries.length ? (
              <p>No deliveries yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Hook</th>
                    <th>State</th>
                    <th>Attempts · HTTP status</th>
                    <th>Next attempt</th>
                  </tr>
                </thead>
                <tbody>
                  {data.deliveries.map((d) => (
                    <tr key={d.id}>
                      <td>
                        #{d.event_id} · {d.event}
                      </td>
                      <td>#{d.hook_id}</td>
                      <td>
                        <span
                          className={
                            "v-tag " +
                            (d.state === "delivered"
                              ? "completed"
                              : d.state === "failed"
                                ? "no_show"
                                : "priority")
                          }
                        >
                          {d.state}
                        </span>
                      </td>
                      <td>
                        {d.attempts.map((a, i) => (
                          <div key={i}>
                            {date(a.at)} · {a.status}
                          </div>
                        ))}
                      </td>
                      <td>{d.due && d.state !== "sending" ? date(d.due) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </main>
  )
}
