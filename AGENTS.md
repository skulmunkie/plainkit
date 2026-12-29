# Agents working on Plainkit

This file is for developer agents changing this repository. (Agents *using* Plainkit in another project want the skills, generated into `dist-skills/` by
the bootstrap, served on the Pages site at `skills/`, or taken from a release; see the README, "Using the skills with an agent".) People: `CONTRIBUTING.md` is the same flow with the reasons.

Read first: `CONTRIBUTING.md`, `core/STANDARDS.md` (especially "Ownership and reactivity"), and the issue you were given. An orchestrator starting a fresh agent per task hands it `docs/agent-brief.md` (setup, checks, known traps, delivery).

## The flow

- **Singular feature/version branch.** `main` is always releasable. To avoid parallel-branch rebase locks and repeated CI runs, land batch work onto a single active branch (`dev`, `next`, `feat/<slug>`, or `release/<X.Y.Z>`), which runs fast targeted CI (`--changed`). `scripts/branch-policy.mjs` enforces that PRs into `main` come from a consolidated branch (`release/*`, `dev`, `next`, `feat/*`, `hotfix/*`, `dependabot/*`) unless labeled `hotfix` or `direct-ok`. Use `node scripts/release-prep.mjs --version X.Y.Z` to run the release bump, bootstrap, changelog compile, API surface, ceilings, and size-trend in one command. Before merging to `main`, merge or rebase `origin/main` and re-run the definition of done. No issue for the work? Ask; do not invent scope.
- **Claim before you start.** Check the issue does not carry the label `agent:claimed`; if it does, another agent owns it, so pick something else or ask. Otherwise add the label `agent:claimed` and comment the branch name (`gh issue edit N --add-label agent:claimed`), and work in your own worktree (`git worktree add ../plainkit-wt-<slug> -b <branch> origin/main`, then link `node_modules`) so two agents never share a working directory or build output. Keep the brief to named files or one layer so parallel agents do not touch the same files. The label comes off when the pull request merges (the `Closes #n` closes the issue) or when you give the work up; remove your worktree and branch after the merge.
- **Small.** Aim for about 400 lines of hand-written source per pull request; generated files do not count. If it will be bigger, split the
  issue into steps that each leave `main` releasable, and say so on the issue.
- **Scope.** Only what the issue asks. Note anything else you find on the issue (or open a new one); do not fix it in this pull request.
- **Merging** follows the repository rules (required checks, no bypass); never merge around a failing check.

## Definition of done

**Two tiers, so a small change reaches a pull request fast.** While you work, and before you open the pull request, run only the **targeted** checks: `node scripts/verify.mjs --changed`
(files changed versus `origin/main`, or `--base <ref>`; it prints what it chose and why). It maps docs-only to the changelog checks, a test file to just that test, an element folder to its
tests plus the tests that mention it plus the element guards, a Blazor mapping or component to a filtered `dotnet test` plus the generator tests, and `core/js`, base or tokens to the broader set; **a file it does not know falls back to the
full node job**, so it never skips when unsure. Add `--browser` for the element's browser cases (`node scripts/attest-browser.mjs --elements a,b`, or `--filter <substring,...>`: it reports "N of M cases selected" and exits 1 if
nothing matches) and its UI review (`node scripts/ui-review.mjs --elements a,b`, scenarios included). The **full** `node scripts/verify.mjs --pack`, the whole browser suite, the full UI review and the Node 22 job run
nightly on `main`, on a release pull request (head branch `release/*`), on the version tag (`release.yml` runs the full verify before it builds or publishes anything, unless the merged release pull request already passed the full CI on exactly the tagged tree: `scripts/release-prior-ci.mjs`) and on any pull request you label `full-ci`. Ordinary pull requests into `main` run only the targeted checks (the CI jobs `node` and `dotnet` run `--changed --only <group>`; the package, scorecard and UI-review jobs run only when the changed files touch what they check). A failing check is never ignored, weakened or allow-listed in either tier. The rest of this section is the full definition.

**One command runs everything CI runs, in the same groups: `node scripts/verify.mjs`** (`--fast` = bootstrap + changelog + node tests for the inner loop, `--no-dotnet` skips the .NET build,
`--pack` adds the package check; about a minute in full). Before you finish it must pass. The commands it runs, from the repository root, in this
order (the first produces every generated file, which are not in source control):

```
node scripts/bootstrap.mjs
node core/tools/versioning.mjs check
node --test "core/tests/*.test.mjs" "core/elements/*/*.test.mjs" "core/components/*/*.test.mjs" "core/pages/*/*.test.mjs" "core/shells/*/*.test.mjs" "core/modules/*/*.test.mjs" "core/icons/*.test.mjs" "scripts/tests/*.test.mjs"
dotnet test PlainKit.slnx --configuration Release
node scripts/changelog.mjs check
node scripts/generated.mjs check
```

On a fresh clone, after switching branches and after editing any source, run `node scripts/bootstrap.mjs` first (about 4 seconds). `dotnet build` refuses to run without it,
and a test that reads a generated file says so. **Never commit generated files**: they are gitignored, and `node scripts/generated.mjs check` fails if one is tracked. Locally the bootstrap returns at once when no source changed since the last full run and the generated files exist (a hash stamp in `node_modules/.cache`; `--force` or `PK_BOOTSTRAP_FORCE=1` runs it anyway; CI always runs it in full).

Also part of done, in the same pull request (owner directive): the **agent skills and documentation** describe the change (a new prop, element,
option or workflow appears in the docs, the gallery samples and the skills' workflows in `scripts/skills/`), the SDK and Blazor change together
(an element change updates `blazor/mappings/<name>.json`), and a **changelog fragment** is added.

### Stalls, locks and which tree a result belongs to (#1754)

`verify.mjs` takes a per-checkout lock (a second run refuses with the holder's pid; `PK_VERIFY_LOCK_WAIT=<seconds>` queues instead; a dead holder is replaced). Its node-test groups run with `--test-timeout`, a worker count bounded by free memory and a watchdog (no output or test progress for 5 minutes, or 30 minutes in all) that kills the run and prints a `WATCHDOG` line naming the files still running; on a memory-starved machine never run two heavy commands at once. The browser suite, UI review and Blazor browser run stamp the tree they ran on; `node scripts/gate-check.mjs` prints whether each stamp matches the current HEAD tree (exit 1 when missing, stale or failed), so an integration gate can assert that the browser result belongs to the final tree. A queue branch is gated with `node scripts/gate-batch.mjs --queue integration/queue-N --branches <a,b> --result <file.json>` (merge, bootstrap, the size checks first, `verify --pack`, the changed elements' and the batch issues' browser cases, the targeted UI review, `blazor-browser --changed`; one line and one log per step, fail-fast). With `--measure-ceilings` it stores the measured sizes for `node scripts/set-ceilings.mjs --from <file.json>`, the only way an optional-package or payload ceiling is changed.

### Reviewing what it looks like

Green CI does not say a layout looks right (the record header in #311 and a chevron inside a breadcrumb link merged green and were wrong on screen). A change to how an element **looks**
(`core/{elements,components,pages,shells}/**/*.css`, `*.html`, the layout or tokens, Blazor razor markup) therefore also needs:

- **Screenshots.** `node scripts/ui-review.mjs` (the elements changed versus `origin/main`; `--elements a,b`, `--all`; `--jobs N` runs N shards in parallel and merges them, about N times faster on N cores) renders their gallery examples at desktop 1280 and phone 375, light and dark,
  into `review-output/` (git-ignored) with a `manifest.json` of audit findings (overflow, clipping, overlap, tap targets, contrast, names, decoration inside a link, zero-size media; errors exit 1, each with a `FIX:` line).
  Attach the shots to the pull request (CI also keeps them as the `ui-review-1` to `ui-review-4` artifacts), fix every error, and say why a warning is fine.
- **Scenarios for states a still example cannot show.** A gallery example is a resting element; the states issues describe (a menu open, a page scrolled 800px, a collapsed rail with a flyout,
  a hover or focus ring, right-to-left) are **scenarios**: `core/tests/review/scenarios/<name>.js`, plain ES modules (format and helpers: `core/tests/review/scenario.js`) with the markup, declarative
  `steps` (`click`, `hover`, `focus`, `key`, `type`, `scroll`, `set`, `resize`, `wait`, and `shot: 'name'` to take a screenshot) and an `expect(t)` that measures the state
  (`t.within`, `t.noOverlap`, `t.flushBelow`, `t.inViewport`, `t.ringUnclipped`...). A failed expectation is an error with a `FIX:` line, like the audits; `t.known(issue, cond, message)` marks a defect
  that is already filed (a warning, turned into `t.ok` when it is fixed). `node scripts/ui-review.mjs` also runs the scenarios whose `elements` include a changed element (`--scenarios [a,b]` runs named ones or all,
  `--scenarios-only` skips the gallery examples); screenshots are `scenario-<name>__<shot>__<desktop|phone>__<light|dark>.png`. **A UI change adds or extends the scenario for the state it fixes**, and you open every screenshot
  of it with the Read tool; a defect you see is filed as an issue (screenshot name and steps), not fixed in the same pull request.
- **Not merged on green CI alone.** The owner, or the orchestrating agent after *looking at the screenshots*, checks them against the issue's stated expectations first. The `ui-reviewer` subagent
  (`.claude/agents/ui-reviewer.md`; give it the pull request number or the folder) writes advice on them; it never approves or merges.
- **Every layout expectation in an issue is a measuring browser case** (`core/tests/browser/`): "chips share the crumbs row" is a rect comparison, not a sentence. Write the case before the CSS.

### The in-browser element suite

Still not gated on ordinary pull requests (issue #451: the committed attestation report went stale on almost every branch touching an
element, causing constant conflicts and re-runs for little benefit on a shared runner), but it no longer rots unseen (issue #752): the workflow
`browser-nightly.yml` runs it on `main` every night as 4 parallel shards (`attest-browser --shard k/n --out`, merged by `scripts/browser-shard-merge.mjs`, which writes the report and the run stamp only when every shard ran and together hold every case; #2027) and files or updates one issue, "In-browser suite failing on main" (comments with the run URL and the
failing cases, and a comment when it is green again; the owner closes it), and the job "Browser suite (release)" runs it on a release pull request (head
branch `release/*`), where the owner's branch rule requires it. Run it locally when you want the real-DOM coverage a change needs: `node scripts/attest-browser.mjs` (or `node core/tools/serve.mjs 5341 --write-reports`, open `http://localhost:5341/tests/browser/`
in a visible tab, wait for "report saved"). The report it writes, `core/tests/browser/report.json`, is local scratch output — gitignored, never
committed. If a case fails, fix the cause; never weaken the case.

### The Blazor sample in a real browser

Nothing else drives `blazor/samples/PlainKit.AppSample`. `node scripts/blazor-browser.mjs` (or `node scripts/verify.mjs --only blazor-browser`; `--blazor-browser` adds it to the default checks) publishes the sample into a temporary folder, starts it on a free port, drives headless Chrome or Edge over the DevTools protocol, runs the measuring cases in `scripts/blazor-browser-cases.mjs` (deep link, 401 and 404 inside the frame, client navigation, back and forward, focus, layout shift, console errors) and, in `scripts/blazor-browser-lab-cases.mjs`, the paths a bUnit test cannot cross because they go through the real JS-interop dispatcher (`PkCallbackSlot` and the bridge: list load, search, abort on navigation and row click, record load, save success and failure and delete, a field group of every `PkFieldKind`, dialogs, toasts, theme toggle, app-bar search, and a 375 px touch run through the drawer; the sample's `/lab/*` pages exist for these) and writes `review-output/blazor-app__<shot>__<desktop|phone>__<light|dark>.png`, which you open and read like the UI review's. It always stops the host and the browser and deletes both temporary folders. Each case has a timeout that names it, and a whole-run watchdog (`PK_BB_TIMEOUT_MS`, default 25 minutes) prints a `WATCHDOG` line with the last case and phase and kills only the host and browser pids the run recorded (#1764). Not part of the pull request gate; the workflow `blazor-browser-nightly.yml` runs it on `main` every night and files or updates one issue, "Blazor browser harness failing on main" (screenshots kept as an artifact); run it locally when you change the sample, `PkApp` or the page-type wrappers. For a batch or a pull request, `node scripts/blazor-browser.mjs --changed` runs only the cases the changed files can affect (the map is `scripts/blazor-browser-select.mjs`; a shared or unknown file runs everything, and the run is not stamped unless it ran everything); the nightly runs all of them. A failing case is a defect: file an issue, never weaken the case.

## When CI fails

Pull request CI is small parallel jobs that each run one group of `scripts/verify.mjs`, so every failure reproduces on your machine with `node scripts/verify.mjs`
(or one job: `node scripts/verify.mjs --only <lint|node|dotnet|pack>`), and every failing check prints a `FIX:` line. A failed pull request also gets one sticky comment
(marker `<!-- ci-summary -->`) listing the failed checks, their FIX lines and log links.

Rules:

- **Read first**: the sticky comment, then `gh run view <run-id> --log-failed` for the full log. Reproduce locally before changing anything.
- **Fix the root cause.** Never edit a test, weaken a case, raise a size or time budget, or add an allow-list entry to get green. If you believe the test or the budget is wrong, stop and say so on the issue.
- **At most three attempts** (push, look at the result, push) on one failure; after the third, stop and report what you tried and what you saw.
- A failure outside the checks (checkout, setup, runner error, timeout) is usually infrastructure: re-run the failed jobs once (`gh run rerun <run-id> --failed`); if it fails again, report it.

<!-- verify-fix-table:start (generated by node scripts/verify.mjs --update-docs; do not edit by hand) -->
| Failing check | Likely cause | Fix |
| --- | --- | --- |
| `bootstrap` (every job) | a generator rejected a source file (the output names the script and the file) | fix the source file it names, then run `node scripts/bootstrap.mjs` |
| `changelog` (job `lint`) | a fragment in `changelog/unreleased/` is malformed or still has its placeholder | fix the fragment the output names (format: `changelog/README.md`), then run `node scripts/changelog.mjs check` |
| `changelog-pr` (job `lint`) | the pull request changes more than docs and adds no changelog fragment | run `node scripts/changelog.mjs new <added\|changed\|fixed\|removed\|breaking\|notes> <slug> --issue N` and write the entry; a change with no visible effect gets the label `no-changelog` and the reason in the description |
| `release-fragments` (job `lint`) | `core/VERSION` changed (a release pull request) but changelog fragments are left | run `node scripts/changelog.mjs compile --version <X.Y.Z>` |
| `version` (job `node`) | `core/VERSION`, `core/package.json` and the stamped files disagree | run `node core/tools/versioning.mjs set <X.Y.Z>` (or restore `core/VERSION`), then `node scripts/bootstrap.mjs` |
| `size-trend` (job `node`) | `core/tests/size-history.json` is malformed, a metric of an entry is more than 15 percent above the 0.30.0 baseline without an owner acknowledgement line, or (a release pull request) it has no entry for `core/VERSION` | run `node scripts/size-trend.mjs --check` to see the metric; get the owner acknowledgement and add it to `acknowledged` of that history entry, or make the source smaller; a release pull request runs `node scripts/size-trend.mjs --append` after the bootstrap (sizes themselves never fail this check) |
| `release-pr` (job `node`) | `core/VERSION` changed but the API baseline was not refreshed, or the version does not cover the API changes | run `node core/tools/versioning.mjs bump` to see the version the API changes need, then `node core/tools/api-surface.mjs --write --release <X.Y.Z>` |
| `generated-tree` (job `node`) | a generated file is tracked by git, or the bootstrap changed a tracked file | run `git rm -r --cached <path>` for each tracked generated path (`node scripts/generated.mjs list` shows them); never commit or hand-edit generated files |
| `node-tests` (job `node`) | a node test failed: the change broke what the test guards | run the failing file alone with `node --test <file>` (its path is in the output), fix the code, not the test; after a source change run `node scripts/bootstrap.mjs` first; a WATCHDOG line names a stalled file (run it alone, and check free memory and that no second verify run is going: #1754) |
| `audit` (job `node`) | a conformance-audit rule or CLI test failed (core/tools/audit/, core/tools/strict/), including the plain-html/strict-clean fixture snapshots under core/tests/audit-fixtures/ | run the failing file alone with `node --test <file>` (its path is in the output); fix the rule or the CLI, not the fixture, unless the fixture itself is wrong |
| `audit-modules` (job `node`) | a new finding from the `module` ruleset against core/site/**/core/modules/** (not already in plainkit.audit.modules.baseline.json) | run `node scripts/audit-modules.mjs` to see the finding and its FIX line; fix the source (never edit the baseline to hide a new finding - only `--update-baseline` after fixing accepted legacy debt may touch it) |
| `dotnet` (job `dotnet`) | a build error, a failing test, or a generated file missing or stale | run `node scripts/bootstrap.mjs`, then `dotnet test PlainKit.slnx --configuration Release` and fix the first error |
| `browser` (job `browser`) | an element case failed in a real browser (not gated on ordinary pull requests, issue #451; a nightly run files an issue and a release pull request must pass it, issue #752) | run `node scripts/attest-browser.mjs` and fix the element (never weaken the case); `core/tests/browser/report.json` is local-only scratch output, do not commit it |
| `scorecard` (job `scorecard`) | the SDK Scorecard quality run found an error-severity finding (layout, spacing, touch targets, focus or contrast) on some gallery example | run `node scripts/scorecard-sweep.mjs --only quality`, open the scorecard page it names (`app.html#/scorecard`) to see every finding, and fix the element (never weaken or allow-list a finding); a genuinely pre-existing, already-tracked issue can stay a warning (severity `warn` never fails this check), but a new error does |
| `blazor-browser` (job `blazor-browser`) | a measuring case failed against blazor/samples/PlainKit.AppSample in a real browser (deep link, refusal or not-found page, client navigation, focus, layout shift, console errors), or the host or browser could not start | run `node scripts/blazor-browser.mjs` and read the failing case and the screenshots in review-output/ (blazor-app__*.png); fix the sample or the framework, never weaken the case; file what is out of scope as an issue |
| `pack` (job `pack`) | the package has `content/` or `contentFiles/` entries, lacks the static web assets or skills, or has the wrong version, or a package zip (packages.json) does not match core/dist, its manifest or its ceiling | run `dotnet pack blazor/src/PlainKit.Blazor -c Release -o <dir>` then `node scripts/check-package.mjs <dir>`, and change `PlainKit.Blazor.csproj` as the message says; for a package zip run `node scripts/build-packages.mjs --zips <dir>` then `node scripts/check-package.mjs --zips <dir>` and fix packages.json or the source; for the Blazor option sets and payload run `node scripts/blazor-extras-publish.mjs --package <dir>` and fix the targets (node scripts/generate-blazor.mjs) or the source |
<!-- verify-fix-table:end -->

The table is generated from the `CHECKS` table in `scripts/verify.mjs`, the one place the FIX messages are written (`node scripts/verify.mjs --update-docs` refreshes it;
`scripts/tests/verify.test.mjs` fails when it is out of date).

## Generated files: not in git, never hand-edit

About 40% of what the build touches is generated, and none of it is committed: `core/dist/**` (including the manifests), `dist-skills/` (the agent skills: the Pages site serves them at `skills/`, they are in no package), `blazor/src/PlainKit.Blazor/wwwroot/plainkit/**`,
`blazor/src/PlainKit.Blazor/Generated/**`, `wwwroot/PlainKit.Blazor.lib.module.js`, `core/site/files/snapshot.json`, `core/site/gallery/gallery.data.js`, `core/{elements,components,pages,shells}/*/*.element.js`,
`core/elements/elements.css`, `core/elements/registry.js`, `core/plainkit.css`, `core/js/version.js` and `core/site/scorecard/api.current.json` (the exact list: `node scripts/generated.mjs list`, and
the section "Generated output" of `.gitignore`). `node scripts/bootstrap.mjs` writes them; change the source and run it again.

Still committed, because they are release artefacts and not build output: `core/VERSION` and `core/site/scorecard/api.baseline.json` (refreshed only in a release pull request).

**Expect no conflicts in generated files any more**: there is nothing to conflict. A conflict in a source file is resolved like any other; then re-run the bootstrap.
`CHANGELOG.md` conflicts should not happen either: you do not edit it (below).

## Changelog fragments

Do not edit `CHANGELOG.md`. Add one file per change: `node scripts/changelog.mjs new <added|changed|fixed|removed|breaking|notes> <slug> --issue N`,
then write the entry (format: `changelog/README.md`). A pull request that changes only docs (`*.md`, `changelog/**`) or only tests (`*.test.mjs`, `core/tests/`, `scripts/tests/`, `blazor/tests/`) needs none; a change with no
visible effect (tooling, refactor) uses the label `no-changelog` and says why in the description. The release pull request compiles the fragments.

## Rules that are easy to break

- **Ownership and reactivity:** `core/STANDARDS.md`, "Ownership and reactivity". The host owns attributes and light-DOM children, the element owns
  its shadow tree, subscriptions outside the element's subtree are added in `connected()` and removed in `disconnected()`, no new base-class hooks.
  `core/tests/ownership.test.mjs` and `core/tests/element-surface.test.mjs` enforce it; do not edit them to make your change pass.
- **Line endings.** Tracked files under `core/`, `blazor/mappings/` and `blazor/src/PlainKit.Blazor/wwwroot/` are CRLF (`.gitattributes`); the build writes CRLF for
  the generated files and tests compare bytes. Do not rewrite a whole file with a tool that strips carriage returns; check `git diff --stat` for whole-file diffs.
- **CSP.** The site runs under `script-src 'self'; style-src 'self'`: no inline scripts, `style` attributes, `<style>` elements, inline handlers, `eval` or
  cross-origin requests. `innerHTML`-style sinks are counted in `core/tools/security.allow.json`; prefer DOM APIs and `textContent`.
- **Tokens only.** No literal colours or ad-hoc sizes in CSS; use the tokens (`--color-*`, `--space-*`, `--text-*`, `--radius-*`, `--shadow-*`, `--duration-*`, `--ease-*`), and an
  element's own hooks are `--pk-<element>-<part>`. Public tokens live only in `tokens/tokens.css`; private `--_*` tokens live with the stylesheet that owns them (core/site, core/modules), never in the shipped page layer (#1644).
- **Size budgets: hard and release gates, advisory figures, and a ledger (owner decision, #1985; policy of 2026-11-23).** `core/tests/budget-ledger.json` lists every element, module, package and payload budget (id, class, limit, where it is enforced); `core/tests/budget-ledger.test.mjs` fails when it and the source of a number disagree, so edit a number only in its source. If you are over a gate, make the source smaller or load the rare part lazily. **Hard** (the page layer's 10 KB gzip) and **release** gates (page weight, the app entry, Blazor `coreOnly`, core packed and unpacked, the optional packages) take no exception for the ones marked `noException`; the release ceilings are the last release measured +5 percent, moved only by `node scripts/set-ceilings.mjs --release` in the release pull request, never by hand. **The element rule is advisory (step 4):** the 4 KB per-element figure, base runtime, js-module, base-js, app page type and Blazor `full` are reported (the element table in `budgets.test.mjs` lists the top 15 and any file above 4 KB, and the scorecard shows them) and fail only at a backstop (8 KB per element, 2x the figure for the rest, 2x the reference ceiling for `full`); the per-element overrides are gone. A ratchet still left (the audit zip and the Blazor analyzer budgets) moves up only through an owner-approved **budget exception**: an entry in the ledger's `exceptions`, `{ budget, pr, approvedBy, reason }`, added in the approving pull request (no issue, plan or expiry; `CONTRIBUTING.md`, "Proposing a budget exception"). The npm package ceilings in `core/tests/package-size.test.mjs` and the optional packages are release-relative since step 3.
- **Release-relative ceilings are in force (#1985 step 3, owner decision 2026-11-23).** These ledger entries have class `release` and a ceiling of the last release measured **+5 percent**: the three page-weight pages (gzip and brotli; requests exactly), core packed and unpacked (`core/tests/package-size.test.mjs`, `packages.json`), the optional packages except `plainkit.icons` (zip and unpacked; icons has no total ceiling, only a unique-icon rule and a per-icon byte limit in `core/icons/icons.test.mjs`, #2237), the app entry (`appEntryGzKb`, now about 23.1 KB, one decimal) and `blazorPayload.coreOnly` and `.full`. They are written **only** by `node scripts/set-ceilings.mjs --release --from <measure.json>` (after `--measure --out <file>`; `--allow-page-weight button,form,table` for the pages; `--percent N` to change the rule), in the release pull request, and never by hand; a branch inside a release cycle has the 5 percent as room. Page weight, the app entry and Blazor `coreOnly` still take no exception. The "offset growth elsewhere" rule for the app entry and the one-way wording for core and the page-weight file in the bullets around this one no longer apply to these budgets (everything else stays as described until step 4: `plainkit.audit`, `plainkit.blazor`, the element, module and base budgets).
- **Size budget policy, accepted 2026-11-23 (owner, option B of `docs/superpowers/specs/2026-11-19-budget-policy-rethink.md`; #1985).** Steps 2 to 4 are in force (the bullet above); the rest of this bullet is the accepted policy, which takes effect step by step (spec section 8, steps 5 to 7). (1) **Release-relative ceilings:** page weight, core packed and unpacked, optional packages (measured +5 percent, replacing +1 percent) and Blazor `coreOnly` become last release measured +5 percent, set only by `node scripts/set-ceilings.mjs` in the release pull request; the app entry is re-based once to about 23.1 KB and then follows the same rule (this replaces the "offset growth elsewhere" rule of #514); the page layer stays a hard 10 KB. (2) **Advisory, with a backstop:** the 4 KB element rule becomes an advisory table with an 8 KB hard backstop; base runtime, js-module, base-js, app page type and Blazor `full` become advisory with a backstop at 2x the limit. (3) **Cheap exception:** a ledger entry `{ budget, pr, approvedBy, reason }` added in the pull request, approved there by the owner or the orchestrating agent; no carve-out issue, plan or expiry (hard gates stay exception-free). (4) **The lazy rule:** code not needed for first paint or a reference page and used by fewer than about one consumer in five is a lazy part loaded on the attribute that needs it; a large feature (above about 5 KB gzip) with its own audience goes in an optional package; **never defer a feature, split a file or withhold a property only to make a file shorter.** (5) **Readable code:** size-critical files use readable names, `===`, quoted selectors and comments, because the build minifies; a reserved-name test (#1980) guards base-class fields. (6) A trend report per release (`scripts/size-trend.mjs`) catches regressions, and the section-3 workarounds are cleaned up opportunistically, not in one sweep.
- **No silent failure.** No empty `catch`, no `.catch(() => {})`, no bare `console.*`: use the SDK logger (`createLogger(scope)` from `js/log.js`; elements have
  `this.log` and `this.warnOnce`). `core/tests/no-silent-catch.test.mjs` checks.
- **Only existing components.** Use the `pk-*` elements that exist; a gap is recorded in the standing "Tracker: components the SDK lacks" issue (#336), not invented locally. Reuse them and hand-roll nothing: if no element does what you need, file the issue and park the work until it is resolved, do not build a local stand-in (tabular data is always `pk-table`). See `core/STANDARDS.md`, "Composition".
- **Composition tiers.** Every element's `meta.json` declares a `tier` (`element`, `component`, `page`, `shell`; never `module`), and a `page` also names its `pageType`, the `core/js/app/pages` factory it belongs to. An element's own js/html/css may not name an element of a higher tier (C1), and a `tier: element` element renders no `pk-*` at all, being built from base HTML only (C4: name lookups and events from slotted children are fine; static helper functions do not count when listed in the reviewed `core/tools/tiers.helpers.json`, #766) (`core/tools/tiers.mjs`, `core/tests/tiers.test.mjs`). Findings that predate the rule are in `core/tools/tiers.baseline.json`: only new ones fail, the baseline only shrinks (fix the source and remove the entry; never add one). The design is `docs/superpowers/specs/2026-09-30-composition-tiers-design.md` (#736).
- **Blazor stays a thin 1:1 wrapper.** `scripts/tests/blazor-wrapper.test.mjs` (#801): every hand-written file under `blazor/src/PlainKit.Blazor` is listed with a category in `blazor/handwritten.json`; component names are `Pk` + the tag; no timers, stale-load guards, retry loops or layout recipes in hand-written components; per-file line budgets and the known debt are in `blazor/handwritten.baseline.json`, which only shrinks (lower a budget when a file shrinks, delete debt you pay; never raise a budget or add an entry to hide a finding: put the behaviour in core or the generator). A mapping marked `"existing"` needs an `existingReason`. A new parameter or event on such a component is a mapping entry with `"extra": true` (normal mapping syntax): the generator writes it into a partial companion (`Generated/<Component>.Extra.cs`), so the hand-written file does not grow (#1407).
- **Privacy.** No personal paths, real email addresses or internal tracker references anywhere (`core/tests/privacy.test.mjs`).

## Issues about how something looks

An issue about a visual defect or a layout expectation carries pictures, not only words: a **found** image (what you saw) and, where one exists, an **expected** image or mockup, with the measurements
(sizes, gaps, contrast) in the text next to them. GitHub has no upload API for issue attachments, so push each image with `node scripts/issue-image.mjs <issue> <file.png> --name found` (then `--name expected`): it
stores it on the orphan branch `issue-images` (never merged into `main`, nothing but screenshots, 2 MB at most) and prints the markdown to paste into the issue (`--comment` posts it for you).

## Commits, pull requests, issues

- Commit messages: a short imperative subject and a body saying why. End with the attribution the tool gives you (the `Co-Authored-By` line); do the
  same in the pull request description when the tool gives one. Do not invent your own.
- Pull request: use `.github/pull_request_template.md`. One `Closes #n` per issue, each on its own line (GitHub closes only the first of a list), **when the pull
  request finishes the issue: merging closes it automatically** (owner directive). `Refs #n` only for an issue the pull request merely advances, and then say on the issue
  what remains. The description says what changed and why, and how you verified it.
- **Issue hygiene.** Comment on the issue with what changed and what remains, and tick the checklist items the pull request completes. Never close an issue by
  hand: the merge of a `Closes #n` pull request does it (an issue decided against is closed by the owner as "not planned").

## Releases

- **Packages are published only from a version tag.** Merging to `main` never publishes anything. CI may build and pack for verification but never pushes to a registry.
- A release goes through a release pull request (`release/X.Y.Z`, template `release.md`): `core/VERSION` set, the changelog compiled
  (`node scripts/changelog.mjs compile --version X.Y.Z`), the API baseline refreshed. The tag `vX.Y.Z` must equal `core/VERSION`; `release.yml` refuses otherwise.
- **Cadence:** a release is cut when a batch of finished issues is worth shipping, not on a schedule. nuget.org versions cannot be deleted, only unlisted,
  so publish less often, not more.
- Details: `CONTRIBUTING.md` ("Versioning and releases") and `PUBLISHING.md`.

## Never, without the owner

Push tags (a tag publishes), publish to any registry, change repository settings (branch protection, merge settings, secrets, Pages),
close issues by hand, force-push (to any shared branch), delete branches you did not create. If the task seems to need one of these,
stop and say so on the issue or in your report.
