// Ember Banner hand-in program.
//
// The playable tactics game lives in game/ as plain static files.
// This entrypoint assembles the submission folder: it mirrors game/
// and screenshots/ into the output directory, then asks the vendored
// make.fun helper to produce dossier.json describing the bundle.
//
// Run it with:  MAKEFUN_OUTPUT_DIR=out node main.ts
// (Without the variable it writes to /output, where the grader looks.)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoDir = path.dirname(new URL(import.meta.url).pathname);
const targetDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function mirrorFolder(name: string): void {
  const from = path.join(repoDir, name);
  const into = path.join(targetDir, name);
  fs.mkdirSync(into, { recursive: true });
  if (fs.existsSync(from)) {
    fs.cpSync(from, into, { recursive: true });
  }
}

fs.mkdirSync(targetDir, { recursive: true });
mirrorFolder('game');
mirrorFolder('screenshots');

// Mirror the gate's size limits locally so a bad bundle fails here first.
const limits: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

try {
  const dossierText = buildDossier(targetDir, limits);
  fs.writeFileSync(path.join(targetDir, 'dossier.json'), dossierText);
  console.log('Ember Banner dossier ready in ' + targetDir);
} catch (problem) {
  if (problem instanceof DossierError) {
    console.error('dossier refused: ' + problem.message);
    process.exitCode = 1;
  } else {
    throw problem;
  }
}
