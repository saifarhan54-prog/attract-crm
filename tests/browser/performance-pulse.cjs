// Run against the populated fictional simulation. Only AI replies are intercepted.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || path.resolve("tmp/browser/node_modules/playwright-core"))
const origin = "http://127.0.0.1:5174"

async function layout(page, selector) {
  await page.locator(selector).first().waitFor()
  for (const width of [1440, 800, 390]) {
    await page.setViewportSize({ width, height: width === 800 ? 560 : 880 })
    const fits = await page.evaluate(() => {
      const elements = document.querySelectorAll(".reach-row,.team-results,.ask-composer")
      return [document.documentElement, ...elements].every(e => e.scrollWidth <= e.clientWidth + 2)
    })
    assert(fits, selector + " overflows at " + width)
  }
}

async function calendarAndConflicts(page, role) {
  await page.goto(origin + "/visits")
  await layout(page, ".v-grid")
  const activity = page.getByLabel("Activity", { exact: true })
  const rep = page.getByLabel("Representative", { exact: true })
  assert.equal(await rep.count(), role === "rep" ? 0 : 1)
  if (role !== "rep" && await rep.locator("option").count() > 1) {
    await rep.selectOption({ index: 1 })
    const selected = await rep.inputValue()
    for (const row of await page.locator(".v-agenda").all()) {
      assert((await row.innerText()).includes(selected))
    }
  }
  await activity.selectOption("tasks")
  assert.equal(await page.locator(".v-slot").count(), 0)
  await page.getByLabel("Search calendar by buyer").fill("No such fictional buyer")
  assert.equal(await page.locator(".v-event").count(), 0)
  await page.getByText("Clear filters").click()
  await activity.selectOption("available")
  assert.equal(await page.locator(".v-event").count(), 0)
  assert.equal(await page.locator(".v-slot").count(), await page.locator(".v-free").count())
  await page.getByRole("button", { name: "Day", exact: true }).click()
  await page.locator(".v-grid:not(.weekly)").waitFor()
  await page.getByText("Clear filters").click()
  assert.equal(await activity.inputValue(), "all")

  await page.goto(origin + "/buyers")
  const review = page.getByText("Review conflicts", { exact: true })
  await page.getByPlaceholder("Search name, phone or email").waitFor()
  if (role === "rep") {
    assert.equal(await review.count(), 0)
    return
  }
  await review.click()
  const form = page.locator("dialog form.entry").first()
  await form.or(page.getByText("No open conflicts")).waitFor()
  if (!await form.count()) return
  const note = form.getByLabel("Review note")
  await note.fill("Unsaved comparison draft")
  await form.getByText("Compare both buyers").click()
  await form.locator(".conflict-comparison").waitFor()
  assert.equal(await form.locator(".conflict-comparison a").count(), 2)
  assert.equal(await note.inputValue(), "Unsaved comparison draft")
}

async function check(page, role, email) {
  const accounts = JSON.parse(fs.readFileSync(".env.staff", "utf8"))
  await page.goto(origin + "/login")
  await page.getByLabel("Work email").fill(email)
  await page.locator("input[name=password]").fill(accounts[email])
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(origin + "/overview")
  const report = page.waitForResponse(r => r.url().includes("/reports/funnel?") && r.request().method() === "GET" && r.url().includes("source="))
  await page.goto(origin + "/performance")
  const data = await (await report).json()
  await layout(page, ".reach-row")
  const charts = page.locator(".reach-grid figure")
  assert.equal(await charts.count(), role === "rep" ? 1 : 2)
  assert.equal(await page.locator(".scope label").filter({ hasText: "Representative" }).count(), role === "rep" ? 0 : 1)
  for (const key of [...Object.keys(data.total.reached), "response"]) {
    await page.locator(".reach-panel select").selectOption(key)
    for (const chart of await charts.all()) {
      const counts = await chart.locator(".reach-row strong").allTextContents()
      if (key !== "response") {
        assert.equal(counts.reduce((n, v) => n + Number(v), 0), data.total.reached[key].length)
      } else {
        assert.equal(await chart.locator("button").count(), 0)
      }
    }
    if (key === "new") {
      await page.locator("button.reach-row").first().click()
      await page.locator(".buyer-list a").first().waitFor()
      await page.keyboard.press("Escape")
    }
  }
  if (role === "admin") {
    await page.goto(origin + "/team")
    await layout(page, ".team-attention")
  }

  await page.goto(origin + "/pulse")
  await page.getByRole("button", { name: /Ask Pulse .* AI/ }).click()
  await layout(page, ".quick-facts")
  const input = page.locator(".ask-composer textarea")
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route("**/pulse/ai/assist", async route => {
    await gate
    await route.fulfill({ json: { available: false, state: "timeout" } })
  })
  await input.fill("Check the response rate")
  await input.press("Shift+Enter")
  assert((await input.inputValue()).endsWith("\n"))
  await input.press("Enter")
  try {
    await page.locator(".ask-pending").waitFor()
    assert.equal(await input.inputValue(), "")
    await input.fill("A second question")
  } finally {
    release()
  }
  const reuse = page.getByText("Reuse question")
  await reuse.waitFor()
  assert.equal(await input.inputValue(), "A second question")
  await input.fill("")
  await reuse.click()
  assert.equal((await input.inputValue()).trim(), "Check the response rate")
  await calendarAndConflicts(page, role)
  console.log(role, "passed")
}

async function main() {
  const browser = await chromium.launch({ channel: "msedge" })
  try {
    for (const [role, name] of Object.entries({ rep: "aditya.bora", manager: "nandita.sharma", admin: "rajiv.khanna" })) {
      const page = await browser.newPage()
      await check(page, role, name + ".staff@example.com")
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
