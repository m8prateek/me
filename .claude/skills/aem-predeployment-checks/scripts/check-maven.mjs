import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { c, printHeader } from './lib/format.mjs';

function which(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0;
}

function mvn(args, cwd) {
  const r = spawnSync('mvn', [...args, '--no-transfer-progress', '--batch-mode'],
    { cwd, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  return { stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

function parseTests(output) {
  let last = null;
  const re = /Tests run: (\d+), Failures: (\d+), Errors: (\d+)/g;
  let m;
  while ((m = re.exec(output)) !== null) {
    last = { ran: +m[1], failed: +m[2], errors: +m[3] };
  }
  if (!last) return { ran: 0, failed: 0, errors: 0, passed: true };
  return { ...last, passed: last.failed === 0 && last.errors === 0 };
}

function parseCheckstyle(output) {
  const m = output.match(/You have (\d+) Checkstyle violations?/);
  const violations = m ? +m[1] : 0;
  return { passed: violations === 0, violations };
}

function parseSpotBugs(output) {
  const m = output.match(/SpotBugs Found (\d+) bug/i) || output.match(/Total bugs: (\d+)/);
  const bugs = m ? +m[1] : 0;
  return { passed: bugs === 0, bugs };
}

function parsePmd(output) {
  const m = output.match(/PMD [\d.]+ has found (\d+) violation/);
  const violations = m ? +m[1] : 0;
  return { passed: violations === 0, violations };
}

function parseJacocoReport(projectRoot, coreModule) {
  const xmlPath = join(projectRoot, coreModule, 'target/site/jacoco/jacoco.xml');
  if (!existsSync(xmlPath)) {
    return { available: false, line: null, branch: null };
  }
  const xml = readFileSync(xmlPath, 'utf8');
  // Root-level totals sit between the last </package> and </report>. Grab that
  // tail segment and take the LAST LINE/BRANCH counters in it, which are the
  // report-wide totals (not per-package).
  const reportEnd = xml.lastIndexOf('</report>');
  const lastPkgEnd = xml.lastIndexOf('</package>');
  const segment = (lastPkgEnd > 0 && reportEnd > lastPkgEnd)
    ? xml.slice(lastPkgEnd, reportEnd)
    : xml.slice(-2000);
  const ratio = (m, c) => (m + c) === 0 ? 100 : (c / (m + c)) * 100;
  let line = null, branch = null;
  const re = /<counter type="(LINE|BRANCH)" missed="(\d+)" covered="(\d+)"\/>/g;
  let m;
  while ((m = re.exec(segment)) !== null) {
    const r = ratio(+m[2], +m[3]);
    if (m[1] === 'LINE') line = r;
    else if (m[1] === 'BRANCH') branch = r;
  }
  return { available: true, line, branch };
}

function parseAemAnalyser(output) {
  const errors = [];
  const warnings = [];
  const re = /\[(ERROR|WARN)\][^\n]*(aemanalyser|AEM Analyser|sling-feature)[^\n]*/gi;
  let m;
  while ((m = re.exec(output)) !== null) {
    (m[1].toUpperCase() === 'ERROR' ? errors : warnings).push(m[0].slice(0, 200));
  }
  return { passed: errors.length === 0, errors, warnings };
}

function parseFilevault(output) {
  const errors = [];
  const re = /\[ERROR\][^\n]*filevault[^\n]*/gi;
  let m;
  while ((m = re.exec(output)) !== null) errors.push(m[0].slice(0, 200));
  return { passed: errors.length === 0, errors };
}

export async function checkMaven(config) {
  printHeader('A · Maven build + opinion gates (Checkstyle / SpotBugs / PMD / JaCoCo)');

  if (!which('mvn')) {
    console.log(c.yellow('  mvn not found on PATH. Install Maven or set JAVA_HOME / M2_HOME.'));
    return { skipped: true, reason: 'mvn not on PATH' };
  }

  const root = config._projectRoot;
  const coreModule = config.project.coreModule || 'core';
  const profileArgs = (config.project.mavenProfiles?.length
    ? ['-P', config.project.mavenProfiles.join(',')]
    : []);

  // ── PHASE 1 — pipeline-parity build ────────────────────────────────────────
  //   Triggers (in core/): compile, surefire tests, bnd, JaCoCo report.
  //   Triggers (in all/):  filevault package + AEM Analyser (strict).
  console.log(c.dim(`  mvn verify -pl ${coreModule},all -am  (running …)`));
  const verify = mvn(['verify', '-pl', `${coreModule},all`, '-am', ...profileArgs], root);
  const verifyOutput = verify.stdout;
  const buildSuccess = /BUILD SUCCESS/.test(verifyOutput);

  // ── PHASE 2 — opinion gates (decoupled from verify) ────────────────────────
  //   These plugins are pinned in pluginManagement but not phase-bound. We invoke
  //   them explicitly so the skill enforces the team's stricter rules without
  //   slowing down every developer's mvn install / IDE Maven sync.
  console.log(c.dim(`  mvn checkstyle:check spotbugs:check pmd:check pmd:cpd-check jacoco:check -pl ${coreModule}  (running …)`));
  const lint = mvn([
    'checkstyle:check',
    'spotbugs:check',
    'pmd:check',
    'pmd:cpd-check',
    'jacoco:check',
    '-pl', coreModule,
    `-Djacoco.line.coverage=${(config.thresholds.maven.minLineCoverage / 100).toFixed(2)}`,
    `-Djacoco.branch.coverage=${(config.thresholds.maven.minBranchCoverage / 100).toFixed(2)}`,
    ...profileArgs,
  ], root);

  const combined = verifyOutput + '\n' + (lint.stdout || '');

  const tests       = parseTests(verifyOutput);
  const checkstyle  = parseCheckstyle(combined);
  const spotbugs    = parseSpotBugs(combined);
  const pmd         = parsePmd(combined);
  const jacocoData  = parseJacocoReport(root, coreModule);
  const aemanalyser = parseAemAnalyser(verifyOutput);
  const filevault   = parseFilevault(verifyOutput);

  const t = config.thresholds.maven;
  const jacocoPassed =
    !jacocoData.available ||
    ((jacocoData.line   == null || jacocoData.line   >= t.minLineCoverage) &&
     (jacocoData.branch == null || jacocoData.branch >= t.minBranchCoverage));

  const passed = buildSuccess &&
    tests.passed &&
    (!t.failOnCheckstyleViolation || checkstyle.passed) &&
    (!t.failOnSpotBugsViolation   || spotbugs.passed) &&
    (!t.failOnPmdViolation        || pmd.passed) &&
    jacocoPassed &&
    aemanalyser.passed &&
    filevault.passed;

  return {
    passed,
    phases: {
      compile: { passed: buildSuccess, errorCount: buildSuccess ? 0 : 1 },
      tests,
      checkstyle,
      spotbugs,
      pmd,
      jacoco: {
        passed: jacocoPassed,
        lineCoverage: jacocoData.line,
        branchCoverage: jacocoData.branch,
        available: jacocoData.available,
      },
      aemanalyser,
      filevault,
    },
  };
}
