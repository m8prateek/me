import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { c, printHeader } from './lib/format.mjs';

function runEslint(feDir, reportPath) {
  const args = ['eslint', 'src/', '--ext', '.js,.ts,.tsx,.mjs', '--format', 'json'];
  const r = spawnSync('npx', args, { cwd: feDir, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  const stdout = r.stdout || '';
  // eslint exits non-zero on lint failures; stdout still contains JSON
  let results = [];
  try {
    const first = stdout.indexOf('[');
    if (first >= 0) results = JSON.parse(stdout.slice(first));
  } catch {
    return { ok: false, errorCount: -1, warningCount: -1, raw: stdout, stderr: r.stderr };
  }
  writeFileSync(reportPath, JSON.stringify(results, null, 2));
  let errorCount = 0, warningCount = 0;
  for (const f of results) {
    errorCount += f.errorCount || 0;
    warningCount += f.warningCount || 0;
  }
  return { ok: true, errorCount, warningCount };
}

function runStylelint(feDir, reportPath) {
  const args = ['stylelint', 'src/**/*.{css,scss}', '--formatter', 'json'];
  const r = spawnSync('npx', args, { cwd: feDir, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  const stdout = r.stdout || '';
  let results = [];
  try {
    const first = stdout.indexOf('[');
    if (first >= 0) results = JSON.parse(stdout.slice(first));
  } catch {
    return { ok: false, errorCount: -1, bemViolations: [], raw: stdout, stderr: r.stderr };
  }
  writeFileSync(reportPath, JSON.stringify(results, null, 2));
  let errorCount = 0;
  const bemViolations = [];
  for (const f of results) {
    for (const w of (f.warnings || [])) {
      if (w.severity === 'error') {
        errorCount += 1;
        if (w.rule === 'selector-class-pattern') {
          bemViolations.push({ file: f.source, line: w.line, text: w.text });
        }
      }
    }
  }
  return { ok: true, errorCount, bemViolations };
}

function walkDirs(root, maxDepth, depth = 0) {
  const out = [];
  if (depth > maxDepth) return out;
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.isDirectory()) {
      const full = join(root, e.name);
      out.push(full);
      out.push(...walkDirs(full, maxDepth, depth + 1));
    }
  }
  return out;
}

function checkClientLibs(projectRoot) {
  const issues = [];
  let checked = 0;
  const appsRoot = join(projectRoot, 'ui.apps/src/main/content/jcr_root/apps');
  if (!existsSync(appsRoot)) {
    return { passed: true, checked: 0, issues: [{ folder: appsRoot, msg: 'apps/ tree not present — skipped' }] };
  }
  for (const dir of walkDirs(appsRoot, 4)) {
    if (!/[\\/]clientlibs[\\/][^\\/]+$/.test(dir)) continue;
    if (!statSync(dir).isDirectory()) continue;
    checked += 1;
    const xmlPath = join(dir, '.content.xml');
    if (!existsSync(xmlPath)) { issues.push({ folder: dir, msg: '.content.xml missing' }); continue; }
    const xml = readFileSync(xmlPath, 'utf8');
    if (!/jcr:primaryType="cq:ClientLibraryFolder"/.test(xml)) {
      issues.push({ folder: dir, msg: 'jcr:primaryType must be cq:ClientLibraryFolder' });
    }
    if (!/\bcategories="\[/.test(xml)) {
      issues.push({ folder: dir, msg: 'categories property missing' });
    }
    if (!/allowProxy="\{Boolean\}true"/.test(xml)) {
      issues.push({ folder: dir, msg: 'allowProxy="{Boolean}true" missing (required for AEMaaCS proxy)' });
    }
    const hasJsTxt = existsSync(join(dir, 'js.txt'));
    const hasCssTxt = existsSync(join(dir, 'css.txt'));
    if (!hasJsTxt && !hasCssTxt) {
      issues.push({ folder: dir, msg: 'neither js.txt nor css.txt present' });
    }
  }
  return { passed: issues.length === 0, checked, issues };
}

export async function checkFrontend(config) {
  printHeader('C · Frontend lint + clientlib structure');

  const feDir = resolve(config._projectRoot, config.project.frontendModule || 'ui.frontend');
  if (!existsSync(join(feDir, 'package.json'))) {
    console.log(c.yellow('  ui.frontend/package.json not found.'));
    return { skipped: true, reason: 'no package.json' };
  }
  if (!existsSync(join(feDir, 'node_modules'))) {
    console.log(c.yellow(`  node_modules missing.  Run:  cd ${config.project.frontendModule || 'ui.frontend'} && npm install`));
    return { skipped: true, reason: 'npm deps missing' };
  }

  mkdirSync(config._reportsDir, { recursive: true });
  const eslintReport = join(config._reportsDir, 'eslint.json');
  const stylelintReport = join(config._reportsDir, 'stylelint.json');

  console.log(c.dim('  Running ESLint …'));
  const eslint = runEslint(feDir, eslintReport);
  console.log(c.dim('  Running Stylelint …'));
  const stylelint = runStylelint(feDir, stylelintReport);
  console.log(c.dim('  Validating clientlib folders …'));
  const clientlibs = checkClientLibs(config._projectRoot);

  const t = config.thresholds.frontend;
  const passed =
    (!t.failOnEslintError    || (eslint.ok    && eslint.errorCount    === 0)) &&
    (!t.failOnStylelintError || (stylelint.ok && stylelint.errorCount === 0)) &&
    clientlibs.passed;

  return {
    passed,
    eslint: {
      passed: eslint.ok && eslint.errorCount === 0,
      errorCount: eslint.errorCount,
      warningCount: eslint.warningCount,
      reportPath: eslintReport,
    },
    stylelint: {
      passed: stylelint.ok && stylelint.errorCount === 0,
      errorCount: stylelint.errorCount,
      bemViolations: stylelint.bemViolations,
      reportPath: stylelintReport,
    },
    clientlibs,
  };
}
