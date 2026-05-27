# Sample AEM project template

This is a project template for AEM-based applications. It is intended as a best-practice set of examples as well as a potential starting point to develop your own functionality.

## Modules

The main parts of the template are:

* [core:](core/README.md) Java bundle containing all core functionality like OSGi services, listeners or schedulers, as well as component-related Java code such as servlets or request filters.
* [it.tests:](it.tests/README.md) Java based integration tests
* [ui.apps:](ui.apps/README.md) contains the /apps (and /etc) parts of the project, ie JS&CSS clientlibs, components, and templates
* [ui.content:](ui.content/README.md) contains sample content using the components from the ui.apps
* ui.config: contains runmode specific OSGi configs for the project
* [ui.frontend:](ui.frontend.general/README.md) an optional dedicated front-end build mechanism (Angular, React or general Webpack project)
* [ui.tests:](ui.tests/README.md) Cypress based UI tests (for other frameworks check [aem-test-samples](https://github.com/adobe/aem-test-samples) repository
* all: a single content package that embeds all of the compiled modules (bundles and content packages) including any vendor dependencies
* analyse: this module runs analysis on the project which provides additional validation for deploying into AEMaaCS

## How to build

To build all the modules run in the project root directory the following command with Maven 3:

    mvn clean install

To build all the modules and deploy the `all` package to a local instance of AEM, run in the project root directory the following command:

    mvn clean install -PautoInstallSinglePackage

Or to deploy it to a publish instance, run

    mvn clean install -PautoInstallSinglePackagePublish

Or alternatively

    mvn clean install -PautoInstallSinglePackage -Daem.port=4503

Or to deploy only the bundle to the author, run

    mvn clean install -PautoInstallBundle

Or to deploy only a single content package, run in the sub-module directory (i.e `ui.apps`)

    mvn clean install -PautoInstallPackage

## Documentation

The build process also generates documentation in the form of README.md files in each module directory for easy reference. Depending on the options you select at build time, the content may be customized to your project.

## Testing

There are three levels of testing contained in the project:

### Unit tests

This show-cases classic unit testing of the code contained in the bundle. To
test, execute:

    mvn clean test

### Integration tests

This allows running integration tests that exercise the capabilities of AEM via
HTTP calls to its API. To run the integration tests, run:

    mvn clean verify -Plocal

Test classes must be saved in the `src/main/java` directory (or any of its
subdirectories), and must be contained in files matching the pattern `*IT.java`.

The configuration provides sensible defaults for a typical local installation of
AEM. If you want to point the integration tests to different AEM author and
publish instances, you can use the following system properties via Maven's `-D`
flag.

| Property              | Description                                         | Default value           |
|-----------------------|-----------------------------------------------------|-------------------------|
| `it.author.url`       | URL of the author instance                          | `http://localhost:4502` |
| `it.author.user`      | Admin user for the author instance                  | `admin`                 |
| `it.author.password`  | Password of the admin user for the author instance  | `admin`                 |
| `it.publish.url`      | URL of the publish instance                         | `http://localhost:4503` |
| `it.publish.user`     | Admin user for the publish instance                 | `admin`                 |
| `it.publish.password` | Password of the admin user for the publish instance | `admin`                 |

The integration tests in this archetype use the [AEM Testing
Clients](https://github.com/adobe/aem-testing-clients) and showcase some
recommended [best
practices](https://github.com/adobe/aem-testing-clients/wiki/Best-practices) to
be put in use when writing integration tests for AEM.

## Static Analysis

The `analyse` module performs static analysis on the project for deploying into AEMaaCS. It is automatically
run when executing

    mvn clean install

from the project root directory. Additional information about this analysis and how to further configure it
can be found here https://github.com/adobe/aemanalyser-maven-plugin

### UI tests

They will test the UI layer of your AEM application using Cypress framework.

Check README file in `ui.tests` module for more details.

Examples of UI tests in different frameworks can be found here: https://github.com/adobe/aem-test-samples

## ClientLibs

The frontend module is made available using an [AEM ClientLib](https://helpx.adobe.com/experience-manager/6-5/sites/developing/using/clientlibs.html). When executing the NPM build script, the app is built and the [`aem-clientlib-generator`](https://github.com/wcm-io-frontend/aem-clientlib-generator) package takes the resulting build output and transforms it into such a ClientLib.

A ClientLib will consist of the following files and directories:

- `css/`: CSS files which can be requested in the HTML
- `css.txt` (tells AEM the order and names of files in `css/` so they can be merged)
- `js/`: JavaScript files which can be requested in the HTML
- `js.txt` (tells AEM the order and names of files in `js/` so they can be merged
- `resources/`: Source maps, non-entrypoint code chunks (resulting from code splitting), static assets (e.g. icons), etc.

## Maven settings

The project comes with the auto-public repository configured. To setup the repository in your Maven settings, refer to:

    http://helpx.adobe.com/experience-manager/kb/SetUpTheAdobeMavenRepository.html

---

# Team Quality & Conventions Guide

Everything below is **mandatory reading** for developers joining this project.
The goal is to push every Cloud-Manager-fail-condition into the local feedback
loop so nobody finds out about a broken build from the deploy pipeline.

## 1. Pre-deployment quality checks

The repo ships a Claude Code skill at `.claude/skills/aem-predeployment-checks/`
that runs every quality gate this team enforces. **Run it before opening a PR.**

### Quick reference

| Goal | Command |
|---|---|
| Interactive menu (pick a group)        | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs` |
| All code checks (no AEM instance)      | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs code` |
| All runtime checks (AEM Publish needed)| `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs runtime` |
| Everything                              | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs all` |
| Just Maven (build + tests + AEM Analyser) | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs maven` |
| Just frontend lint                      | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs frontend` |
| Just Lighthouse                         | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs lh` |
| Just accessibility                      | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs a11y` |
| Just SEO                                | `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs seo` |

Inside Claude Code you can also just say *"run predeployment checks"*, *"check
accessibility"*, *"lighthouse audit"*, *"check seo"* — the skill is triggered
automatically.

### What each group covers

| Group | What runs | Pipeline parity |
|---|---|---|
| **maven** | `mvn verify` (compile, tests, JaCoCo report, AEM Analyser, FileVault) + on-demand `checkstyle:check`, `spotbugs:check`, `pmd:check`, `pmd:cpd-check`, `jacoco:check` (70/60 thresholds) | Cloud Manager runs the same |
| **sonar** | `mvn sonar:sonar` against SonarCloud + polls the quality gate | Cloud Manager runs its own SonarQube 9.9 |
| **frontend** | ESLint + Stylelint (BEM enforcement) + clientlib `.content.xml` validation | Local-only — Cloud Manager doesn't lint frontend |
| **lh** | Lighthouse on each configured page, scores + Core Web Vitals budgets | Local-only — needs running AEM Publish |
| **a11y** | pa11y + axe-core, WCAG 2.2 AA, zero violations | Local-only |
| **seo** | title/canonical/OG/robots.txt/sitemap.xml checks | Local-only |

### What changes a developer can make to the gates

All thresholds live in `quality-checks.config.json` at the project root.
Common edits:

- `pages[]` — add/change AEM page paths to audit
- `aem.publishUrl` — change port (default `http://localhost:4503`)
- `sonar.enabled` — set `false` if your branch doesn't have a SonarCloud project
- `thresholds.maven.minLineCoverage` / `minBranchCoverage` — team default 70/60; Cloud Manager floor is 50
- `thresholds.lighthouse.*` and `thresholds.budgets.*` — adjust if a page legitimately can't hit the bar

Full rationale for every number lives in
[`.claude/skills/aem-predeployment-checks/references/standards.md`](.claude/skills/aem-predeployment-checks/references/standards.md).

### Quality plugin behaviour in regular `mvn install`

To keep developer builds fast, **Checkstyle, SpotBugs, PMD, and the JaCoCo
threshold gate are NOT bound to the `verify` phase.** Every `mvn install` runs
only Cloud-Manager-parity gates (compile, tests, JaCoCo report, AEM Analyser,
FileVault) — about 6-7 seconds.

The four "opinion gates" are still **pinned in the root `<pluginManagement>`**
with full configuration in `parent/*.xml`. Run them on demand:

```bash
mvn -pl core checkstyle:check spotbugs:check pmd:check pmd:cpd-check jacoco:check
```

The pre-deploy skill does this automatically as a second phase after `mvn verify`.

---

## 2. Style System rules

The Style System (`cq:styleGroups` / `cq:styles` on policy nodes) is the **only
sanctioned way** to give authors visual control over component appearance. Do
not invent custom dialog-driven CSS class fields.

### Naming — strict BEM

Every component CSS class follows `block`, `block__element`, `block--modifier`,
or `block__element--modifier`. Lowercase, hyphen-separated.

```scss
/* ✅ Correct */
.teaser { ... }
.teaser__title { ... }
.teaser__cta { ... }
.teaser--dark { ... }
.teaser__title--large { ... }

/* ❌ Wrong */
.Teaser { ... }            /* PascalCase */
.teaserTitle { ... }       /* camelCase */
.teaser-title { ... }      /* hyphen instead of __ */
.teaser__title__icon { ... } /* nested element — flatten to teaser__icon */
```

Stylelint's `selector-class-pattern` rule will fail the build for anything else.

### Style System options must add BEM modifier classes

In a policy `.content.xml`:

```xml
<cq:styleGroups jcr:primaryType="nt:unstructured">
    <item0 cq:styleGroupLabel="Theme" cq:styleCombinable="{Boolean}false">
        <cq:styles jcr:primaryType="nt:unstructured">
            <item0 cq:styleId="teaser--dark"  cq:styleLabel="Dark"  cq:styleClasses="teaser--dark"/>
            <item1 cq:styleId="teaser--light" cq:styleLabel="Light" cq:styleClasses="teaser--light"/>
        </cq:styles>
    </item0>
</cq:styleGroups>
```

- `cq:styleClasses` value is **always** a BEM modifier (`block--modifier`).
- `cq:styleCombinable="{Boolean}false"` → radio buttons (themes). `true` → checkboxes (stackable layout flags).
- `cq:styleId` is a stable internal ID — survives label renames.

### Colors — no hex literals in component SCSS

Colors flow through CSS custom properties defined in design-token files. Stylelint
will fail on `#fff`, `rgb(...)`, `rgba(...)`, `hsl(...)` in any property whose
name matches `color | background-color | border-color | fill | stroke`.

```scss
/* ❌ Forbidden in component SCSS */
.teaser { color: #1a1a1a; }
.teaser--dark { background: rgba(0,0,0,0.8); }

/* ✅ Allowed everywhere */
.teaser { color: var(--color-text-primary); }
.teaser--dark { background: var(--color-surface-inverse); }

/* ✅ Allowed only in _variables.scss / _tokens.scss / _design-tokens.scss */
:root {
    --color-text-primary: #1a1a1a;
    --color-surface-inverse: rgba(0, 0, 0, 0.85);
}
```

The Stylelint config exempts the three token files explicitly. Any other file
with hex literals will fail.

---

## 3. Editable Templates rules

Editable Templates live under `ui.content/src/main/content/jcr_root/conf/mainevent/settings/wcm/`.

### Three-folder contract

Every template under `templates/<name>/` must have exactly these three children:

```
templates/<name>/
├── .content.xml      ← cq:Template root (title, ranking, status)
├── structure/        ← locked skeleton — every page inherits this
│   └── .content.xml
├── initial/          ← copied into a new page; authors can edit it
│   └── .content.xml
└── policies/         ← maps each component instance to a policy entry
    └── .content.xml
```

### `editable` flag — where it goes

- `editable="{Boolean}false"` on locked components in `structure/.content.xml` (header, footer, fixed nav).
- `editable="{Boolean}true"` on the responsive grid where authors drop components.
- The page root `<root>` container is `editable="{Boolean}false"` — only its named children are editable.

### Where to put runtime-changeable settings

- **Component appearance** (font sizes, alignment options, image aspect ratios) → policy + Style System.
- **Per-page content** (title text, link URL, image picker) → component dialog `cq:dialog`.
- **Per-template defaults** (which components are allowed in a parsys, default image rendition) → policy mapping in `policies/.content.xml`.

If a setting feels like it could go in either dialog or policy, default to **policy**. Dialog values are per-instance; policy values are per-template — much easier to change at scale.

### Filter rule — `mode="merge"` on `/conf`

Already set in [`ui.content/src/main/content/META-INF/vault/filter.xml`](ui.content/src/main/content/META-INF/vault/filter.xml).
Do **not** change `/conf/mainevent` to `mode="replace"`. Cloud Manager re-installs the package on every deploy; replace mode deletes author-created templates and resets author-tuned policies.

Quick mode reference:

| Mode | Behaviour | When to use |
|---|---|---|
| `merge` | Package-shipped nodes win for their declared properties; child nodes the package doesn't declare are preserved | `/conf/*`, `/content/*`, `/content/dam/*` — anywhere authors edit at runtime |
| `replace` | Entire subtree is wiped before install | `/apps/<project>`, `/oak:index/<your-index>`, `/etc.clientlibs/<project>` — code-owned paths |

---

## 4. ClientLib rules

Every clientlib folder under `ui.apps/src/main/content/jcr_root/apps/mainevent/clientlibs/` must have:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<jcr:root xmlns:cq="http://www.day.com/jcr/cq/1.0"
          xmlns:jcr="http://www.jcp.org/jcr/1.0"
          jcr:primaryType="cq:ClientLibraryFolder"
          allowProxy="{Boolean}true"
          categories="[mainevent.site]"
          dependencies="[mainevent.dependencies]"
          jsProcessor="[default:none,min:none]"
          cssProcessor="[default:none,min:none]"/>
```

**`allowProxy="{Boolean}true"` is mandatory on AEMaaCS.** Without it the dispatcher blocks `/apps/<project>/clientlibs/...` URLs in production. With it, HTL emits `/etc.clientlibs/<project>/...` which the dispatcher allows.

**`jsProcessor` / `cssProcessor` set to `none`** — webpack already minifies; letting AEM re-process doubles work and breaks source maps.

**Categories namespace**: always `mainevent.<purpose>` (`mainevent.site`, `mainevent.dependencies`). Never reuse `cq.*` / `core.wcm.*` — those belong to AEM and Core Components.

The pre-deploy `frontend` check validates all four of these per clientlib folder.

---

## 5. Sling Model conventions

```java
@Model(
    adaptables = { Resource.class, SlingHttpServletRequest.class },
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL
)
public class GreetingModel {

    @ValueMapValue
    private String name;

    @OSGiService
    private GreetingService greetingService;

    public String getGreeting() {
        return greetingService.greet(name != null ? name : "world");
    }
}
```

Rules:

1. **Always specify `adaptables`** — at minimum `Resource.class`. Add `SlingHttpServletRequest.class` if the model needs request context.
2. **Always set `defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL`.** Missing dialog properties should yield `null`, not throw `ModelClassException`. The wttech AEM Rules `InjectorsShouldHaveDefaultStrategy` rule enforces this in our local SonarQube.
3. **Prefer injector-specific annotations** (`@ValueMapValue`, `@ChildResource`, `@Self`, `@OSGiService`, `@SlingObject`) over the generic `@Inject` — they're explicit about source, faster to resolve, and easier to read.
4. **Don't add `@Nullable` from `org.jetbrains.annotations`** — that package isn't on the AEM SDK classpath. If you need null annotations, use `org.jetbrains.annotations` via an explicit Maven dep, or document nullability in Javadoc.
5. **Constructors are optional** — Sling Models inject via reflection. Adding `@AtLeastOneConstructor` triggers PMD; the ruleset excludes that rule by default.

---

## 6. OSGi conventions

### Configuration

OSGi configurations live in `ui.config/src/main/content/jcr_root/apps/mainevent/osgiconfig/`. Use `.cfg.json` format only; never `.cfg` properties or `sling:OsgiConfig` XML — those don't validate on AEMaaCS.

Run-mode folders: `config.author`, `config.publish`, `config.dev`, `config.stage`, `config.prod`. These are the **only** run modes AEMaaCS recognises. Custom run modes do not work.

### Forbidden APIs

The PMD ruleset (`parent/pmd-ruleset.xml`) blocks these imports. They will fail the local `mvn pmd:check` and the Cloud Manager AEM Analyser:

| API | Use instead |
|---|---|
| `com.day.cq.dam.api.AssetManager` | `com.adobe.granite.asset.api.AssetManager` |
| `org.apache.sling.commons.scheduler.Scheduler` | `org.osgi.service.component.runtime.dto.ComponentConfigurationDTO` + cron in `.cfg.json` |
| `javax.jcr.observation.EventListener` | `org.apache.sling.api.resource.observation.ResourceChangeListener` |
| `org.osgi.service.event.EventHandler` | Sling Job consumers or `ResourceChangeListener` |

`ResourceChangeListener` itself **is** supported on AEMaaCS — the rule earlier listing it as forbidden was a mistake and has been corrected.

---

## 7. Test coverage targets

| Tier | Threshold | Enforced by |
|---|---|---|
| Cloud Manager floor | line ≥ 50% | Cloud Manager pipeline |
| Team standard | line ≥ 70%, branch ≥ 60% | Pre-deploy skill (`maven` group) |

The Maven build itself does **not** enforce coverage — that's intentional, so WIP commits aren't blocked. The pre-deploy skill enforces the team standard before a PR.

Excluded from coverage counting (defined in [`pom.xml`](pom.xml)):

- HTL-generated classes (`SightlyJava_*`, `*_$$_Sightly*`)
- `package-info.java`, `module-info.java`
- Servlets, filters, listeners (covered by integration tests in `it.tests/`)
- `OSGI-INF/` descriptors
- `*Constants.java` / `constants/` packages
- `com/mainevent/core/models/generated/**` (annotation-processor output)

If a class is genuinely uncovered and you want to exempt it, add it to the `<excludes>` block in the root pom rather than artificially boosting numbers.

---

## 8. Forbidden patterns (linters will fail your build)

### Java (Checkstyle / SpotBugs / PMD)

- `System.out.*` / `System.err.*` — use SLF4J `logger`
- `.printStackTrace()` — use `logger.error(msg, throwable)`
- `synchronized` on Sling-injected services — wttech AEM Rule, real correctness issue in clustered AEMaaCS
- Unclosed `ResourceResolver` from `getServiceResourceResolver()` — wttech AEM Rule
- JCR-SQL or XPATH queries — only JCR-SQL2 works on AEMaaCS
- Star imports (`import com.foo.*`)

### Frontend (ESLint)

- `document.write(...)` / `document.writeln(...)` — breaks dispatcher cache + async clientlib loading
- `window.eval(...)` / `eval(...)` — security
- `console.log` — only `console.warn` / `console.error` allowed
- Node-only imports (`fs`, `path`, `child_process`, `os`, `crypto`) in clientlib code — won't run in browser
- Global Node refs (`process`, `Buffer`, `__dirname`, `__filename`) — won't run in browser

### Frontend (Stylelint)

- camelCase / PascalCase class names — BEM only
- Hex / `rgb()` / `hsl()` colours outside `_variables.scss` / `_tokens.scss` — use CSS custom properties

---

## 9. Pre-commit hook

Husky runs `lint-staged` on every commit. It will fix what it can (ESLint `--fix`, Stylelint `--fix`) and abort the commit on errors that need human attention. After the first `npm install` in `ui.frontend/`, Husky activates automatically once a `.git` directory exists at the repo root.

To bypass for a genuine hotfix: `git commit --no-verify` — but log a follow-up to clean up the lint issue immediately. Never push `--no-verify` commits to `main`.

---

## 10. When in doubt

| Scenario | Authority |
|---|---|
| Specific quality threshold rationale | [`.claude/skills/aem-predeployment-checks/references/standards.md`](.claude/skills/aem-predeployment-checks/references/standards.md) |
| Cloud Manager-specific behaviour | https://experienceleague.adobe.com/docs/experience-manager-cloud-service.html |
| AEM Analyser failure | Read the error; it tells you which feature-model rule fired. Almost always: unsatisfied OSGi import or content/code mixed in the same bundle |
| Sling Model adaptation throws | First check `defaultInjectionStrategy = OPTIONAL` on `@Model` |
| HTL emits `/apps/...` URLs | Missing `allowProxy="{Boolean}true"` on the clientlib's `.content.xml` |
| Local works but Cloud Manager fails | Run `node .claude/skills/aem-predeployment-checks/scripts/run-checks.mjs maven` — the Cloud Manager-parity gates (AEM Analyser, FileVault) are the most likely culprits |

If none of the above helps, share the failing output and the command you ran
with the team. Don't fix it by lowering thresholds without team discussion.

