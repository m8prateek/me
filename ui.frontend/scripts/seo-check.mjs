#!/usr/bin/env node
/**
 * Local SEO audit against an AEM Publish instance.
 *
 *   AEM_BASE_URL=http://localhost:4503 node scripts/seo-check.mjs
 *
 * Exits 0 if all checks pass, 1 otherwise.
 * Writes JSON to reports/seo-report.json.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const BASE = process.env.AEM_BASE_URL || 'http://localhost:4503';
const PAGES = [
  '/',
  '/en/articles/sample.html',
  '/en/campaigns/sample.html',
];

const TITLE_MIN = 10;
const TITLE_MAX = 60;
const DESC_MIN = 50;
const DESC_MAX = 160;
const RESPONSE_MS_BUDGET = 1000;

const RESET = '\x1b[0m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';

function check(name, pass, value) {
  return { name, pass: !!pass, value: value ?? '' };
}

function countMatches(html, pattern) {
  return (html.match(pattern) || []).length;
}

async function auditPage(path) {
  const url = BASE + path;
  const start = performance.now();
  let res;
  let html = '';
  try {
    res = await fetch(url, { redirect: 'manual' });
    html = await res.text();
  } catch (err) {
    return { url, error: err.message, checks: [] };
  }
  const elapsed = Math.round(performance.now() - start);

  const checks = [];

  // --- HTTP ---
  checks.push(check('HTTP 200 (no redirect chain)', res.status === 200, res.status));
  checks.push(check(`Response time < ${RESPONSE_MS_BUDGET}ms`, elapsed < RESPONSE_MS_BUDGET, `${elapsed}ms`));

  // --- Title ---
  const titleCount = countMatches(html, /<title[\s>]/gi);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = (titleMatch?.[1] ?? '').trim();
  checks.push(check('Exactly one <title>', titleCount === 1, titleCount));
  checks.push(check(
    `Title length ${TITLE_MIN}-${TITLE_MAX}`,
    titleText.length >= TITLE_MIN && titleText.length <= TITLE_MAX,
    `${titleText.length} chars`,
  ));

  // --- Meta description ---
  const descMatch = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i);
  const descText = descMatch?.[1] ?? '';
  checks.push(check('Meta description present', !!descMatch, descText.slice(0, 40)));
  checks.push(check(
    `Meta description ${DESC_MIN}-${DESC_MAX} chars`,
    descText.length >= DESC_MIN && descText.length <= DESC_MAX,
    `${descText.length} chars`,
  ));

  // --- Viewport ---
  const vpMatch = html.match(/<meta\s+name=["']viewport["']\s+content=["']([^"']+)["']/i);
  checks.push(check(
    'Viewport meta with width=device-width',
    vpMatch && vpMatch[1].includes('width=device-width'),
    vpMatch?.[1] || 'absent',
  ));

  // --- html lang ---
  const langMatch = html.match(/<html[^>]*\slang=["']([^"']+)["']/i);
  checks.push(check('html lang attribute', !!langMatch, langMatch?.[1] || 'absent'));

  // --- Canonical ---
  const canonicalMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
  const isAbsolute = canonicalMatch && /^https?:\/\//i.test(canonicalMatch[1]);
  checks.push(check(
    'Canonical link absolute',
    canonicalMatch && isAbsolute,
    canonicalMatch?.[1] || 'absent',
  ));

  // --- Open Graph ---
  for (const tag of ['title', 'description', 'image', 'url']) {
    const re = new RegExp(`<meta\\s+property=["']og:${tag}["']\\s+content=["']([^"']+)["']`, 'i');
    const m = html.match(re);
    checks.push(check(`og:${tag}`, !!m, m ? 'present' : 'absent'));
  }

  // --- Twitter ---
  for (const tag of ['card', 'title']) {
    const re = new RegExp(`<meta\\s+name=["']twitter:${tag}["']\\s+content=["']([^"']+)["']`, 'i');
    const m = html.match(re);
    checks.push(check(`twitter:${tag}`, !!m, m ? 'present' : 'absent'));
  }

  // --- Headings ---
  const h1Count = countMatches(html, /<h1[\s>]/gi);
  checks.push(check('Exactly one <h1>', h1Count === 1, h1Count));

  const headingLevels = [...html.matchAll(/<h([1-6])[\s>]/gi)].map(m => Number(m[1]));
  let skipFound = false;
  let prev = 0;
  for (const lvl of headingLevels) {
    if (prev > 0 && lvl > prev + 1) {
      skipFound = true;
      break;
    }
    prev = lvl;
  }
  checks.push(check(
    'No heading-level skips',
    !skipFound,
    headingLevels.length ? headingLevels.join(',') : 'no headings',
  ));

  // --- Images alt ---
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  const imgsMissingAlt = imgs.filter(t => !/\salt\s*=/i.test(t));
  checks.push(check(
    'All <img> declare alt',
    imgsMissingAlt.length === 0,
    `${imgs.length - imgsMissingAlt.length}/${imgs.length}`,
  ));

  // --- Anchors ---
  const anchors = [...html.matchAll(/<a\b[^>]*\shref=["']([^"']*)["']/gi)].map(m => m[1]);
  const badAnchors = anchors.filter(href => !href || /^javascript:/i.test(href));
  checks.push(check(
    '<a> href non-empty, no javascript:',
    badAnchors.length === 0,
    `${anchors.length - badAnchors.length}/${anchors.length}`,
  ));

  // --- JSON-LD ---
  const jsonLdMatch = html.match(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  let jsonLdValid = false;
  if (jsonLdMatch) {
    try {
      JSON.parse(jsonLdMatch[1].trim());
      jsonLdValid = true;
    } catch {
      // invalid JSON
    }
  }
  checks.push(check(
    'JSON-LD structured data',
    !!jsonLdMatch && jsonLdValid,
    jsonLdMatch ? (jsonLdValid ? 'valid' : 'invalid JSON') : 'absent',
  ));

  // --- robots not noindex ---
  const robotsMatch = html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i);
  const noindex = robotsMatch && /noindex/i.test(robotsMatch[1]);
  checks.push(check(
    'robots meta is not noindex',
    !noindex,
    robotsMatch?.[1] || 'absent (allowed)',
  ));

  return { url, status: res.status, elapsedMs: elapsed, checks };
}

async function auditSite() {
  const checks = [];

  // robots.txt
  let robotsText = '';
  let robotsStatus = 0;
  try {
    const r = await fetch(BASE + '/robots.txt');
    robotsStatus = r.status;
    robotsText = await r.text();
  } catch (err) {
    checks.push(check('/robots.txt reachable', false, err.message));
  }
  checks.push(check('/robots.txt returns 200', robotsStatus === 200, robotsStatus));
  const sitemapLine = robotsText.match(/^\s*sitemap\s*:\s*(\S+)/im);
  checks.push(check(
    '/robots.txt references a sitemap',
    !!sitemapLine,
    sitemapLine?.[1] || 'no Sitemap: line',
  ));

  // sitemap.xml
  let sitemapText = '';
  let sitemapStatus = 0;
  try {
    const r = await fetch(BASE + '/sitemap.xml');
    sitemapStatus = r.status;
    sitemapText = await r.text();
  } catch (err) {
    checks.push(check('/sitemap.xml reachable', false, err.message));
  }
  checks.push(check('/sitemap.xml returns 200', sitemapStatus === 200, sitemapStatus));
  const isUrlset = sitemapStatus === 200 && /<urlset[\s>]/i.test(sitemapText);
  checks.push(check('/sitemap.xml is XML urlset', isUrlset, isUrlset ? 'ok' : 'malformed'));
  const sitemapUrls = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/gi)].map(m => m[1]);
  for (const p of PAGES) {
    const found = sitemapUrls.some(u => u.endsWith(p) || u.includes(p));
    checks.push(check(`sitemap includes ${p}`, found, found ? 'present' : 'missing'));
  }

  return { url: BASE, checks };
}

function printPage(page) {
  console.log('');
  console.log(BOLD + page.url + RESET);
  console.log(DIM + '─'.repeat(78) + RESET);
  if (page.error) {
    console.log(`  ${RED}✗ ERROR${RESET}  ${page.error}`);
    return [0, 1];
  }
  let passed = 0;
  let total = 0;
  for (const c of page.checks) {
    total += 1;
    if (c.pass) passed += 1;
    const sym = c.pass ? `${GREEN}✓${RESET}` : `${RED}✗${RESET}`;
    const name = c.name.padEnd(46);
    const value = DIM + String(c.value).slice(0, 26) + RESET;
    console.log(`  ${sym} ${name} ${value}`);
  }
  return [passed, total];
}

async function main() {
  console.log(BOLD + `SEO audit · base: ${BASE}` + RESET);

  const pageResults = [];
  for (const p of PAGES) {
    pageResults.push(await auditPage(p));
  }
  const siteResult = await auditSite();

  let passed = 0;
  let total = 0;
  for (const page of pageResults) {
    const [p, t] = printPage(page);
    passed += p;
    total += t;
  }
  console.log('');
  console.log(BOLD + '[site-wide]' + RESET);
  console.log(DIM + '─'.repeat(78) + RESET);
  for (const c of siteResult.checks) {
    total += 1;
    if (c.pass) passed += 1;
    const sym = c.pass ? `${GREEN}✓${RESET}` : `${RED}✗${RESET}`;
    const name = c.name.padEnd(46);
    const value = DIM + String(c.value).slice(0, 26) + RESET;
    console.log(`  ${sym} ${name} ${value}`);
  }

  console.log('');
  console.log(DIM + '─'.repeat(78) + RESET);
  const summaryColor = passed === total ? GREEN : RED;
  console.log(`${BOLD}Summary:${RESET} ${summaryColor}${passed}/${total}${RESET} checks passed`);

  const reportPath = 'reports/seo-report.json';
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify({
    baseUrl: BASE,
    timestamp: new Date().toISOString(),
    summary: { passed, total },
    pages: pageResults,
    site: siteResult,
  }, null, 2));
  console.log(DIM + `Report: ${reportPath}` + RESET);

  process.exit(passed === total ? 0 : 1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
