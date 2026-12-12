// Cup filling line, HMI draft.
// The 3D model comes from Blender (blender/build_line.py). Every device in it carries its PLC name
// (module + device) in the glTF "extras", the same way Hmi.Devices[n] carries ModuleNumber and Name.
// Everything that moves here is a simulation: in the real HMI the values come from Hmi.Devices[n].
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ===================================================================== icons (SF Symbols look)
const ICONS = {
  play: ['f', 'M7.5 4.8v14.4c0 .8.9 1.3 1.6.9l11.3-7.2a1 1 0 0 0 0-1.8L9.1 3.9c-.7-.4-1.6.1-1.6.9z'],
  pause: ['f', 'M6.5 4.5h3.5v15H6.5zM14 4.5h3.5v15H14z'],
  stop: ['f', 'M6 5.5A1.5 1.5 0 0 1 7.5 4h9A1.5 1.5 0 0 1 18 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 18.5z'],
  reset: ['', 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4.5H9'],
  abort: ['', 'M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2zM9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6'],
  bell: ['', 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.6 2H4.4zM10 20.5a2.1 2.1 0 0 0 4 0'],
  x: ['', 'M6.5 6.5l11 11M17.5 6.5l-11 11'],
  chevron: ['', 'M9.5 6l6 6-6 6'],
  warn: ['', 'M12 3.8l9.2 16H2.8zM12 10v4.3M12 17.3v.1'],
  octagon: ['', 'M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2zM12 7.5v5.5M12 16.4v.1'],
  home: ['', 'M3.8 11.2L12 4l8.2 7.2M6 9.5V20h4.5v-5.5h3V20H18V9.5'],
  shield: ['', 'M12 3l7.5 2.8v6c0 4.4-3.1 7.9-7.5 9.2-4.4-1.3-7.5-4.8-7.5-9.2v-6z'],
  flask: ['', 'M9 3h6M10 3v6.2L4.6 18.6A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.4-2.4L14 9.2V3M7.2 15h9.6'],
  cylinder: ['', 'M3 8.5h10.5v7H3zM13.5 11h7.5v2h-7.5zM6 8.5v7M10.5 8.5v7'],
  axis: ['', 'M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5M9 6h6M9 18h6'],
  motor: ['', 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7'],
  bolt: ['f', 'M13.5 2L4.5 13.6h6.3L9.6 22l9.9-12.4h-6.4z'],
  flame: ['', 'M12 3c.8 3.4 5.2 5.6 5.2 10.3a5.2 5.2 0 0 1-10.4 0c0-2.6 1.4-3.8 2.1-5.3.8 1.4 1.6 2 2.6 2.2 0-2.6-.6-4.6.5-7.2z'],
  sensor: ['', 'M12 10.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6'],
  gauge: ['', 'M4 16.5a8 8 0 1 1 16 0M12 16.5l3.8-5M7 16.5h.1M17 16.5h.1'],
  thermo: ['', 'M10 4.2a2 2 0 0 1 4 0v9.6a4 4 0 1 1-4 0zM12 9v7'],
  scale: ['', 'M4.8 20h14.4l-2.2-11H7zM9.4 9a2.6 2.6 0 1 1 5.2 0'],
  lamp: ['', 'M9.2 18h5.6M10 21h4M12 3a6 6 0 0 0-3.4 10.9V16h6.8v-2.1A6 6 0 0 0 12 3z'],
  wind: ['', 'M3 8.5h10.5a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7'],
  lock: ['', 'M6 11h12v9.5H6zM8.5 11V7.6a3.5 3.5 0 0 1 7 0V11'],
  cube: ['', 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5'],
  locate: ['', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4'],
  hand: ['', 'M8.5 12.5V6.8a1.5 1.5 0 0 1 3 0v4.7M11.5 11V5.3a1.5 1.5 0 0 1 3 0V11M14.5 11V6.8a1.5 1.5 0 0 1 3 0v6.7a7.5 7.5 0 0 1-7.5 7.5h-.4a6 6 0 0 1-5-2.7l-2-3.1a1.5 1.5 0 0 1 2.5-1.7l1.4 2'],
  auto: ['', 'M4.5 12a7.5 7.5 0 0 1 13.2-4.9M19.5 12a7.5 7.5 0 0 1-13.2 4.9M18.2 3.5V7.5h-4M5.8 20.5v-4h4'],
  check: ['', 'M5 12.5l4.5 4.5L19 7.5'],
  minus: ['', 'M6 12h12'],
  plus: ['', 'M12 6v12M6 12h12'],
  info: ['', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.5M12 7.8v.1'],
  arrowL: ['', 'M15 5l-7 7 7 7'],
  arrowR: ['', 'M9 5l7 7-7 7'],
  zero: ['', 'M12 5.5c-2.5 0-4 2.9-4 6.5s1.5 6.5 4 6.5 4-2.9 4-6.5-1.5-6.5-4-6.5zM8.5 17l7-10'],
};
(function sprite() {
  const s = ['<svg xmlns="http://www.w3.org/2000/svg" style="display:none">'];
  for (const [k, [, d]] of Object.entries(ICONS)) s.push(`<symbol id="i-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`);
  document.body.insertAdjacentHTML('afterbegin', s.join('') + '</svg>');
})();
const ic = (name, cls = '') => `<svg class="i ${ICONS[name][0]} ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const setIcon = (el, name) => { el.innerHTML = ic(name) + [...el.children].filter(c => c.tagName !== 'svg').map(c => c.outerHTML).join(''); };
$$('[data-icon]').forEach(el => setIcon(el, el.dataset.icon));

// ===================================================================== line data (same as LineConfig / ModuleId)
const P = 0.2, XE = 1.75, TOP = 0.95, RAD = 0.5 / Math.PI, PLATES = 40, LAST = 16;
const LANES = [0.075, -0.075];                                    // glTF z of the two lanes (Blender y = -0.075 / +0.075)
const px = k => XE - k * P;
const CONV = { x0: -4.6, x1: -2.0, y: 0.95 };                     // conveyor belt, origin height of a cup on it
const MODULES = [
  { id: 'CupInfeed', n: 'Cup infeed', num: 1, x: 1.55 },
  { id: 'Indexer', n: 'Indexer', num: 2, x: 0.1 },
  { id: 'FillMain', n: 'Filling main', num: 3, x: 0.95 },
  { id: 'FillAdd', n: 'Filling add', num: 4, x: 0.55 },
  { id: 'Weigh', n: 'Weight', num: 5, x: 0.15 },
  { id: 'FoilSeal', n: 'Foil seal', num: 6, x: -0.25 },
  { id: 'LidPlace', n: 'Lid place', num: 7, x: -0.75 },
  { id: 'Discharge', n: 'Discharge', num: 8, x: -1.85 },
  { id: 'Conveyor', n: 'Conveyor', num: 9, x: -3.3 },
  { id: 'Machine', n: 'Machine', num: 0, x: 0.3 },
];
const MOD = Object.fromEntries(MODULES.map(m => [m.id, m]));

// What the panel shows for each device. Text follows the PLC names.
const KIND_ICON = { Cylinder: 'cylinder', Axis: 'axis', Motor: 'motor', Output: 'bolt', Sensor: 'sensor', Analog: 'gauge' };
const CFG = {
  'Indexer.PlateChain': { icon: 'axis', axis: { max: null, speed: 600 } },
  'FillMain.Dosing': { axis: { max: 50, speed: 150 } },
  'FillAdd.Dosing': { axis: { max: 50, speed: 150 } },
  'FoilSeal.FoilFeed': { axis: { max: null, speed: 400 } },
  'Discharge.Transfer': { axis: { max: 800, speed: 1800 } },
  'FoilSeal.Heater': { icon: 'flame' },
  'CupInfeed.Vacuum': { icon: 'wind' },
  'Machine.RedLamp': { icon: 'lamp', lamp: '#ff3b30' },
  'Machine.YellowLamp': { icon: 'lamp', lamp: '#ffb000' },
  'Machine.GreenLamp': { icon: 'lamp', lamp: '#30d158' },
  'FoilSeal.HeadTemperature': { icon: 'thermo', unit: '°C', digits: 1 },
  'Weigh.LoadCell': { icon: 'scale', unit: 'g', digits: 1 },
  'Machine.EmergencyStop': { icon: 'octagon', ok: 'Released', bad: 'Pressed' },
  'Machine.GuardDoors': { icon: 'shield', ok: 'All closed', bad: 'Open' },
  'Machine.AirPressure': { icon: 'gauge', ok: 'Pressure OK', bad: 'Too low' },
  'FillMain.HopperLow': { ok: 'Level OK', bad: 'Low' },
  'FillAdd.HopperLow': { ok: 'Level OK', bad: 'Low' },
  'FoilSeal.FoilEmpty': { ok: 'Foil OK', bad: 'Torn or empty' },
  'Conveyor.ConveyorFull': { ok: 'Free', bad: 'Full' },
};
const SIGNAL_NAMES = {
  Cylinder: ['Extended', 'Retracted', 'Valve extend', 'Valve retract'],
  Axis: ['Switched on', 'Moving'],
  Motor: ['Motor', 'Overload'],
};
// Events_Machine.tmc
const EVENTS = {
  BeltOverload: ['Error', 'Belt motor overload'],
  HopperEmpty: ['Warning', 'Hopper is empty'],
  CylinderFault: ['Error', 'Cylinder fault: {0}'],
  AirPressureLow: ['Critical', 'Air pressure is too low'],
  AxisFault: ['Error', 'Axis fault: {0}'],
  IndexerFault: ['Critical', 'Plate chain: {0}'],
  EmergencyStop: ['Critical', 'Emergency stop is pressed'],
  GuardDoorOpen: ['Critical', 'A guard door is open'],
  CupsLow: ['Warning', 'Put in new cups'],
  CupMissing: ['Warning', 'Cups are missing in the plates'],
  LidsLow: ['Warning', 'Put in new lids'],
  FoilEmpty: ['Warning', 'The foil is torn or empty'],
  TooManyBadCups: ['Warning', 'Too many cups have the wrong weight'],
  ConveyorFull: ['Warning', 'The conveyor is full'],
  StationNotReady: ['Warning', 'The plate chain waits for: {0}'],
};

// ===================================================================== renderer, scene, camera
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio, 1.75);
renderer.setPixelRatio(DPR);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.85;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const BG = new THREE.Color('#16171a');
scene.background = BG;
scene.fog = new THREE.Fog(BG, 11, 26);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
scene.environmentIntensity = 0.6;

const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 80);
const HOME = { pos: new THREE.Vector3(2.9, 2.55, 5.3), target: new THREE.Vector3(-1.0, 0.95, 0) };
camera.position.copy(HOME.pos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME.target);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 0.6; controls.maxDistance = 14; controls.maxPolarAngle = 1.52;
controls.screenSpacePanning = true;

const sun = new THREE.DirectionalLight('#fff4e6', 2.1);
sun.position.set(2.2, 7.5, 5.0); sun.target.position.set(-1.2, 0.8, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 3.2, bottom: -3.2, near: 1, far: 16 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.015; sun.shadow.radius = 3;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#dfe8ff', '#2a2622', 0.35));

// floor: epoxy with a soft light pool and yellow walkway marking (as in the hall)
(function floor() {
  const S = 2048, W = 18, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const toPx = (x, z) => [(x + 1.3 + W / 2) / W * S, (z + W / 2) / W * S];
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#5b5f65'); rg.addColorStop(0.45, '#44484d'); rg.addColorStop(1, '#1a1b1e');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 7; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  g.fillStyle = '#d9ac10';
  const line = (x0, z0, x1, z1) => { const [a, b] = toPx(x0, z0), [c2, d2] = toPx(x1, z1); g.fillRect(a, b, c2 - a, d2 - b); };
  line(-5.0, -1.08, 2.6, -1.0); line(-5.0, 1.17, 2.6, 1.25); line(-5.0, -1.08, -4.92, 1.25); line(2.52, -1.08, 2.6, 1.25);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0, envMapIntensity: 0.6 }));
  m.rotation.x = -Math.PI / 2; m.position.set(-1.3, 0, 0); m.receiveShadow = true; m.userData.floor = true;
  scene.add(m);
})();

// post processing: ambient occlusion, outlines, glow of the lamps, tone mapping
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, 1, 1);
gtao.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
gtao.blendIntensity = 0.9;
composer.addPass(gtao);
const outFault = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
Object.assign(outFault, { edgeStrength: 5, edgeGlow: 0.6, edgeThickness: 2, pulsePeriod: 1.4 });
outFault.visibleEdgeColor.set('#ef4949'); outFault.hiddenEdgeColor.set('#ef4949');
const outSel = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
Object.assign(outSel, { edgeStrength: 6, edgeGlow: 0.4, edgeThickness: 1.6 });
outSel.visibleEdgeColor.set('#8b5cf6'); outSel.hiddenEdgeColor.set('#6610f2');
const outHover = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
Object.assign(outHover, { edgeStrength: 3, edgeGlow: 0, edgeThickness: 1 });
outHover.visibleEdgeColor.set('#ffffff'); outHover.hiddenEdgeColor.set('#8e8e93');
composer.addPass(outFault); composer.addPass(outSel); composer.addPass(outHover);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.35, 0.35, 2.2);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// the guard glass must not shade the inside, nor hide the outlines
const guardParts = [];
for (const pass of [gtao, outFault, outSel, outHover]) {
  const r = pass.render.bind(pass);
  pass.render = (...a) => { const v = guardParts.map(o => o.visible); guardParts.forEach(o => (o.visible = false)); r(...a); guardParts.forEach((o, i) => (o.visible = v[i])); };
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  gtao.setSize(w * DPR, h * DPR);
}
addEventListener('resize', resize); resize();

// ===================================================================== simulation state
const S = {
  mode: 'Auto', state: 'Stopped', stateT: 0, f: 0, n: 0, e: 0, speed: 30, run: 0,
  good: 0, bad: 0, seal: 'Foil', lastWeight: 0,
  cups: 140, lids: 120, hopperMain: 0.82, hopperAdd: 0.74, foil: 1.0,
  cond: { estop: false, door: false, air: false, hopper: false, foilTorn: false, convFull: false },
  plates: Array.from({ length: PLATES }, () => ({ cup: false, main: false, add: false, foil: false, lid: false, bad: false })),
  gripper: [], conveyor: [],
};
const devices = new Map();          // key -> device
let hmiIndex = 0;

function makeDevice(node) {
  const u = node.userData;
  const key = u.device, cfg = CFG[key] || CFG[String(key).replace(/\.\d+$/, '')] || {};   // 'Weigh.LoadCell.2' -> 'Weigh.LoadCell'
  const d = {
    key, name: u.name, module: u.module, kind: u.kind, node, cfg, index: ++hmiIndex,
    icon: cfg.icon || KIND_ICON[u.kind] || 'cube',
    mov: null, stroke: null, t: 0, target: 0, rate: 1 / 0.28,
    on: false, ok: true, fault: null, value: 0, speed: 0, powered: true, jog: 0, moveTo: null, zero: 0,
    meshes: [], mats: [], hist: [], box: new THREE.Box3(),
  };
  if (u.kind === 'Cylinder') d.rate = 1 / ({ 'Discharge.GripperLift': 0.22, 'CupInfeed.Lifter': 0.32 }[key] || 0.2);
  if (u.kind === 'Axis') { d.powered = true; d.value = 0; }
  if (u.kind === 'Sensor') d.ok = true;
  if (key === 'FoilSeal.HeadTemperature') d.value = 24;
  return d;
}

// ===================================================================== load the model
const loader = new GLTFLoader();
const b64 = window.MODEL_B64;
const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const templates = {};
const pickables = [];                // every mesh that can be hit: devices and the walls in front of them
let plateMeshes = [], cupParts = {};

loader.parse(bin.buffer, '', gltf => {
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);
  const matCache = new Map();
  root.traverse(o => {
    const u = o.userData;
    if (u.template) templates[u.template] = o;
    if (u.device && !devices.has(u.device)) devices.set(u.device, makeDevice(o));
    if (u.moving) {
      const [x, y, z] = String(u.stroke).split(',').map(Number);
      o.userData.strokeV = new THREE.Vector3(x, y, z);
    }
    if (o.isMesh) {
      o.material = tuneMaterial(o.material, matCache);
      o.castShadow = !o.material.transparent; o.receiveShadow = true;
      let p = o.parent, isGuard = false;
      while (p) { if (p.userData.part === 'guard') isGuard = true; p = p.parent; }
      if (isGuard) { guardParts.push(o); o.castShadow = false; o.raycast = () => {}; }
      let t = o.parent, isTpl = false;
      while (t) { if (t.userData.template) isTpl = true; t = t.parent; }
      if (!isGuard && !isTpl) pickables.push(o);
    }
  });
  // moving parts belong to the nearest device above them
  for (const d of devices.values()) {
    d.node.children.forEach(c => { if (c.userData.moving) { d.mov = c; d.stroke = c.userData.strokeV; } });
    d.node.traverse(o => { if (o.isMesh) { let p = o.parent; while (p && !p.userData.device) p = p.parent; if (p === d.node) d.meshes.push(o); } });
  }
  // lamps and heater get their own material, so they can glow alone
  for (const d of devices.values()) {
    if (d.cfg.lamp || d.key === 'FoilSeal.Heater') {
      d.meshes.forEach(m => {
        const want = d.cfg.lamp ? /Lamp/.test(m.material.name) : /Copper/.test(m.material.name);
        if (want) { m.material = m.material.clone(); d.mats.push(m.material); }
      });
    }
  }
  // templates: plates and cup parts are drawn as instances
  for (const t of Object.values(templates)) t.visible = false;
  const inst = (tplName, count, dev) => {
    const out = [];
    templates[tplName].traverse(o => {
      if (!o.isMesh) return;
      const m = new THREE.InstancedMesh(o.geometry, o.material, count);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
      if (dev) { m.userData.deviceRef = dev; pickables.push(m); } else m.raycast = () => {};
      scene.add(m); out.push(m);
    });
    return out;
  };
  plateMeshes = inst('Plate', PLATES, 'Indexer.PlateChain');
  for (const n of ['Cup', 'Main', 'Add', 'Foil', 'Lid']) cupParts[n] = inst(n, 200);
  buildUI();
  setTimeout(() => $('#loading').classList.add('done'), 150);
  requestAnimationFrame(frame);
}, err => { $('#loading div').textContent = 'The model could not be loaded: ' + err; });

function tuneMaterial(m, cache) {
  if (cache.has(m)) return cache.get(m);
  let n = m;
  const name = m.name || '';
  if (name === 'Polycarbonate') {
    n = new THREE.MeshPhysicalMaterial({ name, color: '#eef5f8', metalness: 0, roughness: 0.03, transparent: true, opacity: 0.11,
      depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4, ior: 1.58, specularIntensity: 1 });
  } else if (name === 'HoseClear') {
    n = new THREE.MeshPhysicalMaterial({ name, color: '#dfeeea', roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
  } else if (/^Lamp(Red|Yellow|Green)$/.test(name)) {
    n = m.clone(); n.transmission = 0; n.roughness = 0.22; n.color.multiplyScalar(0.55);
  } else if (name === 'SensorLens') {
    n = m.clone(); n.emissiveIntensity = 2.5;
  } else if (name === 'CupPP') {
    n = new THREE.MeshPhysicalMaterial({ name, color: '#f4f2ec', roughness: 0.32, sheen: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  } else if (n.transmission) { n = m.clone(); n.transmission = 0; }
  if (n.metalness > 0.5) n.envMapIntensity = 1.15;
  cache.set(m, n);
  return n;
}

// ===================================================================== geometry of the plate chain
function loopAt(s) {
  let d = (((s + P) % 8) + 8) % 8, a;
  if (d < 3.5) return [XE - d, TOP, 0];
  d -= 3.5; if (d < 0.5) { a = d / RAD; return [-XE - RAD * Math.sin(a), TOP - RAD + RAD * Math.cos(a), a]; }
  d -= 0.5; if (d < 3.5) return [-XE + d, TOP - 2 * RAD, Math.PI];
  d -= 3.5; a = Math.PI + d / RAD; return [XE - RAD * Math.sin(a), TOP - RAD + RAD * Math.cos(a), a];
}
const posOf = p => ((p + S.n) % PLATES + PLATES) % PLATES + 1;        // position (1 = infeed) of plate p
const plateAt = k => ((k - 1 - S.n) % PLATES + PLATES) % PLATES;       // plate at position k

// ===================================================================== alarms
const alarms = [];                   // {uid, ev, sev, text, module, device, time, active, acked}
let uid = 0;
function raise(ev, module, device = null, detail = '') {
  const ex = alarms.find(a => a.ev === ev && a.module === module && a.active);
  if (ex) return ex;
  const [sev, txt] = EVENTS[ev];
  const a = { uid: ++uid, ev, sev, text: txt.replace('{0}', detail), module, device, time: new Date(), active: true, acked: false };
  alarms.unshift(a);
  showBanner(a);
  if (sev === 'Critical' && !['Aborting', 'Aborted'].includes(S.state)) setState('Aborting');
  ui.dirtyBell = true;
  return a;
}
function clearAlarm(ev, module) {
  alarms.filter(a => a.ev === ev && (!module || a.module === module) && a.active).forEach(a => { a.active = false; dropBanner(a.uid); });
  ui.dirtyBell = true;
}
function ackAlarm(a) { a.acked = true; if (a.sev === 'Warning' && !a.active) dropBanner(a.uid); ui.dirtyBell = true; }

// ===================================================================== PackML state machine
const ACTING = { Resetting: 1.2, Starting: 0.9, Unholding: 0.7, Unsuspending: 0.7, Aborting: 0.5, Clearing: 1.0 };
function setState(s) {
  S.state = s; S.stateT = 0; ui.dirtyDock = true;
  if (s === 'Clearing' || s === 'Resetting') homeAll();
}
// After an abort the tools may be half way: everything goes back to its start position
function homeAll() {
  for (const d of devices.values()) {
    if (d.kind === 'Cylinder') d.target = 0;
    if (d.kind === 'Axis' && d.cfg.axis.max) d.moveTo = 0;
  }
  if (S.f < IDX) S.e = 0;
  S.f = 0;
  if (S.gripper.length) { S.bad += S.gripper.length; S.gripper = []; ui.dirtyKpi = true; }
}
const allowed = {
  Start: () => S.mode === 'Auto' && ['Idle', 'Held'].includes(S.state),
  Hold: () => S.mode === 'Auto' && ['Execute', 'Suspended'].includes(S.state),
  Stop: () => ['Idle', 'Execute', 'Held', 'Suspended', 'Starting'].includes(S.state),
  Reset: () => ['Stopped', 'Aborted'].includes(S.state),
  Abort: () => !['Aborting', 'Aborted'].includes(S.state),
};
function command(c) {
  if (!allowed[c]()) return;
  if (c === 'Start') {
    if (S.state === 'Held') {
      const why = holdReason(); if (why) return toast(why);
      setState('Unholding');
    } else setState('Starting');
  }
  if (c === 'Hold') setState('Holding');
  if (c === 'Stop') setState('Stopping');
  if (c === 'Abort') setState('Aborting');
  if (c === 'Reset') {
    if (S.state === 'Aborted') {
      const why = criticalReason(); if (why) return toast(why);
      setState('Clearing');
    } else setState('Resetting');
  }
}
function criticalReason() {
  if (S.cond.estop) return 'Release the emergency stop first.';
  if (S.cond.door) return 'Close the guard doors first.';
  if (S.cond.air) return 'The air pressure is still too low.';
  return '';
}
function holdReason() {
  const f = [...devices.values()].find(d => d.fault); if (f) return `${f.name}: reset the error first.`;
  if (S.cond.foilTorn) return 'Put in new foil first.';
  if (S.cups <= 0) return 'Put in new cups first.';
  return '';
}
function stepState(dt) {
  S.stateT += dt;
  const st = S.state, T = ACTING[st];
  if (T && S.stateT >= T) {
    if (st === 'Resetting') { setState('Idle'); }
    if (st === 'Starting' || st === 'Unholding' || st === 'Unsuspending') setState('Execute');
    if (st === 'Aborting') setState('Aborted');
    if (st === 'Clearing') { alarms.filter(a => a.sev === 'Critical' && a.active).forEach(a => { a.active = false; dropBanner(a.uid); }); ui.dirtyBell = true; setState('Stopped'); }
  }
  // Holding / Stopping / Suspending: finish the cycle first, so no tool stays down
  if (['Holding', 'Stopping', 'Suspending'].includes(st) && S.f === 0) setState({ Holding: 'Held', Stopping: 'Stopped', Suspending: 'Suspended' }[st]);
  if (st === 'Suspended' && !S.cond.hopper && !S.cond.convFull && S.hopperMain > 0.05) setState('Unsuspending');
}

// ===================================================================== machine cycle (Execute)
const IDX = 0.26;                                     // part of the cycle the plate chain moves
const trap = (f, a, b, r = 0.06) => f < a ? 0 : f < a + r ? smooth((f - a) / r) : f < b ? 1 : f < b + r ? 1 - smooth((f - b) / r) : 0;
const ramp = (f, a, b) => clamp((f - a) / (b - a), 0, 1);
let crossed = () => false;

function stepCycle(dt) {
  const running = ['Execute', 'Holding', 'Stopping', 'Suspending'].includes(S.state) && S.mode === 'Auto';
  if (!running) return false;
  const T = 60 / S.speed;
  const f0 = S.f;
  let f1 = f0 + dt / T;
  const wrap = f1 >= 1;
  if (wrap) f1 = ['Holding', 'Stopping', 'Suspending'].includes(S.state) ? 0 : f1 - 1;
  S.f = f1;
  crossed = x => wrap ? (x > f0 || x <= f1) : (x > f0 && x <= f1);
  const f = S.f;
  // the plate chain
  S.e = f < IDX ? smooth(f / IDX) : 0;
  if (crossed(IDX)) indexDone();
  const lid = S.seal === 'Lid';
  const A = (k, v) => { const d = devices.get(k); if (d && !d.fault) { d.t = v; d.target = v; } };
  const plate = k => S.plates[plateAt(k)];
  const fillOk = !S.cond.hopper;
  A('CupInfeed.Lifter', trap(f, 0.30, 0.50, 0.09));
  A('CupInfeed.Separator', trap(f, 0.34, 0.46, 0.05));
  A('FillMain.NozzleLift', plate(4).cup ? trap(f, 0.30, 0.80) : 0);
  A('FillMain.Dosing', plate(4).cup && fillOk ? (f < 0.40 ? 0 : f < 0.76 ? ramp(f, 0.40, 0.76) : 1 - ramp(f, 0.80, 0.98)) : 0);
  A('FillAdd.NozzleLift', plate(6).cup ? trap(f, 0.30, 0.80) : 0);
  A('FillAdd.Dosing', plate(6).cup ? (f < 0.40 ? 0 : f < 0.76 ? ramp(f, 0.40, 0.76) : 1 - ramp(f, 0.80, 0.98)) : 0);
  A('Weigh.ScaleLift', plate(8).cup ? trap(f, 0.34, 0.74) : 0);
  A('FoilSeal.SealHead', !lid && plate(10).cup ? trap(f, 0.32, 0.80) : 0);
  A('LidPlace.LidSeparator', lid ? trap(f, 0.34, 0.46, 0.05) : 0);
  A('LidPlace.LidPress', lid && plate(13).cup ? trap(f, 0.34, 0.72) : 0);
  const pick = plate(16).cup || S.gripper.length;
  A('Discharge.GripperLift', pick || f > 0.5 ? Math.max(trap(f, 0.29, 0.38), trap(f, 0.66, 0.73)) : 0);
  A('Discharge.Transfer', f < 0.44 ? 0 : f < 0.64 ? smooth(ramp(f, 0.44, 0.64)) : f < 0.79 ? 1 : 1 - smooth(ramp(f, 0.79, 0.97)));
  devices.get('CupInfeed.Vacuum').on = f > 0.30 && f < 0.58;
  // what happens to the cups
  if (crossed(0.56) && S.cups > 0) { Object.assign(plate(1), { cup: true, main: false, add: false, foil: false, lid: false, bad: false }); S.cups -= 2; }
  if (crossed(0.62) && plate(4).cup && fillOk) { plate(4).main = true; S.hopperMain = Math.max(0, S.hopperMain - 0.0035); }
  if (crossed(0.62) && plate(6).cup) { plate(6).add = true; S.hopperAdd = Math.max(0, S.hopperAdd - 0.0025); }
  if (crossed(0.55) && plate(8).cup) {
    const p = plate(8), w = (p.main ? 128 : 0) + (p.add ? 22 : 0) + (Math.random() + Math.random() - 1) * 4.6;
    p.bad = Math.abs(w - 150) > 4 || !p.main;          // tolerance ±4 g S.lastWeight = w;
  }
  if (crossed(0.62) && !lid && plate(10).cup) { plate(10).foil = true; S.foil = Math.max(0, S.foil - 0.004); }
  if (crossed(0.84)) { const fd = devices.get('FoilSeal.FoilFeed'); fd.value += 120; }
  if (crossed(0.42) && lid && plate(12).cup) { plate(12).lid = true; S.lids -= 2; }
  if (crossed(0.33)) {                                     // gripper down at position 16: take the good cups
    const p = plate(16);
    if (p.cup && !p.bad) { S.gripper = LANES.map(z => ({ z, ...p })); Object.assign(p, { cup: false }); }
  }
  if (crossed(0.70) && S.gripper.length) {
    S.gripper.forEach(c => S.conveyor.push({ ...c, x: px(16) - 0.8 })); S.good += S.gripper.length; S.gripper = []; ui.dirtyKpi = true;
  }
  // supplies -> warnings
  if (S.cups < 16 && S.cups > 0) raise('CupsLow', 'CupInfeed');
  if (S.cups <= 0 && S.state === 'Execute') { raise('CupMissing', 'CupInfeed'); setState('Holding'); }
  if (S.hopperMain < 0.06 && !S.cond.hopper) setHopper(true);
  if (S.foil <= 0 && !S.cond.foilTorn) setFoilTorn(true);
  return true;
}
function indexDone() {
  S.n = (S.n + 1) % PLATES;
  S.plates[plateAt(LAST + 1)].cup && (S.bad += S.plates[plateAt(LAST + 1)].bad ? 2 : 0, ui.dirtyKpi = true);
  Object.assign(S.plates[plateAt(LAST + 1)], { cup: false });
  devices.get('Indexer.PlateChain').value += 200;
}

// ===================================================================== devices: manual moves, axes, outputs
function stepDevices(dt, auto) {
  const st = S.state, aborted = st === 'Aborted' || st === 'Aborting';
  for (const d of devices.values()) {
    if (d.kind === 'Cylinder' && !auto) {
      if (!(S.cond.air || aborted)) d.t += clamp(d.target - d.t, -d.rate * dt, d.rate * dt);
    }
    if (d.kind === 'Axis') {
      const max = d.cfg.axis?.max, spd = d.cfg.axis?.speed || 200;
      let v = 0;
      if (!auto && d.powered && !d.fault) {
        if (d.jog) v = d.jog * spd * 0.25;
        else if (d.moveTo != null) {
          const err = d.moveTo - (d.value - d.zero);
          v = clamp(err / dt, -spd, spd);
          if (Math.abs(err) < 0.05) d.moveTo = null;
        }
      }
      if (!auto) {
        let nv = d.value + v * dt;
        if (max != null) nv = clamp(nv, d.zero, d.zero + max);
        if (d.key === 'Indexer.PlateChain') {
          S.e += (nv - d.value) / 200;
          while (S.e >= 1) { S.e -= 1; indexDone(); d.value -= 200; }
          while (S.e < 0) { S.e += 1; S.n = (S.n - 1 + PLATES) % PLATES; }
        }
        d.speed = v; d.value = nv;
        if (max != null) d.t = clamp((d.value - d.zero) / max, 0, 1);
      } else {
        const prev = d.t;
        if (max != null) d.value = d.zero + d.t * max;
        d.speed = d.key === 'Indexer.PlateChain' ? (S.f < IDX && st === 'Execute' ? 200 / (IDX * 60 / S.speed) * Math.sin(Math.PI * S.f / IDX) * 1.4 : 0)
          : max != null ? Math.abs(d.t - (d._p ?? d.t)) * max / Math.max(dt, 1e-3) : 0;
        d._p = prev;
      }
    }
  }
  // outputs that follow the machine
  const belt = devices.get('Conveyor.Belt');
  if (auto || S.mode === 'Auto') belt.on = !aborted && !['Stopped', 'Clearing'].includes(st) && !belt.fault;
  belt.speed = belt.on ? 0.12 : 0;
  const heater = devices.get('FoilSeal.Heater');
  if (S.mode === 'Auto') heater.on = !aborted && st !== 'Stopped' || st === 'Execute';
  const temp = devices.get('FoilSeal.HeadTemperature');
  temp.value += ((heater.on ? 182 : 24) - temp.value) * dt * 0.05 + (Math.random() - 0.5) * 0.08;
  const lift = devices.get('Weigh.ScaleLift');
  for (const cell of [...devices.values()].filter(x => x.key.startsWith('Weigh.LoadCell'))) {   // one load cell per cup
    cell.value = lift.t > 0.9 && S.plates[plateAt(8)].cup ? S.lastWeight + (Math.random() - 0.5) * 0.3 : (Math.random() - 0.5) * 0.2;
  }
  // stack light: in manual mode the operator may test the lamps (RedLamp.ManualEnabled)
  if (S.mode === 'Auto' || !lampTest) {
    devices.get('Machine.RedLamp').on = aborted;
    devices.get('Machine.YellowLamp').on = ['Held', 'Suspended', 'Holding', 'Suspending'].includes(st) || [...devices.values()].some(d => d.fault) || alarms.some(a => a.active && a.sev === 'Warning');
    devices.get('Machine.GreenLamp').on = st === 'Execute';
  }
  // sensors
  devices.get('Machine.EmergencyStop').ok = !S.cond.estop;
  devices.get('Machine.GuardDoors').ok = !S.cond.door;
  devices.get('Machine.AirPressure').ok = !S.cond.air;
  devices.get('FillMain.HopperLow').ok = S.hopperMain > 0.1;
  devices.get('FillAdd.HopperLow').ok = S.hopperAdd > 0.1;
  devices.get('FoilSeal.FoilEmpty').ok = !S.cond.foilTorn;
  devices.get('Conveyor.ConveyorFull').ok = !S.cond.convFull;
  // conveyor cups
  for (const c of S.conveyor) c.x -= belt.speed * dt;
  S.conveyor = S.conveyor.filter(c => c.x > CONV.x0 + 0.1);
  // trends
  for (const d of devices.values()) {
    if (d.kind !== 'Analog' && d.kind !== 'Axis') continue;
    d._h = (d._h || 0) + dt;
    if (d._h > 0.1) { d._h = 0; d.hist.push(d.kind === 'Axis' ? d.value - d.zero : d.value); if (d.hist.length > 240) d.hist.shift(); }
  }
}
let lampTest = false;

// ===================================================================== what the status panel shows
function status(d) {
  // returns {text, color, value, unit}
  if (d.fault) return { text: 'Fault', color: 'red' };
  switch (d.kind) {
    case 'Cylinder': {
      if (d.t > 0.98) return { text: 'Extended', color: 'green', value: d.t * 100, unit: '%' };
      if (d.t < 0.02) return { text: 'Retracted', color: '', value: 0, unit: '%' };
      return { text: d.target > d.t ? 'Extending' : 'Retracting', color: 'blue', value: d.t * 100, unit: '%' };
    }
    case 'Axis': {
      const v = d.value - d.zero + (d.key === 'Indexer.PlateChain' && S.mode === 'Auto' ? S.e * 200 : 0);
      if (!d.powered) return { text: 'Switched off', color: '', value: v, unit: 'mm' };
      return { text: Math.abs(d.speed) > 0.5 ? 'Moving' : 'Standstill', color: Math.abs(d.speed) > 0.5 ? 'blue' : 'green', value: v, unit: 'mm' };
    }
    case 'Motor': return d.on ? { text: 'Running', color: 'green', value: d.speed, unit: 'm/s' } : { text: 'Off', color: '' };
    case 'Output': return d.on ? { text: 'On', color: d.cfg.lamp ? 'green' : 'green' } : { text: 'Off', color: '' };
    case 'Sensor': return d.ok ? { text: d.cfg.ok || 'OK', color: 'green' } : { text: d.cfg.bad || 'Signal', color: d.module === 'Machine' ? 'red' : 'orange' };
    case 'Analog': {
      const v = d.value;
      if (d.key === 'FoilSeal.HeadTemperature') return { text: v > 175 ? 'At temperature' : 'Heating', color: v > 175 ? 'green' : 'orange', value: v, unit: '°C' };
      return { text: 'Measuring', color: 'green', value: v, unit: 'g' };
    }
  }
  return { text: '—', color: '' };
}
function signals(d) {
  if (d.kind === 'Cylinder') { const ext = d.target > 0.5; return [d.t > 0.98, d.t < 0.02, ext, !ext]; }
  if (d.kind === 'Axis') return [d.powered, Math.abs(d.speed) > 0.5];
  if (d.kind === 'Motor') return [d.on, !!d.fault];
  return [];
}
function blockedText(d) {
  if (d.kind === 'Sensor' || d.kind === 'Analog') return 'This is an input. It can only be watched.';
  if (S.mode !== 'Manual') return 'Switch to manual mode to move devices by hand.';
  if (S.cond.estop) return 'The emergency stop is pressed.';
  if (S.state === 'Aborted' || S.state === 'Aborting') return 'The machine is aborted. Clear it first (Clear in the bar below).';
  if (d.kind === 'Cylinder' && S.cond.air) return 'There is no air pressure.';
  if (d.key === 'Indexer.PlateChain') {
    const down = ['CupInfeed.Lifter', 'FillMain.NozzleLift', 'FillAdd.NozzleLift', 'Weigh.ScaleLift', 'FoilSeal.SealHead', 'LidPlace.LidPress', 'Discharge.GripperLift']
      .map(k => devices.get(k)).find(x => x.t > 0.02);
    if (down) return `${MOD[down.module].n}: ${down.name} is not up. Retract it first.`;
  }
  if (d.key === 'Discharge.Transfer' && devices.get('Discharge.GripperLift').t > 0.02) return 'The gripper lift is down. Retract it first.';
  return '';
}
function moduleState(m) {
  if (m === 'Machine') return S.state;
  if ([...devices.values()].some(d => d.module === m && d.fault)) return 'Aborted';
  if (alarms.some(a => a.active && a.module === m && a.sev === 'Warning')) return S.state === 'Execute' ? 'Execute' : S.state;
  return S.state;
}
const STATE_COLOR = s => ({ Execute: 'green', Idle: 'blue', Held: 'orange', Suspended: 'orange', Holding: 'orange', Suspending: 'orange', Aborted: 'red', Aborting: 'red', Stopped: 'grey' }[s] || 'blue');

// ===================================================================== UI
const ui = { sel: null, hover: null, sheet: null, dirtyDock: true, dirtyBell: true, dirtyKpi: true, popMod: null };

function buildUI() {
  // module chips
  $('#mods').innerHTML = MODULES.map(m => `<button class="chip" data-m="${m.id}"><span class="dot"></span><span class="n">${m.n}</span></button>`).join('');
  $$('#mods .chip').forEach(b => b.onclick = e => { e.stopPropagation(); openModule(b.dataset.m, b); });
  // dock
  const seg = $('#modeSeg');
  $$('button', seg).forEach(b => b.onclick = () => setMode(b.dataset.v));
  $('#cStart').onclick = () => command('Start');
  $('#cHold').onclick = () => command('Hold');
  $('#cStop').onclick = () => command('Stop');
  $('#cReset').onclick = () => command('Reset');
  $('#cAbort').onclick = () => command('Abort');
  $('#spdDn').onclick = () => { S.speed = Math.max(10, S.speed - 5); ui.dirtyKpi = true; };
  $('#spdUp').onclick = () => { S.speed = Math.min(40, S.speed + 5); ui.dirtyKpi = true; };
  $('#bellBtn').onclick = e => { e.stopPropagation(); ui.sheet === 'alarms' ? closeSheet() : openAlarms(); };
  $('#simBtn').onclick = e => { e.stopPropagation(); openSim(e.currentTarget); };
  $('#homeBtn').onclick = () => flyTo(HOME.target, HOME.pos);
  $('#guardBtn').onclick = e => { const on = e.currentTarget.classList.toggle('on'); guardParts.forEach(o => (o.visible = on)); };
  $('#callout').onclick = () => ui.sel && openDevice(ui.sel);
  $('#callout').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ui.sel && openDevice(ui.sel); } };
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#pop').hidden) closePop(); else if (ui.sheet) closeSheet(); else select(null); } });
  document.addEventListener('pointerdown', e => { if (!$('#pop').hidden && !$('#pop').contains(e.target)) closePop(); });
  setInterval(() => { $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }, 1000);
  $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  setMode('Auto', true);
  setTimeout(() => command('Reset'), 600);
}

function setMode(m, silent) {
  if (m === S.mode && !silent) return;
  if (!silent && !['Stopped', 'Idle', 'Aborted'].includes(S.state)) return toast('Stop the machine first, then change the mode.');
  S.mode = m;
  if (m === 'Auto') { for (const d of devices.values()) { d.jog = 0; d.moveTo = null; } lampTest = false; }
  if (m === 'Manual') { for (const d of devices.values()) d.target = d.t > 0.5 ? 1 : 0; }
  const seg = $('#modeSeg'), btns = $$('button', seg), i = btns.findIndex(b => b.dataset.v === m), th = $('.thumb', seg);
  th.style.width = `calc((100% - 4px) / ${btns.length})`; th.style.transform = `translateX(${i * 100}%)`;
  btns.forEach(b => b.style.color = b.dataset.v === m ? '#fff' : 'var(--text2)');
  ui.dirtyDock = true;
  if (ui.sheet && ui.sheet !== 'alarms') openDevice(ui.sel);
}

function updateDock() {
  const st = S.state, c = STATE_COLOR(st);
  const ring = $('#pmlRing');
  const busy = ['Resetting', 'Starting', 'Stopping', 'Holding', 'Unholding', 'Aborting', 'Clearing', 'Suspending', 'Unsuspending'].includes(st);
  ring.className = 'ring ' + (c === 'grey' ? '' : c) + (busy ? ' busy' : '');
  const icon = busy ? 'reset' : { Execute: 'play', Held: 'pause', Suspended: 'pause', Aborted: 'abort', Idle: 'check', Stopped: 'stop' }[st] || 'stop';
  if (ring.dataset.icon !== icon) { ring.dataset.icon = icon; ring.innerHTML = ic(icon); }
  $('#pmlState').textContent = st;
  const top = alarms.find(a => a.active && a.sev !== 'Warning') || alarms.find(a => a.active);
  $('#pmlSub').textContent = top ? top.text : (S.mode === 'Auto' ? 'Automatic mode' : 'Manual mode · devices by hand');
  $('#cStart span').textContent = st === 'Held' ? 'Unhold' : 'Start';
  $('#cReset span').textContent = st === 'Aborted' ? 'Clear' : 'Reset';
  for (const [id, c2] of [['cStart', 'Start'], ['cHold', 'Hold'], ['cStop', 'Stop'], ['cReset', 'Reset'], ['cAbort', 'Abort']]) $('#' + id).disabled = !allowed[c2]();
  $('#modeSeg').classList.toggle('dis', !['Stopped', 'Idle', 'Aborted'].includes(st));
  $$('#mods .chip').forEach(b => { const s2 = moduleState(b.dataset.m); $('.dot', b).className = 'dot ' + STATE_COLOR(s2); b.title = `${MOD[b.dataset.m].n}: ${s2}`; });
}
function updateKpi() {
  $('#kSpeed').textContent = S.speed;
  $('#kGood').textContent = fmt(S.good);
  $('#kBad').textContent = fmt(S.bad);
  $('#kCycle').innerHTML = `${(60 / S.speed).toFixed(2)}<em>s</em>`;
}
function updateBell() {
  const act = alarms.filter(a => a.active || !a.acked);
  const b = $('#bellBadge');
  b.hidden = !act.length; b.textContent = act.length;
  b.classList.toggle('red', act.some(a => a.sev !== 'Warning'));
  if (ui.sheet === 'alarms') renderAlarms();
}

// ------------------------------------------------------------------ banners
const bannerTimers = new Map();
function showBanner(a) {
  const box = $('#banners');
  const el = document.createElement('div');
  el.className = 'banner glass strong'; el.dataset.uid = a.uid;
  const where = `${MOD[a.module]?.n || a.module}${a.device ? ' · ' + devices.get(a.device)?.name : ''}`;
  const sevIcon = a.sev === 'Warning' ? 'warn' : 'octagon';
  const action = refillAction(a);
  el.innerHTML = `<div class="sev ${a.sev}">${ic(sevIcon)}</div><div class="t">${esc(a.text)}</div><div class="when">now</div>
    <div class="m">${a.sev} · ${esc(where)}</div>
    <div class="acts">${a.device ? `<button class="pill" data-a="show">${ic('locate')}Show</button>` : ''}${action ? `<button class="pill" data-a="fix">${action}</button>` : ''}<button class="pill" data-a="ack">Acknowledge</button></div>`;
  el.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'ack') { ackAlarm(a); dropBanner(a.uid); }
    if (b.dataset.a === 'show') { const d = devices.get(a.device); select(d); focusDevice(d); }
    if (b.dataset.a === 'fix') { fixAlarm(a); dropBanner(a.uid); }
  };
  box.prepend(el);
  while ($$('.banner:not(.out)', box).length > 3) dropBanner(+$$('.banner:not(.out)', box).at(-1).dataset.uid);
  if (a.sev === 'Warning') bannerTimers.set(a.uid, setTimeout(() => dropBanner(a.uid), 9000));
}
function dropBanner(id) {
  const el = $(`.banner[data-uid="${id}"]`); if (!el || el.classList.contains('out')) return;
  el.classList.add('out'); setTimeout(() => el.remove(), 350);
  clearTimeout(bannerTimers.get(id));
}
function refillAction(a) {
  return { CupsLow: 'New cups in', CupMissing: 'New cups in', HopperEmpty: 'Refilled', FoilEmpty: 'New foil in', LidsLow: 'New lids in', ConveyorFull: '' }[a.ev] || '';
}
function fixAlarm(a) {
  if (a.ev === 'CupsLow' || a.ev === 'CupMissing') { S.cups = 140; clearAlarm('CupsLow'); clearAlarm('CupMissing'); }
  if (a.ev === 'HopperEmpty') setHopper(false);
  if (a.ev === 'FoilEmpty') setFoilTorn(false);
  ackAlarm(a);
}

// ------------------------------------------------------------------ notification centre
function openAlarms() {
  closePop(); ui.sheet = 'alarms'; ui.alarmTab = ui.alarmTab || 'Active'; document.body.classList.add('sheet-open');
  const sh = $('#sheet'); sh.hidden = false;
  sh.innerHTML = `<header><div class="tile sm" style="background:var(--fill)">${ic('bell')}</div><div class="ttl"><h2>Messages</h2><p id="almSub"></p></div><button class="close" title="Close">${ic('x')}</button></header>
    <div style="padding:0 16px 6px"><div class="seg" id="almSeg"><span class="thumb"></span><button data-v="Active">Active</button><button data-v="History">History</button></div></div>
    <div class="scroll"><div class="nlist" id="almList"></div></div>
    <div style="padding:10px 16px 16px;display:flex;gap:8px"><button class="btn" id="ackAll" style="flex:1">Acknowledge all</button></div>`;
  $('.close', sh).onclick = closeSheet;
  $$('#almSeg button').forEach(b => b.onclick = () => { ui.alarmTab = b.dataset.v; renderAlarms(); });
  $('#ackAll').onclick = () => { alarms.forEach(a => ackAlarm(a)); renderAlarms(); };
  renderAlarms();
}
function renderAlarms() {
  const tab = ui.alarmTab, seg = $('#almSeg'); if (!seg) return;
  const btns = $$('button', seg), i = tab === 'Active' ? 0 : 1, th = $('.thumb', seg);
  th.style.width = 'calc((100% - 4px) / 2)'; th.style.transform = `translateX(${i * 100}%)`;
  const list = tab === 'Active' ? alarms.filter(a => a.active || !a.acked) : alarms;
  $('#almSub').textContent = `${alarms.filter(a => a.active).length} active · ${alarms.filter(a => !a.acked).length} not acknowledged`;
  $('#almList').innerHTML = list.length ? list.map(a => {
    const where = `${MOD[a.module]?.n || a.module}${a.device ? ' · ' + devices.get(a.device)?.name : ''}`;
    const fix = refillAction(a);
    return `<div class="nitem ${a.active ? '' : 'gone'}" data-uid="${a.uid}"><div class="sev ${a.sev}">${ic(a.sev === 'Warning' ? 'warn' : 'octagon')}</div>
      <div class="t">${esc(a.text)}</div><div class="when">${a.time.toLocaleTimeString('en-GB')}</div>
      <div class="m">${a.sev} · ${esc(where)}${a.active ? '' : ' · gone'}${a.acked ? ' · acknowledged' : ''}</div>
      ${tab === 'Active' ? `<div class="acts">${a.device ? `<button class="pill" data-a="show">${ic('locate')}Show</button>` : ''}${fix && a.active ? `<button class="pill" data-a="fix">${fix}</button>` : ''}${a.acked ? '' : '<button class="pill" data-a="ack">Acknowledge</button>'}</div>` : ''}</div>`;
  }).join('') : `<div class="empty">${ic('check')}No messages. The line is fine.</div>`;
  $('#almList').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = alarms.find(x => x.uid === +b.closest('.nitem').dataset.uid);
    if (b.dataset.a === 'ack') ackAlarm(a);
    if (b.dataset.a === 'fix') fixAlarm(a);
    if (b.dataset.a === 'show') { const d = devices.get(a.device); closeSheet(); select(d); focusDevice(d); return; }
    renderAlarms();
  };
}

// ------------------------------------------------------------------ simulate menu (draft only)
const SIMS = [
  ['estop', 'Press the emergency stop', v => { S.cond.estop = v; v ? raise('EmergencyStop', 'Machine', 'Machine.EmergencyStop') : null; }],
  ['door', 'Open a guard door', v => { S.cond.door = v; v ? raise('GuardDoorOpen', 'Machine', 'Machine.GuardDoors') : null; }],
  ['air', 'Air pressure too low', v => { S.cond.air = v; v ? raise('AirPressureLow', 'Machine', 'Machine.AirPressure') : null; }],
  ['hopper', 'Hopper of filling main empty', v => setHopper(v)],
  ['foilTorn', 'Foil torn', v => setFoilTorn(v)],
  ['convFull', 'Conveyor full', v => { S.cond.convFull = v; if (v) { raise('ConveyorFull', 'Conveyor', 'Conveyor.ConveyorFull'); if (S.state === 'Execute') setState('Suspending'); } else clearAlarm('ConveyorFull'); }],
  ['sealFault', 'Seal head does not reach its end position', v => setFault('FoilSeal.SealHead', v, 'CylinderFault', 'Seal head: extended not reached in 2 s')],
  ['axisFault', 'Transfer axis: following error', v => setFault('Discharge.Transfer', v, 'AxisFault', 'Transfer: following error too large (4711)')],
  ['beltFault', 'Belt motor overload', v => setFault('Conveyor.Belt', v, 'BeltOverload', '')],
];
function setHopper(v) {
  S.cond.hopper = v;
  if (v) { S.hopperMain = 0.04; raise('HopperEmpty', 'FillMain', 'FillMain.HopperLow'); if (S.state === 'Execute') setState('Suspending'); }
  else { S.hopperMain = 0.92; clearAlarm('HopperEmpty'); }
}
function setFoilTorn(v) {
  S.cond.foilTorn = v;
  if (v) { raise('FoilEmpty', 'FoilSeal', 'FoilSeal.FoilEmpty'); if (S.state === 'Execute') setState('Holding'); }
  else { S.foil = 1; clearAlarm('FoilEmpty'); }
}
function setFault(key, v, ev, detail) {
  const d = devices.get(key);
  if (v) {
    d.fault = { ev, text: EVENTS[ev][1].replace('{0}', detail) };
    raise(ev, d.module, key, detail);
    if (['Execute', 'Suspended'].includes(S.state)) setState('Holding');
  } else resetFault(d);
}
function resetFault(d) {
  if (!d.fault) return;
  clearAlarm(d.fault.ev, d.module); d.fault = null;
  ui.dirtyDock = true;
}
function openSim(btn) {
  const pop = $('#pop'); ui.popMod = '__sim';
  pop.innerHTML = `<div class="sim">Simulation · draft only</div>` + SIMS.map(([k, t]) => {
    const on = k === 'sealFault' ? !!devices.get('FoilSeal.SealHead').fault : k === 'axisFault' ? !!devices.get('Discharge.Transfer').fault : k === 'beltFault' ? !!devices.get('Conveyor.Belt').fault : S.cond[k];
    return `<button class="it" data-k="${k}"><span class="chk">${on ? ic('check') : ''}</span><span>${t}</span></button>`;
  }).join('') + `<div class="sep"></div><button class="it" data-k="__all"><span class="chk"></span><span>Clear all</span></button>`;
  placePop(pop, btn, 'right');
  pop.onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    if (b.dataset.k === '__all') { SIMS.forEach(([k, , fn]) => fn(false)); }
    else { const s = SIMS.find(x => x[0] === b.dataset.k); const on = !!$('.chk svg', b); s[2](!on); }
    ui.dirtyDock = ui.dirtyBell = true; closePop();
  };
}

// ------------------------------------------------------------------ module popover
function openModule(m, chip) {
  if (ui.popMod === m && !$('#pop').hidden) return closePop();
  $$('#mods .chip').forEach(c => c.classList.toggle('sel', c === chip));
  const mod = MOD[m];
  flyTo(new THREE.Vector3(mod.x, m === 'Conveyor' ? 0.9 : 1.15, 0), null, m === 'Conveyor' ? 3.2 : m === 'Machine' || m === 'Indexer' ? 5.2 : 2.7);
  const list = [...devices.values()].filter(d => d.module === m);
  const pop = $('#pop'); ui.popMod = m;
  pop.innerHTML = `<h4><span>${mod.n}</span><span>${moduleState(m)}</span></h4>` + list.map(d => {
    const s = status(d);
    return `<button class="it" data-k="${d.key}"><span class="tile ${s.color === 'red' ? 'red' : ''}">${ic(d.icon)}</span><span>${esc(d.name)}</span><em>${s.text}</em>${ic('chevron')}</button>`;
  }).join('');
  placePop(pop, chip, 'below');
  pop.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const d = devices.get(b.dataset.k); closePop(); select(d); focusDevice(d); };
}
function placePop(pop, anchor, where) {
  pop.hidden = false;
  const r = anchor.getBoundingClientRect(), w = pop.offsetWidth;
  let x = where === 'right' ? r.right - w : r.left + r.width / 2 - w / 2;
  pop.style.left = clamp(x, 12, innerWidth - w - 12) + 'px';
  pop.style.top = r.bottom + 10 + 'px';
}
function closePop() { $('#pop').hidden = true; ui.popMod = null; $$('#mods .chip').forEach(c => c.classList.remove('sel')); }

// ------------------------------------------------------------------ device selection, callout, control sheet
function select(d) {
  ui.sel = d;
  outSel.selectedObjects = d ? meshesOf(d) : [];
  const co = $('#callout');
  if (!d) { co.hidden = true; $('#lines').innerHTML = ''; if (ui.sheet && ui.sheet !== 'alarms') closeSheet(); return; }
  if (ui.sheet && ui.sheet !== 'alarms') { openDevice(d); return; }
  co.hidden = false; co.style.animation = 'none'; co.offsetHeight; co.style.animation = '';
  renderCallout();
}
function meshesOf(d) {
  if (d.key === 'Indexer.PlateChain') return [...d.meshes, ...plateMeshes];
  const out = []; d.node.traverse(o => o.isMesh && out.push(o)); return out;
}
function renderCallout() {
  const d = ui.sel; if (!d) return;
  const s = status(d), co = $('#callout');
  const val = s.value != null && d.kind !== 'Cylinder' ? `<div class="val">${fmt(s.value, d.cfg.digits ?? (s.unit === 'm/s' ? 2 : 1))}<small>${s.unit}</small></div>` : d.kind === 'Cylinder' ? `<div class="val">${fmt(d.t * 100)}<small>%</small></div>` : '<div></div>';
  const html = `<div class="hd"><div class="tile sm ${s.color === 'red' ? 'red' : s.color === 'green' && (d.kind === 'Output' || d.kind === 'Motor') ? 'green' : ''}">${ic(d.icon)}</div>
    <div><b>${esc(d.name)}</b><small>${MOD[d.module].n} · ${d.kind}</small></div></div>
    <div class="st"><span class="state ${s.color}">${s.text}</span>${val}</div>
    ${d.fault ? `<div class="flt">${ic('octagon')}<span>${esc(d.fault.text)}</span></div>` : ''}
    <div class="go"><span>${d.kind === 'Sensor' || d.kind === 'Analog' ? 'Details' : 'Controls'}</span>${ic('chevron')}</div>`;
  if (co._html !== html) { co.innerHTML = html; co._html = html; }
}

function openDevice(d) {
  if (!d) return;
  closePop();
  ui.sheet = 'device'; ui.sel = d; document.body.classList.add('sheet-open');
  outSel.selectedObjects = meshesOf(d);
  $('#callout').hidden = true; $('#lines').innerHTML = '';
  const sh = $('#sheet'); sh.hidden = false;
  const blocked = blockedText(d);
  const isInput = d.kind === 'Sensor' || d.kind === 'Analog';
  const sigs = SIGNAL_NAMES[d.kind] || [];
  let ctl = '';
  const lock = blocked ? `<div class="lockmsg">${ic(isInput ? 'info' : 'lock')}<span data-b="block">${blocked}</span></div>` : '';
  const canManual = !isInput && S.mode !== 'Manual' && ['Stopped', 'Idle', 'Aborted'].includes(S.state);
  const toManual = !isInput && S.mode !== 'Manual' ? `<div style="padding:0 14px 14px"><button class="btn accent" id="goManual" style="width:100%" ${canManual ? '' : 'disabled'}>${ic('hand')}Switch to manual mode</button>${canManual ? '' : '<p style="margin:8px 2px 0;font-size:12.5px;color:var(--text3)">Stop the machine first.</p>'}</div>` : '';
  if (d.kind === 'Cylinder') ctl = `<div class="ctl"><div class="seg big" id="cylSeg"><span class="thumb"></span><button data-v="0">Retract</button><button data-v="1">Extend</button></div></div>`;
  if (d.kind === 'Axis') {
    const max = d.cfg.axis.max;
    ctl = `<div class="ctl">
      <div class="row" style="padding:0;min-height:36px"><span class="k">Power</span><label class="sw"><input type="checkbox" id="axPow"></label></div>
      <div class="btnrow"><button class="btn hold" data-jog="-1">${ic('arrowL')}Jog −</button><button class="btn hold" data-jog="1">Jog +${ic('arrowR')}</button></div>
      <div class="field"><input type="number" id="axTgt" step="1" value="${Math.round(d.value - d.zero)}" aria-label="Target position">${max ? `<input type="range" id="axRng" min="0" max="${max}" step="1" value="${Math.round(d.value - d.zero)}" aria-label="Target position">` : '<span style="flex:1;color:var(--text2);font-size:13px">mm</span>'}<button class="btn accent" id="axGo" style="padding:0 16px">Move</button></div>
      <div class="btnrow"><button class="btn" id="axStop">${ic('stop')}Stop</button><button class="btn" id="axZero">${ic('zero')}Set zero</button></div></div>`;
  }
  if (d.kind === 'Motor' || d.kind === 'Output') ctl = `<div class="row"><span class="k" style="color:var(--text)">${d.kind === 'Motor' ? 'Motor on' : 'Output on'}</span><label class="sw"><input type="checkbox" id="outSw"></label></div>`;
  const trend = d.kind === 'Analog' || d.kind === 'Axis' ? `<svg class="spark" id="spark" viewBox="0 0 300 64" preserveAspectRatio="none"></svg>` : '';
  sh.innerHTML = `<header><div class="tile" id="shTile">${ic(d.icon)}</div><div class="ttl"><h2>${esc(d.name)}</h2><p>${MOD[d.module].n} · ${d.kind}</p></div>
      <button class="close" id="shLoc" title="Show in the model" style="margin-right:4px">${ic('locate')}</button><button class="close" id="shClose" title="Close">${ic('x')}</button></header>
    <div class="scroll">
      <div id="shFault"></div>
      <div class="group"><h3>Status</h3><div class="card">
        <div class="hero"><span class="big" id="shVal"></span><span class="unit" id="shUnit"></span><span style="flex:1"></span><span class="state" id="shState"></span></div>
        ${trend}
        ${sigs.length ? `<div class="sigs">${sigs.map((n, i) => `<div class="sig" data-s="${i}"><i></i>${n}</div>`).join('')}</div>` : '<div style="height:12px"></div>'}
      </div></div>
      <div class="group"><h3>${ic(isInput ? 'info' : 'hand')} ${isInput ? 'Input' : 'Manual control'}</h3><div class="card" id="shCtl">${lock}${blocked && !isInput && S.mode !== 'Manual' ? toManual : ''}${blocked ? '' : ctl}</div></div>
      <div class="plc">Hmi.Devices[${d.index}] · ModuleNumber ${MOD[d.module].num} · '${esc(d.name)}'</div>
    </div>`;
  $('#shClose').onclick = () => { closeSheet(); };
  $('#shLoc').onclick = () => focusDevice(d);
  const gm = $('#goManual'); if (gm) gm.onclick = () => { setMode('Manual'); };
  // controls
  const seg = $('#cylSeg');
  if (seg) $$('button', seg).forEach(b => b.onclick = () => manual(d, () => { d.target = +b.dataset.v; }));
  const pow = $('#axPow'); if (pow) pow.onchange = () => manual(d, () => { d.powered = pow.checked; if (!d.powered) { d.jog = 0; d.moveTo = null; } });
  $$('[data-jog]', sh).forEach(b => {
    const stop = () => { d.jog = 0; b.classList.remove('pressed'); };
    b.onpointerdown = e => { if (blockedText(d)) return; b.setPointerCapture(e.pointerId); d.moveTo = null; d.jog = +b.dataset.jog; b.classList.add('pressed'); };
    b.onpointerup = stop; b.onpointercancel = stop; b.onlostpointercapture = stop;
  });
  const tgt = $('#axTgt'), rng = $('#axRng');
  if (rng) { rng.oninput = () => (tgt.value = rng.value); tgt.oninput = () => (rng.value = tgt.value); }
  const go = $('#axGo'); if (go) go.onclick = () => manual(d, () => { const v = +tgt.value; d.moveTo = d.cfg.axis.max ? clamp(v, 0, d.cfg.axis.max) : v; });
  const stp = $('#axStop'); if (stp) stp.onclick = () => { d.jog = 0; d.moveTo = null; };
  const zr = $('#axZero'); if (zr) zr.onclick = () => manual(d, () => { d.zero = d.value; tgt.value = 0; if (rng) rng.value = 0; });
  const sw = $('#outSw'); if (sw) sw.onchange = () => manual(d, () => { d.on = sw.checked; if (d.cfg.lamp) lampTest = true; if (d.key === 'FoilSeal.Heater') d._manualHeater = true; });
  ui.sheetBlocked = blocked;
  updateSheet();
}
function manual(d, fn) {
  const b = blockedText(d); if (b) { toast(b); updateSheet(); return; }
  fn(); updateSheet();
}
function updateSheet() {
  const d = ui.sel; if (ui.sheet !== 'device' || !d) return;
  if (blockedText(d) !== ui.sheetBlocked) return openDevice(d);
  const s = status(d);
  const v = d.kind === 'Cylinder' ? d.t * 100 : s.value;
  $('#shVal').textContent = v == null ? s.text : fmt(v, d.kind === 'Cylinder' ? 0 : d.cfg.digits ?? (s.unit === 'm/s' ? 2 : 1));
  $('#shUnit').textContent = v == null ? '' : d.kind === 'Cylinder' ? '% stroke' : s.unit;
  const stEl = $('#shState'); stEl.className = 'state ' + s.color; stEl.textContent = s.text;
  $('#shTile').className = 'tile ' + (s.color === 'red' ? 'red' : (d.kind === 'Output' || d.kind === 'Motor') && d.on ? 'green' : s.color === 'orange' ? 'orange' : '');
  const sg = signals(d); $$('.sig').forEach(e => e.classList.toggle('on', !!sg[+e.dataset.s]));
  const seg = $('#cylSeg');
  if (seg) { const i = d.target > 0.5 ? 1 : 0, th = $('.thumb', seg); th.style.width = 'calc((100% - 4px) / 2)'; th.style.transform = `translateX(${i * 100}%)`; $$('button', seg).forEach((b, j) => b.style.color = j === i ? '#fff' : 'var(--text2)'); }
  const pow = $('#axPow'); if (pow) pow.checked = d.powered;
  const sw = $('#outSw'); if (sw) sw.checked = d.on;
  const fb = $('#shFault');
  const fh = d.fault ? `<div class="faultbox" style="margin-top:8px"><b>${ic('octagon')}${esc(EVENTS[d.fault.ev][0])}</b><p>${esc(d.fault.text)}</p><button class="btn red" id="shRst">${ic('reset')}Reset error</button></div>` : '';
  if (fb._h !== fh) { fb.innerHTML = fh; fb._h = fh; const r = $('#shRst'); if (r) r.onclick = () => { resetFault(d); updateSheet(); }; }
  const sp = $('#spark');
  if (sp && d.hist.length > 1) {
    const h = d.hist, mn = Math.min(...h), mx = Math.max(...h), rngV = mx - mn || 1;
    const pts = h.map((y, i) => `${(i / 239 * 300).toFixed(1)},${(58 - (y - mn) / rngV * 50).toFixed(1)}`).join(' ');
    sp.innerHTML = `<defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8b5cf6" stop-opacity=".35"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></linearGradient></defs>
      <polygon points="0,64 ${pts} ${(h.length - 1) / 239 * 300},64" fill="url(#g)"/><polyline points="${pts}" fill="none" stroke="#a78bfa" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  }
}
function closeSheet() {
  $('#sheet').hidden = true; ui.sheet = null; document.body.classList.remove('sheet-open');
  if (ui.sel) { $('#callout').hidden = false; renderCallout(); }
}

// ------------------------------------------------------------------ toast
let toastT;
function toast(msg) {
  $$('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast glass strong'; t.innerHTML = `${ic('info')}<span>${esc(msg)}</span>`;
  document.body.appendChild(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200);
}

// ===================================================================== camera moves
let fly = null;
function flyTo(target, pos, dist) {
  const t0 = controls.target.clone(), p0 = camera.position.clone();
  let p1 = pos;
  if (!p1) { const dir = camera.position.clone().sub(controls.target).normalize(); dir.y = Math.max(dir.y, 0.35); dir.normalize(); p1 = target.clone().addScaledVector(dir, dist || 1.6); }
  fly = { t: 0, t0, p0, t1: target.clone(), p1 };
}
function focusDevice(d) {
  d.box.setFromObject(d.key === 'Indexer.PlateChain' ? d.node : d.node);
  const c = d.box.getCenter(new THREE.Vector3()), size = d.box.getSize(new THREE.Vector3()).length();
  flyTo(c, null, clamp(size * 3.2, 1.4, 3.6));
}

// ===================================================================== picking
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  if (!hit) return null;
  if (hit.object.userData.deviceRef) return devices.get(hit.object.userData.deviceRef);
  let o = hit.object; while (o && !o.userData.device) o = o.parent;
  return o ? devices.get(o.userData.device) : null;
}
let down = null, hoverQ = null;
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const d = pick(e);
  closePop();
  if (d && d === ui.sel && ui.sheet !== 'device') return openDevice(d);
  select(d);
});
renderer.domElement.addEventListener('dblclick', e => { const d = pick(e); if (d) focusDevice(d); });
renderer.domElement.addEventListener('pointermove', e => { hoverQ = e; });
renderer.domElement.addEventListener('pointerleave', () => { hoverQ = null; setHover(null); });
function setHover(d, e) {
  ui.hover = d;
  outHover.selectedObjects = d && d !== ui.sel ? meshesOf(d) : [];
  stage.classList.toggle('hover', !!d);
  const l = $('#hoverlbl');
  if (!d || d === ui.sel) { l.hidden = true; return; }
  l.hidden = false; l.textContent = `${d.name} · ${status(d).text}`;
  l.style.left = e.clientX + 'px'; l.style.top = e.clientY + 'px';
}

// ===================================================================== drawing every frame
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
function drawPlatesAndCups() {
  const counts = { Cup: 0, Main: 0, Add: 0, Foil: 0, Lid: 0 };
  const put = (name, m) => { for (const im of cupParts[name]) im.setMatrixAt(counts[name], m); counts[name]++; };
  const putCup = (c, m) => { put('Cup', m); if (c.main) put('Main', m); if (c.add) put('Add', m); if (c.foil) put('Foil', m); if (c.lid) put('Lid', m); };
  for (let p = 0; p < PLATES; p++) {
    const s = (posOf(p) - 1 + S.e) * P;
    const [x, y, a] = loopAt(s);
    Q.setFromAxisAngle(Z, a);
    M4.compose(V.set(x, y, 0), Q, ONE);
    for (const im of plateMeshes) im.setMatrixAt(p, M4);
    const c = S.plates[p];
    if (c.cup && a === 0) for (const z of LANES) { M4.compose(V.set(x, y, z), Q, ONE); putCup(c, M4); }
  }
  // cups in the gripper follow the gripper
  if (S.gripper.length) {
    const tr = devices.get('Discharge.Transfer'), gl = devices.get('Discharge.GripperLift');
    const off = V2.copy(tr.stroke).multiplyScalar(tr.t).addScaledVector(gl.stroke, gl.t - 1);
    for (const c of S.gripper) { M4.compose(V.set(px(16), TOP, c.z).add(off), Q.identity(), ONE); putCup(c, M4); }
  }
  for (const c of S.conveyor) { M4.compose(V.set(c.x, CONV.y, c.z), Q.identity(), ONE); putCup(c, M4); }
  for (const im of plateMeshes) { im.count = PLATES; im.instanceMatrix.needsUpdate = true; }
  for (const n in cupParts) for (const im of cupParts[n]) { im.count = counts[n]; im.instanceMatrix.needsUpdate = true; }
}
function drawDevices(time) {
  for (const d of devices.values()) {
    if (d.mov) d.mov.position.copy(d.stroke).multiplyScalar(d.t);
    if (d.cfg.lamp) for (const m of d.mats) { m.emissive.set(d.on ? d.cfg.lamp : '#000'); m.emissiveIntensity = d.on ? 7 : 0; }
    if (d.key === 'FoilSeal.Heater') {
      const temp = devices.get('FoilSeal.HeadTemperature').value;
      for (const m of d.mats) { m.emissive.set('#ff4d00'); m.emissiveIntensity = clamp((temp - 80) / 100, 0, 1) * 1.6; }
    }
  }
  outFault.selectedObjects = [...devices.values()].filter(d => d.fault).flatMap(meshesOf);
}
// screen position of a device (centre of its box)
function screenOf(d, out) {
  d.box.setFromObject(d.mov && d.kind === 'Cylinder' ? d.mov : d.node);
  if (d.key === 'Indexer.PlateChain') d.box.set(V.set(-1.6, 0.9, -0.2), V2.set(1.6, 0.97, 0.2));
  d.box.getCenter(out).project(camera);
  const vis = out.z < 1;
  return { x: (out.x + 1) / 2 * innerWidth, y: (1 - out.y) / 2 * innerHeight, vis };
}
const marksEl = $('#marks'), markMap = new Map();
function drawMarks() {
  const list = [...devices.values()].filter(d => d.fault || (d.kind === 'Sensor' && !d.ok));
  const keep = new Set();
  for (const d of list) {
    let el = markMap.get(d.key);
    if (!el) {
      el = document.createElement('button'); el.className = 'mark'; el.textContent = '!'; el.title = d.name;
      el.onclick = () => { select(d); };
      marksEl.appendChild(el); markMap.set(d.key, el);
    }
    el.className = 'mark ' + (d.fault || d.module === 'Machine' ? 'red' : 'orange');
    const p = screenOf(d, V.clone());
    el.style.display = p.vis ? '' : 'none';
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    keep.add(d.key);
  }
  for (const [k, el] of markMap) if (!keep.has(k)) { el.remove(); markMap.delete(k); }
}
function drawCallout() {
  const d = ui.sel, co = $('#callout'), svg = $('#lines');
  if (!d || co.hidden) return;
  const p = screenOf(d, new THREE.Vector3());
  const w = co.offsetWidth, h = co.offsetHeight;
  let x = p.x + 60, y = p.y - h - 50;
  if (x + w > innerWidth - 16 - (ui.sheet ? 410 : 0)) x = p.x - w - 60;
  if (y < 80) y = p.y + 50;
  x = clamp(x, 16, innerWidth - w - 16); y = clamp(y, 80, innerHeight - h - 120);
  co.style.transform = `translate(${x}px, ${y}px)`;
  const cx = clamp(p.x, x + 18, x + w - 18), cy = p.y < y ? y : y + h;
  const ex = p.x < x ? x : p.x > x + w ? x + w : cx, ey = p.y < y ? y + 18 : p.y > y + h ? y + h - 18 : cy;
  svg.innerHTML = p.vis ? `<line x1="${p.x}" y1="${p.y}" x2="${ex}" y2="${ey}" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>
    <circle cx="${p.x}" cy="${p.y}" r="7" fill="rgba(139,92,246,.35)"/><circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#fff"/>` : '';
}

// ===================================================================== main loop
const clock = new THREE.Clock();
let uiTick = 0, lastHover = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  stepState(dt);
  const auto = stepCycle(dt);
  stepDevices(dt, auto);
  drawPlatesAndCups();
  drawDevices(time);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 0.9); const k = smooth(fly.t);
    controls.target.lerpVectors(fly.t0, fly.t1, k); camera.position.lerpVectors(fly.p0, fly.p1, k);
    if (fly.t >= 1) fly = null;
  }
  controls.update();
  if (hoverQ && time - lastHover > 0.05) { lastHover = time; setHover(pick(hoverQ), hoverQ); hoverQ = null; }
  composer.render();
  drawCallout();
  drawMarks();
  uiTick += dt;
  if (uiTick > 0.1) {
    uiTick = 0;
    renderCallout(); updateSheet(); updateDock();
    if (ui.dirtyKpi) { updateKpi(); ui.dirtyKpi = false; }
    if (ui.dirtyBell) { updateBell(); ui.dirtyBell = false; }
    for (const el of $$('.banner .when')) { const a = alarms.find(x => x.uid === +el.closest('.banner').dataset.uid); if (a) { const s = Math.round((Date.now() - a.time) / 1000); el.textContent = s < 5 ? 'now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; } }
  }
}

// for testing in the browser console
window.__hmi = { renderer, scene, bloom, gtao, S, devices, command, setMode, select, openDevice, camera, controls, alarms };
