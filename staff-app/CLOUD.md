# Staff dashboard operations

The [official portal](https://tmc-official-website-preview.vercel.app/) stays public. Staff Only → TMC Dashboard goes through the existing PHP endpoint. Unless an approved destination is configured, it returns a no-store setup page with HTTP 503. The existing public demo uses fictional data and browser-tab storage. Never enter real records there.

## Daily use

1. Once activated, open Staff Only → TMC Dashboard, choose your approved Google Workspace account and sign out when finished. A personal account or an institutional account without an active TMC assignment cannot enter. Contact the designated TMC administrator if access is denied.
2. Viewers can expand the research tree, search by keyword or year, open the file index, select recruitment category and month, select daily bars and use the project, year, month and measure controls available in each report. Linked institutional resources still enforce their own sharing permissions.
3. Editors and admins choose **Edit Dashboard**. Choose the dataset, then **Edit** or **Add record**. A subproject uses its parent's ID. Keep project IDs stable because existing links and metadata are bound to them. Use comma-separated years. Use **Save draft**, then **Preview draft**. Every save creates a shared revision. A conflict means someone saved first. Reload and reapply after checking their work.
4. For batches, use **Download template** for the chosen dataset. Save a UTF-8 CSV, keep the header, use one row per key and no formulas or markup. Select **Upload CSV**, map each field once, and choose **Append** to retain existing periods. **Replace** removes every row in the section from the next draft, including prior periods. Check the row counts and sample, confirm, and review charts before publishing. A failed validation or stale preview cannot import a partial file.
5. **Publish to staff** publishes the whole saved draft after confirmation. Ask a viewer to refresh. To undo, open **Version history & restore**, confirm the revision, preview the restored draft and publish it. An Admin can export the working tables and most recent 100 audit events. Store this file only in approved encrypted storage.
6. Treat a missing count as missing. Enter 0 only if recorded. Use whole counts, ISO calendar dates and the unmodified Malay weekday. Set an annual target and cutoff before publishing a new recruitment year. Daily breakdowns and official monthly totals are separate inputs. Never automatically reconcile a discrepancy. Static explanatory notes and the original offline plots reflect the approved reference date. Use the current interactive view for subsequent revisions.

| Dataset | Record key | Meaning |
| --- | --- | --- |
| Research | ID | Parent ID, name, description and years. Other source columns, rich links, notes and file catalog remain read-only. |
| Annual | YYYY | KPI target and last included day |
| Monthly | YYYY-MM | Six category counts and official total |
| Daily | YYYY-MM-DD | Weekday, six counts or source annotations, official total and optional source row |
| iFOBT | Project and YYYY-MM | Six results and provenance counts, then two follow-up counts |
| Retina | Project and YYYY-MM-DD | Test count |
| DEXA | Project and YYYY | Count with the source's series and lower-bound convention |

Use the existing clinical project identifiers offered by the form. Adding a new reporting series, changing the catalog or altering static explanatory copy requires a reviewed mapping. CSV supports up to 10,000 records per section and 1.5 MB in the browser. The service rejects HTML uploads. The Sheet is read-only for comparison. There is no automatic sync. Agree on PostgreSQL as the ongoing authority before switching staff over.

## Service setup

Use a TMC-controlled cloud account, private PostgreSQL database, backups, and dedicated HTTPS staff hostname approved for this data. Keep the Vercel portal separate. Run a single Node 24 process on that private host behind a TLS proxy. Pending logins, rate limits and sessions live in process memory. Restart requires sign-in again. PostgreSQL holds all published records and history. Disable proxy caching, request-body logging, OAuth query logging, cookie logging and third-party analytics. Limit upload sizes, set per-client sign-in limits at the proxy, and prevent direct access to the backend. The built-in fallback limit uses the socket address, which can be a shared proxy.

1. From staff-app run npm ci, npm run lint, npm run build and npm test. Set TMC_BROWSER_TEST to 1 with Chrome installed to include editor/browser tests. Run node verification/browser.mjs for local navigation checks. The --live option is for testing the disabled production entry only.
2. Apply migrations/001_staff.sql once as a non-runtime owner in an empty private application schema. This creates tmc_app as a group. Grant it to a dedicated login with no elevated roles or ownership and no schema creation rights. The runtime needs membership and inherited privileges. Confirm [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) is active. Never expose a database URL, service key or owner connection to a browser. Rehearse recovery in an isolated database before launch.
3. Register a TMC-owned [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) web client. Use the private origin followed by /auth/google/callback as the exact HTTPS redirect. Restrict Workspace access to the approved organization where supported. Confirm the exact hosted domains for UKM and HCTM individually. Use no domain guessed from email. The existing OIDC library validates signed tokens, audience, expiry, nonce and issuer. The service also requires a verified email, matching hosted domain and active subject assignment.
4. The institutional database custodian adds records in tmc.staff using verified Google sub as subject, staff_role of viewer, editor or admin, and active true only for approved TMC members. Use bound parameters via the secure database console or administrative client. Assign named primary and backup TMC administrators. Do not share accounts. Change role or set active false immediately on departure or transfer. Every update advances epoch and revokes earlier sessions. Keep the disabled row for attribution. Admin permits export and editorial work. The application has no roster write permission. Review grants regularly and remove the intern's Git, Vercel, Google and database access at handover.
5. Configure the staff runtime only, using the following server-side names. Run npm start. Do not set legacy file or schema paths in cloud mode.

| Name | Value to supply privately |
| --- | --- |
| TMC_STAFF_ORIGIN | Exact HTTPS staff origin without path or trailing slash |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Approved Google web client |
| TMC_ALLOWED_HOSTED_DOMAINS | Comma-separated exact approved Google hosted domains |
| TMC_DATABASE_URL | Least-privilege PostgreSQL URL without query parameters, certificate verification required |
| TMC_CLOUD_ENABLED | Set true only for an authorized environment |
| TMC_STAFF_BIND_HOST, PORT | Optional listener address and port. Default is loopback. |
| NODE_EXTRA_CA_CERTS | Optional trusted institutional CA bundle path |

6. First verify sign-in and all roles with synthetic records and named test identities. Confirm unauthorized direct access, expired sessions, revocation, logout, backups, multi-device publication and recovery on the approved infrastructure. Private sessions expire after four hours with Secure, HttpOnly, SameSite cookies. See [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
7. Only after authorization and testing, use the one-time bootstrap on the private host with separate, short-lived owner credentials. Set TMC_IMPORT_APPROVED to yes, TMC_IMPORT_FILE to the absolute path outside Git, TMC_IMPORT_SHA256 to the independently verified original checksum, TMC_IMPORT_ADMIN to the approved admin subject, and TMC_OWNER_DATABASE_URL to the owner connection. Run node cloud/seed.mjs in an isolated job, then remove the bootstrap variables and source from the service. The restricted child parses the reviewed HTML into allowlisted markup and structured data without executing embedded scripts. The parent inserts one immutable reference and revision zero in a transaction. It cannot replace an existing dataset. Review the draft and linked resource permissions before publication. New HTML versions require a fresh review and a migration, never an upload.
8. Once the private team approves the result, set only TMC_STAFF_DASHBOARD_URL on the existing public Vercel project to the approved HTTPS staff origin followed by /dashboard and redeploy. Leave Vercel public-page protection unchanged. Confirm the stable domain and commit. Daily edits require no redeployment.

## Backup and rollback

Enable encrypted managed snapshots and point-in-time recovery of the complete tmc schema. Keep access and retention under TMC control. Restore into an isolated instance and recheck permissions, revoked accounts, the reference digest and published revision before switching connections. Exported JSON is a supplementary working copy. The full database backup includes the reference, roles and complete history. Runtime writes are append-only. Each revision includes the actor subject, UTC instant, action, section or restore target and complete typed dataset. Compare the indicated revision to its predecessor for a row-level audit. Staff history uses Asia/Kuala_Lumpur.

For an incident first remove TMC_STAFF_DASHBOARD_URL and redeploy the existing portal. Stop the private service to end sessions and restrict direct access. Restore the previous known-good Vercel production deployment on the same domain or revert the code with a new Git commit. Keep database backups and tables intact. Do not rewind a branch or drop production data. Recheck the eight public pages, staff gate and private asset exclusions.

## Temporary alternatives

The isolated cloud/prototype.mjs module has no production route or database access. It serves only a fictional example when explicitly enabled by a test harness with TMC_PROTOTYPE_ENABLED set to synthetic-only, TMC_PROTOTYPE_ORIGIN set to a test HTTPS origin and TMC_PROTOTYPE_HASH supplied from a secret store. The owner generates an independent random secret privately and derives a salted scrypt record with passwordRecord. Rotate by changing the hash and restarting. Sessions expire after 15 minutes. A shared credential prevents individual attribution and revocation. Keep it disabled. If institutional sign-in is unavailable, prefer an approved invite-only identity provider with individual revocation and the same roster checks.
