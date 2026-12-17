// Ben Jeffreys — portfolio globe.
// One island ("country") per project. Walk on land, sail on water, fly between islands.
// Source for assets/world/world.js — rebuild with `npm run build` inside /world.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector3, Quaternion, Matrix4, Object3D, Group,
  IcosahedronGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, BoxGeometry, TorusGeometry,
  CapsuleGeometry, BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, PointsMaterial,
  Mesh, InstancedMesh, Points, HemisphereLight, DirectionalLight, AmbientLight,
  BackSide, AdditiveBlending, Raycaster, Vector2, Sphere, RingGeometry, DoubleSide, SRGBColorSpace, ACESFilmicToneMapping, NoToneMapping, MathUtils,
  BufferAttribute, DataTexture, RedFormat, UnsignedByteType, LinearFilter, RepeatWrapping, ClampToEdgeWrapping, LineSegments, EdgesGeometry, LineBasicMaterial, WebGLRenderTarget, HalfFloatType,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Style variant: world.html?style=holo renders the whole world as a neon holographic wireframe (bloom: ?bloom=0 turns it off).
const QS = new URLSearchParams(location.search);
const HOLO = QS.get('style') === 'holo';
const CLASSIC = QS.get('style') === 'classic';   // ?style=classic: the original flat low-poly look
const MIX = !HOLO && !CLASSIC;                   // default: soft diorama islands with neon Tron accents
// Bloom is the costliest effect: off by default on weak devices (few cores, little memory, small high-DPR screens); ?bloom=1 forces it on, ?bloom=0 off.
const WEAK = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || (innerWidth < 700 && devicePixelRatio >= 3);
const BLOOM = !CLASSIC && (QS.get('bloom') === '1' || (QS.get('bloom') !== '0' && !WEAK));
if (HOLO) document.body.classList.add('holo');
if (MIX) document.body.classList.add('mix');
const TEAL = new Color('#5de0c4'), VIOLET = new Color('#9a92ef');

// ---------------------------------------------------------------- data
// Copy mirrors the homepage cards (index.html). Keep it in sync, and keep it honest.
const COUNTRIES = [
  { id: 'home', name: 'Home', tag: 'START HERE', href: 'index.html#about',
    blurb: 'Ben Jeffreys · XR designer. Walk to an island to visit a project, or open the map to fly straight there.',
    color: '#5de0c4', size: 0.30, cta: 'About Ben' },
  { id: 'e1game', name: 'E1 Game', tag: 'FLAGSHIP · SIMULATION · GAME', href: 'project.html',
    blurb: 'Sole game designer · progression, customisation, HUD and game feel · Unreal Engine 5',
    color: '#5de0c4', size: 0.42, hero: true },
  { id: 'shatterfall', name: 'Shatterfall', tag: 'GAME DESIGN · ENCOUNTERS', href: 'shatterfall.html',
    blurb: 'Co-op survival game · difficulty scaling, item balancing, encounter pacing & playtesting',
    img: 'assets/web/shatterfall-maptiles.jpg', color: '#9a92ef', size: 0.27 },
  { id: 'arapp', name: 'AR Table-Top App', tag: 'AR · LIVE EVENTS', href: 'arapp.html',
    blurb: 'Product owner · UI/UX for a live AR race viewer, UIM E1 world championship',
    img: 'assets/web/arapp-poster.jpg', color: '#5de0c4', size: 0.26 },
  { id: 'helmsman', name: 'Helmsman Simulator', tag: 'SPATIAL · VR', href: 'helmsman.html',
    blurb: "Lead designer & producer · ship's bridge VR · built for Royal Navy training",
    img: 'assets/web/helmsman-poster.jpg', color: '#9a92ef', size: 0.28 },
  { id: 'openworld', name: 'Semi-Open-World Prototype', tag: 'UNREAL · PROTOTYPE', href: 'openworld.html', verify: true,
    blurb: 'Personal project · GDD and 2D level docs to a playable 3D world in Unreal, with working enemy AI',
    img: 'assets/web/openworld-action-1.jpg', color: '#5de0c4', size: 0.31 },
  { id: 'unannounced', name: 'Unannounced game', tag: 'UNANNOUNCED', href: null,
    blurb: 'Story-driven third-person action game · Unreal Engine 5 · game design in a small independent team, in pre-production',
    color: '#9a92ef', size: 0.27 },
  { id: 'mocap', name: 'Mocap → AR', tag: 'MOCAP · AR', href: 'mocap.html',
    blurb: 'Performance capture into AR · Apple Vision Pro & live Meta Quest 3',
    img: 'assets/web/mocap-studio-1-poster.jpg', color: '#9a92ef', size: 0.25 },
  { id: 'archviz', name: 'AR in the Built Environment', tag: 'AR · BUILT ENVIRONMENT', href: 'archviz.html',
    blurb: 'Geolocated AR viewer for assessing planned buildings on-site',
    color: '#5de0c4', size: 0.25 },
];

const R = 48;              // planet radius (sea level): bigger = flatter underfoot
const SEA_FLOOR = -1.4;    // relative to sea level
const PEAK = 1.6;          // plateau height of an island
const SPEED = { walk: 10, boat: 17, plane: 36 };
const VS = 1.5;            // vehicle / landmark scale
const ALT = { walk: 0, boat: 0.05, plane: 10 };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Spread island centres evenly (Fibonacci sphere), home first.
// Home sits at the bottom-middle of the world map (lon 0, southern latitudes); the other islands fill the remaining Fibonacci slots.
const HERO_GAP = 0.9;      // E1 Game (the flagship) sits due north of Home, this many radians away: in view from spawn
{
  const others = COUNTRIES.filter((c) => c.id !== 'home' && !c.hero);
  const hy = -1 + 0.5 / COUNTRIES.length * 2;
  COUNTRIES.forEach((c) => {
    if (c.id === 'home') c.dir = new Vector3(Math.sqrt(1 - hy * hy), hy, 0);   // east axis is -z, so z = 0 is lon 0
    else if (c.hero) { const lat = Math.asin(hy) + HERO_GAP; c.dir = new Vector3(Math.cos(lat), Math.sin(lat), 0); }
  });
  // The other islands share a latitude band (-24° to 49°; no polar islands, which stretch on the map); phase picked to maximise the gaps between islands.
  const Y_LO = -0.4, Y_HI = 0.75, PHASE = 2.31;
  others.forEach((c, k) => {
    const y = Y_LO + (Y_HI - Y_LO) * (k + 0.5) / others.length, r = Math.sqrt(1 - y * y);
    const th = k * Math.PI * (3 - Math.sqrt(5)) + PHASE;
    c.dir = new Vector3(Math.cos(th) * r, y, Math.sin(th) * r).normalize();
  });
}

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
  if (h > 0) h += (vnoise(d.x * 38, d.y * 38 + 7, d.z * 38) - 0.5) * 0.24 * smooth(0.05, 0.9, h);   // fine surface detail on land only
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
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); document.body.classList.add('no-webgl'); });
canvas.addEventListener('webglcontextrestored', () => document.body.classList.remove('no-webgl'));
renderer.setPixelRatio(Math.min(devicePixelRatio, HOLO || MIX ? (innerWidth < 700 ? 1.25 : 1.5) : 2));
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = HOLO ? NoToneMapping : ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new Scene();
scene.background = new Color(HOLO ? '#01060a' : MIX ? '#050b14' : '#07080b');
const camera = new PerspectiveCamera(50, 1, 0.1, 1200);

// Holo look for any mesh tree: near-black fill plus neon edge lines in the mesh's own hue (values >1 so bloom picks them up).
function holoify(root) {
  const meshes = [];
  root.traverse((n) => { if (n.isMesh && !n.userData.holo && !(n.material && n.material.wireframe)) meshes.push(n); });
  for (const m of meshes) {
    if (MIX) {   // keep the solid model, just trace its edges in a soft neon
      const hsl = {}, neon = (m.material.color ? m.material.color.clone() : TEAL.clone());
      neon.getHSL(hsl); neon.setHSL(hsl.h, 0.85, 0.7);
      let eg = new EdgesGeometry(m.geometry, 25);
      if (eg.attributes.position.count > 800) eg = new EdgesGeometry(m.geometry, 70);
      const edges = new LineSegments(eg, new LineBasicMaterial({ color: neon, transparent: true, opacity: 0.55 }));
      edges.userData.holo = true; m.userData.holo = true; m.add(edges);
      continue;
    }
    const old = m.material, hsl = {};
    const neon = (old.color ? old.color.clone() : TEAL.clone());
    neon.getHSL(hsl); neon.setHSL(hsl.h, 0.9, 0.62).multiplyScalar(1.7);
    const glow = old.emissive && old.emissive.getHex() !== 0;
    m.material = new MeshBasicMaterial({ color: glow ? neon.clone().multiplyScalar(0.28) : '#020b10', transparent: !!old.transparent, opacity: old.opacity ?? 1,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    m.userData.holo = true;
    if (glow) continue;   // emissive blobs (orbs, cores) stay as a soft fill: dense edge lines on them would bloom into a white ball
    let eg = new EdgesGeometry(m.geometry, 20);
    if (eg.attributes.position.count > 800) eg = new EdgesGeometry(m.geometry, 70);   // smooth meshes: keep only the hard silhouettes
    const edges = new LineSegments(eg, new LineBasicMaterial({ color: neon }));
    edges.userData.holo = true; m.add(edges);
  }
  return root;
}

scene.add(new HemisphereLight('#bfeee4', MIX ? '#3a3a78' : '#2a2350', MIX ? 1.35 : 1.1));
scene.add(new AmbientLight('#ffffff', 0.15));
const sun = new DirectionalLight('#fff3e0', MIX ? 1.8 : 2.2);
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

// land: displaced icosphere, flat shaded, coloured by height
{
  let geo = new IcosahedronGeometry(1, MIX ? 56 : 60);
  if (MIX) { geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo = mergeVertices(geo); }   // indexed, so normals can be smooth
  const pos = geo.attributes.position, col = [], d = new Vector3(), c = new Color();
  const sand = new Color(MIX ? '#f2e2b4' : '#e6d3a3'), grass = new Color(MIX ? '#5cd0a2' : '#3fae8c'), grass2 = new Color(MIX ? '#3fb59c' : '#2d8a7a'),
        rock = new Color(MIX ? '#8d86bf' : '#6f6a8f'), floor = new Color(MIX ? '#12405c' : '#1b3550');
  const hCache = new Map();   // the geometry is non-indexed, so each vertex appears ~6 times: compute its height once
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const key = ((d.x * 1e5) | 0) + ',' + ((d.y * 1e5) | 0) + ',' + ((d.z * 1e5) | 0);
    let h = hCache.get(key); if (h === undefined) { h = heightAt(d); hCache.set(key, h); }
    pos.setXYZ(i, d.x * (R + h), d.y * (R + h), d.z * (R + h));
  }
  if (MIX) {
    // smooth per-vertex colour ramp (sea floor, sand, two greens, rock) with a little noise so the ground isn't flat
    const ramp = new Color();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i); const h = d.length() - R; d.normalize();
      const nz = vnoise(d.x * 26, d.y * 26 + 4, d.z * 26) - 0.5;
      ramp.copy(floor).lerp(sand, smooth(-0.5, 0.05, h))
        .lerp(grass, smooth(0.25, 0.75, h + nz * 0.25))
        .lerp(grass2, smooth(1.0, 2.0, h + nz * 0.5))
        .lerp(rock, smooth(2.0, 3.2, h + nz * 0.6));
      ramp.multiplyScalar(0.94 + nz * 0.16);
      col.push(ramp.r, ramp.g, ramp.b);
    }
  } else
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
  if (HOLO) {
    const bary = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) bary[i * 3 + (i % 3)] = 1;
    geo.setAttribute('aBary', new BufferAttribute(bary, 3));
    scene.add(new Mesh(geo, new ShaderMaterial({ vertexColors: true,
      vertexShader: `attribute vec3 aBary; varying vec3 vB; varying vec3 vC; varying vec3 vN; varying vec3 vV;
        void main(){ vB = aBary; vC = color; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vB; varying vec3 vC; varying vec3 vN; varying vec3 vV;
        void main(){
          float e = min(min(vB.x, vB.y), vB.z), w = fwidth(e) * 1.4;
          float line = 1.0 - smoothstep(0.0, w, e);
          vec3 lc = mix(vec3(0.15, 1.0, 0.82), vec3(0.62, 0.52, 1.0), smoothstep(0.0, 0.1, vC.b - vC.g));
          lc *= mix(1.0, 1.9, step(0.8, vC.r));          // sand: bright shoreline
          lc *= mix(0.22, 1.0, step(0.2, vC.g));          // sea floor: dim
          float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
          vec3 col = vec3(0.004, 0.03, 0.042) + lc * (line * 1.25 + rim * 0.05);
          gl_FragColor = vec4(col, 1.0);
        }` })));
  } else
  {
    const landMat = new MeshStandardMaterial({ vertexColors: true, flatShading: !MIX, roughness: 0.95 });
    if (MIX) {
      // soft smooth-shaded islands + a thin glowing neon coastline
      landMat.onBeforeCompile = (s) => {
        s.vertexShader = 'varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>\n vH = length(position) - ${R.toFixed(1)};`);
        s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           float coast = 1.0 - smoothstep(0.0, 0.2, abs(vH - 0.1) * 1.5);
           totalEmissiveRadiance += vec3(0.1, 0.9, 0.75) * coast * 0.9;`);
      };
    }
    scene.add(new Mesh(geo, landMat));
  }
}

// sea: classic = translucent swell sphere. Default = opaque animated water shader (waves, fresnel, sun glint, shoreline foam, faint neon grid)
const seaUniforms = { uTime: { value: 0 }, uSun: { value: new Vector3(0, 1, 0) } };
{
  if (MIX) {
    // low-res height map of the world (equirectangular) so the water shader knows where the shore is
    const W = 512, H = 256, data = new Uint8Array(W * H), dd = new Vector3();
    for (let y = 0; y < H; y++) {
      const lat = ((y + 0.5) / H - 0.5) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5) / W - 0.5) * Math.PI * 2;
        dd.set(cl * Math.cos(lon), sl, -cl * Math.sin(lon));
        data[y * W + x] = Math.round(MathUtils.clamp((heightAt(dd) + 1.4) / 5.9, 0, 1) * 255);
      }
    }
    const tex = new DataTexture(data, W, H, RedFormat, UnsignedByteType);
    tex.magFilter = tex.minFilter = LinearFilter; tex.wrapS = RepeatWrapping; tex.wrapT = ClampToEdgeWrapping; tex.generateMipmaps = false; tex.needsUpdate = true;
    scene.add(new Mesh(new IcosahedronGeometry(R, 40), new ShaderMaterial({
      uniforms: { uTime: seaUniforms.uTime, uSun: seaUniforms.uSun, uMap: { value: tex },
        cDeep: { value: new Color('#06304f') }, cShallow: { value: new Color('#1ab5c0') }, cSky: { value: new Color('#7fd8ff') }, cFoam: { value: new Color('#eafffb') } },
      vertexShader: `uniform float uTime; varying vec3 vD; varying vec3 vP;
        void main(){
          vD = normalize(position); vec3 p = position;
          float sw = sin(p.x*0.55 + uTime*1.1) * sin(p.z*0.5 + uTime*0.9) * 0.09 + sin((p.x+p.y)*0.8 + uTime*1.6) * 0.05;
          p += vD * sw; vP = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uTime; uniform vec3 uSun; uniform sampler2D uMap; uniform vec3 cDeep, cShallow, cSky, cFoam; varying vec3 vD; varying vec3 vP;
        void main(){
          vec3 N0 = normalize(vD);
          vec3 T = normalize(cross(N0, abs(N0.y) < 0.95 ? vec3(0.,1.,0.) : vec3(1.,0.,0.))), B = cross(N0, T);
          float t = uTime;
          // small ripples: gradient of a few travelling sines
          float gx = cos(vP.x*2.3 + t*1.7)*0.5 + cos((vP.x+vP.z)*3.1 - t*1.3)*0.35, gz = cos(vP.z*2.1 - t*1.5)*0.5 + cos((vP.z-vP.y)*2.8 + t*1.1)*0.35;
          vec3 N = normalize(N0 + (T*gx + B*gz) * 0.07);
          vec3 V = normalize(cameraPosition - vP), L = normalize(uSun);
          // shore: sample the world height map
          vec2 uv = vec2(atan(-vD.z, vD.x) / 6.2831853 + 0.5, asin(clamp(vD.y, -1.0, 1.0)) / 3.14159265 + 0.5);
          float h = texture2D(uMap, uv).r * 5.9 - 1.4;
          float shallow = smoothstep(-1.38, -0.25, h);
          vec3 col = mix(cDeep, cShallow, pow(shallow, 1.6));
          float diff = 0.55 + 0.45 * max(dot(N, L), 0.0);
          col *= diff;
          float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          col = mix(col, cSky, fr * 0.4);
          vec3 R = reflect(-L, N); col += vec3(1.0, 0.95, 0.85) * pow(max(dot(R, V), 0.0), 90.0) * 0.9;
          // shoreline foam: a solid line at the water's edge plus a few lapping bands
          float edge = smoothstep(-0.55, 0.0, h);
          float bands = smoothstep(0.55, 0.9, sin(h * 17.0 - t * 1.3 + sin(vP.x * 0.8 + vP.z * 0.7) * 1.4) * 0.5 + 0.5) * edge * (1.0 - smoothstep(-0.02, 0.1, h));
          float line = smoothstep(-0.16, -0.02, h) * (1.0 - smoothstep(0.0, 0.12, h));
          col = mix(col, cFoam, clamp(bands * 0.55 + line * 0.9, 0.0, 1.0));
          // faint neon grid + slow scan sweep
          vec2 ll = vec2(uv.x * 72.0, uv.y * 36.0);
          // line widths from the continuous direction vector, not from the wrapping longitude (no seam at +-180 degrees)
          float fwv = length(fwidth(vD)), clat = max(sqrt(1.0 - vD.y * vD.y), 0.08);
          vec2 f = min(vec2(fwv / clat / 6.2831853 * 72.0, fwv / 3.14159265 * 36.0), vec2(0.2));
          vec2 gg = abs(fract(ll - 0.5) - 0.5) / f;
          float grid = (1.0 - min(min(gg.x, gg.y), 1.0)) * (1.0 - pow(abs(vD.y), 10.0)) * (1.0 - edge);
          float scan = smoothstep(0.97, 1.0, sin(vD.y * 30.0 - t * 0.9) * 0.5 + 0.5);
          col += vec3(0.05, 0.6, 0.75) * grid * 0.16 + vec3(0.2, 0.5, 0.9) * scan * 0.06;
          gl_FragColor = vec4(col, 1.0);
        }` })));
  } else {
    const mat = new MeshStandardMaterial({ color: '#1e8fa3', transparent: true, opacity: 0.78, roughness: 0.35, metalness: 0.1, flatShading: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = seaUniforms.uTime;
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         float sw = sin(position.x*0.9 + uTime*1.3) * cos(position.z*0.8 + uTime) * 0.06;
         transformed += normalize(position) * sw;`);
    };
    if (HOLO) {
      scene.add(new Mesh(new IcosahedronGeometry(R, 40), new ShaderMaterial({ transparent: true, uniforms: { uTime: seaUniforms.uTime },
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform float uTime; varying vec3 vD;
          float grid(vec2 p){ vec2 f = min(fwidth(p), vec2(0.2)); vec2 g = abs(fract(p - 0.5) - 0.5) / f; return 1.0 - min(min(g.x, g.y), 1.0); }
          void main(){
            vec2 ll = vec2(atan(vD.z, vD.x + 1e-5) * 11.459, asin(clamp(vD.y, -1.0, 1.0)) * 22.918);
            float g = grid(ll), g2 = grid(ll * 0.2) ;
            float scan = smoothstep(0.96, 1.0, sin(vD.y * 40.0 - uTime * 1.2) * 0.5 + 0.5);
            vec3 col = vec3(0.0, 0.03, 0.05) + vec3(0.03, 0.55, 0.65) * (g * 0.28 + g2 * 0.6) * (1.0 - pow(abs(vD.y), 10.0)) + vec3(0.3, 0.5, 1.0) * scan * 0.18;
            gl_FragColor = vec4(min(col, vec3(2.0)), 0.88);
          }` })));
    } else scene.add(new Mesh(new IcosahedronGeometry(R, 40), mat));
  }
}

// atmosphere glow
scene.add(new Mesh(new SphereGeometry(R * 1.32, 48, 48), new ShaderMaterial({
  side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vV;
    void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); vec3 c = mix(vec3(0.36,0.88,0.77), vec3(0.6,0.57,0.94), f);
      gl_FragColor = vec4(c, f*${HOLO ? '0.3' : MIX ? '0.4' : '0.55'}); }`,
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
  const WF = (c, o) => new MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: o });
  const trees = new InstancedMesh(treeGeo, HOLO ? WF(new Color('#1fe0b8').multiplyScalar(1.6), 0.9) : new MeshStandardMaterial({ color: '#2f9a78', flatShading: true }), 900);
  const trunks = new InstancedMesh(trunkGeo, HOLO ? WF('#0d4b52', 0.7) : new MeshStandardMaterial({ color: '#6b4a3a', flatShading: true }), 900);
  const rocks = new InstancedMesh(rockGeo, HOLO ? WF(new Color('#9a92ef').multiplyScalar(1.5), 0.9) : new MeshStandardMaterial({ color: '#7d78a3', flatShading: true }), 260);
  const o = new Object3D(); let nt = 0, nr = 0, tries = 0;
  while ((nt < 900 || nr < 260) && tries++ < 50000) {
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

// clouds: one InstancedMesh (single draw call); the parent Group drifts slowly
const clouds = new Group();
{
  const mat = HOLO ? new MeshBasicMaterial({ color: '#7d78ff', wireframe: true, transparent: true, opacity: 0.28 }) : new MeshStandardMaterial({ color: '#e9ecff', flatShading: true, roughness: 1, transparent: true, opacity: 0.92 });
  const NC = 28, puffs3 = []; for (let i = 0; i < NC; i++) puffs3.push(3 + (i % 3));
  const total = puffs3.reduce((x, y) => x + y, 0), inst = new InstancedMesh(new IcosahedronGeometry(1, 0), mat, total);
  const o = new Object3D(), cg = new Object3D(); let n = 0;
  for (let i = 0; i < NC; i++) {
    const d = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    cg.position.copy(d).multiplyScalar(R + 30 + Math.random() * 4); orient(cg, d, anyTangent(d)); cg.updateMatrix();
    for (let k = 0; k < puffs3[i]; k++) {
      o.position.set((k - 1.5) * 1.1, Math.random() * 0.4, Math.random() * 0.8);
      const sc = 1.2 + Math.random() * 1.2; o.scale.set(sc, sc * 0.7, sc); o.rotation.set(0, 0, 0); o.updateMatrix();
      inst.setMatrixAt(n++, new Matrix4().multiplyMatrices(cg.matrix, o.matrix));
    }
  }
  clouds.add(inst); scene.add(clouds);
}


// ---------------------------------------------------------------- project landmarks (low-poly GLBs modelled in Blender, assets/world/models)
// Node names drive animation: spin_{slow|mid|fast}_* rotate about up, bob_* float, wag_* sway, rock_* rock, wire_* render as wireframe.
const SPIN = { slow: 0.3, mid: 0.9, fast: 2.5 };
const loader = new GLTFLoader();
const modelLoads = [];
function loadLandmark(c, holder) {
  const fns = [];
  holder.userData.anim = (t) => fns.forEach((f) => f(t));
  modelLoads.push(new Promise((resolve) => {
    loader.load('assets/world/models/' + c.id + '.glb', (gltf) => {
      gltf.scene.traverse((n) => {
        const nm = n.name || '', by = n.position.y, rz = n.rotation.z, ry = n.rotation.y, ph = nm.length;
        let m;
        if ((m = nm.match(/^spin_(slow|mid|fast)_/))) { const sp = SPIN[m[1]]; fns.push((t) => { n.rotation.y = ry + t * sp; }); }
        else if (nm.startsWith('bob_')) fns.push((t) => { n.position.y = by + Math.sin(t * 2 + ph) * 0.12; });
        else if (nm.startsWith('wag_')) fns.push((t) => { n.rotation.y = ry + Math.sin(t * 3) * 0.25; });
        else if (nm.startsWith('rock_')) fns.push((t) => { n.rotation.z = rz + Math.sin(t * 0.9) * 0.8; });
        if (nm.startsWith('wire_') && n.isMesh) n.material = new MeshBasicMaterial({ color: '#5de0c4', wireframe: true, transparent: true, opacity: 0.9 });
      });
      if (HOLO) holoify(gltf.scene);   // default style bakes its neon trim into the models themselves
      holder.add(gltf.scene); resolve();
    }, undefined, () => { // fallback if a model is missing: a simple glowing ring
      holder.add(new Mesh(new TorusGeometry(1.5, 0.16, 8, 28), new MeshStandardMaterial({ color: c.color, emissive: c.color, emissiveIntensity: 1.2 })));
      holder.children[0].position.y = 1.7; resolve();
    });
  }));
}

// landmarks: a model + beacon on each island plaza
const gates = [];
for (const c of COUNTRIES) {
  const g = new Group(), base = R + groundAt(c.dir);
  const col = new Color(c.color);
  const ring = new Group(); loadLandmark(c, ring);
  ring.position.y = 0.2; ring.scale.setScalar(c.hero ? 2.5 : 1.7);
  const plinth = new Mesh(new CylinderGeometry(c.hero ? 6.5 : 4.4, c.hero ? 7 : 4.9, 0.3, 8), new MeshStandardMaterial({ color: '#27414a', flatShading: true }));
  plinth.position.y = 0.1; if (HOLO) holoify(plinth);
  const beam = new Mesh(new CylinderGeometry(c.hero ? 0.2 : 0.08, c.hero ? 0.2 : 0.08, c.hero ? 70 : 22, 6, 1, true), new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
  beam.position.y = c.hero ? 36 : 12;
  g.add(plinth, ring, beam);
  if (MIX) {   // neon rim around the plinth
    const rim = new Mesh(new TorusGeometry(c.hero ? 6.8 : 4.6, 0.07, 6, 8), new MeshBasicMaterial({ color: col.clone().multiplyScalar(2.4) }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.27; g.add(rim);
  }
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
  models: HOLO ? { walk: holoify(makeWalker()), boat: holoify(makeBoat()), plane: holoify(makePlane()) } : { walk: makeWalker(), boat: makeBoat(), plane: makePlane() },
};
let freshStart = false;
// spawn a little way off the Home plaza, facing the gate
{
  // returning from a case-study page (world.html#id) spawns beside that island
  let hid = '';
  try { hid = decodeURIComponent(location.hash.slice(1)).toLowerCase(); } catch (e) { /* malformed hash: use Home */ }
  const start = COUNTRIES.find((c) => c.id === hid) || COUNTRIES[0];
  if (hid) history.replaceState(null, '', location.pathname + location.search);   // one-shot: a reload or shared link starts at Home again
  const home = start.dir;
  if (start === COUNTRIES[0]) {
    freshStart = true;
    // fresh visit: stand on Home's northern edge, facing north towards the flagship E1 island
    const north = new Vector3(0, 1, 0).addScaledVector(home, -home.y).normalize(), a = start.size * 0.72;
    player.up.copy(home).multiplyScalar(Math.cos(a)).addScaledVector(north, Math.sin(a)).normalize();
    player.fwd.copy(north).addScaledVector(player.up, -north.dot(player.up)).normalize();
  } else {
    const t = anyTangent(home), a = start.size * 0.35;
    player.up.copy(home).multiplyScalar(Math.cos(a)).addScaledVector(t, -Math.sin(a)).normalize();
    player.fwd.copy(home).sub(player.up.clone().multiplyScalar(home.dot(player.up))).normalize();
  }
}
for (const k in player.models) { player.root.add(player.models[k]); player.models[k].visible = k === 'walk'; }
// Detailed player models (Blender): swap in over the simple built-in ones once loaded. The built-ins stay as the fallback.
if (!HOLO && !CLASSIC) {
  const upgrade = (key, file) => modelLoads.push(new Promise((done) => loader.load('assets/world/models/' + file, (gltf) => {
    const g = player.models[key], find = (n) => gltf.scene.getObjectByName(n);
    const ud = {};
    if (key === 'walk') { ud.body = find('body'); ud.body0 = 0; ud.legL = find('legL'); ud.legR = find('legR'); ud.armL = find('armL'); ud.armR = find('armR'); }
    if (key === 'plane') ud.prop = find('prop');
    if ((key === 'walk' && !ud.body) || (key === 'plane' && !ud.prop)) return done();
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });   // free the replaced built-in model
    g.clear(); g.add(gltf.scene); Object.assign(g.userData, ud); done();
  }, undefined, () => done())));
  upgrade('walk', 'player_walk.glb'); upgrade('boat', 'player_boat.glb'); upgrade('plane', 'player_plane.glb');
}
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
  const a = li.querySelector('a'); if (c.href) a.href = c.href; else a.hidden = true; a.textContent = 'Open page'; a.setAttribute('aria-label', 'Open ' + c.name + ' page'); c.listLink = a;
  li.querySelector('button').addEventListener('click', () => selectProject(c));
  ui.mapList.appendChild(li);
}
// a page that isn't deployed yet shouldn't be a dead link: fall back to the projects list
for (const c of COUNTRIES) if (c.verify) {
  const dead = () => { c.href = 'index.html#work'; if (c.listLink) c.listLink.href = c.href; };
  fetch(c.href, { method: 'HEAD' }).then((r) => { if (!r.ok) dead(); }).catch(dead);
}
let current = null;
function showCard(c) {
  if (c === current) return;
  current = c;
  document.body.classList.toggle('card-open', !!c);
  if (!c) { ui.card.classList.remove('show'); return; }
  ui.cardTag.textContent = c.tag; ui.cardTitle.textContent = c.name; ui.cardBlurb.textContent = c.blurb;
  ui.cardGo.hidden = !c.href;
  if (c.href) { ui.cardGo.href = c.href; ui.cardGo.textContent = (c.cta || 'Enter country') + ' \u2192'; }
  if (c.img) { ui.cardImg.src = c.img; ui.cardImg.alt = ''; ui.cardImg.hidden = false; } else ui.cardImg.hidden = true;
  ui.card.classList.add('show');
}
const cardMin = $('#cardMin');
cardMin.addEventListener('click', () => {
  const m = ui.card.classList.toggle('min');
  cardMin.setAttribute('aria-expanded', String(!m));
  cardMin.setAttribute('aria-label', m ? 'Expand details' : 'Collapse details');
});
ui.cardImg.addEventListener('error', () => { ui.cardImg.hidden = true; });
let mapOpener = null;
function toggleMap(open = !ui.map.classList.contains('open')) {
  if (open === ui.map.classList.contains('open')) return;
  ui.map.classList.toggle('open', open);
  ui.map.setAttribute('aria-hidden', String(!open));
  if (open) { mapOpener = document.activeElement; keys.clear(); ui.mapList.querySelector('button').focus(); }
  else if (mapOpener && mapOpener.focus) { mapOpener.focus(); mapOpener = null; }
}
function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const f = [...ui.map.querySelectorAll('button,a[href]')]; if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!ui.map.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
}
$('#btnMap').addEventListener('click', () => toggleMap());
$('#btnHelp').addEventListener('click', (e) => { const o = $('#controls').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o)); });
$('#mapClose').addEventListener('click', () => toggleMap(false));

// ---------------------------------------------------------------- click / tap to move
const FLY_ANGLE = 0.55; // radians (~26 units): beyond this over water, take a plane
const ray = new Raycaster(), ndc = new Vector2(), pickSphere = new Sphere(new Vector3(), R + 0.8), hitV = new Vector3();

function pickSurface(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectSphere(pickSphere, hitV) ? hitV.clone().normalize() : null;   // analytic, no mesh raycast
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
let down = null, rotating = false, lastMidX = 0, pendingTap = null;
const midX = () => { let t = 0; pts.forEach((v) => (t += v.x)); return t / pts.size; };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (e.button !== 0 || pts.size > 1) { rotating = true; down = null; clearTimeout(pendingTap); lastMidX = midX(); return; }  // right/middle drag or two fingers = rotate
  down = e.pointerId;
  if (e.pointerType === 'touch') {                 // wait a beat: a second finger means rotate, not travel
    const ev = { clientX: e.clientX, clientY: e.clientY };
    clearTimeout(pendingTap); pendingTap = setTimeout(() => { if (!rotating) { const d = pickSurface(ev); if (d) travelTo(d); } }, 90);
  } else { const d = pickSurface(e); if (d) travelTo(d); }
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
for (const [id, dir] of [['#rotL', 1], ['#rotR', -1]]) {
  const b = $(id), stop = () => { camSpin = 0; };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); camSpin = dir; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => b.addEventListener(n, stop));
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); camDrag += dir * 0.35; } });   // keyboard users: one step per press
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey) { keys.clear(); camSpin = 0; return; }       // leave browser shortcuts alone
  if (k === 'escape') { toggleMap(false); return; }
  if (ui.map.classList.contains('open')) { trapFocus(e); return; }
  const t = e.target, onControl = t && t.closest && t.closest('button,a,input,select,textarea');
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { if (onControl && k.startsWith('arrow')) return; keys.add(k); e.preventDefault(); }
  else if (k === 'q') camSpin = 1;
  else if (k === 'e') camSpin = -1;
  else if (k === 'f' || (k === ' ' && !onControl)) { e.preventDefault(); if (!e.repeat) toggleFly(); }
  else if (k === 'm') toggleMap();
  else if (k === 'enter' && current && current.href && !onControl) location.href = current.href;
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'q' || k === 'e') camSpin = 0; if (k === 'meta' || k === 'control') { keys.clear(); camSpin = 0; } });
addEventListener('blur', () => { keys.clear(); camSpin = 0; });

// ---------------------------------------------------------------- loop
const tmp = new Vector3(), tmp2 = new Vector3(), camPos = new Vector3(), camLook = new Vector3();
let first = true, last = performance.now(), time = 0;
const camUp = new Vector3(0, 1, 0);
// start looking North: camera sits south of the player (camRef points from player towards the camera)
const camRef = new Vector3(0, 1, 0).addScaledVector(player.up, -player.up.y).normalize().negate();
player.fwd.copy(camRef).negate();
let camSpin = 0, camDrag = 0, camZoom = freshStart ? 1.65 : 1;   // fresh visits start pulled back so Home's roof doesn't hide the player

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
    const right = tmp.crossVectors(p.up, camRef);                 // screen-right = forward × up with forward = -camRef, i.e. up × camRef
    tmp2.copy(camRef).multiplyScalar(-ky).addScaledVector(right, kx).normalize();
    const side = tmp.crossVectors(p.up, p.fwd).dot(tmp2), ahead = p.fwd.dot(tmp2);
    turn = ahead < -0.2 ? (side >= 0 ? 1 : -1) : MathUtils.clamp(side * 4, -1, 1);
    thr = MathUtils.clamp(ahead * 2 + 0.6, 0.2, 1);
  } else if (p.target) {
    const dist = p.up.angleTo(p.target) * R;
    // desired heading: tangent at p.up pointing to target
    tmp.copy(p.target).sub(tmp2.copy(p.up).multiplyScalar(p.target.dot(p.up)));
    if (tmp.lengthSq() < 1e-6) tmp.copy(p.fwd);            // target straight behind (antipode): just carry on ahead
    {
      tmp.normalize();
      const side = tmp2.crossVectors(p.up, p.fwd).dot(tmp);      // >0 → target on left
      const ahead = p.fwd.dot(tmp);
      turn = ahead < 0 ? (side >= 0 ? 1 : -1) : MathUtils.clamp(side * 4, -1, 1);
      thr = MathUtils.clamp(ahead * 1.5 + 0.35, 0.15, 1) * smooth(0.5, 5, dist);
      if (p.mode === 'plane') thr = 1;
    }
    if (p.mode === 'plane' && dist < 24) setMode(groundAt(p.up) > 0.02 ? 'walk' : 'boat');   // a plane can't turn tightly enough to hit a close target: land and finish on foot / by boat
    if (dist < 0.8) { p.target = null; marker.visible = false; }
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
    m.userData.body.position.y = (m.userData.body0 ?? 0.6) + Math.abs(Math.sin(time * 11)) * 0.1 * mv;
    if (m.userData.legL) {
      const sw = Math.sin(time * 11) * 0.75 * mv;
      m.userData.legL.rotation.x = sw; m.userData.legR.rotation.x = -sw; m.userData.armL.rotation.x = -sw * 0.8; m.userData.armR.rotation.x = sw * 0.8;
    }
    m.rotation.z = Math.sin(time * 11) * 0.08 * mv;
  } else if (p.mode === 'boat') {
    m.rotation.z = Math.sin(time * 2.1) * 0.08; m.rotation.x = Math.sin(time * 1.7) * 0.05; m.position.y = Math.sin(time * 2.6) * 0.06;
  } else {
    m.userData.prop.rotation.z += dt * 40;
  }

  if (marker.visible) { marker.userData.t += dt; const k = 1 + Math.sin(marker.userData.t * 6) * 0.15; marker.scale.set(k * VS, k * VS, k * VS); }
  for (const gt of gates) {
    gt.ring.userData.anim && gt.ring.userData.anim(time);
    gt.beam.material.opacity = gt.c.hero ? 0.5 + Math.sin(time * 3) * 0.2 : 0.25 + Math.sin(time * 2 + gt.c.dir.x * 5) * 0.1;
  }
  if (!REDUCED) clouds.rotation.y += dt * 0.012;
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i]; f.life -= dt;
    f.m.position.addScaledVector(f.v, dt); f.v.multiplyScalar(0.92);
    f.m.material.opacity = Math.max(0, f.life / 0.7); f.m.scale.setScalar(1 + (0.7 - f.life) * 2);
    if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); puffs.splice(i, 1); }
  }

  sun.position.copy(p.up).multiplyScalar(140).addScaledVector(p.fwd, -60).add(tmp.crossVectors(p.up, p.fwd).multiplyScalar(60));
  seaUniforms.uSun.value.copy(sun.position).normalize();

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

let composer = null;
if (BLOOM) try {
  if (!renderer.capabilities.isWebGL2 || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) throw new Error('no float render targets');
  const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });   // MSAA so edge lines stay clean
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const half = new Vector2(Math.ceil(innerWidth / 2), Math.ceil(innerHeight / 2));   // bloom runs at half resolution: cheap on phones
  composer.addPass(new UnrealBloomPass(half, MIX ? 0.4 : 0.55, 0.4, 0.9));
  composer.addPass(new OutputPass());
} catch (e) { console.warn('Bloom unavailable, using plain rendering', e); composer = null; }
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  if (composer) composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 70 : 55;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();


// ---------------------------------------------------------------- world map (equirectangular "unwrapped" globe, north-up)
const mini = $('#mini'), mctx = mini.getContext('2d');
const MW = 300, MH = 150, miniDpr = Math.min(devicePixelRatio, 2);
let miniHover = null;
const toXY = (d) => [(Math.atan2(-d.z, d.x) / Math.PI + 1) / 2 * MW, (0.5 - Math.asin(MathUtils.clamp(d.y, -1, 1)) / Math.PI) * MH];
const fromXY = (x, y) => { const lon = (x / MW * 2 - 1) * Math.PI, lat = (0.5 - y / MH) * Math.PI; return new Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)); };
// land mask, sampled once from the same height function the globe uses
const landCanvas = document.createElement('canvas'); landCanvas.width = 240; landCanvas.height = 120;
{
  const lc = landCanvas.getContext('2d'), img = lc.createImageData(240, 120), v = new Vector3();
  for (let j = 0; j < 120; j++) for (let i = 0; i < 240; i++) {
    const h = heightAt(v.copy(fromXY((i + 0.5) / 240 * MW, (j + 0.5) / 120 * MH))), o = (j * 240 + i) * 4;
    const land = h > 0.15, hi = h > 1.6;
    img.data[o] = land ? (hi ? 120 : 63) : 14; img.data[o + 1] = land ? (hi ? 150 : 174) : 34; img.data[o + 2] = land ? (hi ? 140 : 140) : 46; img.data[o + 3] = 255;
  }
  lc.putImageData(img, 0, 0);
}
// One renderer for both the corner mini-map and the big map in the project dialog.
function drawWorld(cv, cx, big, hover, selected) {
  const css = cv.clientWidth; if (!css) return null;
  const bw = Math.round(css * miniDpr);
  if (cv.width !== bw) { cv.width = bw; cv.height = Math.round(bw / 2); }
  const k = css / MW, dr = big ? 2.9 : 3.6, sc = big ? 0.72 : 1;
  cx.setTransform(miniDpr * k, 0, 0, miniDpr * k, 0, 0);
  cx.imageSmoothingEnabled = true;
  cx.drawImage(landCanvas, 0, 0, MW, MH);
  cx.strokeStyle = 'rgba(160,180,200,.12)'; cx.lineWidth = big ? 0.35 : 0.5; cx.beginPath();
  for (let i = 1; i < 6; i++) { cx.moveTo(i * MW / 6, 0); cx.lineTo(i * MW / 6, MH); }
  for (let j = 1; j < 3; j++) { cx.moveTo(0, j * MH / 3); cx.lineTo(MW, j * MH / 3); }
  cx.stroke();
  const p = player;
  if (p.target) {                                        // route preview along the great circle
    cx.strokeStyle = '#5de0c4'; cx.lineWidth = big ? 0.8 : 1.2; cx.setLineDash([3, 3]); cx.beginPath();
    const ang = p.up.angleTo(p.target), ax = tmp.crossVectors(p.up, p.target).normalize(); let px = null;
    if (ax.lengthSq() > 0.5) for (let i = 0; i <= 40; i++) {
      const [x, y] = toXY(tmp2.copy(p.up).applyAxisAngle(ax, ang * i / 40));
      if (px === null || Math.abs(x - px) > MW / 2) cx.moveTo(x, y); else cx.lineTo(x, y); px = x;
    }
    cx.stroke(); cx.setLineDash([]);
    const [tx, ty] = toXY(p.target); cx.beginPath(); cx.arc(tx, ty, 4 * sc, 0, 7); cx.stroke();
  }
  // camera view cone + player heading, drawn as true compass bearings (no equirectangular skew near the poles)
  const north = tmp.set(0, 1, 0).addScaledVector(p.up, -p.up.y);
  const hasN = north.lengthSq() > 1e-6; if (hasN) north.normalize();
  const east = new Vector3().crossVectors(north, p.up);   // east = north × up
  const bearing = (v) => hasN ? Math.atan2(v.dot(east), v.dot(north)) : 0;
  const [px0, py0] = toXY(p.up), cb = bearing(tmp2.copy(camRef).negate());
  cx.fillStyle = 'rgba(93,224,196,.22)'; cx.beginPath(); cx.moveTo(px0, py0);
  cx.arc(px0, py0, 46 * sc, cb - Math.PI / 2 - 0.45, cb - Math.PI / 2 + 0.45); cx.closePath(); cx.fill();
  // projects
  let hov = null, hovD = 1e9;
  const hitR = big ? 7 : 9;
  for (const c of COUNTRIES) {
    const [x, y] = toXY(c.dir), on = c === current || c === selected;
    c._mx = x; c._my = y;
    cx.fillStyle = c.color; cx.beginPath(); cx.arc(x, y, on ? dr + 1.4 : dr, 0, 7); cx.fill();
    cx.strokeStyle = on ? '#fff' : 'rgba(7,8,11,.8)'; cx.lineWidth = on ? 1.4 : 0.9; cx.stroke();
    if (hover) { const d = Math.hypot(x - hover.x / k, y - hover.y / k); if (d < hitR && d < hovD) { hov = c; hovD = d; } }
  }
  cx.fillStyle = 'rgba(244,245,247,.75)'; cx.font = '600 ' + (big ? 6 : 9) + 'px JetBrains Mono, monospace'; cx.textAlign = 'left'; cx.fillText('N \u2191', 5, big ? 9 : 11);
  cx.save(); cx.translate(px0, py0); cx.scale(sc, sc); cx.rotate(bearing(p.fwd)); cx.fillStyle = '#fff'; cx.strokeStyle = '#07080b'; cx.lineWidth = 1;
  cx.beginPath(); cx.moveTo(0, -6); cx.lineTo(4.2, 4); cx.lineTo(0, 1.8); cx.lineTo(-4.2, 4); cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
  // labels: every project on the big map; only hovered / current on the mini-map
  const fs = big ? 6.2 : 9.5; cx.font = '500 ' + fs + 'px JetBrains Mono, monospace'; cx.textAlign = 'center';
  for (const c of COUNTRIES) {
    if (!(big || c === hov || c === current)) continue;
    const w = cx.measureText(c.name).width + fs, lx = Math.max(w / 2 + 1, Math.min(MW - w / 2 - 1, c._mx));
    const below = big ? c._my < MH - 14 : c._my <= 22, ly = below ? c._my + dr + fs + 1.5 : c._my - dr - 3.5;
    cx.fillStyle = c === selected || c === hov ? 'rgba(7,8,11,.97)' : 'rgba(7,8,11,.82)'; cx.fillRect(lx - w / 2, ly - fs, w, fs + 3);
    cx.fillStyle = '#f4f5f7'; cx.fillText(c.name, lx, ly + 0.5);
  }
  return hov;
}
function wireMap(cv, getHover, setHover, onClick) {
  cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); setHover({ x: e.clientX - r.left, y: e.clientY - r.top }); });
  cv.addEventListener('pointerleave', () => setHover(null));
  cv.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * MW, y = (e.clientY - r.top) / r.height * MH;
    let hit = null, hd = cv === mini ? 11 : 8;
    for (const c of COUNTRIES) { const d = Math.hypot(c._mx - x, c._my - y); if (d < hd) { hd = d; hit = c; } }
    onClick(hit, x, y);
  });
}
// corner mini-map: click / tap = travel there
wireMap(mini, null, (h) => { miniHover = h; }, (c, x, y) => travelTo(c ? c.dir : fromXY(x, y)));

// big interactive map in the project dialog: pick a project on the map, then travel or open its page
const bigmap = $('#bigmap'), bctx = bigmap.getContext('2d'), mapInfo = $('#mapInfo');
let bigHover = null, bigHov = null, selected = null;
function selectProject(c) {
  selected = c;
  ui.mapList.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(COUNTRIES[i] === c)));
  if (!c) { mapInfo.innerHTML = '<p class="hintline">Select a project on the map or in the list, or click open sea to travel there.</p>'; return; }
  mapInfo.textContent = '';
  const mk = (tag, cls, txt) => { const el = document.createElement(tag); if (cls) el.className = cls; if (txt) el.textContent = txt; return el; };
  const body = mk('div'); body.append(mk('div', 'tag', c.tag), mk('h3', '', c.name), mk('p', '', c.blurb));
  const row = mk('div', 'row'), go = mk('button', 'primary', 'Travel here'), pg = mk('a', 'ghost', 'Open page');
  go.type = 'button'; go.addEventListener('click', () => { travelTo(c.dir); toggleMap(false); });
  if (c.href) { pg.href = c.href; row.append(go, pg); } else { row.append(go); } body.append(row); mapInfo.append(body);
}
wireMap(bigmap, null, (h) => { bigHover = h; }, (c, x, y) => {
  if (c) selectProject(c);
  else { travelTo(fromXY(x, y)); toggleMap(false); }
});
selectProject(null);

// test hook (harmless in production)
if (QS.has('debug')) window.__world = { player, travelTo, COUNTRIES, heightAt, scene, camera, renderer };   // test hook, only with ?debug

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt);
  if (composer) { try { composer.render(); } catch (e) { console.warn('Bloom failed, using plain rendering', e); composer = null; renderer.render(scene, camera); } } else renderer.render(scene, camera);
  updateLabels();
  drawWorld(mini, mctx, false, miniHover, null);
  if (ui.map.classList.contains('open')) { bigHov = drawWorld(bigmap, bctx, true, bigHover, selected); bigmap.style.cursor = bigHov ? 'pointer' : 'crosshair'; }
  requestAnimationFrame(frame);
}
requestAnimationFrame((t) => { last = t; frame(t); });
Promise.race([Promise.all(modelLoads), new Promise((r) => setTimeout(r, 8000))]).then(() => { ui.loader.classList.add('done'); document.body.classList.add('ready'); });
