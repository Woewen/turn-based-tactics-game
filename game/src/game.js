'use strict';
/* Ember Banner — an original turn-based tactics game.
   The terrain burns: fire spreads every round, so the best weapon
   on the field is a well-placed shove. Grid tactics with initiative
   turn order, four hero classes, enemy AI, six campaign battles,
   XP level-ups, gold and a quartermaster between fights.
   Canvas 2D + WebAudio, fully offline, no assets. */

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
const COLS = 10, ROWS = 8, TILE = 78;
const BX = 36, BY = 118;               // board origin
const PANEL_X = BX + COLS * TILE + 24; // right HUD panel

// ---------- seeded RNG ----------
let seed = 7;
function rng() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function ri(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;

// ---------- audio (synth) ----------
let AC = null, muted = false;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, type, vol, slide) {
  if (muted || !audio()) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + d);
  g.gain.setValueAtTime(vol || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d);
}
function noise(d, vol, fc) {
  if (muted || !audio()) return;
  const t = AC.currentTime, n = Math.floor(AC.sampleRate * d);
  const buf = AC.createBuffer(1, n, AC.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = fc || 1200;
  const g = AC.createGain(); g.gain.value = vol || 0.15;
  src.connect(f).connect(g).connect(AC.destination); src.start(t);
}
const SFX = {
  select: () => tone(660, 0.07, 'triangle', 0.08),
  move:   () => { noise(0.12, 0.05, 700); },
  sword:  () => { noise(0.16, 0.18, 3200); tone(220, 0.12, 'sawtooth', 0.06, 90); },
  bow:    () => { tone(900, 0.18, 'sine', 0.08, 300); noise(0.1, 0.06, 2400); },
  fire:   () => { noise(0.5, 0.22, 900); tone(140, 0.45, 'sawtooth', 0.07, 60); },
  heal:   () => { tone(523, 0.25, 'sine', 0.1); setTimeout(() => tone(784, 0.3, 'sine', 0.1), 110); },
  push:   () => { noise(0.2, 0.2, 500); tone(120, 0.2, 'square', 0.08, 60); },
  hurt:   () => tone(180, 0.15, 'square', 0.09, 90),
  die:    () => { tone(320, 0.5, 'sawtooth', 0.1, 40); noise(0.4, 0.12, 600); },
  coin:   () => { tone(1320, 0.09, 'square', 0.06); setTimeout(() => tone(1760, 0.14, 'square', 0.06), 70); },
  level:  () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.11), i * 110)),
  win:    () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.12), i * 150)),
  lose:   () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.11), i * 180)),
  turn:   () => tone(440, 0.1, 'triangle', 0.07),
};

// ---------- classes ----------
const CLASSES = {
  knight: { name: 'Knight', glyph: 'K', hp: 34, atk: 10, def: 4, move: 4, range: [1, 1], speed: 6,
            color: '#e8b34b', dark: '#8a6420', ability: 'push', abilityName: 'Shield Shove',
            desc: 'Melee wall. Shove pushes an enemy 2 tiles — into fire, ideally.' },
  archer: { name: 'Archer', glyph: 'A', hp: 22, atk: 9, def: 1, move: 4, range: [2, 3], speed: 9,
            color: '#7ec850', dark: '#3f6b24', ability: 'volley', abilityName: 'Ember Volley',
            desc: 'Range 2–3. Volley hits and ignites the target tile.' },
  mage:   { name: 'Pyromancer', glyph: 'M', hp: 20, atk: 11, def: 0, move: 3, range: [1, 2], speed: 7,
            color: '#ff7a3c', dark: '#93390f', ability: 'fireball', abilityName: 'Fireball',
            desc: 'Fireball blasts a 3×3 area and sets the ground burning.' },
  healer: { name: 'Cleric', glyph: 'C', hp: 24, atk: 6, def: 2, move: 4, range: [1, 2], speed: 8,
            color: '#f2ead8', dark: '#9a8a68', ability: 'heal', abilityName: 'Mend',
            desc: 'Mend restores 14 HP to an ally at range 2. Smite hurts undead pride.' },
  raider: { name: 'Raider', glyph: 'r', hp: 24, atk: 8, def: 2, move: 4, range: [1, 1], speed: 7,
            color: '#c44b4b', dark: '#6e2222' },
  brute:  { name: 'Brute', glyph: 'B', hp: 44, atk: 12, def: 3, move: 3, range: [1, 1], speed: 4,
            color: '#a03a5e', dark: '#571c33' },
  slinger:{ name: 'Slinger', glyph: 's', hp: 18, atk: 8, def: 0, move: 4, range: [2, 3], speed: 8,
            color: '#d97b4f', dark: '#7c3f22' },
  hexer:  { name: 'Hexer', glyph: 'h', hp: 20, atk: 10, def: 1, move: 3, range: [1, 2], speed: 6,
            color: '#9b5de5', dark: '#4c2a78', ability: 'fireball' },
  warlord:{ name: 'Warlord', glyph: 'W', hp: 58, atk: 14, def: 5, move: 4, range: [1, 1], speed: 7,
            color: '#e5383b', dark: '#6a0f10' },
};
const HEROES = [
  { cls: 'knight', name: 'Ser Brann' },
  { cls: 'archer', name: 'Wren' },
  { cls: 'mage',   name: 'Pyra' },
  { cls: 'healer', name: 'Sister Lio' },
];

// terrain: . plain  F forest(+2 def, burns)  ~ water(impassable, douses)
//          ^ hill(+1 range for ranged)  # rock(impassable)  a ash
const TERRAIN = {
  '.': { name: 'Plain', def: 0, cost: 1, flammable: 0.35 },
  'F': { name: 'Forest', def: 2, cost: 2, flammable: 0.9 },
  '~': { name: 'River', def: 0, cost: 99, flammable: 0 },
  '^': { name: 'Hill', def: 1, cost: 2, flammable: 0.2 },
  '#': { name: 'Rock', def: 0, cost: 99, flammable: 0 },
  'a': { name: 'Ash', def: 0, cost: 1, flammable: 0 },
};

// ---------- campaign ----------
const BATTLES = [
  { name: '1 · Ashes at the Ford', objective: 'rout', gold: 120,
    brief: 'Raiders torched the ford. Rout them — and mind the spreading fire.',
    map: ['....FF....', '.F......#.', '...~~..F..', '.F.~~.....', '....~~..F.', '..#....F..', '.F.....~~.', '....F..~~.'],
    heroes: [[1, 6], [0, 7], [2, 7], [1, 5]],
    foes: [['raider', 8, 1], ['raider', 7, 3], ['slinger', 9, 2], ['raider', 8, 5]] },
  { name: '2 · The Burning Pines', objective: 'rout', gold: 160,
    brief: 'A hexer hides in the pines. The forest is dry. You know what to do.',
    map: ['FF..FF..FF', 'F.F....F.F', '..F.^^.F..', '.F......F.', '....##....', '.F......F.', '..F....F..', 'FF..FF..FF'],
    heroes: [[4, 7], [3, 7], [5, 7], [4, 6]],
    foes: [['raider', 2, 1], ['hexer', 5, 1], ['slinger', 8, 2], ['raider', 7, 1], ['raider', 5, 3]] },
  { name: '3 · Hold the Banner', objective: 'survive', rounds: 6, gold: 200,
    brief: 'Survive 6 rounds beside the banner. The river is your friend — fire cannot cross it.',
    map: ['...~~.....', '.F.~~..F..', '...~~.....', '..F~~..#..', '...~~..F..', '.#~~......', '...~~.F...', '...~~.....'],
    heroes: [[1, 3], [0, 4], [2, 4], [1, 2]],
    foes: [['raider', 8, 1], ['raider', 9, 3], ['slinger', 8, 5], ['brute', 9, 6], ['raider', 7, 7]] },
  { name: '4 · Cinder Ambush', objective: 'rout', gold: 240,
    brief: 'They fired the valley floor to smoke you out. Turn their fire on them.',
    map: ['..#....#..', '.F..FF..F.', '....FF....', '.#......#.', '....FF....', '.F..FF..F.', '..#....#..', '....^^....'],
    heroes: [[4, 7], [3, 6], [5, 6], [4, 5]],
    foes: [['brute', 4, 1], ['slinger', 1, 2], ['slinger', 8, 2], ['hexer', 5, 0], ['raider', 2, 4], ['raider', 7, 4]] },
  { name: '5 · The Warlord’s Hill', objective: 'rout', gold: 320,
    brief: 'Warlord Skarn holds the high ground. Shove him off it — into the pines.',
    map: ['FF..^^..FF', 'F...^^...F', '....^^....', '.F......F.', '..#....#..', '.F..~~..F.', '....~~....', 'FF..~~..FF'],
    heroes: [[4, 6], [3, 7], [5, 7], [6, 6]],
    foes: [['warlord', 4, 1], ['brute', 6, 2], ['hexer', 2, 1], ['slinger', 8, 3], ['raider', 1, 4], ['raider', 8, 5]] },
  { name: '6 · Ember Banner', objective: 'rout', gold: 500,
    brief: 'The last stand at the burning banner. End it, and the valley is free.',
    map: ['F..#..#..F', '..F....F..', '.#..FF..#.', '....FF....', '.#......#.', '..F.^^.F..', '....^^....', 'F...~~...F'],
    heroes: [[4, 7], [3, 6], [5, 6], [4, 5]],
    foes: [['warlord', 5, 1], ['brute', 3, 2], ['brute', 6, 2], ['hexer', 1, 1], ['hexer', 8, 1], ['slinger', 0, 4], ['slinger', 9, 4]] },
];

const SHOP = [
  { id: 'potion', name: 'Field Poultice', cost: 60, desc: 'Heal the whole squad 40% before the next battle.' },
  { id: 'edge', name: 'Sharpened Arms', cost: 150, desc: '+2 ATK for every hero, permanently.' },
  { id: 'mail', name: 'Riveted Mail', cost: 150, desc: '+1 DEF for every hero, permanently.' },
  { id: 'boots', name: 'Ashwalker Boots', cost: 180, desc: 'Heroes take half fire damage and +1 MOVE.' },
  { id: 'heart', name: 'Banner Heart', cost: 200, desc: '+8 max HP for every hero, permanently.' },
];

// ---------- persistent campaign state ----------
let save = { unlocked: 1, gold: 100, xp: [0, 0, 0, 0], levels: [1, 1, 1, 1],
             bonus: { atk: 0, def: 0, hp: 0, boots: false }, wins: 0, best: null };
try { const s = localStorage.getItem('ember-banner'); if (s) save = Object.assign(save, JSON.parse(s)); } catch (e) {}
function persist() { try { localStorage.setItem('ember-banner', JSON.stringify(save)); } catch (e) {} }

// ---------- battle state ----------
let screen = 'title';       // title | campaign | battle | shop | help | victory | defeat
let battle = null;
let hover = null, mouse = { x: 0, y: 0 };
let anims = [], floaters = [], particles = [];
let banner = null;          // {text, sub, t}
let logLines = [];
let difficulty = 1;         // 0 story, 1 normal, 2 hard
let paused = false;
let shotMode = null;

function log(msg) { logLines.unshift(msg); if (logLines.length > 7) logLines.pop(); }

function makeUnit(cls, name, side, x, y, level, bonus) {
  const c = CLASSES[cls];
  const lv = level || 1;
  const maxhp = c.hp + (lv - 1) * 4 + (bonus ? bonus.hp : 0);
  return {
    cls, name, side, x, y, level: lv,
    maxhp, hp: maxhp,
    atk: c.atk + (lv - 1) * 2 + (bonus ? bonus.atk : 0),
    def: c.def + Math.floor((lv - 1) / 2) + (bonus ? bonus.def : 0),
    move: c.move + (bonus && bonus.boots ? 1 : 0),
    range: c.range.slice(), speed: c.speed + ri(0, 2),
    acted: false, moved: false, alive: true, flash: 0, px: x, py: y, shake: 0,
  };
}

function startBattle(idx) {
  const def = BATTLES[idx];
  seed = 1000 + idx * 77 + ri(0, 999);
  const grid = def.map.map(row => row.split(''));
  const units = [];
  def.heroes.forEach((pos, i) => {
    const u = makeUnit(HEROES[i].cls, HEROES[i].name, 'player', pos[0], pos[1], save.levels[i], save.bonus);
    u.heroIndex = i; units.push(u);
  });
  const foeLv = 1 + Math.floor(idx / 2) + (difficulty === 2 ? 1 : 0);
  def.foes.forEach(f => units.push(makeUnit(f[0], CLASSES[f[0]].name, 'enemy', f[1], f[2], foeLv, null)));
  battle = {
    idx, def, grid, units,
    fire: new Set(), round: 1,
    order: [], turnIdx: 0, phase: 'order',
    selected: null, reachable: new Map(), targets: [],
    mode: 'idle', // idle | moved (choose action) | ability
    busy: false, over: false, kills: 0, goldEarned: 0,
  };
  if (save.poultice > 0) {
    save.poultice--;
    units.filter(u => u.side === 'player').forEach(u => { u.hp = u.maxhp; });
    persist();
  }
  logLines = [];
  log(def.brief);
  screen = 'battle';
  beginRound();
}

function unitAt(x, y) { return battle.units.find(u => u.alive && u.x === x && u.y === y); }
function terrainAt(x, y) { return TERRAIN[battle.grid[y][x]]; }
function inGrid(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }

function beginRound() {
  battle.order = battle.units.filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === 'player' ? -1 : 1));
  battle.turnIdx = 0;
  battle.units.forEach(u => { u.acted = false; u.moved = false; });
  banner = { text: 'ROUND ' + battle.round, sub: battle.def.objective === 'survive'
    ? 'Survive — round ' + battle.round + ' of ' + battle.def.rounds : 'Rout the enemy force', t: 0 };
  SFX.turn();
  nextTurn();
}

function currentUnit() { return battle.order[battle.turnIdx] || null; }

function nextTurn() {
  if (battle.over) return;
  // skip dead
  while (battle.turnIdx < battle.order.length && !battle.order[battle.turnIdx].alive) battle.turnIdx++;
  if (battle.turnIdx >= battle.order.length) { endRound(); return; }
  const u = currentUnit();
  battle.selected = null; battle.mode = 'idle'; battle.targets = [];
  if (u.side === 'player') {
    selectUnit(u);
    log(u.name + ' to act. Click a blue tile to move, red target to strike.');
  } else {
    battle.busy = true;
    setTimeout(() => { if (battle && !battle.over) enemyAct(u); }, 650);
  }
  checkEnd();
}

function advanceTurn() {
  battle.turnIdx++;
  battle.selected = null; battle.mode = 'idle'; battle.targets = [];
  nextTurn();
}

function endRound() {
  // fire phase: burn, then spread
  let burned = 0;
  for (const u of battle.units) {
    if (u.alive && battle.fire.has(key(u.x, u.y))) {
      let dmg = 5;
      if (u.side === 'player' && save.bonus.boots) dmg = 2;
      damage(u, dmg, null, 'fire');
      burned++;
    }
  }
  const newFire = new Set();
  for (const k of battle.fire) {
    const [x, y] = k.split(',').map(Number);
    if (battle.grid[y][x] === 'F' && rng() < 0.6) battle.grid[y][x] = 'a';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inGrid(nx, ny) || battle.fire.has(key(nx, ny))) continue;
      const t = terrainAt(nx, ny);
      if (t.flammable > 0 && rng() < t.flammable * 0.55) newFire.add(key(nx, ny));
    }
    if (rng() < 0.82) newFire.add(k); // most fires keep burning
  }
  battle.fire = newFire;
  if (burned) log('The fire bites ' + burned + ' unit(s) for 5.');
  if (battle.fire.size) SFX.fire();
  battle.round++;
  if (checkEnd()) return;
  if (battle.def.objective === 'survive' && battle.round > battle.def.rounds) { winBattle(); return; }
  beginRound();
}

function reachableTiles(u) {
  const seen = new Map(); seen.set(key(u.x, u.y), 0);
  const q = [[u.x, u.y, 0]];
  while (q.length) {
    const [x, y, c] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inGrid(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (t.cost >= 99) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.side !== u.side) continue;
      const nc = c + t.cost + (battle.fire.has(key(nx, ny)) ? 1 : 0);
      if (nc > u.move) continue;
      if (!seen.has(key(nx, ny)) || seen.get(key(nx, ny)) > nc) {
        seen.set(key(nx, ny), nc); q.push([nx, ny, nc]);
      }
    }
  }
  // cannot stop on another unit
  for (const k of [...seen.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(x, y);
    if (occ && occ !== u) seen.delete(k);
  }
  return seen;
}

function rangeOf(u) {
  const r = u.range.slice();
  if (battle.grid[u.y][u.x] === '^' && r[1] >= 2) r[1] += 1;
  return r;
}
function targetsFor(u, ability) {
  const out = [];
  const r = rangeOf(u);
  for (const v of battle.units) {
    if (!v.alive) continue;
    if (v === u && ability !== 'heal') continue;
    const d = dist(u, v);
    if (ability === 'heal') {
      if (v.side === u.side && d <= 2 && v.hp < v.maxhp) out.push(v);
    } else if (ability === 'push') {
      if (v.side !== u.side && d === 1) out.push(v);
    } else {
      if (v.side !== u.side && d >= r[0] && d <= r[1]) out.push(v);
    }
  }
  return out;
}

function selectUnit(u) {
  battle.selected = u;
  battle.reachable = u.moved ? new Map([[key(u.x, u.y), 0]]) : reachableTiles(u);
  battle.targets = targetsFor(u, null);
  battle.mode = 'idle';
  SFX.select();
}

// ---------- combat ----------
function floater(x, y, text, color) {
  floaters.push({ x: BX + x * TILE + TILE / 2, y: BY + y * TILE + 10, text, color, t: 0 });
}
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    particles.push({ x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2,
      vx: (rng() - 0.5) * 260, vy: (rng() - 0.7) * 260, life: 0.5 + rng() * 0.5, t: 0, color });
  }
}
function damage(v, amount, attacker, kind) {
  if (!v.alive) return;
  v.hp -= amount; v.flash = 0.25; v.shake = 0.3;
  floater(v.x, v.y, '-' + amount, kind === 'fire' ? '#ff9a3c' : '#ffd7d7');
  burst(v.x, v.y, kind === 'fire' ? '#ff7a3c' : '#e5383b', 10);
  if (v.hp <= 0) {
    v.hp = 0; v.alive = false;
    floater(v.x, v.y, 'FALLEN', '#ffffff');
    burst(v.x, v.y, CLASSES[v.cls].color, 26);
    SFX.die();
    log(v.name + ' falls!');
    if (v.side === 'enemy') {
      battle.kills++;
      const g = ri(15, 35); battle.goldEarned += g;
      floater(v.x, v.y - 0.4, '+' + g + 'g', '#ffd94d');
      if (attacker && attacker.side === 'player') gainXp(attacker, 34);
    }
  } else if (kind !== 'fire') SFX.hurt();
}
function gainXp(u, amount) {
  if (u.heroIndex === undefined) return;
  save.xp[u.heroIndex] += amount;
  const need = save.levels[u.heroIndex] * 100;
  if (save.xp[u.heroIndex] >= need) {
    save.xp[u.heroIndex] -= need;
    save.levels[u.heroIndex]++;
    u.level++; u.maxhp += 4; u.hp = Math.min(u.maxhp, u.hp + 10);
    u.atk += 2;
    floater(u.x, u.y, 'LEVEL UP!', '#7ec850');
    burst(u.x, u.y, '#7ec850', 30);
    SFX.level();
    log(u.name + ' reaches level ' + u.level + '!');
    persist();
  }
}
function strike(attacker, defender) {
  const tDef = terrainAt(defender.x, defender.y).def;
  const crit = rng() < 0.12;
  let dmg = Math.max(1, attacker.atk + ri(-2, 2) - defender.def - tDef);
  if (crit) dmg = Math.round(dmg * 1.6);
  if (attacker.cls === 'archer' || attacker.cls === 'slinger') SFX.bow(); else SFX.sword();
  anims.push({ type: 'lunge', unit: attacker, tx: defender.x, ty: defender.y, t: 0 });
  damage(defender, dmg, attacker, 'hit');
  log(attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' CRIT!' : '') + '.');
  if (attacker.side === 'player') gainXp(attacker, 12);
  // counterattack if defender survives and attacker in their range
  if (defender.alive && dist(attacker, defender) >= defender.range[0] && dist(attacker, defender) <= defender.range[1]) {
    const cd = Math.max(1, Math.round((defender.atk + ri(-2, 2) - attacker.def) * 0.6));
    setTimeout(() => { if (attacker.alive) { damage(attacker, cd, defender, 'hit'); log(defender.name + ' counters for ' + cd + '.'); } }, 350);
  }
}
function useAbility(u, target) {
  const ab = CLASSES[u.cls].ability;
  if (ab === 'push') {
    SFX.push();
    const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
    let nx = target.x, ny = target.y, steps = 0;
    for (let i = 0; i < 2; i++) {
      const tx = nx + dx, ty = ny + dy;
      if (!inGrid(tx, ty) || terrainAt(tx, ty).cost >= 99 || unitAt(tx, ty)) break;
      nx = tx; ny = ty; steps++;
    }
    target.x = nx; target.y = ny;
    const intoFire = battle.fire.has(key(nx, ny));
    log(u.name + ' shoves ' + target.name + (intoFire ? ' INTO THE FIRE!' : ' back ' + steps + ' tiles.'));
    damage(target, intoFire ? 8 : 3, u, intoFire ? 'fire' : 'hit');
    if (intoFire) burst(nx, ny, '#ff7a3c', 24);
    gainXp(u, 16);
  } else if (ab === 'fireball') {
    SFX.fire();
    const cx = target.x, cy = target.y;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (!inGrid(x, y)) continue;
      if (terrainAt(x, y).flammable > 0) battle.fire.add(key(x, y));
      burst(x, y, '#ff7a3c', 8);
      const v = unitAt(x, y);
      if (v && v !== u) damage(v, Math.max(2, u.atk - 3 + ri(-1, 2)), u, 'fire');
    }
    log(u.name + ' hurls a fireball — the ground itself catches!');
    if (u.side === 'player') gainXp(u, 16);
  } else if (ab === 'volley') {
    SFX.bow(); setTimeout(() => SFX.fire(), 200);
    strike(u, target);
    if (terrainAt(target.x, target.y).flammable > 0) {
      battle.fire.add(key(target.x, target.y));
      log('Ember arrows ignite the tile under ' + target.name + '.');
    }
  } else if (ab === 'heal') {
    SFX.heal();
    const amt = Math.min(14 + u.level * 2, target.maxhp - target.hp);
    target.hp += amt;
    floater(target.x, target.y, '+' + amt, '#8fe388');
    burst(target.x, target.y, '#8fe388', 18);
    log(u.name + ' mends ' + target.name + ' for ' + amt + '.');
    gainXp(u, 16);
  }
}
function checkEnd() {
  if (!battle || battle.over) return true;
  const foes = battle.units.filter(u => u.alive && u.side === 'enemy').length;
  const heroes = battle.units.filter(u => u.alive && u.side === 'player').length;
  if (heroes === 0) { loseBattle(); return true; }
  if (foes === 0) { winBattle(); return true; }
  return false;
}
function winBattle() {
  if (battle.over) return;
  battle.over = true;
  const reward = battle.def.gold + battle.goldEarned;
  save.gold += reward; save.wins++;
  save.unlocked = Math.max(save.unlocked, Math.min(BATTLES.length, battle.idx + 2));
  persist();
  SFX.win(); SFX.coin();
  banner = { text: 'VICTORY', sub: '+' + reward + ' gold · ' + battle.kills + ' foes felled', t: 0 };
  setTimeout(() => { screen = 'victory'; }, 1600);
}
function loseBattle() {
  if (battle.over) return;
  battle.over = true;
  SFX.lose();
  banner = { text: 'THE BANNER FALLS', sub: 'The squad is routed…', t: 0 };
  setTimeout(() => { screen = 'defeat'; }, 1600);
}

// ---------- enemy AI ----------
function enemyAct(u) {
  if (!u.alive || battle.over) { battle.busy = false; advanceTurn(); return; }
  const heroes = battle.units.filter(v => v.alive && v.side === 'player');
  if (!heroes.length) { battle.busy = false; checkEnd(); return; }
  // target: weakest reachable-ish hero, avoid standing in fire
  heroes.sort((a, b) => (a.hp + dist(u, a) * 3) - (b.hp + dist(u, b) * 3));
  const target = heroes[0];
  const reach = reachableTiles(u);
  let best = [u.x, u.y], bestScore = 1e9;
  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    const d = Math.abs(x - target.x) + Math.abs(y - target.y);
    const inRange = d >= u.range[0] && d <= u.range[1] ? 0 : 40;
    const firePen = battle.fire.has(k) ? 60 : 0;
    const defBonus = -terrainAt(x, y).def * 3;
    const score = inRange + d * 4 + firePen + defBonus + rng() * 2;
    if (score < bestScore) { bestScore = score; best = [x, y]; }
  }
  u.x = best[0]; u.y = best[1]; u.moved = true;
  SFX.move();
  setTimeout(() => {
    if (!battle || battle.over) return;
    const tgts = targetsFor(u, null);
    const ab = CLASSES[u.cls].ability;
    if (ab === 'fireball' && tgts.length && rng() < 0.75) {
      useAbility(u, tgts.sort((a, b) => a.hp - b.hp)[0]);
    } else if (tgts.length) {
      strike(u, tgts.sort((a, b) => a.hp - b.hp)[0]);
    } else {
      log(u.name + ' advances.');
    }
    battle.busy = false;
    setTimeout(() => { if (battle && !battle.over && !checkEnd()) advanceTurn(); }, 550);
  }, 480);
}

// ---------- input ----------
function tileAtMouse(mx, my) {
  const x = Math.floor((mx - BX) / TILE), y = Math.floor((my - BY) / TILE);
  return inGrid(x, y) ? { x, y } : null;
}
let buttons = [];
function button(x, y, w, h, label, fn, opts) {
  buttons.push({ x, y, w, h, label, fn, opts: opts || {} });
}
cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
  hover = screen === 'battle' ? tileAtMouse(mouse.x, mouse.y) : null;
});
cv.addEventListener('click', e => {
  audio();
  const r = cv.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (W / r.width);
  const my = (e.clientY - r.top) * (H / r.height);
  for (const b of buttons) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h && !b.opts.disabled) { b.fn(); return; }
  }
  if (screen !== 'battle' || !battle || battle.over || battle.busy || paused) return;
  const u = currentUnit();
  if (!u || u.side !== 'player') return;
  const t = tileAtMouse(mx, my);
  if (!t) return;
  const clicked = unitAt(t.x, t.y);
  // ability targeting
  if (battle.mode === 'ability') {
    const ab = CLASSES[u.cls].ability;
    const valid = targetsFor(u, ab);
    if (clicked && valid.includes(clicked)) {
      useAbility(u, clicked);
      finishAction(u);
    } else { battle.mode = 'idle'; log('Ability cancelled.'); }
    return;
  }
  // attack target?
  if (clicked && clicked.side === 'enemy' && battle.targets.includes(clicked)) {
    strike(u, clicked);
    finishAction(u);
    return;
  }
  // move?
  if (!u.moved && battle.reachable.has(key(t.x, t.y)) && !(t.x === u.x && t.y === u.y)) {
    u.x = t.x; u.y = t.y; u.moved = true;
    SFX.move();
    battle.reachable = new Map([[key(u.x, u.y), 0]]);
    battle.targets = targetsFor(u, null);
    if (battle.fire.has(key(u.x, u.y))) log(u.name + ' stands in fire — it will burn at round end!');
    else log(u.name + ' moves. Now strike, use an ability, or Wait.');
    return;
  }
  if (clicked && clicked.side === 'player' && clicked !== u) {
    log(clicked.name + ' — acts later in the turn order (right panel).');
  }
});
function finishAction(u) {
  u.acted = true;
  battle.selected = null; battle.targets = []; battle.mode = 'idle';
  setTimeout(() => { if (battle && !battle.over && !checkEnd()) advanceTurn(); }, 600);
}
window.addEventListener('keydown', e => {
  audio();
  const k = e.key.toLowerCase();
  if (k === 'm') { muted = !muted; }
  if (k === 'p' || k === 'escape') { if (screen === 'battle') paused = !paused; }
  if (screen === 'battle' && battle && !battle.busy && !paused) {
    const u = currentUnit();
    if (u && u.side === 'player') {
      if (k === 'w' || k === ' ') { e.preventDefault(); log(u.name + ' waits.'); finishAction(u); }
      if (k === 'a') tryAbility(u);
    }
  }
});
function tryAbility(u) {
  const ab = CLASSES[u.cls].ability;
  if (!ab) return;
  const valid = targetsFor(u, ab);
  if (!valid.length) { log('No valid target for ' + CLASSES[u.cls].abilityName + '.'); return; }
  battle.mode = 'ability';
  log('Choose a target for ' + CLASSES[u.cls].abilityName + ' (click again to cancel).');
}

// ---------- rendering ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align, bold) {
  ctx.font = (bold ? '700 ' : '') + size + 'px Georgia, "Times New Roman", serif';
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
const TERRAIN_COLORS = {
  '.': ['#4a5d3a', '#425435'], 'F': ['#2e4a2a', '#284226'], '~': ['#2a5a7a', '#24506c'],
  '^': ['#7a6a4a', '#6e5f42'], '#': ['#5a5a62', '#4e4e56'], 'a': ['#3a3330', '#332c29'],
};
function drawTile(x, y, t) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const cols = TERRAIN_COLORS[battle.grid[y][x]];
  ctx.fillStyle = cols[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  const g = battle.grid[y][x];
  ctx.save(); ctx.translate(px + TILE / 2, py + TILE / 2);
  if (g === 'F') {
    for (const [ox, oy, s] of [[-16, 8, 1], [14, 12, 0.85], [0, -8, 1.15]]) {
      ctx.fillStyle = '#1d3319';
      ctx.beginPath(); ctx.moveTo(ox, oy - 26 * s); ctx.lineTo(ox - 15 * s, oy + 10 * s); ctx.lineTo(ox + 15 * s, oy + 10 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2f5a2a';
      ctx.beginPath(); ctx.moveTo(ox, oy - 26 * s); ctx.lineTo(ox - 9 * s, oy + 2 * s); ctx.lineTo(ox + 9 * s, oy + 2 * s); ctx.closePath(); ctx.fill();
    }
  } else if (g === '~') {
    ctx.strokeStyle = 'rgba(160,220,255,0.55)'; ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      for (let s = -30; s <= 30; s += 6) ctx.lineTo(s, i * 18 + Math.sin(s / 9 + t * 2.4 + y) * 3.5);
      ctx.stroke();
    }
  } else if (g === '^') {
    ctx.fillStyle = '#8a7a56';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(-30, 24); ctx.lineTo(30, 24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2d2';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(-10, -8); ctx.lineTo(10, -8); ctx.closePath(); ctx.fill();
  } else if (g === '#') {
    ctx.fillStyle = '#6a6a74';
    ctx.beginPath(); ctx.moveTo(-26, 22); ctx.lineTo(-14, -16); ctx.lineTo(6, -26); ctx.lineTo(26, -4); ctx.lineTo(24, 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7e7e8a';
    ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(6, -26); ctx.lineTo(10, 0); ctx.lineTo(-8, 6); ctx.closePath(); ctx.fill();
  } else if (g === 'a') {
    ctx.fillStyle = 'rgba(255,122,60,0.25)';
    for (const [ox, oy] of [[-14, 6], [10, -8], [16, 14]]) { ctx.beginPath(); ctx.arc(ox, oy, 3, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  if (battle.fire.has(key(x, y))) drawFire(px, py, t, x * 7 + y * 13);
}
function drawFire(px, py, t, ph) {
  ctx.save();
  const grad = ctx.createRadialGradient(px + TILE / 2, py + TILE / 2, 4, px + TILE / 2, py + TILE / 2, TILE * 0.62);
  grad.addColorStop(0, 'rgba(255,180,60,0.75)');
  grad.addColorStop(0.6, 'rgba(255,90,30,0.45)');
  grad.addColorStop(1, 'rgba(200,40,10,0)');
  ctx.fillStyle = grad; ctx.fillRect(px, py, TILE, TILE);
  for (let i = 0; i < 5; i++) {
    const fx = px + 14 + i * 13 + Math.sin(t * 6 + ph + i * 2.1) * 3;
    const fh = 26 + Math.sin(t * 9 + ph + i * 1.7) * 9;
    ctx.fillStyle = i % 2 ? 'rgba(255,150,40,0.9)' : 'rgba(255,90,25,0.9)';
    ctx.beginPath();
    ctx.moveTo(fx - 7, py + TILE - 8);
    ctx.quadraticCurveTo(fx, py + TILE - 8 - fh, fx + 7, py + TILE - 8);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawUnit(u, t) {
  // smooth position
  u.px += (u.x - u.px) * 0.18; u.py += (u.y - u.py) * 0.18;
  let ox = 0;
  if (u.shake > 0) ox = (rng() - 0.5) * 7 * u.shake * 3;
  const px = BX + u.px * TILE + TILE / 2 + ox;
  const py = BY + u.py * TILE + TILE / 2;
  const c = CLASSES[u.cls];
  const isCurrent = currentUnit() === u && !battle.over;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(px, py + 26, 24, 8, 0, 0, 7); ctx.fill();
  if (isCurrent) {
    ctx.strokeStyle = u.side === 'player' ? '#ffd94d' : '#ff5a5a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px, py + 2, 30 + Math.sin(t * 5) * 2.5, 0, 7); ctx.stroke();
  }
  // body: hooded figure
  const bob = Math.sin(t * 2.6 + u.x * 2 + u.y) * 1.6;
  ctx.translate(px, py + bob);
  ctx.fillStyle = c.dark;
  ctx.beginPath(); ctx.moveTo(-17, 26); ctx.quadraticCurveTo(-19, -6, 0, -16);
  ctx.quadraticCurveTo(19, -6, 17, 26); ctx.closePath(); ctx.fill();
  ctx.fillStyle = u.flash > 0 ? '#ffffff' : c.color;
  ctx.beginPath(); ctx.moveTo(-13, 24); ctx.quadraticCurveTo(-14, -4, 0, -13);
  ctx.quadraticCurveTo(14, -4, 13, 24); ctx.closePath(); ctx.fill();
  // head + hood
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -17, 10, 0, 7); ctx.fill();
  ctx.fillStyle = c.dark;
  ctx.beginPath(); ctx.arc(0, -20, 11.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(-11.5, -21, 4, 12); ctx.fillRect(7.5, -21, 4, 12);
  // weapon glyph badge
  ctx.fillStyle = 'rgba(20,12,8,0.85)';
  ctx.beginPath(); ctx.arc(15, 14, 11, 0, 7); ctx.fill();
  ctx.strokeStyle = c.color; ctx.lineWidth = 1.6; ctx.stroke();
  text(c.glyph, 15, 15, 13, '#fff', 'center', true);
  // side banner
  ctx.fillStyle = u.side === 'player' ? '#ffd94d' : '#e5383b';
  ctx.beginPath(); ctx.moveTo(-16, -30); ctx.lineTo(-4, -26); ctx.lineTo(-16, -21); ctx.closePath(); ctx.fill();
  ctx.fillRect(-17.5, -31, 2.4, 22);
  ctx.restore();
  // hp bar
  const bw = 52, frac = u.hp / u.maxhp;
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(px - bw / 2 - 1, py - 44, bw + 2, 9);
  ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#ffb03c' : '#e5383b';
  ctx.fillRect(px - bw / 2, py - 43, bw * frac, 7);
  text(u.hp + '', px, py - 52, 12, '#fff', 'center', true);
}
function drawBattle(t) {
  // backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2a1a12'); bg.addColorStop(1, '#17100c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  text('EMBER BANNER', 36, 34, 30, '#ffb03c', 'left', true);
  text(battle.def.name + '  ·  Round ' + battle.round +
    (battle.def.objective === 'survive' ? ' / ' + battle.def.rounds : '') +
    '  ·  Objective: ' + (battle.def.objective === 'survive' ? 'SURVIVE' : 'ROUT THE ENEMY'),
    36, 68, 17, '#e8d9c0');
  text('Gold ' + (save.gold + battle.goldEarned) + 'g', PANEL_X + 300, 34, 20, '#ffd94d', 'right', true);
  text(muted ? 'M: unmute' : 'M: mute · P: pause', PANEL_X + 300, 64, 14, '#a08a70', 'right');

  // board frame
  ctx.fillStyle = '#0f0a07';
  rr(BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 10); ctx.fill();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y, t);

  const u = currentUnit();
  // move range
  if (u && u.side === 'player' && battle.selected === u && !battle.busy && !battle.over) {
    for (const k of battle.reachable.keys()) {
      const [x, y] = k.split(',').map(Number);
      if (x === u.x && y === u.y) continue;
      ctx.fillStyle = 'rgba(80,160,255,0.38)';
      ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(140,200,255,0.8)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(BX + x * TILE + 2.5, BY + y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    // attack range ring hint + targets
    const valid = battle.mode === 'ability' ? targetsFor(u, CLASSES[u.cls].ability) : battle.targets;
    for (const v of valid) {
      ctx.strokeStyle = battle.mode === 'ability' ? '#c792ff' : '#ff5a5a';
      ctx.lineWidth = 3.5;
      const px = BX + v.x * TILE, py = BY + v.y * TILE;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      text('⚔', px + TILE - 13, py + 14, 17, '#ff8a8a', 'center', true);
    }
  }
  if (hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    ctx.strokeRect(BX + hover.x * TILE + 1.5, BY + hover.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  // units sorted by row
  [...battle.units].filter(v => v.alive).sort((a, b) => a.py - b.py).forEach(v => drawUnit(v, t));

  drawPanel(t);
  drawFx(t);
  if (banner && banner.t < 1.7) {
    const a = banner.t < 0.25 ? banner.t / 0.25 : banner.t > 1.35 ? (1.7 - banner.t) / 0.35 : 1;
    ctx.fillStyle = 'rgba(10,6,4,' + (0.55 * a) + ')';
    ctx.fillRect(0, H / 2 - 86, W, 172);
    ctx.globalAlpha = a;
    text(banner.text, W / 2, H / 2 - 22, 64, '#ffb03c', 'center', true);
    text(banner.sub, W / 2, H / 2 + 38, 22, '#f2ead8', 'center');
    ctx.globalAlpha = 1;
  }
  if (paused) {
    ctx.fillStyle = 'rgba(10,6,4,0.72)'; ctx.fillRect(0, 0, W, H);
    text('PAUSED', W / 2, H / 2 - 30, 54, '#ffb03c', 'center', true);
    text('P / Esc to resume · M mute', W / 2, H / 2 + 26, 20, '#e8d9c0', 'center');
  }
}
function drawPanel(t) {
  const px = PANEL_X, pw = W - PANEL_X - 30;
  ctx.fillStyle = 'rgba(32,21,14,0.92)';
  rr(px, BY - 8, pw, ROWS * TILE + 16, 10); ctx.fill();
  ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 1.5; ctx.stroke();
  let y = BY + 18;
  text('TURN ORDER', px + 16, y, 16, '#ffb03c', 'left', true); y += 12;
  battle.order.forEach((v, i) => {
    y += 25;
    const cur = i === battle.turnIdx && !battle.over;
    if (cur) { ctx.fillStyle = 'rgba(255,176,60,0.18)'; rr(px + 8, y - 13, pw - 16, 26, 6); ctx.fill(); }
    ctx.fillStyle = v.alive ? CLASSES[v.cls].color : '#555';
    ctx.beginPath(); ctx.arc(px + 24, y, 9, 0, 7); ctx.fill();
    text(CLASSES[v.cls].glyph, px + 24, y + 1, 11, '#17100c', 'center', true);
    text((cur ? '▶ ' : '') + v.name, px + 42, y, 15,
      !v.alive ? '#666' : v.side === 'player' ? '#ffe9b0' : '#ffb0b0', 'left', cur);
    text(v.alive ? v.hp + '/' + v.maxhp : 'fallen', px + pw - 14, y, 13, '#cbb894', 'right');
    text(v.alive ? v.hp + '/' + v.maxhp : 'fallen', px + pw - 14, y, 13, '#cbb894', 'right');
  });
  y += 34;
  const u = currentUnit();
  const focus = (hover && unitAt(hover.x, hover.y)) || u;
  if (focus) {
    const c = CLASSES[focus.cls];
    ctx.strokeStyle = '#5a3d22'; ctx.beginPath(); ctx.moveTo(px + 14, y - 14); ctx.lineTo(px + pw - 14, y - 14); ctx.stroke();
    text(focus.name + ' · ' + c.name + ' Lv' + focus.level, px + 16, y + 4, 17, '#fff', 'left', true);
    text('HP ' + focus.hp + '/' + focus.maxhp + '   ATK ' + focus.atk + '   DEF ' + focus.def, px + 16, y + 30, 15, '#e8d9c0');
    text('MOVE ' + focus.move + '   RANGE ' + focus.range[0] + '–' + focus.range[1] +
      '   on ' + TERRAIN[battle.grid[focus.y][focus.x]].name +
      (battle.fire.has(key(focus.x, focus.y)) ? ' 🔥' : ''), px + 16, y + 54, 15, '#e8d9c0');
    y += 84;
  }
  // action buttons for current hero
  buttons = buttons.filter(b => b.opts.keep);
  if (u && u.side === 'player' && !battle.busy && !battle.over && !paused) {
    const ab = CLASSES[u.cls].ability;
    const bw = (pw - 40) / 2;
    drawButton(px + 14, y, bw, 44, '⚔ Attack (' + battle.targets.length + ')',
      () => log(battle.targets.length ? 'Click a red-outlined enemy.' : 'No enemy in range — move first.'),
      { disabled: !battle.targets.length });
    drawButton(px + 26 + bw, y, bw, 44, '✦ ' + CLASSES[u.cls].abilityName,
      () => tryAbility(u), { disabled: !targetsFor(u, ab).length, hot: battle.mode === 'ability' });
    drawButton(px + 14, y + 54, bw, 44, '⛨ Wait (W)', () => { log(u.name + ' waits.'); finishAction(u); });
    drawButton(px + 26 + bw, y + 54, bw, 44, '✋ End Turn', () => { log(u.name + ' ends turn.'); finishAction(u); });
    y += 116;
    text(u.moved ? 'Moved ✓ — strike, ability or wait.' : 'Blue tiles = move range. Fire spreads each round!',
      px + 16, y, 13.5, '#a08a70');
    y += 24;
  } else if (u && u.side === 'enemy' && !battle.over) {
    text('Enemy phase — ' + u.name + ' is acting…', px + 16, y + 16, 15, '#ffb0b0');
    y += 48;
  }
  // log
  ctx.strokeStyle = '#5a3d22'; ctx.beginPath(); ctx.moveTo(px + 14, y); ctx.lineTo(px + pw - 14, y); ctx.stroke();
  y += 18;
  for (const line of logLines.slice(0, 6)) {
    wrapText(line, px + 16, y, pw - 30, 14, '#cbb894');
    y += line.length > 44 ? 36 : 20;
    if (y > BY + ROWS * TILE - 16) break;
  }
}
function wrapText(str, x, y, maxW, size, color) {
  ctx.font = size + 'px Georgia, serif'; ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const words = str.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += 18; }
    line += w + ' ';
  }
  ctx.fillText(line, x, yy);
}
function drawButton(x, y, w, h, label, fn, opts) {
  opts = opts || {};
  const hot = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#3a2c20' : opts.hot ? '#8a4a16' : hot ? '#6e421c' : '#54331a';
  rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#4a3a2a' : '#c98a3c'; ctx.lineWidth = 1.6; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 16, opts.disabled ? '#8a7a64' : '#ffe9b0', 'center', true);
  button(x, y, w, h, label, fn, opts);
}
function drawFx(dt) {
  for (const p of particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    text(f.text, f.x, f.y - f.t * 44, 21, f.color, 'center', true);
  }
  ctx.globalAlpha = 1;
}

// ---------- screens ----------
function backdrop(t) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#33190d'); bg.addColorStop(0.55, '#1d110a'); bg.addColorStop(1, '#120b07');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // ember drift
  for (let i = 0; i < 60; i++) {
    const ex = (i * 173 + Math.sin(t * 0.7 + i) * 30 + t * 14) % W;
    const ey = H - ((i * 97 + t * (22 + (i % 5) * 7)) % (H + 40));
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 2 + i * 1.3));
    ctx.fillStyle = i % 3 ? '#ff9a3c' : '#ffd94d';
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // banner pole + burning banner
  const px = W / 2;
  ctx.fillStyle = '#4a3220'; ctx.fillRect(px - 3, 120, 6, 300);
  const wave = Math.sin(t * 3) * 6;
  const grad = ctx.createLinearGradient(px, 130, px + 150, 240);
  grad.addColorStop(0, '#a31f1f'); grad.addColorStop(1, '#e5383b');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(px + 3, 128);
  ctx.quadraticCurveTo(px + 80, 118 + wave, px + 148, 140 + wave);
  ctx.quadraticCurveTo(px + 90, 178 + wave, px + 148, 216 + wave);
  ctx.quadraticCurveTo(px + 76, 232 + wave, px + 3, 226);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(px + 62, 172 + wave * 0.6, 17, 0, 7); ctx.fill();
  ctx.fillStyle = '#e5383b';
  ctx.beginPath(); ctx.arc(px + 62, 176 + wave * 0.6, 10, 0, 7); ctx.fill();
  for (let i = 0; i < 4; i++) drawFire(px - 70 + i * 44, 392 + Math.sin(t * 4 + i) * 3, t, i * 17);
}
function drawTitle(t) {
  backdrop(t);
  text('EMBER BANNER', W / 2, 96, 84, '#ffb03c', 'center', true);
  text('Turn-based tactics where the terrain burns.', W / 2, 152, 24, '#f2ead8', 'center');
  text('Fire spreads every round. Shove enemies into it. Hold the banner.', W / 2, 186, 19, '#cbb894', 'center');
  buttons = [];
  drawButton(W / 2 - 170, 500, 340, 58, '⚔  CAMPAIGN — ' + save.unlocked + '/6 battles open',
    () => { screen = 'campaign'; SFX.select(); }, { size: 19 });
  drawButton(W / 2 - 170, 572, 164, 50, 'How to play', () => { screen = 'help'; }, { size: 17 });
  drawButton(W / 2 + 6, 572, 164, 50, 'Quartermaster', () => { screen = 'shop'; }, { size: 17 });
  const diffs = ['Story', 'Normal', 'Hard'];
  diffs.forEach((d, i) => {
    drawButton(W / 2 - 170 + i * 116, 640, 108, 42, d, () => { difficulty = i; SFX.select(); },
      { size: 16, hot: difficulty === i });
  });
  text('Difficulty', W / 2, 622, 14, '#a08a70', 'center');
  text('Squad: ' + HEROES.map((h, i) => h.name + ' Lv' + save.levels[i]).join(' · ') +
    '   ·   Gold ' + save.gold + 'g   ·   Victories ' + save.wins, W / 2, 724, 16, '#cbb894', 'center');
  text('Keyboard + mouse · M mute · fully offline', W / 2, 756, 14, '#8a7a64', 'center');
}
function drawCampaign(t) {
  backdrop(t);
  text('CAMPAIGN', W / 2, 84, 52, '#ffb03c', 'center', true);
  text('Six battles for the valley. Heroes keep their levels; gold buys gear.', W / 2, 128, 19, '#e8d9c0', 'center');
  buttons = [];
  BATTLES.forEach((b, i) => {
    const x = 190 + (i % 3) * 310, y = 180 + Math.floor(i / 3) * 215;
    const locked = i + 1 > save.unlocked;
    ctx.fillStyle = locked ? 'rgba(40,30,22,0.85)' : 'rgba(58,36,18,0.92)';
    rr(x, y, 280, 185, 12); ctx.fill();
    ctx.strokeStyle = locked ? '#4a3a2a' : '#c98a3c'; ctx.lineWidth = 2; ctx.stroke();
    text(b.name, x + 140, y + 34, 20, locked ? '#8a7a64' : '#ffe9b0', 'center', true);
    text(b.objective === 'survive' ? 'Objective: survive ' + b.rounds + ' rounds' : 'Objective: rout ' + b.foes.length + ' foes',
      x + 140, y + 66, 15, '#cbb894', 'center');
    wrapText(b.brief, x + 22, y + 96, 236, 14, '#a08a70');
    if (!locked) drawButton(x + 55, y + 128, 170, 42, '⚔ Fight · ' + b.gold + 'g',
      () => startBattle(i), { size: 16 });
    else text('🔒 win battle ' + i + ' first', x + 140, y + 148, 15, '#8a7a64', 'center');
  });
  drawButton(W / 2 - 280, 640, 260, 50, 'Quartermaster (' + save.gold + 'g)', () => { screen = 'shop'; }, { size: 17 });
  drawButton(W / 2 + 20, 640, 260, 50, '← Title', () => { screen = 'title'; }, { size: 17 });
}
function drawShop(t) {
  backdrop(t);
  text('QUARTERMASTER', W / 2, 84, 48, '#ffb03c', 'center', true);
  text('Gold: ' + save.gold + 'g · upgrades are permanent and apply to the whole squad', W / 2, 128, 19, '#ffd94d', 'center');
  buttons = [];
  SHOP.forEach((item, i) => {
    const y = 175 + i * 82;
    const owned = (item.id === 'boots' && save.bonus.boots);
    ctx.fillStyle = 'rgba(58,36,18,0.92)'; rr(290, y, 700, 68, 10); ctx.fill();
    ctx.strokeStyle = '#c98a3c'; ctx.lineWidth = 1.5; ctx.stroke();
    text(item.name, 320, y + 22, 20, '#ffe9b0', 'left', true);
    text(item.desc, 320, y + 47, 15, '#cbb894');
    drawButton(830, y + 12, 140, 44, owned ? 'Owned' : item.cost + 'g', () => {
      if (save.gold < item.cost) { SFX.hurt(); return; }
      save.gold -= item.cost;
      if (item.id === 'edge') save.bonus.atk += 2;
      if (item.id === 'mail') save.bonus.def += 1;
      if (item.id === 'heart') save.bonus.hp += 8;
      if (item.id === 'boots') save.bonus.boots = true;
      if (item.id === 'potion') { save.poultice = (save.poultice || 0) + 1; log('Poultice packed — squad heals 40% next battle.'); }
      persist(); SFX.coin();
    }, { size: 17, disabled: owned || save.gold < item.cost });
  });
  text('Current bonuses: +' + save.bonus.atk + ' ATK · +' + save.bonus.def + ' DEF · +' + save.bonus.hp +
    ' HP' + (save.bonus.boots ? ' · Ashwalker Boots' : ''), W / 2, 610, 16, '#e8d9c0', 'center');
  drawButton(W / 2 - 280, 645, 260, 50, '⚔ Campaign', () => { screen = 'campaign'; }, { size: 17 });
  drawButton(W / 2 + 20, 645, 260, 50, '← Title', () => { screen = 'title'; }, { size: 17 });
}
function drawHelp(t) {
  backdrop(t);
  text('HOW TO PLAY', W / 2, 80, 48, '#ffb03c', 'center', true);
  buttons = [];
  const lines = [
    'Units act in TURN ORDER (right panel), fastest first — heroes and foes interleaved.',
    'On your hero’s turn: click a BLUE tile to move, then click a RED-outlined enemy to attack,',
    'use their ✦ ability, or Wait (W). Forest gives +2 DEF; hills extend ranged reach.',
    '',
    '🔥 THE FIRE IS THE WEAPON. Burning tiles deal 5 damage at round end and spread',
    'to dry ground and forest. Rivers and ash never burn. Pyra’s fireball and Wren’s',
    'ember volley ignite tiles — and Ser Brann’s Shield Shove pushes foes 2 tiles.',
    'Shove a brute into the flames and watch the valley do your work.',
    '',
    'Win battles to earn gold and XP. Heroes level up (+ATK, +HP) and keep levels',
    'between battles. Spend gold at the Quartermaster. Six battles, then the valley is free.',
    'Keys: W wait · A ability · P pause · M mute.',
  ];
  lines.forEach((l, i) => text(l, W / 2, 150 + i * 34, 19, '#f2ead8', 'center'));
  drawButton(W / 2 - 140, 660, 280, 52, '← Back', () => { screen = 'title'; }, { size: 18 });
}
function drawEnd(t, won) {
  backdrop(t);
  text(won ? 'VICTORY' : 'DEFEAT', W / 2, 200, 76, won ? '#ffb03c' : '#e5383b', 'center', true);
  text(won ? battle.def.name + ' is won. The banner still flies.'
           : 'The banner falls at ' + battle.def.name + '. Regroup and try again.',
    W / 2, 268, 22, '#f2ead8', 'center');
  text('Rounds: ' + battle.round + ' · Foes felled: ' + battle.kills +
    ' · Gold earned: ' + (won ? battle.def.gold + battle.goldEarned : battle.goldEarned) + 'g',
    W / 2, 316, 19, '#cbb894', 'center');
  text('Squad: ' + HEROES.map((h, i) => h.name + ' Lv' + save.levels[i]).join(' · '), W / 2, 356, 17, '#e8d9c0', 'center');
  buttons = [];
  if (won && battle.idx + 1 < BATTLES.length)
    drawButton(W / 2 - 170, 430, 340, 56, '⚔ Next battle', () => startBattle(battle.idx + 1), { size: 19 });
  if (won && battle.idx + 1 >= BATTLES.length)
    text('🏆 The valley is free. You finished the campaign!', W / 2, 455, 24, '#ffd94d', 'center', true);
  drawButton(W / 2 - 280, 520, 260, 50, won ? 'Quartermaster' : '↻ Retry battle',
    () => { if (won) screen = 'shop'; else startBattle(battle.idx); }, { size: 17 });
  drawButton(W / 2 + 20, 520, 260, 50, 'Campaign map', () => { screen = 'campaign'; }, { size: 17 });
}

// ---------- shot staging (for screenshots) ----------
function stageShot(name) {
  shotMode = name;
  if (name === 'campaign') { save.unlocked = 6; screen = 'campaign'; return; }
  if (name === 'title') { screen = 'title'; return; }
  startBattle(name === 'attack' ? 4 : 1);
  // pre-burn some tiles and wound units for a lively frame
  const fires = name === 'attack' ? [[4, 2], [5, 2], [5, 3], [3, 3]] : [[4, 3], [5, 3], [4, 4], [6, 4], [3, 4]];
  fires.forEach(([x, y]) => battle.fire.add(key(x, y)));
  battle.units.forEach((u, i) => { if (i % 3 === 0) u.hp = Math.max(6, u.hp - 11); });
  banner = null;
  if (name === 'select') {
    // force a hero turn with move range shown
    const hero = battle.units.find(u => u.side === 'player' && u.cls === 'knight');
    battle.order = [hero, ...battle.order.filter(u => u !== hero)];
    battle.turnIdx = 0; battle.busy = false;
    selectUnit(hero);
  }
  if (name === 'attack') {
    const hero = battle.units.find(u => u.side === 'player' && u.cls === 'mage');
    const foe = battle.units.find(u => u.side === 'enemy');
    hero.x = foe.x - 1; hero.y = foe.y; hero.px = hero.x; hero.py = hero.y;
    battle.order = [hero, ...battle.order.filter(u => u !== hero)];
    battle.turnIdx = 0; battle.busy = false;
    selectUnit(hero);
    battle.mode = 'ability';
    floater(foe.x, foe.y, '-13', '#ff9a3c');
    burst(foe.x, foe.y, '#ff7a3c', 22);
    log('Pyra hurls a fireball — the ground itself catches!');
  }
}

// ---------- main loop ----------
let lastTs = 0, time = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts; time += dt;
  if (banner) banner.t += dt;
  for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; }
  particles = particles.filter(p => p.t < p.life);
  for (const f of floaters) f.t += dt;
  floaters = floaters.filter(f => f.t < 1.5);
  if (battle) for (const u of battle.units) { u.flash = Math.max(0, u.flash - dt); u.shake = Math.max(0, u.shake - dt); }

  if (screen === 'battle' && battle) { buttons = []; drawBattle(time); }
  else if (screen === 'title') drawTitle(time);
  else if (screen === 'campaign') drawCampaign(time);
  else if (screen === 'shop') drawShop(time);
  else if (screen === 'help') drawHelp(time);
  else if (screen === 'victory') drawEnd(time, true);
  else if (screen === 'defeat') drawEnd(time, false);
  requestAnimationFrame(frame);
}
const params = new URLSearchParams(location.search);
if (params.get('seed')) seed = parseInt(params.get('seed'), 10) || 7;
if (params.get('shot')) stageShot(params.get('shot'));
requestAnimationFrame(frame);
// debug hooks for headless playtest
window.__ember = { startBattle, get battle() { return battle; }, get screen() { return screen; },
  currentUnit, targetsFor, reachableTiles, strike, useAbility, finishAction };
