import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = process.env.RENOVATE_ROOT ?? require.resolve('renovate/package.json').replace(/\/package\.json$/, '');
const { getConfig } = await import(pathToFileURL(`${root}/dist/config/defaults.js`));
const { init } = await import(pathToFileURL(`${root}/dist/logger/index.js`));
const { getDatasources } = await import(pathToFileURL(`${root}/dist/modules/datasource/index.js`));
const { extractPackageFile: extractCompose } = await import(pathToFileURL(`${root}/dist/modules/manager/docker-compose/index.js`));
const { lookupUpdates } = await import(pathToFileURL(`${root}/dist/workers/repository/process/lookup/index.js`));
const { applyPackageRules } = await import(pathToFileURL(`${root}/dist/util/package-rules/index.js`));
const { mergeChildConfig } = await import(pathToFileURL(`${root}/dist/config/utils.js`));
const { default: platforms } = await import(pathToFileURL(`${root}/dist/modules/platform/api.js`));
const { setPlatformApi } = await import(pathToFileURL(`${root}/dist/modules/platform/index.js`));
const { isLimitReached, setCount } = await import(pathToFileURL(`${root}/dist/workers/global/limits.js`));
const { detectVulnerabilityAlerts } = await import(pathToFileURL(`${root}/dist/workers/repository/init/vulnerability.js`));
const { isScheduledNow } = await import(pathToFileURL(`${root}/dist/workers/repository/update/branch/schedule.js`));
const { resolveBranchStatus } = await import(pathToFileURL(`${root}/dist/workers/repository/update/branch/status-checks.js`));
const { Settings } = require('luxon');
const actions = JSON.parse(await readFile(new URL('../presets/github-actions.json', import.meta.url)));
const go = JSON.parse(await readFile(new URL('../presets/go.json', import.meta.url)));
const postgresql18 = JSON.parse(await readFile(new URL('../presets/postgresql-18.json', import.meta.url)));
const rubyImages = JSON.parse(await readFile(new URL('../presets/ruby-images.json', import.meta.url)));
const rubyVersion = JSON.parse(await readFile(new URL('../presets/ruby-version.json', import.meta.url)));
const repoConfig = JSON.parse(await readFile(new URL('../.github/renovate.json', import.meta.url)));
const { extractPackageFile } = await import(pathToFileURL(`${root}/dist/modules/manager/custom/regex/index.js`));
const { getMatchingFiles } = await import(pathToFileURL(`${root}/dist/workers/repository/extract/file-match.js`));
await init();
const apply = (preset, dep) => applyPackageRules({ automerge: false, ...dep, packageRules: preset.packageRules });

for (const updateType of ['minor', 'patch', 'major']) {
  const dep = { manager: 'npm', datasource: 'npm', packageName: 'renovate', depName: 'renovate', updateType };
  const result = await apply(repoConfig, { ...getConfig(), ...dep });
  assert.equal(result.automerge, true, `renovate ${updateType}`);
  assert.equal(result.automergeType, 'branch');
  assert.equal(result.updateNotScheduled, true);
  assert.equal(result.rangeStrategy, 'update-lockfile', `renovate ${updateType} range strategy`);
}
for (const dep of [
  { manager: 'npm', datasource: 'npm', packageName: 'another-package', depName: 'another-package' },
  { manager: 'github-actions', datasource: 'github-tags', packageName: 'renovate', depName: 'renovate' },
]) assert.equal((await apply(repoConfig, { ...dep, updateType: 'minor' })).automerge, false, JSON.stringify(dep));

for (const updateType of ['major', 'minor', 'patch', 'pin', 'pinDigest', 'digest']) {
  const result = await apply(actions, { manager: 'github-actions', depType: 'action', depName: 'actions/checkout', updateType });
  assert.equal(result.pinDigests, true, `action ${updateType} pinning`);
  assert.equal(result.automerge, true, `action ${updateType}`);
  const behaviour = ['pinDigest', 'digest'].includes(updateType) ? 'timestamp-optional' : undefined;
  assert.equal(result.minimumReleaseAgeBehaviour, behaviour, `action ${updateType} release age`);
}
for (const dep of [
  { manager: 'github-actions', depType: 'workflow', depName: 'owner/reusable' },
  { manager: 'github-actions', depType: 'service', depName: 'postgres' },
  { manager: 'github-actions', depType: 'container', depName: 'golang' },
  { manager: 'dockerfile', depType: 'action', depName: 'golang' },
  { manager: 'github-actions', depType: 'uses-with', depName: 'go' },
]) {
  const result = await apply(actions, { ...dep, updateType: 'digest' });
  assert.equal(result.minimumReleaseAgeBehaviour, undefined, JSON.stringify(dep));
  assert.equal(result.pinDigests, undefined, JSON.stringify(dep));
  assert.equal(result.automerge, false, JSON.stringify(dep));
}

for (const dep of [
  { manager: 'gomod', depType: 'golang', depName: 'go' },
  { manager: 'gomod', depType: 'toolchain', depName: 'go' },
  { manager: 'dockerfile', depName: 'golang' },
  { manager: 'dockerfile', depName: 'docker.io/library/golang' },
  { manager: 'github-actions', depName: 'go' },
  { manager: 'mise', depName: 'go' },
]) {
  const patch = await apply(go, { ...dep, updateType: 'patch', ignoreTests: true });
  assert.equal(patch.groupName, 'Go toolchain', JSON.stringify(dep));
  assert.equal(patch.separateMinorPatch, true, JSON.stringify(dep));
  assert.equal(patch.automerge, true, JSON.stringify(dep));
  assert.equal(patch.automergeType, 'pr', JSON.stringify(dep));
  assert.equal(patch.platformAutomerge, false, JSON.stringify(dep));
  assert.equal(patch.ignoreTests, false, JSON.stringify(dep));
  for (const updateType of ['minor', 'major', 'digest', 'pinDigest']) {
    assert.equal((await apply(go, { ...dep, updateType })).automerge, false, `${dep.manager} ${updateType}`);
  }
}
assert.equal((await apply(go, { manager: 'gomod', depType: 'require', depName: 'example.com/go', updateType: 'patch' })).automerge, false);
assert.equal((await apply(go, { manager: 'gomod', depType: 'golang', depName: 'go' })).rangeStrategy, 'bump');
assert.equal((await apply(go, { manager: 'gomod', depType: 'toolchain', depName: 'go' })).rangeStrategy, undefined);
assert.equal((await apply(go, { manager: 'gomod', depType: 'require', depName: 'example.com/go' })).groupName, undefined);
const exception = await applyPackageRules({ manager: 'github-actions', depType: 'action', depName: 'actions/checkout', packageName: 'actions/checkout', packageRules: [...actions.packageRules, { matchPackageNames: ['actions/checkout'], automerge: false }] });
assert.equal(exception.automerge, false, 'a later local exception overrides the preset');
for (const packageName of ['ruby', 'dhi.io/ruby', 'ghcr.io/zewelor/ruby']) {
  for (const updateType of ['digest', 'pinDigest', 'patch', 'minor', 'major']) {
    const result = await apply(rubyImages, { datasource: 'docker', packageName, depName: packageName, updateType });
    assert.equal(result.pinDigests, true, `${packageName} pinning`);
    assert.equal(result.automerge, ['digest', 'patch'].includes(updateType), `${packageName} ${updateType}`);
    assert.equal(result.automergeType, ['digest', 'patch'].includes(updateType) ? 'branch' : undefined, `${packageName} ${updateType} merge type`);
  }
  const local = await applyPackageRules({ datasource: 'docker', packageName, depName: packageName, updateType: 'digest', packageRules: [...rubyImages.packageRules, { matchPackageNames: [packageName], automerge: false }] });
  assert.equal(local.automerge, false, `${packageName} local exception`);
  const localMergeType = await applyPackageRules({ datasource: 'docker', packageName, depName: packageName, updateType: 'digest', packageRules: [...rubyImages.packageRules, { matchPackageNames: [packageName], automergeType: 'pr' }] });
  assert.equal(localMergeType.automergeType, 'pr', `${packageName} local merge type exception`);
}
for (const dep of [
  { datasource: 'docker', packageName: 'ghcr.io/zewelor/ruby-other', depName: 'ghcr.io/zewelor/ruby-other' },
  { datasource: 'docker', packageName: 'example.com/ruby', depName: 'example.com/ruby' },
  { datasource: 'npm', packageName: 'dhi.io/ruby', depName: 'dhi.io/ruby' },
]) {
  const result = await apply(rubyImages, { ...dep, updateType: 'digest' });
  assert.equal(result.automerge, false, JSON.stringify(dep));
  assert.equal(result.pinDigests, undefined, JSON.stringify(dep));
}
const rubyManager = rubyVersion.customManagers[0];
assert.equal(rubyVersion['ruby-version'].enabled, false);
for (const input of ['3.4.7\n', '3.4.7']) {
  const { deps } = extractPackageFile(input, '.ruby-version', rubyManager);
  assert.equal(deps.length, 1);
  assert.equal(deps[0].currentValue, '3.4.7');
  assert.equal(deps[0].depName, 'docker.io/library/ruby');
  assert.equal(deps[0].datasource, 'docker');
  assert.equal(deps[0].versioning, 'docker');
}
for (const input of ['ruby-3.4.7\n', '3.4\n', '3.4.7\nother=3.4.7\n']) {
  assert.equal(extractPackageFile(input, '.ruby-version', rubyManager), null, input);
}
const dprint = JSON.parse(await readFile(new URL('../presets/dprint.json', import.meta.url)));
const dprintFile = 'nested/.config/dprint/dprint.jsonc';
const dprintFiles = ['dprint.json', 'dprint.jsonc', '.dprint.json', '.dprint.jsonc', dprintFile];
const candidateFiles = [...dprintFiles, 'other.jsonc', 'dprint.json.bak', 'dprintXjson'];
for (const manager of dprint.customManagers) {
  assert.deepEqual(
    new Set(getMatchingFiles(manager, candidateFiles)),
    new Set(dprintFiles),
    manager.depNameTemplate ?? manager.datasourceTemplate,
  );
}
const dprintConfig = JSON.stringify({ plugins: [
  'https://plugins.dprint.dev/markdown-0.29.0.wasm',
  'https://plugins.dprint.dev/g-plane/pretty_yaml-0.5.1.wasm',
  'https://plugins.dprint.dev/kachick/kdl-0.1.0.wasm',
  'npm:@dprint/oxc@0.54.1',
  'npm:dprint-plugin-example@1.2.3',
  'npm:@dprint/markdown',
  'npm:@dprint/exec@0.9.0/plugin.json@checksum',
] });
const dprintDeps = dprint.customManagers.flatMap(manager =>
  extractPackageFile(dprintConfig, dprintFile, manager)?.deps ?? []);
assert.deepEqual(dprintDeps.map(({ datasource, depName, currentValue }) => [datasource, depName, currentValue]), [
  ['github-releases', 'dprint/dprint-plugin-markdown', '0.29.0'],
  ['github-releases', 'g-plane/pretty_yaml', '0.5.1'],
  ['github-releases', 'kachick/dprint-plugin-kdl', '0.1.0'],
  ['npm', '@dprint/oxc', '0.54.1'],
  ['npm', 'dprint-plugin-example', '1.2.3'],
]);

const pgRule = await apply(postgresql18, { datasource: 'docker', packageName: 'postgres', depName: 'postgres' });
assert.equal(pgRule.versioning, 'docker');
assert.equal(pgRule.allowedVersions, '/^18(?:[.-]|$)/');
assert.equal(pgRule.automerge, false);
assert.equal(pgRule.schedule, undefined);
assert.equal(pgRule.pinDigests, undefined);
const docker = getDatasources().get('docker');
const prevGetReleases = docker.getReleases;
const prevGetDigest = docker.getDigest;
const pgTags = ['18', '18.7', '18.8', '19', '19.0', '181', '18-alpine', '18.7-alpine', '18-trixie', '19-alpine', '181-alpine', '18.7-trixie', '18.8-trixie', '18.8-alpine', '19.0-trixie'];
try {
  docker.getReleases = async () => ({ releases: pgTags.map(version => ({ version })) });
  docker.getDigest = async () => undefined;
  const pgUpdates = async image => {
    const { deps: [dep] } = extractCompose(`services:\n  db:\n    image: ${image}\n`, 'compose.yaml', {});
    const config = await applyPackageRules({ ...getConfig(), ...dep, manager: 'docker-compose', packageRules: postgresql18.packageRules });
    const result = (await lookupUpdates(config)).unwrap().val;
    assert.deepEqual(result.warnings, []);
    return result.updates.map(update => update.newValue);
  };
  assert.deepEqual(await pgUpdates('postgres:18'), []);
  assert.deepEqual(await pgUpdates('postgres:18-alpine'), []);
  assert.deepEqual(await pgUpdates('postgres:18.7-trixie'), ['18.8-trixie']);
  for (const name of ['library/postgres', 'docker.io/postgres', 'docker.io/library/postgres', 'index.docker.io/postgres', 'index.docker.io/library/postgres', 'registry-1.docker.io/postgres', 'registry-1.docker.io/library/postgres']) {
    assert.deepEqual(await pgUpdates(`${name}:18.7-trixie`), ['18.8-trixie'], name);
  }
  assert.deepEqual(await pgUpdates('ghcr.io/example/postgres:18'), ['181']);
} finally {
  docker.getReleases = prevGetReleases;
  docker.getDigest = prevGetDigest;
}
const security = JSON.parse(await readFile(new URL('../presets/security.json', import.meta.url)));
const vulnerableModule = 'example.com/affected';
const excludedModule = 'example.com/excluded';
const github = platforms.get('github');
let branchStatus = 'yellow';
platforms.set('github', {
  ...github,
  getBranchStatus: async () => branchStatus,
  getVulnerabilityAlerts: async () => [vulnerableModule, excludedModule].map(name => ({
    security_advisory: { identifiers: [], summary: 'Test advisory', description: '', severity: 'high' },
    security_vulnerability: {
      package: { ecosystem: 'go', name },
      first_patched_version: { identifier: 'v1.0.1' },
      severity: 'high',
    },
  })),
});
setPlatformApi('github');
const goDatasource = getDatasources().get('go');
const getGoReleases = goDatasource.getReleases;
const now = Settings.now;
try {
  Settings.now = () => Date.parse('2026-01-02T12:00:00Z');
  goDatasource.getReleases = async () => ({
    releases: ['v1.0.0', 'v1.0.1', 'v1.1.0'].map(version => ({ version, releaseTimestamp: '2026-01-02T08:00:00Z' })),
  });
  const baseConfig = mergeChildConfig(getConfig(), security);
  const repoPolicy = {
    ...baseConfig,
    automerge: true,
    automergeType: 'branch',
    timezone: 'UTC',
    prConcurrentLimit: 1,
    prHourlyLimit: 1,
    packageRules: [{
      matchManagers: ['gomod'],
      schedule: ['* * 1 * *'],
      minimumReleaseAge: '7 days',
      groupName: 'Go dependencies',
      ignoreTests: true,
      platformAutomerge: true,
    }, {
      matchPackageNames: [excludedModule],
      enabled: false,
    }],
  };
  const config = await detectVulnerabilityAlerts(repoPolicy);
  const moduleConfig = (depName, policy = config) => applyPackageRules({
    ...policy, depName, packageName: depName, manager: 'gomod', datasource: 'go', versioning: 'semver', currentValue: 'v1.0.0',
  });
  const fix = await moduleConfig(vulnerableModule);
  const excluded = await moduleConfig(excludedModule);
  const routine = await moduleConfig('example.com/routine');
  const manualPolicy = await detectVulnerabilityAlerts({ ...repoPolicy, automerge: false, automergeType: 'pr' });
  const manual = await moduleConfig(vulnerableModule, manualPolicy);
  assert.equal(fix.isVulnerabilityAlert, true);
  assert.equal(fix.automerge, true);
  assert.equal(fix.automergeType, 'branch', 'security fixes follow the repository merge mode');
  assert.equal(fix.platformAutomerge, false);
  assert.equal(fix.ignoreTests, false);
  assert.equal(manual.automerge, false, 'security fixes follow the repository automerge setting');
  assert.equal(excluded.isVulnerabilityAlert, true);
  assert.equal(excluded.skipReason, 'package-rules', 'explicit package exclusions apply to security fixes');
  for (const status of ['yellow', 'red', 'green']) {
    branchStatus = status;
    assert.equal(await resolveBranchStatus('renovate/go-vulnerability', false, fix.ignoreTests), status);
  }
  assert.deepEqual(fix.addLabels, ['security']);
  assert.equal(fix.groupName, null);
  assert.equal(fix.minimumReleaseAge, null);
  assert.equal(fix.prCreation, 'immediate');
  assert.equal(isScheduledNow(fix), true);
  const { updates } = (await lookupUpdates(fix)).unwrap().val;
  assert.deepEqual(updates.map(update => update.newValue), ['v1.0.1']);

  assert.equal(routine.isVulnerabilityAlert, undefined);
  assert.equal(routine.automerge, true);
  assert.equal(routine.automergeType, 'branch');
  assert.equal(routine.ignoreTests, true);
  assert.equal(routine.groupName, 'Go dependencies');
  assert.equal(routine.minimumReleaseAge, '7 days');
  assert.equal(isScheduledNow(routine), false);
  setCount('ConcurrentPRs', 1);
  setCount('HourlyPRs', 1);
  assert.equal(isLimitReached('ConcurrentPRs', { ...fix, upgrades: [fix] }), false);
  assert.equal(isLimitReached('ConcurrentPRs', { ...routine, upgrades: [routine] }), true);
} finally {
  platforms.set('github', github);
  setPlatformApi('github');
  goDatasource.getReleases = getGoReleases;
  Settings.now = now;
}
console.log('Policy cases passed');
