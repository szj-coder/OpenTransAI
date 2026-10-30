import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { stagePackage, verifyPackage, publishPackage, verificationDigest } from '../scripts/artifacts.mjs';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'opentransai-artifact-test-'));
  t.after(() => rm(root, { recursive: true, force: true })); await mkdir(join(root, 'extension'));
  for (const name of ['README.md', 'LICENSE', 'NOTICE']) await writeFile(join(root, name), name);
  await writeFile(join(root, 'package.json'), '{"version":"1.0.0"}');
  await writeFile(join(root, 'extension/manifest.json'), '{"version":"1.0.0"}');
  await writeFile(join(root, 'extension/ui.css'), '.field-hint{font-size:12px}'); return root;
}
test('source, directory and ZIP hashes match and generated metadata excludes itself', async t => {
  const root = await fixture(t), candidate = await stagePackage(root); t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  assert.equal((await verifyPackage(candidate)).files, 6); assert.equal(candidate.info.files['BUILD_INFO.json'], undefined);
  const evidence = await publishPackage(candidate); assert.equal(evidence.zipSha256.length, 64);
  assert.equal((await readFile(join(root, 'dist/OpenTransAI/ui.css'), 'utf8')), '.field-hint{font-size:12px}');
});
for (const change of ['css', 'missing', 'extra', 'symlink', 'zip']) test('rejects ' + change + ' and preserves prior dist', async t => {
  const root = await fixture(t); await mkdir(join(root, 'dist')); await writeFile(join(root, 'dist/OpenTransAI.zip'), 'previous-package');
  const candidate = await stagePackage(root); t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  if (change === 'css') await writeFile(join(candidate.folder, 'ui.css'), 'old-css');
  if (change === 'missing') await rm(join(candidate.folder, 'NOTICE'));
  if (change === 'extra') await writeFile(join(candidate.folder, 'fixture.js'), 'test');
  if (change === 'symlink') await symlink(join(root, 'README.md'), join(candidate.folder, 'linked'));
  if (change === 'zip') await writeFile(candidate.zip, 'broken zip');
  await assert.rejects(publishPackage(candidate)); assert.equal(await readFile(join(root, 'dist/OpenTransAI.zip'), 'utf8'), 'previous-package');
});
test('rejects source drift, dev files, symlinks and version mismatch', async t => {
  const root = await fixture(t), before = await verificationDigest(root), candidate = await stagePackage(root); t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  await writeFile(join(root, 'extension/ui.css'), 'changed'); assert.notEqual(await verificationDigest(root), before); await assert.rejects(verifyPackage(candidate));
  await writeFile(join(root, 'package.json'), '{"version":"2.0.0"}'); await assert.rejects(stagePackage(root), /versions differ/);
  await writeFile(join(root, 'extension/settings-adapter.js'), 'test'); await assert.rejects(stagePackage(root), /Development file/);
});
