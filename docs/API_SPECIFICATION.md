# Attract CRM REST API

Partner clients use the [Module 9 integration contract](#module-9-integration-contract). The staff session requirements below apply to the browser API.

## Module 1 REST API

Base URL http://127.0.0.1:8001/api/v1. The public route accepts JSON without a workspace header. All other routes below require `X-Workspace: local`. Loopback binding, host allowlisting and browser origin checks limit development access. This header is not a secret or authentication. Do not expose the prototype. Module 8 also requires a session cookie on every internal route except login and a session-specific X-CSRF-Token on mutations after login. These requirements apply to all examples below. Partner credentials have no access to browser routes.

## Staff sessions

Example for a local PowerShell session after running scripts/staff.ps1. Use the same host for all calls.

```powershell
$base = 'http://127.0.0.1:8001/api/v1'
$headers = @{'X-Workspace'='local'}
$email = 'nandita.sharma.staff@example.com'
$staff = Get-Content -Raw .env.staff | ConvertFrom-Json
$body = @{email=$email; 'password'=$staff.$email} | ConvertTo-Json
$me = Invoke-RestMethod "$base/login" -Method Post -ContentType 'application/json' -Body $body -Headers $headers -SessionVariable crm
$headers['X-CSRF-Token'] = $me.csrf
Invoke-RestMethod "$base/session" -Headers $headers -WebSession $crm | Select-Object name,role,expires
Invoke-RestMethod "$base/tasks?day=2026-12-17&days=7&project_id=TIR-GHY" -Headers $headers -WebSession $crm
Invoke-RestMethod "$base/logout" -Method Post -Headers $headers -WebSession $crm
```

Login and session return id, name, email, role, expires and csrf. A missing or expired session returns 401. Workspace, CSRF and permission failures return 403. Out-of-scope buyer lookups return 404. Collections filter before counting. GET /reference is the administrator-only schema. Minimal liveness and readiness endpoints remain public for Docker.

Example fictional request to POST /public/enquiries or POST /leads

```json
{"name":"Priya Sharma","phone":"+919000000017","email":"priya.sharma@example.com","project_id":"TIR-GHY","campaign":"Imperial Launch","source":"Website","sub_source":"Project page","configuration":"3 BHK","budget":"1.50 crore","timeline":"Within 6 months","notes":"Interested in Windsor near schools."}
```

For public intake omit project and acquisition fields to use the above defaults. The form accepts campaign, source and sub_source query parameters matching the catalogue. Internal intake requires name, phone, project_id and all three acquisition fields. All other fields are optional strings. Examples below abbreviate records and use illustrative local IDs.

|Request|Example response and behavior|
|---|---|
|POST /public/enquiries with example|200 `{"result":"received"}` for new, merged and conflicting identities alike|
|POST /leads with example, optional UUID Idempotency-Key|201 `{"result":"new","id":481,"submission_id":501}` or 200 merged. A conflict returns 409 with null id. Validation returns 422 `{"result":"invalid","message":"..."}`.|
|GET /projects|[{"id":"TIR-GHY","name":"The Imperial Reserve, Guwahati"}]|
|GET /channels|[{"id":1,"campaign":"Imperial Launch","source":"Website","sub_source":"Project page"}, ...]|
|GET /leads?q=Priya&stage=new&page=1&limit=20|{"total":1,"items":[{"id":481,"name":"Priya Sharma","duplicates":1,...}]}. Latest first. Page starts at 1, limit 1-100. Search name and contact aliases. Filter original project_id, campaign, source and current stage.|
|GET /leads/481|{"id":481,"contacts":[{"kind":"phone","value":"+919000000017"},...],...} includes earliest contacts, latest qualification and timestamps|
|GET /leads/481/events|[{"origin":"web","result":"new","fields":{...},"received":"2026-12-16T17:23:50Z",...},...] in recorded order|
|GET /conflicts|[] or up to 100 unresolved submissions with fields, phone_match and email_match IDs|
|POST /conflicts/503/review with {"note":"Kept separate"}|{"result":"reviewed"}. Inspect both buyers first. Resubmit corrected details separately if appropriate.|
|GET /imports/leads/template|Header-only CSV using the example input keys|
|POST /imports/leads?batch_id=cc7b2649-e755-4330-a00b-f6bc5e339a47 with raw UTF-8 CSV bytes from demo.csv|{"total":5,"new":4,"merged":1,"invalid":0,"conflict":0,"errors":[]}. Each error includes row and result. First data record is row 2. Use a fresh UUID per intentional upload.|
|GET /exports/leads?source=Website|CSV with input columns plus id,stage,created,latest,duplicates. Same filters as list across all pages. Formula-sensitive values including +91 phones are prefixed with an apostrophe.|

## Implemented M2 endpoints

Use the same loopback API base and X-Workspace header as M1. These are internal routes. Only administrators configure routing. Transfers derive the actor from the session. No routing data appears on the public endpoint.

|Request|Result (illustrative IDs)|
|---|---|
|GET /representatives|[{"id":3,"name":"Vikram Malhotra","email":"vikram.malhotra.staff@example.com","active":true,"buyers":122}, ...] including inactive reps|
|GET /routing|{"mode":"round_robin","version":1,"global_ids":[3,4,5,6],"projects":{"TIR-GHY":[3,4,5,6]},"cursors":[{"project_id":null,"last_rep_id":4},...],"representatives":[...],"actors":[...],"unassigned":0}|
|PUT /routing|Submit full settings below. Returns the saved GET shape with incremented version. 409 on stale settings, 422 on duplicate or unknown reps or omitted projects. No cursor reset.|
|GET /leads?owner_id=3|List by owner. Use unassigned or review for exceptions. Same filtering applies to /exports/leads. List and detail add owner_id, owner, owner_active and version.|
|POST /leads/487/assignments|Body {"rep_id":3,"reason":"Buyer requested another representative","version":1}. Returns 201 {"id":492,"owner_id":3,"version":2}. Invalid reasons, actors and targets return 422. Stale ownership returns 409.|
|GET /leads/487/assignments|Chronological array, e.g. [{"id":487,"version":1,"lead_id":487,"previous_id":null,"rep_id":5,"method":"initial","actor_id":null,"mode":"round_robin","reason":"New buyer","assigned_at":"2026-12-16T17:41:56Z"},...]. Unknown buyer returns 404.|

PUT /routing example. Read current IDs and version before saving. Here Meera remains a project member but is inactive. Only Ishita receives new project enquiries.

```json
{"mode":"project","version":1,"active_ids":[3,4,5],"global_ids":[3,4,5,6],"projects":{"TIR-GHY":[4,6]}}
```

## Implemented M3 endpoints

Use the internal /api/v1 prefix and X-Workspace header. Inbox access follows role, recipient and ownership rules. Example payloads below use fictional local records.

|Method and path|Request and result|
|---|---|
|GET /timers|Returns {"alert_seconds":300,"replace_seconds":600}|
|PUT /timers|{"alert_seconds":30,"replace_seconds":60} returns the saved pair. Require integer seconds 0 < alert < replace <= 86400, otherwise 422. Applies to future leads.|
|POST /leads/499/contacts|{"channel":"Phone","note":"Confirmed interest in Windsor floor plans"} returns {"first_contact":"2026-12-16T17:53:23.663966Z","response_seconds":0.578942}. Phone, Email, WhatsApp or In person and nonblank note up to 500 characters. Repeated calls return the original result.|
|GET /leads?response=overdue|Also accepts unanswered, blocked, legacy and contacted. List and detail include deadlines, first contact, duration and escalation outcome. Same filter available on exports.|
|GET /notifications|{"unread":2,"items":[{"id":1,"buyer":"Amrita Sarma","lead_id":498,"representative":"Ishita Sen","reason":"First response deadline missed","kind":"alert","elapsed":31,"seen":null,"sent":"2026-12-16T17:53:54.780348Z"},...]}|
|PATCH /notifications/1?seen=true|No body. Returns id and seen timestamp. Use false to restore unread status.|

## Implemented M4 endpoints

Use the same local /api/v1 header convention. The session supplies the actor. Stage version and assignment version are independent. Example IDs and dates are illustrative. Use a future date with an explicit offset.

|Method and path|Request and response example|
|---|---|
|GET /stages|{"stages":["new","contacted","qualified","visit_booked","visit_done","booked","lost"]}|
|GET /leads?stage=new&limit=8&page=1|{"total":499,"items":[...]} includes stage_version. Supports q and owner_id.|
|POST /leads/500/contacts|{"channel":"Phone","note":"Confirmed Sovereign layout","stage_version":0} returns first_contact and response_seconds. The note or optional reason is validated for the Contacted transition.|
|POST /leads/500/stages|{"stage":"qualified","reason":"Buyer confirmed budget and timeline","stage_version":1} returns {"stage":"qualified","stage_version":2,"id":2}. Invalid or protected moves return 422. Stale open stages return 409.|
|GET /leads/500/stages|[{"previous":"new","stage":"contacted","actor_id":3,"actor":"Vikram Malhotra","reason":"Confirmed Sovereign layout","at":"2026-12-16T18:05:34Z","version":1},...]|
|POST /leads/500/tasks|{"title":"Discuss floor plan","description":"Review parking","due":"2026-12-19T11:00:00+05:30"} returns 201 {"id":1,"version":1,"state":"pending"}.|
|GET /tasks?view=today&page=1|{"counts":{"today":0,"upcoming":1,"overdue":0,"completed":0,"cancelled":0},"items":[]} with 30 per page. Use a count key as view.|
|GET /tasks?lead_id=500|Same envelope with all buyer tasks and history entries including action, at, due and owner.|
|PATCH /tasks/1|{"action":"rescheduled","version":1,"due":"2026-12-20T14:30:00+05:30"} returns {"id":1,"version":2,"state":"pending","closed_at":null}. Then {"action":"completed","version":2} closes with a timestamp. Use cancelled to cancel. Stale updates return 409.|

## Implemented M5 endpoints

Use /api/v1 with X-Workspace set to local. Substitute real returned IDs and a future date. Collection responses below are arrays. Times require an offset. Calendar days use IST.

|Request|Example or result|
|---|---|
|POST /projects/TIR-GHY/slots|{"starts":"2027-01-12T11:00:00+05:30","ends":"2027-01-12T11:45:00+05:30","capacity":2} returns the slot ID and times|
|GET /projects/TIR-GHY/slots?day=2027-01-12&days=7|One to seven days with capacity, enabled, reserved and available counts|
|PATCH /slots/4|{"capacity":2,"enabled":false} pauses new reservations|
|GET or PUT /visit-settings|{"reminder_seconds":900} accepts 1 to 86400 seconds|
|POST /visits|{"lead_id":502,"slot_id":4,"reason":"Buyer confirmed a morning tour","notes":"Show Windsor","prior_id":3} returns id, state and reminder_due. Omit prior_id for an initial reservation.|
|GET /visits?project_id=TIR-GHY&lead_id=502|Optional filters. Rows include appointment, representative, reminder and history.|
|PATCH /visits/4|{"state":"completed","reason":"Buyer toured the model flat"} also accepts no_show or cancelled with a reason|
|GET /projects/TIR-GHY/units|Rows include code, tower, configuration, status, lead_id and allocated_at|
|POST /leads/502/booking|{"unit_code":"T1-0902","stage_version":7,"reason":"Buyer selected the ninth floor"} uses the current lead version and returns stage, unit_code and allocated_at|

Invalid inputs return 422. Capacity, duplicate reservations, unavailable units and stale version conflicts can return 409. Reload before retrying. The reservation and Booked transition supply stable IDs for the Module 9 outbox.

## Historical contract proposal

The implemented sections and Module 9 examples supersede the proposed paths and authentication below.

The remainder describes planned interfaces. The implemented M1 through M4 contract above takes precedence, including raw CSV uploads, local access and page numbers.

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
|M6 GET /reports/spend|A M|?from,to,source -> {rows:[{source,amount,leads,enquiries,visits,bookings,cpl,cpv,cpb,coverage}]}|
|M7 GET /reports/funnel|A M R|?from,to,project_id,source,owner_id -> {by_stage,by_source,by_rep,avg_seconds,responded,unanswered}, scoped|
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
{"event_id":92,"type":"lead.booked","at":"2026-12-18T06:00:00Z","data":{"lead_id":17,"project_id":"TIR-GHY","unit_code":"T1-0504","phone":"+919000000017"}}
```

Sign timestamp and raw body using HMAC-SHA256 with per-hook environment secret. Send event ID and signature in headers. Use a 5s socket timeout, success any 2xx, retry network errors, 408, 429 and 5xx after 1, 5 and 30 minutes. Stop on other errors or exhaustion. Keep same event ID, record every attempt, expose failed state. Disable redirects. Use isolated mock receiver in tests.

See the implemented endpoints below for current request and response examples.

## Implemented Marketing API

Use /api/v1 and X-Workspace local. GET /templates/spend downloads the header. POST /imports/spend takes raw UTF-8 CSV like the existing lead importer, up to 2 MiB and 10,000 rows. Example file follows.

    source,date,amount
    Website,2026-12-01,600.00

Valid daily totals insert once. Matching replays count as unchanged. Different amounts for the same key are rejected without overwriting. Inspect inserted, unchanged, rejected and errors with row numbers. GET /reports/spend?from=2026-12-01&to=2026-12-31&source=Website returns totals, source rows and daily history. Coverage counts recorded source days. Leads are unique buyers grouped by their first acquisition source and cohort creation date. Enquiries count every submission within the selected IST dates by its submission source, including merged returns and unresolved conflicts. Partial costs include only recorded INR divided by all qualifying cohort buyers. Missing spend and undefined rates return null.

## Implemented Overview API

GET /api/v1/reports/funnel?from=2026-12-01&to=2026-12-31&source=Website uses X-Workspace local. Optional owner_id filters current ownership (0 for unassigned). The response contains as_of, sources, owners, buyer names keyed by ID, total, by_source and by_rep. Each group includes reached and current arrays of buyer IDs by stage, conversion fractions, avg_seconds, responded and unanswered. Empty rates are null. Both reports use one repeatable-read snapshot per request. Enforce authenticated scope before exposing these reports beyond local development.

## Module 9 integration contract

Base URL `http://127.0.0.1:8001/api/v1/external`. Send `X-API-Key` with every call and `Content-Type: application/json` with bodies. Use server-to-server requests. A staff session grants no external permissions. Keys require an active administrator issuer and apply across the business for their selected operations. The issuer is the delegated actor. Business events generated under a key include its numeric key_id. A revoked or invalid key returns 401, insufficient scope returns 403, missing objects can return 404, conflicts 409 and invalid input 422. Example error body is `{"detail":"Missing scope: leads.read"}`.

These illustrative requests use fictional IDs. Replace dates, IDs and versions with actual values. Responses show selected fields. The following PowerShell example assumes a key supplied privately in the process environment.

```powershell
$base = 'http://127.0.0.1:8001/api/v1/external'
$headers = @{'X-API-Key'=$env:ATTRACT_PARTNER_KEY}
Invoke-RestMethod "$base/leads?limit=5" -Headers $headers
```

|Request and required scope|Example JSON input or filters|Example response|
|---|---|---|
|POST /leads Â· leads.write|{"name":"Priya Sharma","phone":"90000 00017","email":"priya.sharma@example.com","project_id":"TIR-GHY","campaign":"Imperial Launch","source":"Website","sub_source":"Project page"}|201 {"result":"new","id":17,"submission_id":31}|
|GET /leads Â· leads.read|?project_id=TIR-GHY&source=Website&page=1&limit=25|200 {"total":1,"items":[{"id":17,"project_id":"TIR-GHY","name":"Priya Sharma","stage":"new","stage_version":0}]}|
|GET /leads/17 Â· leads.read|No body|200 {"id":17,"phone":"+919000000017","owner_id":3,"stage":"new","stage_version":0,"unit_code":null,"alert_due":"2027-01-10T04:05:00Z","replace_due":"2027-01-10T04:10:00Z"}|
|POST /leads/17/contacts Â· stages.write|{"channel":"Phone","note":"Discussed Windsor floor plans","stage_version":0}|200 {"first_contact":"2027-01-10T04:01:00Z","response_seconds":60}|
|POST /leads/17/stages Â· stages.write|{"stage":"qualified","reason":"Budget and timeline confirmed","stage_version":1}|200 {"id":42,"stage":"qualified","stage_version":2}|
|GET /leads/17/stages Â· stages.read|No body|200 [{"previous":"new","stage":"contacted","version":1,"reason":"Discussed Windsor floor plans","actor_id":1,"at":"2027-01-10T04:01:00Z"},{"previous":"contacted","stage":"qualified","version":2,"reason":"Budget and timeline confirmed"}]|
|GET /projects/TIR-GHY/slots Â· visits.read|?day=2027-01-12&days=1|200 [{"id":4,"starts":"2027-01-12T05:30:00Z","ends":"2027-01-12T06:00:00Z","capacity":1,"enabled":true,"reserved":0,"available":1}]|
|POST /visits Â· visits.write|{"lead_id":17,"slot_id":4,"reason":"Buyer confirmed morning tour","notes":"Show Windsor"}|201 {"id":8,"state":"confirmed","reminder_due":"2027-01-12T05:15:00Z"}|
|GET /visits Â· visits.read|?lead_id=17&project_id=TIR-GHY|200 [{"id":8,"slot_id":4,"lead_id":17,"state":"confirmed","buyer":"Priya Sharma","reminder_state":"pending"}]|
|PATCH /visits/8 Â· visits.write|{"state":"completed","reason":"Buyer toured the Windsor model flat"}|200 {"id":8,"state":"completed"}|
|POST /leads/17/booking Â· bookings.write|{"unit_code":"T1-0504","stage_version":4,"reason":"Buyer selected Windsor fifth floor"}|200 {"stage":"booked","unit_code":"T1-0504","allocated_at":"2027-01-12T06:30:00Z"}|

POST /leads requires a UUID Idempotency-Key header. Reuse it only for an identical normalized submission under that key. A changed payload is rejected. A new request for the same identity returns 200 with result merged and preserves ownership and deadlines. A split identity returns 409. The lead list accepts the same filters as the staff list with a limit of 1â€“100. Dates for slots cover one to seven days in IST. Visit details include notes and history. To reschedule, POST /visits with a different slot and prior_id. PATCH also accepts cancelled or no_show with a reason. Attendance and allocation rules are the same as the UI. Use the dedicated visit and booking actions for protected stages. A free unit from the correct project and a completed visit are required.

### Administrator API

These routes use the staff session and CSRF conventions above, under /api/v1/integrations. Key material appears only once in the creation response. Database storage uses SHA-256 digests of randomly generated 256-bit credentials.

|Request|Example input|Example response (abridged)|
|---|---|---|
|GET /integrations|No body|200 {"keys":[],"hooks":[],"targets":["http://receiver:8099/events"],"deliveries":[],"scopes":["leads.read"],"events":["lead.created"]}|
|POST /integrations/keys|{"label":"Imperial portal","scopes":["leads.read","leads.write"]}|201 {"id":3,"key":"<one-time value>"}|
|POST /integrations/keys/3/revoke|{}|200 {"revoked":true}|
|PUT /integrations/hooks|{"url":"http://receiver:8099/events","events":["lead.created","lead.assigned"],"enabled":true}|200 {"id":1,"enabled":true}|
|POST /integrations/hooks/1/test|{}|202 {"event_id":92}|

### Delivery contract

Each matching subscription receives JSON via POST after commit. The test action queues only for the selected hook. Example bodies follow, one per line.

```jsonl
{"event_id":81,"type":"lead.created","at":"2027-01-10T04:00:00+00:00","data":{"lead_id":17,"project_id":"TIR-GHY","key_id":3}}
{"event_id":82,"type":"lead.assigned","at":"2027-01-10T04:00:00+00:00","data":{"lead_id":17,"project_id":"TIR-GHY","assignment_id":38,"owner_id":3,"key_id":3}}
{"event_id":83,"type":"lead.stage_changed","at":"2027-01-10T04:01:00+00:00","data":{"lead_id":17,"project_id":"TIR-GHY","transition_id":41,"previous":"new","stage":"contacted"}}
{"event_id":86,"type":"visit.booked","at":"2027-01-10T04:10:00+00:00","data":{"lead_id":17,"project_id":"TIR-GHY","visit_id":8,"slot_id":4,"start":"2027-01-12T05:30:00+00:00"}}
{"event_id":89,"type":"lead.booked","at":"2027-01-12T06:30:00+00:00","data":{"lead_id":17,"project_id":"TIR-GHY","transition_id":45,"phone":"+919000000017","unit_code":"T1-0504"}}
{"event_id":92,"type":"test","at":"2027-01-12T06:45:00+00:00","data":{"project_id":"TIR-GHY"}}
```

Verify X-Signature as sha256= plus the hexadecimal HMAC-SHA256 over X-Timestamp (Unix seconds), a literal dot and the exact raw body, using the destination secret. Check timestamp freshness and compare in constant time. X-Event-ID matches the signed body. Deduplicate event_id per sending installation. At-least-once delivery allows repeats after ambiguous network failures. Ordering is not guaranteed. Return 2xx after durable acceptance. Network failures, 408, 429 and 5xx retry after 60, 300 and 1800 seconds, with four attempts maximum. Other statuses including redirects fail immediately. A worker restart reclaims an unfinished attempt after 45 seconds, marking its outcome unknown. Disabled or deselected pending jobs are cancelled at claim time. Already in-flight requests can finish. No automatic historical replay.
## Module 10-A Pulse APIs

All paths below are under `/api/v1`, require the existing authenticated session and role scope, and require the usual workspace and CSRF headers for writes. Actors are session-derived.

|Method and path|Example request|Purpose|
|---|---|---|
|GET `/pulse?limit=50&offset=0&q=Arjun`|No body|Role-scoped, searchable and paginated recommendations, threshold, estimated expenditure at risk and recorded recovery visit outcomes.|
|GET `/pulse/buyers?q=Arjun`|No body|Searchable page of buyer options, filtered by ownership before returning results.
|GET `/pulse/timeline/42`|No body|Chronological events and elapsed intervals for an authorized buyer.|
|POST `/pulse/interactions/42`|`{"kind":"Phone call","note":"Discussed the Windsor floor plan"}`|Record authenticated activity. Does not alter first-response time.|
|PUT `/pulse/recommendations/unanswered:42`|`{"status":"resolved","note":"Spoke with the buyer and recorded the response"}`|Update open/resolved/dismissed state and append a resolution event.|
|PUT `/pulse/settings`|`{"stalled_days":7}`|Administrator sets a 1â€“365 day stall threshold.|
|GET `/pulse/objections`|No body|Scoped objections and resolution history.|
|GET `/pulse/objections/analytics`|No body|Total and unique buyer counts grouped by category, source, project, stage and representative.|
|POST `/pulse/objections/42`|`{"category":"Financing","note":"Buyer requested a longer payment schedule"}`|Record an objection with authenticated actor.|
|PATCH `/pulse/objections/1`|`{"resolution":"Explained the available instalment options"}`|Resolve an open objection and retain event history.|
|GET `/pulse/audit`|No body|Recorded bottleneck measures, periods, thresholds, sample sizes and findings.|
|POST `/pulse/recover/42`|`{"visit_id":8,"due":"2027-01-12T10:00:00+05:30","description":"Agree a new visit date with the buyer"}`|Create one task for the specified recorded no-show. Repeated creation returns 409.|
|POST `/pulse/recover/42/reschedule`|`{"visit_id":8,"slot_id":9,"reason":"Buyer requested a Saturday visit","notes":"Windsor tour"}`|Reschedule through existing visit rules for project, capacity, stage and ownership.|

Example recommendation excerpt: `{"key":"unanswered:42","capability":"Guard","priority":1,"buyer":"Arjun Mehta","reason":"No first response is recorded","status":"open","resolution_history":[]}`. Missing cohort cost returns `amount: null` with an explanation. Objection analytics distinguishes `total_objections` from `unique_buyers`. Empty audit denominators are null/N/A. Recovery conversion is completed replacement visits linked to a no-show ÷ all eligible recorded no-show visits. The API separately reports rescheduled visits and recovery task completion; these are distinct recorded outcomes. See `PULSE_INNOVATIONS.md` for formulas and limitations.

## Optional Pulse AI endpoints (10-B/C)

These routes use the authenticated browser session and CSRF protections. Administrators alone can read/change global AI settings, provider status and usage. Employees can read/change only their own preference. `POST /api/v1/pulse/ai/assist` supports `trace`, `guard`, `recover`, `insight`, `audit` and `ask`. The four buyer-specific capabilities require an accessible `lead_id`; Ask requires a question. Audit accepts an optional question.

Example request:

```http
POST /api/v1/pulse/ai/assist
X-Workspace: local
X-CSRF-Token: <session token>
Content-Type: application/json

{"capability":"trace","lead_id":503}
```

Example response:

```json
{"available":true,"cached":false,"result":{"summary":"A recorded enquiry is available for review.","findings":[{"statement":"Review the latest recorded response.","evidence_ids":["event:0"]}],"evidence_ids":["event:0"],"draft":null,"objection_category":null,"buyer_quote":null,"limitations":[]},"usage":{"latency_ms":1200,"prompt_tokens":90,"completion_tokens":25,"recorded_provider_cost_inr":0}}
```

`GET/PUT /api/v1/pulse/ai/settings`, `GET /api/v1/pulse/ai/status` and `GET /api/v1/pulse/ai/usage` are administrator-only. `GET/PUT /api/v1/pulse/ai/preference` apply to the current employee; example body: `{"enabled":false}`. Disabled/no-evidence responses use `available:false` and a state such as `disabled`, `capability_disabled`, `employee_disabled` or `insufficient_data`. Provider failures return 503 without raw model output. Configuration accepts only credential-free local Ollama hosts on port 11434. Local provider charges are zero; tokens, latency and direct fees are reported only when actually recorded.
