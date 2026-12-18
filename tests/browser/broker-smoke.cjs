/* Run only against the dedicated broker-demo stack. Uses fictional data. */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || path.resolve("tmp/browser/node_modules/playwright-core"))

const WEB = "http://127.0.0.1:15177"
const API = "http://127.0.0.1:18006/api/v1"
const COMPOSE = ["compose", "-f", "compose.broker.yaml", "-p", "attract-crm-broker-demo"]
const SCREEN = path.resolve("tmp/browser")
const NAME = "Aarav Verma · Demo"
const PHONE = "+919000004321"

function preflight() {
  const config = JSON.parse(execFileSync("docker", [...COMPOSE, "config", "--format", "json"], { encoding: "utf8" }))
  assert.equal(config.name, "attract-crm-broker-demo")
  assert.equal(config.volumes["broker-data"].name, "attract-crm-broker-demo_broker-data")
  assert.equal(config.services.api.ports[0].published, "18006")
  assert.equal(config.services.web.ports[0].published, "15177")
  const probe = "from sqlalchemy import text; from app.database import engine; from app.config import DATABASE_URL; c=engine.connect(); assert DATABASE_URL.database == c.scalar(text('select current_database()')) == 'attract_broker_demo'"
  execFileSync("docker", [...COMPOSE, "exec", "-T", "api", "python", "-c", probe])
}

async function call(page, route, method = "GET", body, expect = 200) {
  const response = await page.evaluate(async ({ base, route, method, body }) => {
    const headers = { "X-Workspace": "local" }
    if (method !== "GET") {
      const session = await fetch(base + "/session", { credentials: "include", headers })
      headers["X-CSRF-Token"] = (await session.json()).csrf
      headers["Content-Type"] = "application/json"
    }
    const res = await fetch(base + route, { credentials: "include", method, headers, body: JSON.stringify(body) })
    return { status: res.status, payload: await res.json() }
  }, { base: API, route, method, body })
  assert.equal(response.status, expect, method + " " + route + ": " + JSON.stringify(response.payload))
  return response.payload
}

async function login(page, kind, email) {
  const file = JSON.parse(fs.readFileSync(".env." + kind, "utf8"))
  await page.goto(WEB + (kind === "broker" ? "/broker" : "/login"))
  await page.getByLabel("Work email").fill(email)
  await page.locator('input[name="password"]').fill(file[email])
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(WEB + (kind === "broker" ? "/broker" : "/overview"))
  await page.getByRole("button", { name: kind === "broker" ? "Sign out" : "Toggle sidebar" }).waitFor()
}

async function referral(page, name, phone) {
  await page.locator('select[name="project_id"]').selectOption("TIR-GHY")
  await page.getByLabel("Buyer name").fill(name)
  await page.getByLabel("Indian mobile number").fill(phone)
  await page.getByRole("checkbox").check()
  await page.getByRole("button", { name: "Register referral" }).click()
}

async function main() {
  preflight()
  fs.mkdirSync(SCREEN, { recursive: true })
  const browser = await chromium.launch({ channel: "msedge", headless: true })
  try {
    const a = await browser.newPage({ viewport: { width: 1440, height: 1040 } })
    if (process.argv.includes("--snapshot-only")) {
      await login(a, "broker", "ishaan.deka.broker@example.com")
      await a.getByText("₹25,000", { exact: true }).first().waitFor()
      const hero = a.locator(".broker-hero p").first()
      assert.equal(await hero.evaluate(e => getComputedStyle(e).color), "rgb(231, 239, 255)")
      const checkbox = a.getByRole("checkbox")
      assert.equal(Math.round((await checkbox.boundingBox()).width), 16)
      await a.screenshot({ path: path.join(SCREEN, "broker-scorecard.png"), fullPage: true })
      await a.setViewportSize({ width: 390, height: 844 })
      assert(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const header = await a.locator(".broker-header").boundingBox()
      const heroBox = await a.locator(".broker-hero").boundingBox()
      const signout = await a.getByRole("button", { name: "Sign out" }).boundingBox()
      assert(signout.y + signout.height <= header.y + header.height)
      assert(heroBox.y >= header.y + header.height)
      await a.screenshot({ path: path.join(SCREEN, "broker-mobile.png"), fullPage: true })
      return
    }
    const b = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const admin = await browser.newPage()
    for (const page of [a, b, admin]) page.setDefaultTimeout(15_000)
    await login(a, "broker", "ishaan.deka.broker@example.com")
    await a.getByText("Your referrals will appear here", { exact: false }).waitFor()
    await referral(a, NAME, PHONE)
    await a.getByText(/Referral protected until/).waitFor()
    await a.getByText(NAME, { exact: true }).waitFor()
    assert.equal((await call(a, "/broker/scorecard")).total_commission_inr, 0)
    await call(a, "/leads", "GET", undefined, 403)

    await login(b, "broker", "meera.borah.broker@example.com")
    await referral(b, NAME, "(90000) 04321")
    await b.getByRole("alert").filter({ hasText: "already has an active referral" }).waitFor()
    assert.equal((await call(b, "/broker/scorecard")).referrals.length, 0)
    await referral(a, "Diya Hazarika · Demo", "+919000004322")
    await a.getByText("Diya Hazarika · Demo", { exact: true }).waitFor()

    await login(admin, "staff", "rajiv.khanna.staff@example.com")
    const buyer = (await call(admin, "/leads")).items.find(item => item.name === NAME)
    assert(buyer, "staff must see the broker intake")
    const lead = "/leads/" + buyer.id
    await call(admin, lead + "/contacts", "POST", { channel: "Phone", note: "Confirmed interest" })
    await call(admin, lead + "/stages", "POST", { stage: "qualified", stage_version: 1, reason: "Budget verified" })
    const start = Date.now() + 5500
    const slot = await call(admin, "/projects/TIR-GHY/slots", "POST",
      { starts: new Date(start).toISOString(), ends: new Date(start + 8000).toISOString(), capacity: 1 }, 201)
    const visit = await call(admin, "/visits", "POST", { lead_id: buyer.id, slot_id: slot.id, reason: "Confirmed broker-referred buyer visit" }, 201)
    assert.equal((await call(a, "/broker/scorecard")).booked, 0)
    await new Promise(resolve => setTimeout(resolve, Math.max(0, start - Date.now()) + 1000))
    await call(admin, "/visits/" + visit.id, "PATCH", { state: "completed", reason: "Buyer finished the showroom tour" })
    assert.equal((await call(a, "/broker/scorecard")).total_commission_inr, 0)
    await call(admin, lead + "/booking", "POST", { unit_code: "T1-0504", stage_version: 4, reason: "Buyer selected Windsor unit" })
    await a.reload()
    await a.getByText("₹25,000", { exact: true }).first().waitFor()
    await a.getByText("1. Ishaan Deka (you)", { exact: true }).waitFor()
    await a.locator(".broker-history-head select").selectOption("Booked")
    await a.getByText(NAME, { exact: true }).waitFor()
    assert.equal(await a.getByText("Diya Hazarika · Demo", { exact: true }).count(), 0)
    await a.locator(".broker-history-head select").selectOption("All")
    await a.screenshot({ path: path.join(SCREEN, "broker-scorecard.png"), fullPage: true })
    await a.setViewportSize({ width: 390, height: 844 })
    assert(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await a.screenshot({ path: path.join(SCREEN, "broker-mobile.png"), fullPage: true })

    await b.reload()
    await b.getByText("1. Ishaan Deka", { exact: true }).waitFor()
    assert.equal(await b.getByText(NAME, { exact: true }).count(), 0)
    await b.getByRole("button", { name: "Sign out" }).click()
    await b.getByRole("button", { name: "Sign in", exact: true }).waitFor()
    console.log("Broker browser smoke passed: two logins, competing tags, booked-only credit, ranking, filters, mobile and logout.")
  } finally { await browser.close() }
}

main().catch(err => { console.error(err.message); process.exitCode = 1 })
