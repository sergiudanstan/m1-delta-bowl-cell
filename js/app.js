// M1 + delta cell: replays simulated runs (FabKit M1 station, delta robot, three gravity lanes, vibratory bowl feeder,
// assembly nest, tote shuttle) in the browser.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PLATE, m1, NEST, INFEED, TOP, GANTRY, TOTES, BIN, SHUTTLE, binY, LANES, laneSlot, ASSY, BOWL, CAPTRACK, DELTA, FRAME, MANIFOLD, CAB2, HOUSING, CAP, PART_H, TYPES, deg } from "./layout.js";
import { arms } from "./kin.js";
import { simulate, FRAME_DT, gantryTip } from "./sim.js";
import { PLC_IO, ROBOT_IO, IO_NAMES, IO_INFO, STEPS, PROGRAM, RUNS, ORDER, PARTS, QUIZ, VALVES, ACTUATORS, TUBES, SUPPLY_INFO } from "./data.js";
import { escPos, sepPos, SEP_YAW, CHUTE_U, CHUTE_N, SEP_AT } from "./fixtures.js";
import { createIso, pidSvg } from "./iso.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const COL = { air: 0x22d3ee, exh: 0xc084fc, vent: 0x5c5048, trap: 0xfb923c, sig: 0x4ade80, p24: 0xfacc15, m0: 0x60a5fa, off: 0x3a322c };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));
const S = { run: null, frames: [], events: [], meta: null, t: 0, playing: false, speed: 1, air: false, elec: false, door: false, explode: 0,
  sel: null, quiz: 0, quizDone: new Set(), named: new Map(), objs: new Map(), pick: [], ghost: new Set(), lamps: [], tubes: {}, cables: {}, dyn: [], ports: {} };

// ------------------------------------------------------------------------------------------------ three
const canvas = $("c3d");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(2, 4, 3);
scene.add(sun, new THREE.HemisphereLight(0xfff1e6, 0x2a221c, 0.5), new THREE.GridHelper(5, 50, 0x3a322c, 0x27211d));
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.screenSpacePanning = true;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
let world;
const Z2Y = (p) => world.localToWorld(V(...p));
const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));
new ResizeObserver(() => { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }).observe(canvas.parentElement);

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1, ...o });
const M = {
  plate: mat(0x6f747a, { metalness: 0.5, roughness: 0.5 }), alu: mat(0xc9ced4, { metalness: 0.6, roughness: 0.35 }), aluDark: mat(0x3a4048, { metalness: 0.5, roughness: 0.4 }),
  deltaWhite: mat(0xe9e6e0, { roughness: 0.5 }), deltaDark: mat(0x2a2f35, { roughness: 0.55 }), motor: mat(0x1d2125, { roughness: 0.6 }), orange: mat(0xf0a050, { roughness: 0.5 }),
  acrylic: mat(0xdfe9f0, { transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }), rubber: mat(0x1b1b1b, { roughness: 0.9 }),
  pom: mat(0xece8e0, { roughness: 0.6 }), uhmw: mat(0xf4f1ea, { roughness: 0.7 }), pu: mat(0x2f6fd6, { roughness: 0.55 }), cable: mat(0x2b2f36, { roughness: 0.7 }), steel: mat(0xb8bcc2, { metalness: 0.8, roughness: 0.3 }),
  sensor: mat(0x2f62b8, { roughness: 0.5 }),
  steelPart: mat(0x8d949b, { metalness: 0.9, roughness: 0.28 }), aluPart: mat(0xd9dde2, { metalness: 0.85, roughness: 0.22 }), blackPart: mat(0x23262b, { metalness: 0.6, roughness: 0.35 }),
  brass: mat(0xc9a24a, { metalness: 0.9, roughness: 0.25 }),
  flash: new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
};
const PM = { steel: M.steelPart, alu: M.aluPart, black: M.blackPart };
const ghostOf = (m) => { if (!m.userData.ghost) { const g = m.clone(); g.transparent = true; g.opacity = 0.09; g.depthWrite = false; g.emissive?.setHex(0); m.userData.ghost = g; } return m.userData.ghost; };
function register(obj, inst) {
  obj.userData.inst = inst; if (!S.objs.has(inst)) S.objs.set(inst, []); S.objs.get(inst).push(obj);
  obj.traverse((o) => { if (o.isMesh) { o.userData.inst = inst; S.pick.push(o); if (!inst.startsWith("line:")) S.ghost.add(o); } });
}
function box(w, d, h, m, x, y, z, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, z); parent.add(o); return o; }
function boxZ(x0, y0, z0, x1, y1, z1, m, parent) { return box(x1 - x0, y1 - y0, z1 - z0, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent); }
function cyl(r, z0, z1, m, x, y, parent, seg = 32, open = false) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg, 1, open), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); parent.add(o); return o; }
// cylinder between two points
function rod(a, b, r, m, parent, seg = 16) {
  const d = V(...b).sub(V(...a)), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), m);
  o.position.copy(V(...a).add(V(...b)).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); parent.add(o); return o;
}
const group = (parent = world) => { const g = new THREE.Group(); parent.add(g); return g; };
function localBox(obj) {           // AABB of an object in the Z-up world frame
  const b = new THREE.Box3().setFromObject(obj), out = new THREE.Box3();
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.expandByPoint(world.worldToLocal(V(x, y, z)));
  return out;
}

// ------------------------------------------------------------------------------------------------ loading
const GP = {};         // animation pivots
const DL = {};         // delta parts
async function init() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const prog = (e) => { if (e.total) $("loading").textContent = `Loading model ... ${Math.round(100 * e.loaded / e.total)} %`; };
  const [st, ports] = await Promise.all([loader.loadAsync("./assets/station.glb", prog), fetch("./assets/ports.json").then((r) => r.json())]);
  S.ports = ports;
  scene.add(st.scene); world = st.scene.getObjectByName("ZupToYup");
  const jn = st.parser.json.nodes;
  for (const o of [...world.children]) {
    const a = st.parser.associations.get(o), name = a && a.nodes !== undefined ? jn[a.nodes].name : o.name;
    o.userData.name = name; S.named.set(name, o);
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    let inst = name.replace(/\/.*$/, "");
    if (/^[FN]\d{3}_/.test(inst)) inst = "fastener:" + inst;
    if (/^(leg|railX|railY)/.test(inst)) inst = "table";
    if (/^(fpost|fbeam|fcross)/.test(inst)) inst = "frame";
    if (/^gDf/.test(inst)) inst = "gD";
    if (inst === "dlink") { DL.template = o; o.visible = false; continue; }
    register(o, inst);
  }
  buildPivots();
  buildDelta();
  buildAdditions();
  findLamps();
  buildLines();
  for (const m of S.ghost) m.userData.mat0 = m.material;
  S.iso = createIso($("iso"), { onPick: (i) => select(i) });
  $("pidBody").innerHTML = pidSvg();
  setupUI(); setPreset("overview");
  $("loading").classList.add("hidden");
  await loadRun(RUNS[0].id);
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ pivots
// Moving nodes are re-parented under pivot groups (meshopt baked offsets into the node transforms); rotating
// groups (turntable, gate flap) sit on their axis.
function pivotAt(pos, parent = world) { const g = new THREE.Group(); g.position.set(...pos); parent.add(g); return g; }
function buildPivots() {
  GP.gx = group(); GP.gz = group(GP.gx); GP.gjl = group(GP.gz); GP.gjr = group(GP.gz); GP.chain = group();
  GP.shuttle = group(); GP.shB = group(); GP.toolD = group();
  GP.rot = pivotAt([NEST.xy[0], NEST.xy[1], 0]); GP.gate = pivotAt(m1(-0.272, 0.0303, 0.0268));
  world.updateMatrixWorld(true);
  const ax = {}, nodes = [...world.children];
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    if (!n.includes("/") || !e.axis || n === "shRail/carriage" || /door$/.test(n)) continue;
    const p = new THREE.Group(); p.userData.axis = V(...e.axis); (GP[e.group] || world).add(p); ax[n] = p;
  }
  const JAWS = { toolD_jl: "gD/jaw_l", toolD_jr: "gD/jaw_r" };
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    let parent = null;
    if (ax[n]) parent = ax[n];
    else if (n === "shRail/carriage") parent = GP.shuttle;
    else if (JAWS[e.group]) parent = ax[JAWS[e.group]];
    else if (e.group && GP[e.group]) parent = GP[e.group];
    if (parent) parent.attach(o);
  }
  GP.ax = ax;
  const door = S.named.get("guard/body")?.getObjectByName("Door");
  if (door) { const b = localBox(door); GP.guardDoor = pivotAt([b.max.x - 0.01, b.max.y - 0.005, 0]); GP.guardDoor.attach(door); }
}
const setAxis = (name, v) => { const p = GP.ax[name]; if (p) p.position.copy(p.userData.axis).multiplyScalar(v); };

// ------------------------------------------------------------------------------------------------ delta robot
function buildDelta() {
  const D = DELTA, base = group(), zp = FRAME.zBeam[0];
  // base plate under the two cross beams, motor brackets
  const hex = new THREE.Shape(); for (let k = 0; k <= 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6, r = 0.17; k ? hex.lineTo(D.c[0] + r * Math.cos(a), D.c[1] + r * Math.sin(a)) : hex.moveTo(D.c[0] + r * Math.cos(a), D.c[1] + r * Math.sin(a)); }
  const pl = new THREE.Mesh(new THREE.ExtrudeGeometry(hex, { depth: 0.015, bevelEnabled: false }), M.aluDark); pl.position.z = zp - 0.015; base.add(pl);
  DL.swing = [];
  for (const phi of D.phi) {
    const u = [Math.cos(phi), Math.sin(phi)], w = [-u[1], u[0]], sh = [D.c[0] + D.rb * u[0], D.c[1] + D.rb * u[1], D.H];
    const g = new THREE.Group(); g.position.set(...sh); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(u[0], u[1], 0), V(w[0], w[1], 0), V(0, 0, 1))); base.add(g);
    boxZ(-0.05, -0.065, 0.02, 0.03, -0.055, zp - 0.015 - D.H, M.aluDark, g); boxZ(-0.05, 0.055, 0.02, 0.03, 0.065, zp - 0.015 - D.H, M.aluDark, g);   // bracket cheeks
    const gb = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 32), M.deltaWhite); gb.position.set(0, -0.0, 0); g.add(gb);            // gearbox on the joint axis (local y)
    const mo = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.11, 32), M.motor); mo.position.set(0, -0.0925 - 0.01, 0); g.add(mo);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 24), M.orange); cap.position.set(0, -0.155, 0); g.add(cap);
    const sw = new THREE.Group(); g.add(sw); DL.swing.push(sw);
    boxZ(-0.03, -0.022, -0.02, D.L1 - 0.02, 0.022, 0.02, M.deltaWhite, sw);                 // upper arm
    const el = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, D.rodGap + 0.03, 20), M.steel); el.position.set(D.L1, 0, 0); sw.add(el);   // elbow axle
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), M.steel); b.position.set(D.L1, s * D.rodGap / 2, 0); sw.add(b); }
  }
  register(base, "delta");
  // three FabKit parallelogram links (template = the kit node in the station)
  DL.links = [];
  const t0 = DL.template.position.clone();
  for (let i = 0; i < 3; i++) {
    const g = group(), c = DL.template.clone(true); c.visible = true; c.position.sub(t0); g.add(c);
    g.userData.k = D.L2 / 0.45; register(g, "dlink"); DL.links.push(g);
  }
  // platform: triangle with the three ball pairs, carries the gripper (tool group)
  const pf = group(), tri = new THREE.Shape(), R = D.re + 0.02;
  for (let k = 0; k <= 3; k++) { const a = D.phi[k % 3]; const x = R * Math.cos(a), y = R * Math.sin(a); k ? tri.lineTo(x, y) : tri.moveTo(x, y); }
  const tm = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.012, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.002, bevelSegments: 2 }), M.deltaWhite); tm.position.z = -0.006; pf.add(tm);
  for (const phi of D.phi) for (const s of [-1, 1]) { const u = [Math.cos(phi), Math.sin(phi)], w = [-u[1], u[0]]; const b = new THREE.Mesh(new THREE.SphereGeometry(0.010, 16, 12), M.steel); b.position.set(D.re * u[0] + s * D.rodGap / 2 * w[0], D.re * u[1] + s * D.rodGap / 2 * w[1], 0); pf.add(b); }
  cyl(0.022, -0.030, -0.006, M.aluDark, 0, 0, pf);                                            // gripper adapter
  register(pf, "delta"); DL.platform = pf;
}
function setDelta(p, q) {
  q.forEach((t, i) => { DL.swing[i].rotation.y = t; });
  arms(p, q).forEach((a, i) => {
    const g = DL.links[i], d = V(...a.wr).sub(V(...a.el)), L = d.length(); d.normalize();
    const w = V(-a.u[1], a.u[0], 0), z = V().crossVectors(d, w).normalize(), y = V().crossVectors(z, d);
    g.position.set(...a.el.map((v, k) => (v + a.wr[k]) / 2)); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, y, z)); g.scale.set(L / 0.45, 1, 1);
  });
  DL.platform.position.set(...p); GP.toolD.position.set(...p);
}

// ------------------------------------------------------------------------------------------------ procedural parts and fixtures
function ringGeo(r, hole, h, bevel) {          // extruded ring (or disc) with small edge breaks, bottom at z = 0
  const sh = new THREE.Shape(); sh.absarc(0, 0, r - bevel, 0, Math.PI * 2, false);
  if (hole) { const p = new THREE.Path(); p.absarc(0, 0, hole + bevel, 0, Math.PI * 2, true); sh.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 48 });
  g.translate(0, 0, bevel); return g;
}
const housingGeo = () => ringGeo(HOUSING.d / 2, HOUSING.bore / 2, HOUSING.h, 0.0008);
const solidHousingGeo = () => ringGeo(HOUSING.d / 2, 0, HOUSING.h, 0.0008);
const capGeo = () => ringGeo(CAP.d / 2 + 0.0006, CAP.hole / 2, CAP.h, 0.0006);
const GEO = {};
function buildAdditions() {
  // plate with openings for the tote shuttle and the reject bin
  const holes = [[TOTES.drop[0] - TOTES.w[0] / 2 - 0.004, TOTES.drop[1] - 0.2 - TOTES.w[1] / 2 - 0.004, TOTES.drop[0] + TOTES.w[0] / 2 + 0.004, TOTES.drop[1] + 0.2 + TOTES.w[1] / 2 + 0.004]];
  const rb = S.named.get("bin_r/base"); if (rb) { const b = localBox(rb); holes.push([b.min.x - 0.003, b.min.y - 0.003, b.max.x + 0.003, b.max.y + 0.003]); }
  const sh = new THREE.Shape(); sh.moveTo(-PLATE.w / 2, -PLATE.d / 2); sh.lineTo(PLATE.w / 2, -PLATE.d / 2); sh.lineTo(PLATE.w / 2, PLATE.d / 2); sh.lineTo(-PLATE.w / 2, PLATE.d / 2);
  for (const [x0, y0, x1, y1] of holes) { const h = new THREE.Path(); h.moveTo(x0, y0); h.lineTo(x0, y1); h.lineTo(x1, y1); h.lineTo(x1, y0); h.lineTo(x0, y0); sh.holes.push(h); }
  const pg = group(); const pm = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: PLATE.t, bevelEnabled: false }), M.plate); pm.position.z = -PLATE.t; pg.add(pm); register(pg, "plate");

  // tote shuttle carriage under the plate (moves with GP.shuttle), yoke to cylinder B's rod, cylinder supports
  const sc = group(GP.shuttle), x = TOTES.drop[0], y0 = TOTES.drop[1];
  boxZ(x - 0.075, y0 - 0.255, -0.125, x + 0.075, y0 + 0.055, -0.117, M.aluDark, sc);
  boxZ(x + 0.075, y0 - 0.025, -0.125, SHUTTLE.cylX + 0.008, y0 - 0.005, -0.117, M.aluDark, sc);
  boxZ(SHUTTLE.cylX - 0.008, y0 - 0.025, SHUTTLE.cylZ - 0.02, SHUTTLE.cylX + 0.008, y0 - 0.005, -0.117, M.aluDark, sc);
  register(sc, "shRail");
  const ss = group(); boxZ(SHUTTLE.cylX - 0.025, SHUTTLE.cylRearY - 0.045, SHUTTLE.cylZ - 0.022, SHUTTLE.cylX + 0.025, SHUTTLE.cylRearY + 0.005, -PLATE.t, M.aluDark, ss);
  boxZ(x - 0.02, y0 - 0.26, -0.150 - 0.004, x + 0.02, y0 + 0.26, -0.150, M.aluDark, ss); for (const yy of [y0 - 0.25, y0 + 0.25]) boxZ(x - 0.02, yy - 0.01, -0.150, x + 0.02, yy + 0.01, -PLATE.t, M.aluDark, ss);
  register(ss, "shA");

  // lanes: pick pad where the M1 turntable sits in the original lane; escapement brackets and hold-down pads
  LANES.forEach((L, i) => {
    const g = group(); boxZ(L.x - 0.035, L.y - 0.019, 0, L.x + 0.035, L.y + 0.019, 0.042, M.pom, g); register(g, `lane${i}`);
    const p = escPos(i), b = group(); boxZ(p[0] - 0.01, L.y + 0.040, 0, p[0] + 0.01, L.y + 0.060, p[2] + 0.004, M.alu, b);
    boxZ(p[0] - 0.012, p[1] + 0.012, p[2] - 0.002, p[0] + 0.012, L.y + 0.060, p[2] + 0.006, M.aluDark, b); register(b, `esc${i}`);
    const pad = group(GP.ax[`esc${i}/plate`] || world), s1 = laneSlot(L, 1), face = p[2] - 0.069;
    boxZ(s1[0] - 0.010, p[1] - 0.008, face - 0.004, p[0] + 0.012, p[1] + 0.008, face, M.aluDark, pad);
    boxZ(s1[0] - 0.010, p[1] - 0.010, face - 0.013, s1[0] + 0.010, p[1] + 0.010, face - 0.004, M.rubber, pad); register(pad, `esc${i}`);
  });

  // cap chute end: flat pick pad, end stop, sensors; separator bracket and pin
  {
    const e = CAPTRACK.end, g = group(), u = CHUTE_U, n = CHUTE_N;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.008), M.uhmw); pad.position.set(e[0] + u[0] * 0.01, e[1] + u[1] * 0.01, e[2] - 0.004); pad.rotation.z = Math.atan2(u[1], u[0]); g.add(pad);
    const stop = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.03), M.aluDark); stop.position.set(e[0] - u[0] * 0.026, e[1] - u[1] * 0.026, e[2] + 0.007); stop.rotation.z = Math.atan2(u[1], u[0]); g.add(stop);
    boxZ(e[0] - 0.015, e[1] - 0.015, 0, e[0] + 0.015, e[1] + 0.015, e[2] - 0.008, M.alu, g);
    for (const [k, nm] of [[0, "CAP_PICK"], [3, "TRACK_LOW"], [5, "TRACK_FULL"]]) { const s = 0.020 + 0.042 * k, L = Math.hypot(...CAPTRACK.start.map((v, j) => v - e[j])); const pp = e.map((v, j) => v + (CAPTRACK.start[j] - v) * (k ? s / L : 0)); const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 16), M.sensor); sm.position.set(pp[0] - n[0] * 0.062, pp[1] - n[1] * 0.062, pp[2] + 0.012); sm.rotation.z = Math.atan2(n[1], n[0]) - Math.PI / 2; g.add(sm); }
    register(g, "capChute");
    const sp = sepPos(), br = group(); boxZ(sp[0] - 0.012, sp[1] - 0.012, 0, sp[0] + 0.012, sp[1] + 0.012, sp[2] - 0.016, M.alu, br); register(br, "sep");
    const pin = group(GP.ax["sep/plate"] || world), f = [sp[0] - n[0] * 0.069, sp[1] - n[1] * 0.069, sp[2]];
    const pm2 = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.012), M.rubber); pm2.position.set(f[0] - n[0] * 0.002, f[1] - n[1] * 0.002, f[2]); pm2.rotation.z = SEP_YAW; pin.add(pm2); register(pin, "sep");
  }

  // assembly nest: pad, V-block, sensor; clamp pad on the guided cylinder's plate
  {
    const g = group(); cyl(0.024, 0, ASSY.top, M.aluDark, ASSY.x, ASSY.y, g); cyl(0.022, ASSY.top - 0.004, ASSY.top, M.pom, ASSY.x, ASSY.y, g);
    boxZ(ASSY.x + 0.021, ASSY.y - 0.025, 0, ASSY.x + 0.036, ASSY.y + 0.025, ASSY.top + 0.02, M.alu, g);
    boxZ(ASSY.x - 0.12, ASSY.y - 0.03, 0, ASSY.x - 0.025, ASSY.y + 0.03, ASSY.top - 0.012, M.alu, g);
    const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 16), M.sensor); sm.rotation.z = Math.PI / 2; sm.position.set(ASSY.x + 0.05, ASSY.y + 0.02, ASSY.top + 0.006); g.add(sm);
    register(g, "assy");
    const cp = group(GP.ax["clamp/plate"] || world); boxZ(ASSY.x - 0.026, ASSY.y - 0.015, ASSY.top + 0.004, ASSY.x - 0.022, ASSY.y + 0.015, ASSY.top + 0.022, M.rubber, cp); register(cp, "clamp");
  }

  // M1 infeed extension: same 10 deg slope as the FabKit lane, side guides, flat loading pad with -BG12
  {
    const g = group(), s = INFEED.slots, y = NEST.xy[1], xa = INFEED.ext[0], top = s[TOP];
    const zAt = (xx) => { const a = s[5], b = s[TOP - 1]; return a[2] + (b[2] - a[2]) * (xx - a[0]) / (b[0] - a[0]); };
    const xb = top[0] - 0.03, len = Math.hypot(xb - xa, zAt(xb) - zAt(xa)), ang = Math.atan2(zAt(xb) - zAt(xa), xb - xa);
    const deck = new THREE.Group(); deck.position.set((xa + xb) / 2, y, (zAt(xa) + zAt(xb)) / 2); deck.rotation.y = -ang; g.add(deck);
    box(len, 0.05, 0.006, M.uhmw, 0, 0, -0.003, deck); for (const sy of [-1, 1]) box(len, 0.004, 0.03, M.alu, 0, sy * 0.025, 0.012, deck);
    boxZ(top[0] - 0.03, y - 0.027, top[2] - 0.008, top[0] + 0.027, y + 0.027, top[2], M.uhmw, g);
    for (const sy of [-1, 1]) boxZ(top[0] - 0.03, y + sy * 0.027 - 0.002, top[2], top[0] + 0.027, y + sy * 0.027 + 0.002, top[2] + 0.02, M.alu, g);
    boxZ(top[0] + 0.027, y - 0.027, top[2] - 0.008, top[0] + 0.033, y + 0.027, top[2] + 0.02, M.alu, g);
    for (const xx of [xa + 0.04, top[0]]) boxZ(xx - 0.01, y - 0.01, 0, xx + 0.01, y + 0.01, (xx >= top[0] - 1e-6 ? top[2] - 0.008 : zAt(xx) - 0.006), M.alu, g);
    const sm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 16), M.sensor); sm.rotation.x = Math.PI / 2; sm.position.set(top[0], y - 0.04, top[2] + 0.008); g.add(sm);
    register(g, "infeedExt");
  }

  // camera flash cone: M1 camera -> nest
  const cam = S.named.get("cam/base"), top = cam ? localBox(cam).getCenter(V()) : V(...m1(-0.05, -0.045, 0.28)), bot = V(NEST.xy[0], NEST.xy[1], NEST.top + PART_H), dir = bot.clone().sub(top);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.05, dir.length(), 32, 1, true), M.flash);
  cone.position.copy(top.clone().add(bot).multiplyScalar(0.5)); cone.quaternion.setFromUnitVectors(V(0, -1, 0), dir.clone().normalize()); world.add(cone); S.flash = cone; cone.visible = false;
  // bowl: a light shake when the drive runs
  GP.bowl = S.named.get("bowl/body"); if (GP.bowl) GP.bowl.userData.p0 = GP.bowl.position.clone();
  // parts
  GEO.housing = housingGeo(); GEO.solid = solidHousingGeo(); GEO.cap = capGeo();
}
function buildParts(meta) {
  for (const g of [...(S.housings || []), ...(S.caps || [])]) { world.remove(g); g.traverse((m) => { if (m.isMesh) { const i = S.pick.indexOf(m); if (i >= 0) S.pick.splice(i, 1); S.ghost.delete(m); } }); }
  S.objs.set("housing", []); S.objs.set("cap", []);
  S.housings = meta.housings.map((h) => { const g = group(); const m = new THREE.Mesh(h.bore ? GEO.housing : GEO.solid, PM[h.type]); g.add(m); register(g, "housing"); m.userData.mat0 = m.material; g.visible = false; return g; });
  S.caps = Array.from({ length: meta.nCaps }, () => { const g = group(); const m = new THREE.Mesh(GEO.cap, M.brass); g.add(m); register(g, "cap"); m.userData.mat0 = m.material; g.visible = false; return g; });
}

// ------------------------------------------------------------------------------------------------ lamps
function findLamps() {
  S.named.get("stack/base")?.traverse((m) => {
    if (!m.isMesh) return; const nm = m.material.name;
    const sig = /green/.test(nm) ? "H_GREEN" : /amber|orange/.test(nm) ? "H_AMBER" : /red/.test(nm) ? "H_RED" : null; if (!sig) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(sig === "H_GREEN" ? 0x22ff66 : sig === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig, k: /lamp|led/.test(nm) ? 3 : 1.2 });
  });
  S.named.get("cam/base")?.traverse((m) => { if (m.isMesh && m.material.name === "lamp_white") { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xffffff); S.lamps.push({ m, sig: "CAM", k: 4 }); } });
}

// ------------------------------------------------------------------------------------------------ tubes and cables
const nodeCentre = (name) => { const o = S.named.get(name); return o ? localBox(o).getCenter(V()) : null; };
function portPos(key) {
  if (key.startsWith("node:")) return nodeCentre(key.slice(5));
  if (key.startsWith("xyz:")) return V(...key.slice(4).split(",").map(Number));
  const p = S.ports[key]; if (!p) return null;
  const v = V(...p.p);
  if (/^toolD/.test(p.group || "")) return wpos(GP.toolD, v);
  if (p.group === "shB") v.add(GP.shB.position);
  return v;
}
// floor routing: down to the duct height next to the device, along the mid points, back up
function route(a, b, { z = 0.006, mid = null, out = 0.02 } = {}) {
  if (!a || !b) return null;
  const pts = [a, V(a.x, a.y, Math.max(z, Math.min(a.z, a.z - out))), V(a.x, a.y, z)];
  if (mid) for (const m of mid) pts.push(m.length === 3 ? V(...m) : V(m[0], m[1], z));
  pts.push(V(b.x, b.y, z), V(b.x, b.y, Math.max(z, b.z - out)), b);
  return pts.filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.002);
}
function curveMesh(pts, r) { const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); return new THREE.TubeGeometry(c, Math.max(24, pts.length * 10), r, 6, false); }
function stationPort(v, port) {           // feeder manifold station port next to the valve (manifold turned 180 deg: match by x)
  const vx = S.named.get(`${v.id}/base`) ? localBox(S.named.get(`${v.id}/base`)).getCenter(V()).x : 0;
  let best = null; for (let k = 1; k <= 8; k++) { const p = S.ports[`mvB.st${k}_${port}`]; if (p && (!best || Math.abs(p.p[0] - vx) < Math.abs(best.p[0] - vx))) best = { key: `mvB.st${k}_${port}`, p: p.p }; }
  return best?.key;
}
// overhead routes for the M1 gantry tubes and cables: from the valve terminal / cabinet over the energy chain
const chainEnd = () => wpos(GP.gx, V(...m1(-0.019, 0.12, 0.2895)));
function overhead(a, b) { const c = chainEnd(); return [a, V(a.x, Math.max(a.y, m1(0, 0.12)[1]), 0.47), V(...m1(-0.119, 0.12, 0.40)), V(c.x + 0.05, c.y, 0.34), V(c.x, c.y, 0.30), b]; }
function buildLines() {
  const defs = [];   // [tube, a, b, dynamic, opts | fn]
  // FabKit M1 tubes from the valve terminal fittings
  for (const [t, dyn] of [["T02", false], ["T03", false], ["T04", true], ["T05", true], ["T06", true], ["T07", true], ["T08", false], ["T09", false], ["T10", false], ["T11", false]]) {
    const a = `node:fit_${t}_from/base`, b = `node:fit_${t}_to/base`;
    if (dyn) defs.push([t, a, b, true, { fn: (pa, pb) => overhead(pa, pb) }]);
    else if (["T02", "T03"].includes(t)) defs.push([t, a, b, false, { fn: (pa, pb) => [pa, V(pa.x, pa.y, 0.47), V(pb.x, pa.y, 0.52), V(pb.x, pb.y, pb.z + 0.03), pb] }]);
    else { const post = m1(-0.36, 0.13); defs.push([t, a, b, false, { fn: (pa, pb) => route(pa, pb, { mid: [[pa.x, post[1] + 0.012 * (+t.slice(1) - 8)], [post[0] + 0.02, post[1] + 0.012 * (+t.slice(1) - 8)], [pb.x, post[1] + 0.012 * (+t.slice(1) - 8)]] }) }]); }
  }
  defs.push(["T00", "node:fit_T00_from/base", "node:fit_T00_to/base", false, {}], ["T01", "node:fit_T01_from/base", "node:fit_T01_to/base", false, { fn: (pa, pb) => [pa, V(pa.x, pa.y + 0.05, pa.z + 0.04), V(pb.x, pb.y + 0.04, pb.z + 0.04), pb] }]);
  defs.push(["T01B", "node:dv/base", "mvB.p", false, { mid: [[m1(-0.42, 0.20)[0], 0.40], [MANIFOLD[0] - 0.12, 0.40]] }]);
  // feeder manifold tubes
  let lane = 0;
  const ACT_PORTS = { esc0: "esc0", esc1: "esc1", esc2: "esc2", sep: "sep", clamp: "clamp", shA: "shA", shB: "shB" };
  for (const v of VALVES) {
    const pre = ACT_PORTS[v.act]; if (!pre) continue;
    for (const [out, port] of [[v.out4, "port_a"], [v.out2, "port_b"]]) {
      const a = stationPort(v, out === v.out4 ? "4" : "2"), b = `${pre}.${port}`, ly = MANIFOLD[1] - 0.085 - 0.0035 * lane++;
      if (/^sh/.test(v.act)) defs.push([out, a, b, v.act === "shB", { fn: (pa, pb) => [pa, V(pa.x, pa.y, 0.006), V(pa.x, ly, 0.006), V(TOTES.drop[0] + 0.14, ly, 0.006), V(TOTES.drop[0] + 0.14, ly, -0.03), V(pb.x, pb.y, -0.03), pb] }]);
      else defs.push([out, a, b, false, { mid: [[S.ports[a]?.p[0] ?? 0, ly], [S.ports[b]?.p[0] ?? 0, ly]] }]);
    }
  }
  // delta gripper: manifold -> right rear frame post -> beam -> cross beam -> base -> hanging hose to the tool
  for (const [tube, port, dy] of [["T26", "2", -0.006], ["T27", "4", 0.006]]) {
    const v = VALVES.find((x) => x.act === "gD"), zb = FRAME.zBeam[0] - 0.02;
    defs.push([tube, stationPort(v, port), `gD.port_${port === "2" ? "close" : "open"}`, true, { fn: (pa, pb) => [pa, V(pa.x, pa.y, 0.006), V(pa.x, 0.40 + dy, 0.006), V(FRAME.x[1] - 0.03, 0.40 + dy, 0.006), V(FRAME.x[1] - 0.03, 0.40 + dy, zb),
      V(FRAME.x[1] - 0.03, FRAME.cross[1] + dy, zb), V(DELTA.c[0] + 0.05, FRAME.cross[1] + dy, zb), V(DELTA.c[0], DELTA.c[1] + dy, FRAME.zBeam[0] - 0.05), V(pb.x + 0.04, pb.y + dy, (FRAME.zBeam[0] + pb.z) / 2), V(pb.x + 0.03, pb.y, pb.z + 0.05), pb] }]);
  }
  for (const [id, a, b, dyn, o] of defs) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu.clone()); m.userData.base = M.pu; world.add(m); register(m, `line:${id}`);
    (S.tubes[id] ||= []).push(m); S.dyn.push({ m, a, b, dyn, o, id });
  }
  // cables (electrical view): M1 devices into +UC1, feeder devices into +UC2
  const uc1 = V(...m1(-0.144, 0.20, 0.06)), uc2 = V(CAB2.x - 0.15, CAB2.y, 0.06);
  const C = [
    ["W01", "node:b1_x_ret/base", uc1, false], ["W02", "node:b2_x_ext/base", uc1, false], ["W03", "node:b3_z_up/base", uc1, true], ["W04", "node:b4_z_dn/base", uc1, true],
    ["W05", "node:b5_g_part/base", uc1, true], ["W06", "node:b6_g_open/base", uc1, true], ["W07", "node:b7_in/base", uc1, false], ["W08", "node:b8_out/base", uc1, false],
    ["W09", "node:vt/base", uc1, false], ["W10", "node:estop/base", uc1, false], ["W11", "node:buttons/base", uc1, false], ["W12", "node:stack/base", uc1, false],
    ["W13", "node:cam/base", uc1, false], ["W14", "node:sp1/base", uc1, false], ["W15", "node:b11_gop/base", uc1, false], ["W16", "node:dv/base", uc1, false],
    ["W20", `xyz:${DELTA.c[0]},${DELTA.c[1] + 0.12},${FRAME.zBeam[0]}`, uc1, false], ["W21", "node:lane0/b7_in/base", uc2, false], ["W22", "node:lane1/b7_in/base", uc2, false], ["W23", "node:lane2/b7_in/base", uc2, false],
    ["W24", `xyz:${CAPTRACK.end[0]},${CAPTRACK.end[1]},${CAPTRACK.end[2] - 0.02}`, uc2, false], ["W25", "node:bowl/body", uc2, false], ["W26", "mvB.multipole", uc2, false],
    ["W27", "lcTX.m12", uc1, false], ["W28", "lcRX.m12", uc1, false], ["W29", "node:lock/base", uc1, false], ["W30", `xyz:${uc2.x},${uc2.y},0.03`, uc1, false],
  ];
  for (const [id, a, b, dyn] of C) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.cable.clone()); m.userData.base = M.cable; world.add(m); register(m, `line:${id}`);
    (S.cables[id] ||= []).push(m); const back = 0.418 - 0.003 * (+id.slice(1) % 10);
    S.dyn.push({ m, a, b: `xyz:${b.x},${b.y},${b.z}`, dyn, o: dyn ? { fn: (pa, pb) => overhead(pa, pb), cable: true } : { fn: id === "W20" ? (pa, pb) => [pa, V(pa.x, back, pa.z), V(pa.x, back, 0.006), V(pb.x, back, 0.006), V(pb.x, pb.y, 0.006), pb] : (pa, pb) => route(pa, pb, { mid: [[pa.x, back], [pb.x, back]] }), cable: true }, id });
  }
}
function updateLines(force = false) {
  for (const d of S.dyn) {
    if (!d.dyn && d.built && !force) continue;
    const pa = portPos(d.a), pb = portPos(d.b); if (!pa || !pb) continue;
    const pts = d.o.fn ? d.o.fn(pa, pb) : route(pa, pb, d.o);
    if (!pts) continue;
    d.m.geometry.dispose(); d.m.geometry = curveMesh(pts, d.o.cable ? 0.0025 : ["T00", "T01", "T01B"].includes(d.id) ? 0.003 : 0.002); d.built = true;
  }
}

// ------------------------------------------------------------------------------------------------ explode
function applyExplode() {
  const k = S.explode;
  if (!S.exBase) {
    S.exBase = [];
    for (const o of world.children) {
      const n = o.userData.name || "";
      if (!n || /^(leg|railX|railY|line_)/.test(n) || o.isGroup) continue;
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      const c = world.worldToLocal(b.getCenter(V())); S.exBase.push({ o, p0: o.position.clone(), d: c.sub(V(0, 0, 0.1)).multiplyScalar(0.8) });
    }
  }
  for (const e of S.exBase) e.o.position.copy(e.p0).addScaledVector(e.d, k);
  for (const d of S.dyn) d.m.visible = k < 0.01;
}

// ------------------------------------------------------------------------------------------------ views
const keepAir = /^(vt|y\d|mvB|qm\d+|silB|dv|frl|cyl_x|cyl_z|gripper|finger|rot_n|rot_g|esc\d|sep|clamp|shA|shB|gD|line:T|fit_)/;
const keepElec = /^(cab|kf\d|tb1|fc\d|xd1|qa1|stack|estop|buttons|con_|line:W|lc|cam$|dv|vt|mvB|b\d+_|lane\d|bowl|lock|delta)/;
function applyViewMode() {
  const on = S.air || S.elec;
  for (const m of S.ghost) { const i = m.userData.inst || ""; const keep = (S.air && keepAir.test(i)) || (S.elec && keepElec.test(i)); m.material = on && !keep ? ghostOf(m.userData.mat0) : m.userData.mat0; }
  if (S.sel) highlight(S.sel);
}
const SIG = {
  W01: ["X_RET"], W02: ["X_EXT"], W03: ["Z_UP"], W04: ["Z_DOWN"], W05: ["G_PART"], W06: ["G_OPEN"], W07: ["PART_IN"], W08: ["PART_OUT"], W09: ["Y_X", "Y_Z", "Y_CLOSE", "Y_OPEN", "Y_GATE", "Y_ROT"],
  W10: ["ESTOP_OK"], W11: ["START", "RESET"], W12: ["H_GREEN", "H_AMBER", "H_RED"], W13: ["CAM_TRIG", "PART_OK", "PART_NG"], W14: ["ROT_0", "ROT_90"], W15: ["GATE_OPEN"], W16: ["AIR_OK", "Y_AIR"],
  W20: ["D_READY", "D_JOB", "D_HOUSING_IN", "D_CLAMPED", "D_CAP_DONE", "D_DONE"], W21: ["PICK0"], W22: ["PICK1"], W23: ["PICK2"], W24: ["CAP_PICK", "TRACK_FULL"], W25: ["K_BOWL"],
  W26: ["Y_ESC0", "Y_ESC1", "Y_ESC2", "Y_SEP", "Y_CLAMP"], W27: ["LC_CLEAR"], W28: ["LC_CLEAR"], W29: ["DOOR_LOCKED", "DOOR_CLOSED", "Y_UNLOCK"], W30: ["AIR_OK"],
};
function colourLines(f, io) {
  const st = f.lines.split(","), byId = Object.fromEntries(TUBES.map((k, i) => [k, st[i]]));
  for (const [id, list] of Object.entries(S.tubes)) for (const o of list) o.traverse((m) => {
    if (!m.isMesh) return; const s = byId[id] || "vent";
    if (S.air) { const c = COL[s] ?? COL.vent; m.material.color.setHex(c); m.material.emissive?.setHex(s === "vent" ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.7; }
    else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); }
  });
  for (const [id, list] of Object.entries(S.cables)) {
    const c = !S.elec ? null : (SIG[id] || []).some(io) ? COL.sig : COL.off;
    for (const o of list) o.traverse((m) => { if (!m.isMesh) return; if (c !== null) { m.material.color.setHex(c); m.material.emissive?.setHex(c === COL.off ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.6; } else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); } });
  }
}

// ------------------------------------------------------------------------------------------------ selection
function highlight(inst) {
  for (const m of S.pick) {
    const sel = m.userData.inst === inst;
    if (sel && !m.userData.hl) { m.userData.hl = m.material; m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xb08a00); m.material.emissiveIntensity = 0.9; m.material.opacity = 1; m.material.transparent = false; m.material.depthWrite = true; }
    else if (!sel && m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  }
}
function select(inst) {
  for (const m of S.pick) if (m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  S.sel = inst; highlight(inst); S.iso.highlight(inst);
  if ($("tab-quiz").dataset.active === "1") { checkQuiz(inst); return; }
  showTab("part"); $("tab-part").innerHTML = partHtml(inst);
}
function partHtml(inst) {
  if (inst.startsWith("line:")) {
    const id = inst.slice(5), v = VALVES.find((x) => x.out2 === id || x.out4 === id);
    const txt = SUPPLY_INFO[id] || (v ? `${id}: ${v.tag} port ${v.out2 === id ? 2 : 4} -> ${ACTUATORS[v.act]?.tag} (${v.desc})` : `${id}: cable, signals ${(SIG[id] || []).join(", ")}`);
    return `<h3>${esc(id)}</h3><p>${esc(txt)}</p>`;
  }
  if (inst.startsWith("fastener:")) return `<h3>${esc(inst.slice(9))}</h3><p>Fastener (FabKit).</p>`;
  const v = VALVES.find((x) => x.id === inst);
  if (v) return `<h3><span class="tag">${esc(v.tag)}</span> ${esc(v.type === "D" ? "5/2 bistable valve" : "5/2 valve, spring return")}</h3><p>${esc(v.desc)}</p><p class="dim">${v.mf === "T" ? "FabKit M1 valve terminal" : "Feeder manifold"}, coils: ${esc(Object.values(v.coils).join(", "))}</p>`;
  const p = PARTS[inst];
  if (!p) return `<h3>${esc(inst)}</h3><p class="dim">FabKit component (M1 machine or catalogue).</p>`;
  return `<h3>${p[0] ? `<span class="tag">${esc(p[0])}</span> ` : ""}${esc(p[1])}</h3><p>${esc(p[2])}</p><p class="dim">instance: ${esc(inst)}</p>`;
}
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || e.button !== 0) return;
  const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(S.pick.filter((m) => m.visible && !(m.material.transparent && m.material.opacity < 0.2)), false);
  if (hits.length) select(hits[0].object.userData.inst);
});

// ------------------------------------------------------------------------------------------------ frames
async function loadRun(id) {
  S.run = RUNS.find((r) => r.id === id);
  const res = simulate(id); S.frames = res.frames; S.events = res.events; S.meta = res.meta;
  S.t = 0; S.playing = false; $("play").textContent = "Play";
  $("bannerLabel").textContent = S.run.label; $("bannerLabel").classList.toggle("fault", !!S.run.fault);
  $("bannerText").textContent = S.run.explain;
  buildParts(res.meta); applyViewMode();
  renderRunLog(); renderSeq(); renderOrder(); renderTiming(); applyFrame(0);
}
function frameAt(t) {
  const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i, a = S.frames[i], b = S.frames[i + 1] || a;
  if (s <= 0 || !b) return a;
  const L = (x, y) => x + (y - x) * s, LP = (A, B) => A.map((p, k) => (!p || !B[k] || Math.abs(p[0] - B[k][0]) + Math.abs(p[1] - B[k][1]) > 0.05 ? p : p.map((v, j) => L(v, B[k][j]))));
  return { ...a, p: a.p.map((v, k) => L(v, b.p[k])), q: a.q.map((v, k) => L(v, b.q[k])), act: Object.fromEntries(Object.entries(a.act).map(([k, v]) => [k, L(v, b.act[k])])), H: LP(a.H, b.H), C: LP(a.C, b.C) };
}
const ioOf = (f) => (n) => f.io[IOI[n]] === "1";
const place = (g, p) => { g.position.set(p[0], p[1], p[2]); g.quaternion.setFromEuler(new THREE.Euler(0, p[4], p[3], "ZYX")); };
function applyFrame(t) {
  S.t = Math.max(0, Math.min(t, S.meta.duration));
  const f = frameAt(S.t), io = ioOf(f), A = f.act;
  setDelta(f.p, f.q);
  // FabKit M1: X carriage, Z slide, gripper jaws, turntable, gate flap, energy chain
  GP.gx.position.x = -GANTRY.xStroke * A.gx; GP.gz.position.z = -GANTRY.zStroke * A.gz; GP.chain.position.x = -GANTRY.xStroke * A.gx / 2;
  GP.gjl.position.y = -0.006 * A.g; GP.gjr.position.y = 0.006 * A.g;
  GP.rot.rotation.z = 90 * deg * A.rot; GP.gate.rotation.y = -40 * deg * A.gate;
  // feeders, clamp, shuttle, delta gripper
  for (let k = 0; k < 3; k++) setAxis(`esc${k}/plate`, 0.025 * A[`esc${k}`]);
  setAxis("sep/plate", 0.025 * A.sep); setAxis("clamp/plate", 0.025 * A.clamp);
  setAxis("shA/rod", SHUTTLE.step * A.shA); GP.shB.position.y = SHUTTLE.step * A.shA; setAxis("shB/rod", SHUTTLE.step * A.shB); GP.shuttle.position.y = SHUTTLE.step * (A.shA + A.shB);
  for (const j of ["jaw_l", "jaw_r"]) setAxis(`gD/${j}`, 0.006 * (1 - A.gD));
  if (GP.bowl) { const on = io("K_BOWL"), a = on ? 0.0007 : 0; GP.bowl.position.set(GP.bowl.userData.p0.x + a * Math.sin(S.t * 377), GP.bowl.userData.p0.y + a * Math.cos(S.t * 377), GP.bowl.userData.p0.z); }
  if (GP.guardDoor) GP.guardDoor.rotation.z = io("DOOR_CLOSED") ? 0 : 80 * deg;
  // parts
  S.housings.forEach((g, i) => { const p = f.H[i]; g.visible = !!p; if (p) place(g, p); });
  S.caps.forEach((g, i) => { const p = f.C[i]; g.visible = !!p; if (p) place(g, p); });
  S.flash.visible = !!f.cam;
  for (const L of S.lamps) L.m.material.emissiveIntensity = (L.sig === "CAM" ? f.cam : io(L.sig)) ? L.k : 0.02;
  const door = S.named.get("cab/door"); if (door) door.visible = !S.door;
  const door2 = S.named.get("cab2/door"); if (door2) door2.visible = !S.door;
  updateLines(); colourLines(f, io);
  S.iso.update({ lines: Object.fromEntries(TUBES.map((k, i) => [k, f.lines.split(",")[i]])), spool: f.spool, io, act: A });
  updateUI(f, io);
}

// ------------------------------------------------------------------------------------------------ UI
const PRESETS = {
  overview: [[-0.35, -2.05, 1.55], [0.02, 0.0, 0.18]], delta: [[0.95, -1.05, 1.05], [0.33, -0.05, 0.35]], tool: null,
  lanes: [[0.75, -0.75, 0.55], [0.48, -0.15, 0.06]], bowl: [[0.28, -0.32, 0.62], [0.55, 0.18, 0.16]], assembly: [[0.05, -0.55, 0.45], [0.27, -0.08, 0.08]],
  infeed: [[0.25, -0.55, 0.55], [-0.05, 0.08, 0.12]], M1: [[-0.2, -0.95, 0.85], [-0.42, 0.06, 0.2]], totes: [[-0.80, -0.62, 0.42], [-0.55, 0.02, -0.04]], valves: [[0.2, -0.3, 0.75], [0.0, 0.25, 0.2]],
};
function setPreset(name) {
  let p = PRESETS[name];
  if (name === "tool") { const f = frameAt(S.t || 0), t = f.p; p = [[t[0] - 0.30, t[1] - 0.35, t[2] + 0.12], [t[0], t[1], t[2] - 0.12]]; }
  camera.position.copy(Z2Y(p[0])); controls.target.copy(Z2Y(p[1])); controls.update();
}
function showTab(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((d) => d.classList.toggle("on", d.id === `tab-${name}`));
  $("tab-quiz").dataset.active = name === "quiz" ? "1" : "0";
}
function setupUI() {
  for (const r of RUNS) $("runSel").add(new Option(r.label, r.id));
  $("runSel").onchange = () => loadRun($("runSel").value);
  const tog = (id, key) => { $(id).onclick = () => { S[key] = !S[key]; $(id).classList.toggle("on", S[key]); applyViewMode(); applyFrame(S.t); }; };
  tog("tAir", "air"); tog("tElec", "elec");
  $("tDoor").onclick = () => { S.door = !S.door; $("tDoor").classList.toggle("on", S.door); $("tDoor").textContent = S.door ? "Show cabinet doors" : "Hide cabinet doors"; applyFrame(S.t); };
  $("tPid").onclick = () => $("pid").classList.toggle("hidden"); $("pidClose").onclick = () => $("pid").classList.add("hidden");
  $("explode").oninput = (e) => { S.explode = +e.target.value; applyExplode(); };
  for (const name of Object.keys(PRESETS)) { const b = document.createElement("button"); b.textContent = name === "M1" ? "M1" : name[0].toUpperCase() + name.slice(1); b.onclick = () => setPreset(name); $("presets").append(b); }
  document.querySelectorAll("#tabs button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
  $("play").onclick = togglePlay;
  $("nextStep").onclick = () => { const i0 = Math.round(S.t / FRAME_DT), s0 = S.frames[Math.min(i0, S.frames.length - 1)].step; const j = S.frames.findIndex((f, i) => i > i0 && f.step !== s0); applyFrame(j < 0 ? S.meta.duration : S.frames[j].t); };
  $("speed").onchange = (e) => { S.speed = +e.target.value; };
  $("scrub").oninput = (e) => { S.playing = false; $("play").textContent = "Play"; applyFrame(+e.target.value / 1000 * S.meta.duration); };
  $("isoFit").onclick = () => S.iso.fit();
  $("isoBig").onclick = () => { $("dock").classList.toggle("big"); $("isoBig").textContent = $("dock").classList.contains("big") ? "Shrink" : "Enlarge"; };
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName !== "SELECT") { e.preventDefault(); togglePlay(); } });
  buildIoTab(); buildRobotTab(); renderQuiz();
}
function togglePlay() { if (S.t >= S.meta.duration - 1e-6) S.t = 0; S.playing = !S.playing; $("play").textContent = S.playing ? "Pause" : "Play"; }
function buildIoTab() {
  const cell = (r, out) => `<div class="io ${out ? "out" : ""}" data-io="${r[0]}" title="${esc(IO_INFO[r[0]] || "")}"><span>${r[0]}</span><span class="a">${r[1]}</span></div>`;
  const grp = (pre, dir) => PLC_IO.filter((r) => r[1].startsWith(pre) && r[1].includes(dir));
  $("tab-io").innerHTML = `<h4>PLC -KF1 (FabKit M1) inputs</h4><div class="iogrid">${grp("KF1", "DI").map((r) => cell(r)).join("")}</div>
    <h4>PLC -KF1 outputs</h4><div class="iogrid">${grp("KF1", "DO").map((r) => cell(r, true)).join("")}</div>
    <h4>Remote I/O -KF2 (+UC2) inputs</h4><div class="iogrid">${grp("KF2", "DI").map((r) => cell(r)).join("")}</div>
    <h4>Remote I/O -KF2 outputs</h4><div class="iogrid">${grp("KF2", "DO").map((r) => cell(r, true)).join("")}</div>
    <h4>Delta controller -MR1 (network image and gripper I/O)</h4><div class="iogrid">${ROBOT_IO.map((r) => cell(r, r[1].includes("Out"))).join("")}</div>`;
  S.ioCells = [...document.querySelectorAll("[data-io]")];
}
function buildRobotTab() {
  $("tab-robot").innerHTML = `<h4>Delta -MR1: program delta_main (illustrative)</h4><div class="sub" id="rdisp"></div><div class="prog" id="prog">${PROGRAM.map(([, s], i) => `<div data-l="${i}">${esc(s)}</div>`).join("")}</div>
    <div class="joints">${["θ1", "θ2", "θ3"].map((j, i) => `<span>${j}</span><div class="bar"><i id="barJ${i}"></i></div><span class="mono" id="valJ${i}"></span>`).join("")}</div>
    <div class="kv"><span class="k">Grip point</span><span class="mono" id="tcpVal"></span><span class="k">Held</span><span id="heldVal"></span></div>
    <p class="dim">Arms at -30 / 90 / 210 deg, shoulder plane ${(DELTA.H * 1000).toFixed(0)} mm, upper arms ${(DELTA.L1 * 1000).toFixed(0)} mm, FabKit links ${(DELTA.L2 * 1000).toFixed(0)} mm, joint range ${(DELTA.lim[0] / deg).toFixed(0)}..${(DELTA.lim[1] / deg).toFixed(0)} deg. Jump moves: up to Z_SAFE ${(DELTA.zSafe * 1000).toFixed(0)} mm, across, down; ${DELTA.v} m/s, ${DELTA.a} m/s².</p>`;
  S.progLines = [...document.querySelectorAll("#prog div")];
}
function renderSeq() {
  $("tab-seq").innerHTML = `<h4>FabKit M1 sequence (timeline)</h4><table class="seq">${STEPS.map((s) => `<tr data-s="${s.split(" ")[0]}"><td class="tag">${s.split(" ")[0]}</td><td>${esc(s.split(" ").slice(1).join(" "))}</td></tr>`).join("")}</table>
    <h4>Side sequences</h4><div class="kv"><span class="k">Escapement steel</span><span id="sm0"></span><span class="k">Escapement aluminium</span><span id="sm1"></span><span class="k">Escapement black</span><span id="sm2"></span>
    <span class="k">Cap separator</span><span id="sm3"></span><span class="k">Job dispatcher</span><span id="sm4"></span><span class="k">Refill door</span><span id="sm5"></span><span class="k">Bowl drive</span><span id="smBowl"></span><span class="k">Delta</span><span id="seqD"></span></div>`;
  S.seqRows = [...document.querySelectorAll("#tab-seq tr")];
}
const SM_TXT = { idle: "holding", rel: "release the pin", roll: "queue rolls one place", hold: "pin down", J0: "wait for the delta, choose the type", J0b: "job sent", J1: "wait for the housing", J1b: "clamp", J2: "wait for the cap", J2b: "unclamp", J3: "wait for D_DONE",
  closed: "closed and locked", stopping: "D_HOLD: waiting for the delta to stop", unlocked: "lock released", locking: "locking", reset: "waiting for RESET" };
function renderOrder() {
  $("tab-order").innerHTML = `<h4>Order (dispatch mix)</h4><div class="order">${ORDER.map((t, i) => `<div class="oc" data-o="${i}"><b>${i + 1}</b><i class="sw-${t}"></i>${t}</div>`).join("")}</div>
    <h4>Totes on the shuttle</h4><div class="kv" id="toteKv"></div>
    <h4>Camera verdicts (-BF1)</h4><div class="verdicts" id="verdicts"></div>`;
}
function renderTiming() {
  // Gantt of the whole run from the frames: who is busy when
  const fr = S.frames, T = S.meta.duration, W = 400, rowH = 16, x0 = 104;
  const rows = [
    ["Delta moving", (f) => f.moving, "#f0a050"], ["Delta holding a part", (f) => !!f.held, "#c9a24a"],
    ["M1 X axis moving", (f) => f.act.gx > 0.02 && f.act.gx < 0.98, "#22d3ee"], ["M1 Z axis moving", (f) => f.act.gz > 0.02 && f.act.gz < 0.98, "#38bdf8"],
    ["M1 gripper closed", (f) => f.act.g > 0.5, "#60a5fa"], ["Turntable out", (f) => f.act.rot > 0.03, "#a78bfa"], ["Gate open", (f) => f.act.gate > 0.6, "#4ade80"],
    ["Tote shuttle moving", (f, p) => p && (Math.abs(f.act.shA - p.act.shA) + Math.abs(f.act.shB - p.act.shB) > 1e-4), "#facc15"],
    ["Bowl drive on", (f) => f.io[IOI.K_BOWL] === "1", "#fb923c"], ["Camera", (f) => f.cam, "#fff6d8"],
  ];
  const segs = rows.map(([, fn]) => { const out = []; let s = null; fr.forEach((f, i) => { const on = !!fn(f, fr[i - 1]); if (on && s === null) s = f.t; if (!on && s !== null) { out.push([s, f.t]); s = null; } }); if (s !== null) out.push([s, T]); return out; });
  const busy = (k) => segs[k].reduce((a, [s, e]) => a + e - s, 0) / T;
  const gantry = (() => { let n = 0; fr.forEach((f) => { if (f.act.gx > 0.02 && f.act.gx < 0.98 || f.act.gz > 0.02 && f.act.gz < 0.98 || (f.act.g > 0.02 && f.act.g < 0.6)) n++; }); return n / fr.length; })();
  const xs = (t) => x0 + (t / T) * (W - x0 - 10);
  const ticks = []; for (let t = 0; t <= T; t += 5) ticks.push(`<line x1="${xs(t)}" x2="${xs(t)}" y1="0" y2="${rows.length * rowH + 4}" stroke="#2e2824"/><text x="${xs(t)}" y="${rows.length * rowH + 16}" class="tk">${t}</text>`);
  $("tab-timing").innerHTML = `<h4>Who is busy when (whole run)</h4><svg viewBox="0 0 ${W} ${rows.length * rowH + 22}" width="100%" class="gantt">${ticks.join("")}
    ${rows.map(([n, , c], k) => `<text x="4" y="${k * rowH + 13}" class="lb">${esc(n)}</text>${segs[k].map(([s, e]) => `<rect x="${xs(s)}" y="${k * rowH + 3}" width="${Math.max(0.6, xs(e) - xs(s))}" height="${rowH - 6}" fill="${c}" rx="1.5"/>`).join("")}`).join("")}
    <line id="gcur" x1="${x0}" x2="${x0}" y1="0" y2="${rows.length * rowH + 4}" stroke="#ff5c5c" stroke-width="1.5"/></svg>
    <div class="kv"><span class="k">Delta moving</span><span>${(busy(0) * 100).toFixed(0)} % of the run</span><span class="k">M1 gantry moving</span><span>${(gantry * 100).toFixed(0)} % of the run</span>
    <span class="k">Cycle</span><span>${S.meta.cycleTime ? S.meta.cycleTime.toFixed(2) + " s per part" : "-"}</span><span class="k">Bottleneck</span><span>${busy(0) > gantry ? "the delta: the M1 waits for parts (S4)" : "the M1 gantry: parts queue on the infeed"}</span></div>
    <p class="dim">The M1 infeed lane buffers up to 13 parts between the two machines; S4 shows the M1 waiting for the delta.</p>`;
  S.gx = { x0, W, T, el: $("gcur") };
}
function renderRunLog() {
  const m = S.meta;
  $("tab-run").innerHTML = `<h3>${esc(m.label)}</h3><p>${esc(m.explain)}</p><div class="kv"><span class="k">Completed</span><span>${m.completed ? `yes, ${m.parts} parts` : `no (${m.parts} parts)`}</span>
    <span class="k">Cycle time</span><span>${m.cycleTime ? m.cycleTime.toFixed(2) + " s per part (simulated)" : "-"}</span><span class="k">Totes</span><span>steel ${m.totes[0]}, aluminium ${m.totes[1]}, black ${m.totes[2]}, reject ${m.reject}</span>
    ${m.hold ? `<span class="k">Stop</span><span>${esc(m.hold)}</span>` : ""}</div>
    <h4>Events</h4><div class="events">${S.events.map((e) => `<div data-t="${e.t}" class="${e.kind}"><span class="t">${e.t.toFixed(2)} s</span>${esc(e.text)}</div>`).join("")}</div>`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => { d.onclick = () => applyFrame(+d.dataset.t); });
}
function renderQuiz() {
  const q = QUIZ[S.quiz];
  $("tab-quiz").innerHTML = `<p class="dim">Answer by clicking in the 3D view or the ISO diagram. ${S.quizDone.size} / ${QUIZ.length} solved.</p>
    <div class="quizq ${S.quizDone.has(S.quiz) ? "ok" : ""}"><b>Q${S.quiz + 1}.</b> ${esc(q.q)}<div id="quizFb" class="dim"></div><div class="quizbtns"><button id="qHint">Hint</button><button id="qNext">Next question</button></div></div>`;
  $("qHint").onclick = () => { $("quizFb").textContent = q.hint; };
  $("qNext").onclick = () => { S.quiz = (S.quiz + 1) % QUIZ.length; renderQuiz(); showTab("quiz"); };
}
function checkQuiz(inst) {
  const q = QUIZ[S.quiz];
  if (q.answer.includes(inst)) { S.quizDone.add(S.quiz); renderQuiz(); $("quizFb").innerHTML = `<span style="color:var(--sig)">Correct.</span> ${esc(q.explain)}`; }
  else $("quizFb").textContent = `Not ${PARTS[inst]?.[0] || inst}. Try again or take a hint.`;
}
function updateUI(f, io) {
  $("time").textContent = `${S.t.toFixed(2)} s`; $("scrub").value = String(Math.round(S.t / S.meta.duration * 1000));
  $("stepName").textContent = f.hold ? `${STEPS[f.step]}  ·  ${f.hold}` : STEPS[f.step]; $("stepName").style.color = f.hold ? "#ff8a8a" : "";
  for (const c of S.ioCells) c.classList.toggle("on", io(c.dataset.io));
  S.progLines.forEach((d, i) => { d.classList.toggle("cur", i === f.line && !f.err); d.classList.toggle("err", i === f.line && !!f.err); });
  f.q.forEach((v, i) => { const fr = (v - DELTA.lim[0]) / (DELTA.lim[1] - DELTA.lim[0]); $(`barJ${i}`).style.left = `calc(${(fr * 100).toFixed(1)}% - 1px)`; $(`valJ${i}`).textContent = `${(v / deg).toFixed(1)}°`; });
  $("tcpVal").textContent = `${(f.p[0] * 1000).toFixed(0)}, ${(f.p[1] * 1000).toFixed(0)}, ${((f.p[2] - DELTA.tool) * 1000).toFixed(0)} mm`; $("heldVal").textContent = f.held || "-";
  $("rdisp").textContent = f.disp || ""; $("seqD").textContent = f.disp || "";
  S.seqRows.forEach((r) => r.classList.toggle("cur", r.dataset.s === f.plc.replace(/[abcdw]$/, "")));
  (f.sm || "").split(",").forEach((s, i) => { const e = $(`sm${i}`); if (e) e.textContent = `${s}: ${SM_TXT[s] || ""}`; });
  $("smBowl").textContent = io("K_BOWL") ? "running (TRACK_FULL off)" : io("TRACK_FULL") ? "off: queue full" : "off";
  const doneJobs = S.events.filter((e) => e.t <= S.t && /delta: .* housing gripped for part/.test(e.text)).length;
  document.querySelectorAll("#tab-order .oc").forEach((d, i) => d.classList.toggle("done", i < doneJobs));
  $("toteKv").innerHTML = TYPES.map((t, k) => `<span class="k">Tote ${k + 1} (${t})</span><span>${f.totes[k]} part${f.totes[k] === 1 ? "" : "s"}${Math.round(f.act.shA + f.act.shB) === k ? " · under the gate" : ""}</span>`).join("") + `<span class="k">Reject bin</span><span>${f.bin}</span>`;
  $("verdicts").innerHTML = S.events.filter((e) => e.text.startsWith("camera") && e.t <= S.t).map((e) => { const ok = / OK - /.test(e.text); return `<div><span>${esc(e.text.replace(/^camera -BF1: /, ""))} at ${e.t.toFixed(1)} s</span><span class="${ok ? "okv" : "ng"}">${ok ? "OK" : "NG"}</span></div>`; }).join("") || `<div class="dim">no part checked yet</div>`;
  $("hud").innerHTML = `<span class="lamp g ${io("H_GREEN") ? "on" : ""}"></span><span class="lamp a ${io("H_AMBER") ? "on" : ""}"></span><span class="lamp r ${io("H_RED") ? "on" : ""}"></span>
    &nbsp;steel <b>${f.totes[0]}</b> · alu <b>${f.totes[1]}</b> · black <b>${f.totes[2]}</b> · reject <b>${f.bin}</b><br>air ${(f.pSup * 6).toFixed(1)} bar${io("K_BOWL") ? " · bowl running" : ""}${io("LC_CLEAR") ? "" : ` · <span style="color:#ff8a8a">light curtain</span>`}${io("DOOR_CLOSED") ? "" : ` · <span style="color:#ff8a8a">door open</span>`}`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => d.classList.toggle("past", +d.dataset.t > S.t));
  if (S.gx) { const x = S.gx.x0 + (S.t / S.gx.T) * (S.gx.W - S.gx.x0 - 10); S.gx.el.setAttribute("x1", x); S.gx.el.setAttribute("x2", x); }
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.playing && S.meta) { let t = S.t + dt * S.speed; if (t >= S.meta.duration) { t = S.meta.duration; S.playing = false; $("play").textContent = "Play"; } applyFrame(t); }
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
window.__demo = { S, applyFrame, loadRun, setPreset, select, GP, DL, camera, controls, frameAt };
init().catch((e) => { console.error(e); $("loading").textContent = "Failed to load: " + e.message; });
