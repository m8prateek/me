import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { c, printHeader } from './lib/format.mjs';

export async function checkA11y(config) {
  printHeader('E · Accessibility (WCAG 2.2 AA, axe-core)');

  const feDir = resolve(config._projectRoot, config.project.frontendModule || 'ui.frontend');
  if (!existsSync(join(feDir, 'node_modules/pa11y-ci'))) {
    console.log(c.yellow(`  pa11y-ci not installed.  Run:  cd ${config.project.frontendModule || 'ui.frontend'} && npm install`));
    return { skipped: true, reason: 'pa11y-ci not installed' };
  }

  const outDir = join(config._reportsDir, 'a11y');
  mkdirSync(outDir, { recursive: true });

  const pa11yConfig = {
    defaults: {
      standard: 'WCAG2AA',
      runners: ['axe'],
      ignore: [
        '.cq-Overlay',
        '.cq-Placeholder',
        '#ContextHubSurface',
        '[data-emptytext]',
        '.cq-WCMMode',
        '.editor-global-bar',
      ],
      wait: 1000,
      timeout: 30000,
      chromeLaunchConfig: { args: ['--no-sandbox'] },
      reporter: 'json',
    },
    urls: config.pages.map(p => config.aem.publishUrl.replace(/\/$/, '') + p),
    threshold: 0,
  };

  const tmpConfigPath = join(tmpdir(), `pa11yci-${Date.now()}.json`);
  writeFileSync(tmpConfigPath, JSON.stringify(pa11yConfig, null, 2));

  console.log(c.dim(`  pa11y-ci against ${config.pages.length} page(s) …`));
  const r = spawnSync('npx', ['pa11y-ci', '--config', tmpConfigPath, '--json'], {
    cwd: feDir,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  try { unlinkSync(tmpConfigPath); } catch {}

  const stdout = r.stdout || '';
  let parsed = null;
  const first = stdout.indexOf('{');
  if (first >= 0) {
    try { parsed = JSON.parse(stdout.slice(first)); } catch {}
  }

  const reportPath = join(outDir, 'report.json');

  if (!parsed) {
    const errFile = join(outDir, 'pa11y-stdout.txt');
    writeFileSync(errFile, stdout + '\n---STDERR---\n' + (r.stderr || ''));
    return { passed: false, error: 'pa11y-ci output unparseable (see ' + errFile + ')' };
  }

  writeFileSync(reportPath, JSON.stringify(parsed, null, 2));

  let totalViolations = 0;
  const byPage = [];
  for (const [url, page] of Object.entries(parsed.results || {})) {
    const violations = (Array.isArray(page) ? page : []).filter(i => i.type === 'error').map(i => ({
      code: i.code,
      message: i.message,
      selector: i.selector,
      impact: i.runnerExtras?.impact || 'error',
    }));
    totalViolations += violations.length;
    byPage.push({ url, violations });
  }

  return { passed: totalViolations === 0, totalViolations, byPage, reportPath };
}
