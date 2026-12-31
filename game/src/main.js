// AURORA HOUSE — Lantern Curling
// An original curling game under a glass roof of northern lights. You are the RED skip;
// the TEAL skip answers every stone. Sweeping paints a glowing aurora brush trail on the
// ice and charges the Aurora meter: spend it mid-slide for an aurora glide that halves
// friction and lets a dying stone reach the house. Four ends, four stones a side per end,
// hammer to the side that did not score. Everything is drawn on one canvas over painted
// arena art; sound is synthesized with WebAudio. No network, no libraries.

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---- sheet geometry (top-down, hack on the left, house on the right) ----
const SHEET = { x: 70, y: 148, w: 1140, h: 452 };
const CY = SHEET.y + SHEET.h / 2;              // centre line
const HACK = { x: 168, y: CY };
const HOUSE = { x: 1032, y: CY };
const RINGS = [112, 76, 42, 15];               // 12ft, 8ft, 4ft, button
const STONE_R = 19;
const HOG_X = 470, TEE_X = HOUSE.x, BACK_X = HOUSE.x + 150;
const FRICTION = 72;                           // px/s^2 on pebbled ice
const REST = 0.92;                             // stone-on-stone restitution
const ENDS = 4, STONES_PER_END = 4;

const TEAMS = {
  red:  { name: 'YOU · RED',  handle: '#d92b3a', deep: '#7d1220', glow: 'rgba(255,90,90,',  light: '#ffb3a7' },
  teal: { name: 'TEAL SKIP',  handle: '#0fb5a8', deep: '#065a55', glow: 'rgba(64,224,208,', light: '#a7f3ea' },
};

// ---- deterministic rng so screenshot scenes are stable ----
let seed = 20261231;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }

// ---- painted assets ----
const arenaImg = new Image(); arenaImg.src = './assets/arena.jpg';
const stoneImg = new Image(); stoneImg.src = './assets/stone.jpg';
let assetsReady = 0;
for (const im of [arenaImg, stoneImg]) im.onload = () => { assetsReady++; draw(); };

// ---- game state ----
const S = {
  screen: 'title',            // title | play | endbanner | matchend
  difficulty: 1,              // 0 club, 1 championship, 2 aurora master
  end: 1, score: { red: 0, teal: 0 }, endScores: [],
  hammer: 'red', turn: 'red', thrown: { red: 0, teal: 0 },
  stones: [],                 // {x,y,vx,vy,team,spin,rot,moving,dead,trail:[]}
  phase: 'aim',               // aim | charging | sliding | aiwait | settle
  aimAngle: 0, spin: 1, power: 0, chargeDir: 1,
  sweeping: false, sweepHeat: 0, aurora: 35, glide: 0,
  message: '', messageT: 0, banner: null, aiPlan: null, aiTimer: 0,
  particles: [], shake: 0, time: 0, lastShot: '', muted: false,
  mouse: { x: 900, y: CY, down: false, speed: 0, lx: 900, ly: CY },
  shotScene: new URLSearchParams(location.search).get('shot'),
};

function newMatch() {
  S.end = 1; S.score = { red: 0, teal: 0 }; S.endScores = [];
  S.hammer = 'red'; S.aurora = 35; S.screen = 'play';
  startEnd();
}
function startEnd() {
  S.stones = []; S.thrown = { red: 0, teal: 0 };
  S.turn = S.hammer === 'red' ? 'teal' : 'red';   // hammer throws last
  S.phase = 'aim'; S.banner = null; S.lastShot = '';
  say(`End ${S.end} — ${S.turn === 'red' ? 'your' : 'teal'} stone first · hammer: ${S.hammer.toUpperCase()}`);
  if (S.turn === 'teal') planAi();
}
function say(t) { S.message = t; S.messageT = 4.2; }

// ---- physics ----
function stepStone(st, dt) {
  const sp = Math.hypot(st.vx, st.vy);
  if (sp < 2.5) { st.vx = st.vy = 0; st.moving = false; return; }
  const isActive = st === activeStone();
  let fric = FRICTION;
  if (isActive && S.sweeping && st.team === 'red') fric *= 0.52;
  if (isActive && S.glide > 0) fric *= 0.45;
  // curl: lateral bend grows as the stone slows, eased off while sweeping
  const curlK = 15 * (1.25 - Math.min(1, sp / 520)) * (isActive && S.sweeping ? 0.35 : 1);
  const px = -st.vy / sp, py = st.vx / sp;
  st.vx += px * st.spin * curlK * dt;
  st.vy += py * st.spin * curlK * dt;
  const ns = Math.max(0, sp - fric * dt);
  st.vx *= ns / sp; st.vy *= ns / sp;
  st.x += st.vx * dt; st.y += st.vy * dt;
  st.rot += st.spin * dt * (0.35 + sp / 300);
  if (isActive && sp > 40) {
    st.trail.push({ x: st.x, y: st.y, life: 1, sweep: S.sweeping });
    if (st.trail.length > 220) st.trail.shift();
  }
  if (st.x > SHEET.x + SHEET.w + 30 || st.y < SHEET.y - 26 || st.y > SHEET.y + SHEET.h + 26) st.dead = true;
}
function collide(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = STONE_R * 2;
  if (d === 0 || d >= min) return;
  const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy, vn = rvx * nx + rvy * ny;
  if (vn > 0) return;
  const j = -(1 + REST) * vn / 2;
  a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny;
  a.moving = b.moving = true;
  const hit = Math.abs(vn);
  if (hit > 26) { clack(Math.min(1, hit / 320)); burst((a.x + b.x) / 2, (a.y + b.y) / 2, hit); S.shake = Math.min(5, hit / 60); }
}
function activeStone() { return S.stones[S.stones.length - 1] || null; }
function anyMoving() { return S.stones.some(s => s.moving && !s.dead); }

function throwStone(team, angle, speed, spin) {
  const st = {
    x: HACK.x, y: HACK.y, team, spin, rot: rr(0, 6.28), moving: true, dead: false, trail: [],
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
  };
  S.stones.push(st); S.thrown[team]++; S.phase = 'sliding'; S.glide = 0;
  slideSound(true);
  return st;
}
function settleTurn() {
  slideSound(false);
  S.stones = S.stones.filter(s => !s.dead);
  for (const s of S.stones) { s.vx = s.vy = 0; s.moving = false; }
  const done = S.thrown.red >= STONES_PER_END && S.thrown.teal >= STONES_PER_END;
  if (done) return scoreEnd();
  S.turn = S.turn === 'red' ? 'teal' : 'red';
  S.phase = 'aim'; S.power = 0;
  if (S.turn === 'teal') planAi();
  else say(shotHint());
}
function shotHint() {
  const best = countingStones();
  if (!best.length) return 'House is open — draw to the button, or plant a guard.';
  const b = best[0];
  return b.team === 'red'
    ? 'You are counting. Guard it, or draw a second stone in.'
    : 'Teal is counting. Take it out, or freeze onto it.';
}
function countingStones() {
  return S.stones
    .map(s => ({ s, d: Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y) }))
    .filter(o => o.d < RINGS[0] + STONE_R)
    .sort((a, b) => a.d - b.d)
    .map(o => ({ team: o.s.team, d: o.d, s: o.s }));
}
function scoreEnd() {
  const c = countingStones();
  let scorer = null, pts = 0;
  if (c.length) {
    scorer = c[0].team;
    for (const o of c) { if (o.team === scorer) pts++; else break; }
  }
  if (scorer) S.score[scorer] += pts;
  S.endScores.push({ red: scorer === 'red' ? pts : 0, teal: scorer === 'teal' ? pts : 0 });
  // hammer passes to the side that did not score; a blank end keeps the hammer
  if (scorer) S.hammer = scorer === 'red' ? 'teal' : 'red';
  const last = S.end >= ENDS;
  S.banner = {
    title: scorer ? `${scorer === 'red' ? 'RED' : 'TEAL'} takes ${pts}` : 'Blank end',
    sub: last ? 'Final score' : `End ${S.end} of ${ENDS} · hammer to ${S.hammer.toUpperCase()} next`,
    scorer, pts, last,
  };
  S.screen = last ? 'matchend' : 'endbanner';
  chime(scorer === 'red');
}

// ---- AI skip: draw, guard, freeze or takeout, with difficulty-scaled error ----
function planAi() {
  const c = countingStones();
  const err = [0.030, 0.018, 0.009][S.difficulty];
  const pErr = [26, 15, 8][S.difficulty];
  let tx = HOUSE.x + rr(-16, 16), ty = HOUSE.y + rr(-26, 26), speed = 352, kind = 'draw';
  const mine = c.find(o => o.team === 'teal'), theirs = c.find(o => o.team === 'red');
  if (theirs && (!mine || theirs.d < mine.d) && S.thrown.teal > 0) {
    tx = theirs.s.x; ty = theirs.s.y; speed = 520; kind = 'takeout';
  } else if (mine && S.thrown.teal < 2) {
    tx = HOUSE.x - 265; ty = HOUSE.y + (mine.s.y > CY ? 34 : -34); speed = 300; kind = 'guard';
  } else if (theirs && mine) {
    tx = theirs.s.x - STONE_R * 2 - 4; ty = theirs.s.y; speed = 368; kind = 'freeze';
  }
  // aim off against the curl so the bend brings the stone back onto the target
  const spin = ty > CY ? -1 : 1;
  const dist = Math.hypot(tx - HACK.x, ty - HACK.y);
  const drift = spin * 34 * (dist / 880);
  const angle = Math.atan2(ty - drift - HACK.y, tx - HACK.x) + rr(-err, err);
  const spd = speed * Math.sqrt(Math.max(0.55, dist / 880)) + rr(-pErr, pErr);
  S.aiPlan = { angle, speed: spd, spin, kind };
  S.phase = 'aiwait'; S.aiTimer = 1.15;
  S.lastShot = `Teal skip calls: ${kind}`;
}

// ---- predicted path for the player's aim (same physics, no collisions) ----
function predict(angle, speed, spin) {
  const pts = []; let x = HACK.x, y = HACK.y;
  let vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
  for (let i = 0; i < 420; i++) {
    const sp = Math.hypot(vx, vy); if (sp < 4) break;
    const curlK = 15 * (1.25 - Math.min(1, sp / 520));
    vx += (-vy / sp) * spin * curlK * 0.05; vy += (vx / sp) * spin * curlK * 0.05;
    const ns = Math.max(0, sp - FRICTION * 0.05); vx *= ns / sp; vy *= ns / sp;
    x += vx * 0.05; y += vy * 0.05;
    if (i % 3 === 0) pts.push({ x, y });
    if (x > SHEET.x + SHEET.w) break;
  }
  return pts;
}

// ---- particles & frost ----
function burst(x, y, power) {
  const n = Math.min(26, 6 + power / 8);
  for (let i = 0; i < n; i++) {
    const a = rr(0, 6.28), v = rr(20, 90 + power * 0.4);
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26, life: rr(0.35, 0.9), r: rr(1, 3.2) });
  }
}
function sweepSpray(st) {
  for (let i = 0; i < 3; i++) {
    S.particles.push({
      x: st.x + rr(-16, 22), y: st.y + rr(-20, 20),
      vx: rr(-30, 10), vy: rr(-46, 46), life: rr(0.3, 0.7), r: rr(1, 2.6), aurora: true,
    });
  }
}

// ---- synthesized sound ----
let AC = null, slideGain = null;
function audio() {
  if (AC || S.muted) return AC;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 1.2, buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2; }
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7;
    slideGain = AC.createGain(); slideGain.gain.value = 0;
    src.connect(f).connect(slideGain).connect(AC.destination); src.start();
  } catch (e) { AC = null; }
  return AC;
}
function slideSound(on) { if (audio() && slideGain) slideGain.gain.linearRampToValueAtTime(on && !S.muted ? 0.055 : 0, AC.currentTime + 0.25); }
function clack(v) {
  if (!audio() || S.muted) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(2100, AC.currentTime);
  o.frequency.exponentialRampToValueAtTime(620, AC.currentTime + 0.07);
  g.gain.setValueAtTime(0.16 * v, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + 0.12);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + 0.13);
}
function chime(good) {
  if (!audio() || S.muted) return;
  (good ? [659, 880, 1318] : [440, 349]).forEach((f, i) => {
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + i * 0.14;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.75);
  });
}

// ---- input ----
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('mousemove', e => {
  const p = toGame(e);
  S.mouse.speed = Math.hypot(p.x - S.mouse.lx, p.y - S.mouse.ly);
  S.mouse.lx = S.mouse.x = p.x; S.mouse.ly = S.mouse.y = p.y;
});
canvas.addEventListener('mousedown', e => {
  audio(); const p = toGame(e); S.mouse.down = true;
  if (S.screen === 'title') return titleClick(p);
  if (S.screen === 'endbanner') { S.end++; S.screen = 'play'; return startEnd(); }
  if (S.screen === 'matchend') { S.screen = 'title'; return; }
  if (S.phase === 'aim' && S.turn === 'red') { S.phase = 'charging'; S.power = 0; S.chargeDir = 1; }
});
window.addEventListener('mouseup', () => {
  S.mouse.down = false;
  if (S.phase === 'charging' && S.turn === 'red') {
    const speed = 225 + S.power * 3.6;          // 225..585 px/s; draw weight ~36
    throwStone('red', S.aimAngle, speed, S.spin);
    S.lastShot = S.power < 26 ? 'Guard weight…' : S.power < 50 ? 'Draw weight…' : S.power < 76 ? 'Hack weight!' : 'Takeout weight!';
    say(S.lastShot + '  Sweep: hold mouse / S · Aurora glide: Space');
  }
});
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true; audio();
  if (e.key === 'q' || e.key === 'Q') S.spin = -1;
  if (e.key === 'e' || e.key === 'E') S.spin = 1;
  if (e.key === 'm' || e.key === 'M') { S.muted = !S.muted; slideSound(false); }
  if (e.key === ' ' && S.phase === 'sliding' && S.turn === 'red' && S.aurora >= 40 && S.glide <= 0) {
    S.aurora -= 40; S.glide = 2.1; say('Aurora glide!'); e.preventDefault();
  }
  if (e.key === 'Enter') {
    if (S.screen === 'title') newMatch();
    else if (S.screen === 'endbanner') { S.end++; S.screen = 'play'; startEnd(); }
    else if (S.screen === 'matchend') S.screen = 'title';
  }
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

function titleClick(p) {
  // difficulty pills + start button (geometry shared with drawTitle)
  for (let i = 0; i < 3; i++) {
    const x = 150 + i * 196;
    if (p.x > x && p.x < x + 178 && p.y > 512 && p.y < 556) { S.difficulty = i; return; }
  }
  if (p.x > 150 && p.x < 430 && p.y > 580 && p.y < 642) newMatch();
}

// ---- pre-rendered pebbled ice ----
const iceCanvas = document.createElement('canvas');
iceCanvas.width = SHEET.w; iceCanvas.height = SHEET.h;
(function paintIce() {
  const c = iceCanvas.getContext('2d');
  const g = c.createLinearGradient(0, 0, SHEET.w, SHEET.h);
  g.addColorStop(0, '#9fc6da'); g.addColorStop(0.45, '#c8e2ec');
  g.addColorStop(0.78, '#b5d6e4'); g.addColorStop(1, '#93bccd');
  c.fillStyle = g; c.fillRect(0, 0, SHEET.w, SHEET.h);
  // aurora sheen bands drifting across the sheet
  for (let i = 0; i < 7; i++) {
    const x = rr(-100, SHEET.w), wdt = rr(90, 260);
    const ag = c.createLinearGradient(x, 0, x + wdt, SHEET.h);
    const col = i % 2 ? 'rgba(84,255,190,0.10)' : 'rgba(150,110,255,0.09)';
    ag.addColorStop(0, 'rgba(255,255,255,0)'); ag.addColorStop(0.5, col); ag.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = ag; c.save(); c.translate(x, 0); c.transform(1, 0, -0.35, 1, 0, 0);
    c.fillRect(0, -40, wdt, SHEET.h + 80); c.restore();
  }
  // pebbling: thousands of frozen droplets catching lantern light
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * SHEET.w, y = rnd() * SHEET.h, r = rr(0.6, 2.1);
    c.fillStyle = rnd() > 0.86 ? 'rgba(255,214,150,0.5)' : `rgba(255,255,255,${rr(0.14, 0.5)})`;
    c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill();
    c.fillStyle = 'rgba(90,130,155,0.16)';
    c.beginPath(); c.arc(x + r * 0.5, y + r * 0.7, r * 0.8, 0, 6.29); c.fill();
  }
  // skate scratches and old slide paths
  c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 1;
  for (let i = 0; i < 130; i++) {
    const x = rnd() * SHEET.w, y = rnd() * SHEET.h, a = rr(-0.25, 0.25), l = rr(24, 130);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
})();

function rr2(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(x, y, w, h, alpha = 0.62) {
  rr2(x, y, w, h, 14);
  ctx.fillStyle = `rgba(6,24,38,${alpha})`; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function text(t, x, y, size, color, align = 'left', weight = 700, font = 'Georgia, "Times New Roman", serif') {
  ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(t, x, y);
}

function drawBackdrop(darken) {
  ctx.fillStyle = '#06202f'; ctx.fillRect(0, 0, W, H);
  if (arenaImg.complete && arenaImg.naturalWidth) {
    const s = Math.max(W / arenaImg.naturalWidth, H / arenaImg.naturalHeight);
    ctx.drawImage(arenaImg, (W - arenaImg.naturalWidth * s) / 2, (H - arenaImg.naturalHeight * s) / 2,
      arenaImg.naturalWidth * s, arenaImg.naturalHeight * s);
  }
  ctx.fillStyle = `rgba(3,14,24,${darken})`; ctx.fillRect(0, 0, W, H);
  // drifting aurora ribbons above the sheet
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) {
      const y = 34 + i * 22 + Math.sin(x / 210 + S.time * 0.35 + i * 1.7) * 17;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = i === 1 ? 'rgba(170,120,255,0.16)' : 'rgba(80,255,190,0.18)';
    ctx.lineWidth = 13 - i * 3; ctx.stroke();
  }
  ctx.restore();
}

function drawSheet() {
  // wooden boards + lantern glow around the ice
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 42; ctx.shadowOffsetY = 16;
  rr2(SHEET.x - 16, SHEET.y - 16, SHEET.w + 32, SHEET.h + 32, 26);
  const wood = ctx.createLinearGradient(0, SHEET.y - 16, 0, SHEET.y + SHEET.h + 16);
  wood.addColorStop(0, '#5a3a20'); wood.addColorStop(0.5, '#3c2716'); wood.addColorStop(1, '#54371e');
  ctx.fillStyle = wood; ctx.fill(); ctx.restore();
  ctx.save(); rr2(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 18); ctx.clip();
  ctx.drawImage(iceCanvas, SHEET.x, SHEET.y);
  // house rings, painted under the ice
  const ringCols = ['rgba(24,86,160,0.82)', 'rgba(246,250,252,0.92)', 'rgba(198,32,48,0.85)', 'rgba(246,250,252,0.95)'];
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, RINGS[i], 0, 6.29);
    ctx.fillStyle = ringCols[i]; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 4.5, 0, 6.29); ctx.fillStyle = '#123a5e'; ctx.fill();
  // lines: centre, hog, tee, back, hack
  ctx.strokeStyle = 'rgba(30,80,120,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(SHEET.x + 8, CY); ctx.lineTo(SHEET.x + SHEET.w - 8, CY); ctx.stroke();
  ctx.strokeStyle = 'rgba(198,32,48,0.75)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(HOG_X, SHEET.y + 6); ctx.lineTo(HOG_X, SHEET.y + SHEET.h - 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(30,80,120,0.65)'; ctx.lineWidth = 3;
  for (const x of [TEE_X, BACK_X]) { ctx.beginPath(); ctx.moveTo(x, SHEET.y + 6); ctx.lineTo(x, SHEET.y + SHEET.h - 6); ctx.stroke(); }
  ctx.fillStyle = '#274b63';
  ctx.fillRect(HACK.x - 16, CY - 26, 7, 18); ctx.fillRect(HACK.x - 16, CY + 8, 7, 18);
  text('HOG LINE', HOG_X, SHEET.y + 20, 12, 'rgba(150,30,45,0.8)', 'center', 700, 'Arial, sans-serif');
  text('THE HOUSE', HOUSE.x, SHEET.y + 20, 12, 'rgba(24,70,110,0.85)', 'center', 700, 'Arial, sans-serif');
  // lantern reflections along both boards
  for (let i = 0; i < 11; i++) {
    const x = SHEET.x + 60 + i * 104, flick = 0.75 + Math.sin(S.time * 3 + i * 1.9) * 0.25;
    for (const y of [SHEET.y + 13, SHEET.y + SHEET.h - 13]) {
      const g = ctx.createRadialGradient(x, y, 1, x, y, 46);
      g.addColorStop(0, `rgba(255,196,110,${0.30 * flick})`); g.addColorStop(1, 'rgba(255,196,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 34, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 6.29); ctx.fill();
    }
  }
  ctx.restore();
  rr2(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 18);
  ctx.strokeStyle = 'rgba(190,230,245,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
}

function drawStone(st) {
  const t = TEAMS[st.team];
  ctx.save(); ctx.translate(st.x, st.y);
  ctx.fillStyle = 'rgba(20,50,75,0.35)';
  ctx.beginPath(); ctx.ellipse(4, 7, STONE_R + 3, STONE_R * 0.72, 0, 0, 6.29); ctx.fill();
  const g = ctx.createRadialGradient(-6, -7, 3, 0, 0, STONE_R + 2);
  g.addColorStop(0, '#9fb4c2'); g.addColorStop(0.45, '#5d7182'); g.addColorStop(0.82, '#33424f'); g.addColorStop(1, '#1d2831');
  ctx.beginPath(); ctx.arc(0, 0, STONE_R, 0, 6.29); ctx.fillStyle = g; ctx.fill();
  // granite speckle, rotating with the stone
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, STONE_R - 1, 0, 6.29); ctx.clip(); ctx.rotate(st.rot);
  for (let i = 0; i < 42; i++) {
    const a = (i * 2.399) % 6.29, d = ((i * 37) % 14) + 1.5;
    ctx.fillStyle = i % 3 ? 'rgba(230,240,246,0.5)' : 'rgba(10,18,26,0.55)';
    ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.7, 1.7);
  }
  ctx.restore();
  // running band + handle
  ctx.beginPath(); ctx.arc(0, 0, STONE_R - 3.5, 0, 6.29);
  ctx.strokeStyle = 'rgba(220,235,242,0.35)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.rotate(st.rot);
  const hg = ctx.createLinearGradient(-11, -6, 11, 6);
  hg.addColorStop(0, t.light); hg.addColorStop(0.4, t.handle); hg.addColorStop(1, t.deep);
  ctx.fillStyle = hg; rr2(-11.5, -5.5, 23, 11, 5.5); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-4, -2.4, 5.5, 1.8, -0.25, 0, 6.29); ctx.fill();
  ctx.restore();
  if (st.moving && S.glide > 0 && st === activeStone()) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g2 = ctx.createRadialGradient(st.x, st.y, 4, st.x, st.y, 58);
    g2.addColorStop(0, 'rgba(110,255,205,0.5)'); g2.addColorStop(1, 'rgba(110,255,205,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(st.x, st.y, 58, 0, 6.29); ctx.fill(); ctx.restore();
  }
}

function drawTrailsAndBrush() {
  // aurora brush trail left by the sliding stone; sweeping makes it blaze
  for (const st of S.stones) {
    if (st.trail.length < 2) continue;
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 1; i < st.trail.length; i++) {
      const p = st.trail[i], q = st.trail[i - 1];
      const a = p.life * (p.sweep ? 0.55 : 0.16);
      ctx.strokeStyle = p.sweep ? `rgba(8,190,160,${Math.min(0.85,a+0.25)})` : `rgba(70,130,190,${a+0.1})`;
      ctx.lineWidth = p.sweep ? 15 * p.life + 3 : 7 * p.life + 1;
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.restore();
  }
  const st = activeStone();
  if (S.phase === 'sliding' && st && st.moving && S.sweeping) {
    // two broom heads scrubbing just ahead of the stone
    const sp = Math.hypot(st.vx, st.vy) || 1, ux = st.vx / sp, uy = st.vy / sp;
    for (const side of [-1, 1]) {
      const bx = st.x + ux * 30 - uy * side * 17 + Math.sin(S.time * 34 + side) * 4;
      const by = st.y + uy * 30 + ux * side * 17 + Math.cos(S.time * 34 + side) * 4;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(uy, ux) + side * 0.5);
      ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-34, -side * 20); ctx.stroke();
      const bg = ctx.createLinearGradient(-13, -6, 13, 6);
      bg.addColorStop(0, '#ffe2a8'); bg.addColorStop(1, '#c98a3d');
      ctx.fillStyle = bg; rr2(-14, -6.5, 28, 13, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(120,70,25,0.8)'; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 4, -6); ctx.lineTo(i * 4, 6); ctx.stroke(); }
      ctx.restore();
    }
    text('SWEEP!', st.x, st.y - 44, 17, '#a9ffe0', 'center', 800, 'Arial, sans-serif');
  }
}

function stonePips(x, y, team) {
  for (let i = 0; i < STONES_PER_END; i++) {
    const px = x + i * 26;
    ctx.beginPath(); ctx.arc(px, y, 9.5, 0, 6.29);
    if (i < S.thrown[team]) { ctx.fillStyle = 'rgba(120,140,155,0.35)'; ctx.fill(); }
    else {
      const g = ctx.createRadialGradient(px - 3, y - 3, 1, px, y, 10);
      g.addColorStop(0, '#aebfca'); g.addColorStop(1, '#33424f');
      ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = TEAMS[team].handle; rr2(px - 6, y - 3, 12, 6, 3); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function drawHud() {
  panel(46, 26, 1188, 96, 0.66);
  text('AURORA HOUSE', 72, 58, 30, '#ffe3b0', 'left', 800);
  text('LANTERN CURLING CHAMPIONSHIP', 74, 92, 13, '#9fd8e8', 'left', 700, 'Arial, sans-serif');
  // end + hammer
  text(`END ${Math.min(S.end, ENDS)} / ${ENDS}`, 452, 56, 21, '#ffffff', 'center', 800, 'Arial, sans-serif');
  const ht = TEAMS[S.hammer];
  text(`🔨 HAMMER: ${S.hammer.toUpperCase()}`, 452, 90, 15, ht.light, 'center', 800, 'Arial, sans-serif');
  // scores
  text('RED', 620, 50, 15, '#ff9d94', 'center', 800, 'Arial, sans-serif');
  text(String(S.score.red), 620, 88, 38, '#ffffff', 'center', 800, 'Arial, sans-serif');
  text('—', 672, 84, 30, '#cfe6ef', 'center');
  text('TEAL', 726, 50, 15, '#7fe8dc', 'center', 800, 'Arial, sans-serif');
  text(String(S.score.teal), 726, 88, 38, '#ffffff', 'center', 800, 'Arial, sans-serif');
  stonePips(806, 58, 'red'); stonePips(806, 94, 'teal');
  text('stones', 922, 58, 12, '#9fd8e8', 'left', 600, 'Arial, sans-serif');
  text('left', 922, 94, 12, '#9fd8e8', 'left', 600, 'Arial, sans-serif');
  // aurora meter
  text('AURORA', 1010, 50, 13, '#a9ffe0', 'left', 800, 'Arial, sans-serif');
  rr2(1010, 66, 196, 17, 8); ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
  const ag = ctx.createLinearGradient(1010, 0, 1206, 0);
  ag.addColorStop(0, '#2ee6a8'); ag.addColorStop(0.6, '#4fd8ff'); ag.addColorStop(1, '#b78cff');
  rr2(1010, 66, 196 * Math.min(1, S.aurora / 100), 17, 8); ctx.fillStyle = ag; ctx.fill();
  text(S.aurora >= 40 ? 'SPACE = glide' : 'sweep to charge', 1108, 102, 13, '#cfe6ef', 'center', 600, 'Arial, sans-serif');
  // turn banner
  const turnTxt = S.screen !== 'play' ? '' :
    S.phase === 'sliding' ? (S.turn === 'red' ? 'Your stone is running…' : 'Teal stone running…') :
    S.turn === 'red' ? 'YOUR SHOT' : 'TEAL TO THROW';
  if (turnTxt) {
    panel(492, 616, 296, 40, 0.6);
    text(turnTxt, 640, 637, 18, S.turn === 'red' ? '#ffb3a7' : '#a7f3ea', 'center', 800, 'Arial, sans-serif');
  }
  if (S.messageT > 0 && S.message) text(S.message, 640, 682, 16.5, '#ffe9c4', 'center', 600, 'Arial, sans-serif');
}

function drawAim() {
  if (S.screen !== 'play') return;
  const isAi = S.phase === 'aiwait';
  if (!isAi && !(S.turn === 'red' && (S.phase === 'aim' || S.phase === 'charging'))) return;
  const angle = isAi ? S.aiPlan.angle : S.aimAngle;
  const spin = isAi ? S.aiPlan.spin : S.spin;
  const speed = isAi ? S.aiPlan.speed : 225 + (S.phase === 'charging' ? S.power : 36) * 3.6;
  const pts = predict(angle, speed, spin);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  pts.forEach((p, i) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.6 - i / pts.length * 1.6, 0, 6.29);
    ctx.fillStyle = isAi ? 'rgba(0,170,160,0.9)' : 'rgba(255,140,30,0.95)'; ctx.fill();
  });
  const end = pts[pts.length - 1];
  if (end) {
    ctx.beginPath(); ctx.arc(end.x, end.y, STONE_R, 0, 6.29);
    ctx.strokeStyle = isAi ? 'rgba(80,230,215,0.9)' : 'rgba(255,205,120,0.95)';
    ctx.lineWidth = 2.4; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  // stone waiting in the hack
  drawStone({ x: HACK.x, y: HACK.y, team: isAi ? 'teal' : 'red', rot: S.time * 0.4, moving: false, trail: [] });
  if (!isAi) {
    // power + spin readouts
    panel(70, 616, 330, 78, 0.66);
    text('POWER', 92, 638, 13, '#9fd8e8', 'left', 800, 'Arial, sans-serif');
    rr2(92, 652, 286, 16, 8); ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
    const pg = ctx.createLinearGradient(92, 0, 378, 0);
    pg.addColorStop(0, '#2ee6a8'); pg.addColorStop(0.55, '#ffc46e'); pg.addColorStop(1, '#ff5a4e');
    rr2(92, 652, 286 * (S.phase === 'charging' ? S.power : 36) / 100, 16, 8); ctx.fillStyle = pg; ctx.fill();
    for (const [f, label] of [[0.16, 'guard'], [0.36, 'draw'], [0.62, 'hack'], [0.88, 'takeout']]) {
      const x = 92 + 286 * f;
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(x, 650, 1.6, 20);
      text(label, x, 684, 11, '#cfe6ef', 'center', 600, 'Arial, sans-serif');
    }
    panel(880, 616, 330, 78, 0.66);
    text(`SPIN  ${S.spin > 0 ? '↻ curls down' : '↺ curls up'}   (Q / E)`, 1045, 640, 16, '#ffe3b0', 'center', 700, 'Arial, sans-serif');
    text('Mouse aim · hold & release to throw', 1045, 668, 14.5, '#cfe6ef', 'center', 600, 'Arial, sans-serif');
  } else {
    panel(880, 616, 330, 78, 0.66);
    text(S.lastShot, 1045, 646, 17, '#a7f3ea', 'center', 700, 'Arial, sans-serif');
    text('watch the teal line…', 1045, 672, 14, '#cfe6ef', 'center', 600, 'Arial, sans-serif');
  }
}

function drawParticles(dt) {
  for (const p of S.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.vx *= 0.985;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29);
    ctx.fillStyle = p.aurora ? `rgba(140,255,215,${Math.max(0, p.life)})` : `rgba(240,250,255,${Math.max(0, p.life * 0.9)})`;
    ctx.fill();
  }
  S.particles = S.particles.filter(p => p.life > 0);
}

function drawBanner() {
  if (!S.banner) return;
  ctx.fillStyle = 'rgba(3,14,24,0.42)'; ctx.fillRect(0, 0, W, H);
  panel(340, 236, 600, 252, 0.82);
  const b = S.banner;
  text(b.last ? (S.score.red > S.score.teal ? '🏆 YOU WIN THE AURORA CUP' :
                 S.score.red < S.score.teal ? 'TEAL TAKES THE CUP' : 'A DEAD HEAT UNDER THE LIGHTS')
              : b.title, 640, 300, b.last ? 30 : 44,
       b.scorer === 'teal' && !b.last ? '#a7f3ea' : '#ffe3b0', 'center', 800);
  text(`RED ${S.score.red}  —  ${S.score.teal} TEAL`, 640, 352, 34, '#ffffff', 'center', 800, 'Arial, sans-serif');
  // per-end line score
  S.endScores.forEach((e, i) => {
    const x = 640 + (i - (S.endScores.length - 1) / 2) * 92;
    text(`E${i + 1}`, x, 398, 13, '#9fd8e8', 'center', 700, 'Arial, sans-serif');
    text(`${e.red}–${e.teal}`, x, 424, 19, '#ffe9c4', 'center', 700, 'Arial, sans-serif');
  });
  text(b.sub, 640, 458, 16, '#cfe6ef', 'center', 600, 'Arial, sans-serif');
  text(b.last ? 'Click / Enter for the title screen' : 'Click / Enter for the next end', 640, 528, 15, '#ffd9a0', 'center', 600, 'Arial, sans-serif');
}

function drawTitle() {
  drawBackdrop(0.18);
  // painted stone hero on the right
  if (stoneImg.complete && stoneImg.naturalWidth) {
    ctx.save(); rr2(742, 92, 452, 452, 24); ctx.clip();
    ctx.drawImage(stoneImg, 742, 92, 452, 452);
    const g = ctx.createLinearGradient(742, 92, 1194, 544);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(3,14,24,0.35)');
    ctx.fillStyle = g; ctx.fillRect(742, 92, 452, 452); ctx.restore();
    rr2(742, 92, 452, 452, 24); ctx.strokeStyle = 'rgba(255,196,110,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  }
  text('AURORA', 150, 150, 76, '#ffe3b0', 'left', 800);
  text('HOUSE', 150, 228, 76, '#a9ffe0', 'left', 800);
  text('Lantern Curling Championship', 154, 282, 24, '#ffffff', 'left', 600);
  const lines = [
    'Four ends against the Teal Skip under the northern lights.',
    'Aim with the mouse, Q/E sets the curl, hold & release for weight.',
    'Sweep to paint an aurora trail and charge the meter —',
    'spend it with SPACE for a glide that rescues a dying stone.',
    'Closest stone scores; hammer to the side that did not.',
  ];
  lines.forEach((l, i) => text(l, 154, 330 + i * 30, 17.5, '#d9edf5', 'left', 500, 'Arial, sans-serif'));
  const names = ['CLUB NIGHT', 'CHAMPIONSHIP', 'AURORA MASTER'];
  names.forEach((n, i) => {
    const x = 150 + i * 196, on = S.difficulty === i;
    rr2(x, 512, 178, 44, 22);
    ctx.fillStyle = on ? 'rgba(255,170,80,0.92)' : 'rgba(6,24,38,0.66)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,110,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(n, x + 89, 535, 15, on ? '#2a1602' : '#ffe3b0', 'center', 800, 'Arial, sans-serif');
  });
  rr2(150, 580, 280, 62, 31);
  const bg = ctx.createLinearGradient(150, 580, 430, 642);
  bg.addColorStop(0, '#ffb35c'); bg.addColorStop(1, '#e0642e');
  ctx.fillStyle = bg; ctx.fill();
  text('▶  THROW FIRST STONE', 290, 612, 19, '#2a1602', 'center', 800, 'Arial, sans-serif');
  text('M mute · Enter start', 470, 612, 15, '#cfe6ef', 'left', 600, 'Arial, sans-serif');
}

function draw() {
  ctx.save();
  if (S.shake > 0.2) ctx.translate(rr(-S.shake, S.shake), rr(-S.shake, S.shake));
  if (S.screen === 'title') { drawTitle(); ctx.restore(); return; }
  drawBackdrop(0.52);
  drawSheet();
  drawTrailsAndBrush();
  // counting stones get a soft ring so the score reads at a glance
  const c = countingStones();
  if (c.length) {
    const bestTeam = c[0].team;
    for (const o of c) {
      if (o.team !== bestTeam) break;
      ctx.beginPath(); ctx.arc(o.s.x, o.s.y, STONE_R + 6 + Math.sin(S.time * 3) * 1.6, 0, 6.29);
      ctx.strokeStyle = bestTeam === 'red' ? 'rgba(255,120,110,0.95)' : 'rgba(90,240,220,0.95)';
      ctx.lineWidth = 2.6; ctx.stroke();
    }
  }
  for (const st of S.stones) if (!st.dead) drawStone(st);
  drawAim();
  drawParticles(0);
  drawHud();
  if (S.screen === 'endbanner' || S.screen === 'matchend') drawBanner();
  ctx.restore();
}

// ---- main loop ----
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - lastT) / 1000); lastT = now;
  if (!S.shotScene) update(dt);
  draw();
  requestAnimationFrame(frame);
}
function update(dt) {
  S.time += dt; S.shake *= Math.pow(0.001, dt);
  if (S.messageT > 0) S.messageT -= dt;
  if (S.screen !== 'play') return;
  // aim follows the mouse, clamped to a sane delivery cone
  if (S.turn === 'red' && (S.phase === 'aim' || S.phase === 'charging')) {
    const a = Math.atan2(S.mouse.y - HACK.y, Math.max(60, S.mouse.x - HACK.x));
    S.aimAngle = Math.max(-0.34, Math.min(0.34, a));
    if (keys['arrowleft']) S.aimAngle -= 0.25 * dt;
    if (keys['arrowright']) S.aimAngle += 0.25 * dt;
  }
  if (S.phase === 'charging') {
    S.power += S.chargeDir * dt * 62;
    if (S.power >= 100) { S.power = 100; S.chargeDir = -1; }
    if (S.power <= 0) { S.power = 0; S.chargeDir = 1; }
  }
  if (S.phase === 'aiwait') {
    S.aiTimer -= dt;
    if (S.aiTimer <= 0) throwStone('teal', S.aiPlan.angle, S.aiPlan.speed, S.aiPlan.spin);
  }
  // sweeping: hold mouse or S, or scrub the mouse hard, while your stone runs
  const st = activeStone();
  S.sweeping = S.phase === 'sliding' && S.turn === 'red' && st && st.moving &&
    (S.mouse.down || keys['s'] || S.mouse.speed > 26);
  S.mouse.speed *= 0.6;
  if (S.sweeping && st) {
    S.aurora = Math.min(100, S.aurora + dt * 16);
    S.sweepHeat = Math.min(1, S.sweepHeat + dt * 3);
    sweepSpray(st);
  } else S.sweepHeat = Math.max(0, S.sweepHeat - dt * 2);
  if (S.glide > 0) S.glide -= dt;
  if (S.phase === 'sliding') {
    const steps = 4, sdt = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (const s of S.stones) if (!s.dead) stepStone(s, sdt);
      for (let i = 0; i < S.stones.length; i++)
        for (let j = i + 1; j < S.stones.length; j++)
          if (!S.stones[i].dead && !S.stones[j].dead) collide(S.stones[i], S.stones[j]);
    }
    for (const s of S.stones) for (const p of s.trail) p.life -= dt * 0.16;
    if (!anyMoving()) { S.phase = 'settle'; setTimeout(settleTurn, 650); }
  }
  drawParticles(dt);
}

// ---- staged screenshot scenes (?shot=cover|aim|score|title), real renders, frozen ----
function stageStone(team, x, y, rot = 0.6) {
  const st = { x, y, vx: 0, vy: 0, team, spin: 1, rot, moving: false, dead: false, trail: [] };
  S.stones.push(st); return st;
}
function stageShot(name) {
  S.screen = 'play'; S.end = 3; S.score = { red: 4, teal: 3 }; S.hammer = 'red';
  S.endScores = [{ red: 2, teal: 0 }, { red: 0, teal: 3 }, { red: 2, teal: 0 }];
  S.aurora = 68; S.time = 12.4;
  if (name === 'title') { S.screen = 'title'; return; }
  // a live end: guards up, stones in the house, red counting one
  stageStone('teal', HOUSE.x - 258, CY - 44, 0.4);
  stageStone('red', HOUSE.x - 226, CY + 58, 2.1);
  stageStone('teal', HOUSE.x - 38, CY - 52, 1.2);
  stageStone('red', HOUSE.x + 44, CY + 30, 2.8);
  stageStone('teal', HOUSE.x + 86, CY - 14, 0.9);
  stageStone('red', HOUSE.x - 12, CY + 9, 1.7);
  S.thrown = { red: 3, teal: 3 }; S.turn = 'red';
  if (name === 'aim') {
    S.phase = 'charging'; S.power = 36; S.spin = 1;
    S.aimAngle = Math.atan2(CY - 30 - HACK.y, HOUSE.x - HACK.x);
    S.message = 'Draw weight… release to throw'; S.messageT = 9;
  } else if (name === 'score') {
    S.thrown = { red: 4, teal: 4 }; S.phase = 'settle';
    stageStone('red', HOUSE.x + 18, CY - 34, 0.2);
    S.banner = { title: 'RED takes 2', sub: 'End 3 of 4 · hammer to TEAL next', scorer: 'red', pts: 2, last: false };
    S.screen = 'endbanner'; S.score = { red: 6, teal: 3 };
  } else { // cover: your last stone running, brooms down, aurora trail blazing
    const st = stageStone('red', 712, CY - 64, 1.1);
    st.moving = true; st.vx = 300; st.vy = 26; S.phase = 'sliding'; S.sweeping = true; S.glide = 1.4;
    for (let i = 0; i < 90; i++) {
      const t = i / 90;
      st.trail.push({ x: 250 + t * 462, y: CY - 6 - Math.sin(t * 2.4) * 46 - t * 12, life: 0.25 + t * 0.75, sweep: t > 0.34 });
    }
    burst(712, CY - 64, 60);
    S.message = 'Sweep! Aurora glide burning — one stone to take the end'; S.messageT = 9;
  }
}
if (S.shotScene) stageShot(S.shotScene);
draw();
requestAnimationFrame(frame);
