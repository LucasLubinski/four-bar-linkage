// Four-bar linkage kinematics + FRC intake analysis.
// Units: inches, degrees (inputs), pounds. Works in the browser (window.Linkage) and Node (module.exports).
(function (root) {
  'use strict';
  const RAD = Math.PI / 180;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

  // Linkage params p: { A:{x,y}, D:{x,y}, a (input A-B), b (coupler B-C), c (follower D-C),
  //   pu, pv (intake point P in coupler frame: pu along B->C, pv perpendicular, left of B->C),
  //   rollerD, branch (+1/-1 assembly mode) }
  function solve(p, thDeg, branch) {
    const br = branch === undefined ? p.branch : branch;
    const t = thDeg * RAD;
    const A = p.A, D = p.D;
    const B = { x: A.x + p.a * Math.cos(t), y: A.y + p.a * Math.sin(t) };
    const dx = D.x - B.x, dy = D.y - B.y, d = Math.hypot(dx, dy);
    if (!(d > 1e-9) || d > p.b + p.c + 1e-9 || d < Math.abs(p.b - p.c) - 1e-9) return null;
    const l = (p.b * p.b - p.c * p.c + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, p.b * p.b - l * l));
    const ux = dx / d, uy = dy / d, s = br >= 0 ? 1 : -1;
    const C = { x: B.x + l * ux - s * h * uy, y: B.y + l * uy + s * h * ux };
    const ex = (C.x - B.x) / p.b, ey = (C.y - B.y) / p.b;
    const P = { x: B.x + p.pu * ex - p.pv * ey, y: B.y + p.pu * ey + p.pv * ex };
    const cosMu = ((B.x - C.x) * (D.x - C.x) + (B.y - C.y) * (D.y - C.y)) / (p.b * p.c);
    const mu = Math.acos(Math.max(-1, Math.min(1, cosMu))) / RAD;
    return {
      th: thDeg, A, B, C, D, P, mu,
      couplerDeg: Math.atan2(ey, ex) / RAD,
      followerDeg: Math.atan2(C.y - D.y, C.x - D.x) / RAD,
    };
  }

  // Which assembly mode a hand-placed C corresponds to.
  function branchOf(D, B, C) {
    return ((D.x - B.x) * (C.y - B.y) - (D.y - B.y) * (C.x - B.x)) >= 0 ? 1 : -1;
  }

  // Intake point P -> (pu, pv) in the coupler frame.
  function couplerCoords(B, C, P) {
    const b = dist(B, C) || 1e-9;
    const ex = (C.x - B.x) / b, ey = (C.y - B.y) / b;
    const rx = P.x - B.x, ry = P.y - B.y;
    return { pu: rx * ex + ry * ey, pv: -rx * ey + ry * ex };
  }

  function segHitsRect(p0, p1, r) { // Liang–Barsky clip
    let t0 = 0, t1 = 1;
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const P = [-dx, dx, -dy, dy], Q = [p0.x - r.x0, r.x1 - p0.x, p0.y - r.y0, r.y1 - p0.y];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(P[i]) < 1e-12) { if (Q[i] < 0) return false; continue; }
      const t = Q[i] / P[i];
      if (P[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  function circleHitsRect(c, rad, r) {
    const x = Math.max(r.x0, Math.min(c.x, r.x1)), y = Math.max(r.y0, Math.min(c.y, r.y1));
    return Math.hypot(c.x - x, c.y - y) < rad;
  }

  // ---- Link shapes (visual + collision only; motion depends only on pivot positions) ----
  // shape = { u: 0..1 position of bend handle along the link, v: sideways offset (in), style: 'curve' | 'bent' }
  function bendPoint(p0, p1, sh) {
    const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1e-9;
    const u = sh ? sh.u : 0.5, v = sh ? sh.v : 0;
    return { x: p0.x + u * dx - v * dy / len, y: p0.y + u * dy + v * dx / len };
  }
  function bendLocal(p0, p1, M) {
    const dx = p1.x - p0.x, dy = p1.y - p0.y, len2 = dx * dx + dy * dy || 1e-9, len = Math.sqrt(len2);
    const rx = M.x - p0.x, ry = M.y - p0.y;
    return { u: (rx * dx + ry * dy) / len2, v: (-rx * dy + ry * dx) / len };
  }
  function shapePts(p0, p1, sh, n) {
    if (!sh || Math.abs(sh.v) < 1e-6) return [p0, p1];
    const M = bendPoint(p0, p1, sh);
    if (sh.style === 'bent') return [p0, M, p1];
    // quadratic Bezier passing through M at t = u
    n = n || 20;
    const t = Math.max(0.1, Math.min(0.9, sh.u)), k = 2 * t * (1 - t);
    const Q = { x: (M.x - (1 - t) * (1 - t) * p0.x - t * t * p1.x) / k, y: (M.y - (1 - t) * (1 - t) * p0.y - t * t * p1.y) / k };
    const out = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n, a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s;
      out.push({ x: a * p0.x + b * Q.x + c * p1.x, y: a * p0.y + b * Q.y + c * p1.y });
    }
    return out;
  }
  // A custom coupler plate: outline corners stored in the coupler frame (u along B->C, v to the left, like pu/pv).
  const hasOutline = (p) => !!(p.outline && p.outline.on && p.outline.pts && p.outline.pts.length >= 3);
  function couplerToWorld(q, u, v) {
    const b = dist(q.B, q.C) || 1e-9, ex = (q.C.x - q.B.x) / b, ey = (q.C.y - q.B.y) / b;
    return { x: q.B.x + u * ex - v * ey, y: q.B.y + u * ey + v * ex };
  }
  function outlineWorld(p, q) {
    if (!hasOutline(p)) return null;
    const pts = p.outline.pts.map(o => couplerToWorld(q, o.u, o.v));
    pts.push(pts[0]); // closed
    return pts;
  }
  function pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  // World-space polylines for every link body in pose q.
  function linkShapes(p, q) {
    const sh = p.shapes || {};
    const fromB = p.armFrom === 'B';
    const anchor = fromB ? q.B : q.C, other = fromB ? q.C : q.B;
    const input = shapePts(q.A, q.B, sh.input), follower = shapePts(q.D, q.C, sh.follower);
    const ext = p.ext || {}, outline = outlineWorld(p, q);
    // with a custom plate, the plate itself is the coupler: no separate bar, roller arm or triangle
    const coupler = outline ? null : shapePts(q.B, q.C, sh.coupler);
    return {
      input, coupler, follower,
      arm: outline ? null : shapePts(anchor, q.P, sh.arm),
      close: outline || p.plate === false || p.barMode ? null : [q.P, other],
      outline,
      // straight extensions that carry a link past its joint (so the joint sits mid-bar)
      inputExt: extend(input, ext.input, false),
      followerExt: extend(follower, ext.follower, false),
      couplerExt: outline ? null : extend(coupler, ext.coupler, true),
      // ...and past the frame pivots A and D
      inputBack: extend(input, ext.inputBack, true),
      followerBack: extend(follower, ext.followerBack, true),
    };
  }
  // Starting outline: a hull around B, C and the roller axle. The plate stops short of the roller's edge
  // so the roller still sticks out past it and touches the game piece first.
  function defaultOutline(p) {
    const r = (p.rollerD || 2) / 2, pts = [];
    for (const [u, v, m] of [[0, 0, 1], [p.b, 0, 1], [p.pu, p.pv, Math.max(0.25, Math.min(0.75, r - 0.25))]])
      for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push({ u: u + du * m, v: v + dv * m });
    pts.sort((a, b) => a.u - b.u || a.v - b.v);
    const cross = (o, a, b) => (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
    const lo = [], hi = [];
    for (const pt of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], pt) <= 0) lo.pop(); lo.push(pt); }
    for (const pt of pts.slice().reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], pt) <= 0) hi.pop(); hi.push(pt); }
    return lo.slice(0, -1).concat(hi.slice(0, -1)).map(o => ({ u: Math.round(o.u * 4) / 4, v: Math.round(o.v * 4) / 4 }));
  }
  // Continue a polyline straight past its end (or before its start) by len inches.
  function extend(pl, len, atStart) {
    if (!(len > 0)) return null;
    const a = atStart ? pl[1] : pl[pl.length - 2], b = atStart ? pl[0] : pl[pl.length - 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
    return [b, { x: b.x + (b.x - a.x) / d * len, y: b.y + (b.y - a.y) / d * len }];
  }
  function linkEnds(p, q, name) {
    if (name === 'input') return [q.A, q.B];
    if (name === 'coupler') return [q.B, q.C];
    if (name === 'follower') return [q.D, q.C];
    return [p.armFrom === 'B' ? q.B : q.C, q.P];
  }
  function segments(p, q) {
    const segs = [];
    for (const [name, pl] of Object.entries(linkShapes(p, q))) if (pl) {
      const w = bodyHW(p, name);
      for (let i = 1; i < pl.length; i++) segs.push([pl[i - 1], pl[i], w]);
    }
    return segs;
  }
  // Half-thickness of a body for clearance: bars are linkW wide; a drawn plate outline is already its true edge.
  const bodyHW = (p, name) => name === 'outline' ? 0 : (p.linkW || 0) / 2;
  // How much room the folded linkage takes: front-to-back depth, and how far the main bars lean from vertical.
  function stowShape(p, q) {
    const hw = (p.linkW || 0) / 2, r = p.rollerD / 2;
    let x0 = q.P.x - r, x1 = q.P.x + r;
    for (const [name, pl] of Object.entries(linkShapes(p, q))) if (pl) { const w = bodyHW(p, name);
      for (const v of pl) { x0 = Math.min(x0, v.x - w); x1 = Math.max(x1, v.x + w); } }
    const lean = (u, v) => { const a = Math.abs(Math.atan2(v.x - u.x, v.y - u.y)) / RAD; return Math.min(a, 180 - a); };
    return { depth: x1 - x0, front: x1, tilt: (lean(q.A, q.B) + lean(q.D, q.C)) / 2 };
  }
  function segDist(a, b, p) {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
  }
  // Closest the roller path (list of poses) comes to point H, and the input angle where it happens.
  function pathDistance(poses, H) {
    let best = { d: Infinity, th: null };
    for (let i = 1; i < poses.length; i++) {
      const d = segDist(poses[i - 1].P, poses[i].P, H);
      if (d < best.d) best = { d, th: poses[i].th };
    }
    if (poses.length === 1) best = { d: dist(poses[0].P, H), th: poses[0].th };
    return best;
  }
  // Direction the roller arm points (anchor joint -> roller), degrees from horizontal.
  function armAngle(p, q) {
    const a = p.armFrom === 'B' ? q.B : q.C;
    return Math.atan2(q.P.y - a.y, q.P.x - a.x) / RAD;
  }
  const inflate = (r, m) => ({ x0: r.x0 - m, x1: r.x1 + m, y0: r.y0 - m, y1: r.y1 + m });

  function grashof(p) {
    const links = [
      { name: 'ground', v: dist(p.A, p.D) }, { name: 'input', v: p.a },
      { name: 'coupler', v: p.b }, { name: 'follower', v: p.c },
    ].sort((m, n) => m.v - n.v);
    const sl = links[0].v + links[3].v, pq = links[1].v + links[2].v;
    const shortest = links[0].name;
    let type;
    if (Math.abs(sl - pq) < 1e-6) type = 'change-point';
    else if (sl > pq) type = 'triple-rocker';
    else type = { input: 'crank-rocker', ground: 'double-crank', coupler: 'double-rocker', follower: 'rocker-crank' }[shortest];
    return { type, grashof: sl <= pq + 1e-6, shortest, sl, pq };
  }

  // Sweep stowed -> deployed and evaluate FRC packaging / mechanics.
  function analyze(p, env, load, N, track) {
    N = N || 180;
    const r = p.rollerD / 2;
    const bumper = { x0: env.frameFront, x1: env.frameFront + env.bumperDepth, y0: env.bumperBottom, y1: env.bumperTop };
    const R = { poses: [], lockAt: null, maxX: -Infinity, maxY: -Infinity, minMuQ: 180, minMuTh: null,
      bumperHitAt: null, floorHitAt: null, railHitAt: null, torque: [], hitLinks: new Set(), rollerHit: false };
    const rail = { x0: env.frameFront - (env.frameLen || 28), x1: env.frameFront, y0: env.railBottom ?? 1, y1: env.railTop ?? 3 };
    // (clearance padding is per body, see bodyHW)
    for (let i = 0; i <= N; i++) {
      const th = p.thStow + (p.thDeploy - p.thStow) * i / N;
      const q = solve(p, th);
      if (!q) { R.lockAt = th; break; }
      R.poses.push(q);
      const segs = segments(p, q);
      let mx = q.P.x + r, my = q.P.y + r, mny = Infinity;
      for (const s of segs) for (const v of [s[0], s[1]]) { mx = Math.max(mx, v.x + s[2]); my = Math.max(my, v.y + s[2]); mny = Math.min(mny, v.y - s[2]); }
      if (mx > R.maxX) { R.maxX = mx; R.maxXTh = th; }
      if (my > R.maxY) { R.maxY = my; R.maxYTh = th; }
      const muQ = Math.min(q.mu, 180 - q.mu);
      if (muQ < R.minMuQ) { R.minMuQ = muQ; R.minMuTh = th; }
      const ol = outlineWorld(p, q), covers = (rc) => !!ol && pointInPoly({ x: (rc.x0 + rc.x1) / 2, y: (rc.y0 + rc.y1) / 2 }, ol);
      if (R.bumperHitAt === null && (circleHitsRect(q.P, r, bumper) || segs.some(s => segHitsRect(s[0], s[1], inflate(bumper, s[2]))) || covers(bumper)))
        R.bumperHitAt = th;
      if (R.floorHitAt === null && mny < -0.01) R.floorHitAt = th;
      if (R.railHitAt === null && (circleHitsRect(q.P, r, rail) || segs.some(s => segHitsRect(s[0], s[1], inflate(rail, s[2]))) || covers(rail)))
        R.railHitAt = th;
      if (i === 0) { R.stowMaxX = mx; R.stowMaxY = my; const ss = stowShape(p, q); R.stowDepth = ss.depth; R.stowTilt = ss.tilt; }
      if (track) { // which link bodies collide (used by the solver to know what to bend)
        if (circleHitsRect(q.P, r, bumper) || circleHitsRect(q.P, r, rail) || q.P.y - r < -0.5) R.rollerHit = true;
        for (const [name, pl] of Object.entries(linkShapes(p, q))) {
          if (!pl || R.hitLinks.has(name)) continue;
          const w = bodyHW(p, name), bw = inflate(bumper, w), rw = inflate(rail, w);
          for (let j = 1; j < pl.length; j++) {
            const a = pl[j - 1], b = pl[j];
            if (segHitsRect(a, b, bw) || segHitsRect(a, b, rw) || Math.min(a.y, b.y) - w < -0.01) { R.hitLinks.add(name); break; }
          }
        }
      }
      // Holding torque at the input pivot from intake weight at P (virtual work): tau = W * dPy/dtheta
      const e = 0.05, qa = solve(p, th + e), qb = solve(p, th - e);
      let dy = null;
      if (qa && qb) dy = (qa.P.y - qb.P.y) / (2 * e * RAD);
      else if (qa) dy = (qa.P.y - q.P.y) / (e * RAD);
      else if (qb) dy = (q.P.y - qb.P.y) / (e * RAD);
      R.torque.push({ th, inlb: dy === null ? 0 : load.massLb * dy });
    }
    R.complete = R.lockAt === null;
    const st = R.poses[0], dp = R.poses[R.poses.length - 1];
    if (st && dp && R.complete) R.deployRollerGap = dp.P.y - r;
    R.maxTorque = R.torque.reduce((m, t) => Math.max(m, Math.abs(t.inlb)), 0);
    R.grashof = grashof(p);
    return R;
  }

  // Full coupler curve (same assembly mode) for drawing; returns list of polylines.
  function couplerCurve(p, step) {
    step = step || 1;
    const lines = []; let cur = null;
    for (let th = -180; th <= 180; th += step) {
      const q = solve(p, th);
      if (q) { if (!cur) { cur = []; lines.push(cur); } cur.push(q.P); }
      else cur = null;
    }
    // join wrap-around
    if (lines.length > 1 && solve(p, -180) && solve(p, 180)) { const f = lines.shift(); lines[lines.length - 1].push(...f); }
    return lines;
  }

  // ---- Auto-solver ----
  // Builds linkages whose deployed pose puts the roller exactly on the target, then looks for the
  // nearest input angle (either direction) where everything folds inside the frame perimeter.
  // opts: { target:{x,y}, zone:{x0,x1,y0,y1} (where pivots A, D may mount), minMu, prefer, load, keep }
  // Adds a candidate to a best-first result list, dropping near-duplicates and keeping the top `keep`.
  // Near-identical pivots and lengths count as the same design only if the same links are curved.
  function mergeResult(list, cand, keep) {
    const p = cand.p;
    const twin = list.findIndex(o => o.curved === cand.curved && dist(o.p.A, p.A) < 1.5 && dist(o.p.D, p.D) < 1.5 &&
      Math.abs(o.p.a - p.a) < 1.5 && Math.abs(o.p.c - p.c) < 1.5);
    if (twin >= 0) { if (list[twin].score >= cand.score) return list; list.splice(twin, 1); }
    list.push(cand); list.sort((m, n) => n.score - m.score);
    if (list.length > keep) list.length = keep;
    return list;
  }
  // Limits the solver works to. extOver / heightOver > 0 means the target's roller is already past the limit
  // (after the safety margin) by that many inches; the limit is then moved out to the target plus 1".
  function solverLimits(base, env, target) {
    const margin = Math.max(0, env.margin || 0), r = base.rollerD / 2;
    const reach = target.x + r - env.frameFront, top = target.y + r;
    const extOver = reach - (env.extLimit - margin), heightOver = top - (env.heightLimit - margin);
    return { margin, extOver, heightOver, reach, top,
      ext: extOver > 0 ? reach + 1 : env.extLimit - margin, height: heightOver > 0 ? top + 1 : env.heightLimit - margin };
  }
  function createSolver(base, env, opts) {
    // Safety margin: the solver treats the height and extension limits as this much tighter.
    // If the target itself is outside them, they are loosened just enough to reach it (the page warns the user),
    // and designs are ranked down for every inch they go past.
    const lim = solverLimits(base, env, opts.target), softExt = env.extLimit - lim.margin, softH = env.heightLimit - lim.margin;
    env = Object.assign({}, env, { extLimit: lim.ext, heightLimit: lim.height });
    const overPenalty = (R) => 5 * (Math.max(0, R.maxX - env.frameFront - softExt) + Math.max(0, R.maxY - softH));
    const T = opts.target, hw = (base.linkW || 0) / 2, r = base.rollerD / 2, ff = env.frameFront;
    const Z = { x0: Math.min(opts.zone.x0, opts.zone.x1), x1: Math.max(opts.zone.x0, opts.zone.x1),
      y0: Math.min(opts.zone.y0, opts.zone.y1), y1: Math.max(opts.zone.y0, opts.zone.y1) };
    const railTop = env.railTop ?? 3, keep = opts.keep || 8, minMu = opts.minMu ?? 35;
    const rnd = (a, b) => a + Math.random() * (b - a), q4 = (v) => Math.round(v * 4) / 4;
    const straight = { input: { u: 0.5, v: 0, style: 'curve' }, coupler: { u: 0.5, v: 0, style: 'curve' },
      follower: { u: 0.5, v: 0, style: 'curve' }, arm: { u: 0.5, v: 0, style: 'curve' } };
    const bx0 = Math.min(Z.x0, T.x) - 4, bx1 = Math.max(Z.x1, T.x) + 4;
    const by0 = hw + 0.25, by1 = Math.max(Z.y1, T.y) + 14;
    const st = { tried: 0, valid: 0, repaired: 0, results: [], why: {} };
    const why = (k) => { st.why[k] = (st.why[k] || 0) + 1; }; // rejection tally, handy when nothing is found
    const upright = opts.prefer === 'vertical';
    const mode = opts.bendMode || (opts.allowBends ? 'needed' : 'off');
    const angOn = opts.angle !== undefined && opts.angle !== null, angTol = Math.max(0, opts.angleTol || 0);
    const HO = opts.handoff || null; // { x, y, tol }
    const SP = opts.stowPoint || null; // { x, y }: where the roller should sit when stowed
    // A custom coupler plate is kept as drawn: B, C and the roller stay where they are on it.
    // plateMode: 'keep' = plate, joints and roller exactly as drawn; 'joints' = keep the plate's shape and roller spot,
    // but let the solver choose where B and C bolt onto it; 'reshape' = design freely and draw a new plate around each design.
    const plateMode = hasOutline(base) ? (opts.plateMode || 'keep') : 'none';
    const keepPlate = plateMode === 'keep' || plateMode === 'joints';
    // plate corners relative to the roller, in the drawn plate's own frame
    const plateRel = keepPlate ? base.outline.pts.map(o => ({ x: o.u - base.pu, y: o.v - base.pv })) : null;
    function insidePlate() { // random spot inside the plate, at least 0.5" from its edge (room for a bearing)
      const xs = plateRel.map(v => v.x), ys = plateRel.map(v => v.y), poly = plateRel.concat([plateRel[0]]);
      for (let k = 0; k < 30; k++) {
        const pt = { x: rnd(Math.min(...xs), Math.max(...xs)), y: rnd(Math.min(...ys), Math.max(...ys)) };
        if (!pointInPoly(pt, poly)) continue;
        let edge = Infinity; for (let i = 1; i < poly.length; i++) edge = Math.min(edge, segDist(poly[i - 1], poly[i], pt));
        if (edge >= 0.5) return pt;
      }
      return null;
    }
    const armLocal = Math.atan2(base.pv, base.pu - (base.armFrom === 'B' ? 0 : base.b)); // roller direction from its anchor, in the plate frame
    const keptExt = { inputBack: (base.ext && base.ext.inputBack) || 0, followerBack: (base.ext && base.ext.followerBack) || 0 };

    // A random point on the perpendicular bisector of P1-P2 that lies inside the pivot zone.
    function onBisector(P1, P2) {
      const dx = P2.x - P1.x, dy = P2.y - P1.y, d = Math.hypot(dx, dy);
      if (d < 0.5) return null;
      const M = { x: (P1.x + P2.x) / 2, y: (P1.y + P2.y) / 2 }, nx = -dy / d, ny = dx / d;
      let lo = -Infinity, hi = Infinity;
      for (const [m, n, a, b] of [[M.x, nx, Z.x0, Z.x1], [M.y, ny, Z.y0, Z.y1]]) {
        if (Math.abs(n) < 1e-9) { if (m < a || m > b) return null; continue; }
        const t1 = (a - m) / n, t2 = (b - m) / n;
        lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      }
      if (!(hi > lo)) return null;
      const t = rnd(lo, hi);
      return { x: M.x + t * nx, y: M.y + t * ny };
    }
    function stowOK(p, q) {
      let mx = q.P.x + r, my = q.P.y + r, mn = q.P.y - r;
      for (const [name, pl] of Object.entries(linkShapes(p, q))) if (pl) { const w = bodyHW(p, name);
        for (const v of pl) { mx = Math.max(mx, v.x + w); my = Math.max(my, v.y + w); mn = Math.min(mn, v.y - w); } }
      return mx <= ff - 0.25 && my <= env.heightLimit && mn >= railTop + 0.25;
    }
    function passes(R) {
      return R.bumperHitAt === null && R.railHitAt === null && R.floorHitAt === null &&
        R.maxX - ff <= env.extLimit && R.maxY <= env.heightLimit && R.stowMaxX <= ff;
    }
    // Shape variants. Bends never change the motion, only what the links hit.
    const BENDS = [2, -2, 3.5, -3.5, 1, -1, 5, -5];
    const PAIRS = [[2, 2], [-2, -2], [3.5, 3.5], [-3.5, -3.5], [1.5, 1.5], [-1.5, -1.5], [5, 5], [-5, -5],
      [2, 3.5], [3.5, 2], [-2, -3.5], [-3.5, -2], [2, -2], [-2, 2]];
    function withShapes(p, mods) {
      const q = Object.assign({}, p, { shapes: JSON.parse(JSON.stringify(p.shapes)) });
      for (const [k, v] of mods) q.shapes[k] = { u: 0.5, v, style: 'curve' };
      if (!passes(analyze(q, env, opts.load, 20))) return null; // quick coarse screen
      const R = analyze(q, env, opts.load, 60);
      return passes(R) ? { p: q, R } : null;
    }
    const firstFix = (p, list) => { for (const mods of list) { const f = withShapes(p, mods); if (f) return f; } return null; };
    const armPairs = (p) => firstFix(p, PAIRS.map(([v, w]) => [['input', v], ['follower', w]]));
    // Every way of bending that clears the obstacles: each colliding link alone, and both arms together.
    function bendVariants(p, hit) {
      if (['close', 'outline', 'inputExt', 'followerExt', 'couplerExt', 'inputBack', 'followerBack'].some(n => hit.has(n))) return [];
      const out = [];
      for (const k of ['input', 'follower', 'arm', 'coupler'].filter(n => hit.has(n))) {
        const f = firstFix(p, BENDS.map(v => [[k, v]])); if (f) out.push(f);
      }
      if (hit.has('input') || hit.has('follower')) { const f = armPairs(p); if (f) out.push(f); }
      return out;
    }
    const bentCount = (p) => Object.values(p.shapes).filter(s => Math.abs(s.v) > 1e-6).length;
    const sig = (p) => Object.keys(p.shapes).filter(k => Math.abs(p.shapes[k].v) > 1e-6).sort().join('+');
    function score(R, swing, p) {
      // straight links are easier to build, so they get a small edge (except in "both arms" mode)
      return baseScore(R, swing) - (opts.bendMode === 'pair' ? 0 : 1.5 * bentCount(p));
    }
    function baseScore(R, swing) {
      const m = R.minMuQ, h = R.stowMaxY, t = R.maxTorque;
      switch (opts.prefer) {
        case 'compact': return -h - 0.1 * swing + 0.2 * m;
        case 'vertical': return -R.stowDepth - 0.15 * R.stowTilt - 0.5 * (ff - R.stowMaxX) + 0.2 * m - 0.02 * swing;
        case 'torque': return -0.2 * t + 0.2 * m - 0.02 * swing;
        case 'transmission': return m - 0.05 * swing;
        default: return m - 0.1 * swing - 0.4 * h - 0.03 * t;
      }
    }
    function consider(p, R, swing, hd) {
      const s = score(R, swing, p) - 3 * (hd || 0) - overPenalty(R); // passing right through the handoff point beats just grazing it
      const cand = { p, R, swing, score: s, handoffD: HO ? hd : null, bent: bentCount(p), curved: sig(p) };
      mergeResult(st.results, cand, keep);
    }
    function tryOne() {
      st.tried++;
      let B, C;
      let platePts = null;
      if (plateMode === 'joints') {
        // pick where B and C bolt onto the plate, then turn the plate (with an intake angle: so the arm points the right way)
        const jA = insidePlate(), jB = insidePlate(); if (!jA || !jB || dist(jA, jB) < 2) return;
        const anchor = base.armFrom === 'B' ? jA : jB; // jA -> B, jB -> C
        const phi = angOn ? (opts.angle + rnd(-angTol, angTol)) * RAD - Math.atan2(-anchor.y, -anchor.x) : rnd(-Math.PI, Math.PI);
        const cs = Math.cos(phi), sn = Math.sin(phi), toW = (v) => ({ x: T.x + cs * v.x - sn * v.y, y: T.y + sn * v.x + cs * v.y });
        B = toW(jA); C = toW(jB); platePts = plateRel.map(toW);
      } else if (keepPlate) {
        // The plate (with B, C and the roller on it) is fixed: only choose how it is turned when deployed.
        // With an intake angle, turn it so the roller arm points the way that was asked for.
        const phi = angOn ? (opts.angle + rnd(-angTol, angTol)) * RAD - armLocal : rnd(-Math.PI, Math.PI);
        const ex = Math.cos(phi), ey = Math.sin(phi);
        B = { x: T.x - base.pu * ex + base.pv * ey, y: T.y - base.pu * ey - base.pv * ex };
        C = { x: B.x + base.b * ex, y: B.y + base.b * ey };
      } else if (angOn) {
        // Build the deployed coupler so the roller arm points at the requested angle (within tolerance).
        const phi = (opts.angle + rnd(-angTol, angTol)) * RAD, ux = Math.cos(phi), uy = Math.sin(phi);
        if (base.barMode) {
          const Lb = rnd(4, 30), t = rnd(0.15, 0.85);
          B = { x: T.x - Lb * ux, y: T.y - Lb * uy }; C = { x: B.x + t * (T.x - B.x), y: B.y + t * (T.y - B.y) };
        } else {
          const La = rnd(2, 16), anchor = { x: T.x - La * ux, y: T.y - La * uy }, other = { x: q4(rnd(bx0, bx1)), y: q4(rnd(by0, by1)) };
          if (base.armFrom === 'B') { B = anchor; C = other; } else { C = anchor; B = other; }
        }
      } else {
        B = { x: q4(rnd(bx0, bx1)), y: q4(rnd(by0, by1)) };
        if (base.barMode) { const t = rnd(0.15, 0.85); C = { x: B.x + t * (T.x - B.x), y: B.y + t * (T.y - B.y) }; }
        else C = { x: q4(rnd(bx0, bx1)), y: q4(rnd(by0, by1)) };
      }
      let A, D, stowRot = null;
      if (SP) {
        // Two-position synthesis between the deployed target and the stowed point: rotate the deployed coupler so the
        // roller lands on the stowed point, then put each ground pivot on the perpendicular bisector of its joint's two positions.
        const dl = rnd(-170, 170) * RAD, cs = Math.cos(dl), sn = Math.sin(dl);
        const rot = (v) => ({ x: SP.x + cs * (v.x - T.x) - sn * (v.y - T.y), y: SP.y + sn * (v.x - T.x) + cs * (v.y - T.y) });
        A = onBisector(B, rot(B)); D = onBisector(C, rot(C));
        if (!A || !D) return;
        stowRot = { B: rot(B), C: rot(C) };
      } else if (HO) {
        // Two-position synthesis: rotate the deployed coupler so the roller sits on the handoff point,
        // then put each ground pivot on the perpendicular bisector of its joint's two positions.
        const dl = rnd(-160, 160) * RAD, cs = Math.cos(dl), sn = Math.sin(dl);
        const rot = (v) => ({ x: HO.x + cs * (v.x - T.x) - sn * (v.y - T.y), y: HO.y + sn * (v.x - T.x) + cs * (v.y - T.y) });
        A = onBisector(B, rot(B)); D = onBisector(C, rot(C));
        if (!A || !D) return;
      } else {
        A = { x: q4(rnd(Z.x0, Z.x1)), y: q4(rnd(Z.y0, Z.y1)) }; D = { x: q4(rnd(Z.x0, Z.x1)), y: q4(rnd(Z.y0, Z.y1)) };
      }
      if (dist(A, D) < 1.5) return;
      const a = dist(A, B), b = dist(B, C), c = dist(D, C);
      if (a < 2 || b < 2 || c < 2 || a > 36 || b > 36 || c > 36) return why('lengths');
      const cc = couplerCoords(B, C, T);
      const p = Object.assign({}, base, {
        A, D, a, b, c, branch: branchOf(D, B, C), pu: cc.pu, pv: base.barMode ? 0 : cc.pv,
        shapes: JSON.parse(JSON.stringify(straight)), ext: Object.assign({ input: 0, follower: 0, coupler: 0 }, keptExt),
        thDeploy: Math.atan2(B.y - A.y, B.x - A.x) / RAD,
      });
      // the plate goes with the new joints: re-express its corners in the new B->C frame (or draw a fresh one)
      if (platePts) p.outline = { on: true, pts: platePts.map(w => { const cc = couplerCoords(B, C, w); return { u: cc.pu, v: cc.pv }; }) };
      else if (plateMode === 'reshape') p.outline = { on: true, pts: defaultOutline(p) };
      for (const dir of SP ? [0] : [1, -1]) {
        let thS = null, best = Infinity, reached = !HO, prevP = T, hd = HO ? Infinity : 0;
        if (SP) {
          // The stowed angle is fixed by the stowed point: turn the input the short way from deployed to there.
          if (branchOf(D, stowRot.B, stowRot.C) !== p.branch) continue; // the other assembly: can't get there without taking it apart
          let d = Math.atan2(stowRot.B.y - A.y, stowRot.B.x - A.x) / RAD - p.thDeploy;
          while (d > 180) d -= 360; while (d < -180) d += 360;
          if (Math.abs(d) < 10) continue;
          const q = solve(p, p.thDeploy + d);
          if (!q || dist(q.P, SP) > 0.1 || !stowOK(p, q)) continue;
          thS = p.thDeploy + d;
        }
        for (let k = 1; k <= 90 && !SP; k++) {
          const th = p.thDeploy + dir * 2 * k, q = solve(p, th);
          if (!q) break;
          if (HO) { // the roller has to pass the handoff point before it may stop; remember how close it gets
            const dd = segDist(prevP, q.P, HO); prevP = q.P;
            if (dd <= HO.tol) { reached = true; hd = Math.min(hd, dd); }
            if (!reached) continue;
          }
          if (stowOK(p, q)) {
            if (!upright) { thS = th; break; }
            const ss = stowShape(p, q), m = ss.depth + 0.1 * ss.tilt + 0.5 * (ff - ss.front);
            if (m < best) { best = m; thS = th; }
          } else if (thS !== null) break;
        }
        if (thS === null) { why('noStow'); continue; }
        const cand = Object.assign({}, p, { thStow: thS, th: thS });
        const swing = Math.abs(thS - p.thDeploy);
        const R = analyze(cand, env, opts.load, 60, mode === 'needed');
        // Motion problems can't be fixed by shape — skip those outright.
        if (!R.complete || R.minMuQ < minMu || R.rollerHit) { why(!R.complete ? 'locks' : R.minMuQ < minMu ? 'transmission' : 'rollerHit'); continue; }
        if (SP && HO) { hd = pathDistance(R.poses, HO).d; if (hd > HO.tol) continue; } // must still pass the handoff on the way
        let found = [];
        if (mode === 'pair') { // always curve input and follower together
          if (R.maxX - ff > env.extLimit + 2 || R.maxY > env.heightLimit + 2) continue; // bends won't rescue these
          const f = armPairs(cand); if (f) found = [f];
        } else if (passes(R)) found = [{ p: cand, R }];
        else if (mode === 'needed' && R.maxX - ff <= env.extLimit && R.maxY <= env.heightLimit) {
          found = bendVariants(cand, R.hitLinks); if (found.length) st.repaired++;
        }
        if (!found.length) { why(R.bumperHitAt !== null ? 'bumper' : R.floorHitAt !== null ? 'floor' : R.railHitAt !== null ? 'rail' : 'limits'); continue; }
        st.valid++;
        for (const f of found) consider(f.p, f.R, swing, hd);
      }
    }
    st.step = (n) => { for (let i = 0; i < n; i++) tryOne(); return st; };
    return st;
  }

  const api = { createSolver, solverLimits, mergeResult, solve, branchOf, couplerCoords, analyze, grashof, couplerCurve, segHitsRect, circleHitsRect, dist, RAD,
    segDist, pathDistance, armAngle, stowShape, bendPoint, bendLocal, shapePts, linkShapes, linkEnds,
    hasOutline, outlineWorld, couplerToWorld, defaultOutline, pointInPoly };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Linkage = api;
})(typeof window !== 'undefined' ? window : globalThis);
