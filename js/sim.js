// Deterministic simulator of the M1 + delta cell: the FabKit M1 PLC sequence, side sequences (lane escapements,
// cap separator, bowl hysteresis, job dispatcher, door lock), the delta program, a generic valve / cylinder model,
// the camera and every part. Runs in the browser and in Node (tests). Frames every 10 ms plus an event log.
import { TYPES, HOUSING, CAP, PART_H, NEST, INFEED, TOP, GANTRY, CHUTE, TOTES, BIN, SHUTTLE, binY, LANES, laneSlot, ASSY, BOWL, CAPTRACK, DELTA } from "./layout.js";
import { ik, platformOf, tcpOf, pathMove, jumpPath } from "./kin.js";
import { RUNS, ORDER, LN, IO_NAMES, STEP_INDEX, VALVES, ACTUATORS, TUBES } from "./data.js";

export const DT = 0.001, FRAME_DT = 0.01;
const G = 9.81, lerp = (a, b, s) => a + (b - a) * s, deg = Math.PI / 180;

// ---------------------------------------------------------------- geometry helpers
// cap chute slots: slot 0 = flat pick pad at the end stop, then up the chute
const CHUTE_DIR = (() => { const [a, b] = [CAPTRACK.end, CAPTRACK.start]; const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return { L, u: b.map((v, j) => (v - a[j]) / L), slope: Math.asin((b[2] - a[2]) / L), yaw: Math.atan2(b[1] - a[1], b[0] - a[0]) }; })();
export const capSlot = (k) => { if (k === 0) return [...CAPTRACK.end, 0]; const s = 0.020 + 0.042 * k; return [...CAPTRACK.end.map((v, j) => v + CHUTE_DIR.u[j] * s), CHUTE_DIR.slope]; };
// M1 gripper fingertip centre (cell frame) from the X / Z actuator states
export const gantryTip = (A) => [NEST.xy[0] - GANTRY.xStroke * A.gx, NEST.xy[1], 0.142 - GANTRY.zStroke * A.gz];
// delta targets: grip point (TCP) positions
export const TARGETS = (() => {
  const t = {};
  LANES.forEach((L, i) => { t[`lane${i}`] = [L.x, L.y, 0.042 + HOUSING.h / 2]; });
  t.assy = [ASSY.x, ASSY.y, ASSY.top + HOUSING.h / 2];
  t.cap = [CAPTRACK.end[0], CAPTRACK.end[1], CAPTRACK.end[2] + CAP.h / 2 + 0.0005];
  t.assyCap = [ASSY.x, ASSY.y, ASSY.top + HOUSING.h + CAP.proud + CAP.h / 2];
  t.assyPart = [ASSY.x, ASSY.y, ASSY.top + PART_H / 2];
  const top = INFEED.slots[TOP]; t.infeed = [top[0], top[1], top[2] + PART_H / 2];
  t.wait = [ASSY.x + 0.06, ASSY.y + 0.06, DELTA.zSafe];
  return t;
})();

export function simulate(runId = "normal", opts = {}) {
  const run = RUNS.find((r) => r.id === runId) || RUNS[0], F = run.fault || {};
  const N = opts.parts ?? ORDER.length;
  const io = Object.fromEntries(IO_NAMES.map((n) => [n, false]));
  io.ESTOP_OK = true; io.LC_CLEAR = true; io.DOOR_CLOSED = true; io.DOOR_LOCKED = true;
  const events = [], frames = [];
  let t = 0, hold = null;
  const log = (text, kind = "") => events.push({ t: +t.toFixed(3), text, kind });
  const no = (h) => h.job ?? `h${h.id + 1}`;              // part number = job order

  // ------------------------------------------------------------ parts
  const H = [], C = [];
  const counts = F.counts || LANES.map((L) => L.n);
  const addHousing = (lane, slot) => {
    const k = H.filter((h) => h.lane === lane).length;
    const type = F.wrong && F.wrong.lane === lane && F.wrong.k === k ? F.wrong.as : TYPES[lane];
    const h = { id: H.length, lane, k, type, bore: true, cap: null, state: "lane", slot, pose: [...laneSlot(LANES[lane], slot).slice(0, 3), 0, laneSlot(LANES[lane], slot)[3]] };
    H.push(h); return h;
  };
  LANES.forEach((L, i) => { for (let s = 0; s < counts[i]; s++) addHousing(i, s); });
  let jobs = 0;                                                      // jobs dispatched; housing bore defects by job index
  const capsTotal = F.caps ?? 19, capsInChute = Math.min(5, capsTotal);
  for (let k = 0; k < capsTotal; k++) C.push({ id: k, state: k < capsInChute ? "chute" : "bowl", slot: k < capsInChute ? k : -1, pose: k < capsInChute ? capPose(k) : [BOWL.x, BOWL.y, -1, 0, 0] });
  function capPose(k) { const s = capSlot(k); return [s[0], s[1], s[2], CHUTE_DIR.yaw, -s[3]]; }
  const toteN = [0, 0, 0]; let binN = 0;

  // ------------------------------------------------------------ pneumatics
  const pn = { pSup: 0, spool: {}, pend: {}, p: {}, toP: {}, closed: {} };
  for (const v of VALVES) pn.spool[v.id] = v.type === "D" ? "b" : "a";
  for (const k of TUBES) { pn.p[k] = 0; pn.toP[k] = false; }
  const A = Object.fromEntries(Object.keys(ACTUATORS).map((k) => [k, 0]));
  A.g = 0; A.gD = 0;                                                  // jaws open (0 = open, 1 = closed)
  let camPending = null, camFlashUntil = -1;

  // ------------------------------------------------------------ delta robot
  const R = { p: platformOf(TARGETS.wait), path: null, tm: 0, rate: 1, line: -1, disp: "", err: null, prog: null, held: null, started: false, moving: false };
  const tcp = () => tcpOf(R.p);
  function* move(key, label) {
    while (io.D_HOLD) { R.disp = "delta: stopped (D_HOLD)"; yield; }
    const to = platformOf(TARGETS[key]), pts = jumpPath(R.p, to, DELTA.zSafe + DELTA.tool);
    for (const p of pts) if (!ik(p)) throw new Error(`delta: ${key} path point out of reach`);
    R.path = pathMove(pts); R.tm = 0; R.disp = label; R.moving = true; R.key = key;
    while (R.tm < R.path.T) yield;
    R.p = R.path.end.slice(); R.path = null; R.moving = false;
  }
  function* moveZ(dz, T, label) {                                    // short straight move (cap seating)
    const a = R.p.slice(), b = [a[0], a[1], a[2] + dz]; R.path = { T, at: (s) => a.map((v, j) => v + (b[j] - v) * Math.min(1, s / T)), end: b }; R.tm = 0; R.disp = label; R.moving = true;
    while (R.tm < T) yield; R.p = b; R.path = null; R.moving = false;
  }
  function* waitIn(name, timeout = Infinity, want = true) { let w = 0; while (io[name] !== want) { if (w >= timeout) return false; w += DT; yield; } return true; }
  function error(code, text) { R.err = { code, text }; R.prog = null; io.D_ERROR = true; log(`delta: error ${code} - ${text}`, "fault"); }
  function* grip(code) { io.D_OPEN = false; io.D_CLOSE = true; if (!(yield* waitIn("D_GPART", 0.5))) { if (code) error(code, "nothing between the jaws"); return false; } return true; }
  function* release() { io.D_CLOSE = false; io.D_OPEN = true; yield* waitIn("D_GOPEN", 0.5); }
  function* program() {
    R.line = LN.init; log("delta: program delta_main started"); io.D_OPEN = true; yield;
    for (;;) {
      R.line = LN.wjob; io.D_READY = true; R.disp = "delta: waiting for D_JOB"; yield* waitIn("D_JOB"); io.D_READY = false;
      const type = (io.D_T1 ? 2 : 0) + (io.D_T0 ? 1 : 0) - 1, job = jobs - 1;
      R.line = LN.jlane; yield* move(`lane${type}`, `delta: housing from the ${TYPES[type]} lane (part ${job + 1})`);
      R.line = LN.ghouse; if (!(yield* grip(9101))) return;
      R.line = LN.jassy; yield* move("assy", "delta: housing into the assembly nest"); yield* release(); io.D_HOUSING_IN = true;
      R.line = LN.wclamp; yield* move("wait", "delta: clear of the nest, waiting for D_CLAMPED"); yield* waitIn("D_CLAMPED"); io.D_HOUSING_IN = false;
      let tries = 0, seated = false;
      while (!seated && tries < 2) {
        R.line = LN.wcap; R.disp = "delta: waiting for a cap (D_CAP_OK)"; yield* waitIn("D_CAP_OK");
        yield* move("cap", "delta: cap from the bowl's chute"); if (!(yield* grip(9102))) return;
        R.line = LN.jcap; yield* move("assyCap", "delta: cap 2 mm proud over the housing");
        R.line = LN.chk;
        if (!io.D_GPART) { tries++; log(`delta: cap lost on the way (D_GPART off), loss ${tries} of 2`, "fault"); yield* release(); continue; }
        R.line = LN.seat; yield* moveZ(-CAP.proud, 0.10, "delta: snap the cap on (force-limited)");
        seated = true; R.line = LN.until;
      }
      if (!seated) log(`delta: part ${job + 1} goes on without a cap`, "fault");
      R.line = LN.rcap; yield* release(); yield* move("wait", "delta: cap done"); io.D_CAP_DONE = true; yield* waitIn("D_CLAMPED", Infinity, false); io.D_CAP_DONE = false;
      R.line = LN.gpart; yield* move("assyPart", "delta: take the assembled part"); if (!(yield* grip(9103))) return;
      R.line = LN.wout; R.disp = "delta: waiting for D_OUT_OK (infeed top free)"; yield* waitIn("D_OUT_OK");
      yield* move("infeed", "delta: part onto the M1 infeed"); yield* release();
      R.line = LN.done; yield* move("wait", "delta: back to the wait point"); io.D_DONE = true;
      for (let k = 0; k < 100; k++) yield; io.D_DONE = false;
    }
  }

  // ------------------------------------------------------------ PLC: M1 sequence (S0-S17) and side sequences
  const P = { M: "S0", MIn: 0, MEnt: false, ok: false, type: null, done: 0, cycleT: [], startAt: 0.4, resetAt: null, lastOpen: -9, emptyLane: [false, false, false], bowlRunSince: null, lastCapIn: 0 };
  const SIDE = ["E0", "E1", "E2", "SEP", "J", "DOOR"];
  for (const k of SIDE) { P[k] = "idle"; P[k + "In"] = 0; P[k + "Ent"] = false; }
  P.J = "J0"; P.DOOR = "closed";
  const ready = () => !hold && io.LC_CLEAR && !P.lcWait;
  const MS = {
    S0: { enter: () => { io.Y_AIR = true; io.Y_OPEN = true; io.H_AMBER = true; }, wait: () => io.AIR_OK && io.G_OPEN, timeout: 2.0, next: "S1" },
    S1: { enter: () => { io.Y_OPEN = false; }, wait: () => io.X_RET && io.Z_UP && io.G_OPEN && io.ROT_0 && !io.GATE_OPEN, timeout: 3.0, next: "S2" },
    S2: { wait: () => io.START, next: () => { io.H_AMBER = false; io.H_GREEN = true; io.D_RUN = true; return "S3"; } },
    S3: { enter: () => { io.Y_X = true; }, wait: () => io.X_EXT, timeout: 3.0, next: "S4" },
    S4: { wait: () => io.PART_IN && !io.PART_OUT && io.X_EXT && io.Z_UP, next: "S5" },
    S5: { enter: () => { io.CAM_TRIG = true; }, dwell: 0.15, next: () => { io.CAM_TRIG = false; P.ok = io.PART_OK && !io.PART_NG; P.type = (io.CAM_T1 ? 2 : 0) + (io.CAM_T0 ? 1 : 0) - 1; return P.ok || opts.perturb ? "S6" : "S6n"; } },
    S6: { wait: () => t - P.lastOpen > 0.6 && !io.PART_OUT, next: () => { const k = Math.max(0, P.type); P.shMove = io.Y_SHA !== k >= 1 || io.Y_SHB !== k >= 2; return "S6a"; } },
    S6a: { enter: () => { if (P.shMove) io.Y_GATE = false; }, wait: () => !io.GATE_OPEN || !P.shMove, timeout: 2.0, next: () => (P.shMove ? "S6w" : "S6b") },   // the shuttle only moves with the gate closed
    S6w: { dwell: 0.2, next: "S6b" },                                  // no closed sensor on the M1 gate: let the flap settle (0.18 s)
    S6b: { enter: () => { const k = Math.max(0, P.type); io.Y_SHA = k >= 1; io.Y_SHB = k >= 2; io.Y_ROT = true; },
      wait: () => io.ROT_90 && io.Y_SHA === io.SHA_EXT && !io.Y_SHA === io.SHA_RET && io.Y_SHB === io.SHB_EXT && !io.Y_SHB === io.SHB_RET, timeout: 2.0, next: "S6c" },
    S6c: { enter: () => { io.Y_GATE = true; }, wait: () => io.GATE_OPEN, timeout: 2.0, next: "S7" },
    S6n: { enter: () => { io.Y_GATE = false; }, wait: () => !io.GATE_OPEN, timeout: 2.0, next: "S7" },
    S7: { enter: () => { io.Y_X = false; }, wait: () => io.X_RET, timeout: 3.0, next: "S8" },
    S8: { enter: () => { io.Y_Z = true; }, wait: () => io.Z_DOWN, timeout: 2.0, next: "S9" },
    S9: { enter: () => { io.Y_OPEN = false; io.Y_CLOSE = true; }, wait: () => io.G_PART, timeout: 2.0, next: "S9d" },
    S9d: { dwell: 0.15, next: "S10" },
    S10: { enter: () => { io.Y_Z = false; io.Y_CLOSE = false; io.Y_ROT = false; }, wait: () => io.Z_UP && io.G_PART, timeout: 2.0, next: "S11" },
    S11: { enter: () => { io.Y_X = true; }, wait: () => io.X_EXT && io.ROT_0, timeout: 3.0, next: "S12" },
    S12: { enter: () => { io.Y_Z = true; }, wait: () => io.Z_DOWN, timeout: 2.0, next: "S13" },
    S13: { enter: () => { io.Y_OPEN = true; }, wait: () => io.G_OPEN, timeout: 2.0, next: () => { P.lastOpen = t; return "S13d"; } },
    S13d: { dwell: 0.1, next: "S14" },
    S14: { enter: () => { io.Y_Z = false; io.Y_OPEN = false; }, wait: () => io.Z_UP, timeout: 2.0, next: "S14d" },
    S14d: { dwell: 0.3, next: "S15" },
    S15: { next: () => { P.done++; P.cycleT.push(t); log(`M1: ${P.done} of ${N} done (${P.ok ? `good, ${TYPES[P.type]}` : "reject"})`); return P.done >= N ? "END" : "S4"; } },
    END: { enter: () => { io.H_GREEN = false; io.H_AMBER = true; io.D_RUN = false; log("order complete: the cell waits for the next order (amber)"); }, wait: () => false },
  };
  // lane escapements: release the hold-down pin after the stop is empty, let the queue roll one place, clamp again
  const escSM = (i) => ({
    idle: { enter: () => { io[`Y_ESC${i}`] = true; }, wait: () => !io[`PICK${i}`] && io[`ESC${i}_EXT`] && io.AIR_OK && !io.D_HOLD && !P.emptyLane[i], next: "rel" },
    rel: { enter: () => { io[`Y_ESC${i}`] = false; }, wait: () => io[`ESC${i}_RET`], timeout: 1.0, next: "roll" },
    roll: { dwell: 0.35, next: () => { if (!io[`PICK${i}`]) { P.emptyLane[i] = true; io.H_AMBER = true; log(`PLC: ${TYPES[i]} lane empty, refill (amber)`, "fault"); } return "hold"; } },
    hold: { enter: () => { io[`Y_ESC${i}`] = true; }, wait: () => io[`ESC${i}_EXT`], timeout: 1.0, next: "idle" },
  });
  const SMS = {
    M: MS, E0: escSM(0), E1: escSM(1), E2: escSM(2),
    SEP: {
      idle: { enter: () => { io.Y_SEP = true; }, wait: () => !io.CAP_PICK && io.SEP_EXT && io.AIR_OK && !io.D_HOLD && t - (P.sepRel || 0) > 0.8, next: "rel" },
      rel: { enter: () => { io.Y_SEP = false; P.sepRel = t; }, wait: () => io.SEP_RET, timeout: 1.0, next: "roll" },
      roll: { dwell: 0.3, next: "hold" },
      hold: { enter: () => { io.Y_SEP = true; }, wait: () => io.SEP_EXT, timeout: 1.0, next: "idle" },
    },
    // job dispatcher: one part at a time through the assembly nest; skips a type whose lane is empty
    J: {
      J0: { wait: () => {
        if (!(io.D_READY && !io.ASSY_PART && io.UNCLAMPED && jobs < N && !hold && io.D_RUN && !io.D_HOLD)) return false;
        const due = TYPES.indexOf(ORDER[jobs]);
        for (let k = 0; k < 3; k++) { const i = (due + k) % 3; if (io[`PICK${i}`]) { if (k) log(`PLC: ${ORDER[jobs]} not available, dispatching ${TYPES[i]} instead`); P.jobType = i; return true; } if (!P.emptyLane[i]) return false; }
        return false;
      }, next: () => { const i = P.jobType; io.D_T0 = !!((i + 1) & 1); io.D_T1 = !!((i + 1) & 2); io.D_JOB = true; jobs++; P.jobLane = i; return "J0b"; } },
      J0b: { wait: () => !io.D_READY, next: () => { io.D_JOB = false; return "J1"; } },
      J1: { wait: () => io.D_HOUSING_IN, next: "J1b" },
      J1b: { enter: () => { io.Y_CLAMP = true; }, wait: () => io.CLAMPED, timeout: 1.0, next: () => { io.D_CLAMPED = true; return "J2"; } },
      J2: { wait: () => io.D_CAP_DONE, next: "J2b" },
      J2b: { enter: () => { io.Y_CLAMP = false; }, wait: () => io.UNCLAMPED, timeout: 1.0, next: () => { io.D_CLAMPED = false; return "J3"; } },
      J3: { wait: () => io.D_DONE, next: "J0" },
    },
    // door: request -> delta holds -> lock released -> door open / refill / closed -> lock -> RESET
    DOOR: {
      closed: { wait: () => io.DOOR_REQ, next: () => { io.D_HOLD = true; log("PLC: door request: D_HOLD, bowl and escapements stop"); return "stopping"; } },
      stopping: { wait: () => io.D_STOPPED && !R.moving, next: () => { io.Y_UNLOCK = true; log("PLC: delta stopped (D_STOPPED): guard locking released"); return "unlocked"; } },
      unlocked: { wait: () => io.DOOR_CLOSED && io.DOOR_LOCKED === false && P.doorDone, next: () => { io.Y_UNLOCK = false; return "locking"; } },
      locking: { wait: () => io.DOOR_LOCKED, next: () => { P.resetAt = t + 0.8; return "reset"; } },
      reset: { wait: () => io.RESET, next: () => { io.D_HOLD = false; log("operator presses RESET: the cell resumes"); return "closed"; } },
    },
  };
  function runSM(k, gate = true) {
    const st = SMS[k][P[k]], ent = k + "Ent", tin = k + "In";
    if (!st) return;
    if (!P[ent]) { if (!gate) return; P[ent] = true; P[tin] = t; if (st.enter) st.enter(); return; }
    if (!gate) { P[tin] += DT; return; }
    const el = t - P[tin];
    if (st.dwell !== undefined) { if (el < st.dwell) return; }
    else if (st.wait && !st.wait()) {
      if (st.timeout && el > st.timeout && !hold) { hold = `step timeout in ${k === "M" ? P.M : `${k}.${P[k]}`} after ${st.timeout} s`; io.H_RED = true; io.H_GREEN = false; log(`PLC: ${hold}`, "fault"); }
      return;
    }
    if (!gate) return;
    P[k] = typeof st.next === "function" ? st.next() : st.next; P[ent] = false;
  }
  function plcScan() {
    io.START = t >= P.startAt && t < P.startAt + 0.2;
    io.RESET = P.resetAt !== null && t >= P.resetAt && t < P.resetAt + 0.2;
    if (R.err && !hold) { hold = "delta error"; io.H_RED = true; io.H_GREEN = false; }
    const lcHold = !io.LC_CLEAR || P.lcWait;
    runSM("M", !lcHold);
    for (const k of SIDE) runSM(k, k === "DOOR" || !io.D_HOLD || k === "J");
    // bowl hysteresis: on below TRACK_LOW, off at TRACK_FULL; off while the delta is held or the cell has stopped
    const want = !io.D_HOLD && !hold && io.D_RUN && (io.K_BOWL ? !io.TRACK_FULL : io.TRACK_LOW);
    if (want !== io.K_BOWL) { io.K_BOWL = want; if (want) P.bowlRunSince = t; }
    if (io.K_BOWL && t - Math.max(P.bowlRunSince, P.lastCapIn) > 6 && !P.bowlWarn) { P.bowlWarn = true; io.H_AMBER = true; log("PLC: bowl runs but no cap arrives: refill the bowl (amber)", "fault"); }
    io.D_CAP_OK = io.CAP_PICK; io.D_OUT_OK = io.TOP_FREE;
    io.D_ERROR = !!R.err;
  }

  // ------------------------------------------------------------ valves and actuators
  function valvesTick() {
    if (io.Y_AIR) pn.pSup = pn.pSup < 0.5 ? Math.min(0.5, pn.pSup + 1.6 * DT) : pn.pSup + (1 - pn.pSup) * DT / 0.03;
    else pn.pSup -= pn.pSup * DT / 0.04;
    const ok = pn.pSup > 0.85; if (ok !== io.AIR_OK) { io.AIR_OK = ok; log(`AIR_OK ${ok ? "on" : "off"}`); }
    for (const v of VALVES) {
      const c14 = v.coils.c14 ? io[v.coils.c14] : false, c12 = v.coils.c12 ? io[v.coils.c12] : false;
      let want = pn.spool[v.id];
      if (v.type === "S") want = c14 ? "b" : "a";
      else want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : want;
      if (want !== pn.spool[v.id]) { pn.pend[v.id] ??= t + 0.012; if (t >= pn.pend[v.id]) { pn.spool[v.id] = want; delete pn.pend[v.id]; } } else delete pn.pend[v.id];
      const sp = pn.spool[v.id];
      for (const port of ["4", "2"]) {
        const k = v[`out${port}`]; if (!k) continue;
        pn.toP[k] = port === "4" ? sp === "b" : sp === "a";
        pn.p[k] += ((pn.toP[k] ? pn.pSup : 0) - pn.p[k]) * Math.min(1, DT / (pn.toP[k] ? 0.015 : 0.05));
      }
    }
  }
  const drive = (act) => { const v = VALVES.find((x) => x.act === act), e = ACTUATORS[act].jaw ? "2" : "4"; const pe = pn.p[v[`out${e}`]] ?? 0, pr = pn.p[v[`out${e === "4" ? "2" : "4"}`]] ?? 0; return pe - pr > 0.25 ? 1 : pr - pe > 0.25 ? -1 : 0; };
  const OUTPUT_ZONE = new Set(["gx", "gz", "shA", "shB", "gate", "rot", "g"]);
  function actuatorsTick() {
    for (const [k, a] of Object.entries(ACTUATORS)) {
      const d = drive(k); if (!d) continue;
      if (F.escJam && k === `esc${F.escJam.lane}` && P.escPicks?.[F.escJam.lane] >= F.escJam.after && d < 0) continue;   // stuck down
      if (OUTPUT_ZONE.has(k) && !io.LC_CLEAR) continue;
      let lim = 1;
      if (d > 0) {
        if (k === "g" && (gantryHeld() || partAtGantry())) lim = 0.62;
        if (k === "gD" && (R.held || partAtDelta())) lim = 0.70;
        if (/^esc\d$/.test(k)) { const i = +k[3]; if (H.some((h) => h.state === "lane" && h.lane === i && h.slot === 1)) lim = a.contact; }
        if (k === "sep" && C.some((c) => c.state === "chute" && c.slot === 1)) lim = a.contact;
        if (k === "clamp" && assyHousing()) lim = a.contact;
      }
      const rate = DT / a.t[d > 0 ? 0 : 1] * Math.sqrt(Math.max(0.05, pn.pSup));
      A[k] = d > 0 ? Math.min(lim, A[k] + rate) : Math.max(0, A[k] - rate);
    }
    const s = (n, v) => { io[n] = v; };
    s("X_RET", A.gx < 0.03); s("X_EXT", A.gx > 0.97); s("Z_UP", A.gz < 0.03); s("Z_DOWN", A.gz > 0.97);
    s("ROT_0", A.rot < 0.03); s("ROT_90", A.rot > 0.97); s("GATE_OPEN", A.gate > 0.9);
    for (let i = 0; i < 3; i++) { s(`ESC${i}_RET`, A[`esc${i}`] < 0.03); s(`ESC${i}_EXT`, A[`esc${i}`] > 0.15); }
    s("SEP_RET", A.sep < 0.03); s("SEP_EXT", A.sep > 0.15);
    s("CLAMPED", A.clamp > 0.12 && !!assyHousing()); s("UNCLAMPED", A.clamp < 0.04);
    s("SHA_RET", A.shA < 0.02); s("SHA_EXT", A.shA > 0.98); s("SHB_RET", A.shB < 0.02); s("SHB_EXT", A.shB > 0.98);
    s("G_OPEN", A.g < 0.03); s("G_PART", A.g > 0.58 && !!gantryHeld());
    s("D_GOPEN", A.gD < 0.03); s("D_GPART", A.gD > 0.66 && !!R.held);
    // M1 gripper: grip / release
    if (A.g >= 0.62 - 1e-9 && !gantryHeld() && partAtGantry()) { const h = partAtGantry(); h.state = "gantry"; h.off = gantryTip(A)[2] - h.pose[2]; log(`M1: part ${no(h)} gripped (G_PART)`); }
    if (A.g < 0.5 && gantryHeld()) { const h = gantryHeld(), tip = gantryTip(A);
      if (Math.hypot(tip[0] - CHUTE.land[0], tip[1] - CHUTE.land[1]) < 0.004) { h.state = "slide"; h.s = 0; h.v = 0; log(`M1: part ${no(h)} released on the chute landing`); }
      else { h.state = "fall"; h.fall = fallTo(h.pose, [h.pose[0], h.pose[1], 0], 0); log(`M1: part ${no(h)} dropped off the landing`, "fault"); } }
    // delta gripper: grip / release
    if (A.gD >= 0.70 - 1e-9 && !R.held && partAtDelta()) { const o = partAtDelta(); R.held = o; o.prev = o.state; o.state = "delta"; o.off = tcp()[2] - o.pose[2];
      if (o.prev === "lane") { o.job = jobs; P.escPicks ??= [0, 0, 0]; P.escPicks[o.lane]++; if (F.noBore?.includes(jobs - 1)) o.bore = false; }
      if (o.kind === "cap") log(`delta: cap gripped`); else if (o.prev === "lane") log(`delta: ${o.type} housing gripped for part ${no(o)}`); }
    if (A.gD < 0.55 && R.held) deltaRelease();
  }
  const gantryHeld = () => H.find((h) => h.state === "gantry");
  function partAtGantry() { const tip = gantryTip(A); return H.find((h) => h.state === "nest" && Math.hypot(tip[0] - h.pose[0], tip[1] - h.pose[1]) < 0.003 && tip[2] < h.pose[2] + PART_H); }
  const assyHousing = () => H.find((h) => h.state === "assy");
  function partAtDelta() {
    const c = tcp(), near = (o, z) => Math.hypot(c[0] - o.pose[0], c[1] - o.pose[1]) < 0.003 && Math.abs(c[2] - z) < 0.004;
    const cap = C.find((o) => o.state === "chute" && o.slot === 0 && near(o, o.pose[2] + CAP.h / 2 + 0.0005)); if (cap) { cap.kind = "cap"; return cap; }
    const h = H.find((o) => (o.state === "lane" && o.slot === 0 && near(o, o.pose[2] + HOUSING.h / 2)) || (o.state === "assy" && near(o, o.pose[2] + PART_H / 2) && o.cap !== null));
    if (h) { h.kind = "housing"; return h; }
    const bare = H.find((o) => o.state === "assy" && o.cap === null && P.capGiveUp === o.id && near(o, o.pose[2] + PART_H / 2));
    if (bare) { bare.kind = "housing"; return bare; }
    return null;
  }
  function deltaRelease() {
    const o = R.held; R.held = null; const c = tcp();
    if (o.kind === "cap") {
      const h = assyHousing();
      if (h && Math.hypot(c[0] - h.pose[0], c[1] - h.pose[1]) < 0.003) { o.state = "onpart"; o.part = h.id; h.cap = o.id; o.seated = c[2] - o.off <= h.pose[2] + HOUSING.h + 1e-4; log(`delta: cap ${o.seated ? "snapped onto" : "put on"} part ${no(h)}`); }
      else { o.state = "fall"; o.fall = fallTo(o.pose, [o.pose[0], o.pose[1], surfaceAt(o.pose[0], o.pose[1])], o.pose[3]); }
      return;
    }
    if (Math.hypot(c[0] - ASSY.x, c[1] - ASSY.y) < 0.003) { o.state = "assy"; o.pose = [ASSY.x, ASSY.y, ASSY.top, o.pose[3], 0]; log(`delta: housing of part ${no(o)} in the assembly nest`); return; }
    const top = INFEED.slots[TOP];
    if (Math.hypot(c[0] - top[0], c[1] - top[1]) < 0.003) { o.state = "infeed"; o.slot = TOP; o.pose = [top[0], top[1], top[2], o.pose[3], 0]; log(`delta: part ${no(o)} on the M1 infeed${o.cap === null ? " (no cap)" : ""}`); return; }
    o.state = "fall"; o.fall = fallTo(o.pose, [o.pose[0], o.pose[1], surfaceAt(o.pose[0], o.pose[1])], o.pose[3]); log(`delta: part released off a work point`, "fault");
  }
  function surfaceAt(x, y) { if (Math.abs(x - ASSY.x) < 0.03 && Math.abs(y - ASSY.y) < 0.03) return ASSY.top; return 0; }
  function fallTo(from, to, yawEnd, vz0 = 0) {
    const dz = Math.max(0.002, from[2] - to[2]), T = (vz0 + Math.sqrt(vz0 * vz0 + 2 * G * dz)) / G;
    return { t0: t, T, from: from.slice(), to, yaw0: from[3], yaw1: yawEnd, tilt0: from[4], vz0 };
  }

  // ------------------------------------------------------------ parts motion
  const roll = (o, to, T) => { o.anim = { from: o.pose.slice(), to, t0: t, T }; };
  function queueTick(list, slotPose, blocked, T, enterOk = () => true) {
    // items move down one slot at a time when the slot below is free
    for (const o of list.slice().sort((a, b) => a.slot - b.slot)) {
      if (o.anim) { const u = Math.min(1, (t - o.anim.t0) / o.anim.T), e = u * u; o.pose = o.anim.from.map((v, j) => lerp(v, o.anim.to[j], e)); if (u >= 1) { o.pose = o.anim.to.slice(); o.anim = null; } continue; }
      if (o.slot <= 0) continue;
      const below = o.slot - 1;
      if (blocked(o) || list.some((x) => x !== o && (x.slot === below || (x.anim && x.slot === below)))) continue;
      if (below === 0 && !enterOk()) continue;
      o.slot = below; roll(o, slotPose(below), T);
    }
  }
  function partsTick() {
    const c = tcp();
    // lanes: hold-down pin on slot 1 stops the queue
    LANES.forEach((L, i) => {
      const list = H.filter((h) => h.state === "lane" && h.lane === i);
      queueTick(list, (k) => { const s = laneSlot(L, k); return [s[0], s[1], s[2], 0, s[3]]; }, (o) => o.slot === 1 && A[`esc${i}`] > 0.12, 0.14);
      io[`PICK${i}`] = list.some((h) => h.slot === 0 && !h.anim); io[`LOW${i}`] = list.length < 3;
    });
    // cap chute: the bowl adds caps at the top while it runs, the separator's pin holds slot 1
    const chute = C.filter((o) => o.state === "chute");
    const topSlot = CAPTRACK.n - 1;
    if (io.K_BOWL && t - (P.bowlFeed || 0) > 0.45 && !chute.some((o) => o.slot === topSlot)) {
      const nb = C.find((o) => o.state === "bowl");
      if (nb) { P.bowlFeed = t; P.lastCapIn = t; nb.state = "chute"; nb.slot = topSlot; nb.pose = capPose(topSlot); nb.pose[2] += 0.02; roll(nb, capPose(topSlot), 0.25); }
    }
    queueTick(C.filter((o) => o.state === "chute"), capPose, (o) => o.slot === 1 && A.sep > 0.12, 0.10);
    const ch = C.filter((o) => o.state === "chute" && !o.anim);
    io.CAP_PICK = ch.some((o) => o.slot === 0); io.TRACK_LOW = !ch.some((o) => o.slot >= 3); io.TRACK_FULL = ch.some((o) => o.slot >= topSlot);
    // M1 infeed: parts roll down; the nest takes the next part only when it is free, the turntable is at 0 and the gantry is clear
    const inf = H.filter((h) => h.state === "infeed");
    const tip = gantryTip(A), nestBusy = H.some((h) => h.state === "nest" || (h.state === "gantry" && tip[2] < NEST.top + PART_H + 0.02 && A.gx < 0.05));
    queueTick(inf, (k) => { const s = INFEED.slots[k]; return [s[0], s[1], s[2], 0, s[3]]; }, () => false, 0.12, () => !nestBusy && A.rot < 0.03);
    for (const h of inf) if (h.slot === 0 && !h.anim) { h.state = "nest"; h.yaw0 = h.pose[3]; log(`part ${no(h)} rolls into the turntable nest`); }
    io.PART_IN = H.some((h) => h.state === "nest");
    io.TOP_FREE = !H.some((h) => (h.state === "infeed" && h.slot >= TOP - 1) || (h.state === "delta" && false));
    // nest: the turntable turns the part
    for (const h of H) if (h.state === "nest") h.pose = [NEST.xy[0], NEST.xy[1], NEST.top, (h.yaw0 || 0) + 90 * deg * A.rot, 0];
    // held by the delta / gantry
    if (R.held) { const o = R.held; o.pose = [c[0], c[1], c[2] - o.off, o.pose[3], 0];
      if (o.kind === "cap" && F.capDrop && R.key === "assyCap" && R.path && R.tm > R.path.T * 0.45) {
        P.capDrops ??= {}; const job = jobs - 1, n = P.capDrops[job] || 0;
        if (n < (F.capDrop[job] || 0)) { P.capDrops[job] = n + 1; R.held = null; o.state = "fall"; o.fall = fallTo(o.pose, [o.pose[0], o.pose[1], 0], o.pose[3] + 1); A.gD = 1; log(`the cap slips out of the delta gripper`, "fault"); if (n + 1 >= 2) P.capGiveUp = assyHousing()?.id; }
      } }
    const hg = gantryHeld(); if (hg) hg.pose = [tip[0], tip[1], tip[2] - hg.off, hg.pose[3], 0];
    // caps follow their housing; a cap put on proud is pushed down by the delta's seating move
    for (const o of C) if (o.state === "onpart") { const h = H[o.part]; o.pose = [h.pose[0], h.pose[1], h.pose[2] + HOUSING.h + (o.seated ? 0 : CAP.proud), h.pose[3], h.pose[4]]; }
    // chute, gate, totes (FabKit M1 chute: 13 deg, gate between s = 23 and 70 mm)
    const a = G * (Math.sin(CHUTE.slope) - CHUTE.mu * Math.cos(CHUTE.slope));
    for (const h of H) {
      if (h.state === "slide") {
        h.v = Math.min(1.5, h.v + a * DT); h.s += h.v * DT;
        h.pose = [CHUTE.land[0] - h.s * Math.cos(CHUTE.slope), CHUTE.land[1], CHUTE.landBottom - h.s * Math.sin(CHUTE.slope), h.pose[3], -CHUTE.slope];
        if (h.s >= CHUTE.dropAt && A.gate > 0.6) {
          const pos = Math.round(A.shA + A.shB), n = toteN[pos]++;
          h.state = "fall"; h.dest = `tote${pos}`; h.bin = pos; h.pile = [(n % 3 - 1) * 0.032, 0, Math.floor(n / 3) * PART_H];
          h.fall = fallTo(h.pose, [TOTES.drop[0] + h.pile[0], TOTES.drop[1], TOTES.floor + h.pile[2]], h.pose[3] + 0.6);
          log(`part ${no(h)} drops through the open gate into tote ${pos + 1} (${TYPES[pos]})`);
        } else if (h.s >= CHUTE.exit) {
          const n = binN++; h.state = "fall"; h.dest = "bin";
          h.fall = fallTo(h.pose, [BIN.c[0] + ((n % 3) - 1) * 0.035, BIN.c[1] + (Math.floor(n / 3) % 2 ? 0.04 : -0.04), BIN.floor + Math.floor(n / 6) * PART_H], h.pose[3] - 0.5, -h.v * Math.sin(CHUTE.slope));
          log(`part ${no(h)} slides over the closed gate into the reject bin`);
        }
      }
    }
    for (const o of [...H, ...C]) if (o.state === "fall") {
      const fl = o.fall, u = Math.min(1, (t - fl.t0) / fl.T), tt = u * fl.T, z = fl.from[2] + fl.vz0 * tt - 0.5 * G * tt * tt;
      o.pose = [lerp(fl.from[0], fl.to[0], u), lerp(fl.from[1], fl.to[1], u), Math.max(fl.to[2], z), lerp(fl.yaw0, fl.yaw1, u), lerp(fl.tilt0, 0, Math.min(1, u * 1.5))];
      if (u >= 1) { o.pose[2] = fl.to[2]; o.state = o.dest?.startsWith("tote") ? "tote" : o.dest === "bin" ? "bin" : "rest"; }
    }
    // parts in the totes ride on the shuttle
    for (const h of H) if (h.state === "tote") h.pose = [TOTES.drop[0] + h.pile[0], binY(h.bin, A.shA + A.shB), TOTES.floor + h.pile[2], h.pose[3], 0];
    io.PART_OUT = H.some((h) => h.state === "slide" && h.s < 0.012);
    // camera: type, bore through the cap's hole, cap seated
    if (io.CAM_TRIG && !camPending && camFlashUntil < t - 0.05) { camPending = t + 0.045; camFlashUntil = t + 0.1; io.PART_OK = io.PART_NG = false; io.CAM_T0 = io.CAM_T1 = false; }
    if (camPending && t >= camPending) {
      camPending = null; const h = H.find((x) => x.state === "nest");
      const why = !h ? "no part" : !h.bore ? "no centre bore" : h.cap === null ? "cap missing" : !C[h.cap].seated ? "cap not seated" : "";
      io.PART_OK = !!h && !why; io.PART_NG = !io.PART_OK;
      if (h) { const ti = TYPES.indexOf(h.type) + 1; io.CAM_T0 = !!(ti & 1); io.CAM_T1 = !!(ti & 2); if (h.type !== TYPES[h.lane]) log(`PLC: part ${no(h)} is ${h.type} but came from the ${TYPES[h.lane]} lane (lane mismatch logged)`, "fault"); }
      log(`camera -BF1: part ${h ? no(h) : "?"} ${why ? "NG - " + why : `OK - ${h.type}, bore present, cap seated`}`, why ? "fault" : "");
    }
  }

  // ------------------------------------------------------------ robot tick, safety, operator
  function robotTick() {
    // light curtain at the totes
    if (F.curtain !== undefined && !P.lcDone && P.done === F.curtain - 1 && H.some((h) => h.state === "slide")) { P.lcDone = true; io.LC_CLEAR = false; P.lcAt = t; log("operator reaches to the totes: LC_CLEAR off, gantry, shuttle and gate hold, delta protective stop", "fault"); }
    if (P.lcAt !== undefined && !io.LC_CLEAR && t > P.lcAt + 1.2) { io.LC_CLEAR = true; P.lcWait = true; P.resetAt = t + 0.8; log("hand out of the light curtain: waiting for RESET"); }
    if (P.lcWait && io.RESET) { P.lcWait = false; log("operator presses RESET: the cell resumes"); }
    // refill door
    if (F.door !== undefined && !P.doorReq && P.done >= F.door) { P.doorReq = t; io.DOOR_REQ = true; log("operator presses the door request -SF3", "fault"); }
    if (P.doorReq && t > P.doorReq + 0.3) io.DOOR_REQ = false;
    if (io.Y_UNLOCK && io.DOOR_LOCKED) { P.unlockAt ??= t; if (t > P.unlockAt + 0.15) { io.DOOR_LOCKED = false; log("guard locking released: DOOR_LOCKED off"); P.openAt = t + 0.5; } }
    if (P.openAt && t > P.openAt && io.DOOR_CLOSED && !P.doorDone) { io.DOOR_CLOSED = false; P.doorOpenT = t; log("operator opens the refill door and tops up the lanes"); }
    if (P.doorOpenT && !P.doorDone && t > P.doorOpenT + 1.0 && !P.refilled) { P.refilled = true; LANES.forEach((L, i) => { const list = H.filter((h) => h.state === "lane" && h.lane === i); for (let s = list.length; s < L.n; s++) { const used = new Set(list.map((h) => h.slot)); let k = L.n - 1; while (used.has(k)) k--; const h = addHousing(i, k); used.add(k); list.push(h); } P.emptyLane[i] = false; }); log("lanes topped up"); }
    if (P.doorOpenT && !P.doorDone && t > P.doorOpenT + 2.2) { io.DOOR_CLOSED = true; P.doorDone = true; log("door closed"); }
    if (!io.Y_UNLOCK && !io.DOOR_LOCKED && io.DOOR_CLOSED) { P.lockAt ??= t; if (t > P.lockAt + 0.15) { io.DOOR_LOCKED = true; P.lockAt = undefined; log("guard locking engaged: DOOR_LOCKED on"); } }
    // delta: protective stop on the light curtain (rate ramps), program
    R.rate = !io.LC_CLEAR || P.lcWait ? Math.max(0, R.rate - DT / 0.06) : Math.min(1, R.rate + DT / 0.12);
    if (R.path) { R.tm += DT * R.rate; R.p = R.path.at(R.tm); }
    io.D_STOPPED = io.D_HOLD && !R.moving;
    if (!R.prog && !R.started && io.D_RUN) { R.started = true; R.prog = program(); }
    if (R.prog && R.rate > 0.5) { const s = R.prog.next(); if (s.done) R.prog = null; }
  }
  function lineState(k) {
    if (k === "T00") return "air";
    if (k === "T01" || k === "T01B") return pn.pSup > 0.05 ? (io.Y_AIR ? "air" : "exh") : "vent";
    if (pn.toP[k]) return pn.pSup > 0.1 ? "air" : "vent";
    return pn.p[k] > 0.08 ? "exh" : "vent";
  }
  const r5 = (a) => a.map((v) => +v.toFixed(4));
  function record() {
    const q = ik(R.p) || [0, 0, 0];
    frames.push({
      t: +t.toFixed(3), step: STEP_INDEX[P.M.replace(/[abcdw]$/, "")] ?? 0, plc: P.M, p: r5(R.p), q: q.map((v) => +v.toFixed(5)),
      line: R.line, disp: R.disp, act: Object.fromEntries(Object.entries(A).map(([k, v]) => [k, +v.toFixed(4)])), pSup: +pn.pSup.toFixed(4), spool: { ...pn.spool },
      lines: TUBES.map(lineState).join(","), io: IO_NAMES.map((n) => (io[n] ? 1 : 0)).join(""),
      H: H.map((h) => r5(h.pose)), C: C.map((o) => (o.state === "bowl" ? null : r5(o.pose))), nH: H.length,
      cam: t < camFlashUntil, totes: toteN.slice(), bin: binN, hold, err: R.err?.code || 0, rate: +R.rate.toFixed(3),
      held: R.held ? R.held.kind : null, moving: R.moving, door: P.DOOR, sm: [P.E0, P.E1, P.E2, P.SEP, P.J, P.DOOR].join(","),
    });
  }
  let nextFrame = 0, endAt = null, lastSig = "", lastProgress = 0;
  for (let n = 0; n < 300000; n++) {
    plcScan(); robotTick(); valvesTick(); actuatorsTick(); partsTick();
    if (t >= nextFrame - 1e-9) { record(); nextFrame += FRAME_DT; }
    const sig = `${P.M}|${P.J}|${P.DOOR}|${R.line}|${R.disp}|${H.filter((h) => h.state === "infeed" || h.state === "tote" || h.state === "bin").length}`;
    if (sig !== lastSig) { lastSig = sig; lastProgress = t; }
    if (endAt === null) {
      if (P.M === "END") { endAt = t + 0.8; }
      else if (hold && t - lastProgress > 1.5) endAt = t + 0.5;
      else if (t - lastProgress > 8 && t > 3) { endAt = t + 0.3; if (!hold) { hold = P.bowlWarn ? "waiting for caps: refill the bowl" : "sequence waiting"; log(`PLC: ${hold}`, "fault"); } }
    }
    if (endAt !== null && t >= endAt) break;
    t += DT;
  }
  const ct = P.cycleT.map((v, i, a) => (i ? v - a[i - 1] : null)).filter((v) => v !== null);
  return { frames, events, meta: {
    id: run.id, label: run.label, explain: run.explain, duration: +t.toFixed(3), parts: P.done, completed: P.M === "END" && !hold,
    cycleTime: ct.length ? +(ct.reduce((s, v) => s + v, 0) / ct.length).toFixed(3) : null, totes: toteN.slice(), reject: binN, hold, robotError: R.err,
    housings: H.map((h) => ({ id: h.id, job: h.job ?? null, type: h.type, lane: h.lane, bore: h.bore, cap: h.cap !== null ? (C[h.cap].seated ? "seated" : "proud") : null, state: h.state, dest: h.dest || null })),
    nHousings: H.length, nCaps: C.length,
  } };
}
