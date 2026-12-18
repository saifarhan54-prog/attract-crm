// From the repository root: node tests/browser/pulse-history.cjs
// Sign in to the simulation only. Intercept every AI request before it reaches the API.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || path.resolve("tmp/browser/node_modules/playwright-core"))

const web = "http://127.0.0.1:5174"
const api = "http://127.0.0.1:8002"
const success = {
  available: true,
  result: {
    summary: "Recorded visit reviewed.",
    findings: [{ statement: "Visit completed.", evidence_ids: ["visit:1"] }],
    evidence_ids: ["visit:1"],
    limitations: [],
  },
}

async function run() {
  const browser = await chromium.launch({ channel: "msedge" })
  try {
    const page = await browser.newPage({ serviceWorkers: "block" })
    page.setDefaultTimeout(10000)
    let reply
    await page.route("**/*", route => {
      const request = route.request()
      const { origin, pathname } = new URL(request.url())
      if (origin === web && request.method() === "GET") return route.continue()
      if (origin !== api) return route.abort()
      if (pathname === "/api/v1/pulse/ai/preference") return route.fulfill({ json: { enabled: true } })
      if (pathname === "/api/v1/pulse/ai/assist") return route.fulfill(reply)
      if (pathname.startsWith("/api/v1/pulse/ai/")) return route.abort()
      if (request.method() === "GET" || pathname === "/api/v1/login") return route.continue()
      return route.abort()
    })
    await page.goto(web + "/login")
    const email = "rajiv.khanna.staff@example.com"
    await page.fill("[name=email]", email)
    await page.fill("[name=password]", JSON.parse(fs.readFileSync(".env.staff", "utf8"))[email])
    await page.getByRole("button", { name: "Sign in" }).click()
    await page.getByText("Simulation · Fictional Data").waitFor()
    await page.goto(web + "/pulse")
    await page.getByRole("button", { name: /Ask Pulse · AI/ }).click()
    const history = page.getByRole("list", { name: /Ask Pulse history/ })
    const cases = [
      [{ available: false, state: "unavailable" }, /unavailable/i],
      [success, /Evidence references: visit:1/],
      [{ available: false, state: "disabled" }, /administrator.*disabled AI/i],
      [{ available: false, state: "capability_disabled" }, /administrator.*disabled this feature/i],
      [{ available: false, state: "employee_disabled" }, /off for your account/i],
      [{ available: false, state: "insufficient_data" }, /enough recorded evidence/i],
      [{ available: false, state: "busy" }, /busy/i],
      [{ detail: "Local inference exceeded its time limit. Deterministic Pulse remains available." }, /timed out/i, 503],
      [{ detail: "Provider cited evidence that was not supplied. Deterministic Pulse remains available." }, /couldn't verify/i, 503],
      [success, /Evidence references: visit:1/],
    ]
    for (const [index, [json, , status = 200]] of cases.entries()) {
      reply = { json, status }
      await page.getByLabel("Ask about your accessible CRM records").fill("Review visit " + index)
      await page.getByRole("button", { name: "Ask Pulse", exact: true }).click()
      await history.getByRole("listitem").nth(index).waitFor()
    }
    for (const [index, [json, expected]] of cases.entries()) {
      const turn = history.getByRole("listitem").nth(index)
      assert.equal(await turn.locator("p").first().innerText(), "Review visit " + index)
      assert.match(await turn.innerText(), expected)
      assert.equal(await turn.getByRole("button", { name: "Copy" }).count(), json.available ? 1 : 0)
      if (json.available) assert.match(await turn.innerText(), /Recorded visit reviewed\.\s+Visit completed\./)
    }
    await page.getByRole("button", { name: /Business Insights · Audit/ }).click()
    await page.getByText("Prepare optional AI briefing", { exact: true }).click()
    const detail = "No recorded visits match this period."
    reply = { json: { available: false, state: "insufficient_data", detail } }
    await page.getByRole("button", { name: "Prepare executive briefing" }).click()
    await page.getByText(detail, { exact: true }).waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole("button", { name: /Ask Pulse · AI/ }).click()
    assert.equal(await history.getByRole("listitem").count(), cases.length)
    assert.match(await history.getByRole("listitem").first().innerText(), /unavailable/i)
    assert.match(await history.getByRole("listitem").last().innerText(), /Evidence references: visit:1/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    const composer = page.getByLabel("Ask about your accessible CRM records")
    assert((await history.boundingBox()).y < (await composer.boundingBox()).y)
    await page.screenshot({ path: "tmp/browser/pulse-workspace-ask-history-390.png", fullPage: true })
    await page.goto(web + "/buyers?buyer=445")
    const guardDetail = "No current recorded risk signal meets the Guard rules."
    reply = { json: { available: false, state: "insufficient_data", detail: guardDetail } }
    await page.getByRole("button", { name: "Explain recorded risk" }).click()
    await page.getByText(guardDetail, { exact: true }).waitFor()
    console.log("Passed Ask history (10 turns including HTTP 503), Audit and Guard evidence statuses")
  } finally {
    await browser.close()
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1 })
