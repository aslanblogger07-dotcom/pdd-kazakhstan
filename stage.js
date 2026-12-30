// Одна 3D-сцена на всё приложение: автомобиль на главной и ролики к вопросам.
// Ролики строятся по данным открытой базы (data/clips.json): метры, x на восток, y на север.
import * as T from './lib/three.module.js';
import { GLTFLoader } from './lib/jsm/GLTFLoader.js';
import { MeshoptDecoder } from './lib/jsm/meshopt_decoder.module.js';
import { createCity } from './city.js';
import { person, walk, stand, officer, rider, crossing, railLight, decoViews } from './deco.js';

const SKY = 0, LANE = 3.5, FAR = 150, ARMS = ['N', 'E', 'S', 'W'];
const DIR = { N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] }, OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const PAINT = { red: '#c4161d', blue: '#2f69b3', green: '#1e6b2b', yellow: '#f0b400', white: '#eceef0', gray: '#8a959d', orange: '#d9620a', black: '#1b1f23' };
const ARROW = { red: '#ff4d45', blue: '#3d8bff', green: '#35b34a', yellow: '#ffd21f', white: '#ffffff', gray: '#d4dce1', orange: '#ff9226', black: '#20252a' };
const ORDER = ['blue', 'red', 'green', 'yellow', 'gray', 'orange', 'white', 'black'];
const SIZE = { car: 4.6, truck: 7.5, tram: 12, ambulance: 5.4, police: 4.8, motorcycle: 2.2, bus: 12.2 }, WIDTH = { car: 2, truck: 2.5, tram: 2.6, ambulance: 2.1, police: 2, motorcycle: .8, bus: 2.6 };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k], right = h => [h[1], -h[0]], V = (p, y = 0) => new T.Vector3(p[0], y, -p[1]);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- геометрия перекрёстка
function layout(road) {
  const arms = {}; for (const a in road.arms) { const s = road.arms[a]; arms[a] = { in: s.lanes_in ?? 1, out: s.lanes_out ?? 1, center: s.center_line ?? ((s.lanes_out ?? 1) >= 1 ? 'dashed' : 'none'), lane: s.lane_line ?? 'dashed', stop: s.stop_line, give: s.give_way_line, zebra: s.crosswalk, tram: s.tram, arrows: s.lane_arrows || [], at: s.stop_line_dist }; }
  const g = (a, k) => arms[a]?.[k] || 0; let x0 = -Math.max(g('N', 'in'), g('S', 'out')) * LANE, x1 = Math.max(g('N', 'out'), g('S', 'in')) * LANE, y0 = -Math.max(g('W', 'in'), g('E', 'out')) * LANE, y1 = Math.max(g('E', 'in'), g('W', 'out')) * LANE;
  if (road.type === 'straight') { if (arms.N) y0 = y1 = 0; else x0 = x1 = 0; }
  const edge = { N: y1, S: -y0, E: x1, W: -x0 };
  const L = { arms, edge, box: [x0, y0, x1, y1], type: road.type, main: road.main || [], turns: road.tram_turns || [], walk: road.rural ? 0 : 2.5, through: road.solid_through };
  L.at = (a, along, across) => add(add([0, 0], DIR[a], edge[a] + along), right(DIR[OPP[a]]), across);
  L.inOff = (a, n) => (arms[a].in - n + .5) * LANE; L.outOff = (a, n) => -(arms[a].out - n + .5) * LANE;
  L.stop = a => arms[a].at ?? (arms[a].zebra ? 6 : 1);
  return L;
}
function pose(L, v) {
  const lane = v.lane || 1, a = v.arm; let across = v.outgoing ? L.outOff(a, lane) : L.inOff(a, lane);
  if (v.kind === 'tram') across = v.outgoing ? -LANE / 2 : LANE / 2;
  else if (v.kerb) { const e = L.arms[a][v.outgoing ? 'out' : 'in'] * LANE - WIDTH[v.kind] / 2 - .3; across = v.outgoing ? -e : e; }
  const h = DIR[v.outgoing ? a : OPP[a]], dist = v.dist ?? 3;
  return { h, across, front: L.at(a, v.outgoing ? dist + SIZE[v.kind] : dist, across) };
}
const mix = (ps, t) => { while (ps.length > 1) ps = ps.slice(1).map((p, i) => [ps[i][0] + (p[0] - ps[i][0]) * t, ps[i][1] + (p[1] - ps[i][1]) * t]); return ps[0]; };
function route(L, v) {
  const mv = v.move || 'none'; if (mv === 'none' || v.outgoing) return null;
  const a = v.arm, h = DIR[OPP[a]], r = right(h), { across } = pose(L, v), dist = v.dist ?? 3, inside = dist < .8;
  const start = L.at(a, inside ? dist - .8 : Math.max(dist - .8, 0), across), entry = inside ? start : L.at(a, 0, across), out = [start];
  const line = p => { const s = out.at(-1); for (let k = 1; k <= 4; k++) out.push(mix([s, p], k / 4)); }, curve = (...ps) => { const s = out.at(-1); for (let k = 1; k <= 14; k++) out.push(mix([s, ...ps], k / 14)); };
  const want = { straight: h, right: r, left: [-r[0], -r[1]], u_turn: DIR[a] }[mv], t = ARMS.find(q => DIR[q][0] === want[0] && DIR[q][1] === want[1]);
  if (!L.arms[t] && mv !== 'u_turn') return null;
  if (v.kind === 'tram') {
    if (mv === 'straight') { line(L.at(t, 0, -LANE / 2)); line(L.at(t, 8, -LANE / 2)); }
    else { const p1 = L.at(a, 0, LANE / 2), p2 = L.at(t, 0, -LANE / 2); line(p1); curve(a === 'N' || a === 'S' ? [p1[0], p2[1]] : [p2[0], p1[1]], p2); line(L.at(t, 4, -LANE / 2)); }
  } else if (mv === 'straight') {
    let ob = -across; if (!v.kerb) { ob = Infinity; for (let k = 1; k <= L.arms[t].out; k++) { const o = L.outOff(t, k); if (Math.abs(o + across) < Math.abs(ob + across)) ob = o; } }
    line(entry); line(L.at(t, 0, ob)); line(L.at(t, 8, ob));
  } else if (mv === 'u_turn') {
    const ob = L.outOff(a, L.arms[a].out), R = Math.max(5, (L.arms[OPP[a]] ? L.edge[OPP[a]] : 4) + L.edge[a] - 1), ex = L.at(a, 0, ob); line(entry); curve(add(entry, h, R), add(ex, h, R), ex); line(L.at(a, 4, ob));
  } else {
    const ob = L.outOff(t, mv === 'right' ? 1 : L.arms[t].out), rb = right(DIR[OPP[t]]), c = [r[0] * across + rb[0] * ob, r[1] * across + rb[1] * ob], ex = L.at(t, 0, ob); line(entry);
    if (v.tight) curve(mix([entry, c], .4), mix([ex, c], .4), ex); else curve(c, ex); line(L.at(t, 4, ob));
  }
  return out.filter((p, i) => !i || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > .05);
}

export function createStage(meta) {
  const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.toneMapping = T.ACESFilmicToneMapping;
  const cam = new T.PerspectiveCamera(30, 1, .4, 600), pm = new T.PMREMGenerator(gl);
  // студийный свет: большие световые панели
  const studio = (amb, panels) => { const s = new T.Scene(), box = new T.Mesh(new T.BoxGeometry(24, 12, 24), new T.MeshBasicMaterial({ color: amb, side: T.BackSide })); box.position.y = 4; s.add(box); for (const [w, h, x, y, z, k] of panels) { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, .5, 0); s.add(m); } const t = pm.fromScene(s, .015).texture; return t; };
  const envHero = studio(0x30343a, [[5, 14, 0, 9, 0, 7], [2.2, 12, -10, 4.5, 0, 5], [2.2, 12, 10, 4.5, 0, 5], [14, 1.6, 0, 3.4, 11, 6], [14, 1.6, 0, 3.4, -11, 6]]);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const city = createCity(loader, pm), cache = {}, model = n => cache[n] ||= loader.loadAsync(`models/${n}.glb`).then(g => { g.scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); const b = new T.Box3().setFromObject(g.scene); g.scene.userData.size = b.getSize(new T.Vector3()); g.scene.userData.box = b; return g.scene; }).catch(e => { delete cache[n]; throw e; });

  let views = null, host = null, scene = null, step = null, raf = 0, prev = 0, on = true, live = 0;
  const size = () => { if (!host) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; gl.setPixelRatio(Math.min(devicePixelRatio, scene !== hero && matchMedia('(pointer: coarse)').matches ? 1.6 : 2)); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (views?.grid) for (const v of views) { v.cam.aspect = v.r[2] * w / (v.r[3] * h); v.fit(); } wake(.2); };
  const ro = new ResizeObserver(size), io = new IntersectionObserver(es => { on = es.at(-1).isIntersecting; if (on) wake(.2); });
  const frame = now => { raf = 0; if (!scene) return; const dt = Math.min(.05, (now - prev) / 1000); prev = now; const more = step?.(dt, now); if (views) paint(); else gl.render(scene, cam); if (on && (more || now < live)) next(); };
  const paint = () => { const w = host.clientWidth, h = host.clientHeight; gl.setScissorTest(true); if (!views.grid) { gl.setViewport(0, 0, w, h); gl.setScissor(0, 0, w, h); gl.render(scene, cam); } else { gl.setClearColor(views.dark ? 0x000000 : 0xffffff, 1); gl.setScissor(0, 0, w, h); gl.clear(); }
    for (const v of views) { let [x, y, a, b] = v.r; x = Math.round(x * w); y = Math.round(y * h); a = Math.round(a * w); b = Math.round(b * h); if (!views.grid) { gl.setScissor(x - 3, y - 3, a + 6, b + 6); gl.setClearColor(0xffffff, 1); gl.clear(); } gl.setViewport(x, y, a, b); gl.setScissor(x, y, a, b); gl.render(v.s, v.cam); } gl.setScissorTest(false); gl.setViewport(0, 0, w, h); };
  const next = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };
  const wake = (s = .1) => { live = Math.max(live, performance.now() + s * 1000); if (!raf) prev = performance.now() - 16; next(); };
  document.addEventListener('visibilitychange', () => wake());
  const attach = h => { if (host !== h) { ro.disconnect(); io.disconnect(); host = h; h.prepend(canvas); ro.observe(h); io.observe(h); } on = true; size(); };

  // ---------- автомобиль на главной
  let hero = null, spin = 0, vel = 0, drag = null;
  async function showHero(h) {
    const m = await model('hero');
    if (!hero) {
      hero = new T.Scene(); hero.environment = envHero; hero.environmentIntensity = 1; const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(3, 7, 2.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 9; key.shadow.blurSamples = 20; Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 }); key.shadow.bias = -.0004; hero.add(key);
      const g = new T.Group(); g.add(m); const b = m.userData.box, c = b.getCenter(new T.Vector3()); m.position.set(-c.x, -b.min.y, -c.z); hero.add(g); hero.userData.g = g;
      const sh = new T.Mesh(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .22 })); sh.receiveShadow = true; hero.add(sh);
      // мягкая тень под днищем
      const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), x = cv.getContext('2d'), gr = x.createRadialGradient(128, 128, 20, 128, 128, 126); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(.55, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
      const ao = new T.Mesh(new T.PlaneGeometry(3.1, 5.3).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false })); ao.position.y = .004; g.add(ao);
      canvas.addEventListener('pointerdown', e => { if (scene !== hero) return; drag = e.clientX; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', e => { if (drag == null) return; vel = (e.clientX - drag) * .008; spin += vel; drag = e.clientX; wake(.3); }); for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; wake(.3); });
      spin = .72;
    }
    views = null; badges(); scene = hero; gl.toneMapping = T.ACESFilmicToneMapping; gl.setClearColor(0, 0); gl.toneMappingExposure = 1.05; attach(h); let intro = calm.matches ? 1 : 0;
    step = dt => {
      intro = Math.min(1, intro + dt / 1.9); const e = 1 - Math.pow(1 - intro, 4); if (drag == null) { vel *= Math.exp(-dt * 3); spin += vel + (calm.matches ? 0 : dt * .1); }
      hero.userData.g.rotation.y = spin - (1 - e) * 1.5; const a = cam.aspect; cam.fov = 24; const d = Math.max(9.2, 15.5 / Math.max(.8, a)) * (1 + (1 - e) * .25); cam.position.set(0, 1.55 + (1 - e) * 1.2, d); cam.lookAt(0, .52, 0); cam.updateProjectionMatrix(); return !calm.matches || Math.abs(vel) > .0004 || intro < 1;
    };
    wake(.5);
  }

  // ---------- ролик
  let M = null;
  const mats = () => M ||= (() => {
    const std = (o) => new T.MeshStandardMaterial({ roughness: .95, ...o });
    return { kerb: std({ color: 0xa9a9a4 }), mark: std({ color: 0xffffff, roughness: .7, emissive: 0xffffff, emissiveIntensity: .12, polygonOffset: true, polygonOffsetFactor: -2 }), rail: new T.MeshStandardMaterial({ color: 0xa4a9ad, metalness: .8, roughness: .35 }), steel: new T.MeshStandardMaterial({ color: 0x80878d, metalness: .5, roughness: .45 }), back: std({ color: 0x9aa0a5, roughness: .6 }), house: std({ color: 0x1a1d20, roughness: .45 }), visor: std({ color: 0x14171a, roughness: .5, side: T.DoubleSide }) };
  })();
  let atlas = null, signMat = null;
  const signs = () => atlas ||= new T.TextureLoader().loadAsync('data/signs.webp').then(t => { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; signMat = new T.MeshStandardMaterial({ map: t, alphaTest: .5, roughness: .5, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .22 }); return t; });
  const signUV = (g, code) => { const i = meta.signs.indexOf(code), u = g.attributes.uv, x = i % meta.cols, y = Math.floor(i / meta.cols); for (let k = 0; k < u.count; k++) u.setXY(k, (x + u.getX(k)) / meta.cols, 1 - (y + 1 - u.getY(k)) / meta.rows); return g; };
  const canvasTex = (w, h, f) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); f(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  const FONT = '-apple-system, "SF Pro Text", Inter, system-ui, sans-serif';

  let glowMat = null; const glow = () => glowMat ||= new T.SpriteMaterial({ map: canvasTex(128, 128, x => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 62); g.addColorStop(0, '#fff3c4'); g.addColorStop(.16, '#ffb21e'); g.addColorStop(.34, 'rgba(255,130,0,.55)'); g.addColorStop(1, 'rgba(255,110,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, toneMapped: false, fog: false });

  const badges = (list = []) => { host?.querySelectorAll('.vn').forEach(e => e.remove()); return list; };
  // общие заготовки для сцен с людьми и разметкой
  let extra = null; const kit = (C, words) => { const m = { ...mats(), ...C.mat }, std = o => new T.MeshStandardMaterial({ roughness: .9, ...o });
    extra ||= { gravel: std({ map: C.mat.road.map, normalMap: C.mat.road.normalMap, color: new T.Color(2.3, 1.95, 1.45) }), wood: std({ color: 0x6d5140 }), plank: std({ color: 0x9a8a7a, map: C.mat.road.map, emissive: 0x6b5d50, emissiveIntensity: .3 }), lawn: std({ map: C.mat.grass.map, normalMap: C.mat.grass.normalMap }), yellow: std({ color: 0xffd21a, emissive: 0xffc400, emissiveIntensity: .15, polygonOffset: true, polygonOffsetFactor: -2 }), concrete: std({ color: 0xc9cac5, normalMap: C.mat.road.normalMap, emissive: 0x9a9c98, emissiveIntensity: .35 }), white: std({ color: 0xf4f5f3, roughness: .6 }), cone: new T.ConeGeometry(.2, .7, 20).translate(0, .35, 0), coneMat: std({ color: 0xff5a0a, roughness: .5 }) }; m.gravel = extra.gravel;
    const maker = (s, trash) => { const flat = (pts, mat, y) => { const g = new T.ShapeGeometry(new T.Shape(pts.map(p => new T.Vector2(...p)))); g.rotateX(-Math.PI / 2); const P = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / 3.2, P.getZ(i) / 3.2); const q = new T.Mesh(g, mat); q.position.y = y; q.receiveShadow = true; s.add(q); trash.push(g); return q; }, slab = (p0, p1, mat, ht) => { const w = Math.abs(p1[0] - p0[0]), d = Math.abs(p1[1] - p0[1]); if (w < .01 || d < .01) return; const g = new T.BoxGeometry(w, ht, d), P = g.attributes.position, c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]; for (let i = 0; i < P.count; i++) g.attributes.uv.setXY(i, (P.getX(i) + c[0]) / 2.6, (P.getZ(i) - c[1]) / 2.6); const q = new T.Mesh(g, mat); q.position.copy(V(c, ht / 2 - .02)); q.receiveShadow = true; s.add(q); trash.push(g); }, box = (w, h, d, x, y, z, mat) => { const q = new T.Mesh(new T.BoxGeometry(w, h, d), mat); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; s.add(q); trash.push(q.geometry); return q; }; return { flat, slab, box }; };
    return { ...extra, m, C, city, model, canvasTex, glow, V, PAINT, words, layout, maker, K: { DIR, ARMS, OPP, LANE, right }, tag,
      air(s, trash) { s.background = C.sky; s.environment = C.env; s.environmentIntensity = 1; s.backgroundIntensity = 1.2; s.fog = new T.Fog(0xc3d3e6, 60, 330); maker(s, trash).flat([[-300, -300], [300, -300], [300, 300], [-300, 300]], m.grass, -.03).renderOrder = -1; },
      sun(s, look, dir) { const l = new T.DirectionalLight(0xfff1dc, 3); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0004; l.shadow.normalBias = .03; Object.assign(l.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 5, far: 150 }); s.add(l, l.target); l.target.position.copy(look); l.position.copy(look).add(new T.Vector3(-dir[1] * 24 - dir[0] * 16, 42, -(dir[0] * 24) + dir[1] * 16)); l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; },
      street(s, L, mk, m) { const half = LANE; mk.flat([[-half, -150], [half, -150], [half, 150], [-half, 150]], m.road, 0); if (L.walk) for (const k of [-1, 1]) { mk.slab([k * (half + .18), -150], [k * (half + L.walk), 150], m.walk, .15); mk.slab([k * half, -150], [k * (half + .18), 150], m.kerb, .15); } for (let y = -60; y < 90; y += 6) mk.flat([[-.07, y], [.07, y], [.07, y + 3], [-.07, y + 3]], m.mark, .008); },
      car(src, col, kind, trash) { const g = new T.Group(); if (kind === 'tram') { const h = src.userData.size.x / 2; for (const b of [0, 1]) { const o = painted(src, col, trash); o.position.x = b ? -h : h; if (b) o.rotation.y = Math.PI; g.add(o); } } else g.add(painted(src, col, trash)); return g; },
      sign(s, p, n, code, trash) { const g = signUV(new T.PlaneGeometry(1.35, 1.35), code), q = new T.Mesh(g, signMat); q.position.copy(V(add(p, n, .07), 2.6)); q.lookAt(V(add(p, n, 9), 2.6)); q.castShadow = true; const st = new T.Mesh(new T.CylinderGeometry(.045, .045, 2.9, 10), m.steel); st.position.copy(V(p, 1.45)); st.castShadow = true; s.add(q, st); trash.push(g, st.geometry); },
      head(ped, lit) { const g = new T.Group(), list = ped ? ['red', 'green'] : ['red', 'yellow', 'green'], c = { red: '#ff2d20', yellow: '#ffb300', green: '#19e06a' }, n = list.length, put = (geo, mat, x, y, z) => { const q = new T.Mesh(geo, mat); q.position.set(x, y, z); q.castShadow = true; g.add(q); }; put(new T.CylinderGeometry(.045, .045, 3.1, 10), m.steel, 0, 1.55, -.1); put(new T.BoxGeometry(.46, n * .42, .3), m.house, 0, 3.4, 0); list.forEach((k, i) => { const y = 3.4 + (n - 1) * .2 - i * .4; put(new T.CircleGeometry(.155, 24), new T.MeshBasicMaterial({ color: new T.Color(c[k]).multiplyScalar(k === lit ? 1.6 : .12), toneMapped: false }), 0, y, .156); put(new T.CylinderGeometry(.185, .185, .24, 20, 1, true, Math.PI * .5, Math.PI).rotateX(Math.PI / 2), m.visor, 0, y, .26); }); return g; }
    }; };
  const painted = (src, col, trash) => { const o = src.clone(true); o.traverse(e => { if (e.isMesh && (e.material.name === 'paint' || e.material.name === 'lower')) { const p = new T.MeshPhysicalMaterial({ color: PAINT[col], metalness: .55, roughness: .38, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.25 }); trash.push(p); e.material = p; } else if (e.isMesh && /glass/i.test(e.material.name)) { e.material = e.material.clone(); e.material.roughness = .06; e.material.metalness = .4; e.material.color.set(0x2a333b); e.material.envMapIntensity = 1.6; trash.push(e.material); } else if (e.isMesh && e.material.name === 'red') { e.material = e.material.clone(); e.material.emissive.set(0xff1408); e.material.emissiveIntensity = 1.6; trash.push(e.material); } }); return o; };
  const tag = (g, text, y, trash, x0 = 0) => { const wide = text.length > 1, t = canvasTex(wide ? 220 : 128, 128, x => { x.fillStyle = wide ? '#0071e3' : '#fff'; x.beginPath(); x.roundRect(8, 8, (wide ? 220 : 128) - 16, 112, 56); x.fill(); x.fillStyle = wide ? '#fff' : '#1d1d1f'; x.font = `600 68px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, wide ? 110 : 64, 69); }), sp = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.position.set(x0, y, 0); sp.scale.set(wide ? 1.55 : 1.25, wide ? .9 : 1.25, 1); sp.renderOrder = 9; g.add(sp); trash.push(t, sp.material); };

  let token = 0;
  async function showDeco(h, clip, words) {
    const my = ++token, [C] = await Promise.all([city.load(), signs()]); if (my !== token) return false;
    const list = await decoViews(kit(C, words), clip); if (my !== token) { list.forEach(v => v.trash.forEach(o => o.dispose())); return false; }
    clear(); scene = list[0].s; scene.userData.trash = list.flatMap(v => v.trash); gl.toneMapping = T.NeutralToneMapping; gl.toneMappingExposure = 1.08; const n = list.length, g = .006;
    list.forEach((v, i) => { v.r = n === 4 ? [i % 2 * (.5 + g / 2), i < 2 ? .5 + g : 0, .5 - g / 2, .5 - g] : [i * (1 + g) / n, 0, (1 + g) / n - g, 1]; }); views = list; views.grid = true; views.dark = matchMedia('(prefers-color-scheme: dark)').matches; badges(); attach(h); badges();
    if (n > 1 && list[0].n && !clip.hands) list.forEach((v, i) => { const b = document.createElement('span'); b.className = 'vn'; b.textContent = v.n; b.style.left = `calc(${v.r[0] * 100}% + 12px)`; h.append(b); });
    const bl = list.flatMap(v => v.blink); step = (dt, now) => { for (const [o, ph, hz] of bl) o.visible = calm.matches || (now / 1000 * hz + ph) % 1 < .55; return !calm.matches && bl.length > 0; }; scene.userData.replay = () => wake(.2); wake(.3); return true;
  }
  async function showClip(h, clip, words) {
    if (clip.v || clip.light || clip.side || clip.hands || clip.load) return showDeco(h, clip, words);
    const my = ++token, L = layout(clip.road), cars = clip.vehicles || [], CAR = ['sedan', 'suv', 'estate', 'compact']; let n = 0;
    const names = cars.map(v => v.kind === 'car' ? CAR[n++ % 4] : v.kind === 'tram' ? 'tram-cab' : v.kind);
    const moto = cars.some(v => v.kind === 'motorcycle'), [C, folk, ...loaded] = await Promise.all([city.load(), Promise.all([clip.pedestrians || moto ? model('man') : 0, clip.pedestrians ? model('woman') : 0, clip.controller ? model('officer') : 0]), ...names.map(model), signs()]); if (my !== token) return false; const X = kit(C, words), m = { ...X.m }; if (clip.road.mud) { m.road = m.road.clone(); m.road.color.set(0x8a6238); m.mark = m.road; }
    const s = new T.Scene(), trash = []; s.background = C.sky; s.environment = C.env; s.environmentIntensity = 1; s.backgroundIntensity = 1.2; s.fog = new T.Fog(0xc3d3e6, 60, 330);
    const sun = new T.DirectionalLight(0xfff1dc, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 5, far: 150 }); s.add(sun, sun.target); const blink = [];
    const flat = (pts, mat, y) => { const g = new T.ShapeGeometry(new T.Shape(pts.map(p => new T.Vector2(...p)))); g.rotateX(-Math.PI / 2); const P = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / 3.2, P.getZ(i) / 3.2); const q = new T.Mesh(g, mat); q.position.y = y; q.receiveShadow = true; s.add(q); trash.push(g); return q; };
    const band = (a, x0, x1, l0, l1, mat, y) => flat([L.at(a, l0, x0), L.at(a, l0, x1), L.at(a, l1, x1), L.at(a, l1, x0)], mat, y);
    const slab = (p0, p1, mat, ht) => { const w = Math.abs(p1[0] - p0[0]), d = Math.abs(p1[1] - p0[1]); if (w < .01 || d < .01) return; const g = new T.BoxGeometry(w, ht, d), P = g.attributes.position, c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]; for (let i = 0; i < P.count; i++) g.attributes.uv.setXY(i, (P.getX(i) + c[0]) / 2.6, (P.getZ(i) - c[1]) / 2.6); const q = new T.Mesh(g, mat); q.position.copy(V(c, ht / 2 - .02)); q.receiveShadow = true; s.add(q); trash.push(g); };
    flat([[-300, -300], [300, -300], [300, 300], [-300, 300]], m.grass, -.03).renderOrder = -1;
    const [x0, y0, x1, y1] = L.box; if (x1 > x0 && y1 > y0) flat([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], m.road, 0);
    for (const a of ARMS) {
      const q = L.arms[a], W = L.walk;
      if (!q) { if (W && L.type !== 'straight') { const u = DIR[a], r = right(u), e = L.edge[a], lo = u[0] ? y0 : x0, hi = u[0] ? y1 : x1, P = (k, t) => u[0] ? [u[0] * k, t] : [t, u[1] * k]; slab(P(e + .18, lo - W), P(e + W, hi + W), m.walk, .15); slab(P(e, lo), P(e + .18, hi), m.kerb, .15); } continue; }
      band(a, -q.out * LANE, q.in * LANE, 0, FAR, m.road, 0);
      if (W) for (const sd of [-1, 1]) { const e = (sd < 0 ? q.out : q.in) * LANE; slab(L.at(a, 0, sd * (e + .18)), L.at(a, FAR, sd * (e + W)), m.walk, .15); slab(L.at(a, .18, sd * e), L.at(a, FAR, sd * (e + .18)), m.kerb, .15); }
      // разметка
      const Y = .008, stop = L.stop(a), start = L.type === 'straight' ? 0 : q.stop || q.give ? stop + .6 : .5, ph = L.type === 'straight' && (a === 'S' || a === 'W') ? 3 : 0, dash = (x, from, w) => { for (let k = from; k < 70; k += 6) band(a, x - w / 2, x + w / 2, k, k + 3, m.mark, Y); };
      if (q.center === 'solid') band(a, -.08, .08, start, FAR, m.mark, Y); else if (q.center === 'double') for (const d of [-.17, .17]) band(a, d - .07, d + .07, start, FAR, m.mark, Y); else if (q.center === 'dashed') dash(0, start + ph, .15);
      for (let k = 1; k < q.in; k++) q.lane === 'solid' ? band(a, k * LANE - .07, k * LANE + .07, start, FAR, m.mark, Y) : dash(k * LANE, start + ph, .14);
      for (let k = 1; k < q.out; k++) dash(-k * LANE, L.type === 'straight' ? ph : .5, .14);
      if (q.zebra) for (let x = -q.out * LANE + .25; x + .5 <= q.in * LANE - .1; x += 1) band(a, x, x + .5, 1, 5, m.mark, Y);
      if (q.stop) band(a, .1, q.in * LANE - .1, stop, stop + .4, m.mark, Y);
      if (q.give) { const w = q.in * LANE - .2, c = Math.max(3, Math.floor(w / .95)), st = w / c; for (let k = 0; k < c; k++) { const x = .2 + k * st; flat([L.at(a, stop, x), L.at(a, stop, x + st - .2), L.at(a, stop + 1.4, x + (st - .2) / 2)], m.mark, Y); } }
      q.arrows.slice(0, q.in).forEach((code, i) => { const S = [[-.12, 0], [.12, 0], [.12, 2.4], [.4, 2.4], [0, 3.4], [-.4, 2.4], [-.12, 2.4]], R = [[-.12, 0], [.12, 0], [.12, 1.6], [.8, 1.6], [.8, 1.3], [1.4, 1.75], [.8, 2.2], [.8, 1.9], [-.12, 1.9]], put = p => flat(p.map(([x, y]) => L.at(a, stop + 7 - y, L.inOff(a, i + 1) + x)), m.mark, Y); if (code?.includes('s')) put(S); if (code?.includes('r')) put(R); if (code?.includes('l')) put(R.map(([x, y]) => [-x, y]).reverse()); });
      // рельсы
      if (q.tram) { const both = L.arms[OPP[a]]?.tram; for (const t of [-LANE / 2, LANE / 2]) for (const r of [-.76, .76]) band(a, t + r - .05, t + r + .05, both ? -L.edge[a] : 0, FAR, m.rail, .012); }
    }
    for (const [a, b] of L.turns) for (const r of [-.76, .76]) { const o = LANE / 2 + r, p1 = L.at(a, 0, o), p2 = L.at(b, 0, -o), c = a === 'N' || a === 'S' ? [p1[0], p2[1]] : [p2[0], p1[1]]; ribbon([...Array(17)].map((_, k) => mix([p1, c, p2], k / 16)), .1, m.rail, .013); }
    if (L.through) { const a = ARMS.find(q => L.arms[q] && L.arms[OPP[q]]); band(a, -.08, .08, -2 * L.edge[a] - .6, .6, m.mark, .008); }
    function ribbon(ps, w, mat, y, head = 0) { const P = [], I = []; ps.forEach((p, i) => { const q = ps[Math.min(i + 1, ps.length - 1)], o = ps[Math.max(i - 1, 0)], d = [q[0] - o[0], q[1] - o[1]], l = Math.hypot(...d) || 1, r = right([d[0] / l, d[1] / l]); for (const k of [-1, 1]) { const c = add(p, r, k * w / 2); P.push(c[0], y, -c[1]); } if (i) { const b = i * 2; I.push(b - 2, b - 1, b, b, b - 1, b + 1); } });
      if (head) { const e = ps.at(-1), o = ps.at(-3), l = Math.hypot(e[0] - o[0], e[1] - o[1]), d = [(e[0] - o[0]) / l, (e[1] - o[1]) / l], r = right(d), b = P.length / 3; for (const c of [add(e, r, -head), add(e, r, head), add(e, d, head * 1.7)]) P.push(c[0], y, -c[1]); I.push(b, b + 1, b + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const q = new T.Mesh(g, mat); q.receiveShadow = mat === m.rail; s.add(q); trash.push(g); return q; }

    // машины
    const free = ORDER.filter(c => !cars.some(v => v.color === c)), movers = [], arrows = [], pts = [], tags = [];
    let you = null;
    cars.forEach((v, i) => {
      const src = loaded[i], g = new T.Group(), { h: hd, front } = pose(L, v), col = v.kind === 'tram' ? v.color || 'yellow' : v.color || free.shift() || 'gray', body = new T.Group(), half = src.userData.size.x / 2;
      const put = (x, back) => { const o = src.clone(true); o.position.x = x; if (back) o.rotation.y = Math.PI; o.traverse(e => { if (e.isMesh && (e.material.name === 'paint' || e.material.name === 'lower')) { e.material = e.material.clone(); e.material.color.set(PAINT[col]); const pm2 = new T.MeshPhysicalMaterial({ color: e.material.color, metalness: .55, roughness: .38, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.25 }); trash.push(e.material, pm2); e.material = pm2; } else if (e.isMesh && /glass/i.test(e.material.name)) { e.material = e.material.clone(); e.material.roughness = .06; e.material.metalness = .4; e.material.color.set(0x2a333b); e.material.envMapIntensity = 1.6; trash.push(e.material); } else if (e.isMesh && e.material.name === 'red') { e.material = e.material.clone(); e.material.emissive.set(0xff1408); e.material.emissiveIntensity = 1.6; trash.push(e.material); } }); body.add(o); };
      if (v.kind === 'motorcycle') { const q = rider(X, src, folk[0], null, false, false); q.g.position.x = -1.08; body.add(q.g); } else put(-half); if (v.kind === 'tram') put(-half * 3, true); g.add(body); g.rotation.y = Math.atan2(hd[1], hd[0]); g.position.copy(V(front)); s.add(g);
      const bike = v.kind === 'motorcycle', len = bike ? 2.2 : v.kind === 'tram' ? half * 4 : half * 2, wd = bike ? .22 : src.userData.size.z / 2 - .12, top = bike ? 1.85 : src.userData.size.y;
      const run = v.kerb || v.move === 'none' ? 0 : v.outgoing ? 9 : 17; movers.push({ g, front: V(front), dir: V(hd), run });
      if (v.signal === 'left' || v.signal === 'right') for (const x of [-.2, .04 - len]) { const l = new T.Sprite(glow()); l.scale.setScalar(1.15); l.position.set(x, .74, (v.signal === 'left' ? -1 : 1) * wd * .86); l.renderOrder = 3; g.add(l); blink.push([l, 0, 1.5]); }
      if (v.beacon) [-1, 1].forEach((k, j) => { const l = new T.Mesh(new T.SphereGeometry(.16, 12, 8), new T.MeshBasicMaterial({ color: v.beacon === 'orange' ? new T.Color(3, 1.2, .05) : v.beacon === 'blue_red' && j ? new T.Color(3, .1, .1) : new T.Color(.2, .7, 4), toneMapped: false })); l.position.set(-len * .42, top + .03, k * .4); g.add(l); blink.push([l, j * .5, 2.6]); });
      const p = route(L, v); if (p) { const c = ARROW[col], a = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), b = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false }), q1 = ribbon(p, .62, a, .03, .78), q2 = ribbon(p, .36, b, .036, .56); q1.renderOrder = 1; q2.renderOrder = 2; arrows.push(a, b); trash.push(a, b); pts.push(V(p.at(-1), 0)); }
      const text = v.role === 'you' ? words.you : v.label; if (v.role === 'you') you = { p: front, h: hd };
      if (text) { const wide = text.length > 1, t = canvasTex(wide ? 220 : 128, 128, x => { x.fillStyle = wide ? '#0071e3' : '#fff'; x.beginPath(); x.roundRect(8, 8, (wide ? 220 : 128) - 16, 112, 56); x.fill(); x.fillStyle = wide ? '#fff' : '#1d1d1f'; x.font = `600 68px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, wide ? 110 : 64, 69); }); const sp = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.position.set(-len * .45, top + 1.15, 0); sp.scale.set(wide ? 1.55 : 1.25, wide ? .9 : 1.25, 1); sp.renderOrder = 9; g.add(sp); trash.push(t, sp.material); }
      pts.push(V(front, top + 1), V(add(front, hd, -Math.min(len, 9)), 0));
    });

    const walkers = []; (clip.pedestrians || []).forEach((v, i) => { const g = person(folk[i % 2]), d = DIR[v.heading]; g.rotation.y = Math.atan2(d[0], -d[1]); g.position.copy(V(v.at, .01)); s.add(g); g.updateMatrixWorld(true); walk(g, 1); walkers.push({ g, at: V(v.at, .01), d: V(d) }); pts.push(V(v.at, 1.95)); });
    let cop = null; const hub = clip.controller; if (hub) { cop = person(folk[2]); const d = DIR[hub.facing]; cop.rotation.y = Math.atan2(d[0], -d[1]); s.add(cop); cop.updateMatrixWorld(true); officer(cop, hub.pose, hub.tool, X); pts.push(new T.Vector3(0, 2.4, 0)); }
    const rw = clip.railway; let post = null; if (rw) { const y = L.at(rw.arm, rw.dist, 0)[1]; crossing({ ...X, flat }, s, y, LANE, rw.barrier, trash); if (rw.signal && rw.signal !== 'none') for (const k of [-1, 1]) { const p = [-k * (LANE + 1.1), y + k * 4.6], n = [0, k]; railLight(X, s, p, n, rw.signal, blink, trash); if (k < 0) { post = p; pts.push(V(p, 3.6)); } } }

    // камера: за вашей машиной или сверху
    const vc = [...(clip.view?.center || [0, 0])], look = new T.Vector3(), eye = new T.Vector3(), dir = you ? you.h : hub && !cars.length ? DIR[OPP[hub.facing]] : [0, 1]; if (hub && !you) { vc[0] = vc[1] = 0; } else if (rw && !you) vc[0] = 0;
    let chase = !!you, vw = hub && !you ? cars.length ? 30 : 17 : clip.view?.width || 44;
    const drive = clip.sign && L.at('S', 9.5, LANE * .5), aim = k => { if (drive) { eye.copy(V(drive, 1.95)); look.copy(V([drive[0] + 1.35, drive[1] + 9], 2.35)); } else if (chase) { const r = right(dir); eye.copy(V(add(add(you.p, dir, -11.5 * k), r, -1.9 * k), 4.7 * k)); look.copy(V(add(add(you.p, dir, 11), r, -.9), .7)); } else { const r = right(dir), w = vw; eye.copy(V(add(add(vc, dir, -w * .56 * k), r, w * .1 * k), w * .3 * k)); look.copy(V(add(vc, dir, w * .1), 0)); } };
    cam.fov = drive ? 40 : you ? 44 : 36;

    // знаки и светофоры; повёрнутые от камеры дублируются выноской над стойкой
    const facing = a => DIR[a][0] * dir[0] + DIR[a][1] * dir[1] < -.5, stick = (p, ht) => { const q = new T.Mesh(new T.CylinderGeometry(.045, .045, ht, 10), m.steel); q.position.copy(V(p, ht / 2)); q.castShadow = true; s.add(q); trash.push(q.geometry); };
    const callout = (p, y, w, hh, draw) => { const px = 150, t = canvasTex((w + .3) * px, (hh + .55) * px, x => { const W = (w + .3) * px, H = (hh + .3) * px; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(2, 2, W - 4, H - 4, 26); x.fill(); x.beginPath(); x.moveTo(W / 2 - 16, H - 4); x.lineTo(W / 2 + 16, H - 4); x.lineTo(W / 2, H + 24); x.fill(); x.save(); x.translate(.15 * px, .15 * px); draw(x, w * px, hh * px); x.restore(); }), sp = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, fog: false })); sp.scale.set(w + .3, hh + .55, 1); sp.center.set(.5, 0); sp.position.copy(V(p, y)); sp.renderOrder = 8; s.add(sp); trash.push(t, sp.material); pts.push(V(p, y + hh)); };
    const img = loaded.at(-1).image, cw = img.width / meta.cols, ch = img.height / meta.rows;
    const plate = (x, w, hh, a) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.strokeStyle = '#111'; x.lineWidth = hh * .04; x.strokeRect(hh * .04, hh * .04, w - hh * .08, hh * .92); const k = ARMS.indexOf(OPP[a]), D = [[0, -1], [1, 0], [0, 1], [-1, 0]]; for (const mn of [0, 1]) for (const q in L.arms) if (+L.main.includes(q) === mn) { const d = D[(ARMS.indexOf(q) - k + 4) % 4]; x.lineWidth = hh * (mn ? .15 : .055); x.beginPath(); x.moveTo(w / 2, hh / 2); x.lineTo(w / 2 + d[0] * hh * .38, hh / 2 + d[1] * hh * .38); x.stroke(); } };
    for (const g of clip.signs || []) {
      const a = g.arm, p = L.at(a, g.dist ?? 4, L.arms[a].in * LANE + 1.2), S = 1.35, own = g.number && canvasTex(256, 256, x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.strokeStyle = '#d3202a'; x.lineWidth = 32; x.beginPath(); x.arc(128, 128, 106, 0, 7); x.stroke(); x.fillStyle = '#15181b'; x.font = `700 112px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(g.number, 128, 135); }), pl = g.plates?.includes('7.13'), low = pl ? 2.75 : 2.3, H = low + S / 2; stick(p, H + .3);
      const pg = signUV(new T.PlaneGeometry(S, S), g.code), q = new T.Mesh(own ? new T.PlaneGeometry(S * .94, S * .94) : pg, own ? new T.MeshStandardMaterial({ map: own, alphaTest: .5, roughness: .5, emissiveMap: own, emissive: 0xffffff, emissiveIntensity: .22 }) : signMat), n = DIR[a]; q.position.copy(V(add(p, n, .07), H)); q.lookAt(V(add(p, n, 9), H)); q.castShadow = true; s.add(q); trash.push(pg); const bk = new T.Mesh(pg, new T.MeshStandardMaterial({ color: 0x8d9499, side: T.BackSide, alphaMap: null, map: signMat.map, alphaTest: .5, emissive: 0x8d9499, emissiveIntensity: .35 })); bk.material.onBeforeCompile = z => { z.fragmentShader = z.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a*=texture2D(map,vMapUv).a;'); }; bk.position.copy(q.position); bk.quaternion.copy(q.quaternion); s.add(bk); trash.push(bk.material);
      if (pl) { const t = canvasTex(256, 192, x => plate(x, 256, 192, a)), mt = new T.MeshStandardMaterial({ map: t, side: T.DoubleSide, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .2 }), pq = new T.Mesh(new T.PlaneGeometry(.95, .71), mt); pq.position.copy(V(add(p, n, .07), low - .42)); pq.quaternion.copy(q.quaternion); s.add(pq); trash.push(t, mt); }
      if (!facing(a)) { const i = meta.signs.indexOf(g.code); callout(p, H + .85, 1.7, pl ? 3 : 1.7, (x, w) => { if (own) return x.drawImage(own.image, 0, 0, w, w); x.drawImage(img, i % meta.cols * cw, Math.floor(i / meta.cols) * ch, cw, ch, 0, 0, w, w); if (pl) { x.translate(w * .08, w * 1.04); plate(x, w * .84, w * .68, a); } }); }
      pts.push(V(p, H + .8), V(p, low - (pl ? .9 : .25)));
    }
    const LAMP = { red: ['#ff2d20', 0], yellow: ['#ffb300', 1], green: ['#19e06a', 2] };
    for (const g of clip.lights || []) {
      const a = g.arm, p = g.exit ? L.at(a, 1.4, -L.arms[a].out * LANE - .9) : L.at(a, L.stop(a) + .4, L.arms[a].in * LANE + .9), n = g.exit ? DIR[OPP[a]] : DIR[a], face = g.exit ? n[0] * dir[0] + n[1] * dir[1] < -.5 : facing(a), behind = you && (p[0] - you.p[0]) * dir[0] + (p[1] - you.p[1]) * dir[1] < 0; if (g.stop_line) band(a, -L.arms[a].out * LANE + .1, -.1, .2, .6, m.mark, .008); if (behind) continue; const fl = g.signal.endsWith('_flashing'), lit = c => g.signal === c || g.signal === c + '_flashing' || (g.signal === 'red_yellow' && c !== 'green'), sec = g.section && g.section !== 'none' ? g.section.split('_') : null; stick(p, 3.1);
      const draw2 = (x, w, hh) => { const u = hh / 3.1; x.fillStyle = '#15181b'; x.beginPath(); x.roundRect(sec?.[0] === 'left' ? u : 0, 0, u * 1.1, hh, u * .25); x.fill(); const ox = (sec?.[0] === 'left' ? u : 0) + u * .55; for (const c in LAMP) { x.fillStyle = lit(c) ? LAMP[c][0] : '#3a4046'; x.beginPath(); x.arc(ox, u * (.55 + LAMP[c][1]), u * .4, 0, 7); x.fill(); } if (sec) { const sx = sec[0] === 'left' ? 0 : u * 1.05; x.fillStyle = '#15181b'; x.beginPath(); x.roundRect(sx, hh - u * 1.1, u * 1.05, u * 1.1, u * .25); x.fill(); ar(x, sx + u * .52, hh - u * .55, u * .36, sec[0] === 'left' ? -1 : 1, sec[1] === 'on' ? '#19e06a' : '#3a4046'); } };
      for (const over of !sec && you && facing(a) && !behind && !g.exit && L.arms[a].in * LANE < 8 ? [0, 1] : [0]) { const box = new T.Group(), hy = over ? 5.6 : 3.4, hp = over ? L.at(a, L.stop(a) + .4, LANE * .35) : p; box.position.copy(V(add(hp, n, .16), hy)); box.lookAt(V(add(hp, n, 9), hy)); if (over) { const c = L.at(a, L.stop(a) + .4, L.arms[a].in * LANE + .9), path = new T.CatmullRomCurve3([V(c, 2.8), V(c, 5.2), V(add(c, [(hp[0] - c[0]) * .12, (hp[1] - c[1]) * .12]), 6.15), V(hp, 6.25)], false, 'catmullrom', .3), g = new T.TubeGeometry(path, 40, .06, 10), q = new T.Mesh(g, m.steel); q.castShadow = true; s.add(q); trash.push(g); } const hb = new T.Mesh(new T.BoxGeometry(.46, 1.26, .3), m.house); hb.castShadow = true; box.add(hb);
      const lamp = (x, y, c, isOn) => { const d = new T.Mesh(new T.CircleGeometry(.155, 24), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(isOn ? 1.6 : .12), toneMapped: false })); d.position.set(x, y, .156); box.add(d); const vg = new T.CylinderGeometry(.185, .185, .24, 20, 1, true, Math.PI * .5, Math.PI).rotateX(Math.PI / 2), vz = new T.Mesh(vg, m.visor); vz.rotation.z = Math.PI / 2 * 0; vz.position.set(x, y, .26); box.add(vz); trash.push(vg, d.material); if (isOn && fl) blink.push([d, 0, 1.2]); };
      for (const c in LAMP) lamp(0, .4 - LAMP[c][1] * .4, LAMP[c][0], lit(c));
      if (sec) { const k = sec[0] === 'left' ? 1 : -1, b2 = new T.Mesh(new T.BoxGeometry(.44, .44, .3), m.house), t = canvasTex(96, 96, x => { x.fillStyle = '#15181b'; x.fillRect(0, 0, 96, 96); ar(x, 48, 48, 36, sec[0] === 'left' ? -1 : 1, sec[1] === 'on' ? '#19e06a' : '#2b3035'); }), mt = new T.MeshBasicMaterial({ map: t, toneMapped: false }), q = new T.Mesh(new T.PlaneGeometry(.36, .36), mt), sd = sec[0] === 'left' ? -.46 : .46; b2.position.set(sd, -.4, 0); q.position.set(sd, -.4, .156); box.add(b2, q); trash.push(t, mt); }
      s.add(box); } if (!face && !behind) callout(p, 4.3, sec ? 1.5 : .8, 2.15, draw2); if (!behind) pts.push(V(p, 4.2));
    }
    function ar(x, cx, cy, r, d, c) { x.strokeStyle = c; x.lineWidth = r * .36; x.beginPath(); x.moveTo(cx - d * r * .8, cy); x.lineTo(cx + d * r * .7, cy); x.moveTo(cx + d * r * .1, cy - r * .6); x.lineTo(cx + d * r * .75, cy); x.lineTo(cx + d * r * .1, cy + r * .6); x.stroke(); }

    if (my !== token) { trash.forEach(o => o.dispose()); return false; }
    clear(); badges(); scene = s; scene.userData.trash = trash; gl.setClearColor(0xc3d3e6, 1); gl.toneMapping = T.NeutralToneMapping; gl.toneMappingExposure = 1.08; attach(h);
    // отъезжаем, пока все участники и знаки не попадут в кадр
    const t = new T.Vector3(), fits = k => { aim(k); cam.position.copy(eye); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return pts.every(p => { t.copy(p).project(cam); return !!drive || Math.abs(t.x) < .93 && t.y < .95 && t.y > -.97 && t.z < 1; }); };
    let K = 1, ok = false; for (; K < 1.9 && !(ok = fits(K)); K += .06);
    // знак или участник позади вашей машины: общий план вокруг всех участников
    if (!ok) { const b = new T.Box3().setFromPoints(pts), c = b.getCenter(t.clone()); chase = false; cam.fov = 38; vc[0] = c.x; vc[1] = -c.z; vw = 26; for (K = 1; K < 6 && !(ok = fits(K)); K += .08); }
    aim(K); const E = eye.clone(), A = look.clone();
    const yaw = Math.atan2(A.x - E.x, A.z - E.z); s.backgroundRotation.y = s.environmentRotation.y = yaw + SKY;
    // не ставим дома и деревья между камерой и участниками
    cam.position.copy(E); cam.lookAt(A); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const box2 = (lo, hi) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const x of [lo.x, hi.x]) for (const y of [lo.y, hi.y]) for (const z of [lo.z, hi.z]) { t.set(x, y, z).project(cam); x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); } return [x0, x1, y0, y1]; };
    const scr = pts.map(p => { const c = p.clone().project(cam); return [c.x, c.y, p.distanceTo(E)]; }), view = A.clone().sub(E).normalize();
    const blocks = (x, y, r, ht) => { const c = new T.Vector3(x, 0, -y), dep = c.clone().sub(E).dot(view); if (Math.hypot(x - E.x, -y - E.z) < r + (ht > 1.5 ? 5 : 2.5)) return true; if (dep < 2) return false; const lo = new T.Vector3(x - r, 0, -y - r), hi = new T.Vector3(x + r, ht, -y + r); if (dep < r * 1.5) return ht > 1.5; const b = box2(lo, hi), dist = c.distanceTo(E); return scr.some(p => p[2] > dist - r && p[0] > b[0] - .03 && p[0] < b[1] + .03 && p[1] > b[2] - .03 && p[1] < b[3] + .03); };
    // крупный план регулировщика или светофора переезда с той же стороны
    if (hub || post) { const o = hub ? new T.Vector3(0, 1.22, 0) : V(post, 2.78), c2 = new T.PerspectiveCamera(20, .8, .3, 600), f = hub && !you ? (cars.length ? pose(L, cars[0]).h : dir) : dir; const gx = o.x, gy = -o.z, D = hub ? 8.4 : 5.6, at = k => [-f[0] * D - f[1] * k, -f[1] * D + f[0] * k], gap = k => { const d = at(k); let g = 99; for (const v of cars) { const w = pose(L, v), r = right(w.h); for (let q = 0; q <= 1; q += .1) { const S2 = SIZE[v.kind] / 2, x = gx + d[0] * q - w.front[0] + w.h[0] * S2, y = gy + d[1] * q - w.front[1] + w.h[1] * S2, a = Math.abs(x * w.h[0] + y * w.h[1]) - S2 - .2, b = Math.abs(x * r[0] + y * r[1]) - WIDTH[v.kind] / 2; g = Math.min(g, Math.max(a, b)); } } return g; }, side = hub ? [-3.4, 3.4, 5.5, 7.5].reduce((m, k) => gap(m) > .5 ? m : gap(k) > gap(m) ? k : m) : .9; c2.position.copy(o).add(V(at(side), .15)); c2.lookAt(o); c2.updateProjectionMatrix(); views = [{ s, cam: c2, r: [.02, .5, .25, .465] }]; c2.aspect = .25 * 16 / 9 / .465; c2.updateProjectionMatrix(); }
    const block0 = blocks, keep = rw && L.at(rw.arm, rw.dist, 0)[1], blocks2 = (x, y, r, ht) => rw && Math.abs(y - keep) < r + 3 || block0(x, y, r, ht);
    let seed = 7; for (const ch of clip.id) seed = seed * 31 + ch.charCodeAt(0) | 0; trash.push(...city.build(C, s, L, { DIR, ARMS, OPP, LANE, right, seed, blocks: blocks2, eye: [E.x, -E.z] })); sun.target.position.copy(A); sun.position.copy(A).add(new T.Vector3(...(you ? [-dir[1] * 24 - dir[0] * 16, 42, -(dir[0] * 24) + dir[1] * 16] : [-22, 44, 22]))); let time = calm.matches ? 99 : 0; const DUR = 3.1;
    sun.shadow.autoUpdate = false; const set = now => { if (time < DUR + .3) sun.shadow.needsUpdate = true; draw(now); }, draw = now => { const e = 1 - Math.pow(1 - Math.min(1, time / DUR), 3), f = Math.min(1, Math.max(0, (time - DUR * .72) / .6)); for (const o of movers) o.g.position.copy(o.front).addScaledVector(o.dir, -o.run * (1 - e)); for (const o of walkers) { const k = Math.min(1, time / DUR); o.g.position.copy(o.at).addScaledVector(o.d, (k - 1) * 3.4); walk(o.g, 1 + (k - 1) * 13); } for (const o of arrows) o.opacity = f * .95; for (const [o, ph, hz] of blink) o.visible = calm.matches || (now / 1000 * hz + ph) % 1 < .55; if (drive) { const b = 26 * (1 - e); cam.position.set(E.x - dir[0] * b, E.y, E.z + dir[1] * b); cam.lookAt(t.set(A.x, A.y - .3 * (1 - e), A.z)); } else { cam.position.copy(E).lerp(t.set(E.x, E.y * 1.22, E.z), 1 - e); cam.lookAt(A); } };
    step = (dt, now) => { time += dt; set(now); return !calm.matches && (time < DUR + .8 || blink.length > 0); };
    scene.userData.replay = () => { time = calm.matches ? 99 : 0; wake(.2); }; wake(.3); return ok;
  }
  const clear = () => { const t = scene?.userData.trash; if (t) t.forEach(o => o.dispose()); if (scene !== hero) scene = null; views = null; };
  return {
    canvas, info: () => { let n = 0, sh = 0; scene?.traverse(o => { if (!o.isMesh) return; const k = (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); n += k; if (o.castShadow) sh += k; }); return { tris: Math.round(n), shadow: Math.round(sh) }; }, hero: h => { token++; return showHero(h); }, clip: showClip, replay: () => scene?.userData.replay?.(),
    stop() { token++; step = null; badges(); clear(); scene = null; canvas.remove(); host = null; ro.disconnect(); io.disconnect(); },
    ready: () => Promise.all([city.load(), ...['sedan', 'suv', 'estate', 'compact'].map(model)]).catch(() => {})
  };
}
