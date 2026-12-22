# TMC Dashboard staff access

**Current implementation** — Read the [cloud operations guide](CLOUD.md) for the integrated five-view report, protected editor, PostgreSQL migration and launch requirements. Cloud access defaults to disabled. The file-based configurations below describe earlier installations and must stay separate from the cloud configuration.

The Official TMC portal links to `/api/staff-dashboard.php` from its main navigation. That route redirects to the approved private app once IT configures its address. Until then it shows a setup message. Only the files in `public-files.json` are copied to static output. The Vercel Node function is restricted to synthetic testing on the stable domain. No staff source files, migration scripts or server secrets belong in the public manifest.

The public `/dashboard-demo/` page demonstrates the five dashboard views with fictional figures. Its **Edit Dashboard** link opens the demo editor, where saved drafts can be previewed in the same dashboard layout. Demo edits use browser-tab storage. The public demo runs independently of the staff app. A separate Google demo viewer can only browse the fixed example data. See [access controls](CLOUD.md#google-demo-safety).

## Dashboard file review

`Dashboard TMC.html` contains five views. It retains both embedded panels from `Dashboard_TMC_Gabungan.html` and adds iFOBT, Retina and DEXA. A static inspection found inline JSON, inline JavaScript, and clickable Google Docs and Drive links. The file does not declare external scripts, automatic data requests, or standalone downloads. The links do not establish which sources UKM has approved for live chart data. The supplied files stay outside the repository.

## UKM IT setup

1. Approve a dedicated private hostname and server for the app. Use HTTPS at the reverse proxy, forward requests to the Node service, and disable proxy caching. Run Node 24 or newer. The default listener binds to loopback. Run a single Node process because sessions and pending sign-ins live in memory. Restarting ends existing sessions.
2. Register a UKM-managed Google OAuth web client. Register the exact callback `https://<UKM-approved-staff-host>/auth/google/callback`. Configure the staff server with the environment variables below. Use the exact hosted domains confirmed by IT.
3. Create a JSON array of verified Google account subject IDs for approved TMC staff. UKM IT manages this file outside the repository. The empty list `[]` denies all accounts. Publish replacements atomically. Removing an ID denies its access on the next protected request. The app checks the verified Google identity, hosted-domain claim, and allowlist membership.
4. Configure the original dashboard files as described below. Keep file paths and real data in private storage. For an editable source binding, add approved editor subject IDs to both allowlists. Use `[]` for the editor list until IT approves editors.
5. On the approved server, run `npm ci`, `npm test`, and `npm start` in the `staff-app` directory. Test real Editor and Viewer accounts through the HTTPS proxy. Set `TMC_STAFF_DASHBOARD_URL` in the public Vercel project to the approved HTTPS URL ending in `/dashboard` and redeploy the public portal once IT approves activation.

### Preserving the original dashboards

- Keep every supplied HTML file in its original encoding and retain its filename and relative asset paths. Put the files in the private content directory and list each HTML file and approved asset in the manifest. Use a second JSON array of the original HTML filenames in the desired display order. The staff app serves the original bytes over authenticated routes. The staff toolbar sits outside those documents.
- With a schema and store configured, **Edit Dashboard** opens fields with approved source bindings. The original documents and their figures remain visible during draft editing. **Preview** opens the original display with the saved changes applied. Publishing updates the bound fields only. Keep the originals read-only. Use **Restore to Draft** and publish version 0 to return to the original figures.
- The source binding accepts a chart with an `application/json` object keyed by project and year. Configure a section with the exact original heading as its title, three columns of types `text`, `text`, and `number`, and an `original` object containing `file` (original filename), `script` (inline JSON element ID), `heading` (the original heading tag), and `sha256` (the original file hash). The server imports the existing rows. Editors can update the heading and figures or add years to existing projects. The server checks the original file hash before applying changes. Configure this with the supplied DEXA annual chart after IT confirms it is an editable source. Other views stay available in their original form. Their editable fields need separately reviewed mappings.
- Linked Google files continue to use their own sharing controls. The files supplied for review did not declare separate assets to host, and the staff app blocks automatic connections from preserved dashboard documents.

### Structured dashboard option

- Use the [dummy schema](test/fixtures/demo-schema.json) as a format reference. Configure each section with an ID, a title, typed columns, and an optional chart with a text label column and up to four numeric series. Use column type `text`, `number`, or `link`. Set `required` to `false` for optional non-chart fields. The published view shows charts and tables from the same structured rows.
- Keep the schema and the app's writable JSON store in private directories. The store starts empty and is created on the first successful save. Give the app write access to only its store directory. Back up that directory privately. Each save, publish and restore is serialized, checks the current revision and replaces the store atomically. The editor can review the last 50 changes and restore up to 10 previous published versions. Keep schema IDs and column layouts stable after publishing. Review existing drafts and versions before changing the layout.
- Confirm the authoritative sources and which ranges the entire Viewer group may see before configuring a Sheet-backed section. The optional `sheet` object sets the approved spreadsheet `id`, a data-only A1 `range` in column order, and the optional tab `gid`. The mock spreadsheet ID in the example is for tests. Use Google Application Default Credentials with a dedicated IT-approved service identity given viewer access only to the approved spreadsheets. The server reads those ranges with the Sheets read-only scope. Store access configuration server-side and outside the repository. The app keeps the section title and reads values from the Sheet when viewed, previewed or validated for publishing. Chart cells must contain numbers. Changes in the Sheet appear on the next view and are recorded in the Sheet's version history.
- Editors manage locally maintained rows through the app and use **Open source Google Sheet** for linked rows. All state routes are staff-only, and drafts, history and writes require Editor access. See the [staff guide](STAFF-GUIDE.md).

For a single read-only document, the app also supports an `index.html` entry in the private manifest. For both options, keep the allowlists, manifest, schema and store outside the content directory.

| Environment variable | Set on | Purpose |
| --- | --- | --- |
| `TMC_STAFF_ORIGIN` | Private server | Exact HTTPS origin with no trailing slash |
| `GOOGLE_CLIENT_ID` | Private server | UKM-managed OAuth web client |
| `GOOGLE_CLIENT_SECRET` | Private server | OAuth client secret stored server-side |
| `TMC_ALLOWED_HOSTED_DOMAINS` | Private server | Comma-separated exact Google hosted domains confirmed by UKM IT |
| `TMC_STAFF_ALLOWLIST_FILE` | Private server | Absolute path to the approved staff subject list |
| `TMC_STAFF_EDITOR_ALLOWLIST_FILE` | Private server | Absolute path to the Editor list for editable mode. Missing list grants Viewer access only. |
| `TMC_DASHBOARD_SCHEMA_FILE` | Private server | Absolute path to the editable dashboard schema |
| `TMC_DASHBOARD_STORE_FILE` | Private server | Absolute path to the editable dashboard's private state file |
| `GOOGLE_APPLICATION_CREDENTIALS` | Private server | Optional credential configuration path for the Sheets service identity when the host does not provide Application Default Credentials |
| `TMC_DASHBOARD_ROOT` | Private server | Absolute path to the originals and approved assets |
| `TMC_DASHBOARD_MANIFEST_FILE` | Private server | Absolute path to the complete private file manifest |
| `TMC_DASHBOARD_ORIGINALS_FILE` | Private server | Absolute path to the ordered JSON array of original HTML filenames |
| `TMC_STAFF_BIND_HOST` and `PORT` | Private server | Optional listener settings |
| `TMC_STAFF_DASHBOARD_URL` | Public Vercel server | Approved private dashboard entry URL |

## Routes

| Route | Behavior |
| --- | --- |
| `GET /dashboard` | Published staff dashboard and sign-out form. Signed-out visitors start Google sign-in. |
| `GET /auth/google` | Starts Google OpenID Connect sign-in. |
| `GET /auth/google/callback` | Verifies the login and creates a server-side session for permitted users. |
| `GET /dashboard/content/<path>` | Returns an approved HTML document, asset or data file after authorization. `downloads/` paths are served as attachments. |
| `GET /dashboard/preview-source/<path>` | Editor-only source and asset route for the saved draft preview |
| `GET /dashboard/edit` and `GET /dashboard/preview` | Editor-only forms, history and saved draft preview |
| `POST /dashboard/save-draft`, `POST /dashboard/publish` and `POST /dashboard/restore` | Editor-only writes with membership, session, request origin, form token and revision checks |
| `POST /auth/logout` | Ends the app session and redirects to `/signed-out`. The browser's Google session remains available. |

The automated tests use a mock OpenID provider, a mock Sheets response and synthetic dashboard data. Run `npm test` to demonstrate draft, preview, publish, source refresh and restore. Real sign-in, source permissions and dashboard field mapping require UKM IT confirmation and testing.
