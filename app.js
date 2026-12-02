/* global Linkage */
(function () {
  'use strict';
  const L = window.Linkage;
  const $ = (id) => document.getElementById(id);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const wrap = (d) => ((d + 540) % 360) - 180;
  const LINKS = ['input', 'coupler', 'follower', 'arm'];
  const LINK_LABEL = { input: 'Input A–B', coupler: 'Coupler B–C', follower: 'Follower D–C', arm: 'Roller arm' };
  const LINK_COLOR = { input: '--input', coupler: '--coupler', follower: '--follower', arm: '--coupler' };

  const EXAMPLE = {
    A: { x: -9, y: 10 }, D: { x: -8.5, y: 6 },
    a: 12, b: 5, c: 13.5, pu: 12, pv: -1.5, rollerD: 2, branch: 1,
    th: 102, thStow: 102, thDeploy: 12,
    shapes: {
      input: { u: 0.5, v: 0, style: 'curve' }, coupler: { u: 0.5, v: 0, style: 'curve' },
      follower: { u: 0.5, v: 2, style: 'curve' }, arm: { u: 0.5, v: 0, style: 'curve' },
    },
    armFrom: 'C', plate: true, linkW: 1, barMode: false,
    ext: { input: 0, follower: 0, coupler: 0, inputBack: 0, followerBack: 0 },
    outline: { on: false, pts: [] },
    solver: { tx: 6.5, ty: 1, zx0: -14, zx1: -1, zy0: 4, zy1: 20, minMu: 35, prefer: 'balanced', show: true, bendMode: 'needed',
      useAngle: false, angle: -45, angleTol: 10, useHandoff: false, hx: -6, hy: 14, htol: 1, useStowPt: false, sx: -3, sy: 15, plateMode: 'keep' },
    env: { frameFront: 0, frameLen: 28, bumperDepth: 3.25, bumperBottom: 2, bumperTop: 7, extLimit: 12, heightLimit: 42, margin: 0.5 },
    load: { massLb: 5, ratio: 25 },
    piece: { show: false, shape: 'ball', w: 7, h: 7, x: 11, y: 3.5 },
    snap: true,
  };

  let S = loadState() || clone(EXAMPLE);
  let R = null;          // sweep analysis
  let anim = null;
  let curPose = null;    // pose at S.th, or null if links can't connect
  let lastGood = null;   // last pose that did connect (shown when the current one can't)

  // ---------- undo / redo ----------
  const hist = [], fut = [];
  function snapshot() { hist.push(JSON.stringify(S)); if (hist.length > 300) hist.shift(); fut.length = 0; }
  function undo() {
    if (!hist.length) return toast('Nothing to undo');
    stopAnim(); fut.push(JSON.stringify(S)); S = JSON.parse(hist.pop()); update(false); toast('Undo');
  }
  function redo() {
    if (!fut.length) return toast('Nothing to redo');
    stopAnim(); hist.push(JSON.stringify(S)); S = JSON.parse(fut.pop()); update(false); toast('Redo');
  }
  let editOpen = false; // groups a run of typing in one field into one undo step
  const beginEdit = () => { if (!editOpen) { snapshot(); editOpen = true; } };
  const endEdit = () => { editOpen = false; };

  // ---------- fields ----------
  const FIELDS = {
    poseFields: [['thStow', 'Stowed θ', '°'], ['thDeploy', 'Deployed θ', '°']],
    linkFields: [
      ['A.x', 'A x (input pivot)', 'in'], ['A.y', 'A y', 'in'],
      ['D.x', 'D x (follower pivot)', 'in'], ['D.y', 'D y', 'in'],
      ['a', 'Input A–B', 'in'], ['b', 'Coupler B–C', 'in'],
      ['c', 'Follower D–C', 'in'], ['rollerD', 'Roller dia.', 'in'],
      ['pu', 'P along B→C', 'in'], ['pv', 'P offset ⟂', 'in'],
    ],
    shapeFields: [['linkW', 'Link width', 'in'], ['ext.input', 'Input past B', 'in'],
      ['ext.follower', 'Follower past C', 'in'], ['ext.coupler', 'Coupler behind B', 'in'],
      ['ext.inputBack', 'Input behind A', 'in', "Carry the input arm past its frame pivot A, for example to a gear, sprocket or counterweight on the far side of the pivot."],
      ['ext.followerBack', 'Follower behind D', 'in', "Carry the follower arm past its frame pivot D."]],
    envFields: [
      ['env.extLimit', 'Max extension', 'in'], ['env.heightLimit', 'Max height', 'in'],
      ['env.margin', 'Safety margin', 'in', "Keeps the whole motion this far inside the max height and max extension, so a design still passes after build error, flex or bumper squish. Auto-solve only shows designs that stay inside the margin. 0 turns it off."],
      ['env.bumperDepth', 'Bumper depth', 'in'], ['env.frameLen', 'Frame length', 'in'],
      ['env.bumperBottom', 'Bumper bottom', 'in'], ['env.bumperTop', 'Bumper top', 'in'],
    ],
    pieceFields: [
      ['piece.w', 'Width', 'in', "Size of the game piece front-to-back, as seen from the side."],
      ['piece.h', 'Height', 'in', "Height of the game piece. Balls, rings and hexagons keep width and height equal."],
      ['piece.x', 'Center x', 'in', "Forward/back position of the piece's center (0 = frame perimeter)."],
      ['piece.y', 'Center y', 'in', "Height of the piece's center above the carpet. Half its height = sitting on the carpet."],
    ],
    loadFields: [['load.massLb', 'Intake weight', 'lb'], ['load.ratio', 'Gear ratio', ':1']],
    solveFields: [
      ['solver.tx', 'Target x', 'in', "Where the roller's center should be when deployed, measured forward from the frame perimeter (0 = frame edge, positive = out past the bumper). You can also drag the green target on the drawing."],
      ['solver.ty', 'Target y', 'in', "Height of the roller's center above the carpet when deployed. To just touch the carpet, use the roller radius (half the roller diameter). A little less squishes a compliant wheel into the floor."],
      ['solver.zx0', 'Pivot zone x min', 'in', "Back edge of the box where pivots A and D are allowed to go. Set the box to where you can really mount bearings (frame rails, a tower, an elevator carriage). A bigger box gives more options but takes longer to find the best ones."],
      ['solver.zx1', 'Pivot zone x max', 'in', "Front edge of the pivot box. Usually just inside the frame perimeter (a bit less than 0)."],
      ['solver.zy0', 'Pivot zone y min', 'in', "Bottom of the pivot box: the lowest height you can mount a pivot (above the frame rail)."],
      ['solver.zy1', 'Pivot zone y max', 'in', "Top of the pivot box: the highest you can mount a pivot (for example the top of a tower or upright)."],
      ['solver.minMu', 'Min transmission', '°', "The transmission angle is the angle at joint C between the coupler (blue) and the follower (teal). Near 90°, the coupler pushes across the follower, so almost all the force turns it (green arrow). As the angle gets small (or close to 180°), the coupler pushes along the follower, straight into its pivot, so the force is wasted (red arrow) and the linkage binds or jams. At 0° it locks completely. This setting is the lowest angle allowed anywhere in the motion: designs that dip below it are thrown out. 35-45° is a good range; higher is smoother but finds fewer designs."],
    ],
    angleFields: [
      ['solver.angle', 'Intake angle', '°', "Direction of the roller arm when deployed, in degrees from horizontal. 0 = pointing forward, negative = pointing down toward the carpet, -90 = straight down."],
      ['solver.angleTol', 'Tolerance ±', '°', "How far off the angle is allowed to be. A wider tolerance finds more designs."],
    ],
    stowFields: [
      ['solver.sx', 'Stowed x', 'in', "Forward/back position of the roller center when stowed (0 = frame perimeter, negative = inside the robot). It must leave room for the roller inside the frame."],
      ['solver.sy', 'Stowed y', 'in', "Height of the roller center above the carpet when stowed."],
    ],
    handoffFields: [
      ['solver.hx', 'Handoff x', 'in', "Forward/back position the roller center should pass through on the way in (same axes as the target: 0 = frame perimeter, negative = inside the robot)."], ['solver.hy', 'Handoff y', 'in', "Height above the carpet the roller center should pass through on the way in."],
      ['solver.htol', 'Within', 'in', "How close the roller must come to the handoff point. Smaller is more exact but finds fewer designs. Results that pass closest are ranked higher."],
    ],
  };
  // ---------- info buttons ----------
  function infoButton(text, demo) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'info'; b.textContent = 'i'; b.setAttribute('aria-label', 'More info'); b.dataset.info = text;
    if (demo) b.dataset.demo = demo;
    return b;
  }
  let popFor = null, stopDemo = null;
  function hidePop() {
    $('pop').style.display = 'none'; if (popFor) popFor.classList.remove('on'); popFor = null;
    if (stopDemo) { stopDemo(); stopDemo = null; }
  }
  function showPop(btn) {
    const pop = $('pop'); pop.textContent = ''; pop.style.display = 'block';
    const key = btn.dataset.demo;
    if (key && window.InfoDemos && InfoDemos.has(key)) { // a small looping animation of what the setting means
      const c = document.createElement('canvas'); c.className = 'demo'; pop.appendChild(c);
      stopDemo = InfoDemos.start(c, key);
    }
    const p = document.createElement('div'); p.textContent = btn.dataset.info; pop.appendChild(p);
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    let x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    let y = r.bottom + 6; if (y + h > window.innerHeight - 8) y = r.top - h - 6;
    pop.style.left = x + 'px'; pop.style.top = Math.max(8, y) + 'px';
    popFor = btn; btn.classList.add('on');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button.info');
    if (b) { e.preventDefault(); e.stopPropagation(); if (popFor === b) hidePop(); else { hidePop(); showPop(b); } return; }
    if (!e.target.closest || !e.target.closest('#pop')) hidePop();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePop(); });
  document.querySelectorAll('aside').forEach(a => a.addEventListener('scroll', hidePop));

  const POSITIVE = ['a', 'b', 'c', 'rollerD', 'load.ratio', 'solver.htol', 'piece.w', 'piece.h'];
  const getP = (path) => path.split('.').reduce((o, k) => o[k], S);
  const setP = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], S)[last] = v; };
  const inputs = {};
  for (const [box, list] of Object.entries(FIELDS)) {
    for (const [path, label, unit, tip] of list) {
      const lab = document.createElement('label'); lab.className = 'f';
      lab.innerHTML = `<span>${label} <span class="u">(${unit})</span></span>`;
      if (tip) lab.firstChild.appendChild(infoButton(tip, path));
      const inp = document.createElement('input'); inp.type = 'number'; inp.step = unit === '°' ? '1' : '0.25';
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value); if (!isFinite(v)) return;
        if (POSITIVE.includes(path) && v <= 0) return;
        if ((path === 'linkW' || path.startsWith('ext.') || path === 'solver.angleTol' || path === 'env.margin') && v < 0) return;
        stopAnim(); beginEdit(); setP(path, v); if (S.barMode) S.pv = 0;
        if ((path === 'piece.w' || path === 'piece.h') && ROUND.includes(S.piece.shape)) S.piece.w = S.piece.h = v;
        update(false);
      });
      inp.addEventListener('blur', endEdit);
      lab.appendChild(inp); $(box).appendChild(lab); inputs[path] = inp;
    }
  }
  // per-link shape rows
  for (const k of LINKS) {
    const row = document.createElement('div'); row.className = 'shaperow';
    row.innerHTML = `<span><span class="swatch" style="background:var(${LINK_COLOR[k]})"></span>${LINK_LABEL[k]}</span>
      <select data-k="${k}"><option value="curve">Smooth curve</option><option value="bent">Sharp bend</option></select>
      <button data-straight="${k}" title="Make this link straight">Straighten</button>`;
    $('shapeRows').appendChild(row);
  }
  $('shapeRows').addEventListener('change', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    snapshot(); S.shapes[k].style = e.target.value; update(false);
  });
  $('shapeRows').addEventListener('click', (e) => {
    const k = e.target.dataset.straight; if (!k) return;
    snapshot(); S.shapes[k].v = 0; S.shapes[k].u = 0.5; update(false);
  });
  $('outlineOn').addEventListener('change', (e) => {
    snapshot(); S.outline.on = e.target.checked;
    if (S.outline.on && S.outline.pts.length < 3) S.outline.pts = L.defaultOutline(S);
    update(false);
  });
  $('outlineReset').onclick = () => { snapshot(); S.outline.pts = L.defaultOutline(S); update(false); };
  $('straightAll').onclick = () => { snapshot(); for (const k of LINKS) { S.shapes[k].v = 0; S.shapes[k].u = 0.5; } update(false); };
  $('armFrom').addEventListener('change', (e) => { snapshot(); S.armFrom = e.target.value; update(false); });
  $('plate').addEventListener('change', (e) => { snapshot(); S.plate = e.target.checked; update(false); });
  $('barMode').addEventListener('change', (e) => {
    snapshot(); S.barMode = e.target.checked;
    if (S.barMode) { // P slides along the B→C line, so the coupler is one straight bar with C partway along it
      S.armFrom = 'C'; S.pv = 0; S.shapes.coupler.v = 0; S.shapes.arm.v = 0;
      if (S.pu < S.b + 1) S.pu = S.b + 6;
    }
    update(false);
  });

  function syncInputs() {
    for (const [path, inp] of Object.entries(inputs)) {
      if (document.activeElement === inp) continue;
      inp.value = Math.round(getP(path) * 100) / 100;
    }
    $('thSlider').value = S.th; $('snap').checked = S.snap;
    for (const sel of $('shapeRows').querySelectorAll('select')) sel.value = S.shapes[sel.dataset.k].style;
    $('armFrom').value = S.armFrom; $('plate').checked = S.plate !== false; $('barMode').checked = !!S.barMode;
    $('prefer').value = S.solver.prefer; $('showSolve').checked = !!S.solver.show; $('bendMode').value = S.solver.bendMode || 'needed';
    // optional settings stay on screen (greyed out when off) so ticking a box never moves the rest of the panel
    const dim = (id, on) => { $(id).classList.toggle('off', !on); for (const c of $(id).querySelectorAll('input, select, button')) c.disabled = !on; };
    $('useAngle').checked = !!S.solver.useAngle; dim('angleFields', !!S.solver.useAngle);
    $('useHandoff').checked = !!S.solver.useHandoff; dim('handoffFields', !!S.solver.useHandoff);
    $('useStowPt').checked = !!S.solver.useStowPt; dim('stowFields', !!S.solver.useStowPt);
    $('pieceShow').checked = !!S.piece.show; $('pieceShape').value = S.piece.shape;
    const ol = L.hasOutline(S); $('outlineOn').checked = ol; dim('outlineTools', ol);
    // Grey things out instead of hiding them, so nothing above the control you clicked moves.
    $('plateMode').value = S.solver.plateMode || 'keep'; $('plateMode').disabled = !ol;
    $('plateHint').style.visibility = ol ? 'hidden' : 'visible'; // keeps its space either way
    for (const row of $('shapeRows').children) {
      const k = row.querySelector('select').dataset.k, off = ol && (k === 'coupler' || k === 'arm');
      row.classList.toggle('off', off); row.title = off ? 'Part of the custom coupler plate' : '';
      for (const c of row.querySelectorAll('select, button')) c.disabled = off;
    }
    $('armFrom').disabled = $('plate').disabled = !!S.barMode; inputs.pv.disabled = !!S.barMode;
  }

  // ---------- canvas / view ----------
  const cv = $('view'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const view = { scale: 10, ox: 0, oy: 0 };
  const toS = (p) => ({ x: view.ox + p.x * view.scale, y: view.oy - p.y * view.scale });
  const toW = (x, y) => ({ x: (x - view.ox) / view.scale, y: (view.oy - y) / view.scale });

  function resize() {
    const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1;
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr;
    draw();
  }
  function fitView() {
    let x0 = -(S.env.frameLen + 2), x1 = S.env.frameFront + S.env.extLimit + 4, y0 = -2, y1 = 24;
    if (R) for (const q of R.poses) for (const p of [q.A, q.B, q.C, q.D, q.P]) {
      x0 = Math.min(x0, p.x - 3); x1 = Math.max(x1, p.x + 3); y1 = Math.max(y1, p.y + 4);
    }
    const s = Math.min(W / (x1 - x0), H / (y1 - y0)) * 0.92;
    view.scale = s; view.ox = W / 2 - s * (x0 + x1) / 2; view.oy = H / 2 + s * (y0 + y1) / 2;
    draw();
  }

  // ---------- update ----------
  function update(fit) {
    curPose = L.solve(S, S.th);
    if (curPose) lastGood = curPose;
    R = L.analyze(S, S.env, S.load);
    syncInputs(); renderChecks(); drawTorque(); saveState(); solveWarning();
    if (fit) fitView(); else draw();
  }

  // ---------- drawing ----------
  function line(a, b, color, w, dash) {
    const p = toS(a), q = toS(b);
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
  }
  function polyline(pts, color, w, dash) {
    if (pts.length < 2) return;
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath();
    pts.forEach((p, i) => { const s = toS(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }
  function rectW(x0, y0, x1, y1, fill, stroke) {
    const a = toS({ x: x0, y: y1 }), b = toS({ x: x1, y: y0 });
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
  }
  function circleW(c, r, fill, stroke, w) {
    const p = toS(c); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(r * view.scale, 1), 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w || 1.5; ctx.stroke(); }
  }
  function text(s, p, color, dx, dy, align) {
    const q = toS(p); ctx.fillStyle = color; ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = align || 'left'; ctx.fillText(s, q.x + (dx || 0), q.y + (dy || 0));
    const w = ctx.measureText(s).width, x = q.x + (dx || 0) - (align === 'right' ? w : align === 'center' ? w / 2 : 0);
    return { x, y: q.y + (dy || 0) - 12, w, h: 16 };
  }
  // Limit labels on the drawing that can be double-clicked to edit their value.
  let labelBoxes = [];
  function editText(path, s, p, color, dx, dy, align) {
    const b = text(s, p, color, dx, dy, align);
    labelBoxes.push(Object.assign(b, { path }));
  }
  const labelAt = (x, y) => labelBoxes.find(b => x >= b.x - 3 && x <= b.x + b.w + 3 && y >= b.y - 3 && y <= b.y + b.h + 3);
  function drawGrid() {
    const tl = toW(0, 0), br = toW(W, H);
    const minor = view.scale > 6 ? 1 : 6;
    for (let x = Math.floor(tl.x / minor) * minor; x <= br.x; x += minor)
      line({ x, y: br.y }, { x, y: tl.y }, Math.round(x) % 12 === 0 ? css('--grid2') : css('--grid'), 1);
    for (let y = Math.floor(br.y / minor) * minor; y <= tl.y; y += minor)
      line({ x: tl.x, y }, { x: br.x, y }, Math.round(y) % 12 === 0 ? css('--grid2') : css('--grid'), 1);
  }

  // A link body: translucent band at true width + solid centerline
  function drawLink(pts, color, solid) {
    if (!pts) return;
    const w = Math.max(4, S.linkW * view.scale);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha *= 0.35; polyline(pts, color, w); ctx.globalAlpha /= 0.35;
    polyline(pts, color, solid);
    ctx.lineCap = 'butt';
  }

  function drawPose(q, alpha, labels, tint) {
    ctx.globalAlpha = alpha;
    const r = S.rollerD / 2, sh = L.linkShapes(S, q);
    const col = (k) => tint || css(LINK_COLOR[k]);
    if (sh.close) { // coupler plate fill
      const poly = [...sh.coupler];
      if (S.armFrom === 'B') poly.push(q.P, ...sh.arm.slice().reverse());
      else poly.push(...sh.arm.slice(1));
      ctx.fillStyle = tint ? 'rgba(220,38,38,.12)' : css('--accent-soft'); ctx.beginPath();
      poly.forEach((p, i) => { const s = toS(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.closePath(); ctx.fill();
      drawLink(sh.close, col('coupler'), 1.5);
    }
    if (sh.outline) { // custom coupler plate
      ctx.fillStyle = tint ? 'rgba(220,38,38,.12)' : css('--accent-soft'); ctx.beginPath();
      sh.outline.forEach((p, i) => { const s = toS(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.closePath(); ctx.fill(); polyline(sh.outline, col('coupler'), 2);
      ctx.globalAlpha *= 0.5; polyline([q.B, q.C], col('coupler'), 1, [3, 3]); ctx.globalAlpha /= 0.5;
    }
    if (sh.inputBack) drawLink(sh.inputBack, col('input'), 3);
    if (sh.followerBack) drawLink(sh.followerBack, col('follower'), 3);
    if (sh.inputExt) drawLink(sh.inputExt, col('input'), 3);
    if (sh.followerExt) drawLink(sh.followerExt, col('follower'), 3);
    if (sh.couplerExt) drawLink(sh.couplerExt, col('coupler'), 3);
    drawLink(sh.arm, col('arm'), 2.5);
    drawLink(sh.input, col('input'), 3);
    drawLink(sh.follower, col('follower'), 3);
    drawLink(sh.coupler, col('coupler'), 3);
    circleW(q.P, r, tint ? null : css('--accent-soft'), col('coupler'), 2);
    if (labels) {
      // bend handles (diamonds)
      for (const k of activeLinks()) {
        const [p0, p1] = L.linkEnds(S, q, k), M = toS(L.bendPoint(p0, p1, S.shapes[k]));
        ctx.save(); ctx.translate(M.x, M.y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = css('--panel'); ctx.strokeStyle = css(LINK_COLOR[k]); ctx.lineWidth = 2;
        ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
      }
      if (sh.outline) for (const v of sh.outline.slice(0, -1)) { // plate corner dots
        const s = toS(v); ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = css('--panel'); ctx.fill(); ctx.strokeStyle = css('--coupler'); ctx.lineWidth = 2; ctx.stroke();
      }
      drawJoints(q);
    }
    ctx.globalAlpha = 1;
  }
  // Links that have their own bend handle (with a custom plate, the coupler and roller arm are part of the plate).
  const activeLinks = () => L.hasOutline(S) ? ['input', 'follower'] : LINKS;
  function drawJoints(q) {
    for (const [k, p, col] of [['A', q.A, '--ground'], ['D', q.D, '--ground'], ['B', q.B, '--input'], ['C', q.C, '--follower'], ['P', q.P, '--coupler']]) {
      if (!p) continue;
      const s = toS(p);
      ctx.beginPath(); ctx.arc(s.x, s.y, k === 'A' || k === 'D' ? 7 : 6, 0, Math.PI * 2);
      ctx.fillStyle = css('--panel'); ctx.fill(); ctx.strokeStyle = css(col); ctx.lineWidth = 2.5; ctx.stroke();
      text(k, p, css('--ink'), 9, -8);
    }
    for (const g of [q.A, q.D]) { // ground hatching
      const s = toS(g); ctx.strokeStyle = css('--ground'); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(s.x - 9, s.y + 11); ctx.lineTo(s.x + 9, s.y + 11); ctx.stroke();
      for (let i = -9; i < 9; i += 4) { ctx.beginPath(); ctx.moveTo(s.x + i, s.y + 15); ctx.lineTo(s.x + i + 4, s.y + 11); ctx.stroke(); }
    }
  }

  function draw() {
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawGrid();
    const E = S.env, ff = E.frameFront;
    const tl = toW(0, 0), br = toW(W, H);
    rectW(tl.x, br.y, br.x, 0, css('--grid2'));
    line({ x: tl.x, y: 0 }, { x: br.x, y: 0 }, css('--frame'), 2);
    rectW(ff - E.frameLen, 1, ff, 3, css('--grid2'), css('--frame'));
    circleW({ x: ff - 4, y: 2 }, 2, css('--panel'), css('--frame'));
    circleW({ x: ff - E.frameLen + 4, y: 2 }, 2, css('--panel'), css('--frame'));
    rectW(ff, E.bumperBottom, ff + E.bumperDepth, E.bumperTop, css('--bumper-soft'), css('--bumper'));
    rectW(ff - E.frameLen - E.bumperDepth, E.bumperBottom, ff - E.frameLen, E.bumperTop, css('--bumper-soft'), css('--bumper'));
    line({ x: ff, y: br.y }, { x: ff, y: tl.y }, css('--frame'), 1.5, [6, 4]);
    text('frame perimeter', { x: ff, y: tl.y }, css('--muted'), -4, 16, 'right');
    line({ x: ff + E.extLimit, y: br.y }, { x: ff + E.extLimit, y: tl.y }, css('--limit'), 1.5, [6, 4]);
    labelBoxes = [];
    editText('env.extLimit', `extension limit (${E.extLimit}")`, { x: ff + E.extLimit, y: tl.y }, css('--limit'), 4, 16);
    line({ x: tl.x, y: E.heightLimit }, { x: br.x, y: E.heightLimit }, css('--limit'), 1.5, [6, 4]);
    editText('env.heightLimit', `height limit (${E.heightLimit}")`, { x: tl.x, y: E.heightLimit }, css('--limit'), 8, -5);
    const mg = E.margin || 0;
    if (mg > 0) { // safety-margin lines just inside the limits
      ctx.globalAlpha = 0.5;
      line({ x: ff + E.extLimit - mg, y: br.y }, { x: ff + E.extLimit - mg, y: tl.y }, css('--limit'), 1, [2, 4]);
      line({ x: tl.x, y: E.heightLimit - mg }, { x: br.x, y: E.heightLimit - mg }, css('--limit'), 1, [2, 4]);
      ctx.globalAlpha = 0.8;
      editText('env.margin', `safety margin (${mg}")`, { x: ff + E.extLimit - mg, y: tl.y }, css('--limit'), -4, 32, 'right');
      editText('env.margin', `safety margin (${mg}")`, { x: tl.x, y: E.heightLimit - mg }, css('--limit'), 8, 15);
      ctx.globalAlpha = 1;
    }

    if (S.piece.show) drawPiece();
    if (S.solver.show) drawSolveOverlay();
    ctx.globalAlpha = 0.35;
    for (const pl of L.couplerCurve(S, 1)) polyline(pl, css('--coupler'), 1, [3, 3]);
    ctx.globalAlpha = 1;
    if (R && R.poses.length > 1) polyline(R.poses.map(q => q.P), css('--coupler'), 2.5);

    if (R && R.poses.length) {
      drawPose(R.poses[0], 0.2, false);
      if (R.complete) drawPose(R.poses[R.poses.length - 1], 0.2, false);
    }
    if (curPose) drawPose(curPose, 1, true);
    else if (lastGood) {
      // Links can't connect: show the last working shape in red, plus the real pivots so they can still be dragged
      drawPose(lastGood, 0.55, false, css('--fail'));
      drawJoints({ A: S.A, D: S.D });
    } else drawJoints({ A: S.A, D: S.D });
    renderHud();
  }

  function drawSolveOverlay() {
    const Z = S.solver, g = css('--pass');
    const x0 = Math.min(Z.zx0, Z.zx1), x1 = Math.max(Z.zx0, Z.zx1), y0 = Math.min(Z.zy0, Z.zy1), y1 = Math.max(Z.zy0, Z.zy1);
    const a = toS({ x: x0, y: y1 }), b = toS({ x: x1, y: y0 });
    ctx.globalAlpha = 0.08; ctx.fillStyle = g; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.globalAlpha = 1;
    ctx.strokeStyle = g; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.setLineDash([]);
    text('pivot zone', { x: x0, y: y1 }, g, 2, -5);
    for (const c of [{ x: Z.zx0, y: Z.zy0 }, { x: Z.zx1, y: Z.zy1 }]) { const s = toS(c); ctx.fillStyle = g; ctx.fillRect(s.x - 4, s.y - 4, 8, 8); }
    const T = { x: Z.tx, y: Z.ty }, s = toS(T), rr = Math.max(6, S.rollerD / 2 * view.scale);
    ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(s.x - rr - 5, s.y); ctx.lineTo(s.x + rr + 5, s.y); ctx.moveTo(s.x, s.y - rr - 5); ctx.lineTo(s.x, s.y + rr + 5); ctx.stroke();
    text('target', T, g, rr + 4, -rr);
    if (Z.useAngle) {
      const L0 = 70 / view.scale, tail = angleTail();
      for (const d of [-Z.angleTol, Z.angleTol]) { // tolerance wedge
        const a = (Z.angle + d) * L.RAD;
        ctx.globalAlpha = 0.35; line(T, { x: T.x - L0 * Math.cos(a), y: T.y - L0 * Math.sin(a) }, g, 1, [2, 3]); ctx.globalAlpha = 1;
      }
      line(tail, T, g, 2.5);
      const ts = toS(tail), tp = toS(T), ang = Math.atan2(tp.y - ts.y, tp.x - ts.x);
      ctx.fillStyle = g; ctx.beginPath(); // arrowhead at the roller end
      ctx.moveTo(tp.x - (rr + 1) * Math.cos(ang), tp.y - (rr + 1) * Math.sin(ang));
      ctx.lineTo(tp.x - (rr + 11) * Math.cos(ang - 0.35), tp.y - (rr + 11) * Math.sin(ang - 0.35));
      ctx.lineTo(tp.x - (rr + 11) * Math.cos(ang + 0.35), tp.y - (rr + 11) * Math.sin(ang + 0.35)); ctx.fill();
      ctx.beginPath(); ctx.arc(ts.x, ts.y, 6, 0, Math.PI * 2); ctx.fillStyle = css('--panel'); ctx.fill(); ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.stroke();
      text(`${Math.round(Z.angle)}° ± ${Z.angleTol}°`, tail, g, 9, 4);
    }
    if (Z.useHandoff) {
      const H = { x: Z.hx, y: Z.hy }, hs = toS(H), am = css('--limit'), hr = Math.max(5, Z.htol * view.scale);
      ctx.globalAlpha = 0.12; ctx.fillStyle = am; ctx.beginPath(); ctx.arc(hs.x, hs.y, hr, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = am; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(hs.x, hs.y, hr, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(hs.x - 6, hs.y); ctx.lineTo(hs.x + 6, hs.y); ctx.moveTo(hs.x, hs.y - 6); ctx.lineTo(hs.x, hs.y + 6); ctx.stroke();
      text('handoff', H, am, hr + 4, -4);
    }
    if (Z.useStowPt) { // stowed point: purple square
      const SP = { x: Z.sx, y: Z.sy }, ss = toS(SP), pc = css('--stow');
      ctx.strokeStyle = pc; ctx.lineWidth = 2; ctx.strokeRect(ss.x - 8, ss.y - 8, 16, 16);
      ctx.beginPath(); ctx.moveTo(ss.x - 5, ss.y); ctx.lineTo(ss.x + 5, ss.y); ctx.moveTo(ss.x, ss.y - 5); ctx.lineTo(ss.x, ss.y + 5); ctx.stroke();
      text('stowed', SP, pc, 12, -6);
    }
  }
  // ---------- game piece ----------
  const ROUND = ['ball', 'ring', 'hex'];
  const pieceCorner = () => ({ x: S.piece.x + S.piece.w / 2, y: S.piece.y + S.piece.h / 2 });
  function drawPiece() {
    const G = S.piece, c = toS({ x: G.x, y: G.y }), w = G.w * view.scale, h = G.h * view.scale, col = css('--piece');
    ctx.save(); ctx.beginPath();
    if (G.shape === 'ball' || G.shape === 'ring') {
      ctx.ellipse(c.x, c.y, w / 2, h / 2, 0, 0, Math.PI * 2);
      if (G.shape === 'ring') { ctx.moveTo(c.x + w * 0.28, c.y); ctx.ellipse(c.x, c.y, w * 0.28, h * 0.28, 0, 0, Math.PI * 2, true); }
    } else if (G.shape === 'cone') {
      ctx.moveTo(c.x - w / 2, c.y + h / 2); ctx.lineTo(c.x + w / 2, c.y + h / 2); ctx.lineTo(c.x + w * 0.08, c.y - h / 2); ctx.lineTo(c.x - w * 0.08, c.y - h / 2); ctx.closePath();
    } else if (G.shape === 'hex') {
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; ctx.lineTo(c.x + w / 2 * Math.cos(a), c.y + h / 2 * Math.sin(a)); } ctx.closePath();
    } else ctx.rect(c.x - w / 2, c.y - h / 2, w, h);
    ctx.globalAlpha = 0.3; ctx.fillStyle = col; ctx.fill('evenodd'); ctx.globalAlpha = 1;
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    // resize grip at the top-right corner
    const k = toS(pieceCorner()); ctx.fillStyle = css('--panel'); ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.fillRect(k.x - 4, k.y - 4, 8, 8); ctx.strokeRect(k.x - 4, k.y - 4, 8, 8);
    text('game piece', { x: G.x, y: G.y + G.h / 2 }, col, 0, -6, 'center');
  }
  // Where the intake-angle handle sits: a fixed screen distance behind the target, along the arm direction.
  function angleTail() {
    const Z = S.solver, a = Z.angle * L.RAD, L0 = 70 / view.scale;
    return { x: Z.tx - L0 * Math.cos(a), y: Z.ty - L0 * Math.sin(a) };
  }

  function renderHud() {
    const err = $('err');
    if (!curPose) {
      $('hud').innerHTML = `θ <b>${f1(S.th)}°</b>`;
      err.style.display = 'block';
      err.textContent = "Links can't connect — red shows the last working shape. Undo (Ctrl+Z) or adjust a length.";
      return;
    }
    err.style.display = 'none';
    const q = curPose, muQ = Math.min(q.mu, 180 - q.mu);
    const col = muQ >= 40 ? '--pass' : muQ >= 25 ? '--warn' : '--fail';
    $('hud').innerHTML = `θ <b>${f1(S.th)}°</b> · transmission <b style="color:var(${col})">${f1(q.mu)}°</b> · ` +
      `roller at (${f1(q.P.x)}, ${f1(q.P.y)})" · reach past frame <b>${f1(q.P.x + S.rollerD / 2 - S.env.frameFront)}"</b>`;
  }

  // ---------- checks ----------
  function renderChecks() {
    const E = S.env, out = [];
    const add = (s, t, d) => out.push({ s, t, d });
    const fmtTh = (th) => `${f1(th)}°`;
    if (!R.complete) add('fail', 'Linkage locks up', R.poses.length
      ? `The links can't connect past θ = ${fmtTh(R.lockAt)}. Change link lengths, or the stowed/deployed angles.`
      : `The links can't connect at the stowed angle (θ = ${fmtTh(S.thStow)}).`);
    if (R.poses.length) {
      const over = R.stowMaxX - E.frameFront;
      add(over <= 0 ? 'pass' : 'fail', 'Stowed inside frame perimeter',
        over <= 0 ? `${f1(-over)}" of room inside the frame.` : `Sticks out ${f1(over)}" past the frame perimeter when stowed.`);
      const reach = R.maxX - E.frameFront;
      const mg = E.margin || 0, lim = (v, max) => v > max ? 'fail' : v > max - mg ? 'warn' : 'pass';
      const inMargin = (v, max) => v <= max && v > max - mg ? ` Inside the limit, but within your ${mg}" safety margin.` : '';
      add(lim(reach, E.extLimit), 'Extension limit',
        `Furthest reach is ${f1(reach)}" past the frame perimeter (limit ${E.extLimit}").${inMargin(reach, E.extLimit)}`);
      add(lim(R.maxY, E.heightLimit), 'Height limit', `Highest point is ${f1(R.maxY)}" (limit ${E.heightLimit}").${inMargin(R.maxY, E.heightLimit)}`);
      add(R.bumperHitAt === null ? 'pass' : 'fail', 'Clears the bumper',
        R.bumperHitAt === null ? 'Links and roller miss the bumper through the whole motion.' : `Hits the bumper at θ = ${fmtTh(R.bumperHitAt)}. Try bending a link around it.`);
      if (R.railHitAt !== null) add('fail', 'Hits the frame rail', `A link or the roller passes through the drive frame rail (grey bar) at θ = ${fmtTh(R.railHitAt)}.`);
      if (R.floorHitAt !== null) add('fail', 'Links hit the floor', `A link goes below the carpet at θ = ${fmtTh(R.floorHitAt)}.`);
      if (R.complete) {
        const g = R.deployRollerGap;
        if (g >= -0.5 && g <= 0.5) add('pass', 'Roller reaches the carpet', g < 0 ? `Compresses ${f1(-g)}" into the floor when deployed.` : `${f1(g)}" above the carpet when deployed.`);
        else if (g > 0.5) add('warn', 'Roller above the carpet', `${f1(g)}" gap when deployed. Fine for some game pieces, too high for others.`);
        else add('warn', 'Roller pushes into the floor', `${f1(-g)}" of interference when deployed. Real hardware will stall or bend.`);
      }
      const m = R.minMuQ;
      add(m >= 40 ? 'pass' : m >= 25 ? 'warn' : 'fail', 'Transmission angle',
        `Worst case ${f1(m)}° from straight (at θ = ${fmtTh(R.minMuTh)}). Keep this above ~40° so the linkage doesn't bind.`);
    }
    if (S.solver.useAngle) {
      const dq = L.solve(S, S.thDeploy);
      if (dq) {
        const act = L.armAngle(S, dq), off = wrap(act - S.solver.angle);
        add(Math.abs(off) <= S.solver.angleTol ? 'pass' : 'warn', 'Deployed intake angle',
          `Roller arm points ${f1(act)}° when deployed (asked for ${S.solver.angle}° ± ${S.solver.angleTol}°).`);
      }
    }
    if (S.solver.useStowPt && R.poses.length) {
      const d = L.dist(R.poses[0].P, { x: S.solver.sx, y: S.solver.sy });
      add(d <= 0.5 ? 'pass' : 'warn', 'Stows at the stowed point', `When stowed, the roller is ${f1(d)}" from the stowed point.`);
    }
    if (S.solver.useHandoff && R.poses.length) {
      const hd = L.pathDistance(R.poses, { x: S.solver.hx, y: S.solver.hy });
      add(hd.d <= S.solver.htol ? 'pass' : 'fail', 'Passes the handoff point',
        `Roller comes within ${f1(hd.d)}" of the handoff point (at θ = ${f1(hd.th)}°; allowed ${S.solver.htol}").`);
    }
    if (R.poses.length) add('info', 'Stowed size',
      `${f1(R.stowDepth)}" deep (front to back) × ${f1(R.stowMaxY)}" tall. Input and follower lean ${Math.round(R.stowTilt)}° from vertical on average.`);
    const g = R.grashof;
    const gText = {
      'crank-rocker': 'The input link can spin all the way around.',
      'double-crank': 'Both the input and follower can spin all the way around.',
      'double-rocker': 'Only the coupler can spin fully; input and follower swing back and forth.',
      'rocker-crank': 'The follower can spin fully; the input only swings.',
      'triple-rocker': 'No link can spin all the way around (non-Grashof). The input has hard limits where it locks.',
      'change-point': 's + l = p + q exactly: the linkage can flip between assembly modes. Avoid this.',
    }[g.type];
    add(g.type === 'change-point' ? 'warn' : 'info', `Grashof: ${g.type}`, `${gText} (s + l = ${f1(g.sl)}", p + q = ${f1(g.pq)}")`);
    if (R.torque.length) {
      const nm = R.maxTorque * 0.112985;
      add('info', 'Peak holding torque', `${f1(R.maxTorque)} in·lb (${nm.toFixed(2)} N·m) at the input pivot; ${(nm / S.load.ratio).toFixed(3)} N·m at the motor with ${S.load.ratio}:1.`);
    }
    const icon = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
    $('checks').innerHTML = out.map(c => `<li class="${c.s}"><span class="ic">${icon[c.s]}</span><div><div class="t">${c.t}</div><div class="d">${c.d}</div></div></li>`).join('');
  }

  // ---------- torque chart ----------
  const tc = $('torque'), tctx = tc.getContext('2d');
  function drawTorque() {
    const r = tc.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    tc.width = r.width * d; tc.height = r.height * d; tctx.setTransform(d, 0, 0, d, 0, 0);
    const w = r.width, h = r.height, pad = { l: 38, r: 8, t: 10, b: 22 };
    tctx.clearRect(0, 0, w, h);
    const T = R ? R.torque : [];
    if (T.length < 2) { $('torqueNote').textContent = ''; return; }
    const th0 = S.thStow, th1 = S.thDeploy;
    const mx = Math.max(1, ...T.map(t => Math.abs(t.inlb)));
    const X = (th) => pad.l + (w - pad.l - pad.r) * (th - th0) / ((th1 - th0) || 1);
    const Y = (v) => pad.t + (h - pad.t - pad.b) * (1 - (v + mx) / (2 * mx));
    tctx.strokeStyle = css('--line'); tctx.lineWidth = 1;
    tctx.beginPath(); tctx.moveTo(pad.l, Y(0)); tctx.lineTo(w - pad.r, Y(0)); tctx.stroke();
    tctx.fillStyle = css('--muted'); tctx.font = '10px system-ui'; tctx.textAlign = 'right';
    tctx.fillText(`+${Math.round(mx)}`, pad.l - 4, pad.t + 8); tctx.fillText(`-${Math.round(mx)}`, pad.l - 4, h - pad.b);
    tctx.fillText('0', pad.l - 4, Y(0) + 3);
    tctx.textAlign = 'left'; tctx.fillText('stowed', pad.l, h - 6);
    tctx.textAlign = 'right'; tctx.fillText('deployed', w - pad.r, h - 6);
    tctx.strokeStyle = css('--input'); tctx.lineWidth = 2; tctx.beginPath();
    T.forEach((t, i) => i ? tctx.lineTo(X(t.th), Y(t.inlb)) : tctx.moveTo(X(t.th), Y(t.inlb))); tctx.stroke();
    const lo = Math.min(th0, th1), hi = Math.max(th0, th1);
    if (S.th >= lo && S.th <= hi) {
      tctx.strokeStyle = css('--accent'); tctx.setLineDash([3, 3]); tctx.beginPath();
      tctx.moveTo(X(S.th), pad.t); tctx.lineTo(X(S.th), h - pad.b); tctx.stroke(); tctx.setLineDash([]);
    }
    $('torqueNote').textContent = 'in·lb, intake weight only. Positive = motor pushes toward larger θ.';
  }

  // ---------- interaction ----------
  let drag = null;
  const snapV = (v) => S.snap ? Math.round(v * 4) / 4 : Math.round(v * 100) / 100;
  const angTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x) / L.RAD;
  // Rotate the meaning of all input angles together so stowed/deployed keep the same swing.
  function shiftTh(d) {
    S.th += d; S.thStow += d; S.thDeploy += d;
    if (S.th > 180 || S.th < -180) { const k = S.th > 180 ? -360 : 360; S.th += k; S.thStow += k; S.thDeploy += k; }
  }
  function handles() {
    const h = [{ k: 'A', p: S.A }, { k: 'D', p: S.D }];
    if (S.solver.show) h.push({ k: 'T', p: { x: S.solver.tx, y: S.solver.ty } },
      { k: 'Z0', p: { x: S.solver.zx0, y: S.solver.zy0 } }, { k: 'Z1', p: { x: S.solver.zx1, y: S.solver.zy1 } });
    if (S.solver.show && S.solver.useAngle) h.push({ k: 'TA', p: angleTail() });
    if (S.solver.show && S.solver.useHandoff) h.push({ k: 'H', p: { x: S.solver.hx, y: S.solver.hy } });
    if (S.solver.show && S.solver.useStowPt) h.push({ k: 'SP', p: { x: S.solver.sx, y: S.solver.sy } });
    if (S.piece.show) h.push({ k: 'GR', p: pieceCorner() }, { k: 'GP', p: { x: S.piece.x, y: S.piece.y } });
    if (curPose) {
      h.push({ k: 'B', p: curPose.B }, { k: 'C', p: curPose.C }, { k: 'P', p: curPose.P });
      for (const k of activeLinks()) { const [p0, p1] = L.linkEnds(S, curPose, k); h.push({ k: 'm:' + k, p: L.bendPoint(p0, p1, S.shapes[k]) }); }
      if (L.hasOutline(S)) S.outline.pts.forEach((o, i) => h.push({ k: 'o:' + i, p: L.couplerToWorld(curPose, o.u, o.v) }));
    }
    return h;
  }
  function hit(mx, my) {
    let best = null, bd = 12;
    for (const h of handles()) { // joints win ties over bend handles (listed first)
      const s = toS(h.p), d = Math.hypot(s.x - mx, s.y - my);
      if (d < bd - (h.k.startsWith('m:') ? 2 : 0)) { bd = d; best = h.k; }
    }
    return best;
  }
  const evPos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', (e) => {
    const m = evPos(e); const k = hit(m.x, m.y);
    stopAnim(); cv.setPointerCapture(e.pointerId);
    if (k) snapshot();
    drag = k ? { k } : { pan: true, x: m.x, y: m.y, ox: view.ox, oy: view.oy };
  });
  cv.addEventListener('pointermove', (e) => {
    const m = evPos(e);
    if (!drag) { cv.style.cursor = hit(m.x, m.y) ? 'grab' : labelAt(m.x, m.y) ? 'text' : 'default'; return; }
    if (drag.pan) { view.ox = drag.ox + m.x - drag.x; view.oy = drag.oy + m.y - drag.y; draw(); return; }
    cv.style.cursor = 'grabbing';
    const w = toW(m.x, m.y), p = { x: snapV(w.x), y: snapV(w.y) };
    const q = curPose;
    // Every drag below keeps the joints that aren't being dragged where they are, and
    // changes link lengths to match — so the linkage always stays connected.
    if (drag.k === 'T') { S.solver.tx = p.x; S.solver.ty = p.y; }
    else if (drag.k === 'TA') { S.solver.angle = Math.round(Math.atan2(S.solver.ty - w.y, S.solver.tx - w.x) / L.RAD); }
    else if (drag.k === 'H') { S.solver.hx = p.x; S.solver.hy = p.y; }
    else if (drag.k === 'SP') { S.solver.sx = p.x; S.solver.sy = p.y; }
    else if (drag.k === 'GP') { S.piece.x = p.x; S.piece.y = p.y; }
    else if (drag.k === 'GR') { // resize from the top-right corner, keeping the bottom-left corner where it is
      const G = S.piece, x0 = G.x - G.w / 2, y0 = G.y - G.h / 2;
      let w = Math.max(0.5, p.x - x0), h = Math.max(0.5, p.y - y0);
      if (ROUND.includes(G.shape)) w = h = Math.max(w, h);
      G.w = w; G.h = h; G.x = x0 + w / 2; G.y = y0 + h / 2;
    }
    else if (drag.k === 'Z0') { S.solver.zx0 = p.x; S.solver.zy0 = p.y; }
    else if (drag.k === 'Z1') { S.solver.zx1 = p.x; S.solver.zy1 = p.y; }
    else if (drag.k === 'A') {
      if (q) {
        const a = L.dist(p, q.B); if (a < 0.25) return;
        shiftTh(wrap(angTo(p, q.B) - S.th)); S.A = p; S.a = a;
      } else S.A = p;
    } else if (drag.k === 'D') {
      if (q) {
        const c = L.dist(p, q.C); if (c < 0.25) return;
        S.D = p; S.c = c; S.branch = L.branchOf(p, q.B, q.C);
      } else S.D = p;
    } else if (drag.k.startsWith('o:') && q) { // plate corner
      const cc = L.couplerCoords(q.B, q.C, p); S.outline.pts[+drag.k.slice(2)] = { u: cc.pu, v: cc.pv };
    } else if (drag.k === 'B' && q) {
      const keep = plateWorld(q);
      const a = L.dist(S.A, p), b = L.dist(p, q.C); if (a < 0.25 || b < 0.25) return;
      const cc = L.couplerCoords(p, q.C, q.P); // roller stays put
      S.a = a; S.b = b; S.branch = L.branchOf(S.D, p, q.C); S.pu = cc.pu; S.pv = S.barMode ? 0 : cc.pv;
      shiftTh(wrap(angTo(S.A, p) - S.th));
      replate(keep, p, q.C);
    } else if (drag.k === 'C' && q) {
      const b = L.dist(q.B, p), c = L.dist(S.D, p); if (b < 0.25 || c < 0.25) return;
      const keep = plateWorld(q);
      S.b = b; S.c = c; S.branch = L.branchOf(S.D, q.B, p);
      const cc = L.couplerCoords(q.B, p, q.P); S.pu = cc.pu; S.pv = S.barMode ? 0 : cc.pv;
      replate(keep, q.B, p);
    } else if (drag.k === 'P' && q) {
      const cc = L.couplerCoords(q.B, q.C, p); S.pu = snapV(cc.pu); S.pv = S.barMode ? 0 : snapV(cc.pv);
    } else if (drag.k.startsWith('m:') && q) {
      const k = drag.k.slice(2), [p0, p1] = L.linkEnds(S, q, k), loc = L.bendLocal(p0, p1, w);
      S.shapes[k].u = Math.max(0.1, Math.min(0.9, loc.u)); S.shapes[k].v = snapV(loc.v);
    }
    update(false);
  });
  // Keep a custom plate where it is in the world while a joint moves across it.
  const plateWorld = (q) => L.hasOutline(S) ? S.outline.pts.map(o => L.couplerToWorld(q, o.u, o.v)) : null;
  function replate(world, B, C) {
    if (!world) return;
    S.outline.pts = world.map(w => { const cc = L.couplerCoords(B, C, w); return { u: cc.pu, v: cc.pv }; });
  }
  const endDrag = () => { drag = null; cv.style.cursor = 'default'; };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('dblclick', (e) => {
    const m = evPos(e), k = hit(m.x, m.y);
    if (k && k.startsWith('m:')) { snapshot(); S.shapes[k.slice(2)].v = 0; S.shapes[k.slice(2)].u = 0.5; update(false); return; }
    if (k && k.startsWith('o:')) { // remove a plate corner (a plate needs at least 3)
      if (S.outline.pts.length <= 3) return toast('A plate needs at least 3 corners');
      snapshot(); S.outline.pts.splice(+k.slice(2), 1); update(false); return;
    }
    if (!k && L.hasOutline(S) && curPose) { // double-click near a plate edge: add a corner there
      const pts = S.outline.pts.map(o => toS(L.couplerToWorld(curPose, o.u, o.v)));
      let best = -1, bd = 8;
      for (let i = 0; i < pts.length; i++) { const d = L.segDist(pts[i], pts[(i + 1) % pts.length], m); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) {
        const w = toW(m.x, m.y), cc = L.couplerCoords(curPose.B, curPose.C, { x: snapV(w.x), y: snapV(w.y) });
        snapshot(); S.outline.pts.splice(best + 1, 0, { u: cc.pu, v: cc.pv }); update(false); return;
      }
    }
    if (!k) { const b = labelAt(m.x, m.y); if (b) openLabelEditor(b); }
  });
  // Inline editor that pops up over a double-clicked limit label. Enter or clicking away saves, Esc cancels.
  const LABEL_NAMES = { 'env.extLimit': 'Max extension', 'env.heightLimit': 'Max height', 'env.margin': 'Safety margin' };
  function openLabelEditor(b) {
    const old = document.getElementById('labelEdit'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'labelEdit';
    box.style.left = Math.max(4, Math.min(W - 170, b.x - 4)) + 'px'; box.style.top = Math.max(4, b.y - 6) + 'px';
    box.innerHTML = `<span>${LABEL_NAMES[b.path]}</span><input type="number" step="0.25"><span>in</span>`;
    const inp = box.querySelector('input'); inp.value = getP(b.path);
    cv.parentElement.appendChild(box); inp.focus(); inp.select();
    let done = false;
    const close = (save) => {
      if (done) return; done = true;
      const v = parseFloat(inp.value);
      if (save && isFinite(v) && (b.path === 'env.margin' ? v >= 0 : v > 0) && v !== getP(b.path)) {
        snapshot(); setP(b.path, v); update(false);
      }
      box.remove();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(true); else if (e.key === 'Escape') close(false); e.stopPropagation(); });
    inp.addEventListener('blur', () => close(true));
  }
  cv.addEventListener('wheel', (e) => {
    e.preventDefault(); const m = evPos(e), w = toW(m.x, m.y);
    view.scale *= Math.exp(-e.deltaY * 0.0015); view.scale = Math.max(2, Math.min(80, view.scale));
    view.ox = m.x - w.x * view.scale; view.oy = m.y + w.y * view.scale; draw();
  }, { passive: false });

  // Slider: stop at the angle where the links stop connecting instead of breaking.
  function reachable(target) {
    if (L.solve(S, target) || !L.solve(S, S.th)) return target;
    let lo = S.th, hi = target;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (L.solve(S, mid)) lo = mid; else hi = mid; }
    return Math.round(lo * 10) / 10;
  }
  $('thSlider').addEventListener('input', (e) => {
    stopAnim(); const t = reachable(parseFloat(e.target.value));
    S.th = t; update(false);
  });
  $('snap').addEventListener('change', (e) => { S.snap = e.target.checked; saveState(); });
  $('setStow').onclick = () => { if (!curPose) return toast("Can't set: links don't connect here"); snapshot(); S.thStow = S.th; update(false); toast('Stowed angle set'); };
  $('setDeploy').onclick = () => { if (!curPose) return toast("Can't set: links don't connect here"); snapshot(); S.thDeploy = S.th; update(false); toast('Deployed angle set'); };
  $('goStow').onclick = () => { stopAnim(); S.th = S.thStow; update(false); };
  $('goDeploy').onclick = () => { stopAnim(); S.th = S.thDeploy; update(false); };
  $('flip').onclick = () => { snapshot(); S.branch = -S.branch; update(false); };
  $('undo').onclick = undo; $('redo').onclick = redo;
  $('fit').onclick = () => fitView();
  $('reset').onclick = () => { stopAnim(); snapshot(); S = clone(EXAMPLE); update(true); };
  $('animate').onclick = () => { if (anim) stopAnim(); else startAnim(); };
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); endEdit(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); endEdit(); redo(); }
  });

  function startAnim() {
    const t0 = performance.now(), period = 2400;
    $('animate').textContent = '■ Stop';
    const step = (now) => {
      const u = ((now - t0) % period) / period, s = 0.5 - 0.5 * Math.cos(u * 2 * Math.PI);
      S.th = S.thStow + (S.thDeploy - S.thStow) * s;
      curPose = L.solve(S, S.th); if (curPose) lastGood = curPose;
      $('thSlider').value = S.th; draw(); drawTorque();
      anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function stopAnim() {
    if (!anim) return; cancelAnimationFrame(anim); anim = null; $('animate').textContent = '▶ Animate';
    S.th = Math.round(S.th * 10) / 10; update(false);
  }

  // ---------- export / persistence ----------
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.opacity = 0, 1400); }
  async function copy(txt, msg) {
    try { await navigator.clipboard.writeText(txt); toast(msg || 'Copied'); }
    catch (_) { window.prompt('Copy this:', txt); }
  }
  $('copyJson').onclick = () => copy(JSON.stringify(S, null, 2), 'Design JSON copied');
  $('copyLink').onclick = () => {
    const url = location.href.split('#')[0] + '#d=' + btoa(unescape(encodeURIComponent(JSON.stringify(S))));
    copy(url, 'Share link copied');
  };
  $('copyCsv').onclick = () => {
    const rows = ['input_deg,coupler_abs_deg,coupler_rel_deg,follower_abs_deg,P_x_in,P_y_in,transmission_deg,hold_torque_inlb'];
    R.poses.forEach((q, i) => {
      const rel = wrap(q.couplerDeg - q.th);
      rows.push([q.th, q.couplerDeg, rel, q.followerDeg, q.P.x, q.P.y, q.mu, R.torque[i].inlb].map(v => v.toFixed(2)).join(','));
    });
    copy(rows.join('\n'), `Copied ${R.poses.length} rows`);
  };
  $('copyPts').onclick = () => {
    const q = L.solve(S, S.thStow) || curPose;
    if (!q) return toast('Linkage not assembled');
    const P = (n, p) => `${n}: (${p.x.toFixed(3)}, ${p.y.toFixed(3)}) in`;
    const lines = [`Stowed pose (θ = ${f1(S.thStow)}°), origin = frame perimeter at floor, +x forward, +y up`,
      P('A input pivot', q.A), P('D follower pivot', q.D), P('B', q.B), P('C', q.C), P('P roller center', q.P),
      `Link lengths (pivot to pivot): A-B ${S.a.toFixed(3)}, B-C ${S.b.toFixed(3)}, D-C ${S.c.toFixed(3)}, A-D ${L.dist(S.A, S.D).toFixed(3)} in`];
    for (const k of LINKS) if (Math.abs(S.shapes[k].v) > 1e-6) {
      const [p0, p1] = L.linkEnds(S, q, k);
      lines.push(P(`${LINK_LABEL[k]} bend point (${S.shapes[k].style === 'bent' ? 'sharp' : '3-point arc'})`, L.bendPoint(p0, p1, S.shapes[k])));
    }
    copy(lines.join('\n'), 'Pivot coordinates copied');
  };

  function saveState() { try { localStorage.setItem('fourbar-intake-v2', JSON.stringify(S)); } catch (_) { /* ignore */ } }
  function loadState() {
    const valid = (o) => o && o.A && o.D && isFinite(o.a) && o.env && o.load;
    const merge = (o) => { const s = Object.assign(clone(EXAMPLE), o); s.shapes = Object.assign(clone(EXAMPLE.shapes), o.shapes || {}); s.ext = Object.assign(clone(EXAMPLE.ext), o.ext || {});
      s.solver = Object.assign(clone(EXAMPLE.solver), o.solver || {});
      s.env = Object.assign(clone(EXAMPLE.env), o.env || {});
      s.piece = Object.assign(clone(EXAMPLE.piece), o.piece || {});
      s.outline = Object.assign(clone(EXAMPLE.outline), o.outline || {});
      if (o.solver && o.solver.bends === false && !o.solver.bendMode) s.solver.bendMode = 'off';
      return s; };
    try {
      const m = location.hash.match(/#d=(.+)/);
      if (m) { const o = JSON.parse(decodeURIComponent(escape(atob(m[1])))); if (valid(o)) return merge(o); }
    } catch (_) { /* ignore */ }
    try { const o = JSON.parse(localStorage.getItem('fourbar-intake-v2')); if (valid(o)) return merge(o); } catch (_) { /* ignore */ }
    return null;
  }

  new ResizeObserver(() => { resize(); drawTorque(); }).observe(cv.parentElement);
  // ---------- collapsible linkage panel ----------
  function setLeft(open) {
    document.querySelector('.app').classList.toggle('left-collapsed', !open);
    if (window.__placeAnimate) window.__placeAnimate();
    try { localStorage.setItem('fourbar-left-open', open ? '1' : '0'); } catch (e) {}
  }
  $('collapseLeft').addEventListener('click', () => setLeft(false));
  // ---------- layout: where the Animate button lives ----------
  function placeAnimate(where) {
    if (!(where in { right: 1, left: 1, canvas: 1 })) where = 'right';
    $('animPlace').value = where;
    try { localStorage.setItem('fourbar-anim-place', where); } catch (e) {}
    // while the left panel is hidden, a left-panel button would vanish, so float it on the drawing instead
    const shown = where === 'left' && document.querySelector('.app').classList.contains('left-collapsed') ? 'canvas' : where;
    $({ right: 'slotRight', left: 'slotLeft', canvas: 'slotCanvas' }[shown]).appendChild($('animate'));
  }
  window.__placeAnimate = () => placeAnimate($('animPlace').value);
  $('animPlace').addEventListener('change', (e) => placeAnimate(e.target.value));
  try { placeAnimate(localStorage.getItem('fourbar-anim-place') || 'right'); } catch (e) { placeAnimate('right'); }
  // remember whether the auto-solve target/zone box is expanded
  try { if (localStorage.getItem('fourbar-solve-group') === '0') $('solveGroup').open = false; } catch (e) {}
  $('solveGroup').addEventListener('toggle', () => { try { localStorage.setItem('fourbar-solve-group', $('solveGroup').open ? '1' : '0'); } catch (e) {} });
  $('expandLeft').addEventListener('click', () => setLeft(true));
  try { if (localStorage.getItem('fourbar-left-open') === '0') setLeft(false); } catch (e) {}
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { draw(); drawTorque(); });
  // ---------- auto-solve ----------
  let solveRun = null, solveList = [];
  $('prefer').addEventListener('change', (e) => { S.solver.prefer = e.target.value; saveState(); });
  $('bendMode').addEventListener('change', (e) => { S.solver.bendMode = e.target.value; saveState(); });
  $('plateMode').addEventListener('change', (e) => { S.solver.plateMode = e.target.value; saveState(); });
  $('useAngle').addEventListener('change', (e) => { snapshot(); S.solver.useAngle = e.target.checked; if (e.target.checked) S.solver.show = true; update(false); });
  $('pieceShow').addEventListener('change', (e) => { snapshot(); S.piece.show = e.target.checked; if (e.target.checked) $('pieceGroup').open = true; update(false); });
  $('pieceShape').addEventListener('change', (e) => {
    snapshot(); const G = S.piece; G.shape = e.target.value; G.show = true;
    if (ROUND.includes(G.shape)) { const bottom = G.y - G.h / 2, d = Math.max(G.w, G.h); G.w = G.h = d; G.y = bottom + d / 2; }
    update(false);
  });
  $('pieceToRoller').onclick = () => { // sit the piece on the carpet just touching the deployed roller
    const q = L.solve(S, S.thDeploy); if (!q) return toast("Current design doesn't reach its deployed angle");
    snapshot(); const G = S.piece; G.show = true; G.y = G.h / 2; G.x = q.P.x + S.rollerD / 2 + G.w / 2;
    update(false);
  };
  $('useStowPt').addEventListener('change', (e) => { snapshot(); S.solver.useStowPt = e.target.checked; if (e.target.checked) S.solver.show = true; update(false); });
  $('useHandoff').addEventListener('change', (e) => { snapshot(); S.solver.useHandoff = e.target.checked; if (e.target.checked) S.solver.show = true; update(false); });
  $('showSolve').addEventListener('change', (e) => { S.solver.show = e.target.checked; saveState(); draw(); });
  $('targetFromDesign').onclick = () => {
    const q = L.solve(S, S.thDeploy); if (!q) return toast("Current design doesn't reach its deployed angle");
    snapshot(); S.solver.tx = Math.round(q.P.x * 100) / 100; S.solver.ty = Math.round(q.P.y * 100) / 100;
    S.solver.show = true; update(false);
  };
  // A quick second click (or a double-click) used to stop the search the moment it started, leaving no results.
  // Ignore Stop for the first moment of a run so that can't happen.
  let solveStarted = 0;
  $('solveBtn').onclick = () => {
    if (!solveRun) return startSolve();
    if (performance.now() - solveStarted < 800) return;
    finishSolve(false, true);
  };
  const SOLVE_LIMIT = 40000, KEEP = 8, MAX_ROUNDS = 3;
  // Each search is random, so tight settings can come up empty by chance. Rather than giving up, keep
  // searching (up to MAX_ROUNDS x 40,000 tries) until something is found.
  let solveRound = { n: 1, prevTried: 0 };
  // Web Workers need the page served over http(s); opened straight from disk we fall back to the main thread.
  let workersOK = typeof Worker !== 'undefined' && location.protocol !== 'file:';
  const showProgress = (sv) => {
    $('solveStatus').textContent = `${solveRound.n > 1 && !sv.results.length ? 'Nothing yet, searching more… ' : ''}Tried ${(solveRound.prevTried + sv.tried).toLocaleString()} linkages · ${sv.valid.toLocaleString()} ${$('solveWarn').style.display === 'block' ? 'pass the other checks' : 'pass every check'}${sv.repaired ? ` (${sv.repaired.toLocaleString()} thanks to curved links)` : ''}`;
  };
  // Warn (but still search) when the target's roller is already past a limit or inside the safety margin.
  function solveWarning() {
    const E = S.env, lm = L.solverLimits(S, E, { x: S.solver.tx, y: S.solver.ty }), out = [];
    const one = (over, val, hard, name) => {
      if (over <= 1e-9) return;
      out.push(val > hard
        ? `The target puts the roller ${f1(val - hard)}" past the ${name} limit. Designs will still be found, but they will break that rule.`
        : `The target is inside your ${lm.margin}" safety margin for ${name}. Designs will still be found, but they won't keep the full margin.`);
    };
    one(lm.extOver, lm.reach, E.extLimit, 'extension');
    one(lm.heightOver, lm.top, E.heightLimit, 'height');
    if (S.solver.useStowPt) { // the stowed roller must fit inside the frame, above the rail, under the height limit
      const r = S.rollerD / 2, sx = S.solver.sx, sy = S.solver.sy;
      if (sx + r > E.frameFront - 0.25) out.push(`The stowed point puts the roller outside the frame perimeter, so no design can stow there. Move it at least ${f1(sx + r - E.frameFront + 0.25)}" back.`);
      else if (sy - r < 3.25) out.push('The stowed point puts the roller into the frame rail. Move it up.');
      else if (sy + r > E.heightLimit - (E.margin || 0)) out.push('The stowed point is above the height limit (or inside its safety margin), so no design can stow there.');
    }
    const el = $('solveWarn'); el.textContent = out.map(s => '⚠ ' + s).join('\n'); el.style.display = out.length ? 'block' : 'none';
  }
  function startSolve(round) {
    if (!round) solveRound = { n: 1, prevTried: 0 };
    solveStarted = performance.now();
    stopAnim(); solveWarning();
    const Z = S.solver;
    const opts = {
      target: { x: Z.tx, y: Z.ty }, zone: { x0: Z.zx0, x1: Z.zx1, y0: Z.zy0, y1: Z.zy1 },
      minMu: Z.minMu, prefer: Z.prefer, load: S.load, keep: KEEP, bendMode: Z.bendMode || 'needed',
      angle: Z.useAngle ? Z.angle : null, angleTol: Z.angleTol,
      handoff: Z.useHandoff ? { x: Z.hx, y: Z.hy, tol: Z.htol } : null,
      stowPoint: Z.useStowPt ? { x: Z.sx, y: Z.sy } : null,
      plateMode: Z.plateMode || 'keep',
    };
    $('solveBtn').textContent = '■ Stop';
    if (workersOK) startWorkers(clone(S), clone(S.env), opts); else startMainThread(clone(S), opts);
  }
  // Split the search across one worker per CPU core (leaving one for the page), merge their best results.
  function startWorkers(base, env, opts) {
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
    const run = { workers: [], parts: [], live: true, done: 0, t0: performance.now() };
    const sv = { tried: 0, valid: 0, repaired: 0, results: [] };
    run.sv = sv; solveRun = run;
    let dirty = false;
    const merge = () => {
      sv.tried = sv.valid = sv.repaired = 0; const all = [];
      for (const p of run.parts) if (p) { sv.tried += p.tried; sv.valid += p.valid; sv.repaired += p.repaired; all.push(...p.results); }
      all.sort((a, b) => b.score - a.score);
      sv.results = all.reduce((list, c) => L.mergeResult(list, c, KEEP), []);
    };
    const paint = () => { // redraw at most once per frame
      if (!run.live) return;
      if (dirty) { dirty = false; merge(); renderResults(sv.results); showProgress(sv); }
      requestAnimationFrame(paint);
    };
    requestAnimationFrame(paint);
    for (let i = 0; i < n; i++) {
      let w;
      try { w = new Worker('solver-worker.js'); } catch (e) { run.live = false; workersOK = false; return startMainThread(base, opts); }
      run.workers.push(w);
      w.onmessage = (e) => {
        if (!run.live) return;
        run.parts[i] = e.data; dirty = true;
        if (e.data.type === 'done' && ++run.done === n) { merge(); renderResults(sv.results); showProgress(sv); finishSolve(); }
      };
      w.onerror = (e) => { // e.g. the browser blocks workers here: redo the search on the page instead
        e.preventDefault(); if (!run.live) return;
        finishSolve(true); workersOK = false; $('solveBtn').textContent = '■ Stop'; startMainThread(base, opts);
      };
      w.postMessage({ type: 'start', base, env, opts, limit: Math.ceil(SOLVE_LIMIT / n) });
    }
  }
  function startMainThread(base, opts) {
    const sv = L.createSolver(base, S.env, opts);
    const run = { sv, live: true, workers: [] }; solveRun = run;
    const tick = () => {
      if (!run.live) return;
      sv.step(1500);
      renderResults(sv.results); showProgress(sv);
      if (sv.tried < SOLVE_LIMIT) setTimeout(tick, 0); else finishSolve();
    };
    setTimeout(tick, 0);
  }
  function finishSolve(silent, stopped) {
    if (!solveRun) return;
    const sv = solveRun.sv; solveRun.live = false;
    for (const w of solveRun.workers) w.terminate();
    solveRun = null;
    if (silent) return;
    const total = solveRound.prevTried + sv.tried;
    if (!stopped && !sv.results.length && solveRound.n < MAX_ROUNDS) { // came up empty: search again automatically
      solveRound = { n: solveRound.n + 1, prevTried: total };
      return startSolve(solveRound.n);
    }
    $('solveBtn').textContent = 'Find designs';
    if (!sv.results.length) $('solveStatus').textContent = stopped
      ? `Stopped after ${total.toLocaleString()} tries, before any design passed. Press Find designs to search again.`
      : `No designs found in ${total.toLocaleString()} tries. Try a bigger pivot zone, a target closer to the frame, a lower min transmission, or wider tolerances.`;
    else $('solveStatus').textContent += stopped ? ' — stopped early; click one to use it.' : ' — click one to use it.';
  }
  function extraStats(r) {
    const out = [], last = r.R.poses[r.R.poses.length - 1];
    if (S.solver.useAngle && last) out.push(`arm <b>${Math.round(L.armAngle(r.p, last))}°</b>`);
    if (r.handoffD !== null && r.handoffD !== undefined) out.push(`handoff <b>${f1(r.handoffD)}"</b> off`);
    return out.length ? '<br>' + out.join(' · ') : '';
  }
  function renderResults(list) {
    solveList = list;
    $('resultsHead').style.display = list.length ? 'block' : 'none';
    $('solveResults').innerHTML = list.map((r, i) => `<div class="card" data-i="${i}"><canvas></canvas>
      <div class="st"><b>${Math.round(r.swing)}°</b> swing · <b>${Math.round(r.R.minMuQ)}°</b> transm.<br>
      <b>${f1(r.R.stowMaxY)}"</b> tall × <b>${f1(r.R.stowDepth)}"</b> deep stowed<br><b>${Math.round(r.R.stowTilt)}°</b> lean · <b>${Math.round(r.R.maxTorque)}</b> in·lb${extraStats(r)}${r.curved ? `<br><b style="color:var(--accent)">curved: ${r.curved.split('+').map(k => ({ input: 'input', follower: 'follower', arm: 'roller arm', coupler: 'coupler' }[k])).join(' + ')}</b>` : ''}</div></div>`).join('');
    $('solveResults').querySelectorAll('.card').forEach((el, i) => drawThumb(el.querySelector('canvas'), list[i]));
  }
  $('solveResults').addEventListener('click', (e) => {
    const card = e.target.closest('.card'); if (!card) return;
    const r = solveList[+card.dataset.i]; if (!r) return;
    snapshot();
    const p = clone(r.p);
    for (const k of ['A', 'D', 'a', 'b', 'c', 'pu', 'pv', 'branch', 'thStow', 'thDeploy', 'shapes', 'ext', 'outline']) if (p[k] !== undefined) S[k] = p[k];
    S.th = S.thStow;
    $('solveResults').querySelectorAll('.card').forEach(c => c.classList.toggle('active', c === card));
    update(true); toast('Design applied — Animate to see it fold');
  });
  function drawThumb(c, r) {
    const rect = c.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    c.width = rect.width * d; c.height = rect.height * d;
    const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
    const poses = r.R.poses, st = poses[0], dp = poses[poses.length - 1], E = S.env;
    let x0 = E.frameFront - 6, x1 = E.frameFront + E.bumperDepth + 1, y0 = -1, y1 = E.bumperTop + 1;
    for (const q of [st, dp]) for (const p of [q.A, q.B, q.C, q.D, q.P]) {
      x0 = Math.min(x0, p.x - 1.5); x1 = Math.max(x1, p.x + 1.5); y1 = Math.max(y1, p.y + 1.5);
    }
    const sc = Math.min(rect.width / (x1 - x0), rect.height / (y1 - y0));
    const ox = (rect.width - sc * (x1 - x0)) / 2 - sc * x0, oy = rect.height - (rect.height - sc * (y1 - y0)) / 2 + sc * y0;
    const P = (p) => [ox + p.x * sc, oy - p.y * sc];
    const seg = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
    seg([{ x: x0, y: 0 }, { x: x1, y: 0 }], css('--frame'), 1);
    g.setLineDash([3, 2]); seg([{ x: E.frameFront, y: y0 }, { x: E.frameFront, y: y1 }], css('--frame'), 1); g.setLineDash([]);
    const [bx, by] = P({ x: E.frameFront, y: E.bumperTop }), [bx2, by2] = P({ x: E.frameFront + E.bumperDepth, y: E.bumperBottom });
    g.fillStyle = css('--bumper-soft'); g.fillRect(bx, by, bx2 - bx, by2 - by);
    seg(poses.map(q => q.P), css('--coupler'), 1);
    for (const [q, al] of [[st, 0.4], [dp, 1]]) {
      g.globalAlpha = al;
      const sh = L.linkShapes(r.p, q);
      seg(sh.input, css('--input'), 2); seg(sh.follower, css('--follower'), 2);
      if (sh.coupler) seg(sh.coupler, css('--coupler'), 2);
      if (sh.arm) seg(sh.arm, css('--coupler'), 1.5);
      if (sh.outline) seg(sh.outline, css('--coupler'), 1.5);
      for (const k of ['inputBack', 'followerBack']) if (sh[k]) seg(sh[k], css(k === 'inputBack' ? '--input' : '--follower'), 2);
      const [px, py] = P(q.P); g.strokeStyle = css('--coupler'); g.lineWidth = 1.5;
      g.beginPath(); g.arc(px, py, Math.max(2, S.rollerD / 2 * sc), 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
  }

  // Small hook for debugging from the browser console
  window.fourbar = { get state() { return S; }, get pose() { return curPose; }, get results() { return solveList; }, toScreen: toS };
  resize();
  update(true);
})();
