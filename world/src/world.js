// Ben Jeffreys — portfolio globe.
// One island ("country") per project. Walk on land, sail on water, fly between islands.
// Source for assets/world/world.js — rebuild with `npm run build` inside /world.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector3, Quaternion, Matrix4, Object3D, Group,
  IcosahedronGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, BoxGeometry, TorusGeometry,
  CapsuleGeometry, BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, PointsMaterial,
  Mesh, InstancedMesh, Points, HemisphereLight, DirectionalLight, AmbientLight,
  BackSide, AdditiveBlending, Raycaster, Vector2, RingGeometry, DoubleSide, SRGBColorSpace, ACESFilmicToneMapping, MathUtils,
} from 'three';

// ---------------------------------------------------------------- data
// Copy mirrors the homepage cards (index.html). Keep it in sync, and keep it honest.
const COUNTRIES = [
  { id: 'home', name: 'Home', tag: 'START HERE', href: 'index.html#about',
    blurb: 'Ben Jeffreys · XR designer. Walk to an island to visit a project, or open the map to fly straight there.',
    color: '#5de0c4', size: 0.30, cta: 'About Ben' },
  { id: 'e1game', name: 'E1 Game', tag: 'SIMULATION · GAME', href: 'project.html',
    blurb: 'Sole game designer · progression, customisation, HUD and game feel · Unreal Engine 5',
    img: 'https://img.youtube.com/vi/-potR7VruYc/hqdefault.jpg', color: '#5de0c4', size: 0.30 },
  { id: 'shatterfall', name: 'Shatterfall', tag: 'GAME DESIGN · ENCOUNTERS', href: 'shatterfall.html',
    blurb: 'Co-op survival game · difficulty scaling, item balancing, encounter pacing & playtesting',
    img: 'assets/web/shatterfall-maptiles.jpg', color: '#9a92ef', size: 0.27 },
  { id: 'arapp', name: 'AR Table-Top App', tag: 'AR · LIVE EVENTS', href: 'arapp.html',
    blurb: 'Product owner · UI/UX for a live AR race viewer, UIM E1 world championship',
    img: 'assets/web/arapp-poster.jpg', color: '#5de0c4', size: 0.26 },
  { id: 'helmsman', name: 'Helmsman Simulator', tag: 'SPATIAL · VR', href: 'helmsman.html',
    blurb: "Lead designer & producer · ship's bridge VR · built for Royal Navy training",
    img: 'assets/web/helmsman-poster.jpg', color: '#9a92ef', size: 0.28 },
  { id: 'openworld', name: 'Semi-Open-World Prototype', tag: 'UNREAL · LEVEL DESIGN', href: 'openworld.html',
    blurb: 'Personal project · GDD and 2D level docs to a playable 3D world in Unreal, with working enemy AI',
    img: 'assets/web/openworld-action-1.jpg', color: '#5de0c4', size: 0.31 },
  { id: 'mocap', name: 'Mocap → AR', tag: 'MOCAP · AR', href: 'mocap.html',
    blurb: 'Performance capture into AR · Apple Vision Pro & live Meta Quest 3',
    img: 'assets/web/mocap-studio-1-poster.jpg', color: '#9a92ef', size: 0.25 },
  { id: 'archviz', name: 'AR in the Built Environment', tag: 'AR · BUILT ENVIRONMENT', href: 'archviz.html',
    blurb: 'Geolocated AR viewer for assessing planned buildings on-site',
    img: 'https://img.youtube.com/vi/qU6kh3WD3HM/hqdefault.jpg', color: '#5de0c4', size: 0.25 },
];

const R = 48;              // planet radius (sea level): bigger = flatter underfoot
const SEA_FLOOR = -1.4;    // relative to sea level
const PEAK = 1.6;          // plateau height of an island
const SPEED = { walk: 10, boat: 15.5, plane: 31 };
const VS = 1.5;            // vehicle / landmark scale
const ALT = { walk: 0, boat: 0.05, plane: 10 };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Spread island centres evenly (Fibonacci sphere), home first.
COUNTRIES.forEach((c, i) => {
  const n = COUNTRIES.length, y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y);
  const th = i * Math.PI * (3 - Math.sqrt(5)) + 0.6;
  c.dir = new Vector3(Math.cos(th) * r, y, Math.sin(th) * r).normalize();
});

// ---------------------------------------------------------------- terrain
// Cheap deterministic 3D value noise, shared by mesh build and gameplay so they always agree.
function hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return L(L(L(h(0,0,0), h(1,0,0), u), L(h(0,1,0), h(1,1,0), u), v),
           L(L(h(0,0,1), h(1,0,1), u), L(h(0,1,1), h(1,1,1), u), v), w);
}
const smooth = (e0, e1, x) => { const t = MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

// Height above sea level for a unit direction. >0 is land.
function heightAt(d) {
  const n = vnoise(d.x * 4.5 + 9, d.y * 4.5, d.z * 4.5) - 0.5;
  const n2 = vnoise(d.x * 11, d.y * 11 + 3, d.z * 11) - 0.5;
  let h = SEA_FLOOR;
  for (const c of COUNTRIES) {
    const ang = Math.acos(MathUtils.clamp(d.dot(c.dir), -1, 1));
    const t = 1 - ang / (c.size * (1 + n * 0.55));    // ragged coastline
    if (t <= 0) continue;
    const plateau = smooth(0.62, 0.72, t);              // flat centre for the landmark
    const hills = smooth(0, 0.45, t) * (PEAK + n2 * 1.6 + (1 - plateau) * Math.max(0, n) * 3.2);
    h = Math.max(h, SEA_FLOOR + (PEAK - SEA_FLOOR) * smooth(0, 0.35, t) + (hills - PEAK) * (1 - plateau) * smooth(0.1, 0.4, t));
  }
  return h;
}
const groundAt = (d) => Math.max(heightAt(d), 0);

function countryNear(d, factor = 1) {
  let best = null, bestA = Infinity;
  for (const c of COUNTRIES) {
    const a = Math.acos(MathUtils.clamp(d.dot(c.dir), -1, 1));
    if (a < bestA) { bestA = a; best = c; }
  }
  return bestA < best.size * factor ? best : null;
}

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('world');
let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.classList.add('no-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new Scene();
scene.background = new Color('#07080b');
const camera = new PerspectiveCamera(50, 1, 0.1, 1200);

scene.add(new HemisphereLight('#bfeee4', '#2a2350', 1.1));
scene.add(new AmbientLight('#ffffff', 0.15));
const sun = new DirectionalLight('#fff3e0', 2.2);
scene.add(sun, sun.target);

// stars
{
  const g = new BufferGeometry(), p = [];
  for (let i = 0; i < 1400; i++) {
    const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(420 + Math.random() * 120);
    p.push(v.x, v.y, v.z);
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  scene.add(new Points(g, new PointsMaterial({ color: '#cfd6ff', size: 1.6, sizeAttenuation: true })));
}

let landMesh, seaMesh;
// land: displaced icosphere, flat shaded, coloured by height
{
  const geo = new IcosahedronGeometry(1, 72);
  const pos = geo.attributes.position, col = [], d = new Vector3(), c = new Color();
  const sand = new Color('#e6d3a3'), grass = new Color('#3fae8c'), grass2 = new Color('#2d8a7a'),
        rock = new Color('#6f6a8f'), floor = new Color('#1b3550');
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const h = heightAt(d);
    pos.setXYZ(i, d.x * (R + h), d.y * (R + h), d.z * (R + h));
  }
  // colour per face (average height) for a clean low-poly look
  for (let i = 0; i < pos.count; i += 3) {
    let h = 0;
    for (let k = 0; k < 3; k++) { d.fromBufferAttribute(pos, i + k); h += d.length() - R; }
    h /= 3;
    if (h < -0.2) c.copy(floor);
    else if (h < 0.35) c.copy(sand);
    else if (h < 1.9) c.copy(grass).lerp(grass2, hash(i, 1, 2) * 0.6);
    else c.copy(grass2).lerp(rock, smooth(1.9, 3, h));
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  landMesh = new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  scene.add(landMesh);
}

// sea: translucent sphere with a gentle swell in the vertex shader
const seaUniforms = { uTime: { value: 0 } };
{
  const mat = new MeshStandardMaterial({ color: '#1e8fa3', transparent: true, opacity: 0.78, roughness: 0.35, metalness: 0.1, flatShading: true });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = seaUniforms.uTime;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float sw = sin(position.x*0.9 + uTime*1.3) * cos(position.z*0.8 + uTime) * 0.06;
       transformed += normalize(position) * sw;`);
  };
  seaMesh = new Mesh(new IcosahedronGeometry(R, 40), mat);
  scene.add(seaMesh);
}

// atmosphere glow
scene.add(new Mesh(new SphereGeometry(R * 1.32, 48, 48), new ShaderMaterial({
  side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vV;
    void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); vec3 c = mix(vec3(0.36,0.88,0.77), vec3(0.6,0.57,0.94), f);
      gl_FragColor = vec4(c, f*0.55); }`,
})));

// helper: place an object on the surface at direction d, facing along tangent f
const _m = new Matrix4(), _x = new Vector3(), _q = new Quaternion();
function orient(obj, up, fwd) {
  // model faces +z, up is +y, so x = up × fwd keeps the basis right-handed
  _x.crossVectors(up, fwd).normalize();
  _m.makeBasis(_x, up, fwd);
  obj.quaternion.setFromRotationMatrix(_m);
}
function anyTangent(up) {
  const t = Math.abs(up.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  return t.sub(up.clone().multiplyScalar(t.dot(up))).normalize();
}

// trees and rocks (instanced)
{
  const treeGeo = new ConeGeometry(0.42, 1.3, 6); treeGeo.translate(0, 0.9, 0);
  const trunkGeo = new CylinderGeometry(0.09, 0.12, 0.4, 5); trunkGeo.translate(0, 0.2, 0);
  const rockGeo = new IcosahedronGeometry(0.35, 0);
  const trees = new InstancedMesh(treeGeo, new MeshStandardMaterial({ color: '#2f9a78', flatShading: true }), 900);
  const trunks = new InstancedMesh(trunkGeo, new MeshStandardMaterial({ color: '#6b4a3a', flatShading: true }), 900);
  const rocks = new InstancedMesh(rockGeo, new MeshStandardMaterial({ color: '#7d78a3', flatShading: true }), 260);
  const o = new Object3D(); let nt = 0, nr = 0, tries = 0;
  while ((nt < 900 || nr < 260) && tries++ < 120000) {
    const d = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const h = heightAt(d); if (h < 0.4) continue;
    const c = countryNear(d); if (c && Math.acos(d.dot(c.dir)) < c.size * 0.42) continue; // keep plaza clear
    o.position.copy(d).multiplyScalar(R + h - 0.05);
    orient(o, d, anyTangent(d)); o.rotateY(Math.random() * 6.28);
    const s = 0.4 + Math.random() * 0.4; o.scale.set(s, s, s); o.updateMatrix();
    if (h < 2.2 && nt < 900) { trees.setMatrixAt(nt, o.matrix); trunks.setMatrixAt(nt++, o.matrix); }
    else if (nr < 260) { rocks.setMatrixAt(nr++, o.matrix); }
  }
  trees.count = trunks.count = nt; rocks.count = nr;
  scene.add(trees, trunks, rocks);
}

// clouds
const clouds = new Group();
{
  const mat = new MeshStandardMaterial({ color: '#e9ecff', flatShading: true, roughness: 1, transparent: true, opacity: 0.92 });
  const g = new IcosahedronGeometry(1, 0);
  for (let i = 0; i < 28; i++) {
    const c = new Group(), d = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    for (let k = 0; k < 3 + (i % 3); k++) {
      const m = new Mesh(g, mat); m.position.set((k - 1.5) * 1.1, Math.random() * 0.4, Math.random() * 0.8);
      const s = 1.2 + Math.random() * 1.2; m.scale.set(s, s * 0.7, s); c.add(m);
    }
    c.position.copy(d).multiplyScalar(R + 30 + Math.random() * 4); orient(c, d, anyTangent(d));
    clouds.add(c);
  }
  scene.add(clouds);
}


// ---------------------------------------------------------------- project landmarks (procedural, low-poly)
const mat = (c, o = {}) => new MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.7, ...o });
const glow = (c, i = 1.2, o = {}) => new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, flatShading: true, ...o });
const add = (g, geo, m, x = 0, y = 0, z = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
const TEAL = '#5de0c4', VIOLET = '#9a92ef', WHITE = '#f4f5f7', STEEL = '#8a90a0', DARK = '#2b3140';

function makeLandmark(id) {
  const g = new Group(), anim = [];
  if (id === 'home') {            // little house with a flag
    add(g, new BoxGeometry(2, 1.3, 1.7), mat(WHITE), 0, 1.0, 0);
    const roof = add(g, new ConeGeometry(1.7, 1.1, 4), mat(VIOLET), 0, 2.2, 0); roof.rotation.y = Math.PI / 4;
    add(g, new BoxGeometry(0.4, 0.7, 0.05), mat(DARK), 0, 0.7, 0.86);
    add(g, new BoxGeometry(0.4, 0.35, 0.05), glow(TEAL), 0.6, 1.2, 0.86);
    add(g, new CylinderGeometry(0.04, 0.04, 1.8, 5), mat(STEEL), 1.3, 1.1, -0.5);
    const flag = add(g, new BoxGeometry(0.7, 0.4, 0.04), glow(TEAL, 0.9), 1.65, 1.85, -0.5);
    anim.push((t) => { flag.rotation.y = Math.sin(t * 3) * 0.25; });
  } else if (id === 'e1game') {   // hydrofoil racer
    const boat = new Group(); g.add(boat);
    add(boat, new BoxGeometry(2.6, 0.4, 0.9), mat(WHITE), 0, 1.5, 0);
    const bow = add(boat, new ConeGeometry(0.45, 1.0, 4), mat(WHITE), 1.8, 1.5, 0); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, 0.6);
    add(boat, new BoxGeometry(1.4, 0.08, 0.95), glow(TEAL, 1), -0.1, 1.74, 0);
    add(boat, new SphereGeometry(0.4, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(VIOLET), -0.5, 1.7, 0);
    for (const x of [0.9, -0.9]) { add(boat, new BoxGeometry(0.1, 0.9, 0.1), mat(STEEL), x, 0.9, 0); add(boat, new BoxGeometry(0.5, 0.05, 1.4), mat(STEEL), x, 0.45, 0); }
    anim.push((t) => { boat.position.y = Math.sin(t * 2) * 0.12; boat.rotation.z = Math.sin(t * 1.5) * 0.04; });
  } else if (id === 'shatterfall') { // crystal shards on a hex base
    add(g, new CylinderGeometry(1.9, 2.1, 0.3, 6), mat(DARK), 0, 0.4, 0);
    const sh = new Group(); g.add(sh);
    [[0, 0, 2.8, 0], [0.9, 0.3, 2.0, 0.35], [-0.9, -0.2, 2.2, -0.4], [0.2, -1.0, 1.5, 0.2], [-0.3, 1.0, 1.7, -0.25]].forEach(([x, z, h, tilt], i) => {
      const c = add(sh, new ConeGeometry(0.42, h, 5), glow(i % 2 ? TEAL : VIOLET, 0.5, { transparent: true, opacity: 0.92 }), x, 0.55 + h / 2, z);
      c.rotation.z = tilt; c.rotation.x = tilt * 0.6;
    });
    const bits = [];
    for (let i = 0; i < 4; i++) bits.push(add(g, new IcosahedronGeometry(0.16, 0), glow(VIOLET, 1.2), 0, 3, 0));
    anim.push((t) => { sh.rotation.y = t * 0.3; bits.forEach((b, i) => { const a = t * 0.9 + i * 1.57; b.position.set(Math.cos(a) * 1.7, 2.3 + Math.sin(t * 2 + i) * 0.3, Math.sin(a) * 1.7); b.rotation.y = t * 2; }); });
  } else if (id === 'arapp') {    // table-top with an AR race hologram and a phone
    add(g, new BoxGeometry(2.6, 0.18, 1.7), mat('#6b4a3a'), 0, 1.1, 0);
    for (const [x, z] of [[1.1, 0.65], [-1.1, 0.65], [1.1, -0.65], [-1.1, -0.65]]) add(g, new BoxGeometry(0.16, 0.9, 0.16), mat('#4a3328'), x, 0.6, z);
    const track = add(g, new TorusGeometry(0.7, 0.05, 6, 28), glow(TEAL, 1.2, { transparent: true, opacity: 0.8 }), 0, 1.5, 0); track.rotation.x = Math.PI / 2; track.scale.set(1.5, 1, 1);
    const racer = add(g, new ConeGeometry(0.1, 0.3, 4), glow(VIOLET, 1.5), 0, 1.5, 0);
    const phone = add(g, new BoxGeometry(0.8, 1.3, 0.06), mat(DARK), 0, 2.9, 0.1);
    add(phone, new BoxGeometry(0.7, 1.15, 0.02), glow(VIOLET, 0.6), 0, 0, 0.04);
    anim.push((t) => { const a = t * 1.4; racer.position.set(Math.cos(a) * 1.05, 1.5, Math.sin(a) * 0.7); racer.rotation.z = -a - Math.PI / 2 + 0.0; racer.rotation.x = Math.PI / 2; track.rotation.z = Math.sin(t) * 0.05; phone.position.y = 2.9 + Math.sin(t * 1.6) * 0.12; phone.rotation.y = Math.sin(t * 0.8) * 0.3; });
  } else if (id === 'helmsman') { // warship bridge with radar and helm
    add(g, new BoxGeometry(3.4, 0.6, 1.3), mat(STEEL), 0, 0.8, 0);
    const bow = add(g, new ConeGeometry(0.65, 1.1, 4), mat(STEEL), 2.25, 0.8, 0); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, 0.55);
    add(g, new BoxGeometry(1.3, 0.9, 1.0), mat('#a2a8b8'), -0.3, 1.55, 0);
    add(g, new BoxGeometry(1.34, 0.28, 1.04), glow(TEAL, 0.8), -0.3, 1.7, 0);
    add(g, new CylinderGeometry(0.05, 0.05, 1.2, 5), mat(DARK), -0.3, 2.5, 0);
    const radar = add(g, new BoxGeometry(1.0, 0.08, 0.2), mat(VIOLET), -0.3, 3.1, 0);
    add(g, new BoxGeometry(0.5, 0.3, 0.5), mat(DARK), 1.0, 1.25, 0);
    const wheel = new Group(); wheel.position.set(1.0, 1.9, 0);
    wheel.add(new Mesh(new TorusGeometry(0.38, 0.05, 6, 16), mat('#c9a15c')));
    for (let i = 0; i < 4; i++) { const sp = add(wheel, new BoxGeometry(0.8, 0.05, 0.05), mat('#c9a15c')); sp.rotation.z = i * Math.PI / 4; }
    g.add(wheel);
    anim.push((t) => { radar.rotation.y = t * 2.5; wheel.rotation.z = Math.sin(t * 0.9) * 0.8; });
  } else if (id === 'openworld') { // mountains, tower, trees
    add(g, new ConeGeometry(1.6, 2.8, 6), mat('#6f6a8f'), -0.8, 1.7, -0.3);
    add(g, new ConeGeometry(1.1, 2.0, 6), mat('#7d78a3'), 0.9, 1.3, -0.6);
    add(g, new ConeGeometry(0.5, 0.7, 6), mat(WHITE), -0.8, 2.8, -0.3);
    add(g, new CylinderGeometry(0.3, 0.38, 1.6, 6), mat('#a2a8b8'), 0.7, 1.0, 0.9);
    add(g, new ConeGeometry(0.45, 0.6, 6), mat(VIOLET), 0.7, 2.1, 0.9);
    for (const [x, z] of [[-1.5, 1], [-0.7, 1.3], [0.1, 1.2], [-2, 0.2]]) { add(g, new ConeGeometry(0.28, 0.8, 5), mat('#2f9a78'), x, 0.7, z); }
    const pin = add(g, new ConeGeometry(0.16, 0.5, 4), glow(TEAL, 1.5), 0, 3.6, 0.2); pin.rotation.x = Math.PI;
    anim.push((t) => { pin.position.y = 3.5 + Math.sin(t * 2.4) * 0.15; pin.rotation.y = t * 2; });
  } else if (id === 'mocap') {    // performer with tracking markers and orbiting cameras
    add(g, new CapsuleGeometry(0.28, 0.8, 4, 8), mat(DARK), 0, 1.4, 0);
    add(g, new SphereGeometry(0.26, 10, 8), mat(WHITE), 0, 2.4, 0);
    for (const s2 of [-1, 1]) {
      const arm = add(g, new CylinderGeometry(0.08, 0.08, 1.1, 5), mat(DARK), s2 * 0.75, 1.85, 0); arm.rotation.z = s2 * 1.15;
      add(g, new CylinderGeometry(0.1, 0.1, 0.9, 5), mat(DARK), s2 * 0.2, 0.55, 0);
      add(g, new SphereGeometry(0.1, 6, 5), glow(TEAL, 1.6), s2 * 1.18, 2.15, 0);
      add(g, new SphereGeometry(0.1, 6, 5), glow(TEAL, 1.6), s2 * 0.2, 1.0, 0.1);
    }
    add(g, new SphereGeometry(0.1, 6, 5), glow(TEAL, 1.6), 0, 2.4, 0.26);
    const rig = new Group(); g.add(rig);
    add(rig, new TorusGeometry(2.0, 0.04, 5, 32), mat(STEEL), 0, 2.2, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) { const a = i * 2.094; const cam = add(rig, new BoxGeometry(0.4, 0.28, 0.3), glow(VIOLET, 0.8), Math.cos(a) * 2, 2.2, Math.sin(a) * 2); cam.rotation.y = -a + Math.PI / 2; }
    anim.push((t) => { rig.rotation.y = t * 0.5; });
  } else if (id === 'archviz') {  // city blocks with an AR wireframe overlay
    [[-1.1, -0.4, 1.0, 1.8, 1.0], [0.1, -0.5, 1.1, 3.0, 1.1], [1.3, -0.2, 0.9, 2.1, 0.9], [-0.5, 0.9, 1.0, 1.3, 0.9], [0.9, 1.0, 1.1, 1.0, 0.9]].forEach(([x, z, w, h, d], i) => {
      add(g, new BoxGeometry(w, h, d), mat(i === 1 ? '#7c88a6' : '#a2a8b8'), x, 0.3 + h / 2, z);
    });
    const plan = add(g, new BoxGeometry(1.4, 2.4, 1.4), new MeshBasicMaterial({ color: TEAL, wireframe: true, transparent: true, opacity: 0.9 }), 0.1, 3.0 + 0.0, -0.5);
    plan.position.y = 4.3;
    add(g, new BoxGeometry(0.9, 0.05, 0.9), glow(TEAL, 1, { transparent: true, opacity: 0.5 }), 0.1, 3.9, -0.5);
    anim.push((t) => { plan.rotation.y = t * 0.6; plan.position.y = 4.3 + Math.sin(t * 1.8) * 0.12; });
  }
  g.userData.anim = (t) => anim.forEach((f) => f(t));
  return g;
}

// landmarks: a model + beacon on each island plaza
const gates = [];
for (const c of COUNTRIES) {
  const g = new Group(), base = R + groundAt(c.dir);
  const col = new Color(c.color);
  const ring = makeLandmark(c.id);
  ring.position.y = 0.2; ring.scale.setScalar(1.7);
  const plinth = new Mesh(new CylinderGeometry(4.4, 4.9, 0.3, 8), new MeshStandardMaterial({ color: '#27414a', flatShading: true }));
  plinth.position.y = 0.1;
  const beam = new Mesh(new CylinderGeometry(0.08, 0.08, 22, 6, 1, true), new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
  beam.position.y = 12;
  g.add(plinth, ring, beam);
  g.scale.setScalar(VS * 1.2);
  g.position.copy(c.dir).multiplyScalar(base);
  orient(g, c.dir, anyTangent(c.dir));
  scene.add(g);
  g.userData.country = c;
  gates.push({ c, ring, beam, g });
}

// ---------------------------------------------------------------- player vehicles
function makeWalker() {
  const g = new Group();
  const body = new Mesh(new CapsuleGeometry(0.32, 0.5, 4, 8), new MeshStandardMaterial({ color: '#5de0c4', flatShading: true }));
  body.position.y = 0.6;
  const head = new Mesh(new SphereGeometry(0.28, 10, 8), new MeshStandardMaterial({ color: '#f4f5f7', flatShading: true }));
  head.position.y = 1.25;
  const visor = new Mesh(new BoxGeometry(0.36, 0.13, 0.12), new MeshStandardMaterial({ color: '#9a92ef', emissive: '#9a92ef', emissiveIntensity: 0.8 }));
  visor.position.set(0, 1.28, 0.22);
  g.add(body, head, visor); g.userData.body = body;
  return g;
}
function makeBoat() {
  const g = new Group();
  const hull = new Mesh(new BoxGeometry(0.9, 0.35, 2.0), new MeshStandardMaterial({ color: '#f4f5f7', flatShading: true }));
  hull.position.y = 0.15;
  const bow = new Mesh(new ConeGeometry(0.45, 0.7, 4), new MeshStandardMaterial({ color: '#f4f5f7', flatShading: true }));
  bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.position.set(0, 0.15, 1.3); bow.scale.set(1, 1, 0.55);
  const mast = new Mesh(new CylinderGeometry(0.04, 0.04, 1.6, 5), new MeshStandardMaterial({ color: '#3a3f4b' }));
  mast.position.y = 1.05;
  const sail = new Mesh(new ConeGeometry(0.6, 1.3, 3), new MeshStandardMaterial({ color: '#5de0c4', flatShading: true }));
  sail.position.set(0, 1.05, -0.2); sail.scale.set(1, 1, 0.12);
  g.add(hull, bow, mast, sail);
  return g;
}
function makePlane() {
  const g = new Group(), white = new MeshStandardMaterial({ color: '#f4f5f7', flatShading: true });
  const violet = new MeshStandardMaterial({ color: '#9a92ef', flatShading: true });
  const body = new Mesh(new CylinderGeometry(0.22, 0.12, 2.0, 8), white); body.rotation.x = Math.PI / 2;
  const nose = new Mesh(new ConeGeometry(0.22, 0.4, 8), violet); nose.rotation.x = Math.PI / 2; nose.position.z = 1.2;
  const wing = new Mesh(new BoxGeometry(2.6, 0.06, 0.5), violet); wing.position.z = 0.15;
  const tail = new Mesh(new BoxGeometry(0.9, 0.05, 0.3), violet); tail.position.z = -0.85;
  const fin = new Mesh(new BoxGeometry(0.05, 0.45, 0.35), violet); fin.position.set(0, 0.22, -0.85);
  const prop = new Mesh(new BoxGeometry(0.9, 0.08, 0.03), new MeshStandardMaterial({ color: '#3a3f4b' })); prop.position.z = 1.42;
  g.add(body, nose, wing, tail, fin, prop); g.userData.prop = prop;
  return g;
}

const player = {
  up: new Vector3(), fwd: new Vector3(), mode: 'walk', alt: 0, speed: 0, bank: 0, morph: 1,
  target: null,            // unit direction the player is travelling to
  goal: null,              // country to announce on arrival (map shortcut)
  root: new Group(),
  models: { walk: makeWalker(), boat: makeBoat(), plane: makePlane() },
};
// spawn a little way off the Home plaza, facing the gate
{
  const home = COUNTRIES[0].dir, t = anyTangent(home), a = COUNTRIES[0].size * 0.35;
  player.up.copy(home).multiplyScalar(Math.cos(a)).addScaledVector(t, -Math.sin(a)).normalize();
  player.fwd.copy(home).sub(player.up.clone().multiplyScalar(home.dot(player.up))).normalize();
}
for (const k in player.models) { player.root.add(player.models[k]); player.models[k].visible = k === 'walk'; }
scene.add(player.root);

// tap marker
const marker = new Mesh(new RingGeometry(0.5, 0.7, 28), new MeshBasicMaterial({ color: '#5de0c4', side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
marker.visible = false; scene.add(marker);

// puff particles on transform
const puffs = [];
const puffGeo = new IcosahedronGeometry(0.25, 0), puffMat = new MeshStandardMaterial({ color: '#ffffff', flatShading: true, transparent: true });
function puff(at, up) {
  if (REDUCED) return;
  for (let i = 0; i < 12; i++) {
    const m = new Mesh(puffGeo, puffMat.clone());
    m.position.copy(at);
    const v = new Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(4).add(up.clone().multiplyScalar(1.5));
    scene.add(m); puffs.push({ m, v, life: 0.7 });
  }
}

const MODE_LABEL = { walk: 'On foot', boat: 'Sailing', plane: 'Flying' };
function setMode(mode) {
  if (player.mode === mode) return;
  player.mode = mode; player.morph = 0;
  for (const k in player.models) player.models[k].visible = k === mode;
  puff(player.root.position, player.up);
  ui.mode.textContent = MODE_LABEL[mode];
}

// ---------------------------------------------------------------- UI
const $ = (s) => document.querySelector(s);
const ui = {
  mode: $('#mode'), card: $('#card'), cardImg: $('#cardImg'), cardTag: $('#cardTag'),
  cardTitle: $('#cardTitle'), cardBlurb: $('#cardBlurb'), cardGo: $('#cardGo'), labels: $('#labels'),
  map: $('#map'), mapList: $('#mapList'), loader: $('#loader'), here: $('#here'), hint: $('#hint'),
};
for (const c of COUNTRIES) {
  const el = document.createElement('div'); el.className = 'label'; el.textContent = c.name;
  el.style.setProperty('--c', c.color); ui.labels.appendChild(el); c.label = el;
  const li = document.createElement('li');
  li.innerHTML = '<button type="button"><span class="dot"></span><span><b></b><small></small></span></button><a></a>';
  li.querySelector('.dot').style.background = c.color;
  li.querySelector('b').textContent = c.name; li.querySelector('small').textContent = c.tag;
  const a = li.querySelector('a'); a.href = c.href; a.textContent = 'Open page'; a.setAttribute('aria-label', 'Open ' + c.name + ' page');
  li.querySelector('button').addEventListener('click', () => { travelTo(c.dir); toggleMap(false); });
  ui.mapList.appendChild(li);
}
let current = null;
function showCard(c) {
  if (c === current) return;
  current = c;
  if (!c) { ui.card.classList.remove('show'); return; }
  ui.cardTag.textContent = c.tag; ui.cardTitle.textContent = c.name; ui.cardBlurb.textContent = c.blurb;
  ui.cardGo.href = c.href; ui.cardGo.textContent = (c.cta || 'Enter country') + ' \u2192';
  if (c.img) { ui.cardImg.src = c.img; ui.cardImg.alt = ''; ui.cardImg.hidden = false; } else ui.cardImg.hidden = true;
  ui.card.classList.add('show');
}
ui.cardImg.addEventListener('error', () => { ui.cardImg.hidden = true; });
function toggleMap(open = !ui.map.classList.contains('open')) {
  ui.map.classList.toggle('open', open);
  ui.map.setAttribute('aria-hidden', String(!open));
  if (open) ui.mapList.querySelector('button').focus();
}
$('#btnMap').addEventListener('click', () => toggleMap());
$('#btnHelp').addEventListener('click', (e) => { const o = $('#controls').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o)); });
$('#mapClose').addEventListener('click', () => toggleMap(false));

// ---------------------------------------------------------------- click / tap to move
const ray = new Raycaster(), ndc = new Vector2();
const FLY_ANGLE = 0.55; // radians (~11 world units): beyond this over water, take a plane

function pickSurface(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects([landMesh, seaMesh], false)[0];
  return hit ? hit.point.clone().normalize() : null;
}

// Does the straight great-circle route cross open water?
function routeCrossesWater(from, to) {
  const ang = from.angleTo(to), axis = new Vector3().crossVectors(from, to);
  if (axis.lengthSq() < 1e-8) return false;
  axis.normalize();
  const v = new Vector3();
  for (let i = 1; i <= 24; i++) {
    v.copy(from).applyAxisAngle(axis, ang * i / 24);
    if (groundAt(v) < 0.02 && heightAt(v) < 0.02) return true;
  }
  return false;
}

function travelTo(dir) {
  const p = player, to = dir.clone().normalize();
  p.target = to;
  const ang = p.up.angleTo(to), water = routeCrossesWater(p.up, to);
  if (water && ang > FLY_ANGLE) setMode('plane');
  else if (!water && p.mode === 'plane') { /* keep flying until we reach it, then land */ }
  else if (water && p.mode === 'plane') { /* already airborne */ }
  else setMode(groundAt(p.up) > 0.02 ? 'walk' : 'boat');
  p.fromPlane = p.mode === 'plane';
  marker.position.copy(to).multiplyScalar(R + Math.max(0.06, groundAt(to) + 0.06));
  orient(marker, to, anyTangent(to)); marker.rotateX(Math.PI / 2);
  marker.visible = true; marker.userData.t = 0;
  ui.hint.classList.add('gone');
}

const keys = new Set();
function toggleFly() {
  player.target = null; marker.visible = false;
  setMode(player.mode === 'plane' ? (groundAt(player.up) > 0.02 ? 'walk' : 'boat') : 'plane');
}
const pts = new Map();   // active pointers
let down = null, rotating = false, lastMidX = 0;
const midX = () => { let t = 0; pts.forEach((v) => (t += v.x)); return t / pts.size; };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (e.button !== 0 || pts.size > 1) { rotating = true; down = null; lastMidX = midX(); return; }  // right/middle drag or two fingers = rotate
  down = e.pointerId;
  const d = pickSurface(e); if (d) travelTo(d);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (rotating) { const m = midX(); camDrag += (m - lastMidX) * 0.008; lastMidX = m; return; }
  if (e.pointerId !== down) return;   // hold + drag keeps steering
  const d = pickSurface(e); if (d) travelTo(d);
});
const upEvt = (e) => { pts.delete(e.pointerId); if (e.pointerId === down) down = null; if (!pts.size) rotating = false; else lastMidX = midX(); };
canvas.addEventListener('pointerup', upEvt); canvas.addEventListener('pointercancel', upEvt);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); camZoom = MathUtils.clamp(camZoom * (1 + e.deltaY * 0.001), 0.6, 1.8); }, { passive: false });
// on-screen rotate buttons (hold)
for (const [id, dir] of [['#rotL', -1], ['#rotR', 1]]) {
  const b = $(id), stop = () => { camSpin = 0; };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); camSpin = dir; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => b.addEventListener(n, stop));
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); }
  else if (k === 'q') camSpin = -1;
  else if (k === 'e') camSpin = 1;
  else if (k === 'f' || k === ' ') { e.preventDefault(); if (!e.repeat) toggleFly(); }
  else if (k === 'm') toggleMap();
  else if (k === 'escape') toggleMap(false);
  else if (k === 'enter' && current && document.activeElement === document.body) location.href = current.href;
});

// ---------------------------------------------------------------- loop
const tmp = new Vector3(), tmp2 = new Vector3(), camPos = new Vector3(), camLook = new Vector3();
let first = true, last = performance.now(), time = 0;
const camUp = new Vector3(0, 1, 0);
const camRef = player.fwd.clone().negate();   // unit tangent pointing from player towards camera
let camSpin = 0, camDrag = 0, camZoom = 1;

function step(dt) {
  time += dt;
  seaUniforms.uTime.value = time;
  const p = player;
  let turn = 0, thr = 0;

  const held = (...ks) => ks.some((k) => keys.has(k));
  const kx = (held('d', 'arrowright') ? 1 : 0) - (held('a', 'arrowleft') ? 1 : 0);
  const ky = (held('w', 'arrowup') ? 1 : 0) - (held('s', 'arrowdown') ? 1 : 0);
  if (kx || ky) {
    // keyboard: move relative to the camera view
    p.target = null; marker.visible = false;
    const right = tmp.crossVectors(camRef, p.up);                 // screen-right = forward × up, forward = -camRef
    tmp2.copy(camRef).multiplyScalar(-ky).addScaledVector(right, kx).normalize();
    const side = tmp.crossVectors(p.up, p.fwd).dot(tmp2), ahead = p.fwd.dot(tmp2);
    turn = ahead < -0.2 ? (side >= 0 ? 1 : -1) : MathUtils.clamp(side * 4, -1, 1);
    thr = MathUtils.clamp(ahead * 2 + 0.6, 0.2, 1);
  } else if (p.target) {
    const dist = p.up.angleTo(p.target) * R;
    // desired heading: tangent at p.up pointing to target
    tmp.copy(p.target).sub(tmp2.copy(p.up).multiplyScalar(p.target.dot(p.up)));
    if (tmp.lengthSq() > 1e-10) {
      tmp.normalize();
      const side = tmp2.crossVectors(p.up, p.fwd).dot(tmp);      // >0 → target on left
      const ahead = p.fwd.dot(tmp);
      turn = ahead < 0 ? (side >= 0 ? 1 : -1) : MathUtils.clamp(side * 4, -1, 1);
      thr = MathUtils.clamp(ahead * 1.5 + 0.35, 0.15, 1) * smooth(0.5, 5, dist);
      if (p.mode === 'plane') thr = 1;
    }
    const arrive = p.mode === 'plane' ? 4 : 0.8;
    if (dist < arrive) {
      p.target = null; marker.visible = false;
      if (p.mode === 'plane') setMode(groundAt(p.up) > 0.02 ? 'walk' : 'boat');
    }
  }

  // turning (planes bank, others pivot faster)
  const turnRate = (p.mode === 'plane' ? 1.6 : 3.2) * turn * dt;
  if (turnRate) { _q.setFromAxisAngle(p.up, turnRate); p.fwd.applyQuaternion(_q); }
  p.bank = MathUtils.lerp(p.bank, p.mode === 'plane' ? -turn * 0.55 : 0, 1 - Math.exp(-dt * 5));

  // forward step along the great circle
  const want = SPEED[p.mode] * thr;
  p.speed = MathUtils.lerp(p.speed, want, 1 - Math.exp(-dt * 6));
  if (p.speed > 0.001) {
    const a = (p.speed * dt) / (R + p.alt);
    const nu = tmp.copy(p.up).multiplyScalar(Math.cos(a)).addScaledVector(p.fwd, Math.sin(a)).normalize();
    p.fwd.multiplyScalar(Math.cos(a)).addScaledVector(p.up, -Math.sin(a)).normalize();
    p.up.copy(nu);
  }
  p.fwd.sub(tmp.copy(p.up).multiplyScalar(p.fwd.dot(p.up))).normalize();

  // transform at the shoreline
  const g = groundAt(p.up);
  if (p.mode === 'walk' && g < 0.02) setMode('boat');
  else if (p.mode === 'boat' && g > 0.12) setMode('walk');

  // altitude
  const wantAlt = p.mode === 'plane' ? Math.max(ALT.plane, g + 3) : g + ALT[p.mode];
  p.alt = first ? wantAlt : MathUtils.lerp(p.alt, wantAlt, 1 - Math.exp(-dt * (p.mode === 'plane' ? 1.5 : 12)));

  p.root.position.copy(p.up).multiplyScalar(R + p.alt);
  orient(p.root, p.up, p.fwd);
  p.root.rotateZ(p.bank);

  // vehicle animation
  p.morph = Math.min(1, p.morph + dt * 4);
  const s = REDUCED ? 1 : 1 - Math.pow(1 - p.morph, 3) * 0.9 + Math.sin(p.morph * Math.PI) * 0.15;
  const m = p.models[p.mode]; m.scale.setScalar(s * VS);
  if (p.mode === 'walk') {
    const mv = Math.min(1, p.speed / SPEED.walk);
    m.userData.body.position.y = 0.6 + Math.abs(Math.sin(time * 11)) * 0.12 * mv;
    m.rotation.z = Math.sin(time * 11) * 0.08 * mv;
  } else if (p.mode === 'boat') {
    m.rotation.z = Math.sin(time * 2.1) * 0.08; m.rotation.x = Math.sin(time * 1.7) * 0.05; m.position.y = Math.sin(time * 2.6) * 0.06;
  } else {
    m.userData.prop.rotation.z += dt * 40;
  }

  if (marker.visible) { marker.userData.t += dt; const k = 1 + Math.sin(marker.userData.t * 6) * 0.15; marker.scale.set(k * VS, k * VS, k * VS); }
  for (const gt of gates) {
    gt.ring.userData.anim(time);
    gt.beam.material.opacity = 0.25 + Math.sin(time * 2 + gt.c.dir.x * 5) * 0.1;
  }
  if (!REDUCED) clouds.rotation.y += dt * 0.012;
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i]; f.life -= dt;
    f.m.position.addScaledVector(f.v, dt); f.v.multiplyScalar(0.92);
    f.m.material.opacity = Math.max(0, f.life / 0.7); f.m.scale.setScalar(1 + (0.7 - f.life) * 2);
    if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); puffs.splice(i, 1); }
  }

  sun.position.copy(p.up).multiplyScalar(140).addScaledVector(p.fwd, -60).add(tmp.crossVectors(p.up, p.fwd).multiplyScalar(60));

  // camera: holds its own bearing (does not swing with the player's heading); the user spins it
  const plane = p.mode === 'plane';
  if (camSpin || camDrag) { _q.setFromAxisAngle(p.up, camSpin * dt * 1.6 + camDrag); camRef.applyQuaternion(_q); camDrag = 0; }
  camRef.sub(tmp.copy(p.up).multiplyScalar(camRef.dot(p.up))).normalize();   // stay tangent as we travel
  const dist = (plane ? 26 : 20) * camZoom, height = (plane ? 17 : 16) * camZoom;
  camPos.copy(p.root.position).addScaledVector(p.up, height).addScaledVector(camRef, dist);
  camLook.copy(p.root.position).addScaledVector(p.up, 1.5);
  const k = first ? 1 : 1 - Math.exp(-dt * 5);
  camera.position.lerp(camPos, k);
  camUp.lerp(p.up, k).normalize();
  camera.up.copy(camUp);
  camera.lookAt(camLook);

  // nearby country card (not while flying)
  const c = countryNear(p.up, 0.8);
  showCard(c && p.mode !== 'plane' ? c : null);
  ui.here.textContent = c ? c.name : 'Open sea';
  first = false;
}

function updateLabels() {
  const w = innerWidth, h = innerHeight;
  for (const c of COUNTRIES) {
    tmp.copy(c.dir).multiplyScalar(R + groundAt(c.dir) + 7);
    tmp2.copy(camera.position).sub(tmp).normalize();
    const facing = tmp2.dot(c.dir), dist = camera.position.distanceTo(tmp);
    tmp.project(camera);
    const vis = facing > 0.05 && tmp.z < 1 && dist < 130 && c !== current;
    c.label.style.opacity = vis ? String(MathUtils.clamp((130 - dist) / 40, 0, 1)) : '0';
    c.label.style.transform = 'translate(-50%,-100%) translate(' + ((tmp.x * 0.5 + 0.5) * w) + 'px,' + ((-tmp.y * 0.5 + 0.5) * h) + 'px)';
  }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 70 : 55;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();


// ---------------------------------------------------------------- minimap (azimuthal equidistant, centred on the player, rotates with the camera)
const mini = $('#mini'), mctx = mini.getContext('2d');
let miniHover = null;
const miniDpr = Math.min(devicePixelRatio, 2);
function miniSize() { const s = mini.clientWidth; if (mini.width !== s * miniDpr) { mini.width = s * miniDpr; mini.height = s * miniDpr; } return s; }
function miniBasis() {
  const p = player, f = tmp.copy(camRef).negate();                    // screen-up on the map = camera forward
  return { f: f.clone(), r: new Vector3().crossVectors(f, p.up).normalize() };
}
function miniPos(d, B, rad) {
  const ang = Math.acos(MathUtils.clamp(d.dot(player.up), -1, 1));
  tmp2.copy(d).sub(tmp.copy(player.up).multiplyScalar(d.dot(player.up)));
  const l = tmp2.length(); if (l < 1e-6) return [0, 0];
  tmp2.multiplyScalar(1 / l);
  const k = (ang / Math.PI) * rad;
  return [tmp2.dot(B.r) * k, -tmp2.dot(B.f) * k];
}
function drawMini() {
  const s = miniSize(), rad = s / 2 - 6, B = miniBasis();
  mctx.setTransform(miniDpr, 0, 0, miniDpr, 0, 0);
  mctx.clearRect(0, 0, s, s);
  mctx.translate(s / 2, s / 2);
  mctx.fillStyle = 'rgba(14,16,22,.82)'; mctx.beginPath(); mctx.arc(0, 0, rad + 4, 0, 7); mctx.fill();
  mctx.strokeStyle = '#23262d'; mctx.lineWidth = 1;
  for (const f of [1, 0.66, 0.33]) { mctx.beginPath(); mctx.arc(0, 0, rad * f, 0, 7); mctx.stroke(); }
  mctx.strokeStyle = '#2f3440'; mctx.beginPath(); mctx.arc(0, 0, rad + 4, 0, 7); mctx.stroke();
  let hov = null, hovD = 1e9;
  for (const c of COUNTRIES) {
    const [x, y] = miniPos(c.dir, B, rad);
    mctx.fillStyle = c.color; mctx.globalAlpha = c === current ? 1 : 0.85;
    mctx.beginPath(); mctx.arc(x, y, c === current ? 6 : 4.2, 0, 7); mctx.fill();
    if (c === current) { mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5; mctx.stroke(); }
    mctx.globalAlpha = 1;
    if (miniHover) { const d = Math.hypot(x - miniHover.x, y - miniHover.y); if (d < 11 && d < hovD) { hov = c; hovD = d; } }
    c._mx = x; c._my = y;
  }
  if (player.target) {
    const [x, y] = miniPos(player.target, B, rad);
    mctx.strokeStyle = TEAL; mctx.lineWidth = 1.5; mctx.beginPath(); mctx.arc(x, y, 5, 0, 7); mctx.stroke();
  }
  // player arrow
  const hx = player.fwd.dot(B.r), hy = -player.fwd.dot(B.f), a = Math.atan2(hx, -hy);
  mctx.save(); mctx.rotate(a); mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(0, -7); mctx.lineTo(5, 5); mctx.lineTo(0, 2.5); mctx.lineTo(-5, 5); mctx.closePath(); mctx.fill(); mctx.restore();
  if (hov) {
    mctx.font = '500 11px JetBrains Mono, monospace'; mctx.textAlign = 'center';
    const w = mctx.measureText(hov.name).width + 12, ty = Math.min(rad - 8, Math.max(-rad + 14, hov._my - 12));
    mctx.fillStyle = 'rgba(7,8,11,.92)'; mctx.fillRect(Math.max(-s / 2 + w / 2 + 2, Math.min(s / 2 - w / 2 - 2, hov._mx)) - w / 2, ty - 11, w, 16);
    mctx.fillStyle = '#f4f5f7'; mctx.fillText(hov.name, Math.max(-s / 2 + w / 2 + 2, Math.min(s / 2 - w / 2 - 2, hov._mx)), ty + 1);
  }
}
mini.addEventListener('pointermove', (e) => { const r = mini.getBoundingClientRect(); miniHover = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; });
mini.addEventListener('pointerleave', () => { miniHover = null; });
mini.addEventListener('pointerdown', (e) => {          // tap the map to travel there
  e.stopPropagation();
  const r = mini.getBoundingClientRect(), rad = r.width / 2 - 6;
  const x = (e.clientX - r.left - r.width / 2) / rad, y = (e.clientY - r.top - r.height / 2) / rad, l = Math.hypot(x, y);
  if (l > 1.04) return;
  const B = miniBasis(), ang = Math.min(l, 1) * Math.PI;
  // nearest country dot wins if the tap is close to one
  let hit = null, hd = 14;
  for (const c of COUNTRIES) { const d = Math.hypot(c._mx - x * rad, c._my - y * rad); if (d < hd) { hd = d; hit = c; } }
  if (hit) { travelTo(hit.dir); return; }
  const t = new Vector3().addScaledVector(B.r, x / (l || 1)).addScaledVector(B.f, -y / (l || 1)).normalize();
  travelTo(new Vector3().copy(player.up).multiplyScalar(Math.cos(ang)).addScaledVector(t, Math.sin(ang)));
});

// test hook (harmless in production)
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'q' || k === 'e') camSpin = 0; });
addEventListener('blur', () => { keys.clear(); camSpin = 0; });
window.__world = { player, travelTo, COUNTRIES, heightAt };

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt);
  renderer.render(scene, camera);
  updateLabels();
  drawMini();
  requestAnimationFrame(frame);
}
requestAnimationFrame((t) => { last = t; frame(t); ui.loader.classList.add('done'); document.body.classList.add('ready'); });
