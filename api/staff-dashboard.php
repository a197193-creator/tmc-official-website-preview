<?php
declare(strict_types=1);

header('Cache-Control: private, no-store, max-age=0');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true)) {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit;
}

$target = trim((string) getenv('TMC_STAFF_DASHBOARD_URL'));
$parts = filter_var($target, FILTER_VALIDATE_URL) ? parse_url($target) : false;
if ($parts && $parts['scheme'] === 'https' && !empty($parts['host'])
    && ($parts['path'] ?? '') === '/dashboard'
    && !isset($parts['user']) && !isset($parts['pass'])
    && !isset($parts['query']) && !isset($parts['fragment'])) {
    header('Location: ' . $target, true, 302);
    exit;
}

http_response_code(503);
header('Content-Type: text/html; charset=UTF-8');
header("Content-Security-Policy: default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'");
?>
<!doctype html>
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
