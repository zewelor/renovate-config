# Shared Renovate presets

Independently selectable presets for repositories that adopt this policy:

- `github-actions` pins external actions to full commit SHAs and enables
  automerge for initial pins and updates, including major updates. The rule
  applies to dependencies extracted by the `github-actions` manager as
  `action`. For `digest` and `pinDigest` only, missing timestamps do not block
  updates while [Renovate #45236](https://github.com/renovatebot/renovate/issues/45236)
  affects branch checks. Renovate still checks known release dates during lookup.
  Configure merge settings and required CI checks in each repository.
- `security` labels GitHub vulnerability PRs and follows the repository's
  automerge settings. Renovate's native defaults skip ordinary update schedules,
  release-age delays, groups, and PR limits when creating these fixes.
- `go` groups the extracted Go module directive, toolchain, Go build images,
  setup-go and mise declarations named `go`, `golang` or
  `docker.io/library/golang`; bumps the `go` directive in `go.mod`; and enables
  `gomodTidy`. This raises a module's minimum supported Go version when the
  directive is updated. Grouping combines available compatible updates; it
  does not make all declarations update at the same time. Patches are kept
  separate from minor updates and are eligible for Renovate-managed PR
  automerge after CI. Digest-only, minor and major updates do not gain
  automerge from this preset. Set required CI checks in each consuming repo.
- `dprint` updates `npm:<package>@<version>` references for scoped and
  unscoped packages and supported WASM URLs in `dprint.json(c)` and
  `.dprint.json(c)`. If `enabledManagers` is restricted, include `custom.regex`.
  Keep schedules and automerge policy in the consuming repo. The WASM rules
  come from [kachick's dprint preset 1.3.0](https://github.com/kachick/renovate-config-dprint/tree/1.3.0)
  under the [MIT license](presets/dprint.LICENSE).
- `ruby-version` replaces the built-in `.ruby-version` manager with a custom
  regex manager for a root-level file containing a numeric `major.minor.patch`
  version. It looks up `docker.io/library/ruby` using Docker versioning. Check
  whether availability of that image is an appropriate signal: DHI or custom
  Ruby images for the same version may not yet be available. Keep any project
  synchronization workflow and tag exceptions locally. If `enabledManagers`
  is restricted, include `custom.regex`.
- `k3s-stable` defines the `custom.k3sStable` datasource from the K3s stable
  channel. It preserves the consumer’s minimum release age and allows updates
  when the channel omits release timestamps. Consumers define their own managers, version
  parsing, schedules and automerge rules. Availability in this channel does not
  by itself verify compatibility with a project's deployment.
- `nginx-stable` follows the current NGINX Stable line for the Docker Official
  Image `nginx` and Docker Hardened Image `dhi.io/nginx`. Docker versioning
  preserves each image's tag variant and precision.
- `postgresql-18` keeps the Docker Official Image `postgres` (and its Docker
  Hub registry aliases) on major version `18` (`/^18(?:[.-]|$)/`) using Docker
  versioning so each image's tag variant and precision are preserved. Keep
  automerge, schedule and digest pinning policies in the consuming repository.
- `annotations` reads version metadata from comments immediately above
  Dockerfile `ARG`/`ENV` declarations and YAML, TOML or JSON scalars. It extends
  Renovate's `customManagers:dockerfileVersions` for Dockerfiles and adds the
  scalar matcher described below. Keep datasource definitions, schedules and
  automerge rules in separate presets or local configuration. If
  `enabledManagers` is restricted, include `custom.regex`.
- `ruby-images` pins digests for `ruby`, `dhi.io/ruby` and `ghcr.io/zewelor/ruby`
  and enables automerge for `digest` and `patch` updates. It does not enable
  automerge for the initial `pinDigest`, minor or major updates; inherited and
  local rules still apply. Automerge uses `branch` as the shared default, so Ruby
  image updates follow the same process across projects. Override it locally
  when a repository has a specific reason to use another method. Keep schedules
  and other project exceptions local. Verify CI for both build and runtime
  images, including separate updates.

## Using the presets

Select only the applicable presets and keep one repository configuration
entry point. By default, follow the preset repository's default branch:

```json
{
  "extends": [
    "config:recommended",
    "github>zewelor/renovate-config//presets/github-actions",
    "github>zewelor/renovate-config//presets/go",
    "github>zewelor/renovate-config//presets/dprint",
    "github>zewelor/renovate-config//presets/security",
    "github>zewelor/renovate-config//presets/annotations",
    "github>zewelor/renovate-config//presets/k3s-stable",
    "github>zewelor/renovate-config//presets/nginx-stable",
    "github>zewelor/renovate-config//presets/postgresql-18",
    "github>zewelor/renovate-config//presets/ruby-version",
    "github>zewelor/renovate-config//presets/ruby-images"
  ]
}
```

Unpinned references follow the default branch, so preset changes affect
consumers on subsequent Renovate runs without a preset-version PR in each
consumer. Review and validate changes before merging them into that branch.
When a project needs a specific version, append `#<tag>` using a verified
published tag. Keep release tags immutable and update pinned consumers through
reviewed Renovate PRs or a deliberate edit. Verify that each consumer resolves
its chosen reference successfully.

The former root-level references `github>zewelor/renovate-config:github-actions`
and `github>zewelor/renovate-config:go` must be changed to the `//presets/`
paths above when consuming the reorganized default branch. References pinned
to an earlier tag continue to use the files from that tag.

Presets in `extends` are resolved in order; local settings apply afterwards.
`packageRules` are mergeable: matching later rules override scalar properties
from earlier rules, while mergeable options have their own merge semantics. A
local rule can therefore override automerge for a specific action. Compare the
resolved configuration and effective rules, including any other inherited
presets and local rules. Preserve project-specific schedules, release ages,
automerge policies, pinning and exceptions. Verify repository protections,
required checks and branch/PR CI triggers before enabling automerge; enabling a
rule alone does not ensure checks exist or ran. Projects that previously
allowed non-action workflow dependencies to automerge need an explicit local
policy for them if that behavior is to remain.

Use `ubuntu-latest` in workflows unless a specific requirement justifies a
runner exception. CI for Go projects should run `go mod tidy -diff` for each
module. Neither workflow runner nor CI checks are configured by these presets.
Do not add version declarations solely to make a group.

## Security updates

Enable the GitHub dependency graph and Dependabot alerts. Grant the installed
Renovate app read access to Dependabot alerts. Confirm a Renovate security PR
outside the routine update window before switching PR authors. Disable
Dependabot security updates only once Renovate covers the relevant dependencies,
and keep Dependabot alerts enabled.

The repository controls `automerge` and `automergeType`. When automerge is
enabled, Renovate waits for passing checks. Use `pr` when the repository
requires pull requests. Use `branch` when CI runs on Renovate branch pushes and
Renovate can push to the base branch. Set these options under
`vulnerabilityAlerts` to choose a policy specifically for security fixes.

The preset applies to advisories GitHub reports for dependencies Renovate can
match. Explicit package exclusions still apply. Keep existing remediation for
dependencies outside that coverage. Helm charts and OCI images need separate
verification of the versions they ship.
See the [Renovate vulnerability alerts documentation](https://docs.renovatebot.com/configuration-options/#vulnerabilityalerts).

## NGINX Stable images

Use a numeric tag with the variant you need. For example, `1.30.6-alpine`
can update to `1.30.7-alpine` when that tag appears in the same registry.
A plain `1.30.6` waits for a plain newer tag. Keep registry authentication,
digest pinning and automerge policy in the consuming repository. Remove the
old local version filter when adopting the preset.

Renovate in this repository reads the Stable line from the
[NGINX versions file](https://github.com/nginx/nginx.org/blob/main/xml/versions.xml)
and opens a PR to update the preset when that line changes. Before merging
that PR, check that the new line has a published tag for the variants in use.
Check the [Docker Official Image manifest](https://github.com/docker-library/official-images/blob/master/library/nginx)
or the [DHI tag log](https://github.com/docker-hardened-images/log/tree/main/dhi/nginx).

## Version annotations

Keep dependency identity and version parsing beside the version:

```dockerfile
# renovate: datasource=github-releases depName=openai/codex extractVersion=^rust-v(?<version>\d+\.\d+\.\d+)$
ARG CODEX_VERSION=0.167.0
```

```yaml
# renovate: datasource=docker depName=adguard/adguardhome
adguardhome_docker_version: "v0.107.79"
```

The scalar matcher scans `*.yml`, `*.yaml`, `*.toml`, `*.json`, `*.json5` and
`*.jsonc`. Put a `# renovate:` or `// renovate:` comment on its own line,
immediately above the assignment. The required fields are `datasource` and
`depName`, followed optionally by `versioning` and `extractVersion`, in that
order. Field values cannot contain whitespace. Keys use letters, digits and
underscores, optionally quoted; values are unquoted or single/double quoted
and cannot contain whitespace. JSON comments require a format that permits
them, such as JSONC devcontainer files. Inline annotations are not supported.
For Dockerfiles, use `<NAME>_VERSION` variables and the
[upstream preset's syntax](https://docs.renovatebot.com/presets-customManagers/#custommanagersdockerfileversions).

Use `extractVersion` with a named `version` capture when a release tag needs
normalization. The stored value must already use the normalized form.
`custom.k3sStable` annotations also need the separate `k3s-stable` preset.
Remove the local annotation managers when adopting `annotations` so they do
not extract the same declarations twice. Keep managers with a different
contract, such as Grafana dashboards or an unannotated Alpine version, local.

## Validation

GitHub Actions runs checks on pushes and pull requests. For same-repository
Renovate PR events initiated by Renovate, the branch push supplies the checks;
human-initiated PR events still run them. To run the checks locally with a Node
version supported by the Renovate dependency:

```sh
npm ci
npm test
```

The validator checks the presets but does not resolve
remote references. Run a Renovate extraction dry-run and inspect the resolved
configuration and logs to verify an `extends` reference; a successful validator
exit alone is insufficient. The policy tests exercise Renovate's
package-rule engine for actions, non-actions, Go declarations, Ruby images,
PostgreSQL 18 candidate filtering and local exceptions, plus Ruby version
extraction. These tests use a pinned
Renovate version and its internal rule engine; update the tests when changing
that version. The K3s test also exercises the channel response transformation.
The NGINX test exercises the Stable-line update and checks how Docker Compose
updates resolve with different tags available in the registry.
The annotation tests resolve the inherited Dockerfile preset and exercise
file matching, extraction metadata and isolated version replacements through
Renovate's replacement engine, including CRLF, quoted scalars and unchanged
unrelated values.
These focused tests use
representative dependency metadata rather than running a full bot update.
Validation is not proof of hosted bot behavior. In each consumer also validate resolved `extends`,
extract actual dependencies, compare effective policies, exercise version
replacements and verify CI and required checks. Record hosted bot evidence
separately. Review existing manager-level automerge and its required checks
before migrating that policy.

## Ruby image versions in CI

Prefer literal image tags and digests so Renovate's native Dockerfile manager
can update them. If a host CI job needs the same numeric Ruby version, read it
from the image tag rather than introducing an ARG and a custom image updater
solely for that job. Keep the parser local to the consumer's Dockerfile format.
Matching the Ruby version number does not reproduce the image's operating
system or native libraries; use container builds and tests for those guarantees.
