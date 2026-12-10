// Tests of the M1 + delta cell simulation. Usage: node tests/run.mjs [--perturb]
// --perturb makes the PLC open the gate for every part, ignoring the camera verdict; the fail-safe check must then fail (exit 1).
import { simulate, TARGETS } from "../js/sim.js";
import { ik, fk, withinLimits, platformOf } from "../js/kin.js";
import { clearance } from "../js/clearance.js";
import { TYPES, DELTA, ASSY, NEST, LANES, GANTRY } from "../js/layout.js";
import { RUNS, IO_NAMES } from "../js/data.js";

const perturb = process.argv.includes("--perturb");
let fails = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const IOI = Object.fromEntries(IO_NAMES.map((k, i) => [k, i]));
const io = (f, k) => f.io[IOI[k]] === "1";

// kinematics: every target reachable within the joint limits, IK -> FK round trip
for (const [key, p] of Object.entries(TARGETS)) {
  const pl = platformOf(p), q = ik(pl), back = q && fk(q);
  ok(q && withinLimits(q) && Math.hypot(...back.map((v, i) => v - pl[i])) < 1e-9, `delta: IK/FK round trip < 1e-6 mm and joint limits at ${key}`);
}

const ids = RUNS.map((r) => r.id);
const runs = Object.fromEntries(ids.map((id) => [id, simulate(id, { perturb })]));
for (const [id, r] of Object.entries(runs)) {
  const bad = r.frames.find((f) => !withinLimits(f.q, 1e-6) || !ik(f.p));
  ok(!bad, `${id}: every frame reachable and within the delta's joint limits${bad ? ` (t = ${bad.t})` : ""}`);
  let worst = { mm: Infinity };
  r.frames.forEach((f, i) => { if (i % 3) return; const c = clearance(f.p, f.q, f.act, f.held); if (c.mm < worst.mm) worst = { ...c, t: f.t }; });
  ok(worst.mm >= 10, `${id}: minimum clearance ${worst.mm.toFixed(1)} mm >= 10 mm, delta vs station, frame and moving M1 gantry (${worst.where}, t = ${worst.t})`);
  // fail-safe sorting: a tote only gets good parts of its own type, the reject bin only defective ones
  const H = r.meta.housings, inTote = (k) => H.filter((h) => h.dest === `tote${k}`), rej = H.filter((h) => h.dest === "bin");
  ok([0, 1, 2].every((k) => inTote(k).every((h) => h.type === TYPES[k] && h.bore && h.cap === "seated")), `${id}: fail-safe, every tote holds only good parts of its own type (${[0, 1, 2].map((k) => inTote(k).length).join("/")})`);
  ok(rej.every((h) => !h.bore || h.cap !== "seated"), `${id}: every part in the reject bin really has a defect (${rej.length})`);
  // one cap per good part, and no cap on two parts
  const capped = H.filter((h) => h.cap !== null);
  ok(H.filter((h) => /^tote/.test(h.dest || "")).every((h) => h.cap === "seated") && new Set(capped.map((h) => h.id)).size === capped.length, `${id}: every part in a tote carries exactly one seated cap`);
  // bowl: off within 20 ms of TRACK_FULL, never on with a full queue for longer
  let full = 0, worstFull = 0; for (const f of r.frames) { full = io(f, "K_BOWL") && io(f, "TRACK_FULL") ? full + 1 : 0; worstFull = Math.max(worstFull, full); }
  ok(worstFull <= 2, `${id}: bowl drive off within 20 ms of TRACK_FULL (hysteresis band respected)`);
  // guard locking: never released while the delta moves; the door only opens when unlocked
  const unlockedMoving = r.frames.find((f) => !io(f, "DOOR_LOCKED") && f.moving), openLocked = r.frames.find((f) => !io(f, "DOOR_CLOSED") && io(f, "DOOR_LOCKED"));
  ok(!unlockedMoving && !openLocked, `${id}: guard locking released only with the delta stopped, door opens only unlocked`);
  // tote shuttle: never moves while a part falls through the gate (positions are whole totes when the gate is open)
  const shMove = r.frames.find((f, i) => i && f.act.gate > 0.6 && Math.abs(f.act.shA + f.act.shB - (r.frames[i - 1].act.shA + r.frames[i - 1].act.shB)) > 1e-6);
  ok(!shMove, `${id}: tote shuttle stands still while the gate is open${shMove ? ` (t = ${shMove.t})` : ""}`);
  // assembly nest: the delta only snaps a cap on a clamped housing
  const capUnclamped = r.events.find((e) => /cap snapped onto/.test(e.text) && !(() => { const f = r.frames[Math.round(e.t / 0.01)]; return f && io(f, "CLAMPED"); })());
  ok(!capUnclamped, `${id}: caps are only snapped onto a clamped housing`);
  // the delta never enters the M1 nest / gantry zone
  const inNest = r.frames.find((f) => Math.hypot(f.p[0] - NEST.xy[0], f.p[1] - NEST.xy[1]) < 0.20);
  ok(!inNest, `${id}: the delta stays out of the M1 nest and gantry zone`);
}
const N = runs.normal.meta;
ok(N.completed && N.totes.join() === "3,3,3" && N.reject === 0, `normal: 9 parts, totes ${N.totes.join("/")}, reject ${N.reject}`);
ok(N.cycleTime > 2.5 && N.cycleTime < 5, `normal: cycle time ${N.cycleTime} s per part`);
const De = runs.defect;
ok(De.meta.totes.join() === "2,3,3" && De.meta.reject === 1 && De.events.some((e) => /camera -BF1: part 4 NG - no centre bore/.test(e.text)), `defect: part 4 (no bore) rejected by the camera, totes ${De.meta.totes.join("/")}, reject ${De.meta.reject}`);
const Wr = runs.wrong;
ok(Wr.meta.totes.join() === "2,3,4" && Wr.events.some((e) => /is black but came from the steel lane/.test(e.text)), `wrong: the black part from the steel lane is sorted by the camera to the black tote (${Wr.meta.totes.join("/")}) and the mismatch is logged`);
const Em = runs.empty;
ok(Em.meta.completed && Em.meta.totes.join() === "3,2,4" && Em.events.some((e) => /alu lane empty, refill \(amber\)/.test(e.text)) && Em.events.some((e) => /dispatching black instead/.test(e.text)), `empty: amber refill request, the dispatcher skips aluminium, totes ${Em.meta.totes.join("/")}`);
const Ej = runs.escjam.meta;
ok(/E2\.rel/.test(Ej.hold || "") && !Ej.completed && runs.escjam.frames.at(-1).io[IOI.H_RED] === "1", `escjam: black escapement timeout, red lamp, cell stops (${Ej.hold}, ${Ej.parts} parts done)`);
const St = runs.starve;
const lastSt = St.frames.at(-1);
ok(!St.meta.completed && St.meta.parts === 5 && St.events.some((e) => /refill the bowl \(amber\)/.test(e.text)) && io(lastSt, "CLAMPED") && St.meta.housings.filter((h) => h.state === "assy").length === 1, `starve: 5 parts, bowl refill request, the 6th housing waits clamped in the assembly nest`);
const Cd = runs.capdrop;
ok(Cd.meta.completed && Cd.meta.reject === 1 && Cd.events.filter((e) => /cap lost on the way/.test(e.text)).length === 3 && Cd.events.some((e) => /part 6 NG - cap missing/.test(e.text)) && Cd.events.some((e) => /part 3 OK/.test(e.text)), `capdrop: part 3 recovers after one loss, part 6 gives up after two and is rejected for the missing cap`);
const Do = runs.door;
const req = Do.events.find((e) => /door request -SF3/.test(e.text)).t, unl = Do.events.find((e) => /guard locking released: DOOR_LOCKED off/.test(e.text)).t;
ok(Do.meta.completed && Do.meta.totes.join() === "3,3,3" && unl > req && Do.events.some((e) => /lanes topped up/.test(e.text)), `door: request at ${req} s, lock released at ${unl} s after the delta stopped, lanes topped up, run completes`);
const Cu = runs.curtain;
const iStop = Cu.events.find((e) => /LC_CLEAR off/.test(e.text)).t;
const fs = Cu.frames.filter((f) => f.t > iStop + 0.1 && f.t < iStop + 1.1);
ok(fs.length > 50 && fs.every((f) => f.p.every((v, j) => Math.abs(v - fs[0].p[j]) < 1e-6) && ["gx", "gz", "shA", "shB", "gate"].every((k) => Math.abs(f.act[k] - fs[0].act[k]) < 1e-6)), "curtain: delta, gantry, shuttle and gate stand still while the light curtain is broken");
ok(Cu.meta.completed && Cu.meta.totes.join() === "3,3,3", `curtain: resumes after RESET and finishes, totes ${Cu.meta.totes.join("/")}`);

console.log(`\n${n - fails}/${n} checks passed${perturb ? " (perturbed: camera verdict ignored)" : ""}`);
process.exit(fails ? 1 : 0);
