import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { projectRoot, verificationDigest, stagePackage, publishPackage } from './artifacts.mjs';
assert(Number(process.versions.node.split('.')[0]) >= 22, 'Full verification requires Node.js 22+');
const before = await verificationDigest();
const run = (args, env = {}) => execFileSync(process.execPath, args, { cwd: projectRoot, stdio: 'inherit', env: { ...process.env, ...env } });
let candidate;
try {
  const tests = (await readdir(join(projectRoot, 'tests'))).filter(name => name.endsWith('.test.mjs')).sort().map(name => 'tests/' + name);
  run(['--test', ...tests]);
  run(['scripts/check.mjs']);
  candidate = await stagePackage();
  const unpacked = join(candidate.staging, 'unpacked');
  execFileSync('unzip', ['-q', candidate.zip, '-d', unpacked]);
  run(['node_modules/@playwright/test/cli.js', 'test'], { OPENTRANSAI_EXTENSION_ROOT: unpacked, OPENTRANSAI_TEST_ROOT: '' });
  const report = JSON.parse(await readFile(resolve(process.env.OPENTRANSAI_REPORT_DIR || join(projectRoot, 'test-results/e2e'), 'results.json')));
  const collected = [];
  const collect = suite => { for (const spec of suite.specs || []) collected.push(...spec.tests); for (const child of suite.suites || []) collect(child); };
  for (const suite of report.suites) collect(suite);
  for (const [project, minimum] of [['browser', 11], ['extension', 7]]) assert(collected.filter(test => test.projectName === project).length >= minimum, `Missing required ${project} tests`);
  assert(collected.every(test => test.expectedStatus === 'passed' && test.results.at(-1)?.status === 'passed'), 'Skipped or unsuccessful browser test');
  assert.equal(await verificationDigest(), before, 'Source changed during verification');
  const evidence = await publishPackage(candidate); candidate = null;
  await mkdir(join(projectRoot, 'test-results'), { recursive: true });
  await writeFile(join(projectRoot, 'test-results/verification.json'), JSON.stringify({ passed: true, verificationDigest: before, ...evidence }, null, 2) + '\n');
  console.log('PASS: full verification, artifact consistency and publication to local dist.');
} finally { if (candidate) await rm(candidate.staging, { recursive: true, force: true }); }
