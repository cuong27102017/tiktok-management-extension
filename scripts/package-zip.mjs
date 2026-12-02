import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RELEASE = path.join(ROOT, 'release');

if (!fs.existsSync(DIST)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
const zipName = `tiktok-shop-sync-v${manifest.version}.zip`;
fs.mkdirSync(RELEASE, { recursive: true });
const outZip = path.join(RELEASE, zipName);

if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path "${DIST}\\*" -DestinationPath "${outZip}" -Force`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-r', outZip, '.'], { cwd: DIST, stdio: 'inherit' });
}

console.log(`Packaged extension archive: ${outZip}`);
