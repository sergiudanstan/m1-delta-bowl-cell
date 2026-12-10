// Coarse clearance model of the delta: upper arms, the two rods of every parallelogram, platform, gripper and
// held part, against boxes around the station (M1 portal and moving gantry, frame, feeders, cabinets).
import { DELTA, FRAME, m1, LANES, laneSlot, ASSY, BOWL, CAPTRACK, MANIFOLD, CAB2, INFEED, TOP, DOOR, NEST, GANTRY } from "./layout.js";
import { arms } from "./kin.js";
import { ESC_TOP, SEP_BOX } from "./fixtures.js";

const bx = (name, lo, hi, low = false) => ({ name, lo, hi, low });
const m1box = (name, lo, hi) => bx(name, m1(lo[0], lo[1], lo[2]), m1(hi[0], hi[1], hi[2]));
// low = a fixture the gripper works at (pick / place points): only the arms and rods are checked against it
export const OBSTACLES = [
  m1box("M1 portal beam", [-0.434, 0.08, 0.40], [0.434, 0.16, 0.44]), m1box("M1 X cylinder", [0.018, 0.097, 0.44], [0.393, 0.155, 0.51]),
  m1box("M1 post right", [0.34, 0.08, 0], [0.38, 0.12, 0.40]), m1box("M1 post left", [-0.38, 0.08, 0], [-0.34, 0.12, 0.40]),
  m1box("M1 X rail", [-0.32, 0.056, 0.40], [0.32, 0.08, 0.44]), m1box("M1 stack light", [-0.408, 0.112, 0.44], [-0.352, 0.18, 0.645]),
  m1box("M1 valve terminal", [-0.336, 0.16, 0.36], [-0.178, 0.25, 0.456]), m1box("M1 cabinet", [-0.144, 0.112, 0], [0.338, 0.269, 0.25]),
  m1box("M1 camera frame", [-0.34, -0.102, 0.44], [-0.24, 0.139, 0.577]), m1box("M1 camera", [-0.07, -0.078, 0.248], [-0.03, -0.011, 0.315]),
  m1box("M1 camera post", [-0.26, -0.102, 0.272], [-0.018, -0.042, 0.545]),
  ...FRAME.x.flatMap((x) => FRAME.y.map((y) => bx(`frame post ${x > 0 ? "R" : "L"}${y > 0 ? "b" : "f"}`, [x - 0.02, y - 0.02, 0], [x + 0.02, y + 0.02, FRAME.zBeam[0]]))),
  ...FRAME.x.map((x) => bx(`frame beam ${x > 0 ? "R" : "L"}`, [x - 0.02, FRAME.y[0] - 0.02, FRAME.zBeam[0]], [x + 0.02, FRAME.y[1] + 0.02, FRAME.zBeam[1]])),
  ...FRAME.cross.map((y) => bx(`cross beam ${y > 0 ? "b" : "f"}`, [FRAME.x[0], y - 0.02, FRAME.zBeam[0]], [FRAME.x[1], y + 0.02, FRAME.zBeam[0] + 0.04])),
  ...LANES.flatMap((L, i) => [bx(`lane ${i}`, [L.x - 0.097, L.y - 0.035, 0], [L.x + 0.271, L.y + 0.035, 0.065], true),
    bx(`escapement ${i}`, [laneSlot(L, 2)[0] - 0.026, L.y - 0.03, 0.085], [laneSlot(L, 2)[0] + 0.026, L.y + 0.03, ESC_TOP])]),
  bx("assembly nest", [ASSY.x - 0.03, ASSY.y - 0.03, 0], [ASSY.x + 0.03, ASSY.y + 0.03, ASSY.top], true),
  bx("assembly clamp body", [ASSY.x - 0.135, ASSY.y - 0.026, 0], [ASSY.x - 0.050, ASSY.y + 0.026, ASSY.top + 0.0125 + 0.025]),
  bx("assembly clamp plate", [ASSY.x - 0.050, ASSY.y - 0.026, 0], [ASSY.x - 0.024, ASSY.y + 0.026, ASSY.top + 0.0125 + 0.025], true),
  bx("bowl feeder", [BOWL.x - 0.128, BOWL.y - 0.128, 0], [BOWL.x + 0.128, BOWL.y + 0.128, BOWL.rim]),
  ...[0, 1, 2, 3].map((k) => { const s0 = k / 4, s1 = (k + 1) / 4, P = (s) => CAPTRACK.end.map((v, j) => v + (CAPTRACK.start[j] - v) * s), a = P(s0), b = P(s1);
    return bx(`cap chute ${k + 1}`, [Math.min(a[0], b[0]) - 0.04, Math.min(a[1], b[1]) - 0.04, 0], [Math.max(a[0], b[0]) + 0.04, Math.max(a[1], b[1]) + 0.04, b[2] + 0.012], true); }),
  bx("cap separator", ...SEP_BOX),
  bx("infeed extension", [INFEED.ext[0], NEST.xy[1] - 0.035, 0], [INFEED.slots[TOP][0] + 0.03, NEST.xy[1] + 0.035, INFEED.slots[TOP][2]], true),
  bx("valve manifold", [MANIFOLD[0] - 0.11, MANIFOLD[1] - 0.06, 0], [MANIFOLD[0] + 0.13, MANIFOLD[1] + 0.06, 0.10]),
  bx("feeder cabinet", [CAB2.x - 0.15, CAB2.y - 0.075, 0], [CAB2.x + 0.15, CAB2.y + 0.075, 0.30]),
  bx("refill door panel", [DOOR.x - 0.015, (DOOR.y0 + DOOR.y1) / 2 - 0.265, 0.08], [DOOR.x + 0.09, (DOOR.y0 + DOOR.y1) / 2 + 0.16, 0.69]),
  bx("refill door post", [DOOR.x - 0.09, (DOOR.y0 + DOOR.y1) / 2 + 0.10, 0], [DOOR.x + 0.075, (DOOR.y0 + DOOR.y1) / 2 + 0.27, 0.75]),
];
// the moving M1 Z column and gripper (from the X / Z actuator states)
export function gantryBox(act) {
  const x = NEST.xy[0] - GANTRY.xStroke * act.gx, zTip = 0.142 - GANTRY.zStroke * act.gz;
  return bx("M1 Z column / gripper", [x - 0.045, NEST.xy[1] - 0.035, zTip - 0.02], [x + 0.045, NEST.xy[1] + 0.13, 0.51]);
}
const boxBox = (a0, a1, b0, b1) => Math.hypot(...[0, 1, 2].map((k) => Math.max(0, b0[k] - a1[k], a0[k] - b1[k])));
function segBox(a, b, lo, hi) {
  let best = Infinity;
  for (let i = 0; i <= 20; i++) { const s = i / 20, p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * s); best = Math.min(best, Math.hypot(...p.map((v, k) => Math.max(lo[k] - v, 0, v - hi[k])))); }
  return best;
}
// capsules of the delta at platform position p, joint angles q; held = null | "housing" | "cap" (with the housing below)
export function capsules(p, q, held = null) {
  const out = [], hw = DELTA.rodGap / 2;
  for (const [i, a] of arms(p, q).entries()) {
    out.push({ name: `arm ${i + 1} upper arm`, a: a.sh, b: a.el, r: 0.028 });
    const w = [-a.u[1], a.u[0], 0];
    for (const s of [-1, 1]) out.push({ name: `arm ${i + 1} rod`, a: a.el.map((v, k) => v + s * hw * w[k]), b: a.wr.map((v, k) => v + s * hw * w[k]), r: 0.010 });
  }
  const z = p[2];
  out.push({ name: "platform", box: [[p[0] - DELTA.re - 0.02, p[1] - DELTA.re - 0.02, z - 0.03], [p[0] + DELTA.re + 0.02, p[1] + DELTA.re + 0.02, z + 0.012]] });
  out.push({ name: "gripper", box: [[p[0] - 0.019, p[1] - 0.037, z - 0.112], [p[0] + 0.019, p[1] + 0.037, z - 0.03]], tool: true });
  out.push({ name: "fingers", box: [[p[0] - 0.008, p[1] - 0.031, z - DELTA.tool - 0.009], [p[0] + 0.008, p[1] + 0.031, z - 0.112]], tool: true });
  if (held) out.push({ name: `held ${held}`, box: [[p[0] - 0.021, p[1] - 0.021, z - DELTA.tool - 0.017], [p[0] + 0.021, p[1] + 0.021, z - DELTA.tool + 0.017]], tool: true });
  return out;
}
export function clearance(p, q, act, held = null, obstacles = OBSTACLES) {
  let best = { mm: Infinity, where: "" };
  const obs = act ? [...obstacles, gantryBox(act)] : obstacles;
  for (const c of capsules(p, q, held)) for (const o of obs) {
    if (o.low && c.tool) continue;
    const d = (c.box ? boxBox(c.box[0], c.box[1], o.lo, o.hi) : segBox(c.a, c.b, o.lo, o.hi) - c.r) * 1000;
    if (d < best.mm) best = { mm: d, where: `${c.name} - ${o.name}` };
  }
  return best;
}
