import { spawnSync } from 'node:child_process';
import { c, printHeader } from './lib/format.mjs';
import { expandEnv } from './lib/config.mjs';

function which(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0;
}

async function pollTask(taskUrl, token, timeoutMs = 60_000) {
  const headers = token ? { Authorization: 'Basic ' + Buffer.from(token + ':').toString('base64') } : {};
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(taskUrl, { headers });
      if (res.ok) {
        const data = await res.json();
        const status = data?.task?.status;
        if (status === 'SUCCESS' || status === 'FAILED' || status === 'CANCELED') {
          return { status, analysisId: data.task.analysisId, componentKey: data.task.componentKey };
        }
      }
    } catch {
      // retry
    }
    await new Promise(r => setTimeout(r, 3000));
  }
  return { status: 'TIMEOUT' };
}

async function fetchQualityGate(host, projectKey, token) {
  const url = `${host.replace(/\/$/, '')}/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
  const headers = token ? { Authorization: 'Basic ' + Buffer.from(token + ':').toString('base64') } : {};
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  return await res.json();
}

export async function checkSonar(config) {
  printHeader('B · SonarCloud quality gate');

  if (!config.sonar?.enabled) {
    console.log(c.yellow('  Sonar disabled in quality-checks.config.json (sonar.enabled = false).'));
    return { skipped: true, reason: 'sonar.enabled = false' };
  }

  const token = expandEnv(config.sonar.token);
  if (!token) {
    console.log(c.yellow('  SONAR_TOKEN not set. Export it:  export SONAR_TOKEN=<your-token>'));
    return { skipped: true, reason: 'SONAR_TOKEN not set' };
  }

  if (!which('mvn')) {
    console.log(c.yellow('  mvn not found on PATH.'));
    return { skipped: true, reason: 'mvn not on PATH' };
  }

  const sonarHost = config.sonar.host || 'https://sonarcloud.io';
  const args = [
    'sonar:sonar',
    `-Dsonar.projectKey=${config.sonar.projectKey}`,
    `-Dsonar.organization=${config.sonar.organization}`,
    `-Dsonar.token=${token}`,
    `-Dsonar.host.url=${sonarHost}`,
    `-Dsonar.coverage.jacoco.xmlReportPaths=${config.project.coreModule || 'core'}/target/site/jacoco/jacoco.xml`,
    '--no-transfer-progress',
    '--batch-mode',
  ];

  console.log(c.dim(`  mvn sonar:sonar  (host: ${sonarHost})`));
  const r = spawnSync('mvn', args, { cwd: config._projectRoot, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');

  const taskUrlMatch = out.match(/More about the report processing at\s*(https?:\/\/\S+)/) ||
                       out.match(/(https?:\/\/[^\s]+\/api\/ce\/task\?id=[A-Za-z0-9_-]+)/);
  if (!taskUrlMatch) {
    return { passed: false, qualityGate: 'NONE', error: 'ANALYSIS task URL not found in Maven output' };
  }
  const taskUrl = taskUrlMatch[1];

  console.log(c.dim(`  Polling ${taskUrl} …`));
  const task = await pollTask(taskUrl, token);
  if (task.status !== 'SUCCESS') {
    return { passed: false, qualityGate: 'NONE', error: `Sonar task status: ${task.status}` };
  }

  const gate = await fetchQualityGate(sonarHost, config.sonar.projectKey, token);
  if (!gate?.projectStatus) {
    return { passed: false, qualityGate: 'NONE', error: 'Quality gate not available' };
  }

  const conditions = (gate.projectStatus.conditions || []).map(co => ({
    metric: co.metricKey,
    status: co.status,
    actual: co.actualValue,
    threshold: co.errorThreshold,
    comparator: co.comparator,
  }));
  const dashboardUrl = `${sonarHost.replace(/\/$/, '')}/project/overview?id=${encodeURIComponent(config.sonar.projectKey)}`;
  const passed = gate.projectStatus.status === 'OK';

  if (!passed) console.log(c.dim('  Dashboard: ' + dashboardUrl));

  return {
    passed,
    qualityGate: gate.projectStatus.status,
    conditions,
    dashboardUrl,
  };
}
