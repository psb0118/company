import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

execFileSync(process.execPath, [viteBin, 'build', '--config', 'vite.pages.config.ts'], {
  stdio: 'inherit',
  cwd: root,
});

const builtIndex = path.join(root, 'site', 'app.html');
if (!fs.existsSync(builtIndex)) {
  throw new Error('The Pages build did not create site/app.html.');
}

const html = fs.readFileSync(builtIndex, 'utf8').replaceAll('./assets/', './site/assets/');
if (!html.includes('./site/assets/')) {
  throw new Error('The Pages build has no hashed bundle reference.');
}
fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
fs.rmSync(builtIndex);

console.log('GitHub Pages entry written to index.html (bundle in site/assets).');
