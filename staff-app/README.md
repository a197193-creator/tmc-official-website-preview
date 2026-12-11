# TMC Dashboard staff access

The Official TMC portal links to `/api/staff-dashboard.php` from its main navigation. That route redirects to the approved private app once IT configures its address. Until then it shows a setup message. The portal remains publicly accessible. Vercel excludes the staff app directory from the public deployment.

## Dashboard file review

`Dashboard_TMC_Gabungan.html` has two embedded views using iframe `srcdoc`. Each view contains JavaScript and an inline JSON dataset. The research view includes subproject records and a file catalogue. The recruitment view contains daily and monthly figures. A static inspection found clickable Google Docs and Drive links and some UKM links, with no external scripts, automatic requests, or standalone downloads declared in the file. Linked files still depend on the permissions set on the service that hosts them. The HTML and its inline data are private together.

## UKM IT setup

1. Approve a dedicated private hostname and server for the app. Use HTTPS at the reverse proxy, forward requests to the Node service, and disable proxy caching. Run Node 24 or newer. The default listener binds to loopback. Run a single Node process because sessions and pending sign-ins live in memory. Restarting ends existing sessions.
2. Register a UKM-managed Google OAuth web client. Register the exact callback `https://<UKM-approved-staff-host>/auth/google/callback`. Configure the staff server with the environment variables below. Use the exact hosted domains confirmed by IT.
3. Create a JSON array of verified Google account subject IDs for approved TMC staff. UKM IT manages this file outside the repository. The empty list `[]` denies all accounts. Publish replacements atomically. Removing an ID denies its access on the next protected request. The app checks the verified Google identity, hosted-domain claim, and allowlist membership.
4. Review and place the approved dashboard HTML at `index.html` in the private content directory outside the repository. Keep the allowlist and manifest outside that directory. In the separate manifest, list only approved relative paths, for example `["index.html","data/example.json","downloads/example.csv"]`. Use names made of letters, digits, dashes, underscores and dots. Review embedded JavaScript and sharing on external links before making the dashboard available. The app allows the inline scripts used by the supplied HTML and blocks automatic connections to external origins. If other assets are supplied, review and list each file. Keep this content directory writable only by authorized administrators.
5. On the approved server, run `npm ci`, `npm test`, and `npm start` in the `staff-app` directory. With approved test accounts, verify access and denial through the HTTPS proxy and review both dashboard views. Set `TMC_STAFF_DASHBOARD_URL` in the public Vercel project to the approved HTTPS URL ending in `/dashboard` and redeploy the public portal once IT approves activation.

| Environment variable | Set on | Purpose |
| --- | --- | --- |
| `TMC_STAFF_ORIGIN` | Private server | Exact HTTPS origin with no trailing slash |
| `GOOGLE_CLIENT_ID` | Private server | UKM-managed OAuth web client |
| `GOOGLE_CLIENT_SECRET` | Private server | OAuth client secret stored server-side |
| `TMC_ALLOWED_HOSTED_DOMAINS` | Private server | Comma-separated exact Google hosted domains confirmed by UKM IT |
| `TMC_STAFF_ALLOWLIST_FILE` | Private server | Absolute path to the approved staff subject list |
| `TMC_DASHBOARD_ROOT` | Private server | Absolute path to the approved private content directory |
| `TMC_DASHBOARD_MANIFEST_FILE` | Private server | Absolute path to the approved file manifest |
| `TMC_STAFF_BIND_HOST` and `PORT` | Private server | Optional listener settings |
| `TMC_STAFF_DASHBOARD_URL` | Public Vercel server | Approved private dashboard entry URL |

## Routes

| Route | Behavior |
| --- | --- |
| `GET /dashboard` | Staff dashboard and sign-out form. Signed-out visitors start Google sign-in. |
| `GET /auth/google` | Starts Google OpenID Connect sign-in. |
| `GET /auth/google/callback` | Verifies the login and creates a server-side session for permitted users. |
| `GET /dashboard/content/<path>` | Returns an approved HTML document, asset or data file after authorization. `downloads/` paths are served as attachments. |
| `POST /auth/logout` | Ends the app session and redirects to `/signed-out`. The browser's Google session remains available. |

The automated tests use a mock OpenID provider and temporary synthetic files. They cover sign-in and authorization, direct file access, revocation, sign-out, and rejection of invalid tokens. To activate production staff access, UKM IT still needs to confirm the host, hosted domains, approved subject IDs, OAuth client and private file placement, then test real sign-in.
