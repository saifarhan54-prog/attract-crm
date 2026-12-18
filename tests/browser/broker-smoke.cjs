/* Read-only shared-workspace smoke check. Uses fictional account credentials. */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || path.resolve("tmp/browser/node_modules/playwright-core"))

const WEB = "http://127.0.0.1:5173"
const API = "http://127.0.0.1:8001/api/v1"
const COMPOSE = ["compose", "-p", "attract-crm", "-f", "compose.yaml"]

function preflight() {
  const config = JSON.parse(execFileSync("docker", [...COMPOSE, "config", "--format", "json"], { encoding: "utf8" }))
  assert.equal(config.name, "attract-crm")
  assert.equal(config.services.db.environment.POSTGRES_DB, "attract")
  assert.equal(config.volumes.data.name, "attract-crm_data")
  assert.equal(config.services.api.ports[0].published, "8001")
  assert.equal(config.services.web.ports[0].published, "5173")
  const probe = "from sqlalchemy import text; from app.database import engine; c=engine.connect(); assert c.scalar(text('select current_database()')) == 'attract'"
  execFileSync("docker", [...COMPOSE, "exec", "-T", "api", "python", "-c", probe])
}

async function login(page, kind, email) {
  const file = JSON.parse(fs.readFileSync(".env." + kind, "utf8"))
  await page.goto(WEB + (kind === "broker" ? "/broker" : "/login"))
  await page.getByLabel("Work email").fill(email)
  await page.locator('input[name="password"]').fill(file[email])
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(WEB + (kind === "broker" ? "/broker" : "/overview"))
}

async function main() {
  preflight()
  const browser = await chromium.launch({ channel: "msedge", headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    page.setDefaultTimeout(15_000)
    await login(page, "broker", "ishaan.deka.broker@example.com")
    await page.getByRole("heading", { name: /broker/i }).waitFor()
    await page.context().clearCookies()
    await page.goto(WEB + "/login")
    await login(page, "staff", "rajiv.khanna.staff@example.com")
    await page.goto(WEB + "/whatsapp")
    await page.getByRole("heading", { name: /WhatsApp visit booking/i }).waitFor()
    const response = await page.evaluate(async base => (await fetch(base + "/ready")).status, "http://127.0.0.1:8001/api")
    assert.equal(response, 200)
    console.log("Shared CRM broker login, staff login, WhatsApp simulator and API readiness passed.")
  } finally {
    await browser.close()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
