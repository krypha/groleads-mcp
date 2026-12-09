# Magileads MCP

A [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server that exposes
**Magileads** as tools for AI agents — Google Maps targeting, contact lists, campaign
audit, PRM (pipeline), email templates, data queries, and 250 explicitly authorized
Magileads business API operations. Administrative/secret endpoints, DELETE and PATCH
are not exposed.

Turn a plain query — *"dentists in Lyon"* — into a filled Magileads contact list, audit a
prospecting campaign, or read the whole account. **No LinkedIn account** is needed.
It **runs on [Bun](https://bun.sh)** and is **model-agnostic**: it
works with any MCP-capable agent (Nous Research **Hermes**, Claude Desktop/Code, Cursor, …),
whatever LLM powers it (Claude, GPT, Ollama, OpenRouter, …). The HTTP transport
supports OAuth 2.1, per-client Magileads API keys, or both; the local stdio
transport uses Magileads environment credentials.

---

## Contents

- [Tools](#tools)
- [Copying and sharing](#copying-sharing-and-account-wide-contact-filters)
- [Variable fallback values](#account-variable-fallback-values)
- [Folders](#contact-list-and-message-template-folders)
- [How targeting works](#how-targeting-works)
- [Transports](#transports)
- [Private OAuth account switching](#oauth-account-switching-private-integrations)
- [Configuration](#configuration)
- [Run locally](#run-locally)
- [Deploy with Docker / Dokploy](#deploy-with-docker--dokploy)
- [ChatGPT cloud and public plugin](#chatgpt-cloud-and-public-plugin)
- [Connect to a Hermes Agent](#connect-to-a-hermes-agent)
- [Project structure](#project-structure)
- [Development](#development)
- [Troubleshooting](#troubleshooting)

---

## Tools

Tool display titles are brand-neutral, including account switching, so reseller
domains do not announce a Magileads-branded account action. After deploying a title
change, refresh the client's tool catalogue to replace cached labels.
Initialization and every tool description also instruct the assistant to use
neutral wording ("your account", "the platform administrator"), or an explicitly
known reseller brand. Technical server/tool names must not be used to infer a
vendor name in replies. Empty/self-only switch lists are reported as no other
authorized target, without asserting that missing delegation is the sole cause.

| Tool | Input | Output |
| --- | --- | --- |
| `generate_maps_search_urls` | `search` (string), `locations?` (string[]), `max_links?` (1–40, default 20) | `{ count, urls[] }` — Google Maps search URLs |
| `extract_maps_search` | `google_maps_search_urls` (1–10), `max_results?` (1–200, default 100), `contact_list_name?` **or** `contact_list_id?`, `confirm?` | local preview; `confirm:true` starts extraction |
| `run_google_maps_targeting` | `search`, `locations?`, `contact_list_name`, `max_links?`, `max_results?`, `confirm?` | local plan; `confirm:true` generates **+** extracts |
| `list_contact_lists` | `name?` (filter), `limit?` (1–200, default 25) | `{ total, lists[] }` |
| `get_contact_list_status` | `contact_list_id` | `{ id, name, contacts, emails, companies, jobs[] }` |
| `list_contact_fields` | `contact_list_id` | `{ fields[] }` — each `{ data_field_id, identifier, label, type, readonly, can_edit_value }` |
| `add_contact_to_list` | `contact_list_id`, `properties:[{field,value}]`, `confirm?` | imports one contact — **dry-run until `confirm:true`** |
| `import_contacts_to_list` | `contact_list_id`, `contacts:[{email,first_name,…}]` (1–500), `confirm?` | imports a JSON batch in one upload — **dry-run until `confirm:true`** |
| `create_email_model` | `name`, `subject`, `text?`, `html?`, `folder_id?`, `tags_ids?`, `confirm?` | saves a template without sending — **local dry-run until `confirm:true`** |
| `list_folders` | `folder_type` (`ContactList` or `Model`), `search?`, `page?`, `per_page?` | folders of the requested type, with hierarchy and counts (API key or stdio) |
| `get_folder` | `folder_id`, `folder_type`, `page?`, `per_page?` | folder metadata and compact, paged item IDs/names/types (API key or stdio) |
| `create_folder` | `folder_type`, `name`, `parent_id?`, `confirm?` | creates a folder and returns `folder_id` after confirmation (API key or stdio) |
| `update_folder` | `folder_id`, `folder_type`, `name?`, `parent_id?`, `confirm?` | renames or changes parent after confirmation (API key or stdio) |
| `list_email_signatures` | `search?`, `page?`, `per_page?` | accessible signature names and IDs (API key or stdio) |
| `get_email_signature` | `email_signature_id` | signature text, HTML and editor design (API key or stdio) |
| `create_email_signature` | `name`, `text?`, `html?`, `json_template?`, `is_template?`, `confirm?` | saves a signature after confirmation (API key or stdio) |
| `update_email_signature` | `email_signature_id`, fields to change, `confirm?` | applies a partial update after confirmation (API key or stdio) |
| `get_variable_replacements` | `search?`, `page?`, `per_page?` (1–50) | account fallback values, field labels/identifiers/placeholders; no list ID needed |
| `set_variable_replacements` | `replacements:[{field,replacement}]` (1–50), `confirm?` | merges selected fallbacks into the active account preferences; **local dry-run until `confirm:true`** |
| `list_copyable_resources` | `resource_type`, `search?`, `page?`, `per_page?` | compact IDs/names, complete-list filtering and paging |
| `copy_resources_to_user` | `resource_type`, `resource_ids` (1–50), `target_user_id`, `with_models?`, `confirm?` | sequential copies; reports accepted, uncertain and unattempted IDs |
| `share_resource` | `resource_type`, `resource_id`, `target_type`, `target_ids`, `action?`, `allow_write?`, `allow_delete?`, `confirm?` | grants/revokes explicit access while preserving other sharing rules |
| `share_prm_contacts` | `contact_ids`, `target_type`, `target_ids`, `allow_write?`, `allow_delete?`, `confirm?` | creates a PRM sharing; read-only rights by default |
| `query_all_contacts` | `criteria?`, `match?`, `target?`, `page?`, `per_page?` | filters across all account lists; counts, sample and selection fingerprint |
| `copy_contacts_across_lists` | same criteria, `destination_list_id`, `confirm_count`, `selection_fingerprint`, `copy_entire_account?`, `confirm?` | recounts then copies the global selection once into an existing list |
| `preview_contact_selection` | `contact_list_id`, `criteria[]`, `match?`, `target?` | `{ list_name, matched_count, total_count, selected, not_selected }` — **read-only** |
| `list_campaigns` | `name?` (filter), `limit?` (1–100, default 50) | `{ campaigns[] }` — each `{ id, name, status, start_date, scenario_id }` |
| `get_campaign` | `campaign_id` | `{ id, name, status, channels[], scenario_id, target_lists:[{id,name,count}], total_contacts }` |
| `get_scenario` | `scenario_id` | `{ steps[] }` — each step with full `subject`/`body` (not truncated) |
| `get_campaign_statistics` | `campaign_id` | `{ aggregate, email, linkedin, by_action_type, per_step[] }` |
| `get_account_overview` | *(none)* | `{ id, name, email, level, subscription{…}, teams, organizations }` |
| `list_linkedin_accounts` | *(none)* | `{ count, valid, checkpoint, accounts[] }` |
| `search_contact_lists` | `name?`, `sort?` (contacts\|emails\|linkedin\|companies\|recent\|name), `per_page?` (1–200, default 25), `page?` | `{ total_lists, total_contacts, lists[] }` — ranks across ALL lists |
| `get_contact_list` | `contact_list_id` | `{ counts{…}, list_type, jobs[], in_progress }` |
| `query_contacts` | `contact_list_id`, `filter?`, `sort?`, `per_page?` (1–50), `page?` | `{ total, contacts[] }` — resolved field names, capped at 50 |
| `search_contacts` | `contact_list_id`, `query`, `per_page?` (1–50), `page?` | `{ total, contacts[] }` — resolved field names, capped at 50 |
| `list_prm_statuses` | *(none)* | `{ statuses[] }` — default + custom pipeline statuses |
| `query_prm_contacts` | `column?` (v5 label/key), `status?`, `only_positive?`, `search?`, `options?`, `per_page?` (1–50), `page?` | `{ total, contacts[], column?, applied_filter? }` — capped at 50 |
| `get_prm_contact` | `contact_id` | `{ status, scoring, programmations[], calls[], history[] }` |
| `get_prm_contact_replies` | `contact_id`, `reply_id?`, `page?`, `per_page?` (1–10), `body_offset?`, `body_limit?` | received replies from full history, newest first; default latest reply; explicit body continuation |
| `list_prm_nurturings` | *(none)* | `{ nurturings[] }` |
| `list_api_endpoints` | `search?`, `method?`, `reads_only?`, `writes_only?`, `limit?` | `{ endpoints[] }` — authorized business endpoints and explicit scopes |
| `magileads_get` | `path`, `query?` | raw JSON — GET any indexed endpoint (read-only) |
| `magileads_request` | `method`, `path`, `query?`, `body?`, `confirm?` | authorized GET/POST/PUT — reads execute; **all writes dry-run until `confirm:true`**, including GET writes |

## Contact-list and message-template folders

Four dedicated tools manage folders using the same types as front v5: `ContactList`
for list folders, `Model` for message-template folders, including email. `Model`
folders can contain several channels; `get_folder` returns each item's `model_type`.
Folder contents are compact summaries; read/edit a model through its dedicated tools
or business endpoint. Creation of a folder does not move an existing list/model into it.
The existing list/model updates accept `folder_id` for filing resources.

`list_folders` filters the complete API list by exact type before searching and paging;
untyped folders do not appear in both sections. `create_folder` requires an explicit
name and type; duplicate names are allowed. Optional `parent_id` must identify an
accessible root folder of the same type. `update_folder` applies only supplied fields:
`name` renames it, `parent_id:null` moves it to the root (the API receives `0`).
The API does not support sub-subfolders. No folder deletion tool is exposed.

Writes preview locally until `confirm:true`, validate the relevant folders, and execute
once without an automatic retry. Reads are paged/capped to avoid returning large HTML
templates from a folder profile.

**Available with API keys or local stdio credentials, in both tool profiles.** These
four API routes are absent from the supplied OAuth business contract, so the tools
are hidden/refused on OAuth connections until backend authorization is deployed.
No fallback to another account or credential is used. See the exact routes/scopes
and MCP follow-up in [the backend handoff](docs/folders-oauth-api-contract.md).

## Copying, sharing and account-wide contact filters

Version 0.14.0 adds six dedicated tools, available in both `full` and `public` profiles.
All reuse the authorized business routes. Version 0.15.0 separately adds one
field-restricted profile operation, bringing the contract to **250 operations**.
Mutations return a local preview until `confirm:true`.
Private HTTP OAuth additionally requires the current `account_revision`, as for other writes.

Use `list_copyable_resources` to choose IDs, then `copy_resources_to_user` to copy
contact lists, email/LinkedIn invitation/LinkedIn message/SMS/SMV models or workflows.
For "all models", iterate resource types and every `next_page`; submit explicit
batches of at most 50 distinct IDs. Workflow copies include their models by default.
A workflow is a scenario template: copying it does not clone or schedule a campaign
programmation. Copies stop on the first error and retain completed IDs, including
when a later item returns 401. Never replay completed or uncertain copies blindly.
Creation still does not require a duplicate search.

`share_resource` supports these resource types plus `data_field`. Destinations are
`user`, `team` or `organization`, using explicit IDs. `get_account_overview` now
includes own team/organization IDs; it is not a global user directory. In private
OAuth, `list_switchable_accounts` can help identify authorized users.
Default grants are read-only. Existing stronger permissions and other destinations
are preserved; hidden/incomplete ACLs are refused. `action:"revoke"` removes only the
selected explicit grants, so inherited group access may remain. `share_prm_contacts`
creates a sharing for explicit PRM contact IDs. SMV sharing changes metadata only;
audio upload/replacement is outside this tool.

For a global contact copy, first call `query_all_contacts` with readable criteria,
e.g. `[{"field":"company","op":"contains","value":"Example"}]`. It searches
**all lists of the active account**, returns complete counts and a capped sample.
Then call `copy_contacts_across_lists` with the same criteria and its `selected` as
`confirm_count`, plus its `selection_fingerprint`. On confirmation the server checks
the account, resolved filter and live counts before one copy request. Empty criteria
also require `copy_entire_account:true`. With `target:"all_except_matching"`, the
count/copy concern the complement, but the displayed sample still shows filter matches.
No contacts are deleted.

The API does not yet provide atomic ACL updates or a frozen selection token: concurrent
ACL/contact edits can still race with execution. Additional resource families and the
backend work needed are documented in [the integration contract](docs/resource-copy-sharing-contract.md).

The opt-in live recipe uses the **local stdio MCP** and real API, not hosted OAuth:

```bash
# Set MAGILEADS_API_KEY or MAGILEADS_EMAIL + MAGILEADS_PASSWORD securely first.
MAGILEADS_TEST_ACCOUNT_ID=777 bun run scripts/check-resource-operations.ts
# On authorized demo accounts only, additionally set:
# MAGILEADS_TEST_TARGET_USER_ID=4192 MAGILEADS_TEST_ALLOW_WRITES=true
```

Write mode creates labelled QA models/lists and synthetic contacts, shares/revokes and
copies them, without sending messages or scheduling campaigns. Fixtures remain labelled
because DELETE is intentionally outside the MCP contract. Re-running creates new fixtures.
Global copying is asynchronous: use the returned `next_check` to poll the destination
Copy job until `Completed`. The recipe reports pending work with exit code 2 and does
not repeat the copy. Set `MAGILEADS_TEST_VERIFY_DESTINATION_ID` to an existing QA
destination to verify it later in read-only mode.

## Email signatures

The four signature tools use the caller's API key in HTTP mode or the configured
credentials in stdio. List signatures to find an ID and read the signature before
editing part of its content. Creation and updates have a local preview and require
`confirm:true`. Updates send the selected fields. Text, HTML and visual editor
design can be edited separately. For a change that applies to both mail formats,
provide the updated text and HTML.

To make the tools available to OAuth clients, the API needs to add
`GET /email-signatures` and `GET /email-signatures/{id}` to `mcp:read`, plus
`POST /email-signatures` and `PUT /email-signatures/{id}` to `mcp:write`.
The MCP can then enable these four routes in its OAuth catalogue.

## Account variable fallback values

Version 0.15.0 adds `get_variable_replacements` and `set_variable_replacements`
to both private and public tool profiles. These configure the account's variable
fallbacks used when a contact value is absent. They do not fill contact properties,
alter field definitions, or send messages.

Example: call `get_variable_replacements` with `{"search":"Civilité"}`, then:

```json
{
  "replacements": [{"field":"Civilité","replacement":"Mr/Mme"}],
  "confirm": true
}
```

Use this with `set_variable_replacements`; add the current `account_revision` for
private HTTP OAuth confirmed writes. Fields resolve by unambiguous label (case/
accent insensitive), identifier (`civility`), exact placeholder (`%civility%`) or
numeric ID as a string. An empty replacement removes only that field's fallback.
Unknown/ambiguous fields and duplicate resolved IDs are refused.

The API setting is **`user_profile.datafields_replacement`**, updated through
`PUT /users/me`. It is a complete configuration: the tool reads and preserves
unrelated saved replacements before merging selected changes. `[]` clears the
configuration under the November API contract. If a remaining saved field is no
longer readable, the tool refuses the write rather than silently deleting it;
an explicitly named stale ID can be cleared. Identical updates send no PUT.
The merged JSON must fit the API's **65535-byte UTF-8 limit**. Reads are paged;
long replacement values have an explicit preview flag, while writes always use
the complete saved configuration. Concurrent edits are not locked atomically.

Both tools require `mcp:read`; the setter additionally requests `mcp:write` in its
Token Exchange. The generic passthrough also exposes `PUT /users/me`, but accepts
**only** `{datafields_replacement:[{datafield_id,replacement}]}` and no query
parameters, on all authentication modes. Other profile settings remain unavailable.
Generic writes replace the whole array, so prefer the dedicated setter to merge
selected changes. No uncertain update is automatically retried.

Live recipe: securely configure stdio credentials and
`MAGILEADS_TEST_EXPECTED_USER_ID`, then run
`bun run scripts/check-variable-replacements.ts`. Read-only by default;
`--allow-update` opts into temporary demo-account updates followed by exact
restoration. It tests the local stdio MCP and real API, not deployed HTTP OAuth.

## How targeting works

1. **Generate** search URLs from a query (+ optional locations). ⚠️ This calls a
   location-aware endpoint and can take **~30–60 s** — that's normal.
2. **Preview, then confirm** extraction from up to 10 URLs into a contact list.
   `extract_maps_search` and `run_google_maps_targeting` now require `confirm:true`
   to execute; callers upgrading from earlier releases must add this approval.
   Without it, neither tool makes an API call or consumes credits. Extraction is
   **asynchronous**: the tool returns a `contact_list_id` immediately, then the
   extraction runs in the background.
3. **Poll** `get_contact_list_status` until the extraction job reads `completed`.
   Only then are the counts final. Never assume "done" from the extract call alone.

`run_google_maps_targeting` combines steps 1 + 2 for convenience.

## Manipulating contacts in a list

`list_contact_fields` returns the available fields (`identifier` such as `email`,
`company`, or `first_name`, plus `data_field_id`, `label`, and `type`). Use those readable
identifiers in both contact imports and filters.

Each field also exposes `readonly` and `can_edit_value` (null if the API omits the
metadata). A field with `readonly:true`, such as computed email status, remains
filterable but cannot be manually imported or edited. Dedicated single/batch imports
and generic contact-property/bulk-set writes reject these fields before sending a
mutation. Field-definition sharing rights do not override this restriction. Generic
writes that set contact properties require both `mcp:read` (to check `/data-fields`)
and `mcp:write`; status-only PRM updates still need only `mcp:write`.

`add_contact_to_list` resolves each `{ field, value }` property to the exact Magileads
body `{ properties:[{ data_field_id, value }] }` after confirmation, then calls
`POST /contact-lists/{contact_list_id}/contact`. It returns a dry run by default; pass
`confirm:true` to import. The local preview lists the properties to resolve; account
field definitions and list access are checked only after confirmation, before any
import. The API can report `contacts_updated` when an existing contact
is matched.

For bulk imports, use `import_contacts_to_list` with JSON objects keyed by field
identifier or numeric ID. Values are nonempty strings. Omit missing properties.

```json
{
  "contact_list_id": 42,
  "contacts": [
    {"email": "sam@example.com", "first_name": "Sam"},
    {"email": "alex@example.com", "first_name": "Alex"}
  ]
}
```

Confirm the preview with `confirm:true` and, for private HTTP OAuth, the current
`account_revision`. The tool validates the destination and resolves all field IDs
before uploading one in-memory JSON file to `POST /contact-lists/{id}/contacts`.
Each batch is limited to 500 contacts and 1 MiB, including the generated file.
Submit larger imports in successive batches. The API may update matching contacts.
After an upload error such as a 503, verify the destination before retrying because
some rows may already have been imported.

`preview_contact_selection` is read-only. It counts a filtered segment and returns
`matched_count`, `total_count`, `selected`, and `not_selected`.

**Criteria** are `{ field, op, value? }` objects:

| `op` (aliases) | Meaning |
| --- | --- |
| `contains` / `not_contains` | substring match |
| `equals` / `not_equals` | exact match |
| `starts_with` / `ends_with` | prefix / suffix |
| `greater_than` (`gt`) / `greater_or_equal` / `less_than` (`lt`) / `less_or_equal` | numeric compare |
| `has_value` (`does_exist`) / `is_empty` (`does_not_exist`) | existence — **no `value` needed** |

- **`match`**: `all` (AND, default) or `any` (OR) across the criteria.
- **`target`**: `matching` (default — select the contacts that match) or
  `all_except_matching` (select everyone who does **not** match).

```
list_contact_fields → add_contact_to_list (dry run) → add_contact_to_list(confirm = true)
```

No HTTP `DELETE` operation is present in the generated endpoint index or accepted by a
tool.

## Auditing a prospecting campaign

Four **read-only** tools expose everything an agent needs to audit a campaign. They return
**raw, complete** data — the analysis is the agent's job, not the server's; nothing is
summarized or truncated.

In Magileads terms: a **campaign** is a *programmation*, and a **scenario** is the
*workflow* (step template) it runs.

1. `list_campaigns` — find campaigns (by `name` substring). Each has a `scenario_id`.
2. `get_campaign` — a campaign's setup: channels, `target_lists` (with live counts), and
   `total_contacts`.
3. `get_scenario` — the ordered steps with the **complete message content** (`subject` +
   `body`) for every email / LinkedIn / SMS step, fetched from the underlying templates.
4. `get_campaign_statistics` — `aggregate` (whole-campaign) **and** `per_step` (the crucial
   detail), plus convenience `email` / `linkedin` / `by_action_type` blocks and computed
   `open_rate` / `click_rate` / `reply_rate`.

`get_scenario` and `get_campaign_statistics` share the same `step_id`, so each message
can be correlated to its own stats.

> **Metric honesty.** The API reports **unique-contact** counts (contacts who opened /
> clicked / replied) and `contacted` = sent. It does **not** provide `delivered`, total
> (non-unique) opens, or a LinkedIn *invites-accepted* count — those fields are returned as
> `null` so the agent can tell facts from gaps. The `email` / `linkedin` / `by_action_type`
> blocks and the rates are **derived** (summed / computed), never returned by the API.

The campaign / scenario must belong to the account configured on the server; otherwise the
API returns `unauthorized_workflow` / `unauthorized_workflow_programmation`.

```
list_campaigns → get_campaign → get_scenario (messages) + get_campaign_statistics (per-step) → agent correlates by step_id
```

## Querying the account's data (read-only)

Six **read-only** tools let an agent explore everything in the account without changing a
thing. Responses are **compact and capped** (agents have limited context): they summarize,
paginate, and never dump giant raw payloads.

- `get_account_overview` — who's connected: identity + plan/subscription status. *(The API
  exposes subscription status but **no numeric credit balance**, so credits aren't reported.)*
- `list_linkedin_accounts` — connected LinkedIn accounts and their health (`is_valid`,
  `checkpoint_required`, …), so you can tell whether LinkedIn steps will run.
- `search_contact_lists` — **rank** lists across the whole account (`sort` by contacts, emails,
  linkedin, companies, recent, or name) + `name` filter. Returns `total_lists` and
  `total_contacts`. Fetches all lists in one call, so "biggest lists" is correct even on large
  accounts (and it's faster).
- `get_contact_list` — one list's counters, type, and job state (`in_progress` tells you if
  an import/extraction is still running).
- `query_contacts` — a list's contacts with a Magileads `filter` + `sort`. Field names may be
  **human identifiers** (`email`, `company`, `first_name`, …) — resolved to field ids for you —
  and each contact is returned with **resolved, readable** property names. **Capped at 50 rows**
  per call; page through for more.
- `search_contacts` — the same, but by a free-text `query` across fields.

> **Pagination.** Contacts use cursor pagination: the first call creates a cursor and the
> tool follows it for `page` > 1 automatically — just pass `page`.

## Querying the PRM / pipeline (read-only)

Five **read-only** tools expose the **PRM** (Magileads' CRM / prospection pipeline) so an
agent can see where each prospect stands. No writes — no status changes, notes, calls,
exclusions, LinkedIn sends, imports, or deletes.

- `list_prm_statuses` — the pipeline's statuses (built-in ones like `opener`/`answerer`, plus
  the account's custom statuses with their ids/names/colors). This is the referential that
  maps a contact's `custom_status` id to a name. Also returns `column_key`, French/English
  `display_names` matching v5, and the column filter.
- `query_prm_contacts` — browse PRM contacts. Convenience filters: `status` (a default key, a
  custom-status name, or its id), `only_positive`, and `search` (across all fields); or pass a
  raw Magileads `options` object. Contacts come back with resolved names, status/custom_status
  (name + color), `is_positive`, `score`, and `new_reply`. **Capped at 50 rows.**
  Prefer `column` for a board column: use a discovered key (`status:opener`, `custom:42`)
  or displayed label (`Ouvreurs`, or a custom name). This uses the v5 filters and default
  sort for the active account. System columns exclude custom-assigned contacts when
  any custom column is visible. Extra UI filters are not inferred; supply `options.filter`,
  which is AND-combined without flattening nested OR groups. Do not combine `column`
  with the legacy, inclusive `status` filter. Shared-owner boards are not selected by this parameter.
- `get_prm_contact` — one prospect's full record: resolved properties, status, `is_positive`,
  `score`/`amount`/`probability`, an aggregated engagement `scoring`
  (opens/clicks/answers/±/invites), `calls`, `programmations` (per-campaign
  unsubscribed/blacklisted/excluded flags + scoring), and the reply/interaction `history`.
- `get_prm_contact_replies` — reads `contact_profile.history` from the same contact endpoint,
  selecting `history_type:"reply"` with content in `reply`, before paging. Sent messages
  (`history_type:"sent"`, body in `message`), events and notes are excluded. Defaults to
  the latest received reply, even if it falls beyond the profile tool's first 30 history
  entries. Use `page`/`per_page` for older replies and `reply_id` plus `body_offset` to
  follow `next_body_offset` for a long body. At most 40,000 body characters per call.
- `list_prm_nurturings` — the account's nurturing sequences.

> **Read-only, deliberately.** Both contact profile/reply tools explicitly pass
> `set_new_reply_read=false`, so viewing a prospect does not mark their replies as read.
> **Notes** are not part of the profile response. Dedicated note endpoints can be discovered
> and called through the generic API tools; they may also appear as items inside `history`.

## Generic API access (everything else)

The dedicated tools above cover the common workflows. For anything else, three **generic
passthrough** tools reach only the 250 method/path pairs in the backend's OAuth
business contract, including registered pagination variants. The generated index is
committed in [`src/endpoints.generated.ts`](src/endpoints.generated.ts); authorization
comes from [`docs/oauth-business-routes.json`](docs/oauth-business-routes.json), not
from HTTP methods or all of Swagger. The backend document is preserved in
[`docs/oauth-server.md`](docs/oauth-server.md).

- `list_api_endpoints` — discover callable endpoints and their `scope`/`write` fields
  (filter by `search`, `method`, reads/writes). Read/write filters follow the explicit
  scope, not the method. No token exchange or business API call is needed.
- `magileads_get` — **read-only**: GET any allow-listed endpoint. Pass `path` (with `{params}`
  filled in) and an optional `query` object (object values are JSON-encoded, e.g.
  `{ options: { per_page: 10 } }`). Only GET operations requiring `mcp:read` are
  accepted. Registered cursor URLs work; arbitrary pagination suffixes do not.
- `magileads_request` — GET/POST/PUT business operations: POST searches, statistics
  and synchronous exports require `mcp:read` and execute without confirmation.
  Personalized model GETs require `mcp:write`, as do creation, modification,
  extraction and sending. The concrete operation is resolved before Token Exchange.
  For `POST /models/email` with a JSON object body, missing/blank HTML is generated
  from nonempty text for ordinary templates. The normalized body is shown in the
  preview and sent unchanged after confirmation. AI/editor payloads and explicit
  HTML remain untouched; other endpoints (including partial PUT updates) remain
  passthrough and are not silently rewritten.

> **Write guardrail.** Every `mcp:write` generic operation performs a **local dry run**
> until `confirm:true`, even if its method is GET. The preview includes `required_scope`;
> neither Token Exchange nor a business endpoint is called. Read-scoped operations
> need no confirmation. Administrative/secret endpoints, DELETE, PATCH and routes outside
> the contract fail locally without a reconnect challenge. This restriction also applies
> to API-key and stdio generic tools; it intentionally narrows the previous catalogue.

For email templates, prefer `create_email_model` (also available in the public profile).
Supply a name, subject and nonempty text and/or HTML body. The deployed API requires
HTML even when text is provided (`400 empty_html` was observed during the live test).
For text-only input, the tool supplies escaped HTML automatically, preserves line
breaks and keeps the original text and placeholders such as `%first_name%` unchanged.
Explicit HTML is preserved as supplied. Oversized generated HTML is refused rather
than truncated. Preview first, then confirm. The tool saves a model only:
it does not send emails, generate paid AI content or retry an uncertain write.
The generic API is JSON-only; authorizing a multipart upload or file export route
does not add binary upload/download handling to these tools.

### Creation and duplicates

For all resource types, a requested creation does not require a duplicate/name search.
Duplicate names/resources are acceptable unless the user explicitly asks for uniqueness,
deduplication or reuse. A failed or truncated listing must not block creation just to
prevent duplicates. Required permission checks, field resolution and existing target-ID
lookups remain in place, as do backend uniqueness constraints and `confirm:true` guards.
This guidance is exposed both in MCP initialization and every write-tool description,
for the full and public profiles. The host agent still controls which tools it calls.

Each confirmed creation executes once, without automatic retries after an uncertain
result. If the user explicitly requests another creation, one newly authorized attempt
can proceed without a mandatory duplicate check. Duplicate tolerance is not permission
to send extra messages, incur extra payments, overwrite data or change permissions.

## Transports

| Transport | Entry point | Use when |
| --- | --- | --- |
| **stdio** | `bun run src/index.ts` | The agent runs the server as a local subprocess (Claude Desktop/Code, Cursor, a local script). |
| **HTTP** | `bun run src/http.ts` | The agent connects over the network — a remote / containerized agent (e.g. Hermes in Docker). This is the deployed mode. |

The HTTP transport is a stateless MCP **Streamable HTTP** endpoint at `POST /mcp`
(returns JSON), plus an unauthenticated `GET /health` liveness probe.

## Authentication (HTTP)

Choose `MCP_HTTP_AUTH=oauth` (default), `api_key`, or `both`. In `api_key` mode,
the HTTP server starts without any OAuth configuration. In `both` mode, each
request chooses **one** method; a Magileads API key and an OAuth bearer in the
same request are rejected. There is no fallback to the server's environment
credentials for HTTP requests.

For API-key access, each client sends its **own** Magileads key in
`X-API-Key`. The MCP sends it to the Magileads API under that same header for
that request only, so clients use separate Magileads accounts. In `api_key`-only
mode, `Authorization: Bearer <Magileads API key>` also works for legacy clients.
In `both` mode, `Authorization: Bearer` is reserved for OAuth; use the explicit
`X-API-Key` header for API keys. Keys in `?api_key=` or `?token=` are
disabled by default because URLs can appear in proxy logs. Set
`MCP_ALLOW_API_KEY_QUERY=true` only for a URL-only legacy client when you accept
that risk. Always use HTTPS in production. A bad key receives HTTP `401` when a
tool calls the Magileads API; `tools/list` itself makes no backend call. API-key
clients see the full tool set (including write tools); Magileads account permissions
and each tool's confirmation guardrails still apply.

For OAuth access, the bearer must be signed by `OAUTH_ISSUER`, name the exact resource
of the requested, privately authorized MCP domain in its sole audience, and carry
`mcp:read` and/or `mcp:write`. RSA/RS256 access JWTs must have header `typ: JWT` or
`typ: at+jwt`, an expiration and a subject; tokens with another audience or type are refused.
A token intended for the API is rejected. An unauthenticated request receives
`401` plus `WWW-Authenticate` pointing at protected-resource metadata. Both the
bare metadata URL and the RFC 9728 URL suffixed with `/mcp` are served with CORS
support when OAuth is enabled.

Before a `tools/call`, the MCP exchanges the caller's bearer at the Magileads
`token_endpoint` published by issuer discovery (documented as `/oauth/token`),
using `client_secret_basic` and an URL-encoded RFC 8693 request. It explicitly
requests an access token addressed to `OAUTH_API_RESOURCE` and
limited to the **union of scopes required by all API routes the tool calls**.
For example, `add_contact_to_list` and `run_google_maps_targeting` request
`mcp:read mcp:write`, while a read-only tool requests only `mcp:read`.
The caller's bearer is never forwarded to the API. `tools/list` offers dedicated
tools covered by **all** of the caller's required scopes. The generic request tool
is available with either scope because it also handles POST reads; each actual call
is checked against its concrete endpoint's scope. There is no implicit
write-to-read scope inheritance. A missing required scope returns `403`
with `insufficient_scope`; an expired/revoked token or API `401` returns a fresh
`401` challenge.

Discovery is shared between JWT verification and token exchange; the business
API base URL does **not** determine the token endpoint. The issuer must match
exactly, and discovered endpoints must use HTTPS (HTTP is allowed only on local
loopback hosts for development). The response must contain a valid Bearer token
and positive integer `expires_in`; when present, `issued_token_type` must be an
access token and `scope` must match the requested scope set.

An internal client's `invalid_client` / token-endpoint `401` is a deployment
error (`502`), **not** a request to reconnect the user's account. Discovery/JWKS
outages and token-endpoint network errors / `429` / `5xx` return `503` without
an OAuth challenge; a valid upstream `Retry-After` in seconds is preserved.

### Which server owns the OAuth endpoints?

The [Magileads OAuth API](https://app.api-magileads.net/#/OAuth) owns the
authorization server; the MCP only protects its resource and exchanges tokens.
No new MCP tool or consent screen is needed.

| Endpoint | Caller / responsibility |
| --- | --- |
| `GET /.well-known/oauth-authorization-server` | Client and MCP discover the issuer and endpoint URLs. |
| `GET /oauth/jwks.json` | MCP loads the public keys to verify MCP-audience JWTs. |
| `POST /oauth/register` | OAuth client registers its callback if it uses dynamic registration. The documented grants are `authorization_code` / `refresh_token`, not internal token exchange. |
| `GET /oauth/authorize` | OAuth client starts authorization code + PKCE (`S256`), with the MCP resource and scopes. |
| `GET/POST /oauth/authorization-transactions/{transaction_id}` | Magileads' logged-in consent frontend reads `response.transaction`, then approves or denies. Not handled by the MCP. |
| `POST /oauth/token` | OAuth client obtains / refreshes its MCP token; the MCP separately exchanges it for an API token with its confidential internal client. |
| `POST /oauth/revoke` | OAuth client revokes its token. The MCP does not store client refresh tokens. |

OAuth-capable clients connect to the primary or an active reseller MCP URL. On the first
`401`, they discover the API's authorization server, register if necessary,
open its consent flow, and send the resulting MCP token as `Authorization:
Bearer ...`. The MCP's internal client ID/secret stays on the server and must
never be given to end users. API-key clients can still use `X-API-Key` in `both`
or `api_key` mode without participating in OAuth.

The local stdio transport still uses its separate environment credentials.

### OAuth account switching (private integrations)

Version 0.13.0 adds four private HTTP OAuth tools: `get_active_account`,
`list_switchable_accounts`, `switch_account`, and `return_to_original_account`.
They require **new backend support**, not just the legacy browser switch route.
The [backend handoff contract](docs/account-switching-api-contract.md) specifies
the private control endpoints, persistent context, delegated token exchange,
permission checks, error codes, and acceptance tests. It follows the backend's
26 October 2026 handoff; local fake-API tests do not prove production compatibility.

Account switching is **automatic** for HTTP OAuth (`oauth` or `both`) with
`MCP_TOOL_PROFILE=full`. There is no activation variable and no new secret.
OAuth clients get up to 40 tools, filtered by their scopes. API-key clients and
stdio have 44 tools, including four signature tools and four folder tools. The public profile exposes
33 tools over OAuth and 41 with API keys. No switch capability is added
to those other modes. Existing OAuth authorizations remain usable without a
new consent page or a forced reconnection. `get_active_account` accepts
`mcp:read` **or** `mcp:write`; listing accounts requires read, while selection and
return require write. A write-only client need not list accounts to select a known
authorized ID or return. Write never implies access to read-only business routes.

Before deploying the MCP, the API team must apply the switching migration, pass
`oauth:check-readiness`, and grant the existing confidential internal client access
to **each exact MCP resource** using `oauth:authorize-mcp-account-switching`.
Domain discovery alone does not grant this permission. A private context refusal
blocks the call, even on the original account; it never falls back to legacy exchange.

The API stores the selection by original OAuth authorization/grant and exact MCP
domain, preserving it across token refresh, restart and replicas. All chats using
that same connection/domain share the selection; separate grants and reseller
domains must stay isolated. The MCP has no global selected user and never replaces
the original OAuth bearer with a browser-session token.

Every dispatched tool result includes `account_context` with the original and
active first name, last name, ID, switch state and revision. SDK validation errors
also include it; failures before context loading may not. The agent is instructed
to announce a switched identity, but the MCP cannot force an indicator on host
replies that make no tool call. A failed switch may already have committed:
`selection_status:"unknown_after_change"` marks the last known snapshot; re-read
with `get_active_account` instead of repeating the switch automatically.

Switch/return and **all confirmed business writes** require `confirm:true` and
`account_revision` from a current preview or `get_active_account`. A missing or
stale revision is refused before exchange or mutation. The API must independently
enforce atomic revision/permission checks. No uncertain write is retried, no account
is switched automatically, and no failure falls back to the original account.

Only exchanged, account-bound tokens reach business routes; the exchange cache is
disabled in this mode. A switched-account business `401` becomes a normal tool
error (`switched_account_unauthorized`) without an OAuth challenge. The assistant
should explain it, not reconnect the original account. Returning to the original
uses the private control plane and must work even after target delegation expires.
Real expiry/revocation of the original OAuth authorization still requires reconnecting.

Delegation lasts **60 minutes after each successful selection**. Selecting the same
account explicitly renews it and changes its revision. The API owns this deadline;
the MCP does not invent a local expiry or automatically renew/select/return after
`delegation_expired`. Exchanged API tokens last at most 300 seconds and are never
cached in this path. `invalid_request` and `invalid_target` are integration/resource
errors, not reasons to reconnect the original user.

## Configuration

All via environment variables (see [`.env.example`](.env.example)). OAuth modes
refuse to start unless all five required OAuth settings are present.

| Variable(s) | Meaning |
| --- | --- |
| `MCP_HTTP_AUTH` | `oauth` (default), `api_key`, or `both`. |
| `MCP_ALLOW_API_KEY_QUERY` | `false` (default); opt in to URL keys only for clients unable to send a header. |
| `MCP_TOOL_PROFILE` | `full` (default: up to 40 OAuth tools, 44 with API keys) or `public` (33 OAuth tools, 41 with API keys). Actual OAuth tools are filtered by scopes. |
| `OAUTH_ISSUER` | Required for OAuth modes; authorization-server issuer, equal to JWT `iss`. |
| `OAUTH_MCP_RESOURCE` | Required for OAuth modes; primary resource URL, e.g. `https://mcp.magileads.io/mcp`. Actual OAuth host authorization comes from private resource discovery, with no local fallback. |
| `OAUTH_API_RESOURCE` | Required for OAuth modes; API resource/audience requested during token exchange; must differ from the MCP resource. |
| `OAUTH_INTERNAL_CLIENT_ID` + `OAUTH_INTERNAL_CLIENT_SECRET` | Required for OAuth modes; confidential token-exchange client. Store the secret in the deployment secret store. |
| `MAGILEADS_API_URL` | Optional API base URL; defaults to `OAUTH_API_RESOURCE`. |
| `OAUTH_JWKS_URI` | Optional JWKS override; otherwise resolved from issuer discovery. Token exchange still requires issuer discovery. |
| `OAUTH_CLOCK_TOLERANCE` | Optional JWT clock tolerance in seconds (default `60`). |
| `MAGILEADS_API_KEY` or `MAGILEADS_EMAIL` + `MAGILEADS_PASSWORD` | Optional credentials for **stdio only**; never a default HTTP account. |
| `MAGILEADS_API_BASE` | Optional API-key HTTP and stdio API base URL (default `https://app.api-magileads.net`). |
| `MCP_HTTP_PORT` | Listen port (default `8080`). |
| `MCP_HTTP_PATH` | MCP endpoint path (default `/mcp`). |

> **stdio** is always single-account — it uses the `MAGILEADS_*` env credentials (there is no
> per-request key over stdio).

## Run locally

The server runs on [Bun](https://bun.sh) (it executes the TypeScript directly — no build step).

```bash
bun install

# stdio (local agent) — single account from env
MAGILEADS_API_KEY=... bun run start

# HTTP OAuth — set the five required OAUTH_* values through your secret store first
bun run start:http

# HTTP API-key-only — no OAuth settings required
MCP_HTTP_AUTH=api_key bun run start:http
```

Smoke-test discovery and the unauthenticated challenge:

```bash
curl -s localhost:8080/health                       # {"status":"ok"}
# OAuth: use a Host present in the private resource list (replace this example).
curl -s localhost:8080/.well-known/oauth-protected-resource/mcp -H 'Host: mcp.magileads.io'
curl -i -X POST localhost:8080/mcp \
  -H 'Host: mcp.magileads.io' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
# Expected: 401 with WWW-Authenticate pointing to the metadata URL.

# API-key-only or dual mode: each client supplies its own key
curl -s -X POST localhost:8080/mcp \
  -H 'X-API-Key: YOUR_KEY' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Deploy with Docker / Dokploy

The Docker image runs the HTTP server on container port `8080`; expose it through
an HTTPS reverse proxy and route the public MCP URL to `/mcp`. `GET /health` is
unauthenticated and can be used as the health check. Configure the variables in
Dokploy's environment/secret settings, or in an uncommitted `.env` file for
Docker Compose (`.env` is git-ignored). **Do not put a customer's API key in the
server environment:** each client supplies its own `X-API-Key` header.

Choose one deployment profile:

| Clients | `MCP_HTTP_AUTH` | Variables to set on the server |
| --- | --- | --- |
| Static Magileads API keys only (for example, a Hermes client without OAuth) | `api_key` | `MCP_HTTP_AUTH=api_key`; optionally `MAGILEADS_API_BASE` if the API is not at its default URL. No `OAUTH_*` values are needed. |
| OAuth-capable clients only | `oauth` | The five `OAUTH_*` values below. |
| OAuth clients **and** API-key clients on the same URL | `both` | `MCP_HTTP_AUTH=both` plus the same five `OAUTH_*` values. |

For an API-key-only deployment, the minimal Compose/Dokploy configuration is:

```dotenv
MCP_HTTP_AUTH=api_key
MCP_ALLOW_API_KEY_QUERY=false
# MAGILEADS_API_BASE=https://app.api-magileads.net  # default
```

For OAuth or dual-mode deployment, obtain these values from the Magileads
authorization-server team and store the client secret as a deployment secret:

```dotenv
# Use oauth instead of both if API-key access must be disabled.
MCP_HTTP_AUTH=both
OAUTH_ISSUER=https://<magileads-authorization-server-issuer>
OAUTH_MCP_RESOURCE=https://<your-public-mcp-domain>/mcp
OAUTH_API_RESOURCE=https://<magileads-api-resource-audience>
OAUTH_INTERNAL_CLIENT_ID=<token-exchange-client-id>
OAUTH_INTERNAL_CLIENT_SECRET=<token-exchange-client-secret>
MCP_ALLOW_API_KEY_QUERY=false
```

`OAUTH_MCP_RESOURCE` must be the **exact public MCP URL**, including `/mcp`
(or the configured `MCP_HTTP_PATH`); it is the audience accepted by this server.
`OAUTH_API_RESOURCE` is the **different** audience requested for tokens sent to
the Magileads API. The authorization server must publish OAuth discovery/JWKS,
support authorization code + PKCE for clients, and permit this internal client
to exchange MCP-audience tokens for API-audience tokens. If the API's network
base URL differs from `OAUTH_API_RESOURCE`, set `MAGILEADS_API_URL` too (when
using the supplied Compose file, uncomment its `MAGILEADS_API_URL` environment
line). OAuth modes fail at startup if a required value is missing.

For the documented Magileads deployment, `OAUTH_ISSUER` is normally
`https://app.api-magileads.net`, but confirm it against the discovery response
and JWT `iss`. Ask the backend team to provision **one confidential internal
client** authorized for the token-exchange grant, the exact MCP source audience,
the API target audience, and `mcp:read` / `mcp:write`; these are the two
`OAUTH_INTERNAL_CLIENT_*` values. The public `/oauth/register` endpoint does
**not** document provisioning this internal grant. Use the exact API audience
they provide for `OAUTH_API_RESOURCE`; if needed, set
`MAGILEADS_API_URL=https://app.api-magileads.net` separately.

For each primary or reseller domain, use the **same exact** URL across client
configuration, protected-resource metadata and the API's authorized resource/audience.
Domains are not interchangeable JWT audiences. Finally, the API team must apply the appropriate
`mcp.oauth.scope:read` / `mcp.oauth.scope:write` middleware to every business
route used by the tools (`bun run tools:table` lists the mapping).

```bash
docker compose up -d --build
```

On **Dokploy**: create an app from this repo, build the `Dockerfile`, set the
selected profile's variables, attach a domain, and terminate TLS at Dokploy's
reverse proxy. Point its upstream at container port `8080`. Keep
`MCP_ALLOW_API_KEY_QUERY=false` unless a legacy client truly cannot set a
header; query-string keys can leak through proxy logs. In `both` mode, clients
using API keys send `X-API-Key`; `Authorization: Bearer` is reserved for OAuth.
If Compose publishes host port `8080`, restrict direct public access to that
port so clients reach the service through HTTPS.

The image is Bun-based (`oven/bun`), runs `bun run src/http.ts`, listens on `8080`, runs as a
non-root user, and declares a `HEALTHCHECK` against `/health`.

After deployment, check `https://<your-public-mcp-domain>/health`. For OAuth,
also check `/.well-known/oauth-protected-resource/mcp`; for API keys, make a
real tool call (for example `get_account_overview`) using a test account's
`X-API-Key`. A successful `tools/list` alone does **not** validate the key
against Magileads.

Run the read-only public OAuth preflight after deployment (no API key, client
secret, or user token is required):

```bash
OAUTH_ISSUER=https://app.api-magileads.net \
OAUTH_MCP_RESOURCE=https://<your-canonical-mcp-domain>/mcp \
bun run check:oauth
```

It checks discovery, public signing keys, and exact MCP resource metadata; it
does not register a client, exchange/revoke tokens, or change account data.
A `404` at the documented discovery/JWKS endpoints must be fixed on the API
deployment/reverse proxy before OAuth clients can connect; being listed in
Swagger does not prove the endpoints are live. Once public checks pass,
authorize with a test account and call `get_account_overview`, then a confirmed
write tool on test data, to verify internal credentials and read/write route
permissions. The automated local suite is `bun run test:oauth`.

### Reseller MCP domains without OAuth

Multiple reseller hostnames can point to the same MCP deployment for API-key clients.
The server does not require a `magileads.io` hostname in this flow. For example, the
infrastructure can route `mcp.surleads.com` via a CNAME to
`resellers-pool1.magileads.net`, then proxy it to this application's port `8080`.

- Provision a valid TLS certificate for each customer hostname. A CNAME alone does
  not provide HTTPS or an HTTP virtual-host route.
- Proxy `POST /mcp` and `GET /health` without redirecting to another hostname.
  Preserve the body, query string and authentication headers, especially `X-API-Key`.
- Clients use `https://<reseller-domain>/mcp` and their own `X-API-Key` header.
  They must support static API-key headers; this is not an OAuth connection.
- Use `MCP_HTTP_AUTH=api_key` for an API-key-only deployment, or keep `both` on a
  shared deployment that already serves OAuth clients. Do not disable working OAuth
  connections just to enable reseller aliases. No per-reseller `OAUTH_*` change is
  needed for API-key calls.
- Keep the central Magileads business API base URL unchanged. The MCP hostname
  does not choose the API origin or the account; the client's API key does.
- `domain_mcp` registration, DNS, certificates and permitted-host routing are owned
  by the reseller infrastructure. The MCP does not look up reseller configurations
  or enforce that a particular key belongs to the hostname's reseller.

Verify `/health`, authenticated `initialize`, `tools/list`, then `get_account_overview`
through the real reseller URL. Missing/invalid keys must still be refused. The local
suite tests distinct Host headers and account isolation in both authentication modes,
but does not validate production DNS, certificates or proxy routing. OAuth on these
aliases uses the private resource registry described below, independently of API-key access.

### Reseller MCP domains with OAuth

The MCP privately fetches `GET /oauth/mcp-resources` on the configured issuer's
origin, using HTTP Basic with `OAUTH_INTERNAL_CLIENT_ID` and
`OAUTH_INTERNAL_CLIENT_SECRET`. These credentials never leave the server, are not
returned to clients, and are never forwarded to a redirected URL. The expected
response is HTTP 200 with URL strings:

```json
{
  "state": true,
  "resources": [
    "https://mcp.magileads.io/mcp",
    "https://mcp-engage.lebonlogiciel.com/mcp"
  ]
}
```

No new secret or per-reseller environment variable is required. Keep the existing
issuer, API resource and internal client. Provision/activate `domain_mcp` in the API
and route it to this same MCP server with a valid HTTPS certificate.

- Fetch immediately when the server starts listening, then every **60 seconds**.
  Each success **replaces** the complete list, including removals; it is never merged.
- On failure, a previously successful list may be used only while its age is
  **strictly below 120 seconds**. Failed attempts do not renew this deadline.
  Without a usable list, OAuth and public resource discovery return **503** without
  a reconnect challenge. There is no fallback, even for `OAUTH_MCP_RESOURCE`.
- OAuth requests and both protected-resource metadata routes resolve the original
  HTTP **Host** against that list. Unknown hosts return **421** without reflecting
  their value. `Forwarded` and `X-Forwarded-Host` are ignored for audience selection.
  The proxy **must preserve the original Host**, not rewrite it to the container or
  `resellers-pool1.magileads.net`. Restrict direct origin access at the network layer.
- Reseller URLs must be normalized HTTPS DNS domains followed by exactly `/mcp`:
  no ports, trailing slash, credentials, fragments, queries or alternate paths.
  The API resource cannot also be an MCP resource. Malformed lists fail closed;
  a valid empty list authorizes no host.
- Metadata and every OAuth challenge use the requested authorized domain. A token
  for Magileads is refused on Coefficy, a Coefficy token is refused on Magileads or
  another reseller, and multi-domain audiences are refused before Token Exchange.
  Only the exchanged API token is sent to the configured central API.
- API-key calls remain isolated by their keys and do not depend on this registry.
  A hostname does not add a reseller-membership requirement; the API's normal account
  permissions and scopes remain authoritative. `/health` remains a liveness probe,
  not proof that private discovery is working.

Run `bun run check:oauth` separately for the primary and reseller URL by setting
the public `OAUTH_ISSUER` and target `OAUTH_MCP_RESOURCE` in the diagnostic shell.
It checks both metadata routes and the domain-local unauthenticated challenge,
without receiving any private credential. These shell values do not reconfigure
the running server.

Before declaring integration complete, the affected OAuth client must finish
authorization and execute a read on **both** Coefficy and Magileads; then verify that
a token presented to the wrong domain is rejected. The local fake-issuer/API tests
cover this boundary and registry outages, but do not establish external consent,
DNS, TLS, proxy routing or production token-format compatibility. See the
[deployment verification runbook](docs/reseller-oauth.md).

### Validate email models after deployment

Email-model support alone needs **no new MCP environment variable** and does not change the
OAuth issuer, audience or confidential-client exchange. Deploy the backend route
scope changes as well as this MCP release; public discovery alone does not prove
that those business middleware changes are live. The backend team can run its
documented `oauth:check-readiness` deployment gate.

Using an authorized demonstration account with both scopes, validate:

1. Independently test `GET /models/email` via `magileads_get` in the full profile
   (`mcp:read`). This is not a prerequisite or duplicate check for creation.
2. `create_email_model` with a name, subject and text body, without confirmation:
   expect a preview and no model created (works in full and public profiles).
3. Re-call with `confirm:true`: expect a successful API response and model id.
   For private HTTP OAuth, also supply the current `account_revision`
   from the preview's `account_context.revision`.
4. Re-read that id, then test a confirmed update through `magileads_request`
   with `method:PUT` and `/models/email/{id}` in the full profile (`mcp:write`).
5. Verify a read-only authorization cannot create a model. Do not send any emails.

The local suite uses a fake issuer and API; it covers all route scopes, POST reads,
generating GET confirmations, exact pagination, excluded routes and composite
tools. Real creation/update and review in Claude/ChatGPT remain deployment checks.
If a business route still returns `401`, inspect the API's rejection reason and
the actual exchanged-token scope/audience without logging tokens. An internal-client
failure is a deployment error; an excluded route or permission refusal should not
be addressed by repeatedly reconnecting.

### Authenticated account-switching acceptance test

`bun run check:switch` starts **this checkout's MCP** on loopback and tests it
against the real API using an existing demonstration-account OAuth bearer. It
does not mistake the currently deployed MCP for the code under test. Supply the
five `OAUTH_*` settings in a secure local environment and `MCP_TEST_SUBJECT_TOKEN`
(an MCP-audience OAuth token, **not** a browser login JWT or API key).
Do not pass secrets on the command line or paste them into logs/chat.

By default it only checks initialization, scope-filtered discovery, the real
private account context, token exchange and active business identity. To authorize
the full test, also set positive, distinct `MCP_TEST_EXPECTED_USER_ID` and
`MCP_TEST_TARGET_USER_ID`, using a **dedicated OAuth connection** for test accounts:

```bash
bun run check:switch --allow-switch --allow-create-model
```

This explicitly authorizes the harness to switch to that target, save **one**
labeled email model without sending, read it by ID and return to the original
account as test teardown. It also checks preview/missing-revision/stale-confirmation
guards and that the target appears in the API-authorized account list. No listing
of existing models is required. The created model remains as clearly labeled test
data; the MCP does not expose deletion. No uncertain mutation is retried. An
uncertain switch or a concurrent selection is reported rather than overwritten.

Each check prints only `PASS`, `FAIL` or `BLOCKED` plus safe identifiers, never
tokens, credentials, cursors or response bodies. Exit code `0` means all requested
checks passed, `1` a failure, and `2` missing prerequisites or unexecuted checks.
A read-only run intentionally returns `2` because it cannot prove switch/write/return.
`compteTest.txt`, `.env.local` and `.env.test` are excluded from Git and Docker.

## ChatGPT cloud and public plugin

The same public HTTPS MCP endpoint can be connected privately in ChatGPT
developer mode, then submitted as a remote MCP-only plugin to the public
directory. See the [ChatGPT deployment and submission guide](docs/chatgpt-publication.md)
for the OAuth smoke test, public-domain verification (`OPENAI_APPS_CHALLENGE_TOKEN`),
review materials, and test cases. Set `MCP_TOOL_PROFILE=public` for submission:
it exposes the 33 dedicated business tools over OAuth while hiding the three generic API
passthrough and four account-control tools. The default `full` profile exposes
up to 40 tools for private HTTP OAuth integrations. API-key and stdio clients
get 44 tools, including signature and folder tools instead of OAuth account switching.
Connecting privately does not publish the plugin.

## Connect to a Hermes Agent

[Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp) supports
remote HTTP MCP servers and discovers their tools automatically at startup.

An OAuth-capable Hermes client can connect in `oauth` or `both` mode. A Hermes
client that only supports static credentials can use `api_key` or `both` mode:
set its MCP URL to `https://<your-domain>/mcp` and configure its own
`X-API-Key` header. If it cannot set headers, URL keys require the
explicit `MCP_ALLOW_API_KEY_QUERY=true` opt-in described above.

## Project structure

```
src/
├── magileads.ts             Self-contained Magileads client (dual auth + JWT refresh + API calls)
├── tools.ts                 Central registration, scopes, account context and core tools
├── resource-tools.ts        6 copy/sharing/global contact tools
├── variable-tools.ts        Account variable fallback tools
├── variable-replacements.ts Pure validation, field resolution and preserving merges
├── resource-operations.ts   Pure resource definitions, ACL merging and preview fingerprints
├── endpoints.ts             Exact route resolution and explicit scopes
├── endpoints.generated.ts   Authorized OAuth business operations (generated)
├── server.ts                buildServer() — creates an McpServer with all tools registered
├── index.ts                 stdio entry point
├── oauth/                  OAuth config, JWT verification, metadata, exchange, account context
├── http-config.ts          HTTP authentication mode and key-in-URL opt-in
├── log.ts                  Credential-redacting stderr logger
└── http.ts                  OAuth/API-key Streamable HTTP + /health
docs/oauth-business-routes.json  Explicit backend authorization matrix (250 operations)
scripts/generate-endpoints.mjs  Generates from the matrix; Swagger supplies descriptions only
scripts/tool-table.ts         Prints the declared tool/route/scope table
tests/oauth.test.ts           Isolated OAuth and fake-API smoke tests
tests/endpoints.test.ts       Contract, exact pagination and scope assertions
tests/email-model.test.ts     HTML fallback, escaping, placeholders and size limits
Dockerfile                   Bun image (oven/bun); runs `bun run src/http.ts`
docker-compose.yml           Standalone deployment
```

`magileads.ts` is deliberately standalone — it does **not** import anything from any
parent app.

## Development

Runs on [Bun](https://bun.sh) — Bun executes the TypeScript directly, so there's no build
step for running; TypeScript is used only for type-checking.

```bash
bun install
bun run typecheck      # tsc --noEmit (type safety)
bun run dev            # run stdio
bun run dev:http       # run HTTP
bun run gen:endpoints  # matrix + live Swagger descriptions (does not open additional routes)
bun run gen:endpoints --offline  # matrix + committed descriptions, no network
bun run tools:table     # print each route's API scope and each tool's exchange scopes
bun run test:oauth     # fake issuer, token exchange, and API smoke test
bun run build          # optional: bundle to dist/ with `bun build`
```

The server logs to **stderr**. In stdio mode, **stdout is reserved** for the JSON-RPC
transport — never `console.log` to stdout there.

## Troubleshooting

- **HTTP `401` with `WWW-Authenticate`** — complete or repeat OAuth authorization.
  Check issuer, resource audience, expiry, and token exchange at the backend.
- **HTTP `401` without `WWW-Authenticate`** — check the client's Magileads API key.
- **HTTP `403 insufficient_scope`** — request the indicated `mcp:read` or `mcp:write`
  scope. A write-only token does not imply read access.
- **Every HTTP client sees the same account** — check that the Magileads
  authorization server issues distinct user tokens and that the token exchange
  preserves each subject's account identity.
- **`generate_*` seems to hang** — it's slow (~30–60 s), not stuck. Give clients a
  generous timeout.
- **Extraction "not finished"** — it's asynchronous. Poll `get_contact_list_status`
  until the job is `completed`.
- **A small/free model reports "done" too early** — that's a model-orchestration
  limitation, not the server. Prompt it to always check `get_contact_list_status`
  before claiming completion, or handle polling in the harness.
