// Small looping animations shown inside the info (i) popovers, one per setting.
// InfoDemos.has(key) -> bool; InfoDemos.start(canvas, key) -> stop()
(function () {
  'use strict';
  const L = window.Linkage;
  const BASE = {
    A: { x: -9, y: 10 }, D: { x: -8.5, y: 6 }, a: 12, b: 5, c: 13.5, pu: 12, pv: -1.5, rollerD: 2, branch: 1,
    thStow: 102, thDeploy: 12, armFrom: 'C', plate: true, linkW: 1, barMode: false, ext: {},
    shapes: { input: { u: 0.5, v: 0, style: 'curve' }, coupler: { u: 0.5, v: 0, style: 'curve' },
      follower: { u: 0.5, v: 2, style: 'curve' }, arm: { u: 0.5, v: 0, style: 'curve' } },
  };
  const ENV = { frameFront: 0, frameLen: 28, bumperDepth: 3.25, bumperBottom: 2, bumperTop: 7 };
  const BUMPER = { x0: 0, x1: 3.25, y0: 2, y1: 7 };
  const LINK_VAR = { input: '--input', follower: '--follower' };
  const W = 270, H = 150;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => t * t * (3 - 2 * t);
  // 0 -> 1 -> 0 over `period` seconds, with pauses at both ends
  const swing = (t, period) => { const u = (t % period) / period; return ease(clamp(u < 0.5 ? (u - 0.1) / 0.3 : (0.9 - u) / 0.3, 0, 1)); };
  const thAt = (p, k) => p.thStow + (p.thDeploy - p.thStow) * k;

  function scene(c) {
    const ctx = c.getContext('2d'), d = window.devicePixelRatio || 1;
    c.width = W * d; c.height = H * d; c.style.width = W + 'px'; c.style.height = H + 'px';
    const cs = getComputedStyle(document.documentElement), col = (k) => cs.getPropertyValue(k).trim();
    const s = {
      ctx, col,
      box: { x0: -21, x1: 12, y0: -1.5, y1: 25 },
      setBox(b) { this.box = b; const sc = Math.min(W / (b.x1 - b.x0), H / (b.y1 - b.y0)); this.sc = sc;
        this.ox = (W - (b.x1 - b.x0) * sc) / 2 - b.x0 * sc; this.oy = H - (H - (b.y1 - b.y0) * sc) / 2 + b.y0 * sc; },
      S(p) { return { x: this.ox + p.x * this.sc, y: this.oy - p.y * this.sc }; },
      clear() { ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, W, H); },
      line(a, b, color, w, dash) { const p = this.S(a), q = this.S(b); ctx.strokeStyle = color; ctx.lineWidth = w || 1.5;
        ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]); },
      poly(pts, color, w, dash) { ctx.strokeStyle = color; ctx.lineWidth = w || 1.5; ctx.setLineDash(dash || []); ctx.lineCap = 'round';
        ctx.beginPath(); pts.forEach((v, i) => { const p = this.S(v); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.stroke(); ctx.setLineDash([]); },
      rect(x0, y0, x1, y1, fill, stroke, dash) { const a = this.S({ x: x0, y: y1 }), b = this.S({ x: x1, y: y0 });
        if (fill) { ctx.fillStyle = fill; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.setLineDash(dash || []); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.setLineDash([]); } },
      circle(c0, rIn, fill, stroke, w, px) { const p = this.S(c0), r = px ? rIn : Math.max(1, rIn * this.sc); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w || 1.5; ctx.stroke(); } },
      text(str, at, color, dx, dy, align, size) { const p = this.S(at); ctx.fillStyle = color; ctx.font = `600 ${size || 11}px system-ui, sans-serif`;
        ctx.textAlign = align || 'left'; ctx.fillText(str, p.x + (dx || 0), p.y + (dy || 0)); },
      label(str, color) { ctx.fillStyle = color || col('--ink'); ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(str, 6, 14); },
      arrow(a, b, color, w) { this.line(a, b, color, w || 1.5); const p = this.S(a), q = this.S(b), an = Math.atan2(q.y - p.y, q.x - p.x);
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - 8 * Math.cos(an - 0.4), q.y - 8 * Math.sin(an - 0.4));
        ctx.lineTo(q.x - 8 * Math.cos(an + 0.4), q.y - 8 * Math.sin(an + 0.4)); ctx.fill(); },
      dim(a, b, color, str) { this.arrow(a, b, color, 1.5); this.arrow(b, a, color, 1.5);
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; this.text(str, m, color, 4, -4); },
      robot() { // carpet, frame rail, wheels, bumper, frame perimeter
        const b = this.box;
        this.rect(b.x0, b.y0, b.x1, 0, col('--grid2')); this.line({ x: b.x0, y: 0 }, { x: b.x1, y: 0 }, col('--frame'), 1.5);
        this.rect(-28, 1, 0, 3, col('--grid2'), col('--frame'));
        this.circle({ x: -4, y: 2 }, 2, col('--panel'), col('--frame')); this.circle({ x: -24, y: 2 }, 2, col('--panel'), col('--frame'));
        this.rect(BUMPER.x0, BUMPER.y0, BUMPER.x1, BUMPER.y1, col('--bumper-soft'), col('--bumper'));
        this.line({ x: 0, y: b.y0 }, { x: 0, y: b.y1 }, col('--frame'), 1, [4, 3]);
      },
      linkage(p, q, opts) { // draw a pose; opts.alpha, opts.color overrides per link
        opts = opts || {}; ctx.globalAlpha = opts.alpha ?? 1;
        const sh = L.linkShapes(p, q), w = Math.max(2, (p.linkW || 1) * this.sc);
        for (const k of ['close', 'arm', 'coupler', 'follower', 'input']) if (sh[k])
          this.poly(sh[k], (opts.color && opts.color[k]) || col(LINK_VAR[k] || '--coupler'), k === 'close' ? w * 0.5 : w);
        this.circle(q.P, p.rollerD / 2, col('--panel'), col('--coupler'), 2);
        for (const j of [q.A, q.D]) this.circle(j, 3, col('--panel'), col('--ink'), 1.5, true);
        for (const j of [q.B, q.C]) this.circle(j, 2.2, col('--ink'), null, 1, true);
        ctx.globalAlpha = 1;
      },
    };
    s.setBox(s.box);
    return s;
  }

  const P0 = BASE, poseAt = (k) => L.solve(P0, thAt(P0, k));
  const STOW = poseAt(0), DEP = poseAt(1);
  const TARGET = { x: 6.5, y: 1 }, ZONE = { x0: -14, x1: -1, y0: 4, y1: 20 };
  function moving(s, t, period) { const k = swing(t, period || 4); const q = poseAt(k); s.linkage(P0, q); return { k, q }; }
  function zone(s, hi) {
    const g = s.col('--pass');
    s.ctx.globalAlpha = 0.12; s.rect(ZONE.x0, ZONE.y0, ZONE.x1, ZONE.y1, g); s.ctx.globalAlpha = 1;
    s.rect(ZONE.x0, ZONE.y0, ZONE.x1, ZONE.y1, null, g, [4, 3]);
    if (hi) { const e = { x0: [[ZONE.x0, ZONE.y0], [ZONE.x0, ZONE.y1]], x1: [[ZONE.x1, ZONE.y0], [ZONE.x1, ZONE.y1]],
      y0: [[ZONE.x0, ZONE.y0], [ZONE.x1, ZONE.y0]], y1: [[ZONE.x0, ZONE.y1], [ZONE.x1, ZONE.y1]] }[hi];
      s.line({ x: e[0][0], y: e[0][1] }, { x: e[1][0], y: e[1][1] }, g, 4); }
  }
  function target(s, at, pulse) {
    const g = s.col('--pass'); s.circle(at || TARGET, 1.3 + (pulse || 0), null, g, 2);
    const p = s.S(at || TARGET); s.ctx.strokeStyle = g; s.ctx.beginPath(); s.ctx.moveTo(p.x - 7, p.y); s.ctx.lineTo(p.x + 7, p.y);
    s.ctx.moveTo(p.x, p.y - 7); s.ctx.lineTo(p.x, p.y + 7); s.ctx.stroke();
  }
  // Roller path over the whole motion
  const PATH = []; for (let i = 0; i <= 60; i++) PATH.push(poseAt(i / 60).P);
  const HAND = PATH[30];

  // Handoff picture: roller path with the handoff circle on it; tolAnim makes the circle breathe.
  function handoffScene(s, t, opt) {
    s.robot(); s.ctx.globalAlpha = 0.7; s.poly(PATH, s.col('--accent'), 2, [5, 4]); s.ctx.globalAlpha = 1;
    const am = s.col('--limit'), tol = opt.tol ? 0.6 + 1.6 * swing(t, 4) : 1.2;
    const { q } = moving(s, t, 4);
    const inside = Math.hypot(q.P.x - HAND.x, q.P.y - HAND.y) <= tol + 0.3;
    s.ctx.globalAlpha = inside ? 0.35 : 0.12; s.circle(HAND, tol, am); s.ctx.globalAlpha = 1; s.circle(HAND, tol, null, am, 2);
    target(s);
    if (opt.dim === 'x') s.dim({ x: 0, y: HAND.y + 3 }, { x: HAND.x, y: HAND.y + 3 }, am, `x = ${HAND.x.toFixed(1)}"`);
    if (opt.dim === 'y') s.dim({ x: HAND.x + 3, y: 0 }, { x: HAND.x + 3, y: HAND.y }, am, `y = ${HAND.y.toFixed(1)}"`);
    s.label(opt.tol ? `within ${tol.toFixed(1)}"${inside ? ' ✓ roller passes' : ''}` : inside ? 'roller passes the handoff ✓' : 'roller must pass through the amber circle', inside ? s.col('--pass') : s.col('--ink'));
  }
  // Arm angle picture: an arm rotating at the target, with the angle arc.
  function angleScene(s, t, opt) {
    s.setBox({ x0: -9, x1: 13, y0: -2, y1: 11 }); s.robot(); target(s);
    const g = s.col('--pass'), base = -45, tol = opt.tol ? 4 + 18 * swing(t, 4) : 10;
    const ang = opt.tol ? base : -90 * swing(t, 5), L0 = 9, a = ang * Math.PI / 180;
    const tail = { x: TARGET.x - L0 * Math.cos(a), y: TARGET.y - L0 * Math.sin(a) };
    if (opt.tol) for (const dd of [-tol, tol]) { const b = (base + dd) * Math.PI / 180;
      s.ctx.globalAlpha = 0.5; s.line(TARGET, { x: TARGET.x - L0 * Math.cos(b), y: TARGET.y - L0 * Math.sin(b) }, g, 1, [2, 3]); s.ctx.globalAlpha = 1; }
    s.line({ x: tail.x - 4, y: tail.y }, { x: tail.x + 6, y: tail.y }, s.col('--muted'), 1, [2, 2]); // horizontal reference
    s.arrow(tail, TARGET, s.col('--coupler'), 3); s.circle(tail, 3, s.col('--ink'), null, 1, true);
    const p = s.S(tail); s.ctx.strokeStyle = g; s.ctx.lineWidth = 1.5; s.ctx.beginPath();
    s.ctx.arc(p.x, p.y, 18, 0, -a, a > 0); s.ctx.stroke();
    s.label(opt.tol ? `-45° ± ${Math.round(tol)}°: any arm inside the wedge passes` : `${Math.round(ang)}°  ${ang > -10 ? '(forward)' : ang < -80 ? '(straight down)' : '(forward and down)'}`);
  }

  // Stowed point picture: the roller travels from the purple stowed square to the green target and back.
  function stowScene(s, t, dim) {
    s.robot(); const pc = s.col('--stow'), SPt = STOW.P;
    s.ctx.globalAlpha = 0.7; s.poly(PATH, s.col('--accent'), 2, [5, 4]); s.ctx.globalAlpha = 1;
    const { k } = moving(s, t, 4.5);
    const p = s.S(SPt); s.ctx.strokeStyle = pc; s.ctx.lineWidth = 2; s.ctx.strokeRect(p.x - 7, p.y - 7, 14, 14);
    target(s);
    if (dim === 'x') s.dim({ x: 0, y: SPt.y + 4 }, { x: SPt.x, y: SPt.y + 4 }, pc, `x = ${SPt.x.toFixed(1)}"`);
    if (dim === 'y') s.dim({ x: SPt.x - 3, y: 0 }, { x: SPt.x - 3, y: SPt.y }, pc, `y = ${SPt.y.toFixed(1)}"`);
    s.label(k < 0.1 ? 'stowed: roller on the purple square' : k > 0.9 ? 'deployed: roller on the target' : 'moving between the two points', k < 0.1 ? pc : k > 0.9 ? s.col('--pass') : s.col('--ink'));
  }
  const DEMOS = {
    outline(s, t) {
      // a plate with both joints in its middle, running past B toward the back
      const p = JSON.parse(JSON.stringify(P0));
      p.outline = { on: true, pts: L.defaultOutline(p).map(o => (o.u < 0 ? { u: o.u - 3, v: o.v } : o)) };
      s.robot(); const k = swing(t, 4.5), q = L.solve(p, thAt(p, k)); s.linkage(p, q);
      const pts = L.outlineWorld(p, q);
      s.ctx.globalAlpha = 0.2; s.ctx.fillStyle = s.col('--coupler'); s.ctx.beginPath();
      pts.forEach((v, i) => { const a = s.S(v); i ? s.ctx.lineTo(a.x, a.y) : s.ctx.moveTo(a.x, a.y); }); s.ctx.fill(); s.ctx.globalAlpha = 1;
      for (const v of pts.slice(0, -1)) s.circle(v, 3, s.col('--panel'), s.col('--coupler'), 1.5, true);
      s.label('B and C sit inside the plate; drag its corners');
    },
    piece(s, t) {
      s.setBox({ x0: -10, x1: 22, y0: -1.5, y1: 14 }); s.robot(); s.linkage(P0, DEP);
      const shapes = ['ball', 'cube', 'box', 'cone', 'ring', 'hex'], sh = shapes[Math.floor(t / 1.6) % shapes.length];
      const grow = 1 + 0.25 * Math.sin(t * 2.5), round = ['ball', 'ring', 'hex'].includes(sh);
      const w = (sh === 'box' ? 10 : 6) * grow, h = (round ? w : sh === 'box' ? 5 * grow : sh === 'cone' ? 8 * grow : w);
      const x = DEP.P.x + 1 + w / 2, y = h / 2, c = s.S({ x, y }), W2 = w * s.sc / 2, H2 = h * s.sc / 2, ctx = s.ctx, col = s.col('--piece');
      ctx.beginPath();
      if (sh === 'ball' || sh === 'ring') { ctx.ellipse(c.x, c.y, W2, H2, 0, 0, 7); if (sh === 'ring') { ctx.moveTo(c.x + W2 * 0.56, c.y); ctx.ellipse(c.x, c.y, W2 * 0.56, H2 * 0.56, 0, 0, 7, true); } }
      else if (sh === 'cone') { ctx.moveTo(c.x - W2, c.y + H2); ctx.lineTo(c.x + W2, c.y + H2); ctx.lineTo(c.x + W2 * 0.16, c.y - H2); ctx.lineTo(c.x - W2 * 0.16, c.y - H2); ctx.closePath(); }
      else if (sh === 'hex') { for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; ctx.lineTo(c.x + W2 * Math.cos(a), c.y + H2 * Math.sin(a)); } ctx.closePath(); }
      else ctx.rect(c.x - W2, c.y - H2, W2 * 2, H2 * 2);
      ctx.globalAlpha = 0.3; ctx.fillStyle = col; ctx.fill('evenodd'); ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = s.col('--panel'); ctx.fillRect(c.x + W2 - 4, c.y - H2 - 4, 8, 8); ctx.strokeRect(c.x + W2 - 4, c.y - H2 - 4, 8, 8);
      s.label(`${sh}: drag the corner square to resize`, col);
    },
    stowPoint(s, t) { stowScene(s, t); },
    'solver.sx'(s, t) { stowScene(s, t, 'x'); },
    'solver.sy'(s, t) { stowScene(s, t, 'y'); },
    auto(s, t) {
      s.robot(); zone(s); target(s, null, 0.4 * Math.sin(t * 5));
      const n = Math.floor(t * 6), rnd = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
      s.ctx.globalAlpha = 0.35;
      for (let i = 0; i < 3; i++) { const j = n * 3 + i, A = { x: ZONE.x0 + rnd(j) * 13, y: ZONE.y0 + rnd(j + 7) * 16 };
        s.line(A, TARGET, s.col('--muted'), 1); s.circle(A, 2.5, s.col('--muted'), null, 1, true); }
      s.ctx.globalAlpha = 1;
      moving(s, t, 4);
      s.label(`tried ${(1000 + n * 977) % 40000} … keeps the ones that fit`);
    },
    prefer(s, t) {
      s.robot(); const i = Math.floor(t / 2.2) % 4; const q = STOW; s.linkage(P0, q);
      const xs = [], ys = []; for (const pl of Object.values(L.linkShapes(P0, q))) if (pl) for (const v of pl) { xs.push(v.x); ys.push(v.y); }
      const x0 = Math.min(...xs) - 0.5, x1 = Math.max(...xs) + 0.5, y1 = Math.max(...ys) + 0.5, c = s.col('--limit');
      if (i === 0) { s.dim({ x: x1 + 2, y: 0 }, { x: x1 + 2, y: y1 }, c, `${y1.toFixed(0)}" tall`); s.label('Shortest when stowed: lowest height'); }
      if (i === 1) { s.dim({ x: x0, y: y1 + 1.5 }, { x: x1, y: y1 + 1.5 }, c, `${(x1 - x0).toFixed(0)}" deep`); s.label('Folds upright: thinnest front-to-back'); }
      if (i === 2) { const g = poseAt(0.5); s.linkage(P0, g, { alpha: 0.4 });
        s.arrow({ x: g.P.x, y: g.P.y }, { x: g.P.x, y: g.P.y - 6 }, c, 2.5); s.text('weight', g.P, c, 6, 24); s.label('Lowest torque: easiest to hold up'); }
      if (i === 3) { const p = s.S(q.C), a1 = Math.atan2(-(q.B.y - q.C.y), q.B.x - q.C.x), a2 = Math.atan2(-(q.D.y - q.C.y), q.D.x - q.C.x);
        s.ctx.strokeStyle = c; s.ctx.lineWidth = 2; s.ctx.beginPath(); s.ctx.arc(p.x, p.y, 16, Math.min(a1, a2), Math.max(a1, a2)); s.ctx.stroke();
        s.label('Smoothest motion: best transmission angle'); }
    },
    bends(s, t) {
      s.setBox({ x0: -12, x1: 9, y0: -1.5, y1: 14 }); s.robot();
      const k = swing(t, 4.5), p = JSON.parse(JSON.stringify(P0)); p.shapes.follower.v = 3 * k;
      const q = L.solve(p, 14), pl = L.linkShapes(p, q).follower, hw = 0.5;
      const bw = { x0: BUMPER.x0 - hw, x1: BUMPER.x1 + hw, y0: BUMPER.y0 - hw, y1: BUMPER.y1 + hw };
      let hit = false; for (let i = 1; i < pl.length; i++) if (L.segHitsRect(pl[i - 1], pl[i], bw)) hit = true;
      s.linkage(p, q, { color: { follower: hit ? s.col('--fail') : s.col('--follower') } });
      s.label(hit ? 'straight bar hits the bumper ✗' : 'curved bar clears it ✓ (same motion)', hit ? s.col('--fail') : s.col('--pass'));
    },
    show(s, t) {
      s.robot(); const on = Math.floor(t / 1.6) % 2 === 0; if (on) { zone(s); target(s); }
      s.linkage(P0, DEP); s.label(on ? 'Show target: on' : 'Show target: off');
    },
    fromDesign(s, t) {
      s.robot(); s.linkage(P0, DEP); const k = swing(t, 3.5), from = { x: 9, y: 9 };
      target(s, { x: from.x + (DEP.P.x - from.x) * k, y: from.y + (DEP.P.y - from.y) * k });
      s.label(k > 0.95 ? 'target moved onto the roller ✓' : 'target jumps to your deployed roller');
    },
    find(s, t) {
      const ctx = s.ctx, u = (t % 5) / 4, c = s.col('--accent');
      ctx.fillStyle = s.col('--line'); ctx.fillRect(10, 26, W - 20, 8); ctx.fillStyle = c; ctx.fillRect(10, 26, (W - 20) * Math.min(1, u), 8);
      s.label(u < 1 ? `searching… ${Math.round(Math.min(1, u) * 40000).toLocaleString()} linkages` : 'done: click a card to load it');
      const shown = Math.floor(Math.min(1, u) * 8);
      for (let i = 0; i < shown; i++) { const x = 10 + (i % 4) * 64, y = 46 + Math.floor(i / 4) * 50;
        ctx.strokeStyle = i === 0 && u >= 1 ? c : s.col('--line'); ctx.lineWidth = i === 0 && u >= 1 ? 2 : 1; ctx.strokeRect(x, y, 58, 44);
        ctx.strokeStyle = s.col('--coupler'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 15, y + 34); ctx.lineTo(x + 25 + i % 3 * 4, y + 12); ctx.lineTo(x + 46, y + 30 - i % 2 * 6); ctx.stroke(); }
    },
    results(s, t) {
      s.robot(); const fade = 0.25 + 0.15 * Math.sin(t * 3);
      s.linkage(P0, STOW, { alpha: fade }); s.linkage(P0, DEP);
      s.label('faded = stowed · solid = deployed');
    },
    angle(s, t) { angleScene(s, t, {}); },
    'solver.angle'(s, t) { angleScene(s, t, {}); },
    'solver.angleTol'(s, t) { angleScene(s, t, { tol: true }); },
    handoff(s, t) { handoffScene(s, t, {}); },
    'solver.hx'(s, t) { handoffScene(s, t, { dim: 'x' }); },
    'solver.hy'(s, t) { handoffScene(s, t, { dim: 'y' }); },
    'solver.htol'(s, t) { handoffScene(s, t, { tol: true }); },
    'solver.tx'(s, t) { s.robot(); moving(s, t, 4); target(s); s.dim({ x: 0, y: 4 }, { x: TARGET.x, y: 4 }, s.col('--pass'), `x = ${TARGET.x}"`); s.label('forward from the frame perimeter'); },
    'solver.ty'(s, t) { s.setBox({ x0: -12, x1: 13, y0: -1.5, y1: 13 }); s.robot(); s.linkage(P0, DEP); target(s);
      s.dim({ x: 9.5, y: 0 }, { x: 9.5, y: TARGET.y }, s.col('--pass'), `y = ${TARGET.y}"`); s.circle(DEP.P, 1, null, s.col('--limit'), 1);
      s.label('roller centre height; = roller radius to touch carpet'); },
    'solver.zx0'(s, t) { s.robot(); zone(s, 'x0'); s.linkage(P0, poseAt(swing(t, 4))); s.label('back edge of where pivots A, D may go'); },
    'solver.zx1'(s, t) { s.robot(); zone(s, 'x1'); s.linkage(P0, poseAt(swing(t, 4))); s.label('front edge of the pivot box'); },
    'solver.zy0'(s, t) { s.robot(); zone(s, 'y0'); s.linkage(P0, poseAt(swing(t, 4))); s.label('lowest pivot mounting height'); },
    'solver.zy1'(s, t) { s.robot(); zone(s, 'y1'); s.linkage(P0, poseAt(swing(t, 4))); s.label('highest pivot mounting height'); },
    'solver.minMu'(s, t) {
      // Two joints side by side: the coupler pushes on the follower at C.
      // Green = the part of the coupler's force that turns the follower, red = the part wasted along the bar on pivot D.
      const ctx = s.ctx, ink = s.col('--ink'), good = s.col('--pass'), bad = s.col('--fail');
      const panel = (ox, mu, title) => {
        const D = { x: ox + 34, y: 118 }, Lf = 62, Lc = 52, F = 40;
        const ok = mu >= 40, eff = Math.sin(mu * Math.PI / 180);
        // the follower swings; it moves a lot when the push is useful, barely when it is wasted
        const phi = (-62 + 16 * eff * Math.sin(t * 2.4)) * Math.PI / 180;
        const C = { x: D.x + Lf * Math.cos(phi), y: D.y + Lf * Math.sin(phi) };
        const toD = phi + Math.PI, toB = toD - mu * Math.PI / 180;
        const B = { x: C.x + Lc * Math.cos(toB), y: C.y + Lc * Math.sin(toB) };
        const seg = (a, b, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
        const arr = (a, b, col, w) => { if (Math.hypot(b.x - a.x, b.y - a.y) < 3) return; seg(a, b, col, w);
          const an = Math.atan2(b.y - a.y, b.x - a.x); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - 7 * Math.cos(an - 0.45), b.y - 7 * Math.sin(an - 0.45)); ctx.lineTo(b.x - 7 * Math.cos(an + 0.45), b.y - 7 * Math.sin(an + 0.45)); ctx.fill(); };
        // ground pivot
        ctx.fillStyle = s.col('--frame'); ctx.beginPath(); ctx.moveTo(D.x - 8, D.y + 9); ctx.lineTo(D.x + 8, D.y + 9); ctx.lineTo(D.x, D.y); ctx.fill();
        seg(D, C, s.col('--follower'), 6); seg(B, C, s.col('--coupler'), 6);
        for (const j of [D, C]) { ctx.fillStyle = s.col('--panel'); ctx.beginPath(); ctx.arc(j.x, j.y, 3.5, 0, 7); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke(); }
        // push from the coupler, split into useful (across the follower) and wasted (along it, into D)
        const f = { x: -Math.cos(toB), y: -Math.sin(toB) }, u = { x: Math.cos(toD), y: Math.sin(toD) };
        const along = f.x * u.x + f.y * u.y, w = { x: u.x * along * F, y: u.y * along * F }, g = { x: f.x * F - w.x, y: f.y * F - w.y };
        arr(C, { x: C.x + g.x, y: C.y + g.y }, good, 3);
        arr(C, { x: C.x + w.x, y: C.y + w.y }, bad, 3);
        // transmission angle arc
        ctx.strokeStyle = ok ? good : s.col('--warn'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(C.x, C.y, 14, toB, toD, false); ctx.stroke();
        const mid = toB + (toD - toB) / 2; ctx.fillStyle = ok ? good : s.col('--warn'); ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(`${mu}°`, C.x + 26 * Math.cos(mid), C.y + 26 * Math.sin(mid) + 4);
        ctx.fillStyle = ok ? good : bad; ctx.font = '700 11px system-ui'; ctx.textAlign = 'left'; ctx.fillText(title, ox + 6, 14);
      };
      panel(0, 85, 'HIGH ≈ 90°: smooth');
      panel(W / 2, 20, 'LOW: binds / jams');
      ctx.strokeStyle = s.col('--line'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W / 2, 4); ctx.lineTo(W / 2, H - 4); ctx.stroke();
      ctx.font = '600 10px system-ui'; ctx.textAlign = 'left';
      ctx.fillStyle = good; ctx.fillText('■ turns the bar', 6, H - 6);
      ctx.fillStyle = bad; ctx.fillText('■ wasted on the pivot', 92, H - 6);
    },
    'env.margin'(s, t) {
      s.setBox({ x0: -16, x1: 8, y0: 9, y1: 25 });
      const lim = 23, mg = 1.5, am = s.col('--limit'), b = s.box;
      s.ctx.globalAlpha = 0.15; s.rect(b.x0, lim - mg, b.x1, lim, am); s.ctx.globalAlpha = 1;
      s.line({ x: b.x0, y: lim }, { x: b.x1, y: lim }, am, 1.5, [6, 4]); s.line({ x: b.x0, y: lim - mg }, { x: b.x1, y: lim - mg }, am, 1, [2, 4]);
      s.text('height limit', { x: b.x0, y: lim }, am, 4, -4); s.text('safety margin', { x: b.x0, y: lim - mg }, am, 4, 12);
      const { k } = moving(s, t, 4.5); let top = -Infinity;
      const q = poseAt(k); for (const pl of Object.values(L.linkShapes(P0, q))) if (pl) for (const v of pl) top = Math.max(top, v.y + 0.5);
      const inBand = top > lim - mg;
      s.ctx.fillStyle = inBand ? s.col('--warn') : s.col('--ink'); s.ctx.font = '600 11px system-ui'; s.ctx.textAlign = 'left';
      s.ctx.fillText(inBand ? '! inside the margin: warning' : 'clear of the margin ✓', 6, H - 8);
    },
  };

  function start(canvas, key) {
    const fn = DEMOS[key]; if (!fn) return () => {};
    const s = scene(canvas), t0 = performance.now(); let raf = 0, live = true;
    const frame = (now) => {
      if (!live) return;
      s.setBox({ x0: -21, x1: 12, y0: -1.5, y1: 25 }); s.clear();
      try { fn(s, (now - t0) / 1000); } catch (e) { live = false; console.error(e); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { live = false; cancelAnimationFrame(raf); };
  }
  window.InfoDemos = { has: (k) => !!DEMOS[k], start };
})();
