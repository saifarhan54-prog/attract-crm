# REST contract proposal

All paths relative to /api/v1. JSON unless marked CSV. Each row defines request -> success body and specific checks. GET has no body. A admin, M manager, R current owner only, K partner via X-API-Key with named scope. Browser uses expiring HttpOnly SameSite session cookie and CSRF token for mutations. External REST requires a valid active key, compare digest, revoke immediately, never log or return stored secrets. No key in browser code. Provision keys out of band through environment and register only digests. Scope integration reads to approved fields.

GET collections return {items:[...],next_cursor} ordered by stable ID, limit 1-100 default 25, cursor bound to filters and scope. Reports return complete grouped rows. Reports include as_of in UTC and null for undefined ratios (render N/A). Apply the shared first-source cohort rules. Date filters from/to inclusive IST, timestamp fields ISO 8601 with offset. GET and updates 200, creations 201, merged 200. Error {code,message,fields,request_id}. 400 malformed, 401 missing/invalid authentication, 403 forbidden scope, 404 missing or hidden, 409 identity/slot/version conflict, 422 invalid fields or business rule, 503 temporarily unavailable. Require current version for mutations of existing leads. Recheck ownership. No raw database errors.

Lead input = name,phone,email?,project_id,campaign,source,sub_source. Summary = id,name,project_id,stage,owner_id,version. Detail adds canonical contacts, channel, first_contact, deadlines and unit_code. Event = id,type,at,reason?,actor_id?. Visit = id,lead_id,slot_id,start,end,state. Apply [business rules](BUSINESS_RULES.md) to every row.

|Group / method and path|Access|Input -> result and checks|
|---|---|---|
|M1 POST /leads|A M K leads.write|Lead input + Idempotency-Key header -> {id,result:new/merged}. Single external entry for form server, portal and ads. Same service for staff. Reject changed payload under same key.|
|M1 GET /leads|A M R K leads.read|?project_id,source,stage,owner_id,q -> summaries, validate enums|
|M1 GET /leads/{id}|A M R K leads.read|-> detail, allowlist fields|
|M1 GET /leads/{id}/events|A M R|?type -> events, recorded submissions and history|
|M1 POST /imports/leads|A|multipart file + batch_id -> {new,merged,rejected,errors:[{row,code}]}, key per batch/row|
|M1 GET /exports/leads|A M|same filters as list -> CSV of all matching summaries plus lead input and unit_code, escape spreadsheet formulas|
|M2 GET /routing|A|-> {mode,pools,alert_seconds,replace_seconds}|
|M2 PUT /routing|A|{mode,pools:[{project_id?,rep_ids}],alert_seconds,replace_seconds} -> saved configuration, distinct active ordered reps and valid thresholds|
|M2 POST /leads/{id}/assignments|A M|{rep_id,reason,version} -> summary, reject same rep|
|M3 POST /leads/{id}/contacts|A M R K stages.write|{channel,note,reason,version} -> {first_contact,stage,version}, first timestamp immutable|
|M3 GET /notifications|A M R|?unread -> own {id,type,lead_id,sent,seen} rows|
|M3 PATCH /notifications/{id}|A M R|{seen:true} -> {id,seen}, recipient only|
|M4 GET /stages|A M R K stages.read|-> {stages,allowed_edges}|
|M4 POST /leads/{id}/stages|A M R K stages.write|{stage,reason,unit_code?,version} -> detail, contact and visit edges require corresponding actions|
|M4 GET /leads/{id}/stages|A M R K stages.read|-> transition rows {old,next,at,reason}|
|M4 POST /leads/{id}/tasks|A M R|{title,due} -> {id,state,due}, future due|
|M4 GET /tasks|A M R|?lead_id,state,due_before -> {id,lead_id,title,due,state} rows|
|M4 PATCH /tasks/{id}|A M R|{state:done} -> {id,state,closed}, open only|
|M5 POST /projects/{id}/slots|A|{start,end} -> {id,start,end}, future nonoverlap|
|M5 GET /projects/{id}/slots|A M R K visits.read|?from,to -> {id,start,end,available} rows, no other buyer details|
|M5 GET /visits|A M R K visits.read|?project_id,lead_id,from,to,state -> visits|
|M5 POST /visits|A M R K visits.write|{lead_id,slot_id,reason,version} -> visit, lock capacity|
|M5 PATCH /visits/{id}|A M R K visits.write|{state,reason,version} -> visit, done/no_show/cancelled with time checks|
|M6 POST /imports/spend|A|multipart file -> {inserted,unchanged,rejected,errors}, check source/date and decimal|
|M6 GET /reports/spend|A M|?from,to,source -> {rows:[{source,amount,leads,visits,bookings,cpl,cpv,cpb,coverage}]}|
|M7 GET /reports/funnel|A M R|?from,to,project_id,source,owner_id -> {by_stage,by_source,by_rep,avg_seconds,responded,unanswered}, scoped|
|M8 POST /sessions|public|{email,password} -> {user_id,role,csrf} + cookie, generic login failure|
|M8 DELETE /sessions/current|A M R|empty -> {signed_out:true}, invalidate|
|M8 GET /users|A M|?role,active -> {id,name,role,active} rows|
|M8 POST /users|A|{name,email,role,password} -> {id,role}, unique email, hash password|
|M8 PATCH /users/{id}|A|{active} -> {id,active}, protect last admin|
|Setup GET /projects|A M R|-> {id,name} rows|
|Setup POST /projects|A|{id,name} -> {id,name}, unique code|
|Setup POST /projects/{id}/units|A|{code} -> {id,code}, validate pattern|
|Setup GET /projects/{id}/units|A M R|?available -> {code,available} rows|
|Setup GET /channels|A M R|-> {campaign,source,sub_source} rows, seeded triples|
|Integration GET /credentials|A|-> {id,label,scopes,revoked} rows|
|Integration DELETE /credentials/{id}|A|empty -> {id,revoked}, revoke only|
|Integration GET /hooks|A|-> {id,url,enabled} rows, no secret parameters|
|Integration POST /hooks|A|{url,signing_ref} -> {id,enabled}, approved destination and known environment alias|
|Integration PATCH /hooks/{id}|A|{enabled} -> {id,enabled}|
|Integration GET /deliveries|A|?hook_id,state -> {event_id,state,attempt_count,last_status,next_try} rows|

CSV UTF-8 header matches lead input (email column may be blank) or source,date,amount with YYYY-MM-DD. Reject wrong headers before processing. Commit valid rows independently and report row numbers without contact values. For public intake use a server-side form adapter that holds its own restricted key and calls POST /leads. Return generic acknowledgement to the visitor.

## Outbound events

POST JSON to each enabled URL after commit. lead.created only on new, lead.assigned on every new owner, lead.stage_changed on actual transition, visit.booked on reservation and lead.booked on property booking. Emit both applicable stage and booking events. Include owner_id on assignment, old/new on stage changes, visit_id and start on reservation. Include canonical buyer phone only for authorized booking handoff. Example fictional payload:

```json
{"event_id":92,"type":"lead.booked","at":"2026-12-18T06:00:00Z","data":{"lead_id":17,"project_id":"P1","unit_code":"T1-0504","phone":"+919000000017"}}
```

Sign timestamp and raw body using HMAC-SHA256 with per-hook environment secret. Send event ID and signature in headers. Proposed 5s timeout, success any 2xx, retry network errors, 408, 429 and 5xx after 1, 5 and 30 minutes. Stop on other errors or exhaustion. Keep same event ID, record every attempt, expose failed state. Disable redirects. Use isolated mock receiver in tests.

Submission gate: replace planning shorthand with verified request and response examples for every route including CSV, errors and webhook before handoff.
