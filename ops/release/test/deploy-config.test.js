const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

// Windows may resolve bash.exe to the WSL launcher even without a distribution.
const gitBash = resolve(process.env.ProgramFiles || 'C:/Program Files', 'Git/bin/bash.exe');
const bash = process.platform === 'win32' && existsSync(gitBash) ? gitBash : 'bash';

const read = path => readFileSync(resolve(__dirname, '..', path), 'utf8').replaceAll('\r', '');
const staging = read('staging.tf');
const workflow = read('../../.github/workflows/release-deploy.yml');
const deploy = workflow.split('  deploy:\n')[1].split('        run: |\n')[1].replace(/^          /gm, '');

test('stagingIsTheOnlyConfiguredEnvironment', () => {
  assert.deepEqual(readdirSync(resolve(__dirname, '..')).filter(name => /\.tf(?:\.json)?$/.test(name)), ['staging.tf']);
  assert.match(staging, /POSTGRES_DB: softwater_staging/);
  assert.match(staging, /staging-data:\/var\/lib\/postgresql\/data/);
  assert.match(staging, /database:\s+internal: true/);
  assert.match(staging, /--spring.datasource.username=softwater_app/);
  assert.doesNotMatch(staging, /ports:|network_mode:|digitalocean_droplet|review|production/i);
  assert.match(deploy, /docker compose --project-name softwater-staging/);
  assert.match(staging, /provider\s+= "DigitalOcean"/);
  assert.doesNotMatch(staging, /^\s*resource\s/m);
  const accounts = { admin: 'swadmin', owner: 'softwater', deploy: 'deploy' };
  const assignments = Object.entries(accounts).map(([role, name]) => role + ' = "' + name + '"');
  assert.equal(read('env/staging.tfvars').trim().replace(/\s+/g, ' '),
    'accounts = { ' + assignments.join(' ') + ' }');
  for (const [role, name] of Object.entries(accounts)) {
    assert.ok(staging.includes('var.accounts.' + role + ' == "' + name + '"'));
  }
  assert.doesNotMatch(workflow, />\s*\S*staging\.tfvars/);
  assert.match(workflow, /plan -var-file=env\/staging\.tfvars/);
});

test('noProductionJobExists', () => {
  const jobs = workflow.split('\njobs:\n')[1];
  assert.deepEqual([...jobs.matchAll(/^  ([\w-]+):/gm)].map(m => m[1]), ['build', 'deploy']);
  assert.deepEqual([...jobs.matchAll(/^    environment: (.+)$/gm)].map(m => m[1]), ['staging']);
  assert.doesNotMatch(workflow, /production|refs\/tags|^\s+tags:/im);
});

test('onlyMainCanDeployStaging', () => {
  assert.match(workflow, /schedule:\s+- cron: '30 19 \* \* \*'\s+workflow_dispatch:/);
  assert.equal(workflow.match(/^    if: github.ref == 'refs\/heads\/main'$/gm)?.length, 2);
  assert.equal(workflow.match(/^    runs-on: ubuntu-latest$/gm)?.length, 2);
  assert.match(workflow, /^    environment: staging$/m);
  assert.doesNotMatch(workflow, /production|refs\/tags|self-hosted|sudo|systemctl|\/opt\//i);
});

test('deployRunsFlyway', () => {
  const remote = deploy.split("<<'DEPLOY'\n")[1].split('\nDEPLOY')[0];
  for (const script of [deploy, remote]) {
    const syntax = spawnSync(bash, ['-n'], { input: script, encoding: 'utf8' });
    assert.equal(syntax.status, 0, syntax.stderr);
  }
  const modules = read('../../schema/modules.txt').trim().split(/\s+/).join(' ');
  assert.ok(remote.includes('for module in ' + modules + '; do'));
  const steps = ['stat -c', 'up -d --wait db', 'stop api', 'run --rm -T flyway',
    '-url=jdbc:postgresql://db:5432/softwater_staging -user=softwater_owner',
    '-schemas="$module" -locations="filesystem:/flyway/sql/$module" -cleanDisabled=true migrate',
    'up -d --force-recreate api', 'run --rm -T probe', 'restoring previous release', 'ln -sfn'];
  let last = -1;
  for (const step of steps) {
    const index = remote.indexOf(step);
    assert.ok(index > last, step);
    last = index;
  }
});

test('secretsAreReferencesOnly', () => {
  for (const key of ['HOST', 'USER', 'SSH_KEY', 'KNOWN_HOSTS']) {
    assert.ok(workflow.includes('STAGING_' + key + ': $' + '{{ secrets.STAGING_' + key + ' }}'));
  }
  assert.match(deploy, /-configFiles=\/run\/secrets\/flyway.conf/);
  for (const name of ['postgres', 'flyway', 'api']) {
    assert.ok(staging.includes('/srv/softwater/shared/staging-' + name + '.env:/run/secrets/'));
  }
  assert.doesNotMatch(workflow + staging,
    /BEGIN .*PRIVATE KEY|(?:password|token|secret|private_key)\s*[:=]|postgresql:\/\/[^/\s]*@/i);
});

test('reloadUsesMigrationEntryPoint', () => {
  assert.equal(deploy.match(/--mode reload/g)?.length, 1);
  assert.match(deploy, /test -f "\$override"[\s\S]*-cleanDisabled=true migrate[\s\S]*if \[\[ -n "\$2" \]\]; then\n +".*" run --rm -T migrate --mode reload --org "\$2" <\/dev\/null\nfi/);
  assert.match(deploy, /bash -se -- '\$dest' '\$RELOAD_ORG'/);
});

test('nightlyAndManualUsePinnedSsh', () => {
  // Run the actual runner script with a local SSH stand-in and no network.
  const standIn = [
    'ssh() {',
    '  [[ $(cat "$ssh_dir/known_hosts") == fixture-host && $(cat "$ssh_dir/key") == fixture-key ]] || return 1',
    '  echo "$*"',
    '}'
  ].join('\n');
  const script = standIn + '\n' + deploy.replace('< release.tgz', '< /dev/null');
  for (const [event, org, allowed] of [
    ['schedule', '', true], ['schedule', 'ORG1', false],
    ['workflow_dispatch', '', true], ['workflow_dispatch', 'ORG1', true],
    ['workflow_dispatch', '--help', false], ['workflow_dispatch', "bad' input", false],
    ['workflow_dispatch', 'x;exit 0', false]
  ]) {
    const result = spawnSync(bash, ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_EVENT_NAME: event, RELOAD_ORG: org,
        STAGING_USER: 'deploy', STAGING_HOST: 'staging.invalid', STAGING_SSH_KEY: 'fixture-key',
        STAGING_KNOWN_HOSTS: 'fixture-host', GITHUB_RUN_ID: '22', GITHUB_RUN_ATTEMPT: '1' }
    });
    assert.equal(result.status === 0, allowed, event + ' ' + org + result.stderr);
    const calls = result.stdout.trim().split('\n').filter(Boolean);
    assert.equal(calls.length, allowed ? 2 : 0);
    for (const call of calls) {
      assert.match(call, /StrictHostKeyChecking=yes .*UserKnownHostsFile=.*\/known_hosts .*deploy@staging\.invalid/);
      assert.ok(call.includes('/srv/softwater/releases/staging-22-1'));
    }
  }
});

test('allReleaseSignalsHaveOnCallAlerts', () => {
  const rules = read('monitoring.yml').split('      - alert: ').slice(1);
  const expected = {
    health: '< 1', error_rate: '> 0.05', outbox_lag_seconds: '> 120',
    sms_dead: '> 0', sms_unknown: '> 0', bill_task_failures: '> 0', backup_success: '< 1'
  };
  assert.equal(rules.length, Object.keys(expected).length);
  for (const [signal, comparison] of Object.entries(expected)) {
    const selector = '{environment="staging", release_signal="' + signal + '"}';
    const rule = rules.find(value => value.includes(selector + ' ' + comparison));
    assert.ok(rule, signal);
    assert.ok(rule.includes('or absent(' + selector + ')'), signal);
    assert.match(rule, /labels: \{ team: on-call, environment: staging \}/);
  }
});
