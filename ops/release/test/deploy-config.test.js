const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

const read = path => readFileSync(resolve(__dirname, '..', path), 'utf8').replaceAll('\r', '');
const staging = read('staging.tf');
const production = read('production.tf');
const workflow = read('../../.github/workflows/release-deploy.yml');
const deploy = workflow.split('  deploy:\n')[1].split('        run: |\n')[1].replace(/^          /gm, '');

test('stagingAndProductionUseSeparateDataStores', () => {
  assert.match(staging, /resource "digitalocean_droplet" "staging"/);
  assert.match(staging, /CREATE DATABASE softwater_staging;/);
  assert.match(staging, /softwater_app LOGIN NOSUPERUSER NOBYPASSRLS/);
  assert.match(staging, /backups\s+= true/);
  assert.match(staging, /listen 127.0.0.1:8443 ssl/);
  assert.match(staging, /length\(distinct\(values\(local.accounts\)\)\) == local.count_accounts/);
  assert.match(production, /output "production_enabled" \{\s+value = false/);
  assert.doesNotMatch(production, /^\s*(resource|module|provider|data)\b/m);
  assert.doesNotMatch(deploy, /production|review/i);
});

test('productionDeployRequiresRcTag', () => {
  // The maintainer withheld production authorization. Even RC tags must fail closed.
  assert.deepEqual([...workflow.split('jobs:\n')[1].matchAll(/^  (\w+):$/gm)].map(m => m[1]),
    ['build', 'deploy']);
  assert.equal(workflow.match(/^    if: github.ref == 'refs\/heads\/main'$/gm)?.length, 2);
  assert.match(workflow, /^    environment: staging$/m);
  assert.doesNotMatch(workflow, /production|refs\/tags|^\s+push:/im);
});

test('deployRunsFlyway', () => {
  const syntax = spawnSync('bash', ['-n'], { input: deploy, encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);
  const modules = read('../../schema/modules.txt').trim().split(/\s+/).join(' ');
  assert.ok(deploy.includes('for module in ' + modules + '; do'));
  assert.match(deploy, /systemctl stop[\s\S]*flyway -url=jdbc:postgresql:\/\/127\.0\.0\.1\/softwater_staging -user=softwater_owner[\s\S]*-schemas="\$1" -locations="filesystem:\$PWD\/schema\/\$1" -cleanDisabled=true migrate[\s\S]*systemctl start/);
});

test('secretsAreReferencesOnly', () => {
  assert.match(deploy, /source \/etc\/softwater\/staging\/flyway/);
  assert.doesNotMatch(workflow + staging + production,
    /BEGIN .*PRIVATE KEY|(?:password|token|secret|private_key)\s*[:=]|postgresql:\/\/[^/\s]*@/i);
});

test('reloadUsesMigrationEntryPoint', () => {
  assert.equal(deploy.match(/--mode reload/g)?.length, 1);
  assert.match(deploy, /-cleanDisabled=true migrate[\s\S]*if \[\[ -n "\$2" \]\]; then[^]*?migrate --mode reload --org "\$2"\nfi/);
  assert.match(deploy, /bash -se -- '\$dest' '\$RELOAD_ORG'/);
  const guard = deploy.slice(0, deploy.indexOf('dest='));
  for (const [event, org, allowed] of [
    ['schedule', '', true], ['schedule', 'ORG1', false],
    ['workflow_dispatch', 'ORG1', true], ['workflow_dispatch', '--help', false],
    ['workflow_dispatch', "bad' input", false], ['workflow_dispatch', 'x;exit 0', false]
  ]) {
    const result = spawnSync('bash', ['-c', guard], {
      env: { ...process.env, GITHUB_EVENT_NAME: event, RELOAD_ORG: org }
    });
    assert.equal(result.status === 0, allowed, event + ' ' + org);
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
