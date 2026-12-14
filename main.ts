// Ember Banner — entry program for the make.fun "Make the best turn-based tactics
// game" bounty (Node 22, standard library only). The game itself is the
// static site under game/ (canvas 2D, WebAudio, no network requests);
// this program hands it in: it copies game/ and screenshots/ beside
// this file into /output and writes /output/dossier.json with the
// vendored make.fun library, exactly as the kit requires.
//
// Locally:  node serve.ts            (play at http://localhost:8080)
//           mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps, so a local run refuses what the gate would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to', out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('buildDossier refuses this entry:', err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
