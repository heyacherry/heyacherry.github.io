import * as THREE from 'three';

/* An 8-bit cat. Every animation frame is drawn tiny, snapped to a retro palette and outlined
   pixel by pixel, then shown through three.js at an integer scale with hard pixels.
   The cat trots, stops, swishes its tail, blinks and hops. Click it: it jumps (+100). */
const PAL = {
  k: [26, 15, 10], o: [240, 136, 58], d: [180, 80, 26], w: [252, 228, 176], p: [248, 160, 176], e: [26, 15, 10], h: [255, 255, 255],
};
const SW = 40, SH = 28;                                   // sprite size in pixels
const VW = 128, VH = 64;                                  // the "screen" in pixels
const canvas = document.getElementById('desk');
const wrap = canvas && canvas.parentElement;
if (canvas) { try { main(); } catch (err) { console.warn('Pixel cat unavailable:', err); if (wrap) wrap.style.display = 'none'; } }


function main() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, VW, VH, 0, -10, 10);   // 1 unit = 1 pixel

  const texOf = c => { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };

  /* ---------- frames ---------- */
  const frames = {
    walk: Array.from({ length: 8 }, (_, i) => texOf(pixelate(drawCat({ step: i / 8, tail: Math.sin(i / 8 * Math.PI * 2) * 0.6 })))),
    idle: Array.from({ length: 12 }, (_, i) => texOf(pixelate(drawCat({ step: -1, tail: Math.sin(i / 12 * Math.PI * 2) })))),
    blink: texOf(pixelate(drawCat({ step: -1, tail: 0, blink: true }))),
    jump: texOf(pixelate(drawCat({ step: -2, tail: -0.8 }))),
    fall: texOf(pixelate(drawCat({ step: -3, tail: 0.6 }))),
  };
  const mat = new THREE.MeshBasicMaterial({ map: frames.idle[0], transparent: true, alphaTest: 0.5 });
  const cat = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), mat); scene.add(cat);

  const GROUND = 14;                                       // ground strip height
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(VW, GROUND), new THREE.MeshBasicMaterial({ map: texOf(drawGround()), transparent: true }));
  ground.position.set(VW / 2, GROUND / 2, 0); scene.add(ground);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(20, 2), new THREE.MeshBasicMaterial({ color: 0x1a0f0a, transparent: true, opacity: 0.25 }));
  scene.add(shadow);

  /* ---------- HUD (pixel font, in the DOM) ---------- */
  const hud = document.createElement('div'); hud.className = 'hud';
  hud.innerHTML = '<span>1P CHERRY</span><span>SCORE <b>000000</b></span>';
  wrap.appendChild(hud);
  const scoreEl = hud.querySelector('b'); let score = 0;
  const addScore = n => { score += n; scoreEl.textContent = String(score).padStart(6, '0'); };

  /* ---------- sizing: integer scaling keeps every pixel square ---------- */
  const fit = () => {
    const par = wrap.parentElement || wrap, cs = getComputedStyle(par);
    const avail = Math.min(384, par.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)); if (!avail) return;
    const s = Math.max(1, Math.floor(avail / VW));
    wrap.style.width = VW * s + 'px';
    renderer.setSize(VW, VH, false);
    canvas.style.width = VW * s + 'px'; canvas.style.height = VH * s + 'px';
    wrap.style.setProperty('--px', s + 'px');
  };
  new ResizeObserver(fit).observe(wrap.parentElement || wrap); fit();

  /* ---------- behaviour ---------- */
  const st = { x: 40, y: GROUND, vy: 0, dir: 1, mode: 'idle', until: 1.2, to: 80, anim: 0 };
  const FLOOR = GROUND - 1;
  const jump = (power = 130) => { if (st.y > FLOOR + 0.5) return; st.vy = power; addScore(100); };
  wrap.addEventListener('click', e => {
    const r = canvas.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * VW, py = VH - (e.clientY - r.top) / r.height * VH;
    if (Math.abs(px - st.x) < SW / 2 && py > st.y && py < st.y + SH) jump(150);
  });
  let pointerX = null;
  wrap.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); pointerX = (e.clientX - r.left) / r.width * VW; });
  wrap.addEventListener('pointerleave', () => { pointerX = null; });

  const decide = () => {
    const r = Math.random();
    if (r < 0.7) { let to; do { to = 22 + Math.random() * (VW - 44); } while (Math.abs(to - st.x) < 24); Object.assign(st, { mode: 'walk', to }); }
    else { jump(); Object.assign(st, { mode: 'idle', until: t + 1.2 }); }
  };

  /* ---------- loop ---------- */
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true, t = 0, last = performance.now(), blinkAt = 2.5, acc = 0;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(wrap);
  const place = () => {
    cat.position.set(Math.round(st.x), Math.round(st.y) + SH / 2, 1);
    cat.scale.x = st.dir;
    const air = Math.max(0, st.y - FLOOR);
    shadow.position.set(Math.round(st.x), FLOOR + 1, 0.5); shadow.scale.x = Math.max(0.4, 1 - air / 60); shadow.material.opacity = 0.25 * shadow.scale.x;
  };
  place();
  wrap.classList.add('ready');
  renderer.render(scene, camera);
  if (reduce) return;

  renderer.setAnimationLoop(now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!visible || document.hidden || (window.office && window.office.inLobby)) return;
    t += dt;

    // physics
    st.vy -= 520 * dt; st.y += st.vy * dt;
    if (st.y <= FLOOR) { st.y = FLOOR; st.vy = 0; }
    const airborne = st.y > FLOOR + 0.5;

    if (st.mode === 'walk') {
      const d = Math.sign(st.to - st.x) || 1; st.dir = d;
      st.x += d * 28 * dt;
      if ((st.to - st.x) * d <= 0) Object.assign(st, { mode: 'idle', until: t + 1.5 + Math.random() * 2.5 });
    } else {
      if (pointerX !== null && !airborne) st.dir = pointerX > st.x ? 1 : -1;   // watch the pointer
      if (t > st.until) decide();
    }

    // pick the frame (animations tick at 10 fps, like an old console)
    acc += dt; if (acc >= 0.1) { acc = 0; st.anim++; }
    let map;
    if (airborne) map = st.vy > 0 ? frames.jump : frames.fall;
    else if (st.mode === 'walk') map = frames.walk[st.anim % 8];
    else if (t > blinkAt && t < blinkAt + 0.15) map = frames.blink;
    else map = frames.idle[st.anim % 12];
    if (t > blinkAt + 0.15) blinkAt = t + 2 + Math.random() * 3;
    if (mat.map !== map) { mat.map = map; mat.needsUpdate = true; }

    place();
    renderer.render(scene, camera);
  });
}

/* ======================= sprite making ======================= */

// Draw the cat with plain shapes on a tiny canvas (facing right, feet on the bottom row).
function drawCat({ step, tail, blink = false }) {
  const c = document.createElement('canvas'); c.width = SW; c.height = SH;
  const x = c.getContext('2d');
  const col = k => `rgb(${PAL[k].join(',')})`;
  const fill = (k, f) => { x.fillStyle = col(k); x.beginPath(); f(); x.fill(); };
  const lift = step >= 0 ? Math.sin(step * Math.PI * 2) : 0;

  // legs: back pair and front pair move in opposite phase while walking
  const legs = step === -2 ? [[9, -2, 2], [13, 0, 1], [25, -1, 1], [28, 1, 0]]          // take-off: tucked
    : step === -3 ? [[8, 2, -1], [12, 2, -1], [26, 1, -1], [29, 1, -1]]                    // falling: reaching
      : [[10, lift * 2, Math.max(0, lift) * 2], [14, -lift * 2, Math.max(0, -lift) * 2], [24, -lift * 2, Math.max(0, -lift) * 2], [28, lift * 2, Math.max(0, lift) * 2]];
  legs.forEach(([lx, dx, up]) => { x.fillStyle = col('o'); x.fillRect(lx + dx, 19 - up, 3, 7); x.fillStyle = col('w'); x.fillRect(lx + dx, 25 - up, 3, 2); });

  // tail: a thick curve rising from the back
  x.lineCap = 'round'; x.lineWidth = 3; x.strokeStyle = col('o');
  x.beginPath(); x.moveTo(9, 15); x.quadraticCurveTo(2 + tail * 2, 12, 4 + tail * 3, 3); x.stroke();
  x.strokeStyle = col('d'); x.lineWidth = 3; x.beginPath(); x.moveTo(4 + tail * 3, 5); x.lineTo(4 + tail * 3, 3); x.stroke();

  fill('o', () => x.ellipse(19, 16, 11, 6.2, 0, 0, Math.PI * 2));                                  // body
  fill('w', () => x.ellipse(20, 20, 7, 2.4, 0, 0, Math.PI * 2));                                    // belly
  x.fillStyle = col('d'); [[14, 10], [18, 10], [22, 10]].forEach(([sx, sy]) => x.fillRect(sx, sy, 2, 4));   // stripes

  fill('o', () => { x.moveTo(26, 8); x.lineTo(28, 1); x.lineTo(31, 6); });                         // ears
  fill('o', () => { x.moveTo(33, 6); x.lineTo(36, 1); x.lineTo(37, 8); });
  x.fillStyle = col('p'); x.fillRect(28, 4, 1, 2); x.fillRect(35, 4, 1, 2);
  fill('o', () => x.arc(31.5, 10.5, 6.3, 0, Math.PI * 2));                                          // head
  fill('w', () => x.ellipse(34, 13.5, 3.4, 2.3, 0, 0, Math.PI * 2));                                // muzzle
  x.fillStyle = col('d'); x.fillRect(29, 4, 1, 2); x.fillRect(31, 4, 1, 2);                          // forehead stripes
  x.fillStyle = col('e');
  if (blink) x.fillRect(32, 10, 2, 1); else { x.fillRect(32, 9, 2, 3); x.fillStyle = col('h'); x.fillRect(33, 9, 1, 1); }
  x.fillStyle = col('p'); x.fillRect(36, 12, 1, 1);                                                  // nose
  return c;
}

// Snap every pixel to the palette (no anti-aliasing), then add a 1px dark outline.
function pixelate(src) {
  const w = src.width, h = src.height, x = src.getContext('2d');
  const img = x.getImageData(0, 0, w, h), d = img.data, keys = Object.keys(PAL);
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] < 110) { d[i * 4 + 3] = 0; continue; }
    let best = 'o', bd = 1e9;
    for (const k of keys) { const p = PAL[k], dd = (p[0] - d[i * 4]) ** 2 + (p[1] - d[i * 4 + 1]) ** 2 + (p[2] - d[i * 4 + 2]) ** 2; if (dd < bd) { bd = dd; best = k; } }
    const p = PAL[best]; d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2]; d[i * 4 + 3] = 255; solid[i] = 1;
  }
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = y * w + xx; if (solid[i]) continue;
    const n = (xx > 0 && solid[i - 1]) || (xx < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
    if (n) { d[i * 4] = PAL.k[0]; d[i * 4 + 1] = PAL.k[1]; d[i * 4 + 2] = PAL.k[2]; d[i * 4 + 3] = 255; }
  }
  x.putImageData(img, 0, 0);
  return src;
}

// A strip of 8-bit ground: grass on top, dirt with a brick-ish pattern below.
function drawGround() {
  const c = document.createElement('canvas'); c.width = VW; c.height = 14; const x = c.getContext('2d');
  x.fillStyle = '#c84c0c'; x.fillRect(0, 4, VW, 10);
  x.fillStyle = '#7c2c00';
  for (let yy = 6; yy < 14; yy += 4) for (let xx = (yy / 4) % 2 ? 0 : 4; xx < VW; xx += 8) x.fillRect(xx, yy, 2, 2);
  x.fillStyle = '#00a800'; x.fillRect(0, 2, VW, 3);
  x.fillStyle = '#58d854'; for (let xx = 0; xx < VW; xx += 4) x.fillRect(xx, xx % 8 ? 1 : 0, 2, 3);
  x.fillStyle = '#1a0f0a'; x.fillRect(0, 5, VW, 1);
  return c;
}
