---
name: aem-predeployment-checks
description: "Run ALL local pre-deployment quality checks for an AEM as a Cloud Service project (Maven archetype layout). Invoke this skill whenever the user mentions any of: 'run predeployment checks', 'run all checks', 'run quality checks', 'check code quality', 'check maven build', 'run sonar', 'check sonarqube', 'check lighthouse score', 'lighthouse audit', 'check accessibility', 'accessibility audit', 'a11y checks', 'wcag check', 'check seo', 'seo validation', 'seo audit', 'audit my AEM pages', 'quality checks before deploy', 'pre-deploy validation', 'run AEM checks', 'lint AEM frontend', 'BEM check', 'check clientlibs', 'core web vitals', 'check axe violations', 'AEM analyser', 'pmd check', 'spotbugs check', 'jacoco coverage'. Covers six categories: (A) Maven build quality — mvn verify on core/ + all/ with Checkstyle, SpotBugs, PMD, JaCoCo, AEM Analyser; (B) SonarCloud / SonarQube quality gate; (C) Frontend lint — ESLint, Stylelint BEM enforcement, ClientLib structure (allowProxy etc.); (D) Lighthouse — performance score + Core Web Vitals budgets; (E) Accessibility — WCAG 2.2 AA via pa11y + axe-core; (F) Technical SEO — title, meta, canonical, OG tags, robots.txt, sitemap. Runs against a local AEM SDK Publish instance (default localhost:4503) for runtime checks (D/E/F); checks A/B/C need no AEM instance. The skill produces a single PASS/FAIL summary table and exits non-zero if any check fails."
license: Apache-2.0
---

# AEM Pre-Deployment Quality Checks

A one-command quality gate for AEM as a Cloud Service projects (Maven archetype).
Runs every check developers normally have to remember individually — Maven build
quality, SonarCloud, frontend lint, Lighthouse, accessibility, technical SEO —
and produces a single PASS/FAIL table.

The same gates Cloud Manager runs internally, run locally before you push.

---

## Prerequisites

- **Node 20+** on PATH
- **Java 17+** and **Maven 3.9+** on PATH (for checks A, B)
- AEM SDK installed and Publish instance running on the configured port (for checks D–F)
- npm dev dependencies installed in `ui.frontend/`:
  ```bash
  cd ui.frontend
  npm install --save-dev lighthouse @lhci/cli pa11y-ci node-html-parser
  ```
- **SonarCloud account** + `SONAR_TOKEN` env var (only needed if check B is enabled in config)

---

## How Claude invokes this skill

Claude runs:

```bash
node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs [group]
```

from the AEM project root (where `pom.xml` lives) using the Bash tool with `cwd`
set to the project root. Optional `[group]` argument:

| `[group]` | Meaning |
|---|---|
| _(omitted)_ | Show interactive menu |
| `maven` / `1` | A) Maven build |
| `sonar` / `2` | B) SonarCloud |
| `frontend` / `3` | C) Frontend lint + clientlibs |
| `lh` / `4` | D) Lighthouse |
| `a11y` / `5` | E) Accessibility |
| `seo` / `6` | F) SEO |
| `code` / `7` | A + B + C |
| `runtime` / `8` | D + E + F |
| `all` / `9` | Everything |

If a user says e.g. "run accessibility checks", invoke with `a11y`. If they say
"run all quality checks" or anything generic, invoke with no argument so the
menu prompts them.

The skill auto-detects the project root by walking up from `cwd` looking for
`pom.xml`. It creates `quality-checks.config.json` in the project root on first
run if it doesn't exist.

For runtime checks (D, E, F) the orchestrator first does a 3-second probe of
`aem.publishUrl`. If unreachable, those three are skipped (not failed) with a
clear message — code checks still run.

---

## Customising checks

Edit `quality-checks.config.json` at the project root:

- `pages[]` — add your real AEM page paths (replace the placeholder samples)
- `thresholds.lighthouse.*` and `thresholds.budgets.*` — adjust to match team agreement
- `thresholds.maven.minLineCoverage` / `minBranchCoverage` — Cloud Manager floor is 50; team default here is 70 / 60
- `sonar.enabled` — set `false` to skip Sonar entirely (good default until the team has a SonarCloud project set up)
- `aem.publishUrl` — change if you run AEM on a non-standard port
- `reports.outputDir` — where reports land; defaults to `./reports` (already gitignored in `ui.frontend`)

---

## What each check covers

| Check | One-line | Detail |
|---|---|---|
| Maven build      | `mvn verify` on `core/` + `all/` with all quality plugins | [references/standards.md](references/standards.md) §Maven |
| SonarCloud       | `sonar:sonar` + poll the quality gate                     | [references/standards.md](references/standards.md) §SonarCloud |
| Frontend         | ESLint + Stylelint (BEM enforced) + clientlib `.content.xml` validation | [references/standards.md](references/standards.md) §Frontend |
| Lighthouse       | Per-page perf / a11y / BP / SEO scores + LCP / CLS / INP / TBT budgets | [references/standards.md](references/standards.md) §Lighthouse |
| Accessibility    | pa11y + axe-core, WCAG 2.2 AA, AEM author-mode selectors ignored | [references/standards.md](references/standards.md) §Accessibility |
| Technical SEO    | title / meta / canonical / OG / robots.txt / sitemap.xml  | [references/standards.md](references/standards.md) §Technical SEO |

---

## Graceful degradation

The skill never lets one broken thing block the rest:

| Condition | Effect |
|---|---|
| `mvn` not on PATH | Maven + Sonar + AEM Analyser → `SKIP` |
| `SONAR_TOKEN` not set | Sonar → `SKIP` (not `FAIL`) |
| `sonar.enabled = false` in config | Sonar → `SKIP` |
| AEM Publish unreachable | Lighthouse + a11y + SEO → `SKIP` with message |
| Chrome / Chromium not installed | Lighthouse + a11y → `SKIP`; SEO still runs (uses `fetch`) |
| `npm install` not run in `ui.frontend/` | Frontend + Lighthouse + a11y + SEO → `SKIP` with install hint |
| Individual check throws | That check → `ERROR`, others continue |

Exit code is `0` if every executed check passed, `1` if any failed.
Skipped checks don't fail the build.

---

## Reports

All reports land in `${project_root}/reports/`:

```
reports/
├── eslint.json
├── stylelint.json
├── lighthouse/
│   ├── <slug>.html             ← open in browser
│   └── <slug>.json
├── a11y/
│   └── report.json
└── seo/
    └── report.json
```

The project's existing `.gitignore` already excludes `reports/`.

---

## Dependencies

The skill scripts have **no npm dependencies of their own** — they shell out to
the tooling installed in `ui.frontend/node_modules/`:

- `lighthouse` (^12) — used by check D
- `@lhci/cli` (^0.15) — optional; check D uses lighthouse CLI directly so this isn't strictly required, but it's listed because the project's `audit:lh` script uses it
- `pa11y-ci` (^4) — used by check E
- `node-html-parser` — used by check F
- ESLint + Stylelint (already in `ui.frontend/devDependencies` from the archetype + earlier setup)

Standards reference: [references/standards.md](references/standards.md)
