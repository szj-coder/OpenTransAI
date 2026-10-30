import { execFileSync } from 'node:child_process';
import { stagePackage, publishPackage, projectRoot } from './artifacts.mjs';
execFileSync(process.execPath, [projectRoot + '/scripts/check.mjs'], { stdio: 'inherit' });
console.log(JSON.stringify(await publishPackage(await stagePackage()), null, 2));
