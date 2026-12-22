// Maintain the two original URLs with the same responses on the Node runtime.
// The local PHP originals remain the reference. The parity test checks both.
import { deploymentSettings } from './staff.mjs';

const resources={
  "source": "UKM MyCohort",
  "resources": [
    {
      "category": "THE COHORT",
      "title": "Study introduction",
      "description": "Bilingual overview and the 2010 project film",
      "search": "introduction cohort history overview objectives purpose video bahasa melayu",
      "url": "introduction.html"
    },
    {
      "category": "THE COHORT",
      "title": "Study infographics",
      "description": "13 posters with PDF downloads",
      "search": "infographics posters milestones pdf documents",
      "url": "introduction.html#infographics"
    },
    {
      "category": "PARTICIPANTS",
      "title": "Participant guidance",
      "description": "Recruitment, screening and appointments",
      "search": "participant recruitment screening guide",
      "url": "participants.html"
    },
    {
      "category": "PARTICIPANTS",
      "title": "Results and feedback",
      "description": "How screening results are delivered",
      "search": "screening results feedback delivery collection",
      "url": "participants.html#results-feedback"
    },
    {
      "category": "PARTICIPANTS",
      "title": "Update your contact details",
      "description": "Use UKM’s participant update form",
      "search": "participant contact update details address phone form",
      "url": "participants.html#contact-update"
    },
    {
      "category": "BIOBANK",
      "title": "Biobank facilities",
      "description": "Biospecimens, laboratory and accreditation",
      "search": "biobank biospecimens laboratory storage accreditation equipment information systems",
      "url": "research.html#biospecimens-biobank"
    },
    {
      "category": "RESEARCH",
      "title": "Research & publications",
      "description": "Publication register and collaboration",
      "search": "research publication projects collaboration",
      "url": "research.html#research-publications"
    },
    {
      "category": "ABOUT US",
      "title": "Staff directory",
      "description": "Find people by name or division",
      "search": "people team staff directory division logo identity vehicles fieldwork",
      "url": "about.html#directory"
    },
    {
      "category": "ABOUT US",
      "title": "Organisation chart",
      "description": "View the chart published by UKM",
      "search": "organisation organization chart governance management team",
      "url": "about.html#organisation-chart"
    },
    {
      "category": "QUESTIONS",
      "title": "Common questions",
      "description": "Quick answers and relevant guidance",
      "search": "questions faq help enquiries answers",
      "url": "index.html#faq"
    },
    {
      "category": "NEWS",
      "title": "News & updates",
      "description": "Published reports and earlier project archive",
      "search": "news archive updates announcement careers awards",
      "url": "news.html"
    },
    {
      "category": "CONTACT",
      "title": "Contact Us",
      "description": "Contact channels, enquiries and visiting information",
      "search": "contact location map hours phone whatsapp email enquiries complaints",
      "url": "contact.html"
    },
    {
      "category": "RESOURCES",
      "title": "Resources & media",
      "description": "Albums, video, documents and health reading",
      "search": "resources media gallery photos video downloads health information newspaper",
      "url": "resources.html"
    }
  ]
};
const setupPage=`<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>TMC Dashboard | The Malaysian Cohort</title>
    <link rel="stylesheet" href="../site.css?v=4">
</head>
<body class="editorial-body">
    <main class="editorial tmc-shell editorial-section">
        <h1>TMC Dashboard</h1>
        <p>Staff sign-in is not available yet. Access will require an approved UKM account and TMC staff authorisation.</p>
        <p><a class="link-strong" href="../dashboard-demo/">View the public demo with fictional data</a></p>
        <p><a class="link-strong" href="../contact.html">Contact TMC</a></p>
        <p><a href="../">Return to The Malaysian Cohort</a></p>
    </main>
</body>
</html>
`;

export default function portal(req,res) {
  const url=new URL(req.url,'https://tmc-official-website-preview.vercel.app');
  const path=url.pathname;
  const direct=path==='/api/portal' || path==='/api/portal.mjs';
  const staff=path==='/api/staff-dashboard.php' || (direct && url.searchParams.get('view')==='staff');
  const search=path==='/api/resources.php' || (direct && url.searchParams.get('view')==='resources');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  if (search) {
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if (req.method!=='GET') {
      res.writeHead(405,{Allow:'GET'});
      return res.end(JSON.stringify({error:'Method not allowed'}));
    }
    res.setHeader('Cache-Control','public, max-age=300');
    return res.end(JSON.stringify(resources));
  }
  if (!staff) {
    res.writeHead(404);
    return res.end('Not found.');
  }
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  if (!['GET','HEAD'].includes(req.method)) {
    res.writeHead(405,{Allow:'GET, HEAD'});
    return res.end();
  }
  const settings=deploymentSettings(process.env);
  if (settings && req.headers.host===new URL(settings.origin).host &&
      process.env.TMC_STAFF_DASHBOARD_URL===settings.origin+'/dashboard') {
    res.writeHead(302,{Location:'/dashboard'});
    return res.end();
  }
  res.writeHead(503,{'Content-Type':'text/html; charset=UTF-8',
    'Content-Security-Policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'"});
  res.end(setupPage);
}
