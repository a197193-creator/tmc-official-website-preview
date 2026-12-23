# The Malaysian Cohort website presentation preview

All eight public pages link to **Staff Only – TMC Dashboard** in the footer. The [staff service guide](staff-app/CLOUD.md) covers Google sign-in, individual TMC authorization and the synthetic cloud trial. The public fictional demo runs separately.

A responsive presentation preview of The Malaysian Cohort with shared navigation, typography, colors and page spacing across all eight pages.

## Pages and stack

- `index.html`: English home page adapted from the supplied portal HTML, with study introduction, objectives, participant pathways, news/recognition, website section search, common questions, and a short contact entry point
- `introduction.html`: the complete UKM study overview in English and Malay, original 2010 film, and all 13 infographic entries with full images and 12 distinct PDFs. See [source inventory](docs/introduction-source-inventory.json).
- `about.html`: organisation chart, searchable staff directory, directory by division, and identity/fieldwork details, using the home page design
- `participants.html`: all 11 requested participant topics, using the home page design and UKM-published information, handbook, and forms
- `research.html`: Biobank & Research page adapted from the supplied design: facilities, accreditation, video, expandable information systems, three equipment inventories, publication register, and ten collaboration guidelines
- `news.html`: 249 news and earlier project records, with search, filters, pagination, and CSV
- `contact.html`: direct telephone, WhatsApp, email, public enquiry form, map, and contact hours
- `resources.html`: 245 album links, 23 newspaper clippings, 10 videos, six health articles, and four downloads/indexes
- `site.css`: shared typography, colors, layout and responsive page navigation. The page stylesheets cover the directory, participant topics, publication records and archives.
- `app.js`, `about.js`, `participants.js`, `biobank.js`, and `archive.js`: site search with 13 direct destinations, staff directory filters, participant topic navigation, publication filtering and shareable news and resource filters.
- `data/tmc-directory.json`: sourced snapshot of 37 public staff contacts and published division assignments, checked on 2 October 2026
- `data/participant-sources.json`: UKM sources for the 11 participant sections and their published document/form links, checked on 5 October 2026
- `data/biobank-sources.json` and `data/biobank-publications.json`: three published UKM equipment tables (19 entries) and 69 publication records, checked on 5 October 2026
- `data/tmc-publications-2026-10-05.csv`: downloadable full publication register snapshot, retaining all ten source columns
- `data/profile-sources.json`: eleven old Profile topics mapped to sections in the existing pages, checked on 5 October 2026
- `api/portal.mjs` serves the original `/api/resources.php` and `/api/staff-dashboard.php` paths on Vercel. The local PHP originals are retained for comparison.
- `vercel.json` routes the existing public URLs and staff requests to Node. `build-public.mjs` copies only the reviewed public file manifest to static output.

All eight pages render without a build step. Website section search uses the same local destinations in PHP and its static HTML fallback. The full publication register, CSV link, and expandable information remain available without JavaScript. Participant updates and enquiries open the forms published by UKM. No participant identifiers or health information are collected by this preview.

## Run and deploy

Open `index.html` for a quick static preview. With PHP installed, run `php -S localhost:8000` from this directory to exercise the API locally. Deploy the root directory with Vercel; the community runtime handles `api/resources.php`.

The site retains the TMC logo supplied directly by the user in `assets/tmc-logo.png`. All website photographs come from the user's supplied TMC image gallery; the Stitch concept images and UKM staff portraits have been removed. Staff cards use text initials. At the user's request, About Us embeds the original UKM organisation chart effective 1 October 2026, with a full-size view. See [image sources](docs/IMAGE-SOURCES.md), [About Us sources](docs/ABOUT-US-SOURCES.md), [Participants sources](docs/PARTICIPANTS-SOURCES.md), and [Biobank sources](docs/BIOBANK-SOURCES.md). The supplied staff dashboard mockups are excluded from the public site.

## Review before official publication

The [MC03 officer review pack](docs/MC03-REVIEW-PACK.md) links the live preview and records verification and open decisions. The [proposed page map](docs/OFFICIAL-PAGE-MAP.md) maps current UKM sections to preview coverage and later implementation. The [content audit](docs/CONTENT-AUDIT.md) records claims and functions that still need TMC/UKM verification. Confirm the page map, bilingual copy, image rights, logo, content ownership, accessibility, WordPress transfer, and UKM staging access. Any participant, results, booking, or staff workflow needs separate approved service integration and privacy/security review.

See [Profile sources and placement](docs/PROFILE-SOURCES.md) for the consolidated navigation. Reference pages: [UKM introduction](https://www.ukm.my/mycohort/ms/pengenalan/), [biobank](https://www.ukm.my/mycohort/ms/biospesimenbiobank/), [research](https://www.ukm.my/mycohort/ms/penyelidikan-kami/).

See [News, resources, contact sources and progress](docs/NEWS-RESOURCES-SOURCES.md) for the complete public archive inventory and old-site access limits, checked 6 October 2026.
