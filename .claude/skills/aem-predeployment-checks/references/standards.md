# Quality Standards Reference

Every threshold this skill enforces, with its rationale. Read this when a check
fails and you need to decide whether to fix the code or adjust the bar.

---

## Maven / Java (script A)

### Checkstyle — zero violations
Enforces AEM Java coding standards: Javadoc on public API, no `System.out`, no
`printStackTrace()`, package naming convention, forbidden imports (`sun.*`,
`com.sun.*`). Caught at source-code level. The ruleset lives at
`parent/checkstyle.xml`; suppress per-instance with `@SuppressWarnings("checkstyle:RuleName")`.

### SpotBugs — zero bugs
Bytecode analysis after `mvn compile`. Catches null dereferences, OSGi service
binding mistakes, resource leaks in Sling adapters, equals/hashCode contract
violations. Default exclude file (`parent/spotbugs-exclude.xml`) already silences
Sling-Model "unwritten field" false positives.

### PMD — zero violations
AST-level rules. Catches unused private members (excluded for Sling Model
injection fields), empty catch blocks, unnecessary object creation. The ruleset
forbids legacy AEM APIs (`com.day.cq.dam.api.AssetManager`,
`javax.jcr.observation.EventListener`, `org.osgi.service.event.EventHandler`).

### JaCoCo — line ≥ 70 %, branch ≥ 60 %
Cloud Manager's deployment gate requires ≥ 50 % line. The team standard is 70 %
because anything lower means significant Sling Model / OSGi-service logic is
untested. Servlets, filters, listeners, schedulers are excluded — they're
HTTP-reachable and belong in integration tests.

### AEM Analyser — zero ERRORs
What Cloud Manager runs before deployment. Catches:
- Unsatisfied OSGi `Import-Package` / `Require-Capability` against the AEMaaCS
  SDK feature model (the #1 reason a local build passes but Cloud Manager fails).
- `Sling-Bundle-Resources` collisions and out-of-bounds paths.
- API-region violations (use of `internal` packages from `global` consumers).
- `repoinit` syntax errors and references to non-existent principals.
- OSGi configurations for PIDs no bundle in the feature provides.
- Bundles that ship JCR content (forbidden — content goes in content packages).

### FileVault — zero ERRORs
Content-package filter and node-type validation. Wrong filter scope or invalid
JCR types fail here before they get to Cloud Manager.

---

## SonarCloud (script B)

### Quality gate — must be `OK`
Cloud Manager runs SonarQube 9.9 internally before deployment. This skill runs
the same scanner against SonarCloud with the same `projectKey`, so developers
get matched feedback locally. The default gate covers:
- Bugs: 0 new
- Vulnerabilities: 0 new (any severity)
- Code Smells: rating A on new code
- Coverage: ≥ 80 % on new code
- Duplications: ≤ 3 % on new code

### wttech AEM Rules — not on SonarCloud
SonarCloud doesn't accept custom plugin jars. The wttech rules
(github.com/wttech/AEM-Rules-for-SonarQube) only install in self-hosted
SonarQube. If you want them, run a local SonarQube Docker (see project
`docker/sonarqube/docker-compose.yml`) and point `sonar.host` at it. The five
highest-signal wttech rules: `InjectorsShouldHaveDefaultStrategy`,
`ResourceResolverShouldBeClosed`, `SynchronizedKeyword`, `AvoidJcrSqlAndQuery`,
`PreferSlingServletAnnotations`.

---

## Frontend (script C)

### ESLint — zero errors
Enforces browser-compatible JS in clientlib code: no `document.write`, no
`window.eval`, no inline event handlers, no Node-only imports (`fs`, `path`,
`child_process`), no `console.log` (warn/error allowed). Webpack-only files
(`webpack.*.js`, `*.config.js`) are exempt.

### Stylelint / BEM — zero errors
The `selector-class-pattern` rule enforces strict BEM:
`block`, `block__element`, `block--modifier`, `block__element--modifier`.
camelCase and PascalCase fail. `color-no-hex` and the
`declaration-property-value-disallowed-list` push colours through CSS custom
properties (Style System tokens), with `_variables.scss` / `_tokens.scss`
exempted as the one place tokens are defined.

### ClientLib structure
Every folder matching `ui.apps/.../clientlibs/<name>/` must contain:
- `.content.xml` with `jcr:primaryType="cq:ClientLibraryFolder"`.
- A `categories` property (otherwise nothing can include the clientlib).
- `allowProxy="{Boolean}true"` (mandatory on AEMaaCS — without it, HTL emits
  `/apps/<project>/...` URLs that the production dispatcher blocks).
- Either `js.txt` or `css.txt` (empty clientlib folders break the build).

---

## Lighthouse (script D)

Run with `--form-factor=desktop` because AEM component development is
typically desktop-first. Re-tune for mobile if your real users are mobile.

| Metric | Threshold | Source / why |
|---|---|---|
| `performance`   | ≥ 0.70  | Google "needs improvement" < 0.50; 0.70 is realistic for content-heavy AEM with rich components |
| `accessibility` | ≥ 0.90  | Automated axe covers ≈ 30 % of WCAG; 0.90 means all automatically detectable issues fixed |
| `best-practices`| ≥ 0.85  | HTTPS, no deprecated APIs, no console errors |
| `seo`           | ≥ 0.85  | Indexability, meta tags, structured data basics |
| LCP             | ≤ 2500 ms | Google "good" Core Web Vital |
| CLS             | ≤ 0.10  | Google "good" — AEM image components without explicit width/height are the usual offender |
| INP             | ≤ 200 ms | Replaced FID in March 2024 — heavy clientlibs break this |
| TBT             | ≤ 300 ms | Lab proxy for INP; high TBT = blocking JS in clientlibs |

---

## Accessibility (script E)

WCAG 2.2 AA via axe-core. Zero error-level violations.

Common AEM Core Component failures:
- Missing `aria-label` on Navigation icon buttons.
- Insufficient colour contrast in default themes (4.5:1 for body text).
- Missing `lang` attribute on multi-language template pages.
- Form components without `<label for="…">` association.
- Empty `<a>` placeholders left by authors testing layouts.

The skill ignores these AEM-author selectors (false positives):
`.cq-Overlay`, `.cq-Placeholder`, `#ContextHubSurface`, `[data-emptytext]`,
`.cq-WCMMode`, `.editor-global-bar`.

---

## Technical SEO (script F)

| Check | Rule |
|---|---|
| `<title>` | exactly one; 30–60 chars (Google displays 50–60) |
| `<meta name="description">` | 70–155 chars (Google truncates at ≈ 155) |
| `<link rel="canonical">` | absolute URL, self-references (case-insensitive, ignore trailing /) |
| `<html lang="…">` | non-empty |
| `<h1>` | exactly one |
| `<meta name="robots">` | does NOT contain `noindex` (AEM template policies or Dispatcher rules can accidentally add it) |
| `og:title`, `og:description`, `og:image` | all present (LinkedIn / Slack / Teams unfurl) |
| `<a href>` | non-empty, no `javascript:`, no unrendered `{{ }}` placeholders |
| `/robots.txt` | 200, does NOT `Disallow: /content`, does NOT `Disallow: /etc.clientlibs`, has `Sitemap:` directive |
| `/sitemap.xml` (fallback `/sitemap_index.xml`) | 200, valid `<urlset>` / `<sitemapindex>` XML, ≥ 1 `<loc>`, NO `/content/` paths in `<loc>` (Sitemap servlet must output mapped URLs, not internal JCR paths) |

---

## Tuning thresholds

All of these live in `quality-checks.config.json` at the project root.
The skill creates that file with defaults on first run if it doesn't exist —
edit it freely. Reducing a threshold below "team standard" is fine, but
record the reason in commit history so the next person knows why.
