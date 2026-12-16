import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { stagePackage, verifyPackage, publishPackage, verificationDigest, sha256 } from '../scripts/artifacts.mjs';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'opentransai-artifact-test-'));
  t.after(() => rm(root, { recursive: true, force: true })); await mkdir(join(root, 'extension'));
  for (const name of ['README.md', 'LICENSE', 'NOTICE']) await writeFile(join(root, name), name);
  await writeFile(join(root, 'package.json'), '{"version":"1.0.0"}');
  await writeFile(join(root, 'extension/manifest.json'), '{"version":"1.0.0"}');
  await writeFile(join(root, 'extension/ui.css'), '.field-hint{font-size:12px}'); return root;
}
test('package checks distinguish page navigation from runtime resources', async t => {
  const root = await fixture(t), checker = join(root, 'scripts/check.mjs');
  await mkdir(join(root, 'scripts'));
  await copyFile(new URL('../scripts/check.mjs', import.meta.url), checker);
  await writeFile(join(root, 'extension/manifest.json'), JSON.stringify({
    version: '1.0.0', manifest_version: 3, background: { type: 'module', service_worker: 'background.js' },
    action: { default_popup: 'popup.html', default_icon: {} }, icons: {}, content_scripts: [], web_accessible_resources: [],
  }));
  await writeFile(join(root, 'extension/background.js'), '');
  const popup = join(root, 'extension/popup.html');
  const check = () => execFileSync(process.execPath, [checker], { stdio: 'pipe' });
  await writeFile(popup, '<a href="#zh">中文</a><div id="zh"></div><a href="https://example.org/">Website</a><link href="ui.css">');
  check();
  await writeFile(popup, '<a href="#missing">Missing</a>');
  assert.throws(check, /#missing/);
  await writeFile(popup, '<a href="missing.html">Missing</a>');
  assert.throws(check, /missing\.html/);
  for (const html of ['<script src="https://example.org/x.js"></script>', '<link href="https://example.org/ui.css">']) {
    await writeFile(popup, html);
    assert.throws(check, /Runtime resources must be local/);
  }
});
test('publishes one Web Store ZIP with a root manifest, nested assets and licenses, keeping build info local', async t => {
  const root = await fixture(t), dist = join(root, 'dist');
  const vendor = ['full.js', 'LICENSE', 'LICENSES/Apache-2.0.txt', 'THIRD_PARTY_LICENSES.md'].map(name => 'vendor/opencc-js/' + name);
  await mkdir(join(root, 'extension/vendor/opencc-js/LICENSES'), { recursive: true });
  for (const name of vendor) await writeFile(join(root, 'extension', name), name);
  const candidate = await stagePackage(root);
  t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  const evidence = await publishPackage(candidate);
  assert.deepEqual((await readdir(dist)).sort(), ['OpenTransAI', 'OpenTransAI.zip', 'OpenTransAI.zip.sha256']);
  const zip = join(dist, 'OpenTransAI.zip'), folder = join(dist, 'OpenTransAI');
  const expected = ['manifest.json', 'ui.css', 'LICENSE', 'NOTICE', ...vendor].sort();
  const members = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(members.sort(), expected);
  assert.equal(evidence.files, expected.length);
  const info = JSON.parse(await readFile(join(folder, 'BUILD_INFO.json')));
  assert.deepEqual(Object.keys(info.files).sort(), expected);
  assert.equal(info.sourceDigest, evidence.sourceDigest);
  for (const name of expected) {
    const source = await readFile(join(root, ['LICENSE', 'NOTICE'].includes(name) ? '' : 'extension', name));
    assert.deepEqual(await readFile(join(folder, name)), source);
    assert.deepEqual(execFileSync('unzip', ['-p', zip, name]), source);
    assert.equal(info.files[name], sha256(source));
  }
  assert.equal(evidence.zipSha256, sha256(await readFile(zip)));
  assert.equal(await readFile(zip + '.sha256', 'utf8'), evidence.zipSha256 + '  OpenTransAI.zip\n');
});
for (const change of ['css', 'missing', 'extra', 'symlink', 'zip', 'wrapped ZIP', 'changed ZIP member', 'changed build info']) test('rejects ' + change + ' and preserves prior dist', async t => {
  const root = await fixture(t); await mkdir(join(root, 'dist')); await writeFile(join(root, 'dist/OpenTransAI.zip'), 'previous-package');
  await mkdir(join(root, 'dist/OpenTransAI'));
  await writeFile(join(root, 'dist/OpenTransAI/manifest.json'), 'previous-manifest');
  await writeFile(join(root, 'dist/OpenTransAI.zip.sha256'), 'previous-hash');
  const candidate = await stagePackage(root); t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  if (change === 'css') await writeFile(join(candidate.folder, 'ui.css'), 'old-css');
  if (change === 'missing') await rm(join(candidate.folder, 'NOTICE'));
  if (change === 'extra') await writeFile(join(candidate.folder, 'fixture.js'), 'test');
  if (change === 'symlink') await symlink(join(root, 'README.md'), join(candidate.folder, 'linked'));
  if (change === 'zip') await writeFile(candidate.zip, 'broken zip');
  if (change === 'wrapped ZIP') {
    await rm(candidate.zip);
    execFileSync('zip', ['-Xq', candidate.zip, ...Object.keys(candidate.info.files).map(name => 'OpenTransAI/' + name)], { cwd: candidate.staging });
  }
  if (change === 'changed ZIP member') {
    await writeFile(join(candidate.staging, 'ui.css'), 'different');
    execFileSync('zip', ['-Xq', candidate.zip, 'ui.css'], { cwd: candidate.staging });
  }
  if (change === 'changed build info') await writeFile(join(candidate.folder, 'BUILD_INFO.json'), JSON.stringify({ ...candidate.info, dirty: !candidate.info.dirty }));
  await assert.rejects(publishPackage(candidate)); assert.equal(await readFile(join(root, 'dist/OpenTransAI.zip'), 'utf8'), 'previous-package');
  assert.equal(await readFile(join(root, 'dist/OpenTransAI/manifest.json'), 'utf8'), 'previous-manifest');
  assert.equal(await readFile(join(root, 'dist/OpenTransAI.zip.sha256'), 'utf8'), 'previous-hash');
});
test('rejects nested manifests, local metadata and incomplete OpenCC licenses in the extension source', async t => {
  const root = await fixture(t);
  await mkdir(join(root, 'extension/vendor/opencc-js'), { recursive: true });
  for (const name of ['vendor/manifest.json', 'README.md', 'BUILD_INFO.json', 'key.pem', 'previous.zip', '-option']) {
    const path = join(root, 'extension', name);
    await writeFile(path, '{}');
    await assert.rejects(stagePackage(root), /rejected/i);
    await rm(path);
  }
  await writeFile(join(root, 'extension/vendor/opencc-js/full.js'), 'vendor');
  await assert.rejects(stagePackage(root), /license/i);
});
test('rejects source drift, dev files, symlinks and version mismatch', async t => {
  const root = await fixture(t), before = await verificationDigest(root), candidate = await stagePackage(root); t.after(() => rm(candidate.staging, { recursive: true, force: true }));
  await writeFile(join(root, 'extension/ui.css'), 'changed'); assert.notEqual(await verificationDigest(root), before); await assert.rejects(verifyPackage(candidate));
  await writeFile(join(root, 'package.json'), '{"version":"2.0.0"}'); await assert.rejects(stagePackage(root), /versions differ/);
  await writeFile(join(root, 'extension/settings-adapter.js'), 'test'); await assert.rejects(stagePackage(root), /Development file/);
});
