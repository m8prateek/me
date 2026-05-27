import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { c, printHeader } from './lib/format.mjs';

let parseFn = null;

async function getParser(feDir) {
  if (parseFn) return parseFn;
  try {
    const modPath = join(feDir, 'node_modules/node-html-parser/dist/index.mjs');
    if (existsSync(modPath)) {
      const m = await import('file://' + modPath);
      parseFn = m.parse;
      return parseFn;
    }
    const fallback = join(feDir, 'node_modules/node-html-parser');
    if (existsSync(fallback)) {
      const m = await import(fallback);
      parseFn = m.parse || m.default?.parse;
      return parseFn;
    }
  } catch {}
  return null;
}

function record(checks, name, result, value, expected, page) {
  checks.push({ name, result, value: value ?? '', expected: expected ?? '', page });
}

async function auditPage(url, parse, t) {
  const checks = [];
  let res;
  try { res = await fetch(url, { redirect: 'manual' }); }
  catch (err) { record(checks, 'reachable', 'FAIL', err.message, '200', url); return checks; }

  record(checks, 'HTTP 200', res.status === 200 ? 'PASS' : 'FAIL', res.status, 200, url);
  const html = await res.text();
  const root = parse(html);

  // Title
  const titles = root.querySelectorAll('title');
  record(checks, 'exactly one <title>', titles.length === 1 ? 'PASS' : 'FAIL', titles.length, 1, url);
  const titleText = (titles[0]?.text || '').trim();
  const titleOk = titleText.length >= t.titleMinChars && titleText.length <= t.titleMaxChars;
  record(checks, `title ${t.titleMinChars}-${t.titleMaxChars} chars`, titleOk ? 'PASS' : 'FAIL', titleText.length, `${t.titleMinChars}-${t.titleMaxChars}`, url);

  // Meta description
  const desc = root.querySelector('meta[name="description"]');
  const descContent = desc?.getAttribute('content') || '';
  record(checks, 'meta description present', desc ? 'PASS' : 'FAIL', desc ? 'present' : 'absent', 'present', url);
  if (desc) {
    const ok = descContent.length >= t.descMinChars && descContent.length <= t.descMaxChars;
    record(checks, `description ${t.descMinChars}-${t.descMaxChars} chars`, ok ? 'PASS' : 'WARN', descContent.length, `${t.descMinChars}-${t.descMaxChars}`, url);
  }

  // Canonical
  const canon = root.querySelector('link[rel="canonical"]');
  const canonHref = canon?.getAttribute('href') || '';
  const canonOk = !!canon && /^https?:\/\//i.test(canonHref) &&
    canonHref.replace(/\/$/, '').toLowerCase() === url.replace(/\/$/, '').toLowerCase();
  record(checks, 'canonical present + self-references', canonOk ? 'PASS' : 'WARN', canonHref || 'absent', url, url);

  // html lang
  const htmlEl = root.querySelector('html');
  const lang = htmlEl?.getAttribute('lang') || '';
  record(checks, 'html lang attribute', lang ? 'PASS' : 'FAIL', lang || 'absent', 'set', url);

  // h1
  const h1s = root.querySelectorAll('h1');
  record(checks, 'exactly one <h1>', h1s.length === 1 ? 'PASS' : 'FAIL', h1s.length, 1, url);

  // robots noindex
  const robots = root.querySelector('meta[name="robots"]');
  const robotsContent = robots?.getAttribute('content') || '';
  const noindex = /noindex/i.test(robotsContent);
  record(checks, 'no robots noindex', !noindex ? 'PASS' : 'FAIL', robotsContent || 'absent (allowed)', 'no noindex', url);

  // Open Graph
  for (const tag of ['title', 'description', 'image']) {
    const el = root.querySelector(`meta[property="og:${tag}"]`);
    record(checks, `og:${tag}`, el ? 'PASS' : 'FAIL', el ? 'present' : 'absent', 'present', url);
  }

  // No placeholder/empty links
  const anchors = root.querySelectorAll('a');
  const bad = anchors.filter(a => {
    const h = a.getAttribute('href') || '';
    return !h || /^#?$/.test(h) || /javascript:/i.test(h) || /\{\{.*\}\}/.test(h);
  });
  record(checks, 'no empty/placeholder <a> hrefs', bad.length === 0 ? 'PASS' : 'WARN', bad.length, 0, url);

  return checks;
}

async function auditSite(baseUrl, pages) {
  const checks = [];
  // robots.txt
  let robotsText = '', robotsStatus = 0;
  try { const r = await fetch(baseUrl + '/robots.txt'); robotsStatus = r.status; robotsText = await r.text(); }
  catch (err) { record(checks, '/robots.txt reachable', 'FAIL', err.message, '200'); }
  record(checks, '/robots.txt returns 200', robotsStatus === 200 ? 'PASS' : 'FAIL', robotsStatus, 200);
  const disallowsContent = /^\s*disallow:\s*\/content/im.test(robotsText);
  const disallowsClientLibs = /^\s*disallow:\s*\/etc\.clientlibs/im.test(robotsText);
  record(checks, 'robots.txt does NOT disallow /content', !disallowsContent ? 'PASS' : 'FAIL', disallowsContent ? 'blocked' : 'allowed');
  record(checks, 'robots.txt does NOT disallow /etc.clientlibs', !disallowsClientLibs ? 'PASS' : 'FAIL', disallowsClientLibs ? 'blocked' : 'allowed');
  const sitemapLine = robotsText.match(/^\s*sitemap\s*:\s*(\S+)/im);
  record(checks, 'robots.txt has Sitemap: directive', sitemapLine ? 'PASS' : 'WARN', sitemapLine?.[1] || 'absent', 'present');

  // sitemap.xml (fallback sitemap_index.xml)
  let sitemapText = '', sitemapStatus = 0, sitemapUrl = '/sitemap.xml';
  for (const path of ['/sitemap.xml', '/sitemap_index.xml']) {
    try {
      const r = await fetch(baseUrl + path);
      if (r.status === 200) { sitemapStatus = 200; sitemapText = await r.text(); sitemapUrl = path; break; }
      sitemapStatus = r.status;
    } catch {}
  }
  record(checks, `${sitemapUrl} returns 200`, sitemapStatus === 200 ? 'PASS' : 'FAIL', sitemapStatus, 200);
  const validXml = sitemapStatus === 200 && /<urlset[\s>]|<sitemapindex[\s>]/i.test(sitemapText);
  record(checks, `${sitemapUrl} is valid XML`, validXml ? 'PASS' : 'FAIL', validXml ? 'ok' : 'malformed', 'urlset|sitemapindex');
  const locs = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/gi)].map(m => m[1]);
  record(checks, `${sitemapUrl} has >= 1 <loc>`, locs.length > 0 ? 'PASS' : 'FAIL', locs.length, '>= 1');
  const hasContentPath = locs.some(u => u.includes('/content/'));
  record(checks, 'sitemap <loc> has NO /content/ paths', !hasContentPath ? 'PASS' : 'FAIL', hasContentPath ? 'found' : 'clean', 'no /content/');

  return checks;
}

export async function checkSeo(config) {
  printHeader('F · Technical SEO');

  const feDir = resolve(config._projectRoot, config.project.frontendModule || 'ui.frontend');
  const parse = await getParser(feDir);
  if (!parse) {
    console.log(c.yellow(`  node-html-parser not installed.  Run:  cd ${config.project.frontendModule || 'ui.frontend'} && npm install --save-dev node-html-parser`));
    return { skipped: true, reason: 'node-html-parser missing' };
  }

  const t = config.thresholds.seo;
  const base = config.aem.publishUrl.replace(/\/$/, '');
  const allChecks = [];
  for (const p of config.pages) {
    const url = base + p;
    console.log(c.dim(`  ${url}`));
    const pageChecks = await auditPage(url, parse, t);
    allChecks.push(...pageChecks);
  }
  console.log(c.dim(`  site-wide (robots.txt, sitemap.xml)`));
  allChecks.push(...await auditSite(base, config.pages));

  const outDir = join(config._reportsDir, 'seo');
  mkdirSync(outDir, { recursive: true });
  const reportPath = join(outDir, 'report.json');
  writeFileSync(reportPath, JSON.stringify(allChecks, null, 2));

  const failed = allChecks.filter(c => c.result === 'FAIL').length;
  return { passed: failed === 0, checks: allChecks, reportPath };
}
