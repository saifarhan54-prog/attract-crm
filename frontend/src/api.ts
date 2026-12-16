export const api = "http://" + location.hostname + ":" + (import.meta.env.VITE_API_PORT || "8001")

export type Channel = { campaign: string; source: string; sub_source: string }
export type Enquiry = Channel & {
  name: string
  phone: string
  email: string
  project_id: string
  configuration: string
  budget: string
  timeline: string
  notes: string
}
export type Lead = Enquiry & {
  id: number
  owner: string | null
  owner_id: number | null
  owner_active: boolean | null
  version: number
  first_contact: string | null
  response_seconds: number | null
  alert_due: string | null
  replace_due: string | null
  escalation: string | null
  contact_channel: string | null
  contact_note: string | null
  unit_code: string | null
  stage_version: number
  stage: string
  created: string
  latest: string
  duplicates: number
  contacts: { kind: string; value: string }[]
}
export type Activity = { id: number; received: string; result: string; origin: string; fields: Enquiry }
export type Conflict = Activity & { phone_match: number; email_match: number }
export type Report = {
  total: number
  new: number
  merged: number
  invalid: number
  conflict: number
  errors: { row: number; message?: string; result: string }[]
}

export async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(api + "/api/v1/" + path, {
    ...init,
    cache: "no-store",
    headers: { ...(!path.startsWith("public/") && { "X-Workspace": "local" }), ...init.headers },
  })
  if (!response.ok) {
    const problem = await response.json()
    if (problem.result === "conflict") return problem
    throw new Error(
      problem.message ||
        (typeof problem.detail === "string" && problem.detail) ||
        "Check the submitted fields.",
    )
  }
  return response.headers.get("Content-Type")?.includes("text/csv") ? response.blob() : response.json()
}

export function post(path: string, data: unknown, key?: string) {
  return request(path, {
    method: "POST",
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", ...(key && { "Idempotency-Key": key }) },
  })
}

export async function download(path: string, filename: string) {
  const url = URL.createObjectURL(await request(path))
  const link = document.createElement("a")
  link.href = url
  link.download = filename + ".csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function date(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

export function unique(items: string[]) {
  return [...new Set(items)]
}
