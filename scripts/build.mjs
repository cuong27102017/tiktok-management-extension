import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { ensureIcons } from './generate-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const isWatch = process.argv.includes('--watch');

function copyStaticAssets() {
  ensureIcons();

  fs.mkdirSync(path.join(DIST, 'popup'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'background'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'content'), { recursive: true });

  fs.copyFileSync(path.join(SRC, 'manifest.json'), path.join(DIST, 'manifest.json'));
  fs.copyFileSync(path.join(SRC, 'popup', 'popup.html'), path.join(DIST, 'popup', 'popup.html'));
  fs.copyFileSync(path.join(SRC, 'popup', 'popup.css'), path.join(DIST, 'popup', 'popup.css'));

  for (const file of fs.readdirSync(path.join(SRC, 'icons'))) {
    fs.copyFileSync(path.join(SRC, 'icons', file), path.join(DIST, 'icons', file));
  }
}

const buildTargets = [
  {
    entryPoints: [path.join(SRC, 'background', 'service_worker.js')],
    outfile: path.join(DIST, 'background', 'service_worker.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['chrome114'],
    sourcemap: true,
  },
  {
    entryPoints: [path.join(SRC, 'content', 'networkInterceptor.js')],
    outfile: path.join(DIST, 'content', 'network_interceptor.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114'],
    sourcemap: true,
  },
  {
    entryPoints: [path.join(SRC, 'content', 'index.js')],
    outfile: path.join(DIST, 'content', 'content.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114'],
    sourcemap: true,
  },
  {
    entryPoints: [path.join(SRC, 'popup', 'popup.js')],
    outfile: path.join(DIST, 'popup', 'popup.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['chrome114'],
    sourcemap: true,
  },
];

async function run() {
  fs.rmSync(DIST, { recursive: true, force: true });
  copyStaticAssets();

  if (isWatch) {
    const contexts = await Promise.all(buildTargets.map((cfg) => esbuild.context(cfg)));
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('Watching extension source files -> dist/ ...');
  } else {
    await Promise.all(buildTargets.map((cfg) => esbuild.build(cfg)));
    console.log('Built Chrome Extension to dist/');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
