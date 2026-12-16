import assert from 'node:assert/strict';
import { readdir, readFile, writeFile, mkdir, lstat, copyFile, mkdtemp, rename, rm } from 'node:fs/promises';
import { resolve, relative, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const projectRoot = resolve(import.meta.dirname, '..');
export async function filesUnder(root) {
  const files = [];
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const file = join(path, entry.name);
      assert(!entry.isSymbolicLink(), `Symbolic link rejected: ${relative(root, file)}`);
      if (entry.isDirectory()) await walk(file);
      else { assert(entry.isFile(), 'Only regular files are packaged'); files.push(relative(root, file).replaceAll('\\', '/')); }
    }
  }
  await walk(root); return files.sort();
}
export async function sourceSnapshot(root = projectRoot) {
  const sources = new Map();
  for (const name of await filesUnder(join(root, 'extension'))) {
    assert(!/(^|\/)(?:\.|tests?\b|node_modules\b)|(?:fixture|adapter|\.test\.)/i.test(name), `Development file rejected: ${name}`);
    assert(!/^-|\.(?:pem|crx|zip|sha256)$/i.test(name), `Invalid package file rejected: ${name}`);
    assert(!/^(?:README\.md|BUILD_INFO\.json|LICENSE|NOTICE)$/i.test(name), `Reserved file rejected: ${name}`);
    assert(name === 'manifest.json' || !/(^|\/)manifest\.json$/i.test(name), `Extra manifest rejected: ${name}`);
    sources.set(name, join(root, 'extension', name));
  }
  assert(sources.has('manifest.json'), 'Missing root manifest.json');
  if (sources.has('vendor/opencc-js/full.js')) {
    for (const name of ['LICENSE', 'LICENSES/Apache-2.0.txt', 'THIRD_PARTY_LICENSES.md']) {
      assert(sources.has('vendor/opencc-js/' + name), `Missing OpenCC license: ${name}`);
    }
  }
  for (const name of ['LICENSE', 'NOTICE']) {
    assert((await lstat(join(root, name))).isFile(), `${name} must be a regular file`);
    sources.set(name, join(root, name));
  }
  const hashes = {};
  for (const [name, path] of [...sources].sort(([a], [b]) => a.localeCompare(b, 'en'))) hashes[name] = sha256(await readFile(path));
  return { sources, hashes, digest: sha256(JSON.stringify(hashes)) };
}
export async function verificationDigest(root = projectRoot) {
  const hashes = [];
  async function walk(path) {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (['.git', 'node_modules', 'dist', 'test-results'].includes(entry.name)) continue;
      const file = join(path, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) hashes.push([relative(root, file), sha256(await readFile(file))]);
    }
  }
  await walk(root); return sha256(JSON.stringify(hashes));
}
export async function stagePackage(root = projectRoot) {
  const snapshot = await sourceSnapshot(root);
  const pkg = JSON.parse(await readFile(join(root, 'package.json'))), manifest = JSON.parse(await readFile(join(root, 'extension/manifest.json')));
  assert.equal(pkg.version, manifest.version, 'Package and manifest versions differ');
  const staging = await mkdtemp(join(tmpdir(), 'opentransai-package-'));
  const folder = join(staging, 'OpenTransAI'), zip = join(staging, 'OpenTransAI.zip');
  try {
    for (const [name, path] of snapshot.sources) { const target = join(folder, name); await mkdir(dirname(target), { recursive: true }); await copyFile(path, target); }
    let commit = null, dirty = true;
    try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()); } catch { /* A source archive may have no Git metadata. */ }
    const info = { formatVersion: 1, version: pkg.version, commit, dirty, sourceDigest: snapshot.digest, files: snapshot.hashes };
    await writeFile(join(folder, 'BUILD_INFO.json'), JSON.stringify(info, null, 2) + '\n');
    // Only the snapshot belongs in the Web Store ZIP. Build metadata stays in the local directory.
    execFileSync('zip', ['-Xq', zip, ...Object.keys(snapshot.hashes).sort()], { cwd: folder });
    const candidate = { root, staging, folder, zip, info };
    await verifyPackage(candidate); return candidate;
  } catch (error) { await rm(staging, { recursive: true, force: true }); throw error; }
}
export async function verifyPackage(candidate) {
  const snapshot = await sourceSnapshot(candidate.root);
  const info = JSON.parse(await readFile(join(candidate.folder, 'BUILD_INFO.json')));
  if (candidate.info) assert.deepEqual(info, candidate.info, 'Local build metadata changed after packaging');
  assert.equal(info.formatVersion, 1);
  assert.equal(info.version, JSON.parse(await readFile(join(candidate.root, 'package.json'))).version);
  assert.equal(typeof info.dirty, 'boolean');
  assert.equal(info.sourceDigest, snapshot.digest, 'Source changed after packaging');
  assert.deepEqual(info.files, snapshot.hashes, 'Build manifest differs from source');
  const expected = Object.keys(snapshot.hashes).sort();
  assert.deepEqual(await filesUnder(candidate.folder), [...expected, 'BUILD_INFO.json'].sort(), 'Missing or extra artifact files');
  execFileSync('unzip', ['-tqq', candidate.zip]);
  const members = execFileSync('unzip', ['-Z1', candidate.zip], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(members.sort(), expected, 'Missing, duplicate or extra ZIP entries');
  for (const name of expected) {
    const bytes = await readFile(join(candidate.folder, name));
    assert.equal(sha256(bytes), snapshot.hashes[name], `Source mismatch: ${name}`);
    assert.equal(sha256(execFileSync('unzip', ['-p', candidate.zip, name], { maxBuffer: 32 * 1024 * 1024 })), snapshot.hashes[name], `ZIP mismatch: ${name}`);
  }
  return { files: expected.length, sourceDigest: snapshot.digest, zipSha256: sha256(await readFile(candidate.zip)) };
}
export async function publishPackage(candidate) {
  const evidence = await verifyPackage(candidate), output = join(candidate.root, 'dist');
  await mkdir(output, { recursive: true });
  const backup = await mkdtemp(join(output, '.previous-')), moved = [], installed = [];
  let preserveBackup = false;
  const pairs = [[candidate.folder, join(output, 'OpenTransAI')], [candidate.zip, join(output, 'OpenTransAI.zip')]];
  const digestFile = join(candidate.staging, 'OpenTransAI.zip.sha256');
  await writeFile(digestFile, `${evidence.zipSha256}  OpenTransAI.zip\n`); pairs.push([digestFile, join(output, 'OpenTransAI.zip.sha256')]);
  try {
    for (const [, target] of pairs) {
      try { await lstat(target); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      const saved = join(backup, relative(output, target)); await rename(target, saved); moved.push([saved, target]);
    }
    for (const [source, target] of pairs) { await rename(source, target); installed.push(target); }
  } catch (error) {
    try {
      for (const target of installed.reverse()) await rm(target, { recursive: true, force: true });
      for (const [saved, target] of moved.reverse()) await rename(saved, target);
    } catch (restoreError) { preserveBackup = true; throw new AggregateError([error, restoreError], `Previous package retained at ${backup}`); }
    throw error;
  } finally { if (!preserveBackup) await rm(backup, { recursive: true, force: true }); }
  await rm(candidate.staging, { recursive: true, force: true });
  return evidence;
}
