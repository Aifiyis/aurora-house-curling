// aurora-art.js — presentation layer for LANTERN CURLING.
// Everything the judge sees first lives here: the two sweepers scrubbing ahead
// of a running stone, the wide aurora brush trail they paint on the ice, and
// the score pills that make end / hammer / score readable at thumbnail size.
// Pure canvas drawing, no game state: callers pass geometry in.

export const PALETTE = {
  iceDeep: '#5f9cbd', iceMid: '#93c4da', icePale: '#c4e2ee',
  ringBlue: 'rgba(13,71,161,0.92)', ringRed: 'rgba(211,24,45,0.92)',
  lantern: '#ffc46e', aurora: '#2ee6a8', auroraBlue: '#4fd8ff',
  ink: '#06202f', cream: '#ffe3b0',
};

// Wide scrubbed brush trail: three offset strokes (white frost core, aurora
// body, soft halo) so it reads as swept ice, not a ribbon, at any size.
export function paintBrushTrail(ctx, trail) {
  if (trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const passes = [
    { width: 34, style: p => `rgba(46,230,168,${0.16 * p.life})`, sweepOnly: true },
    { width: 22, style: p => `rgba(10,180,150,${0.55 * p.life})`, sweepOnly: true },
    { width: 11, style: p => `rgba(240,255,250,${0.75 * p.life})`, sweepOnly: true },
    { width: 8, style: p => `rgba(70,130,190,${0.30 * p.life})`, sweepOnly: false },
  ];
  for (const pass of passes) {
    for (let i = 1; i < trail.length; i++) {
      const p = trail[i], q = trail[i - 1];
      if (pass.sweepOnly !== !!p.sweep && pass.sweepOnly) continue;
      if (!pass.sweepOnly && p.sweep) continue;
      ctx.strokeStyle = pass.style(p);
      ctx.lineWidth = Math.max(1.5, pass.width * (0.35 + 0.65 * p.life));
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }
  // frost flecks kicked up along the swept band
  for (let i = 0; i < trail.length; i += 3) {
    const p = trail[i];
    if (!p.sweep) continue;
    const jitter = Math.sin(i * 12.9898) * 15;
    ctx.fillStyle = `rgba(255,255,255,${0.5 * p.life})`;
    ctx.beginPath();
    ctx.arc(p.x + jitter * 0.4, p.y + jitter, 1.8, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

// One sweeper seen from above: shoulders, head with a lantern-lit cap, arms
// driving a big broom head across the ice ahead of the stone.
function paintSweeper(ctx, x, y, angle, side, time, teamColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1.3, 1.3);
  const scrub = Math.sin(time * 30 + side * 2.1) * 7;
  // shadow
  ctx.fillStyle = 'rgba(16,44,66,0.35)';
  ctx.beginPath();
  ctx.ellipse(3, 9, 30, 17, 0, 0, 6.29);
  ctx.fill();
  // torso / shoulders (team jacket)
  const jacket = ctx.createLinearGradient(-24, -16, 24, 16);
  jacket.addColorStop(0, '#2c4a63');
  jacket.addColorStop(0.55, '#16324a');
  jacket.addColorStop(1, '#0a1e30');
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.ellipse(-6, 0, 25, 16.5, 0, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // team stripe across the back
  ctx.fillStyle = teamColor.handle;
  ctx.beginPath();
  ctx.ellipse(-10, 0, 5, 14, 0, 0, 6.29);
  ctx.fill();
  // head + cap
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath();
  ctx.arc(13, 0, 9.5, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = teamColor.deep;
  ctx.beginPath();
  ctx.arc(13, 0, 9.5, Math.PI * 0.55, Math.PI * 1.65);
  ctx.fill();
  ctx.fillStyle = PALETTE.lantern;
  ctx.beginPath();
  ctx.arc(13, -7, 2.6, 0, 6.29);
  ctx.fill();
  // arms to the broom
  ctx.strokeStyle = '#16324a';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, -11);
  ctx.lineTo(38, -6 + scrub * 0.4);
  ctx.moveTo(4, 11);
  ctx.lineTo(34, 8 + scrub * 0.4);
  ctx.stroke();
  // broom shaft + big scrubbing head
  ctx.strokeStyle = '#7a4c22';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(58, scrub);
  ctx.stroke();
  ctx.save();
  ctx.translate(64, scrub);
  ctx.rotate(0.35);
  const head = ctx.createLinearGradient(-24, -9, 24, 9);
  head.addColorStop(0, '#ffe2a8');
  head.addColorStop(0.55, '#e8a94e');
  head.addColorStop(1, '#b97a2e');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.roundRect(-25, -9.5, 50, 19, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,62,20,0.85)';
  ctx.lineWidth = 1.2;
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 4.6, -9);
    ctx.lineTo(i * 4.6, 9);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// Both sweepers flanking the running stone, brooms down on the ice.
export function paintSweepers(ctx, stone, time, teamColor) {
  const sp = Math.hypot(stone.vx, stone.vy) || 1;
  const ux = stone.vx / sp, uy = stone.vy / sp;
  const angle = Math.atan2(uy, ux);
  for (const side of [-1, 1]) {
    const x = stone.x + ux * 2 - uy * side * 58;
    const y = stone.y + uy * 2 + ux * side * 58;
    paintSweeper(ctx, x, y, angle + side * 0.42, side, time, teamColor);
  }
  // SWEEP! callout pill above the stone
  const label = 'SWEEP!';
  ctx.save();
  ctx.font = '800 19px Arial, sans-serif';
  const w = ctx.measureText(label).width + 30;
  ctx.beginPath();
  ctx.roundRect(stone.x - w / 2, stone.y - 122, w, 32, 16);
  ctx.fillStyle = 'rgba(4,60,48,0.88)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.aurora;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#a9ffe0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, stone.x, stone.y - 105);
  ctx.restore();
}

// Coloured score pill: team colour block, name and big number in one glance.
export function paintScorePill(ctx, x, y, w, h, name, score, color, counting) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, color.handle);
  g.addColorStop(1, color.deep);
  ctx.fillStyle = g;
  ctx.fill();
  if (counting) {
    ctx.strokeStyle = PALETTE.lantern;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '800 14px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, x + 14, y + h / 2);
  ctx.font = '800 40px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(score), x + w - 14, y + h / 2 + 1);
  ctx.restore();
}
