import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG_FILE = 'quality-checks.config.json';

export function findProjectRoot(startDir = process.cwd()) {
  let dir = resolve(startDir);
  while (dir !== '/') {
    if (existsSync(join(dir, 'pom.xml'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function loadOrCreateConfig(projectRoot) {
  const configPath = join(projectRoot, CONFIG_FILE);
  if (!existsSync(configPath)) {
    const here = dirname(fileURLToPath(import.meta.url));
    const defaultPath = join(here, 'default-config.json');
    const defaults = readFileSync(defaultPath, 'utf8');
    writeFileSync(configPath, defaults);
    console.log(`Created ${CONFIG_FILE} with defaults at ${configPath}`);
  }
  const raw = readFileSync(configPath, 'utf8');
  const config = JSON.parse(raw);
  config._projectRoot = projectRoot;
  config._reportsDir = resolve(projectRoot, config.reports?.outputDir || './reports');
  mkdirSync(config._reportsDir, { recursive: true });
  return config;
}

export function expandEnv(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/\$\{([A-Z_][A-Z0-9_]*)\}/g, (_, key) => process.env[key] ?? '');
}
