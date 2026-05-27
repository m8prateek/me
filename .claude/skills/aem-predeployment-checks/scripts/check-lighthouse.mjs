import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { c, printHeader } from './lib/format.mjs';

function safeJSON(s) {
  try { return JSON.parse(s); } catch { return null; }
}

function urlToSlug(u) {
  return u.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
}

function runLighthouse(feDir, url) {
  const args = [
    'lighthouse',
    url,
    '--quiet',
    '--output=json',
    '--output=html',
    '--chrome-flags=--no-sandbox --headless',
    '--form-factor=desktop',
    '--screenEmulation.disabled',
    '--throttling-method=simulate',
    '--only-categories=performance,accessibility,best-practices,seo',
  ];
  const r = spawnSync('npx', args, { cwd: feDir, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 });
  return { stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

function extractReports(stdout) {
  const jsonStart = stdout.indexOf('{\n  "lighthouseVersion"');
  if (jsonStart < 0) return { json: null, html: null };
  let depth = 0;
  let jsonEnd = -1;
  for (let i = jsonStart; i < stdout.length; i += 1) {
    if (stdout[i] === '{') depth += 1;
    else if (stdout[i] === '}') {
      depth -= 1;
      if (depth === 0) { jsonEnd = i + 1; break; }
    }
  }
  if (jsonEnd < 0) return { json: null, html: null };
  const jsonBlob = stdout.slice(jsonStart, jsonEnd);
  const html = stdout.slice(jsonEnd).trim();
  return { json: safeJSON(jsonBlob), html: html.startsWith('<') ? html : null };
}

export async function checkLighthouse(config) {
  printHeader('D · Lighthouse — performance & Core Web Vitals');

  const feDir = resolve(config._projectRoot, config.project.frontendModule || 'ui.frontend');
  if (!existsSync(join(feDir, 'node_modules/lighthouse'))) {
    console.log(c.yellow(`  lighthouse not installed.  Run:  cd ${config.project.frontendModule || 'ui.frontend'} && npm install`));
    return { skipped: true, reason: 'lighthouse not installed' };
  }

  const outDir = join(config._reportsDir, 'lighthouse');
  mkdirSync(outDir, { recursive: true });

  const t = config.thresholds.lighthouse;
  const b = config.thresholds.budgets;
  const pageResults = [];

  for (const path of config.pages) {
    const url = config.aem.publishUrl.replace(/\/$/, '') + path;
    console.log(c.dim(`  ${url}`));
    const r = runLighthouse(feDir, url);
    const { json, html } = extractReports(r.stdout);
    if (!json) {
      pageResults.push({ url, passed: false, error: 'Lighthouse JSON parse failed', reportPath: null });
      continue;
    }
    const slug = urlToSlug(url);
    const htmlPath = join(outDir, `${slug}.html`);
    const jsonPath = join(outDir, `${slug}.json`);
    if (html) writeFileSync(htmlPath, html);
    writeFileSync(jsonPath, JSON.stringify(json, null, 2));

    const cat = json.categories || {};
    const audits = json.audits || {};
    const scores = {
      performance:    cat.performance?.score ?? null,
      accessibility:  cat.accessibility?.score ?? null,
      bestPractices:  cat['best-practices']?.score ?? null,
      seo:            cat.seo?.score ?? null,
    };
    const budgets = {
      lcp: audits['largest-contentful-paint']?.numericValue ?? null,
      cls: audits['cumulative-layout-shift']?.numericValue ?? null,
      inp: audits['interaction-to-next-paint']?.numericValue ?? null,
      tbt: audits['total-blocking-time']?.numericValue ?? null,
    };
    const fail =
      (scores.performance   !== null && scores.performance   < t.performance) ||
      (scores.accessibility !== null && scores.accessibility < t.accessibility) ||
      (scores.bestPractices !== null && scores.bestPractices < t.bestPractices) ||
      (scores.seo           !== null && scores.seo           < t.seo) ||
      (budgets.lcp !== null && budgets.lcp > b.lcp) ||
      (budgets.cls !== null && budgets.cls > b.cls) ||
      (budgets.inp !== null && budgets.inp > b.inp) ||
      (budgets.tbt !== null && budgets.tbt > b.tbt);

    pageResults.push({ url, scores, budgets, passed: !fail, reportPath: htmlPath });
  }

  const passed = pageResults.every(p => p.passed);
  return { passed, pages: pageResults };
}
