// Улица вокруг дороги: небо, покрытия, дома, деревья, живая изгородь. Все модели и текстуры готовые, источники указаны внизу главной.
import * as T from './lib/three.module.js';

const rnd = s => () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; let t = Math.imul(s ^ s >>> 13, 3266489917); return ((t ^ t >>> 16) >>> 0) / 4294967296; };
// имя, масштаб (модели около 1,9 единицы высотой), ширина и глубина в единицах модели
const TALL = [['parisian-apartment-building', 9.2, 1.27, 1.15], ['stucco-apartment-building', 7.8, 1.32, 1.38], ['city-block-corner-building', 11.5, 1.33, 1.2], ['modern-apartment-building', 9.8, 1.4, 1.1], ['new-york-city-building', 13, .8, .91], ['italian-apartment-building', 7.4, 1.59, 1.79]];
const LOW = [['european-house', 4.9, 1.84, 1.9], ['realistic-house', 4.9, 1.82, 1.42], ['house-with-garage', 6.2, 1.91, 1.18], ['suburban-family-house', 4.9, 1.89, 1.84]];
const FAR = [['soviet-panel-apartment-block', 15, 1, .92], ['apartment-tower-block', 21, .83, .66]];
const TREES = ['tree-a', 'tree-b', 'tree-c'], TFAR = 'tree-far';

export function createCity(loader, pm) {
  let ready = null;
  const load = () => ready ||= (async () => {
    const tl = new T.TextureLoader(), tex = async (n, srgb = true, rep = true) => { const t = await tl.loadAsync(`city/${n}.webp`); if (srgb) t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; };
    const names = [...TALL, ...LOW, ...FAR].map(x => x[0]).concat(TREES, TFAR);
    const [sky, asphalt, asphaltN, paver, paverN, grass, grassN, ash, oak, bark, ...glb] = await Promise.all([tex('sky', true, false), tex('asphalt'), tex('asphalt-n', false), tex('paver'), tex('paver-n', false), tex('grass'), tex('grass-n', false), tex('leaf-ash', true, false), tex('leaf-oak', true, false), tex('bark'), ...names.map(n => loader.loadAsync(`city/${n}.glb`))]);
    sky.mapping = T.EquirectangularReflectionMapping;
    const env = pm.fromEquirectangular(sky).texture, std = o => new T.MeshStandardMaterial({ roughness: .95, ...o });
    const leaf = (map, color) => { const m = std({ map, color, alphaTest: .34, side: T.DoubleSide, roughness: 1, envMapIntensity: .75, emissiveMap: map, emissive: 0x6f8a30, emissiveIntensity: .22 }); m.alphaToCoverage = true; return m; };
    const mat = { road: std({ map: asphalt, normalMap: asphaltN, normalScale: new T.Vector2(.7, .7), roughness: .9 }), walk: std({ map: paver, normalMap: paverN }), grass: std({ map: grass, normalMap: grassN, roughness: 1, depthWrite: false }), bark: std({ map: bark }), leafA: leaf(ash, 0xb9c98c), leafB: leaf(oak, 0xb4c48a), core: std({ color: 0x24330f, roughness: 1 }) };
    const parts = {}; names.forEach((n, i) => { const g = glb[i].scene; g.updateMatrixWorld(true); const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3()), shift = new T.Matrix4().makeTranslation(n.startsWith('tree') ? 0 : -c.x, n.startsWith('tree') ? 0 : -b.min.y, n.startsWith('tree') ? 0 : -c.z); parts[n] = []; g.traverse(o => { if (o.isMesh) parts[n].push({ geo: o.geometry, mat: /leaf/.test(o.material.name) ? n === 'tree-c' ? mat.leafB : mat.leafA : /bark/.test(o.material.name) ? mat.bark : Object.assign(o.material, { envMapIntensity: .8 }), m: shift.clone().multiply(o.matrixWorld) }); }); });
    // стриженая изгородь из тех же фотографических листьев
    const r = rnd(7), P = [], N = [], U = [], I = [], W = 2, H = 1.05, Z = .9, q = new T.Quaternion(), a = new T.Vector3(), e = new T.Euler();
    for (let k = 0; k < 620; k++) { const f = r(), p = f < .36 ? [(r() - .5) * W, H, (r() - .5) * Z] : f < .9 ? [(r() - .5) * W, r() * H, (r() < .5 ? -1 : 1) * Z / 2] : [(r() < .5 ? -1 : 1) * W / 2, r() * H, (r() - .5) * Z], n = f < .36 ? [0, 1, 0] : f < .9 ? [0, .5, Math.sign(p[2])] : [Math.sign(p[0]), .5, 0], s = .17 + r() * .1; q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)); const b = P.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { a.set(x * s, y * s, 0).applyQuaternion(q); P.push(p[0] + a.x, p[1] + a.y, p[2] + a.z); N.push(...n); U.push((x + 1) / 2, (y + 1) / 2); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const hg = new T.BufferGeometry(); hg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); hg.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); hg.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); hg.setIndex(I); hg.normalizeNormals();
    parts.hedge = [{ geo: hg, mat: mat.leafA, m: new T.Matrix4() }, { geo: new T.BoxGeometry(W, H - .08, Z - .12).translate(0, H / 2 - .04, 0), mat: mat.core, m: new T.Matrix4() }];
    return { sky, env, mat, parts };
  })();

  // расставляем окружение; see(x, y, r, h): не закрывает ли объект обзор камеры
  function build(C, scene, L, { DIR, ARMS, OPP, LANE, right, seed, blocks, eye, lite }) {
    const put = {}, r = rnd(seed), one = new T.Vector3(), Y = new T.Vector3(0, 1, 0), add = (n, x, y, rot, s, keep) => { if (!keep && blocks(x, y, n === 'hedge' ? 1 : n.startsWith('tree') ? 3 : s * .8, n === 'hedge' ? 1 : n.startsWith('tree') ? 8 : s * 1.9)) return false; (put[n] ||= []).push(new T.Matrix4().compose(new T.Vector3(x, 0, -y), new T.Quaternion().setFromAxisAngle(Y, rot), one.clone().setScalar(s))); return true; };
    const town = L.walk > 0, W = L.walk, tree = p => { const t = TREES[Math.floor(r() * 3)]; return lite || Math.hypot(p[0] - eye[0], p[1] - eye[1]) > 42 ? TFAR : t; }, half = (a, sd) => { const q = L.arms[a]; return (sd < 0 ? q.out : q.in) * LANE; };
    for (const a of ARMS) for (const sd of [-1, 1]) {
      const u = DIR[a], b = right(DIR[OPP[a]]), dirS = [b[0] * sd, b[1] * sd]; // наружу от дороги
      const nb = ARMS.find(k => DIR[k][0] === dirS[0] && DIR[k][1] === dirS[1]), on = L.arms[a];
      if (!on) continue;
      const e = half(a, sd), start = L.arms[nb] ? 0 : -(L.edge[a] + (L.edge[OPP[a]] || 0)) / 2, P = (al, off) => L.at(a, al, sd * (e + off)), yaw = Math.atan2(-dirS[0], dirS[1]), side = Math.atan2(u[1], u[0]);
      const c0 = L.arms[nb] ? W + 2.4 : start;
      if (town) for (let k = c0 + 1; k < (lite ? 34 : 58); k += 2.02) { if ((k - c0) % 24 > 20) continue; const p = P(k, W + .75); add('hedge', p[0], p[1], side, 1); }
      let step = town ? 9.5 : 13; for (let k = c0 + (town ? 3.2 : 9); k < 96; k += step * (.85 + r() * .3)) { const p = P(k, (town ? W + 2.9 : 7) + r() * (town ? .5 : 9)); add(tree(p), p[0], p[1], r() * 6.28, .85 + r() * .3); }
      if (!town) { for (let k = 20; k < 150; k += 8) { const p = P(k, 32 + r() * 22); add(tree(p), p[0], p[1], r() * 6.28, 1 + r() * .5); } continue; }
      // фасады вдоль улицы: слева многоэтажные, справа частные дома, как в жилом квартале
      const ns = a === 'N' || a === 'S', set = (ns ? (sd * (a === 'N' ? -1 : 1) < 0) : a === 'W') ? TALL : LOW; let al = L.arms[nb] ? ns ? 9 : 32 : start + 3, i = ns && L.arms[nb] ? set === TALL ? 2 : 0 : Math.floor(r() * set.length);
      while (al < 90) { const [n, s, w, d] = set[i++ % set.length], ww = w * s, p = P(al + ww / 2, W + (set === TALL ? 8 : 9.5) + d * s / 2); add(n, p[0], p[1], yaw, s); al += ww + (set === TALL ? 5 : 8) + r() * 3; }
    }
    // дальние дома в дымке
    for (let k = 0; k < 26; k++) { const t = k / 26 * 6.283 + r() * .12, R = 165 + r() * 55, x = Math.cos(t) * R, y = Math.sin(t) * R; if (Math.abs(x) < 16 && L.arms[y > 0 ? 'N' : 'S'] || Math.abs(y) < 16 && L.arms[x > 0 ? 'E' : 'W']) continue; const f = FAR[k % 2]; if (town || k % 3 === 0) add(f[0], x, y, Math.atan2(-x, y), f[1] * (.8 + r() * .5), true); }
    const made = []; for (const n in put) for (const p of C.parts[n]) { const im = new T.InstancedMesh(p.geo, p.mat, put[n].length), m = new T.Matrix4(); put[n].forEach((q, i) => im.setMatrixAt(i, m.multiplyMatrices(q, p.m))); im.castShadow = n !== TFAR && !(n === 'hedge' && p.mat === C.mat.leafA); im.receiveShadow = true; im.frustumCulled = false; scene.add(im); made.push(im); }
    return made;
  }
  return { load, build };
}
