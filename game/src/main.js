// TUMBLEWORKS — a 2D physics sandbox. Original game, custom engine, no libraries,
// no network, no external assets. Canvas 2D, fixed 1280x720 logical field.
// Tools: Ball, Box, Beam, Wheel, Rope, Bomb, Grab, Eraser + presets Tower, Bridge,
// Catapult, Domino run, Wrecking ball. Keys 1-8 tools, Space pause, R reset, G gravity.
// ?shot=start|play|end & ?seed=N stages a deterministic scene for screenshots and
// sets window.__shotReady when painted.
(function () {
  'use strict';
  var W = 1280, H = 720, GROUND = 664;
  var STEP = 1 / 60;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  var seedParam = parseInt(params.get('seed') || '', 10);
  var seed = isFinite(seedParam) ? seedParam : 1;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rng = mulberry32(seed);

  var COLORS = {
    bg: '#0e1420', grid: '#1a2436', ground: '#232f45', groundTop: '#31435f',
    ball: '#ff5d5d', box: '#ffb020', box2: '#2dd4bf', box3: '#7c5cff',
    beam: '#8a6d2f', plank: '#c98a3d', wheel: '#4fc3f7', rope: '#e8eef7',
    bomb: '#1a1a1a', text: '#eef1f5', muted: '#93a1b5', accent: '#ffd23f',
    panel: '#141d2e', panelLine: '#2b3a55'
  };

  var bodies = [], cons = [], parts = [];
  var nextId = 1, score = 0, placed = 0, booms = 0, snaps = 0;
  var paused = false, gravityOn = true, tool = 'ball', mouse = { x: 0, y: 0, down: false };
  var dragBody = null, dragOff = { x: 0, y: 0 }, beamStart = null, ropeStart = null;
  var fps = 60, frameCount = 0, lastFpsT = 0, audioCtx = null, muted = false;
  var towerBlocks = [];
  var catapults = [];
  var bridgePlanks = [];
  var dominoes = [];
  var undoStack = [];
  var bonus = 0, demolitionAwarded = false;

  function addBody(b) {
    b.id = nextId++;
    b.vx = b.vx || 0; b.vy = b.vy || 0; b.angle = b.angle || 0; b.ang = b.ang || 0;
    b.rest = b.rest || 0.25; b.static = !!b.static;
    b.mass = b.static ? 0 : (b.kind === 'circle' ? Math.max(0.5, b.r * b.r * 0.003) : Math.max(0.5, b.w * b.h * 0.00012));
    b.inv = b.static ? 0 : 1 / b.mass;
    b.inertia = b.static ? 0 : (b.kind === 'circle' ? 0.5 * b.mass * b.r * b.r : b.mass * (b.w * b.w + b.h * b.h) / 12);
    b.invI = b.inertia ? 1 / b.inertia : 0;
    b.sx = b.x; b.sy = b.y; b.sa = b.angle;
    bodies.push(b); return b;
  }
  function circle(x, y, r, color) { return addBody({ kind: 'circle', x: x, y: y, r: r, color: color || COLORS.ball }); }
  function box(x, y, w, h, color, angle) { return addBody({ kind: 'box', x: x, y: y, w: w, h: h, color: color || COLORS.box, angle: angle || 0 }); }
  function makeStatic(b) { b.static = true; b.inv = 0; b.invI = 0; b.mass = 0; b.inertia = 0; return b; }
  function addCon(a, b, ax, ay, bx, by, kind, maxStretch) {
    var pa = localToWorld(a, ax, ay), pb = localToWorld(b, bx, by);
    var rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    var c = { a: a, b: b, ax: ax, ay: ay, bx: bx, by: by, rest: rest, kind: kind, broken: false, maxStretch: maxStretch || 0.38 };
    cons.push(c); return c;
  }
  function localToWorld(b, lx, ly) {
    if (!b) return { x: lx, y: ly };
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    return { x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c };
  }
  function worldToLocal(b, wx, wy) {
    var c = Math.cos(-b.angle), s = Math.sin(-b.angle);
    var dx = wx - b.x, dy = wy - b.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  // ---- presets ----
  function buildTower(cx) {
    cx = cx || 330;
    var cols = [COLORS.box, COLORS.box2, COLORS.box3, COLORS.box, COLORS.box2];
    towerBlocks = [];
    var prev = null;
    for (var row = 0; row < 9; row++) {
      var y = GROUND - 18 - row * 36;
      var w = row < 6 ? 150 : 110;
      var b = box(cx, y, w, 34, cols[row % cols.length]);
      // mortar: a beam joint to the block below, so the tower holds together
      // against a dropped box but still snaps apart under a bomb or wrecking
      // ball. Before this, a single falling box flattened the whole tower.
      if (prev) addCon(prev, b, 0, 0, 0, 0, 'beam', 0.25);
      prev = b;
      towerBlocks.push(b);
      if (row === 3) circle(cx - 112, y - 42, 16, COLORS.ball);
      if (row === 6) circle(cx + 96, y - 42, 14, COLORS.wheel);
    }
    var top = box(cx, GROUND - 18 - 9 * 36, 90, 34, COLORS.accent);
    if (prev) addCon(prev, top, 0, 0, 0, 0, 'beam', 0.25);
    towerBlocks.push(top);
  }
  function buildBridge() {
    var x0 = 640, x1 = 950, y = 544, n = 6;
    var prev = null, first = null;
    bridgePlanks = [];
    var pillarL = makeStatic(box(x0 - 30, GROUND - 60, 60, 120, COLORS.groundTop));
    var pillarR = makeStatic(box(x1 + 30, GROUND - 60, 60, 120, COLORS.groundTop));
    for (var i = 0; i < n; i++) {
      var p = box(x0 + (i + 0.5) * (x1 - x0) / n, y, (x1 - x0) / n - 2, 16, COLORS.plank);
      bridgePlanks.push(p);
      if (!first) first = p;
      if (prev) addCon(prev, p, 0, 0, 0, 0, 'beam');
      prev = p;
    }
    // ends tie to the pillar tops, so the deck sits level with them
    addCon(pillarL, first, 0, -60, 0, 0, 'beam');
    addCon(pillarR, prev, 0, -60, 0, 0, 'beam');
    return prev;
  }
  function buildCatapult() {
    var base = makeStatic(box(1080, GROUND - 25, 130, 50, COLORS.box3));
    var arm = box(1080, GROUND - 112, 190, 16, COLORS.plank, -0.35);
    // the arm starts STATIC, pinned exactly at its cocked angle: a dynamic
    // arm held only by beams sagged and drooped under the ball's weight, so
    // its click target wandered. Firing turns it dynamic (see fireCatapult).
    arm.static = true;
    // one pivot beam at the arm's centre: the arm can rotate around it like a
    // real lever. A short catch beam holds it cocked; firing breaks the catch
    // and the arm swings up, throwing the ball. Before this, two unbreakable
    // beams locked the arm's angle, so the catapult could never fire at all.
    addCon(base, arm, 0, -25, 0, 0, 'beam', 99);
    var catchBeam = addCon(base, arm, -30, -25, -40, 0, 'beam', 99);
    var ball = circle(985, GROUND - 150, 20, COLORS.ball);
    var c = { base: base, arm: arm, ball: ball, catchBeam: catchBeam, fired: false };
    catapults.push(c);
    return c;
  }
  function fireCatapult(c) {
    if (!c || c.fired) return;
    c.fired = true;
    c.arm.static = false;
    c.catchBeam.broken = true;
    c.arm.ang = -8;
    // guarantee the launch reads: the arm swing throws the ball, and the
    // direct impulse makes sure it actually flies instead of rolling off.
    c.ball.vx = -300; c.ball.vy = -430;
  }
  // hit test for a catapult (base, arm, or its ball). Unlike bodyAt it also
  // finds the STATIC arm and base, so the click target is the whole catapult.
  // Uses worldToLocal, the same rotated-box test bodyAt uses.
  function catapultHit(x, y) {
    for (var i = 0; i < catapults.length; i++) {
      var c = catapults[i];
      if (c.fired) continue;
      var dx = x - c.ball.x, dy = y - c.ball.y;
      if (dx * dx + dy * dy < (c.ball.r + 4) * (c.ball.r + 4)) return c;
      var targets = [c.arm, c.base];
      for (var j = 0; j < targets.length; j++) {
        var b = targets[j];
        var l = worldToLocal(b, x, y);
        if (Math.abs(l.x) <= b.w / 2 + 4 && Math.abs(l.y) <= b.h / 2 + 4) return c;
      }
    }
    return null;
  }
  function buildDomino() {
    dominoes = [];
    for (var i = 0; i < 9; i++) {
      dominoes.push(box(700 + i * 34, GROUND - 32, 14, 64, i % 2 ? COLORS.box2 : COLORS.box, (i % 3) * 0.04));
    }
  }
  function buildWreckingBall() {
    var anchor = { kind: 'point', x: 640, y: 60 };
    var ball = circle(520, 300, 42, '#222831');
    ball.color = '#3a475c';
    var c = { a: null, b: ball, ax: 640, ay: 60, bx: 0, by: 0, rest: 260, kind: 'rope', broken: false, anchor: anchor };
    cons.push(c);
    ball.vx = 260;
    return ball;
  }
  function buildBaseScene() {
    bodies = []; cons = []; parts = []; towerBlocks = []; catapults = []; bridgePlanks = []; dominoes = []; undoStack = []; placed = 0; bonus = 0; demolitionAwarded = false;
    buildTower(330);
    buildBridge();
    buildCatapult();
    buildDomino();
    circle(120, GROUND - 22, 22, COLORS.wheel);
    box(120, GROUND - 70, 60, 26, COLORS.box2);
  }
  function explode(x, y) {
    booms++;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i]; if (b.static) continue;
      var dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1;
      if (d < 340) {
        var f = (1 - d / 340) * 900;
        b.vx += dx / d * f; b.vy += dy / d * f - 260; b.ang += (rng() - 0.5) * 14;
      }
    }
    for (var j = 0; j < 26; j++) {
      var a = rng() * Math.PI * 2, sp = 120 + rng() * 380;
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0.7 + rng() * 0.5, color: ['#ffd23f', '#ff7a1a', '#ff5d5d', '#e8eef7'][j % 4] });
    }
    thud(0.5, 90);
  }

  // ---- audio: tiny synth thuds, no assets ----
  function thud(vol, freq) {
    if (muted || !audioCtx) return;
    try {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq || 140;
      g.gain.setValueAtTime(Math.min(0.4, vol || 0.2), audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.13);
    } catch (e) { /* audio is decoration */ }
  }
  function ensureAudio() {
    if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }

  // ---- physics ----
  function cross(rx, ry, fx, fy) { return rx * fy - ry * fx; }
  function applyImpulse(b, ix, iy, px, py) {
    if (!b || b.static) return;
    b.vx += ix * b.inv; b.vy += iy * b.inv;
    var rx = px - b.x, ry = py - b.y;
    b.ang += cross(rx, ry, ix, iy) * b.invI;
  }
  function pointVel(b, px, py) {
    var rx = px - b.x, ry = py - b.y;
    return { x: b.vx - b.ang * ry, y: b.vy + b.ang * rx };
  }
  function collideCircles(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d >= min + 2 || d === 0) return;
    var nx = dx / d, ny = dy / d, overlap = min - d, push = Math.max(0, overlap);
    var tot = a.inv + b.inv; if (!tot) return;
    a.x -= nx * push * (a.inv / tot); a.y -= ny * push * (a.inv / tot);
    b.x += nx * push * (b.inv / tot); b.y += ny * push * (b.inv / tot);
    var pa = { x: a.x + nx * a.r, y: a.y + ny * a.r }, pb = { x: b.x - nx * b.r, y: b.y - ny * b.r };
    var va = pointVel(a, pa.x, pa.y), vb = pointVel(b, pb.x, pb.y);
    var vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (vn < 0) {
      var ra = cross(pa.x - a.x, pa.y - a.y, nx, ny), rb = cross(pb.x - b.x, pb.y - b.y, nx, ny);
      var den = tot + ra * ra * a.invI + rb * rb * b.invI;
      var j = -(1 + 0.25) * vn / den;
      applyImpulse(a, -j * nx, -j * ny, pa.x, pa.y);
      applyImpulse(b, j * nx, j * ny, pb.x, pb.y);
      if (-vn > 180) thud(Math.min(0.35, -vn / 900), 120);
    }
  }
  function boxCorners(b) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle), hw = b.w / 2, hh = b.h / 2;
    return [
      { x: b.x + (-hw * c - -hh * s), y: b.y + (-hw * s + -hh * c) },
      { x: b.x + (hw * c - -hh * s), y: b.y + (hw * s + -hh * c) },
      { x: b.x + (hw * c - hh * s), y: b.y + (hw * s + hh * c) },
      { x: b.x + (-hw * c - hh * s), y: b.y + (-hw * s + hh * c) }
    ];
  }
  function collideCircleBox(c, b) {
    var l = worldToLocal(b, c.x, c.y);
    var qx = Math.max(-b.w / 2, Math.min(b.w / 2, l.x));
    var qy = Math.max(-b.h / 2, Math.min(b.h / 2, l.y));
    var closest = localToWorld(b, qx, qy);
    var dx = c.x - closest.x, dy = c.y - closest.y, d = Math.hypot(dx, dy);
    if (d >= c.r + 2) return;
    var nx, ny, overlap = c.r - d, push = Math.max(0, overlap);
    if (d > 0.001) { nx = dx / d; ny = dy / d; }
    else { nx = 0; ny = -1; }
    var tot = c.inv + b.inv; if (!tot) return;
    c.x += nx * push * (c.inv / tot); c.y += ny * push * (c.inv / tot);
    b.x -= nx * push * (b.inv / tot); b.y -= ny * push * (b.inv / tot);
    var vc = pointVel(c, closest.x, closest.y), vb2 = pointVel(b, closest.x, closest.y);
    var vn = (vc.x - vb2.x) * nx + (vc.y - vb2.y) * ny;
    if (vn < 0) {
      var rc = cross(closest.x - c.x, closest.y - c.y, nx, ny);
      var rb = cross(closest.x - b.x, closest.y - b.y, nx, ny);
      var den = tot + rc * rc * c.invI + rb * rb * b.invI;
      var j = -(1 + 0.2) * vn / den;
      applyImpulse(c, j * nx, j * ny, closest.x, closest.y);
      applyImpulse(b, -j * nx, -j * ny, closest.x, closest.y);
      if (-vn > 200) thud(Math.min(0.3, -vn / 1000), 110);
    }
  }
  function project(corners, ax, ay) {
    var mn = Infinity, mx = -Infinity;
    for (var i = 0; i < corners.length; i++) {
      var d = corners[i].x * ax + corners[i].y * ay;
      if (d < mn) mn = d; if (d > mx) mx = d;
    }
    return [mn, mx];
  }
  function collideBoxes(a, b) {
    var ca = boxCorners(a), cb = boxCorners(b);
    var axes = [];
    [[a], [b]].forEach(function (arr) {
      var bb = arr[0], c = Math.cos(bb.angle), s = Math.sin(bb.angle);
      axes.push([c, s]); axes.push([-s, c]);
    });
    var minOverlap = Infinity, minAxis = null;
    for (var i = 0; i < axes.length; i++) {
      var ax = axes[i][0], ay = axes[i][1];
      var pa = project(ca, ax, ay), pb = project(cb, ax, ay);
      var ov = Math.min(pa[1], pb[1]) - Math.max(pa[0], pb[0]);
      if (ov <= -2) return;
      if (ov < minOverlap) { minOverlap = ov; minAxis = [ax, ay]; }
    }
    var nx = minAxis[0], ny = minAxis[1];
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
    var tot = a.inv + b.inv; if (!tot) return;
    var push = Math.max(0, minOverlap);
    a.x -= nx * push * (a.inv / tot); a.y -= ny * push * (a.inv / tot);
    b.x += nx * push * (b.inv / tot); b.y += ny * push * (b.inv / tot);
    var px = (a.x + b.x) / 2, py = (a.y + b.y) / 2;
    var va = pointVel(a, px, py), vb = pointVel(b, px, py);
    var vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (vn < 0) {
      var ra = cross(px - a.x, py - a.y, nx, ny), rb = cross(px - b.x, py - b.y, nx, ny);
      var den = tot + ra * ra * a.invI + rb * rb * b.invI;
      var j = -(1 + 0.05) * vn / den;
      applyImpulse(a, -j * nx, -j * ny, px, py);
      applyImpulse(b, j * nx, j * ny, px, py);
      if (-vn > 220) thud(Math.min(0.3, -vn / 1100), 100);
    }
  }
  // Walls + ground. A gentle landing sticks (resting contact); a hard one bounces.
  function confine() {
    for (var w = 0; w < bodies.length; w++) {
      var wb = bodies[w]; if (wb.static) continue;
      if (wb.kind === 'circle') {
        if (wb.x < wb.r) { wb.x = wb.r; wb.vx = Math.abs(wb.vx) * 0.4; }
        if (wb.x > W - wb.r) { wb.x = W - wb.r; wb.vx = -Math.abs(wb.vx) * 0.4; }
        if (wb.y > GROUND - wb.r) { wb.y = GROUND - wb.r; wb.vy = wb.vy > 80 ? -wb.vy * 0.25 : 0; wb.vx *= 0.92; wb.ang *= 0.8; }
        if (wb.y < wb.r) { wb.y = wb.r; wb.vy = Math.abs(wb.vy) * 0.3; }
      } else {
        var ext = (wb.h / 2) * Math.abs(Math.cos(wb.angle)) + (wb.w / 2) * Math.abs(Math.sin(wb.angle));
        if (wb.x < 20) { wb.x = 20; wb.vx = Math.abs(wb.vx) * 0.3; }
        if (wb.x > W - 20) { wb.x = W - 20; wb.vx = -Math.abs(wb.vx) * 0.3; }
        if (wb.y + ext > GROUND) { wb.y = GROUND - ext; if (wb.vy > 0) wb.vy = wb.vy > 80 ? -wb.vy * 0.12 : 0; wb.vx *= 0.88; wb.ang *= 0.8; }
        if (wb.y < 20) { wb.y = 20; wb.vy = Math.abs(wb.vy) * 0.2; }
      }
    }
  }
  function step(dt) {
    var g = gravityOn ? 900 : 0;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i]; if (b.static) continue;
      b.vy += g * dt;
      b.vx *= 0.999; b.vy *= 0.999; b.ang *= 0.98;
      if (b.ang > 12) b.ang = 12; if (b.ang < -12) b.ang = -12;
      b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.ang * dt;
    }
    // constraints, 3 iterations
    for (var it = 0; it < 3; it++) {
      for (var k = 0; k < cons.length; k++) {
        var c = cons[k]; if (c.broken) continue;
        var pa = c.a ? localToWorld(c.a, c.ax, c.ay) : { x: c.ax, y: c.ay };
        var pb = localToWorld(c.b, c.bx, c.by);
        var dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 0.001;
        var stretch = (d - c.rest) / c.rest;
        if (c.kind === 'beam' && Math.abs(stretch) > c.maxStretch) { c.broken = true; snaps++; continue; }
        if (c.kind === 'rope' && d <= c.rest) continue;
        var nx = dx / d, ny = dy / d, diff = (d - c.rest) * 0.5;
        var ia = c.a ? c.a.inv : 0, ib = c.b.inv, tot = ia + ib; if (!tot) continue;
        if (c.a) { c.a.x += nx * diff * (ia / tot); c.a.y += ny * diff * (ia / tot); }
        c.b.x -= nx * diff * (ib / tot); c.b.y -= ny * diff * (ib / tot);
        // velocity: a rope only stops separation, a beam stops all radial motion,
        // otherwise the anchor keeps the speed it had and the pendulum gains energy.
        var va = c.a ? pointVel(c.a, pa.x, pa.y) : { x: 0, y: 0 };
        var vb = pointVel(c.b, pb.x, pb.y);
        var rvn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
        if (c.kind === 'beam' || rvn > 0) {
          var ra2 = c.a ? cross(pa.x - c.a.x, pa.y - c.a.y, nx, ny) : 0;
          var rb2 = cross(pb.x - c.b.x, pb.y - c.b.y, nx, ny);
          var den2 = ia + ib + ra2 * ra2 * (c.a ? c.a.invI : 0) + rb2 * rb2 * c.b.invI;
          if (den2 > 0) {
            var j2 = -rvn / den2;
            if (c.a) applyImpulse(c.a, -j2 * nx, -j2 * ny, pa.x, pa.y);
            applyImpulse(c.b, j2 * nx, j2 * ny, pb.x, pb.y);
          }
        }
      }
    }
    // collisions: 8 passes so a stack's weight propagates down in one step.
    // The floor runs after EVERY pass, not once at the end: it is the only
    // momentum sink, and a stack's gravity can only drain through it if the
    // bottom box is stopped again after each pass re-equalises the stack.
    for (var ci = 0; ci < 8; ci++) {
      for (var a = 0; a < bodies.length; a++) {
        for (var b2 = a + 1; b2 < bodies.length; b2++) {
          var A = bodies[a], B = bodies[b2];
          if (A.static && B.static) continue;
          if (A.kind === 'circle' && B.kind === 'circle') collideCircles(A, B);
          else if (A.kind === 'circle') collideCircleBox(A, B);
          else if (B.kind === 'circle') collideCircleBox(B, A);
          else collideBoxes(A, B);
        }
      }
      confine();
    }
    // mouse drag: the grabbed body's velocity is SET (not added to) toward
    // the mouse, so it tracks tightly without building up fling speed. A
    // spring that adds force (the old 12/0.86, then 30/0.80) either lagged
    // or hurled the body on release; this one follows and stops dead.
    if (dragBody && !dragBody.static) {
      var tx = mouse.x + dragOff.x, ty = mouse.y + dragOff.y;
      dragBody.vx = (tx - dragBody.x) * 10;
      dragBody.vy = (ty - dragBody.y) * 10;
    }
    for (var p = parts.length - 1; p >= 0; p--) {
      var pt = parts[p];
      pt.vy += 500 * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
      if (pt.life <= 0 || pt.y > GROUND) parts.splice(p, 1);
    }
    // a fired catapult arm stops pointing up-left instead of spinning round
    for (var ci2 = 0; ci2 < catapults.length; ci2++) {
      var cat = catapults[ci2];
      if (cat.fired && cat.arm.angle < -1.2) { cat.arm.angle = -1.2; cat.arm.ang = 0; }
    }
  }
  function collapsePct() {
    return downPct(towerBlocks, 55, 0.6);
  }
  // share of a structure's pieces knocked out of place (moved or rotated):
  // the tower, the bridge deck and the domino row all use the same test.
  // Once a piece counts as down it stays down (latched): light pieces can
  // otherwise land back near their start and un-count themselves, which
  // made TOTAL DEMOLITION flicker off after the dust settled.
  function downPct(list, moveThresh, rotThresh) {
    if (!list.length) return 0;
    var fallen = 0;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b.down) {
        var moved = Math.hypot(b.x - b.sx, b.y - b.sy);
        if (moved > moveThresh || Math.abs(b.angle - b.sa) > rotThresh) b.down = true;
      }
      if (b.down) fallen++;
    }
    return Math.round(100 * fallen / list.length);
  }
  // the game's goal: tower AND bridge AND dominoes all down. TOWER DOWN
  // alone is a banner; this is the win that ends a round.
  function totalDemolition() {
    return collapsePct() >= 85 && downPct(bridgePlanks, 55, 0.6) >= 70 && downPct(dominoes, 40, 0.6) >= 70;
  }
  function energy() {
    var e = 0;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i]; if (b.static) continue;
      e += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
    }
    return Math.round(e / 1000);
  }
  function updateScore() {
    // TOTAL DEMOLITION pays +500 once, the first time it is reached.
    if (!demolitionAwarded && totalDemolition()) { demolitionAwarded = true; bonus += 500; }
    score = placed * 10 + collapsePct() * 5 + booms * 25 + snaps * 15 + bonus;
  }

  // ---- render ----
  var TOOLS = [
    { id: 'ball', label: '1 BALL', key: '1' }, { id: 'box', label: '2 BOX', key: '2' },
    { id: 'beam', label: '3 BEAM', key: '3' }, { id: 'wheel', label: '4 WHEEL', key: '4' },
    { id: 'rope', label: '5 ROPE', key: '5' }, { id: 'bomb', label: '6 BOMB', key: '6' },
    { id: 'grab', label: '7 GRAB', key: '7' }, { id: 'eraser', label: '8 ERASE', key: '8' }
  ];
  var PRESETS = [
    { id: 'tower', label: 'TOWER' }, { id: 'bridge', label: 'BRIDGE' },
    { id: 'catapult', label: 'CATAPULT' }, { id: 'domino', label: 'DOMINO' }, { id: 'wreck', label: 'WRECK BALL' }
  ];
  function toolRect(i) { return { x: 10 + i * 97, y: H - 48, w: 93, h: 40 }; }
  function presetRect(i) { return { x: 10 + (8 + i) * 97, y: H - 48, w: 93, h: 40 }; }
  function draw() {
    // night sky: gradient, stars, moon, distant skyline — fills the frame
    var sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#0d1626'); sky.addColorStop(0.6, '#101c30'); sky.addColorStop(1, '#0e1420');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, GROUND);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (var si = 0; si < 90; si++) {
      var sx = (si * 137.5 + 31) % W, sy = 100 + ((si * 89.3 + 17) % 300);
      ctx.globalAlpha = 0.15 + ((si * 7) % 10) / 28;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    // moon
    ctx.fillStyle = '#f5e9c8'; ctx.beginPath(); ctx.arc(1060, 175, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,170,120,0.5)';
    ctx.beginPath(); ctx.arc(1042, 160, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1078, 190, 12, 0, Math.PI * 2); ctx.fill();
    // distant skyline silhouettes
    ctx.fillStyle = '#121d2f';
    var skyline = [[0, 180], [90, 140], [170, 210], [300, 120], [420, 170], [520, 110], [900, 150], [1010, 120], [1140, 190], [1230, 130]];
    for (var k = 0; k < skyline.length; k++) ctx.fillRect(skyline[k][0], GROUND - skyline[k][1], 80, skyline[k][1]);
    ctx.fillStyle = COLORS.grid;
    for (var gx = 0; gx < W; gx += 40) for (var gy = 90; gy < GROUND; gy += 40) ctx.fillRect(gx, gy, 2, 2);
    // ground
    ctx.fillStyle = COLORS.ground; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = COLORS.groundTop; ctx.fillRect(0, GROUND, W, 6);
    // constraints under bodies
    for (var i = 0; i < cons.length; i++) {
      var c = cons[i]; if (c.broken) continue;
      var pa = c.a ? localToWorld(c.a, c.ax, c.ay) : { x: c.ax, y: c.ay };
      var pb = localToWorld(c.b, c.bx, c.by);
      ctx.strokeStyle = c.kind === 'beam' ? COLORS.beam : COLORS.rope;
      ctx.lineWidth = c.kind === 'beam' ? 7 : 2;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      if (c.kind === 'beam') {
        ctx.strokeStyle = '#d9b45a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }
    // bodies
    for (var b = 0; b < bodies.length; b++) {
      var bd = bodies[b];
      ctx.save(); ctx.translate(bd.x, bd.y); ctx.rotate(bd.angle);
      if (bd.kind === 'circle') {
        ctx.fillStyle = bd.color; ctx.beginPath(); ctx.arc(0, 0, bd.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(bd.r * 0.8, 0); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(bd.r * 0.35, -bd.r * 0.35, 3, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = bd.color; ctx.fillRect(-bd.w / 2, -bd.h / 2, bd.w, bd.h);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3; ctx.strokeRect(-bd.w / 2, -bd.h / 2, bd.w, bd.h);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-bd.w / 2 + 6, 0); ctx.lineTo(bd.w / 2 - 6, 0); ctx.stroke();
      }
      ctx.restore();
    }
    // particles
    for (var p = 0; p < parts.length; p++) {
      var pt = parts[p];
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color; ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    // beam / rope in-progress line
    if (beamStart || ropeStart) {
      var s = beamStart || ropeStart;
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); ctx.setLineDash([]);
    }
    // result banners once the dust has settled: TOTAL DEMOLITION (tower +
    // bridge + dominoes all down) outranks TOWER DOWN alone.
    var cp = collapsePct();
    if (totalDemolition() && energy() < 150) {
      ctx.fillStyle = 'rgba(8,12,22,0.88)'; ctx.fillRect(W / 2 - 340, 100, 680, 170);
      ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 4; ctx.strokeRect(W / 2 - 340, 100, 680, 170);
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.accent; ctx.font = '900 54px system-ui, sans-serif';
      ctx.fillText('TOTAL DEMOLITION!', W / 2, 180);
      ctx.fillStyle = COLORS.text; ctx.font = '800 24px system-ui, sans-serif';
      ctx.fillText('TOWER + BRIDGE + DOMINO   •   SCORE ' + score + '  (+500)', W / 2, 228);
      ctx.textAlign = 'left';
    } else if (cp >= 85 && energy() < 150) {
      ctx.fillStyle = 'rgba(8,12,22,0.85)'; ctx.fillRect(W / 2 - 310, 110, 620, 150);
      ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 4; ctx.strokeRect(W / 2 - 310, 110, 620, 150);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5d5d'; ctx.font = '900 62px system-ui, sans-serif';
      ctx.fillText('TOWER DOWN!', W / 2, 192);
      ctx.fillStyle = COLORS.text; ctx.font = '800 27px system-ui, sans-serif';
      ctx.fillText('COLLAPSE ' + cp + '%   •   SCORE ' + score, W / 2, 238);
      ctx.textAlign = 'left';
    }
    // HUD
    ctx.fillStyle = COLORS.panel; ctx.fillRect(0, 0, W, 86);
    ctx.fillStyle = COLORS.panelLine; ctx.fillRect(0, 86, W, 2);
    ctx.fillStyle = COLORS.accent; ctx.font = '900 48px system-ui, sans-serif';
    ctx.fillText('TUMBLEWORKS', 16, 54);
    ctx.fillStyle = COLORS.muted; ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('GOAL: TOTAL DEMOLITION — tower + bridge + domino', 16, 78);
    var stats = [
      ['BODIES', String(bodies.length)], ['FPS', String(fps)], ['ENERGY', String(energy())],
      ['PLACED', String(placed)], ['COLLAPSE', collapsePct() + '%'], ['SCORE', String(score)]
    ];
    for (var s2 = 0; s2 < stats.length; s2++) {
      var sx = 560 + s2 * 118;
      ctx.fillStyle = '#1d2a42'; ctx.fillRect(sx, 10, 108, 70);
      ctx.strokeStyle = COLORS.panelLine; ctx.lineWidth = 1; ctx.strokeRect(sx, 10, 108, 70);
      ctx.fillStyle = COLORS.muted; ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(stats[s2][0], sx + 10, 32);
      ctx.fillStyle = s2 === 4 ? (collapsePct() > 50 ? '#ff5d5d' : COLORS.accent) : COLORS.text;
      ctx.font = '900 30px system-ui, sans-serif';
      ctx.fillText(stats[s2][1], sx + 10, 66);
    }
    // one bottom row: 8 tools + 5 presets, so the scene stays visible above it.
    // The hint sits on a solid bar, so piled-up rubble can no longer bury it.
    var hint = 'SPACE pause   •   R reset   •   U undo   •   G gravity ' + (gravityOn ? 'ON' : 'OFF') + (paused ? '   •   PAUSED' : '') + '   •   CLICK THE CATAPULT TO FIRE';
    ctx.fillStyle = 'rgba(8,12,22,0.85)'; ctx.fillRect(0, H - 68, W, 20);
    ctx.fillStyle = COLORS.muted; ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(hint, 430, H - 58);
    for (var pi = 0; pi < PRESETS.length; pi++) {
      var pr = presetRect(pi);
      ctx.fillStyle = '#1d2a42'; ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
      ctx.strokeStyle = COLORS.panelLine; ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);
      ctx.fillStyle = COLORS.text; ctx.font = '800 12px system-ui, sans-serif';
      ctx.fillText(PRESETS[pi].label, pr.x + 8, pr.y + 25);
    }
    // toolbar
    for (var ti = 0; ti < TOOLS.length; ti++) {
      var tr = toolRect(ti);
      var active = TOOLS[ti].id === tool;
      ctx.fillStyle = active ? COLORS.accent : '#1d2a42'; ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
      ctx.strokeStyle = active ? '#000' : COLORS.panelLine; ctx.strokeRect(tr.x, tr.y, tr.w, tr.h);
      ctx.fillStyle = active ? '#111' : COLORS.text; ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(TOOLS[ti].label, tr.x + 10, tr.y + 26);
    }
    document.getElementById('status').textContent =
      'TUMBLEWORKS. Score ' + score + ', collapse ' + collapsePct() + ' percent, ' + bodies.length + ' bodies.';
  }

  // ---- input ----
  function toLogical(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function bodyAt(x, y) {
    for (var i = bodies.length - 1; i >= 0; i--) {
      var b = bodies[i];
      if (b.kind === 'circle') { if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b; }
      else { var l = worldToLocal(b, x, y); if (Math.abs(l.x) <= b.w / 2 + 4 && Math.abs(l.y) <= b.h / 2 + 4) return b; }
    }
    return null;
  }
  function spawnAt(x, y) {
    var b = null;
    if (tool === 'ball') b = circle(x, y, 20 + rng() * 14, COLORS.ball);
    else if (tool === 'box') b = box(x, y, 46 + rng() * 30, 34 + rng() * 22, [COLORS.box, COLORS.box2, COLORS.box3][Math.floor(rng() * 3)]);
    else if (tool === 'wheel') b = circle(x, y, 26, COLORS.wheel);
    if (b) { placed++; undoStack.push(b); updateScore(); }
    return b;
  }
  // undo (U): take back the last thing the player placed. Removes the body
  // and any beam/rope tied to it; a body already erased by hand is a no-op.
  function removeBody(b) {
    var i = bodies.indexOf(b);
    if (i === -1) return false;
    bodies.splice(i, 1);
    for (var j = cons.length - 1; j >= 0; j--) {
      if (cons[j].a === b || cons[j].b === b) cons.splice(j, 1);
    }
    var t = towerBlocks.indexOf(b); if (t !== -1) towerBlocks.splice(t, 1);
    var p = bridgePlanks.indexOf(b); if (p !== -1) bridgePlanks.splice(p, 1);
    var d = dominoes.indexOf(b); if (d !== -1) dominoes.splice(d, 1);
    return true;
  }
  function undoLast() {
    var b = undoStack.pop();
    if (!b) return;
    if (removeBody(b)) { placed = Math.max(0, placed - 1); updateScore(); }
  }
  canvas.addEventListener('pointerdown', function (e) {
    ensureAudio();
    var p = toLogical(e); mouse.x = p.x; mouse.y = p.y; mouse.down = true;
    for (var i = 0; i < TOOLS.length; i++) {
      var tr = toolRect(i);
      if (p.x >= tr.x && p.x <= tr.x + tr.w && p.y >= tr.y && p.y <= tr.y + tr.h) { tool = TOOLS[i].id; return; }
    }
    for (var j = 0; j < PRESETS.length; j++) {
      var pr = presetRect(j);
      if (p.x >= pr.x && p.x <= pr.x + pr.w && p.y >= pr.y && p.y <= pr.y + pr.h) {
        var id = PRESETS[j].id;
        if (id === 'tower') buildTower(300 + rng() * 500);
        else if (id === 'bridge') buildBridge();
        else if (id === 'catapult') buildCatapult();
        else if (id === 'domino') buildDomino();
        else if (id === 'wreck') buildWreckingBall();
        placed++; updateScore(); return;
      }
    }
    // clicking any part of a catapult (base, arm, or its ball) with a spawn
    // tool fires it (bomb/eraser/grab keep their own job on it: destroy it,
    // or drag it). The whole catapult is the target, not just the thin arm.
    if (tool === 'ball' || tool === 'box' || tool === 'wheel') {
      var cat = catapultHit(p.x, p.y);
      if (cat) { fireCatapult(cat); updateScore(); return; }
    }
    if (tool === 'bomb') { explode(p.x, p.y); updateScore(); return; }
    if (tool === 'eraser') {
      var hit = bodyAt(p.x, p.y);
      if (hit) { bodies.splice(bodies.indexOf(hit), 1); cons = cons.filter(function (c) { return c.b !== hit && c.a !== hit; }); }
      return;
    }
    if (tool === 'grab') {
      var g = bodyAt(p.x, p.y);
      if (g) { dragBody = g; dragOff = { x: g.x - p.x, y: g.y - p.y }; }
      return;
    }
    if (tool === 'beam' || tool === 'rope') {
      var anchor = bodyAt(p.x, p.y);
      if (tool === 'beam') beamStart = { x: p.x, y: p.y, body: anchor };
      else ropeStart = { x: p.x, y: p.y, body: anchor };
      return;
    }
    spawnAt(p.x, p.y);
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = toLogical(e); mouse.x = p.x; mouse.y = p.y;
  });
  canvas.addEventListener('pointerup', function (e) {
    var p = toLogical(e); mouse.down = false;
    if (beamStart) {
      var endB = bodyAt(p.x, p.y);
      var b1 = beamStart.body || makeStatic(box(beamStart.x, beamStart.y, 10, 10, COLORS.plank));
      var b2 = endB || makeStatic(box(p.x, p.y, 10, 10, COLORS.plank));
      var l1 = b1.static ? { x: beamStart.x, y: beamStart.y } : worldToLocal(b1, beamStart.x, beamStart.y);
      var l2 = b2.static ? { x: p.x, y: p.y } : worldToLocal(b2, p.x, p.y);
      if (b1 !== b2) { addCon(b1, b2, l1.x, l1.y, l2.x, l2.y, 'beam'); placed++; updateScore(); }
      beamStart = null;
    }
    if (ropeStart) {
      var endR = bodyAt(p.x, p.y);
      var r1 = ropeStart.body || makeStatic(circle(ropeStart.x, ropeStart.y, 8, COLORS.rope));
      var r2 = endR || makeStatic(circle(p.x, p.y, 8, COLORS.rope));
      var m1 = r1.static ? { x: ropeStart.x, y: ropeStart.y } : worldToLocal(r1, ropeStart.x, ropeStart.y);
      var m2 = r2.static ? { x: p.x, y: p.y } : worldToLocal(r2, p.x, p.y);
      if (r1 !== r2) { addCon(r1, r2, m1.x, m1.y, m2.x, m2.y, 'rope'); placed++; updateScore(); }
      ropeStart = null;
    }
    if (dragBody) { dragBody.vx = 0; dragBody.vy = 0; }
    dragBody = null;
  });
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (k === ' ') { paused = !paused; e.preventDefault(); }
    else if (k === 'r') { buildBaseScene(); score = 0; booms = 0; snaps = 0; updateScore(); }
    else if (k === 'g') { gravityOn = !gravityOn; }
    else if (k === 'm') { muted = !muted; }
    else if (k === 'u') { undoLast(); }
    else {
      for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i].key === k) tool = TOOLS[i].id;
      if (k === 't') buildTower(300 + rng() * 500);
      if (k === 'b') buildBridge();
      if (k === 'c') buildCatapult();
      if (k === 'd') buildDomino();
      if (k === 'w') buildWreckingBall();
    }
  });

  // ---- sizing + shots ----
  function resize() {
    canvas.width = W; canvas.height = H;
    var s = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * s) + 'px';
    canvas.style.height = Math.floor(H * s) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  function runSteps(n) { for (var i = 0; i < n; i++) step(STEP); updateScore(); }
  function runShot(name) {
    buildBaseScene();
    if (name === 'start') { runSteps(90); }
    else if (name === 'play') {
      buildWreckingBall();
      explode(330, GROUND - 60);
      explode(700, GROUND - 40);
      runSteps(420);
    } else if (name === 'end') {
      // TOTAL DEMOLITION: tower + bridge + dominoes all go down, the win
      // banner shows (distinct from play, which is TOWER DOWN alone)
      explode(330, GROUND - 60);
      explode(800, 500);
      explode(850, GROUND - 40);
      runSteps(420);
    } else { // catapult: fire it through the real trigger, rest stands
      if (catapults.length) fireCatapult(catapults[0]);
      runSteps(60);
    }
    draw(); draw();
    window.__shotReady = true;
  }

  if (shot) { runShot(shot); return; }

  buildBaseScene();
  var last = performance.now(), acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    frameCount++;
    if (now - lastFpsT > 500) { fps = Math.round(frameCount * 1000 / (now - lastFpsT)); frameCount = 0; lastFpsT = now; }
    if (!paused) { acc += dt; while (acc >= STEP) { step(STEP); acc -= STEP; } updateScore(); }
    draw();
  }
  requestAnimationFrame(loop);
})();
