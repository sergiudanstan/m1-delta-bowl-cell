// Builds assets/station.glb + assets/ports.json for the M1 + delta cell from the FabKit M1 machine model and FabKit
// catalogue parts and asset kits (assets/components, all CC BY 4.0, https://fabkit.dev).
// Usage: node tools/build_station.mjs <FabKit_M1_machine.glb>
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, weld, mergeDocuments, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import draco3d from "draco3dgltf";
import { writeFileSync, readFileSync } from "node:fs";
import { escPos, sepPos, SEP_YAW } from "../js/fixtures.js";
import { PLATE, M1, NEST, LANES, ASSY, BOWL, CAPTRACK, DELTA, FRAME, MANIFOLD, CAB2, CURTAIN, DOOR, PANEL, SHUTTLE, TOTES, binY, laneSlot, deg } from "../js/layout.js";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build_station.mjs <FabKit_M1_machine.glb>"); process.exit(2); }
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder,
  "draco3d.decoder": await draco3d.createDecoderModule() });
const doc = await io.read(src);
const zup = doc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
const inst = (n) => n.getName().replace(/\/.*$/, "");
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRot = (q, v) => { const p = qMul(qMul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const qAx = (ax, d) => { const h = d * deg / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const I = [0, 0, 0, 1];

// ---------------------------------------------------------------- 1. the FabKit M1 machine, kept whole and moved
const DROP = (s, i) => /^line_/.test(s) || /^part_\d/.test(i) || /^f\d$/.test(i) || ["plate", "table"].includes(i);
const isFastener = (s) => /^(F\d{3}_|N\d{3}_|tie_)/.test(s);
function aabb(n) {
  const mesh = n.getMesh(); if (!mesh) return null; const m = n.getMatrix(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const prim of mesh.listPrimitives()) { const a = prim.getAttribute("POSITION"), mn = a.getMin([]), mx = a.getMax([]);
    for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) { const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } } }
  return { lo, hi, vol: (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) };
}
const boxes = [];
for (const n of zup.listChildren()) { const s = n.getName(); if (isFastener(s) || s.startsWith("line_") || ["plate", "table"].includes(inst(n))) continue; const b = aabb(n); if (b) boxes.push({ inst: inst(n), ...b }); }
const owner = (n) => { const c = n.getTranslation(); let best = null; for (const b of boxes) if ([0, 1, 2].every((k) => c[k] >= b.lo[k] - 0.004 && c[k] <= b.hi[k] + 0.004) && (!best || b.vol < best.vol)) best = b; return best; };
// moving groups of the M1 (the page animates them): X carriage, Z slide, gripper jaws, turntable, gate flap, energy chain
const GX = new Set(["rail_x/carriage", "cplate", "cyl_x/rod", "fj_x", "drive_br", "cyl_z", "grip_ad", "gripper", "finger_l", "finger_r", "chain_br", "chain/moving_end",
  "b3_z_up", "b4_z_dn", "b5_g_part", "b6_g_open", "con_W03", "con_W04", "con_W05", "con_W06", "fit_T04_to", "fit_T05_to", "fit_T06_to", "fit_T07_to", "c6", "c8"]);
const GZ = new Set(["cyl_z/plate", "grip_ad", "gripper", "finger_l", "finger_r", "b5_g_part", "b6_g_open", "con_W05", "con_W06", "fit_T06_to", "fit_T07_to"]);
function groupOf(s, i) {
  if (s === "gripper/jaw_l" || i === "finger_l") return "gjl";
  if (s === "gripper/jaw_r" || i === "finger_r") return "gjr";
  if (GZ.has(s) || GZ.has(i)) return "gz";
  if (GX.has(s) || GX.has(i)) return "gx";
  if (s === "rot_n/table") return "rot";
  if (s === "rot_g/table") return "gate";
  if (/^chain\/link_/.test(s)) return "chain";
  if (s === "cab/door") return "door";
  return null;
}
const MOVE = { estop: [0.33, -0.194], buttons: [0.20, -0.194], con_W10: [0.33, -0.194], con_W11: [0.20, -0.194] };   // operator panel (and its connectors) moved
const PANEL_OF = { con_W10: "estop", con_W11: "buttons" };
const laneNodes = [], toteNodes = [];
const cloneNode = (n) => doc.createNode(n.getName()).setMesh(n.getMesh()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
let kept = 0;
for (const n of [...zup.listChildren()]) {
  const s = n.getName(); let i = inst(n), fOwner = null;
  if (isFastener(s)) { const o = owner(n); fOwner = o ? o.inst : null; i = fOwner; }
  if (!i || DROP(s, i)) { n.dispose(); continue; }
  if (i === "lane_in" || i === "b7_in" || s === "con_W07/base") laneNodes.push(n);   // copied for the three feed lanes
  if (i === "tote") { toteNodes.push(n); continue; }                                  // becomes the three shuttle bins
  let to = [M1.dx, M1.dy, 0];
  if (MOVE[i]) { const P = PANEL[PANEL_OF[i] || i]; to = [P[0] - MOVE[i][0], P[1] - MOVE[i][1], 0]; }
  n.setTranslation(add(n.getTranslation(), to));
  const g = isFastener(s) ? groupOf(fOwner, fOwner) : groupOf(s, i);
  if (g) n.setExtras({ ...n.getExtras(), group: g });
  kept++;
}
// three feed lanes: copies of the M1 lane with its end stop and part sensor, pick pad where the turntable was
for (const L of LANES) {
  const d = [L.x - NEST.xy[0], L.y - NEST.xy[1], 0];
  for (const n of laneNodes) { const c = cloneNode(n); c.setName(`lane${LANES.indexOf(L)}/${n.getName()}`); c.setTranslation(add(n.getTranslation(), d)); c.setExtras({}); zup.addChild(c); }
}
// three narrow bins on the tote shuttle, from the M1 Euro tote (scaled 0.85 x 0.44)
for (let k = 0; k < 3; k++) for (const n of toteNodes) {
  const c = cloneNode(n), t = n.getTranslation(), cx = -0.27, cy = -0.04;         // M1 tote centre
  const sx = TOTES.w[0] / 0.15, sy = TOTES.w[1] / 0.20;
  c.setTranslation([TOTES.drop[0] + (t[0] - cx) * sx, binY(k, 0) + (t[1] - cy) * sy, t[2]]); c.setScale([sx, sy, 1].map((v, j) => v * n.getScale()[j]));
  c.setName(`bin${k}/${n.getName()}`); c.setExtras({ group: "shuttle" }); zup.addChild(c);
}
for (const n of toteNodes) n.dispose();

// ---------------------------------------------------------------- 2. catalogue parts and asset kits
const COMP = new URL("../assets/components/", import.meta.url), PORTS = {}, placed = [];
async function part(name, file, pos, q = I, opts = {}) {
  const pdoc = await io.read(new URL(`${file}.glb`, COMP).pathname);
  let spec = {}; try { spec = JSON.parse(readFileSync(new URL(`${file}.json`, COMP), "utf8")); } catch { /* asset kits have no spec */ }
  const map = mergeDocuments(doc, pdoc), sc = opts.scale || [1, 1, 1];
  const pz = pdoc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
  const tops = pz ? pz.listChildren() : pdoc.getRoot().listScenes()[0].listChildren();
  const qk = pz ? q : qMul(q, qAx([1, 0, 0], 90));                       // asset kits are Y-up
  for (const pn of tops) {
    const n = map.get(pn), link = pz ? pn.getName() : "body";
    n.setTranslation(add(pos, qRot(qk, pn.getTranslation().map((v, k) => v * (pz ? sc[k] : 1))))); n.setRotation(qMul(qk, pn.getRotation())); if (opts.scale) n.setScale(pz ? sc : [sc[0], sc[2], sc[1]]);
    const joint = (spec.joints || []).find((j) => j.child === link);
    n.setName(`${name}/${link}`);
    n.setExtras({ comp: file, link, ...(opts.group ? { group: opts.group } : {}), ...(joint ? { axis: qRot(q, joint.axis), lim: joint.limits } : {}) });
    zup.addChild(n);
  }
  for (const pt of spec.ports || []) if (["pneumatic", "signal"].includes(pt.kind)) {
    const pp = pt.position_m || pt.frame?.origin_m; if (!pp) continue;
    PORTS[`${name}.${pt.name}`] = { p: add(pos, qRot(q, [pp[0] * sc[0], pp[1] * sc[1], pp[2] * sc[2]])).map((v) => +v.toFixed(5)), ...(opts.group ? { group: opts.group } : {}) };
  }
  if (pz) map.get(pz).dispose();
  for (const sc0 of pdoc.getRoot().listScenes()) map.get(sc0)?.dispose();
  placed.push(name);
}
const down = qAx([1, 0, 0], 180), pushX = qAx([0, 1, 0], -90), toY = qAx([0, 0, 1], 90);

// tote shuttle under the plate: rail along y, two ISO 15552 32x100 in tandem pushing +y (B rides on A's rod)
await part("shRail", "profile_rail_guide_15_L480", [SHUTTLE.x, SHUTTLE.y0, SHUTTLE.railZ], toY);
await part("shA", "cylinder_iso15552_32_S100", [SHUTTLE.cylX, SHUTTLE.cylRearY, SHUTTLE.cylZ], toY);
await part("shB", "cylinder_iso15552_32_S100", [SHUTTLE.cylX, SHUTTLE.cylRearY + SHUTTLE.rodRet, SHUTTLE.cylZ], toY, { group: "shB" });
// lane escapements: guided 16x25 pointing down over slot 1 of every lane (hold-down pin)
for (let i = 0; i < LANES.length; i++) await part(`esc${i}`, "guided_cylinder_v2_16_S25", escPos(i), I);
// cap separator over the second cap in the chute, assembly clamp pushing +x into the V-block
await part("sep", "guided_cylinder_v2_16_S25", sepPos(), qMul(qAx([0, 0, 1], SEP_YAW / deg), pushX));
await part("clamp", "guided_cylinder_v2_16_S25", [ASSY.x - 0.020 - 0.069 - 0.004, ASSY.y, ASSY.top + 0.0125], pushX);
// delta gripper (tool frame: platform joint plane = origin, z down): adapter 20 mm, gripper 20, V-groove fingers
const yaw90 = qAx([0, 0, 1], 90);                                       // jaws close along world y
await part("gD", "parallel_gripper_v2_20", [0, 0, -0.030], qMul(yaw90, down), { group: "toolD" });
for (const s of [-1, 1]) await part(`gDf${s > 0 ? "R" : "L"}`, "gripper_finger_v2_20-v_groove", [0, s * 0.0145, -0.030 - 0.082], qMul(yaw90, qMul(down, qAx([0, 0, 1], s > 0 ? 180 : 0))), { group: s < 0 ? "toolD_jl" : "toolD_jr" });
// delta parallelogram links (one template; the page places three copies)
await part("dlink", "kit_delta_arm_link_large", [0, 0, -2], I);
// vibratory bowl feeder and its outlet chute (FabKit kits)
await part("bowl", "kit_vibratory_bowl_feeder_small", [BOWL.x, BOWL.y, 0], qAx([0, 0, 1], BOWL.yaw ?? 0));
{
  const [a, b] = [CAPTRACK.start, CAPTRACK.end], len = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(a[1] - b[1], a[0] - b[0]) / deg + 180;   // the kit chute is high at its -x end
  await part("capChute", "kit_reject_chute_small", [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0], qAx([0, 0, 1], yaw), { scale: [len / 0.36, 0.55, (a[2] + 0.01) / 0.369] });
}
// delta frame: 40x40 posts on the table legs, 40x80 beams along y, 40x40 cross beams along x
for (const x of FRAME.x) for (const y of FRAME.y) await part(`fpost${x > 0 ? "R" : "L"}${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [x, y, 0], I, { scale: [1, 1, FRAME.zBeam[0]] });
for (const x of FRAME.x) await part(`fbeam${x > 0 ? "R" : "L"}`, "profile_slot8_v2_40x80_L1000", [x, FRAME.y[0] - 0.02, (FRAME.zBeam[0] + FRAME.zBeam[1]) / 2], qAx([1, 0, 0], -90), { scale: [1, 1, FRAME.y[1] - FRAME.y[0] + 0.04] });
for (const y of FRAME.cross) await part(`fcross${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [FRAME.x[0] + 0.02, y, FRAME.zBeam[0] + 0.02], qAx([0, 1, 0], 90), { scale: [1, 1, FRAME.x[1] - FRAME.x[0] - 0.04] });
// valve manifold for the new valves (8 stations): 3 escapements, separator, clamp, shuttle A, shuttle B, delta gripper (bistable)
const VT = ["18-S", "18-S", "18-S", "18-S", "18-S", "18-S", "18-S", "18-D"];
await part("mvB", "valve_manifold_iso15407_v2_18_S8", [MANIFOLD[0], MANIFOLD[1], 0.006], qAx([0, 0, 1], 180));
for (let k = 0; k < 8; k++) await part(`qm${k + 7}`, `valve_52_iso15407_v2_${VT[k]}`, [MANIFOLD[0] + 0.0665 - 0.019 * k, MANIFOLD[1], 0.042], qAx([0, 0, 1], 180));
await part("silB", "silencer_v2_G1-8", [MANIFOLD[0] + 0.10, MANIFOLD[1] + 0.013, 0.014], qAx([0, 0, 1], -90));
// feeder cabinet +UC2 with the remote I/O, the bowl contactor and its breaker
await part("cab2", "enclosure_v2_300x300x150", [CAB2.x, CAB2.y, 0], I);
await part("kf2", "plc_compact_v2_16DI-16DO-8DI", [CAB2.x - 0.04, CAB2.y + 0.045, 0.15], I);
await part("qa1", "contactor_v2_9A-24VDC", [CAB2.x + 0.07, CAB2.y + 0.045, 0.15], I);
await part("fc2", "mcb_v2_C6", [CAB2.x + 0.11, CAB2.y + 0.045, 0.15], I);
// light curtain in front of the totes, refill door with guard locking on the right side
await part("lcTX", "safety_light_curtain_v2_TX-450", [CURTAIN.x0, CURTAIN.y, 0], qAx([0, 0, 1], -90));
await part("lcRX", "safety_light_curtain_v2_RX-450", [CURTAIN.x1, CURTAIN.y, 0], qAx([0, 0, 1], 90));
await part("guard", "kit_polycarbonate_guard_panel_hinged_small", [DOOR.x, (DOOR.y0 + DOOR.y1) / 2, 0], qAx([0, 0, 1], 90));
await part("lock", "interlock_switch_v2_T2-M12", [DOOR.x - 0.03, DOOR.y1 + 0.02, 0.40], qAx([0, 0, 1], 90));
// table frame: slot-8 40x40 legs and rails
const L = PLATE.legH, hx = PLATE.w / 2 - 0.02, hy = PLATE.d / 2 - 0.02; let t = 0;
for (const x of [-hx, hx]) for (const y of [-hy, hy]) await part(`leg${t++}`, "profile_slot8_v2_40x40_L1000", [x, y, -PLATE.t - L], I, { scale: [1, 1, L] });
for (const [i, z] of [-0.02 - PLATE.t, -0.75].entries()) {
  for (const y of [-hy, hy]) await part(`railX${i}${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [-hx + 0.02, y, z], qAx([0, 1, 0], 90), { scale: [1, 1, 2 * hx - 0.04] });
  for (const x of [-hx, hx]) await part(`railY${i}${x > 0 ? "r" : "l"}`, "profile_slot8_v2_40x40_L1000", [x, -hy + 0.02, z], qAx([1, 0, 0], -90), { scale: [1, 1, 2 * hy - 0.04] });
}

// ---------------------------------------------------------------- 3. compress and write
for (const e of doc.getRoot().listExtensionsUsed()) if (/draco/i.test(e.extensionName)) e.dispose();
await doc.transform(unpartition(), prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
writeFileSync(new URL("../assets/station.glb", import.meta.url), await io.writeBinary(doc));
writeFileSync(new URL("../assets/ports.json", import.meta.url), JSON.stringify(PORTS) + "\n");
console.log(`station.glb: ${kept} FabKit M1 nodes kept, ${placed.length} catalogue / kit instances`);
