# Staff dashboard operations

The [official portal](https://tmc-official-website-preview.vercel.app/) stays public. Staff Only → TMC Dashboard uses the existing URL, now handled by Node on Vercel. If disabled it returns an uncached setup page. The original public demo remains independent and uses browser-tab storage. Never enter real records there.

## Daily use

1. Open Staff Only → TMC Dashboard, choose a Google account and sign out when finished. During synthetic testing, verified personal, student and unassigned accounts can see a separate read-only example labelled **Demo viewer**. They never receive staff access. Only invited staff with a verified ukm.edu.my Workspace identity can use the shared staff database. Contact the TMC administrator if you expected a staff role.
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

The existing Vercel project can host a **synthetic-only** test on its stable domain. Static output comes from the root public file manifest. The private Node function rejects preview hosts and any other data mode or domain. Supabase PostgreSQL stores revisions, OAuth transactions, rate limits and revocable sessions. Opaque cookies are indexed by digest. Different instances can process the redirect and callback. Never log query strings, request bodies, session cookies or credentials. Verify provider retention settings. Do not enter real records in this test system.

For a real release, obtain a TMC-owned Google client, approved hosting, a separate private data environment and encrypted backups. Review exposure, capacity, consent, staff verification and retention with the owner before any migration. The standalone Node 24 server needs a trusted HTTPS proxy with per-client throttling. Keep legacy filesystem options disabled.

1. From staff-app run npm ci, npm run lint, npm run build and npm test. Set TMC_BROWSER_TEST to 1 with Chrome installed to include editor/browser tests. Run node verification/browser.mjs for local navigation checks. Use --live to check the Google redirect and anonymous denials on the stable site. Add --disabled only to test the setup page during a controlled shutdown.
2. Apply migrations/001_staff.sql then migrations/002_identity.sql once each as the database owner on a fresh database. The dedicated tmc_portal login must inherit tmc_app without ownership, schema creation, superuser or BYPASSRLS. Use the [transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) on port 6543 with the role name followed by a dot and project reference. Require certificate verification and no named prepared statements. Keep tmc outside the Data API. Confirm [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) and rehearse recovery in isolation. Never expose database or service credentials to a browser.
3. Register a TMC-owned [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) web client. Use the private origin followed by /auth/google/callback as the exact HTTPS redirect. Restrict Workspace access to the approved organization where supported. Confirm the exact hosted domains for UKM and HCTM individually. Use no domain guessed from email. The existing OIDC library validates signed tokens, audience, expiry, nonce and issuer. The service also requires a verified email, matching hosted domain and active subject assignment.
4. A database custodian verifies TMC membership independently. In the private tmc.invitations table add the lowercase primary email, exact domain, staff_role (viewer, editor or admin), a short UTC expiry and approved_by. Leave claimed_at and claimed_subject empty. The verified Google identity claims the invitation once. Its Google subject becomes the permanent staff key. A matching domain alone never creates a role. Expire unused invitations. Set tmc.staff.active to false on departure and keep the disabled row for attribution. Every update advances epoch and revokes earlier sessions, even after reinstatement. Admin permits export and editorial work. Only the database custodian can issue invitations or change roles. Assign named primary and backup TMC administrators and remove the intern's Git, hosting, Google and database access at handover.
5. Configure the staff runtime only, using the following server-side names. Run npm start. Do not set legacy file or schema paths in cloud mode.

| Name | Value to supply privately |
| --- | --- |
| TMC_STAFF_ORIGIN | Exact HTTPS staff origin without path or trailing slash |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Approved Google web client |
| TMC_ALLOWED_HOSTED_DOMAINS | Comma-separated exact approved Google hosted domains |
| TMC_DATABASE_URL | Least-privilege PostgreSQL URL without query parameters, certificate verification required |
| TMC_DATABASE_CA | Supabase PEM root certificate from Database Settings → SSL configuration. Keep hostname and certificate verification on. |
| TMC_CLOUD_ENABLED | Set true only for an authorized environment |
| TMC_DATA_MODE | synthetic on Vercel. The database must also have the synthetic reference marker. |
| TMC_GOOGLE_DEMO_VIEWERS | Set true only for a synthetic trial. Allows verified Google identities to view a fixed fictional example without any staff queries for display. Switching this setting invalidates existing sessions. |
| TMC_STAFF_BIND_HOST, PORT | Optional listener address and port. Default is loopback. |
| NODE_EXTRA_CA_CERTS | Optional trusted institutional CA bundle path |

6. First verify sign-in and all roles with synthetic records and named test identities. Confirm unauthorized direct access, expired sessions, revocation, logout, backups, multi-device publication and recovery on the approved infrastructure. Private sessions expire after four hours with Secure, HttpOnly, SameSite cookies. See [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
7. Only after authorization and testing, use the one-time bootstrap on the private host with separate, short-lived owner credentials. Set TMC_IMPORT_APPROVED to yes, TMC_IMPORT_FILE to the absolute path outside Git, TMC_IMPORT_SHA256 to the independently verified original checksum, TMC_IMPORT_ADMIN to the approved admin subject, and TMC_OWNER_DATABASE_URL to the owner connection. Run node cloud/seed.mjs in an isolated job, then remove the bootstrap variables and source from the service. The restricted child parses the reviewed HTML into allowlisted markup and structured data without executing embedded scripts. The parent inserts one immutable reference and revision zero in a transaction. It cannot replace an existing dataset. Review the draft and linked resource permissions before publication. New HTML versions require a fresh review and a migration, never an upload.
8. Once the private team approves the result, set only TMC_STAFF_DASHBOARD_URL on the existing public Vercel project to the approved HTTPS staff origin followed by /dashboard and redeploy. Leave Vercel public-page protection unchanged. Confirm the stable domain and commit. Daily edits require no redeployment.

## Existing project test activation

Use a Google Web application with exactly `https://tmc-official-website-preview.vercel.app/auth/google/callback`. This is direct server-side Google OIDC using openid and email. No Supabase Auth callback or browser client secret is required. Set the two Google variables as Sensitive in Vercel Production only. Use `https://tmc-official-website-preview.vercel.app` for the staff origin and `ukm.edu.my` as the sole approved hosted domain. Do not permit student or HCTM domains. The test database must have a verified fictional layout and revision zero. Confirm the restricted pooler check in production build logs. Enable the server, redeploy and exercise direct sign-in, denial, staff roles, publication, session revocation and sign-out. Set TMC_STAFF_DASHBOARD_URL to the staff origin plus /dashboard only when testing the portal flow. Publish no real data here.

### Google demo safety

The owner can end the Google demo by disabling TMC_GOOGLE_DEMO_VIEWERS and redeploying. Only a verified Google identity is eligible for the example. It has its own read-only rendering path and cannot see database revisions, even those published by staff. Profile and email data are not stored for demo visitors. This setting cannot grant any staff role. Staff invitations are always subject to both domain and individual verification. Google consent testing and Workspace policies can still limit the availability of sign-in. See [Google audience guidance](https://support.google.com/cloud/answer/15549945).

## Backup and rollback

Enable encrypted managed snapshots and point-in-time recovery of the complete tmc schema. Keep access and retention under TMC control. Restore into an isolated instance and recheck permissions, revoked accounts, the reference digest and published revision before switching connections. Exported JSON is a supplementary working copy. The full database backup includes the reference, roles and complete history. Runtime writes are append-only. Each revision includes the actor subject, UTC instant, action, section or restore target and complete typed dataset. Compare the indicated revision to its predecessor for a row-level audit. Staff history uses Asia/Kuala_Lumpur.

For an incident disable TMC_CLOUD_ENABLED and remove TMC_STAFF_DASHBOARD_URL, then redeploy. Deny database access to the login and invalidate live login and session rows as the owner. Restoring a backup must never reactivate stale sessions, claims or departed staff. Reconcile permissions and expire runtime rows before reopening. Restore a known-good Vercel production deployment on the same domain or revert via a new commit. Preserve backups, tables and branch history. Recheck public pages, the staff gate and private asset exclusions. The free test plan is unsuitable for guaranteed uptime or recovery. Arrange and rehearse encrypted off-site backups separately.

## Temporary alternatives

The isolated cloud/prototype.mjs module has no production route or database access. It serves only a fictional example when explicitly enabled by a test harness with TMC_PROTOTYPE_ENABLED set to synthetic-only, TMC_PROTOTYPE_ORIGIN set to a test HTTPS origin and TMC_PROTOTYPE_HASH supplied from a secret store. The owner generates an independent random secret privately and derives a salted scrypt record with passwordRecord. Rotate by changing the hash and restarting. Sessions expire after 15 minutes. A shared credential prevents individual attribution and revocation. Keep it disabled. If institutional sign-in is unavailable, prefer an approved invite-only identity provider with individual revocation and the same roster checks.
