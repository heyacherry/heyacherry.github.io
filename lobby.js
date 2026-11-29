import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* Lobby: a staff ID hanging from a lanyard. Drag or throw it; click it (or wait 3s) and it is pulled up and away. */

const AVATAR = `<svg viewBox="0 0 80 100"><rect width="80" height="100" fill="#f4d9de"/><path d="M14 46c0-22 11-32 26-32s26 10 26 32v34H14z" fill="#2b1d22"/><circle cx="40" cy="50" r="17" fill="#f3cdb3"/><path d="M22 46c5-12 15-16 26-13 7 2 11 7 12 12-10-1-20-5-27-11-2 5-7 9-11 12z" fill="#2b1d22"/><circle cx="34" cy="52" r="1.7" fill="#2b1d22"/><circle cx="46" cy="52" r="1.7" fill="#2b1d22"/><path d="M36 59q4 3 8 0" stroke="#c0565f" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M8 100c3-20 16-30 32-30s29 10 32 30z" fill="#d7263d"/><path d="M30 70l10 9 10-9" fill="none" stroke="#fff" stroke-width="2"/></svg>`;
const office = window.office, ctl = window.lobbyCtl;
const canvas = document.getElementById('badge');
const hint = document.getElementById('hint');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const W = 1.5, H = 2.25, R = 0.1, D = 0.024;          // card size (world units)
const HOLE_Y = H / 2 - 0.17;                           // slot centre, from card centre
const PIN_TO_HOLE = 0.17;                              // clip length
const RIBBON_W = 0.15;
const HINT = reduce ? 'Tap the badge to clock in'
  : matchMedia('(max-width: 560px)').matches ? 'Swing it · tap to flip · pull to clock in' : 'Drag to swing · tap to flip · pull down to clock in';

main().catch(err => { console.warn('Lobby 3D unavailable:', err); });

async function main() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(2, 3, 6);
  scene.add(sun);

  await Promise.race([
    Promise.all([document.fonts.load('600 100px Inter'), document.fonts.load('400 40px Inter'), document.fonts.load('500 30px "JetBrains Mono"')]),
    new Promise(r => setTimeout(r, 1500))
  ]);
  let face = new Image();
  face.src = 'assets/avatar.jpg';
  try { await face.decode(); } catch (e) {
    face = new Image();
    face.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(AVATAR.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
    try { await face.decode(); } catch (e2) {}
  }

  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };

  /* ---------- card ---------- */
  const shape = roundedShape(W, H, R, 0, 0);
  shape.holes.push(roundedShape(0.34, 0.075, 0.0375, 0, HOLE_Y, true));
  const body = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 14 });
  body.translate(0, 0, -D / 2);
  const faceGeo = new THREE.ShapeGeometry(shape, 14);
  const uv = faceGeo.attributes.uv, pos = faceGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / W + 0.5, pos.getY(i) / H + 0.5);
  const backGeo = faceGeo.clone().rotateY(Math.PI);

  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.55 });
  const frontMat = new THREE.MeshPhysicalMaterial({ map: tex(drawFront(face)), roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.22, envMapIntensity: 0.9 });
  const backMat = new THREE.MeshPhysicalMaterial({ map: tex(drawBack()), roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.22, envMapIntensity: 0.9 });
  const cardBody = new THREE.Mesh(body, edgeMat);
  const front = new THREE.Mesh(faceGeo, frontMat); front.position.z = D / 2 + 0.0045;
  const back = new THREE.Mesh(backGeo, backMat); back.position.z = -(D / 2 + 0.0045);
  const card = new THREE.Group(); card.add(cardBody, front, back);
  card.position.y = -PIN_TO_HOLE - HOLE_Y;              // hole sits under the clip

  const metal = new THREE.MeshStandardMaterial({ color: 0xcfd0d6, metalness: 1, roughness: 0.28 });
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.035), metal); clamp.position.y = -0.05;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 12, 32), metal); ring.position.y = -PIN_TO_HOLE + 0.02; ring.rotation.y = 1.2;

  const twist = new THREE.Group(); twist.add(card, ring);
  // soft drop shadow on the "wall" behind the card, so a white card reads on a light stage
  const sh = document.createElement('canvas'); sh.width = 256; sh.height = 352;
  const sx = sh.getContext('2d'); sx.filter = 'blur(22px)'; sx.fillStyle = 'rgba(20,16,18,1)';
  sx.beginPath(); sx.roundRect(48, 48, 160, 256, 18); sx.fill();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, H * 1.56),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.position.set(0.07, card.position.y - 0.1, -0.35);
  const badge = new THREE.Group(); badge.add(shadow, twist, clamp);
  scene.add(badge);

  /* ---------- lanyard ribbon ---------- */
  const SEG = 64;
  const rPos = new Float32Array(SEG * 2 * 3), rUv = new Float32Array(SEG * 2 * 2), rNrm = new Float32Array(SEG * 2 * 3);
  for (let i = 0; i < SEG * 2; i++) rNrm[i * 3 + 2] = 1;
  const idx = [];
  for (let i = 0; i < SEG - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2).setUsage(THREE.DynamicDrawUsage));
  ribbonGeo.setAttribute('normal', new THREE.BufferAttribute(rNrm, 3));
  ribbonGeo.setIndex(idx);
  const strapTex = tex(drawStrap()); strapTex.wrapT = THREE.RepeatWrapping;
  const ribbon = new THREE.Mesh(ribbonGeo, new THREE.MeshStandardMaterial({ map: strapTex, roughness: 0.75, side: THREE.DoubleSide }));
  ribbon.frustumCulled = false;
  scene.add(ribbon);

  /* ---------- verlet rope + card pendulum ---------- */
  const N = 14;                         // rope points, last one is the clip (pin)
  let pts = [], links = [], A = { x: 0, y: 3 }, ropeLen = 1.6, halfH = 2.7;
  let twistA = 0, twistV = 0, flipped = false, exiting = false, exitV = 0, exitFrom = 0, running = true;
  const look = { x: 0, y: 0, cx: 0, cy: 0 };
  const P = (x, y, inv) => ({ x, y, px: x, py: y, inv });

  function layout() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    const t = Math.tan(THREE.MathUtils.degToRad(15));
    const z = Math.max(10, (W * 0.85) / (t * aspect));
    camera.position.set(0, 0, z); camera.updateProjectionMatrix();
    halfH = z * t;
    A.x = 0; if (!exiting) A.y = halfH + 0.3;
  }

  function reset() {
    layout();
    exiting = false; exitV = 0; running = true; flipped = false; twistA = reduce ? 0 : 1.2; twistV = 0;
    ropeLen = A.y - halfH * 0.42;
    const tail = H - 0.1;                                   // pin to bottom of card
    const ang = reduce ? 0 : -1.05;                         // start swung out to the side
    const dx = Math.sin(ang), dy = -Math.cos(ang);
    pts = []; links = [];
    for (let i = 0; i < N; i++) { const d = ropeLen * i / (N - 1); pts.push(P(A.x + dx * d, A.y + dy * d, i === 0 ? 0 : i === N - 1 ? 0.35 : 1)); }
    pts.push(P(A.x + dx * (ropeLen + tail), A.y + dy * (ropeLen + tail), 0.35));
    for (let i = 0; i < N - 1; i++) links.push([i, i + 1, ropeLen / (N - 1)]);
    links.push([N - 1, N, tail]);
    sync(0);
  }

  const G = -14, SUB = 1 / 240, DAMP = 0.993;
  function step(dt) {
    for (const p of pts) {
      if (p.inv === 0) continue;
      const vx = (p.x - p.px) * DAMP, vy = (p.y - p.py) * DAMP;
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + G * dt * dt;
    }
    const pin = pts[N - 1];
    if (drag) { pin.px = pin.x; pin.py = pin.y; pin.x += (drag.tx - pin.x) * 0.5; pin.y += (drag.ty - pin.y) * 0.5; }
    pts[0].x = A.x; pts[0].y = A.y;
    for (let k = 0; k < 14; k++) for (const [a, b, len] of links) {
      const p = pts[a], q = pts[b], w = p.inv + q.inv; if (!w) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1e-6, f = (d - len) / d;
      p.x += dx * f * p.inv / w; p.y += dy * f * p.inv / w; q.x -= dx * f * q.inv / w; q.y -= dy * f * q.inv / w;
    }
    // twist: springs back to face the viewer, with a gentle sway
    const target = (flipped ? Math.PI : 0) + (reduce ? 0 : 0.14 * Math.sin(clock * 0.8));
    twistV += (-(twistA - target) * 7 - twistV * 1.3) * dt; twistA += twistV * dt;
  }

  const curve = new THREE.CatmullRomCurve3([]);
  const tmp = new THREE.Vector3(), tan = new THREE.Vector3();
  function sync() {
    const pin = pts[N - 1], tail = pts[N];
    badge.position.set(pin.x, pin.y, 0);
    badge.rotation.z = Math.atan2(tail.x - pin.x, -(tail.y - pin.y));
    twist.rotation.y = twistA;
    shadow.scale.x = 0.25 + 0.75 * Math.abs(Math.cos(twistA));
    // ribbon through the rope points, ending at the clip
    curve.points = pts.slice(0, N).map(p => new THREE.Vector3(p.x, p.y, -0.02));
    let v = 0, last = null;
    for (let i = 0; i < SEG; i++) {
      const u = i / (SEG - 1);
      curve.getPoint(u, tmp); curve.getTangent(u, tan);
      if (last) v += tmp.distanceTo(last); last = (last || new THREE.Vector3()).copy(tmp);
      const sx = -tan.y * RIBBON_W / 2, sy = tan.x * RIBBON_W / 2;
      rPos.set([tmp.x + sx, tmp.y + sy, tmp.z, tmp.x - sx, tmp.y - sy, tmp.z], i * 6);
      rUv.set([0, v / 0.9, 1, v / 0.9], i * 4);
    }
    ribbonGeo.attributes.position.needsUpdate = true; ribbonGeo.attributes.uv.needsUpdate = true;
  }

  /* ---------- pointer ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
  let drag = null, down = null;
  const toPlane = e => { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(plane, hit) ? hit.clone() : null; };
  const onCard = e => { toPlane(e); return ray.intersectObjects([cardBody, front, back, clamp], false).length > 0; };

  const PULL = 0.4;                                      // extra stretch (x rope length) that arms clock-in
  let armed = false;
  canvas.addEventListener('pointerdown', e => {
    if (exiting || !onCard(e)) return;
    const p = toPlane(e), pin = pts[N - 1];
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (reduce) return;
    drag = { ox: pin.x - p.x, oy: pin.y - p.y, tx: pin.x, ty: pin.y };
    pin.inv = 0; ctl.cancelAuto(); canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', e => {
    look.x = e.clientX / innerWidth * 2 - 1; look.y = -(e.clientY / innerHeight * 2 - 1);
    if (drag) {
      const p = toPlane(e); if (!p) return;
      let tx = p.x + drag.ox, ty = p.y + drag.oy;
      const dx = tx - A.x, dy = ty - A.y, d = Math.hypot(dx, dy) || 1e-6;
      if (d > ropeLen) {                                   // the lanyard stretches like elastic, with resistance
        const eff = ropeLen + Math.min((d - ropeLen) * 0.5, ropeLen * (PULL + 0.12));
        tx = A.x + dx / d * eff; ty = A.y + dy / d * eff;
      }
      drag.tx = tx; drag.ty = ty;
      const k = Math.max(0, Math.min(1, (Math.hypot(tx - A.x, ty - A.y) - ropeLen) / (ropeLen * PULL)));
      armed = k >= 1 && ty < A.y;
      ctl.pull(k, armed);
      return;
    }
    if (!exiting) canvas.style.cursor = onCard(e) ? (reduce ? 'pointer' : 'grab') : '';
  });
  canvas.addEventListener('pointerleave', () => { if (!drag) { look.x = 0; look.y = 0; } });
  const release = e => {
    if (!down) return;
    const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 350;
    down = null;
    if (drag) { const pin = pts[N - 1]; pin.inv = 0.35; twistV += (pin.x - pin.px) * 900; drag = null; canvas.style.cursor = 'grab'; }
    ctl.pull(0, false);
    if (armed) { armed = false; exit(true); return; }
    if (tap) { if (reduce) { exit(); return; } flipped = !flipped; twistV += flipped ? 2 : -2; }
    ctl.startAuto();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  /* ---------- exit: the lanyard is pulled up and away ---------- */
  function exit(snap) {
    if (exiting || !office.inLobby) return;
    ctl.cancelAuto(); drag = null; pts[N - 1].inv = 0.35;
    if (reduce) { office.show(); return; }
    exiting = true; exitV = snap ? 7 : 0; exitFrom = A.y; twistV += 3;
    hint.textContent = 'Clocked in. Welcome.';
  }
  window.__badgeExit = exit;

  /* ---------- loop ---------- */
  let last = performance.now(), clock = 0;
  renderer.setAnimationLoop(now => {
    if (!running) return;
    if (!office.inLobby && !exiting) { running = false; return; }   // lobby skipped: stop rendering
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now; clock += dt;
    if (exiting) {
      exitV += 26 * dt; A.y += exitV * dt;
      if (A.y - exitFrom > 4 && office.inLobby) office.show();
      if (A.y - exitFrom > 12) running = false;
    }
    if (!reduce || exiting) { const n = Math.ceil(dt / SUB); for (let i = 0; i < n; i++) step(dt / n); }
    if (!reduce) {
      look.cx += (look.x - look.cx) * Math.min(1, dt * 3); look.cy += (look.y - look.cy) * Math.min(1, dt * 3);
      camera.position.x = look.cx * 0.6; camera.position.y = look.cy * 0.35; camera.lookAt(0, 0, 0);
    }
    sync();
    renderer.render(scene, camera);
  });

  addEventListener('resize', layout);
  addEventListener('lobby:enter', () => { reset(); hint.textContent = HINT; ctl.startAuto(); });
  reset();
  // debug: ?ff=<seconds> fast-forwards the simulation (for screenshots); ?noauto skips the countdown
  const q = new URLSearchParams(location.search), ff = parseFloat(q.get('ff') || '0');
  if (ff > 0) { for (let t = 0; t < ff; t += SUB) { clock += SUB; step(SUB); } sync(); }
  window.__badgeReady = true;
  if (q.has('noauto')) { ctl.startAuto = () => {}; }
  if (office.inLobby) { hint.textContent = HINT; ctl.startAuto(); }
  else running = false;
}

/* ---------- drawing ---------- */
function roundedShape(w, h, r, cx, cy, asPath) {
  const s = asPath ? new THREE.Path() : new THREE.Shape(), x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function spaced(ctx, text, x, y, sp, align = 'left') {
  const ws = [...text].map(c => ctx.measureText(c).width);
  const total = ws.reduce((a, b) => a + b + sp, -sp);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  ctx.textAlign = 'left';
  [...text].forEach((c, i) => { ctx.fillText(c, cx, y); cx += ws[i] + sp; });
}
const MONO = '"JetBrains Mono", ui-monospace, monospace', SANS = 'Inter, system-ui, sans-serif';
function drawFront(face) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536; const x = c.getContext('2d');
  x.fillStyle = '#fbfaf7'; x.fillRect(0, 0, 1024, 1536);
  x.strokeStyle = 'rgba(215,38,61,.05)'; x.lineWidth = 2;
  for (let r = 40; r < 1500; r += 16) { x.beginPath(); x.arc(940, 1560, r, 0, Math.PI * 2); x.stroke(); }
  x.fillStyle = '#d7263d'; x.beginPath(); x.arc(92, 220, 9, 0, Math.PI * 2); x.fill();
  x.font = `500 26px ${MONO}`; spaced(x, 'STAFF PASS', 114, 229, 5);
  x.fillStyle = '#6f6b66'; spaced(x, 'NO. 404', 944, 229, 5, 'right');
  x.save(); x.beginPath(); x.roundRect(80, 290, 330, 412, 26); x.clip();
  x.fillStyle = '#f4d9de'; x.fillRect(80, 290, 330, 412);
  if (face.complete && face.naturalWidth) {               // cover-crop into the 330x412 photo box
    const iw = face.naturalWidth, ih = face.naturalHeight, r = Math.max(330 / iw, 412 / ih), sw = 330 / r, sh = 412 / r;
    x.drawImage(face, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 80, 290, 330, 412);
  }
  x.restore(); x.strokeStyle = 'rgba(0,0,0,.08)'; x.lineWidth = 2; x.beginPath(); x.roundRect(80, 290, 330, 412, 26); x.stroke();
  [['ID', '404 JOB NOT FOUND'], ['TEAM', 'ME, MYSELF & CAT'], ['SHIPPING SINCE', '2015'], ['ACCESS', 'SNACK DRAWER']].forEach(([k, v], i) => {
    const y = 330 + i * 102;
    x.fillStyle = '#75716b'; x.font = `500 22px ${MONO}`; spaced(x, k, 462, y, 4);
    x.fillStyle = '#2a2a2d'; x.font = `500 32px ${MONO}`; spaced(x, v, 462, y + 44, 2);
  });
  x.fillStyle = '#1b1b1d'; x.font = `600 104px ${SANS}`; x.fillText('Cherry Liang', 76, 860);
  x.fillStyle = '#5e5c5a'; x.font = `400 46px ${SANS}`; x.fillText('Software Engineer', 80, 930);
  x.fillStyle = '#d7263d'; x.font = `500 26px ${MONO}`; spaced(x, '& FULL-TIME CAT SLAVE', 80, 990, 4);
  x.fillStyle = '#e3e0da'; x.fillRect(80, 1036, 864, 2);
  x.fillStyle = '#75716b'; x.font = `500 22px ${MONO}`; spaced(x, 'STATUS', 80, 1090, 4); spaced(x, 'REPORTS TO', 540, 1090, 4);
  x.fillStyle = '#2a2a2d'; x.font = `500 32px ${MONO}`; spaced(x, 'OPEN TO WORK', 80, 1134, 2); spaced(x, 'THE CAT', 540, 1134, 2);
  let s = 7, bx = 80; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#2a2a2d';
  while (bx < 940) { const w = [3, 4, 6, 9][Math.floor(rnd() * 4)]; if (rnd() > 0.35) x.fillRect(bx, 1220, w, 110); bx += w + 3 + Math.floor(rnd() * 5); }
  x.fillStyle = '#d7263d'; x.fillRect(0, 1426, 1024, 110);
  x.fillStyle = '#ffffff'; x.font = `500 26px ${MONO}`; spaced(x, 'HEYACHERRY.GITHUB.IO', 80, 1491, 5);
  return c;
}
function drawBack() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536; const x = c.getContext('2d');
  x.fillStyle = '#d7263d'; x.fillRect(0, 0, 1024, 1536);
  x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 2;
  for (let r = 40; r < 1500; r += 16) { x.beginPath(); x.arc(84, -20, r, 0, Math.PI * 2); x.stroke(); }
  x.fillStyle = '#ffffff'; x.font = `600 300px ${SANS}`; x.textAlign = 'center'; x.fillText('CL', 512, 860);
  x.font = `500 26px ${MONO}`; spaced(x, 'PROPERTY OF THE CAT', 512, 1000, 6, 'center');
  x.globalAlpha = 0.8; x.font = `500 22px ${MONO}`;
  spaced(x, 'IF FOUND, PLEASE RETURN TO', 512, 1330, 4, 'center'); spaced(x, 'HEYACHERRY.GITHUB.IO', 512, 1374, 4, 'center');
  return c;
}
function drawStrap() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 1024; const x = c.getContext('2d');
  x.fillStyle = '#c8203a'; x.fillRect(0, 0, 128, 1024);
  x.fillStyle = '#a5182d'; x.fillRect(0, 0, 8, 1024); x.fillRect(120, 0, 8, 1024);
  x.save(); x.translate(64, 0); x.rotate(Math.PI / 2); x.fillStyle = 'rgba(255,255,255,.92)'; x.font = `500 40px ${MONO}`;
  spaced(x, 'CHERRY LIANG · ', 30, 14, 6); spaced(x, 'CHERRY LIANG · ', 542, 14, 6);
  x.restore();
  return c;
}
