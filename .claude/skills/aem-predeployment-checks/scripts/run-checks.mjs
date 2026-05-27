#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { findProjectRoot, loadOrCreateConfig } from './lib/config.mjs';
import { c, printHeader, printSummary } from './lib/format.mjs';
import { checkMaven } from './check-maven.mjs';
import { checkSonar } from './check-sonar.mjs';
import { checkFrontend } from './check-frontend.mjs';
import { checkLighthouse } from './check-lighthouse.mjs';
import { checkA11y } from './check-a11y.mjs';
import { checkSeo } from './check-seo.mjs';

const GROUPS = {
  '1': ['maven'],
  '2': ['sonar'],
  '3': ['frontend'],
  '4': ['lh'],
  '5': ['a11y'],
  '6': ['seo'],
  '7': ['maven', 'sonar', 'frontend'],
  '8': ['lh', 'a11y', 'seo'],
  '9': ['maven', 'sonar', 'frontend', 'lh', 'a11y', 'seo'],
  'maven':    ['maven'],
  'sonar':    ['sonar'],
  'frontend': ['frontend'],
  'lh':       ['lh'],
  'a11y':     ['a11y'],
  'seo':      ['seo'],
  'code':     ['maven', 'sonar', 'frontend'],
  'runtime':  ['lh', 'a11y', 'seo'],
  'all':      ['maven', 'sonar', 'frontend', 'lh', 'a11y', 'seo'],
};

const RUNTIME_CHECKS = new Set(['lh', 'a11y', 'seo']);

function printMenu(projectRoot) {
  const W = 53;
  const pad = (s) => s.padEnd(W);
  console.log('');
  console.log('┌' + '─'.repeat(W + 2) + '┐');
  console.log('│ ' + pad(c.bold('AEM Pre-Deployment Quality Checks')) + ' │');
  console.log('│ ' + pad(c.dim('Project root: ' + projectRoot.slice(-W + 15))) + ' │');
  console.log('├' + '─'.repeat(W + 2) + '┤');
  console.log('│ ' + pad(c.bold('Code checks (no AEM instance needed)')) + ' │');
  console.log('│ ' + pad('  1) Maven build  — compile, tests, analyser, PMD,') + ' │');
  console.log('│ ' + pad('                    Checkstyle, SpotBugs, JaCoCo') + ' │');
  console.log('│ ' + pad('  2) SonarQube    — sonar:sonar + quality gate') + ' │');
  console.log('│ ' + pad('  3) Frontend     — ESLint + Stylelint + clientlibs') + ' │');
  console.log('│ ' + pad('') + ' │');
  console.log('│ ' + pad(c.bold('Runtime checks (AEM Publish must be running)')) + ' │');
  console.log('│ ' + pad('  4) Lighthouse   — perf + Core Web Vitals') + ' │');
  console.log('│ ' + pad('  5) Accessibility— WCAG 2.2 AA (pa11y + axe)') + ' │');
  console.log('│ ' + pad('  6) SEO          — canonical, meta, sitemap, OG') + ' │');
  console.log('│ ' + pad('') + ' │');
  console.log('│ ' + pad('  7) All code checks     (1 + 2 + 3)') + ' │');
  console.log('│ ' + pad('  8) All runtime checks  (4 + 5 + 6)') + ' │');
  console.log('│ ' + pad('  9) Everything          (1 through 6)') + ' │');
  console.log('└' + '─'.repeat(W + 2) + '┘');
}

async function isAemReachable(url, timeoutMs = 3000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'manual' });
    clearTimeout(t);
    return r.status < 500;
  } catch {
    clearTimeout(t);
    return false;
  }
}

function row(name, status, detail) { return { name, status, detail }; }
function divider() { return { divider: true }; }

function toRows(name, res) {
  if (!res) return [row(name, 'ERROR', 'not run')];
  if (res.skipped) return [row(name, 'SKIP', res.reason || '')];
  if (res.error)   return [row(name, 'ERROR', String(res.error).slice(0, 60))];

  switch (name) {
    case 'maven': {
      const p = res.phases;
      const rows = [];
      rows.push(row('Maven build',          p.compile?.passed ? 'PASS' : 'FAIL', p.compile?.passed ? 'BUILD SUCCESS' : 'BUILD FAILURE'));
      rows.push(row('JUnit tests',          p.tests?.passed   ? 'PASS' : 'FAIL', `${p.tests?.ran ?? 0} ran, ${p.tests?.failed ?? 0} failed, ${p.tests?.errors ?? 0} errors`));
      rows.push(row('Checkstyle',           p.checkstyle?.passed ? 'PASS' : 'FAIL', `${p.checkstyle?.violations ?? 0} violations`));
      rows.push(row('SpotBugs',             p.spotbugs?.passed   ? 'PASS' : 'FAIL', `${p.spotbugs?.bugs ?? 0} bugs`));
      rows.push(row('PMD',                  p.pmd?.passed        ? 'PASS' : 'FAIL', `${p.pmd?.violations ?? 0} violations`));
      if (p.jacoco?.available) {
        const lc = p.jacoco.lineCoverage; const bc = p.jacoco.branchCoverage;
        rows.push(row('JaCoCo line coverage', (lc ?? 0) >= 70 ? 'PASS' : 'FAIL', lc != null ? `${lc.toFixed(1)}% (threshold 70%)` : 'n/a'));
        rows.push(row('JaCoCo branch coverage', (bc ?? 0) >= 60 ? 'PASS' : 'FAIL', bc != null ? `${bc.toFixed(1)}% (threshold 60%)` : 'n/a'));
      }
      rows.push(row('AEM Analyser',         p.aemanalyser?.passed ? 'PASS' : 'FAIL', `${p.aemanalyser?.errors?.length ?? 0} errors, ${p.aemanalyser?.warnings?.length ?? 0} warns`));
      rows.push(row('FileVault package',    p.filevault?.passed   ? 'PASS' : 'FAIL', `${p.filevault?.errors?.length ?? 0} errors`));
      return rows;
    }
    case 'sonar': {
      const status = res.passed ? 'PASS' : (res.qualityGate === 'NONE' ? 'ERROR' : 'FAIL');
      const detail = res.qualityGate === 'OK' ? 'OK' : (res.qualityGate || res.error || 'unknown');
      return [row('SonarCloud quality gate', status, detail)];
    }
    case 'frontend': {
      const rows = [];
      rows.push(row('ESLint',               res.eslint?.passed    ? 'PASS' : 'FAIL', `${res.eslint?.errorCount ?? 0} errors, ${res.eslint?.warningCount ?? 0} warns`));
      rows.push(row('Stylelint / BEM',      res.stylelint?.passed ? 'PASS' : 'FAIL', `${res.stylelint?.errorCount ?? 0} errors, ${res.stylelint?.bemViolations?.length ?? 0} BEM`));
      rows.push(row('ClientLib structure',  res.clientlibs?.passed? 'PASS' : 'FAIL', `${res.clientlibs?.checked ?? 0} checked, ${res.clientlibs?.issues?.length ?? 0} issues`));
      return rows;
    }
    case 'lh': {
      const rows = [];
      for (const p of (res.pages || [])) {
        if (p.error) { rows.push(row(`LH ${p.url}`, 'ERROR', p.error.slice(0, 50))); continue; }
        const s = p.scores; const b = p.budgets;
        rows.push(row(`LH perf  ${p.url.slice(-26)}`,   (s.performance   ?? 0) >= 0.70 ? 'PASS' : 'FAIL', s.performance   != null ? s.performance.toFixed(2) : 'n/a'));
        rows.push(row(`LH a11y  ${p.url.slice(-26)}`,   (s.accessibility ?? 0) >= 0.90 ? 'PASS' : 'FAIL', s.accessibility != null ? s.accessibility.toFixed(2) : 'n/a'));
        rows.push(row(`LH SEO   ${p.url.slice(-26)}`,   (s.seo           ?? 0) >= 0.85 ? 'PASS' : 'FAIL', s.seo           != null ? s.seo.toFixed(2)         : 'n/a'));
        rows.push(row(`LH CWV   ${p.url.slice(-26)}`,   (b.lcp ?? 0) <= 2500 && (b.cls ?? 0) <= 0.10 ? 'PASS' : 'FAIL', `LCP ${Math.round(b.lcp ?? 0)}ms CLS ${(b.cls ?? 0).toFixed(2)}`));
      }
      return rows;
    }
    case 'a11y': {
      return [row('WCAG 2.2 AA', res.passed ? 'PASS' : 'FAIL', `${res.totalViolations ?? 0} violations across ${res.byPage?.length ?? 0} pages`)];
    }
    case 'seo': {
      const total = (res.checks || []).length;
      const passed = (res.checks || []).filter(c => c.result === 'PASS').length;
      const failed = (res.checks || []).filter(c => c.result === 'FAIL').length;
      return [row('Technical SEO', res.passed ? 'PASS' : 'FAIL', `${passed}/${total} checks passed, ${failed} failed`)];
    }
    default:
      return [row(name, res.passed ? 'PASS' : 'FAIL', '')];
  }
}

async function promptMenu() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Enter number (1–9): ');
  rl.close();
  return answer.trim();
}

async function main() {
  const root = findProjectRoot();
  if (!root) {
    console.error(c.red('No pom.xml found by walking up from cwd. Run this from inside an AEM Maven project.'));
    process.exit(2);
  }

  const config = loadOrCreateConfig(root);
  const arg = (process.argv[2] || '').toLowerCase();

  let groupKey = arg;
  if (!arg) {
    printMenu(root);
    groupKey = await promptMenu();
  }

  const checks = GROUPS[groupKey];
  if (!checks) {
    console.error(c.red(`Unknown group: ${groupKey}. Use 1-9, or maven|sonar|frontend|lh|a11y|seo|code|runtime|all.`));
    process.exit(2);
  }

  if (checks.some(k => RUNTIME_CHECKS.has(k))) {
    process.stdout.write(c.dim(`Checking AEM Publish at ${config.aem.publishUrl} … `));
    const ok = await isAemReachable(config.aem.publishUrl);
    console.log(ok ? c.green('reachable') : c.red('UNREACHABLE'));
    if (!ok) {
      console.log(c.yellow('  Skipping runtime checks (lh / a11y / seo). Start the AEM SDK Publish instance and retry.'));
      for (const k of [...checks]) {
        if (RUNTIME_CHECKS.has(k)) checks.splice(checks.indexOf(k), 1);
      }
      if (checks.length === 0) {
        console.log(c.dim('Nothing left to run.'));
        process.exit(1);
      }
    }
  }

  const results = {};
  for (const name of checks) {
    try {
      switch (name) {
        case 'maven':    results.maven    = await checkMaven(config); break;
        case 'sonar':    results.sonar    = await checkSonar(config); break;
        case 'frontend': results.frontend = await checkFrontend(config); break;
        case 'lh':       results.lh       = await checkLighthouse(config); break;
        case 'a11y':     results.a11y     = await checkA11y(config); break;
        case 'seo':      results.seo      = await checkSeo(config); break;
      }
    } catch (err) {
      results[name] = { error: err.message || String(err) };
      console.error(c.red(`  [${name}] threw: ${err.message}`));
    }
  }

  // Summary
  printHeader('SUMMARY');
  const rows = [];
  for (const name of checks) {
    rows.push(...toRows(name, results[name]));
  }
  rows.push(divider());

  const failed = rows.filter(r => !r.divider && (r.status === 'FAIL' || r.status === 'ERROR')).length;
  const skipped = rows.filter(r => !r.divider && r.status === 'SKIP').length;
  const total = rows.filter(r => !r.divider).length;
  rows.push(row('OVERALL', failed === 0 ? 'PASS' : 'FAIL', failed === 0 ? `${total - skipped} checks passed` : `${failed} check(s) failed`));

  printSummary(rows);
  console.log('');
  console.log(c.dim('Reports saved to: ' + config._reportsDir));

  process.exit(failed === 0 ? 0 : 1);
}

main().catch(err => {
  console.error(c.red('FATAL: ' + (err.stack || err.message || err)));
  process.exit(2);
});
