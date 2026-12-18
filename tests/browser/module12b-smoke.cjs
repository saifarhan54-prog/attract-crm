/*
 * Browser/API smoke checks for the disposable Module 12-B stack.
 * Run only with CRM_WEB_URL=http://127.0.0.1:15173 and CRM_API_URL=
 * http://127.0.0.1:18001/api/v1. All writes use fictional fixtures.
 */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { execFileSync } = require("node:child_process")

const playwrightPath = process.env.PLAYWRIGHT_CORE_PATH || path.resolve("tmp/browser/node_modules/playwright-core")
const { chromium } = require(playwrightPath)
const WEB = process.env.CRM_WEB_URL || "http://127.0.0.1:15173"
const API = process.env.CRM_API_URL || "http://127.0.0.1:18001/api/v1"
const STAFF_FILE = process.env.CRM_STAFF_FILE || ".env.staff"
const DB_CONTAINER = "attract-crm-12b-db-1"
const COMPOSE_ARGS = ["compose", "-p", "attract-crm-12b", "--env-file", ".env", "-f", "compose.yaml", "-f", "compose.verify.yaml"]
const credentials = JSON.parse(fs.readFileSync(STAFF_FILE, "utf8"))
const browserCookie = (context) => context.cookies(API).then((cookies) => cookies.find((c) => c.name === "attract_session")?.value)

function checkIsolatedTarget() {
  assert.equal(WEB, "http://127.0.0.1:15173", "refusing an unexpected browser target")
  assert.equal(API, "http://127.0.0.1:18001/api/v1", "refusing an unexpected API target")
  const config = JSON.parse(execFileSync("docker", [...COMPOSE_ARGS, "config", "--format", "json"], { encoding: "utf8", env: { ...process.env, API_PORT: "18001", WEB_PORT: "15173" } }))
  assert.equal(config.services.db.environment.POSTGRES_DB, "attract_verify")
  assert.equal(config.volumes["verify-data"].name, "attract-crm-12b_verify-data")
  assert.equal(config.services.api.image, "attract-crm-backend:verify")
  const volume = execFileSync("docker", ["volume", "inspect", "attract-crm-12b_verify-data", "--format", "{{.Name}}"], { encoding: "utf8" }).trim()
  assert.equal(volume, "attract-crm-12b_verify-data")
  const probe = "from sqlalchemy import text; from app.database import engine; from app.config import DATABASE_URL; c=engine.connect(); actual=c.scalar(text('select current_database()')); print(actual); assert DATABASE_URL.database == actual == 'attract_verify'"
  for (const service of ["api", "worker"]) {
    const actual = execFileSync("docker", [...COMPOSE_ARGS, "run", "--rm", "-T", service, "python", "-c", probe], { encoding: "utf8", env: { ...process.env, API_PORT: "18001", WEB_PORT: "15173" } }).trim().split(/\r?\n/).pop()
    assert.equal(actual, "attract_verify", `${service} database target`)
  }
  const browserPort = execFileSync("docker", [...COMPOSE_ARGS, "run", "--rm", "-T", "web", "node", "-e", "console.log(process.env.VITE_API_PORT)"], { encoding: "utf8", env: { ...process.env, API_PORT: "18001", WEB_PORT: "15173" } }).trim().split(/\r?\n/).pop()
  assert.equal(browserPort, "18001", "frontend API target")
}

async function api(page, route, method = "GET", body) {
  const session = await page.evaluate(async (base) => {
    const r = await fetch(base + "/session", { credentials: "include", headers: { "X-Workspace": "local" } })
    return r.ok ? r.json() : null
  }, API)
  const response = await page.evaluate(async ({ base, route, method, body, csrf }) => {
    const headers = { "X-Workspace": "local" }
    const init = { method, credentials: "include", headers }
    if (method !== "GET") {
      headers["Content-Type"] = "application/json"
      headers["X-CSRF-Token"] = csrf
      init.body = JSON.stringify(body || {})
    }
    const r = await fetch(base + "/" + route, init)
    const text = await r.text()
    let data
    try { data = text ? JSON.parse(text) : null } catch { data = text }
    return { status: r.status, data }
  }, { base: API, route, method, body, csrf: session?.csrf || "" })
  return response
}

async function login(page, email) {
  await page.goto(WEB + "/login")
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(credentials[email])
  await page.getByRole("button", { name: "Sign in" }).click()
  await page.waitForURL(WEB + "/overview")
  const identity = await api(page, "session")
  assert.equal(identity.status, 200)
  return identity.data
}

function fixture(name, phone, email, notes = "Interested in reviewing a recorded property option.") {
  return { name, phone, email, project_id: "TIR-GHY", campaign: "Imperial Launch", source: "Website", sub_source: "Project page", configuration: "3 BHK", budget: "INR 1.45 crore", timeline: "Within 6 months", notes }
}

async function publicCapture(page, data, source = "Website", subSource = "Project page") {
  const query = new URLSearchParams({ campaign: "Imperial Launch", source, sub_source: subSource })
  await page.goto(`${WEB}/enquire?${query}`)
  await page.locator('input[name="name"]').fill(data.name)
  await page.locator('input[name="phone"]').fill(data.phone)
  await page.locator('input[name="email"]').fill(data.email)
  await page.locator('select[name="configuration"]').selectOption(data.configuration)
  await page.locator('input[name="budget"]').fill(data.budget)
  await page.locator('select[name="timeline"]').selectOption(data.timeline)
  await page.locator('textarea[name="notes"]').fill(data.notes)
  await page.getByRole("button", { name: "Submit enquiry" }).click()
  await page.getByRole("heading", { name: "Thank you for your interest." }).waitFor()
}

async function findLead(page, name) {
  const result = await api(page, `leads?q=${encodeURIComponent(name)}&limit=20`)
  assert.equal(result.status, 200, JSON.stringify(result.data))
  const lead = result.data.items.find((item) => item.name === name)
  assert.ok(lead, `lead not found: ${name}`)
  return lead
}

async function manualCapture(page, data) {
  await page.goto(WEB + "/buyers")
  await page.getByRole("button", { name: "Add lead" }).click()
  const dialog = page.getByRole("dialog", { name: "Add lead" })
  await dialog.locator('input[name="name"]').fill(data.name)
  await dialog.locator('input[name="phone"]').fill(data.phone)
  await dialog.locator('input[name="email"]').fill(data.email)
  await dialog.locator('select[name="campaign"]').selectOption("Imperial Launch")
  await dialog.locator('select[name="source"]').selectOption("Website")
  await dialog.locator('select[name="sub_source"]').selectOption("Project page")
  await dialog.locator('select[name="configuration"]').selectOption(data.configuration)
  await dialog.locator('input[name="budget"]').fill(data.budget)
  await dialog.locator('select[name="timeline"]').selectOption(data.timeline)
  await dialog.locator('textarea[name="notes"]').fill(data.notes)
  await dialog.getByRole("button", { name: "Save lead" }).click()
  await page.getByRole("status").filter({ hasText: "Buyer created" }).waitFor()
  return findLead(page, data.name)
}

function csvCell(value) { return `"${String(value).replaceAll('"', '""')}"` }
function istInput(hoursFromNow) {
  return new Date(Date.now() + hoursFromNow * 3600000 + 19800000).toISOString().slice(0, 16)
}
function slotTime(secondsFromNow) {
  const start = new Date(Date.now() + secondsFromNow * 1000)
  return { starts: start.toISOString(), ends: new Date(start.getTime() + 3600000).toISOString() }
}

function setSlotPast(slotId) {
  const sql = `UPDATE slots SET starts=now()-interval '3 minutes', ends=now()-interval '2 minutes' WHERE id=${Number(slotId)};`
  execFileSync("docker", ["exec", "-i", DB_CONTAINER, "sh", "-c", 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'], { input: sql, stdio: ["pipe", "ignore", "pipe"] })
}

function restartWorker() {
  execFileSync("docker", [...COMPOSE_ARGS, "restart", "worker"], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, API_PORT: "18001", WEB_PORT: "15173" } })
}

async function nodeApi(cookie, route) {
  const r = await fetch(API + "/" + route, { headers: { Cookie: `attract_session=${cookie}`, "X-Workspace": "local" } })
  const text = await r.text()
  return { status: r.status, data: text ? JSON.parse(text) : null }
}

async function main() {
  checkIsolatedTarget()
  const ready = await fetch("http://127.0.0.1:18001/api/ready")
  assert.equal(ready.status, 200, "isolated API readiness")
  let browser = await chromium.launch({ channel: "msedge", headless: true })
  let adminContext
  let adminPage
  let originalTimers
  let originalReminder
  let temporarySettings = false
  try {
    adminContext = await browser.newContext({ viewport: { width: 1440, height: 950 } })
    adminPage = await adminContext.newPage()
    const observedApiRequests = []
    adminPage.on("request", (request) => {
      if (request.url().includes("/api/v1/")) {
        assert.ok(request.url().startsWith(API + "/"), `unexpected API destination: ${request.url()}`)
        observedApiRequests.push(request.url())
      }
    })
    const admin = await login(adminPage, "rajiv.khanna.staff@example.com")
    assert.equal(admin.role, "admin")

    const arjunData = fixture("Arjun Mehta", "+919000080001", "arjun.mehta.12b@example.com")
    await publicCapture(adminPage, arjunData)
    const arjun = await findLead(adminPage, arjunData.name)
    const assignedBefore = arjun.owner_id

    const priyaData = fixture("Priya Sharma", "+919000080002", "priya.sharma.12b@example.com", "Asked to compare Windsor layouts and parking.")
    const priya = await manualCapture(adminPage, priyaData)

    const upload = path.resolve("tmp/browser/module12b-import.csv")
    fs.mkdirSync(path.dirname(upload), { recursive: true })
    const rows = [
      [arjunData.name, arjunData.phone, arjunData.email, arjunData.project_id, arjunData.campaign, "Google Ads", "Search", arjunData.budget, arjunData.configuration, arjunData.timeline, "Requested a floor plan through search."],
      ["Conflict Review Fixture", arjunData.phone, priyaData.email, "TIR-GHY", "Imperial Launch", "Website", "Project page", "INR 1.45 crore", "3 BHK", "Within 6 months", "Identity conflict fixture."],
    ]
    const header = "name,phone,email,project_id,campaign,source,sub_source,budget,configuration,timeline,notes"
    fs.writeFileSync(upload, [header, ...rows.map((row) => row.map(csvCell).join(","))].join("\n"))
    await adminPage.goto(WEB + "/buyers")
    await adminPage.getByRole("button", { name: "Import CSV" }).click()
    const importDialog = adminPage.getByRole("dialog", { name: "Import CSV" })
    await importDialog.getByLabel("Lead CSV").setInputFiles(upload)
    await importDialog.getByRole("button", { name: "Import enquiries" }).click()
    await importDialog.getByRole("status").filter({ hasText: "2 processed" }).waitFor()
    const importText = await importDialog.getByRole("status").innerText()
    assert.match(importText, /1 merged/)
    assert.match(importText, /1 conflict/)
    await adminPage.getByRole("button", { name: "Close" }).click()
    await adminPage.getByRole("button", { name: "Review conflicts" }).click()
    const reviewDialog = adminPage.getByRole("dialog", { name: "Review conflicts" })
    await reviewDialog.getByLabel("Review note").fill("Confirmed as two separate fictional identities; no merge performed.")
    await reviewDialog.getByRole("button", { name: "Mark reviewed" }).click()
    await reviewDialog.getByText("No open conflicts").waitFor()
    assert.equal((await api(adminPage, "conflicts")).data.length, 0)

    await publicCapture(adminPage, arjunData, "Property Portal", "99acres")
    const arjunAfterReturn = await findLead(adminPage, arjunData.name)
    assert.equal(arjunAfterReturn.owner_id, assignedBefore, "returning enquiry retains owner")
    const arjunHistory = await api(adminPage, `leads/${arjun.id}/events`)
    assert.equal(arjunHistory.data.length, 3, "public, CSV duplicate, and returning enquiry are retained")
    assert.equal(arjunAfterReturn.source, "Website", "first source attribution retained")
    console.log("capture/import: public and manual capture; CSV merge/conflict review; returning owner and first source preserved")

    await adminPage.goto(`${WEB}/buyers?buyer=${priya.id}`)
    const profile = adminPage.getByRole("dialog", { name: "Buyer profile" })
    await profile.waitFor()
    await profile.getByRole("button", { name: "Record contact" }).click()
    await profile.locator('select[name="channel"]').selectOption("Phone")
    await profile.locator('input[name="note"]').fill("Confirmed budget and requested a visit discussion.")
    await profile.getByRole("button", { name: "Confirm contact" }).click()
    await profile.getByRole("button", { name: "Change stage" }).waitFor()

    let current = await api(adminPage, `leads/${priya.id}`)
    assert.equal(current.data.stage, "contacted")
    assert.ok(current.data.first_contact)
    const missingReason = await api(adminPage, `leads/${priya.id}/stages`, "POST", { stage: "qualified", stage_version: current.data.stage_version })
    assert.equal(missingReason.status, 422, "backend requires a transition reason")
    await profile.getByRole("button", { name: "Change stage" }).click()
    await profile.locator('select[name="stage"]').selectOption("qualified")
    const reasonField = profile.locator('textarea[name="reason"]')
    assert.equal(await reasonField.evaluate((el) => el.validity.valueMissing), true, "UI requires a reason")
    await reasonField.fill("Buyer confirmed budget and six-month purchase window.")
    await profile.getByRole("button", { name: "Save stage" }).click()
    for (let attempt = 0; attempt < 10; attempt++) {
      current = await api(adminPage, `leads/${priya.id}`)
      if (current.data.stage === "qualified") break
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
    assert.equal(current.data.stage, "qualified")
    let history = await api(adminPage, `leads/${priya.id}/stages`)
    assert.deepEqual(history.data.map((event) => event.stage), ["contacted", "qualified"])

    await profile.getByRole("button", { name: "Add follow-up" }).click()
    await profile.locator('input[name="title"]').fill("Confirm site visit preference")
    await profile.locator('textarea[name="description"]').fill("Ask which tower and appointment time works for the buyer.")
    await profile.locator('input[name="due"]').fill(istInput(24))
    await profile.getByRole("button", { name: "Save task" }).click()
    let tasks = await api(adminPage, `tasks?lead_id=${priya.id}`)
    let task = tasks.data.items.find((item) => item.title === "Confirm site visit preference")
    assert.ok(task)
    const taskRow = profile.locator("article.task-row").filter({ hasText: task.title })
    await taskRow.getByRole("button", { name: "Reschedule" }).click()
    await taskRow.locator('input[name="due"]').fill(istInput(48))
    await taskRow.getByRole("button", { name: "Save new time" }).click()
    for (let attempt = 0; attempt < 10; attempt++) {
      tasks = await api(adminPage, `tasks?lead_id=${priya.id}`)
      task = tasks.data.items.find((item) => item.title === "Confirm site visit preference")
      if (task.version === 2) break
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
    assert.equal(task.version, 2, "reschedule persisted before next versioned action")
    await adminPage.goto(`${WEB}/buyers?buyer=${priya.id}`)
    const refreshedProfile = adminPage.getByRole("dialog", { name: "Buyer profile" })
    await refreshedProfile.waitFor()
    const refreshedTaskRow = refreshedProfile.locator("article.task-row").filter({ hasText: task.title })
    await refreshedTaskRow.getByRole("button", { name: "Complete" }).click()
    for (let attempt = 0; attempt < 10; attempt++) {
      tasks = await api(adminPage, `tasks?lead_id=${priya.id}`)
      task = tasks.data.items.find((item) => item.title === "Confirm site visit preference")
      if (task.state === "completed") break
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
    assert.equal(task.state, "completed")
    assert.deepEqual(task.history.map((event) => event.action), ["created", "rescheduled", "completed"])
    await adminPage.reload()
    tasks = await api(adminPage, `tasks?lead_id=${priya.id}`)
    assert.equal(tasks.data.items.find((item) => item.id === task.id).state, "completed")
    console.log("pipeline/tasks: contact, reason-required qualification, task reschedule/completion and reload persistence verified")

    const postAsAdmin = async (route, body, method = "POST") => {
      const result = await api(adminPage, route, method, body)
      assert.equal(result.status, method === "POST" && route.startsWith("projects/") && route.endsWith("/slots") ? 201 : 200, `${method} ${route}: ${JSON.stringify(result.data)}`)
      return result.data
    }
    async function createSlot(seconds) {
      return postAsAdmin("projects/TIR-GHY/slots", { ...slotTime(seconds), capacity: 1 })
    }
    async function qualify(lead) {
      let value = (await api(adminPage, `leads/${lead.id}`)).data
      const contact = await postAsAdmin(`leads/${lead.id}/contacts`, { channel: "Phone", note: "Confirmed interest in a site visit and project options.", stage_version: value.stage_version })
      value = (await api(adminPage, `leads/${lead.id}`)).data
      const stage = await postAsAdmin(`leads/${lead.id}/stages`, { stage: "qualified", reason: "Buyer confirmed fit and requested a visit.", stage_version: value.stage_version })
      return { contact, stage }
    }
    async function book(lead, slot, priorId) {
      const body = { lead_id: lead.id, slot_id: slot.id, reason: priorId ? "Buyer requested a different appointment time." : "Buyer confirmed a site visit.", notes: "Fictional verification appointment.", ...(priorId ? { prior_id: priorId } : {}) }
      const result = await api(adminPage, "visits", "POST", body)
      assert.equal(result.status, 201, JSON.stringify(result.data))
      return result.data
    }

    const slot1 = await createSlot(86400)
    const visit1 = await book(priya, slot1)
    const slot2 = await createSlot(90000)
    const visit2 = await book(priya, slot2, visit1.id)
    const visitHistoryAfterMove = (await api(adminPage, "visits?lead_id=" + priya.id)).data
    assert.equal(visitHistoryAfterMove.find((v) => v.id === visit2.id).prior_id, visit1.id)
    assert.equal(visitHistoryAfterMove.find((v) => v.id === visit1.id).state, "cancelled")
    setSlotPast(slot2.id)
    let visitResult = await api(adminPage, `visits/${visit2.id}`, "PATCH", { state: "completed", reason: "Buyer completed the visit and reviewed the layout." })
    assert.equal(visitResult.status, 200, JSON.stringify(visitResult.data))
    current = (await api(adminPage, `leads/${priya.id}`)).data
    assert.equal(current.stage, "visit_done")
    const bookedUnit = await postAsAdmin(`leads/${priya.id}/booking`, { unit_code: "T1-0504", reason: "Buyer selected the available Windsor residence.", stage_version: current.stage_version })
    assert.equal(bookedUnit.stage, "booked")

    const rohanData = fixture("Rohan Das", "+919000080003", "rohan.das.12b@example.com", "Asked for a Sovereign 4 BHK visit.")
    await publicCapture(adminPage, rohanData)
    const rohan = await findLead(adminPage, rohanData.name)
    await qualify(rohan)
    const rohanSlot = await createSlot(100000)
    const rohanVisit = await book(rohan, rohanSlot)
    setSlotPast(rohanSlot.id)
    visitResult = await api(adminPage, `visits/${rohanVisit.id}`, "PATCH", { state: "completed", reason: "Buyer attended and completed the site visit." })
    assert.equal(visitResult.status, 200)
    current = (await api(adminPage, `leads/${rohan.id}`)).data
    const duplicateUnit = await api(adminPage, `leads/${rohan.id}/booking`, "POST", { unit_code: "T1-0504", reason: "Attempt to allocate an already booked unit.", stage_version: current.stage_version })
    assert.equal(duplicateUnit.status, 409, "booked unit cannot be allocated twice")

    const ananyaData = fixture("Ananya Baruah", "+919000080004", "ananya.baruah.12b@example.com", "Interested in a Regent visit and terrace details.")
    await publicCapture(adminPage, ananyaData)
    const ananya = await findLead(adminPage, ananyaData.name)
    await qualify(ananya)
    const ananyaSlot = await createSlot(110000)
    const ananyaVisit = await book(ananya, ananyaSlot)
    setSlotPast(ananyaSlot.id)
    visitResult = await api(adminPage, `visits/${ananyaVisit.id}`, "PATCH", { state: "no_show", reason: "Buyer did not attend the scheduled visit; follow-up is required." })
    assert.equal(visitResult.status, 200)
    assert.equal((await api(adminPage, `leads/${ananya.id}`)).data.stage, "qualified")
    assert.equal((await api(adminPage, "pulse?limit=20&offset=0&q=Ananya%20Baruah")).data.items.some((item) => item.capability === "Recover" && item.lead_id === ananya.id), true)
    console.log("visits/units: booking, reschedule, completed visit, no-show and duplicate-unit rejection persisted")

    await adminPage.goto(WEB + "/pulse")
    await adminPage.locator('input[placeholder="Search buyer name"]').fill("Ananya Baruah")
    await adminPage.getByRole("button", { name: /Recovery.*Recover/ }).click()
    const recoveryCard = adminPage.locator("article.pulse-item").filter({ hasText: "Ananya Baruah" })
    await recoveryCard.getByRole("button", { name: "Create recovery task" }).click()
    await adminPage.getByRole("status").filter({ hasText: "Recovery follow-up created" }).waitFor()
    tasks = await api(adminPage, `tasks?lead_id=${ananya.id}`)
    assert.ok(tasks.data.items.some((item) => item.title.startsWith("Pulse recovery")))

    await adminPage.getByRole("button", { name: /Buyer Insights.*Insight/ }).click()
    await adminPage.locator('input[placeholder="Search buyer name"]').fill("Ananya Baruah")
    await adminPage.locator('select[name="lead_id"]').selectOption(String(ananya.id))
    await adminPage.locator('select[name="category"]').selectOption("Pricing")
    await adminPage.locator('textarea[name="note"]').fill("Buyer said the overall purchase budget is above her planned range.")
    await adminPage.getByRole("button", { name: "Record objection" }).click()
    await adminPage.getByRole("status").filter({ hasText: "Objection recorded" }).waitFor()
    let objections = await api(adminPage, "pulse/objections")
    assert.ok(objections.data.some((item) => item.lead_id === ananya.id && item.status === "open"))
    await adminPage.reload()
    objections = await api(adminPage, "pulse/objections")
    assert.ok(objections.data.some((item) => item.lead_id === ananya.id && item.note.includes("planned range")))
    console.log("Pulse: no-show recovery task and human-recorded objection persisted across reload")

    const policy = (await api(adminPage, "pulse/ai/settings")).data
    assert.equal(policy.enabled, false, "AI must be disabled for deterministic verification")
    const prefBefore = (await api(adminPage, "pulse/ai/preference")).data
    await api(adminPage, "pulse/ai/preference", "PUT", { enabled: false })
    const usageBefore = (await api(adminPage, "pulse/ai/usage")).data.total_requests
    const assist = await api(adminPage, "pulse/ai/assist", "POST", { capability: "ask", question: "Which recorded follow-ups need attention?" })
    assert.equal(assist.status, 200)
    assert.equal(assist.data.available, false)
    assert.equal(assist.data.state, "disabled")
    assert.equal((await api(adminPage, "pulse/ai/usage")).data.total_requests, usageBefore, "disabled AI request never reaches the provider")
    assert.equal((await api(adminPage, "pulse?limit=5&offset=0")).status, 200, "deterministic Pulse remains available")
    await adminPage.goto(WEB + "/pulse")
    await adminPage.getByRole("button", { name: /Ask Pulse.*AI/ }).click()
    await adminPage.getByText("AI is off for your account", { exact: false }).waitFor()
    assert.equal(await adminPage.getByRole("button", { name: "Ask Pulse", exact: true }).isDisabled(), true)
    assert.equal((await api(adminPage, "pulse/ai/preference", "PUT", { enabled: prefBefore.enabled })).status, 200)
    console.log("AI: global and employee-disabled request safely refused; deterministic Pulse remained available")

    const reps = (await api(adminPage, "representatives")).data
    const vikram = reps.find((rep) => rep.name === "Vikram Malhotra")
    const ishita = reps.find((rep) => rep.name === "Ishita Sen")
    assert.ok(vikram && ishita)
    const otherOwned = (await api(adminPage, `leads?owner_id=${ishita.id}&limit=1`)).data.items[0]
    assert.ok(otherOwned)
    const protectedTask = await api(adminPage, `leads/${otherOwned.id}/tasks`, "POST", { title: "Cross-owner access fixture", description: "Must remain inaccessible to a different representative.", due: new Date(Date.now() + 86400000).toISOString() })
    assert.equal(protectedTask.status, 201)
    const repContext = await browser.newContext()
    const repPage = await repContext.newPage()
    const repIdentity = await login(repPage, "vikram.malhotra.staff@example.com")
    assert.equal(repIdentity.id, vikram.id)
    for (const route of [`leads/${otherOwned.id}`, `leads/${otherOwned.id}/events`, `leads/${otherOwned.id}/stages`]) {
      assert.equal((await api(repPage, route)).status, 404, `cross-owner ${route}`)
    }
    assert.equal((await api(repPage, `tasks/${protectedTask.data.id}`, "PATCH", { action: "completed", version: 1 })).status, 404, "cross-owner task mutation")
    assert.equal((await api(repPage, "exports/leads")).status, 403, "representative export permission")
    assert.equal((await api(repPage, "leads", "POST", fixture("Unauthorized Fixture", "+919000080099", "unauthorized.12b@example.com"))).status, 403, "representative manual capture permission")
    const anonymousContext = await browser.newContext()
    const anonymousPage = await anonymousContext.newPage()
    await anonymousPage.goto(WEB + "/login")
    const anonymous = await anonymousPage.evaluate(async (base) => {
      const response = await fetch(base + "/leads", { headers: { "X-Workspace": "local" } })
      return response.status
    }, API)
    assert.equal(anonymous, 401, "unauthenticated API request")
    await anonymousContext.close()
    await repContext.close()
    console.log("authorization: unauthenticated, cross-representative reads/mutations, manual capture and export denied")

    originalTimers = (await api(adminPage, "timers")).data
    originalReminder = (await api(adminPage, "visit-settings")).data
    const thresholds = originalTimers
    const reminderSettings = originalReminder
    await api(adminPage, "timers", "PUT", { alert_seconds: 30, replace_seconds: 60 })
    await api(adminPage, "visit-settings", "PUT", { reminder_seconds: 60 })
    temporarySettings = true

    const unattendedData = fixture("Sahil Baruah", "+919000080005", "sahil.baruah.12b@example.com", "Asked for a call about Windsor availability.")
    await publicCapture(adminPage, unattendedData)
    const unattended = await findLead(adminPage, unattendedData.name)
    const unattendedOwner = unattended.owner_id

    const contactedData = fixture("Tara Dutta", "+919000080006", "tara.dutta.12b@example.com", "Asked about financing options for a 4 BHK.")
    await publicCapture(adminPage, contactedData)
    const contacted = await findLead(adminPage, contactedData.name)
    await api(adminPage, `leads/${contacted.id}/contacts`, "POST", { channel: "Phone", note: "Returned the enquiry and recorded a successful call.", stage_version: contacted.stage_version })

    const reminderData = fixture("Meera Nath", "+919000080007", "meera.nath.12b@example.com", "Confirmed a future appointment for the reminder check.")
    await publicCapture(adminPage, reminderData)
    const reminderLead = await findLead(adminPage, reminderData.name)
    await qualify(reminderLead)
    const reminderSlot = await createSlot(120)
    const reminderVisit = await book(reminderLead, reminderSlot)
    const adminCookie = await browserCookie(adminContext)
    const noticeContext = await browser.newContext()
    const noticePage = await noticeContext.newPage()
    await login(noticePage, "nandita.sharma.staff@example.com")
    const managerCookie = await browserCookie(noticeContext)
    assert.ok(adminCookie && managerCookie)
    await browser.close() // worker must perform the next work with no browser open
    restartWorker()
    const timerDeadline = Date.now() + 115000
    let unattendedAfter
    let notices
    let reminderVisits
    while (Date.now() < timerDeadline) {
      unattendedAfter = await nodeApi(adminCookie, `leads/${unattended.id}`)
      notices = await nodeApi(managerCookie, "notifications")
      reminderVisits = await nodeApi(adminCookie, `visits?lead_id=${reminderLead.id}`)
      const sawAlert = notices.data.items.some((notice) => notice.lead_id === unattended.id && notice.kind === "alert")
      const reassigned = unattendedAfter.data.escalation === "reassigned" && unattendedAfter.data.owner_id !== unattendedOwner
      const reminded = reminderVisits.data.some((visit) => visit.id === reminderVisit.id && visit.reminder_state === "sent")
      if (sawAlert && reassigned && reminded) break
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
    assert.ok(notices.data.items.some((notice) => notice.lead_id === unattended.id && notice.kind === "alert"), "background manager alert")
    assert.equal(unattendedAfter.data.escalation, "reassigned")
    assert.notEqual(unattendedAfter.data.owner_id, unattendedOwner)
    assert.ok(reminderVisits.data.some((visit) => visit.id === reminderVisit.id && visit.reminder_state === "sent"), "background visit reminder")
    const untouched = await nodeApi(adminCookie, `leads/${contacted.id}`)
    assert.ok(untouched.data.first_contact)
    assert.equal(untouched.data.escalation, null, "recorded contact stops escalation")
    assert.equal(notices.data.items.some((notice) => notice.lead_id === contacted.id), false, "contacted lead has no escalation notices")
    assert.ok(observedApiRequests.length > 0, "browser issued API requests only to the isolated API port")

    browser = await chromium.launch({ channel: "msedge", headless: true })
    const managerContext = await browser.newContext()
    const managerPage = await managerContext.newPage()
    await login(managerPage, "nandita.sharma.staff@example.com")
    await managerPage.goto(WEB + "/notifications")
    const alertRow = managerPage.locator("article").filter({ hasText: unattendedData.name }).filter({ hasText: "First response deadline missed" })
    await alertRow.getByRole("button", { name: "Mark " + unattendedData.name + " notification read", exact: true }).click()
    await alertRow.getByRole("button", { name: "Mark " + unattendedData.name + " notification unread", exact: true }).waitFor()
    await managerPage.reload()
    const reloadedAlert = managerPage.locator("article").filter({ hasText: unattendedData.name }).filter({ hasText: "First response deadline missed" })
    await reloadedAlert.getByRole("button", { name: "Mark " + unattendedData.name + " notification unread", exact: true }).waitFor()
    const persistedNotice = await api(managerPage, "notifications")
    assert.ok(persistedNotice.data.items.some((notice) => notice.lead_id === unattended.id && notice.kind === "alert" && notice.seen))
    await managerContext.close()
    console.log("worker closed-browser recovery: restart recovered response alert/reassignment and visit reminder; contact suppressed escalation; read state persisted")

    const restoreContext = await browser.newContext()
    const restorePage = await restoreContext.newPage()
    await login(restorePage, "rajiv.khanna.staff@example.com")
    assert.equal((await api(restorePage, "timers", "PUT", thresholds)).status, 200)
    assert.equal((await api(restorePage, "visit-settings", "PUT", reminderSettings)).status, 200)
    temporarySettings = false
    await restoreContext.close()
    console.log("temporary response/reminder settings restored")
  } finally {
    if (temporarySettings && originalTimers && originalReminder) {
      try {
        if (!browser.isConnected()) browser = await chromium.launch({ channel: "msedge", headless: true })
        const cleanup = await browser.newContext()
        const cleanupPage = await cleanup.newPage()
        await login(cleanupPage, "rajiv.khanna.staff@example.com")
        await api(cleanupPage, "timers", "PUT", originalTimers)
        await api(cleanupPage, "visit-settings", "PUT", originalReminder)
        await cleanup.close()
        console.log("restored temporary timer settings after interrupted verification")
      } catch (error) {
        console.error("Could not restore isolated timer settings automatically:", error.message)
      }
    }
    await browser.close().catch(() => {})
  }
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exitCode = 1
})
