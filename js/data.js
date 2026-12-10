// Static content of the M1 + delta cell: valves, actuators, tubes, I/O, steps, delta program, runs, part info, quiz.
import { TYPES } from "./layout.js";

// Valve types: S = 5/2 single solenoid spring return, D = 5/2 double solenoid (bistable).
// mf "T" = the FabKit M1 valve terminal (5 stations, unchanged), mf "B" = the new 8-station manifold.
export const VALVES = [
  { id: "y1", tag: "-QM1", mf: "T", type: "S", coils: { c14: "Y_X" }, out4: "T02", out2: "T03", act: "gx", desc: "X axis: 14 = extend (to the chute)" },
  { id: "y2", tag: "-QM2", mf: "T", type: "S", coils: { c14: "Y_Z" }, out4: "T04", out2: "T05", act: "gz", desc: "Z axis: 14 = down" },
  { id: "y3", tag: "-QM3", mf: "T", type: "D", coils: { c12: "Y_CLOSE", c14: "Y_OPEN" }, out2: "T06", out4: "T07", act: "g", desc: "M1 gripper: 12 = close, 14 = open (bistable: holds the part when the air fails)" },
  { id: "y4", tag: "-QM4", mf: "T", type: "S", coils: { c14: "Y_GATE" }, out4: "T10", out2: "T11", act: "gate", desc: "chute gate: 14 = open (good totes), spring = closed (reject bin): fail-safe" },
  { id: "y5", tag: "-QM5", mf: "T", type: "S", coils: { c14: "Y_ROT" }, out4: "T08", out2: "T09", act: "rot", desc: "orienting turntable: 14 = turn to 90 deg" },
  { id: "qm7", tag: "-QM7", mf: "B", type: "S", coils: { c14: "Y_ESC0" }, out4: "T12", out2: "T13", act: "esc0", desc: "steel lane escapement: 14 = hold-down pin on the second housing" },
  { id: "qm8", tag: "-QM8", mf: "B", type: "S", coils: { c14: "Y_ESC1" }, out4: "T14", out2: "T15", act: "esc1", desc: "aluminium lane escapement" },
  { id: "qm9", tag: "-QM9", mf: "B", type: "S", coils: { c14: "Y_ESC2" }, out4: "T16", out2: "T17", act: "esc2", desc: "black lane escapement" },
  { id: "qm10", tag: "-QM10", mf: "B", type: "S", coils: { c14: "Y_SEP" }, out4: "T18", out2: "T19", act: "sep", desc: "cap separator: 14 = hold-down pin on the second cap" },
  { id: "qm11", tag: "-QM11", mf: "B", type: "S", coils: { c14: "Y_CLAMP" }, out4: "T20", out2: "T21", act: "clamp", desc: "assembly clamp: 14 = clamp the housing against the V-block" },
  { id: "qm12", tag: "-QM12", mf: "B", type: "S", coils: { c14: "Y_SHA" }, out4: "T22", out2: "T23", act: "shA", desc: "tote shuttle cylinder A: 14 = +100 mm" },
  { id: "qm13", tag: "-QM13", mf: "B", type: "S", coils: { c14: "Y_SHB" }, out4: "T24", out2: "T25", act: "shB", desc: "tote shuttle cylinder B (rides on A): 14 = another +100 mm" },
  { id: "qm14", tag: "-QM14", mf: "B", type: "D", coils: { c12: "D_CLOSE", c14: "D_OPEN" }, out2: "T26", out4: "T27", act: "gD", desc: "delta gripper: 12 = close, 14 = open (switched by the delta controller)" },
];
export const ACTUATORS = {
  gx: { tag: "-MM1", title: "X axis: ISO 15552 Ø32 × 200 (FabKit M1)", stroke: 0.200, t: [0.45, 0.45], sensors: { ret: "X_RET", ext: "X_EXT" } },
  gz: { tag: "-MM2", title: "Z axis: guided cylinder Ø20 × 75 (FabKit M1)", stroke: 0.075, t: [0.22, 0.22], sensors: { ret: "Z_UP", ext: "Z_DOWN" } },
  g: { tag: "-MM3", title: "M1 gripper: parallel 20, V-jaw fingers", stroke: 0.006, t: [0.06, 0.06], jaw: true, sensors: { part: "G_PART", ret: "G_OPEN" } },
  rot: { tag: "-MM4", title: "Turntable: rack-and-pinion, 90 deg (FabKit M1)", stroke: 1, t: [0.30, 0.30], sensors: { ret: "ROT_0", ext: "ROT_90" } },
  gate: { tag: "-MM5", title: "Chute gate: rotary flap (FabKit M1)", stroke: 1, t: [0.18, 0.18], sensors: { ext: "GATE_OPEN" } },
  esc0: { tag: "-MM6", title: "Escapement steel: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.08, 0.08], contact: 0.24, sensors: { ret: "ESC0_RET", ext: "ESC0_EXT" } },
  esc1: { tag: "-MM7", title: "Escapement aluminium: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.08, 0.08], contact: 0.24, sensors: { ret: "ESC1_RET", ext: "ESC1_EXT" } },
  esc2: { tag: "-MM8", title: "Escapement black: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.08, 0.08], contact: 0.24, sensors: { ret: "ESC2_RET", ext: "ESC2_EXT" } },
  sep: { tag: "-MM9", title: "Cap separator: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.08, 0.08], contact: 0.24, sensors: { ret: "SEP_RET", ext: "SEP_EXT" } },
  clamp: { tag: "-MM10", title: "Assembly clamp: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.10, 0.10], contact: 0.16, sensors: { part: "CLAMPED", ret: "UNCLAMPED" } },
  shA: { tag: "-MM11", title: "Tote shuttle A: ISO 15552 Ø32 × 100", stroke: 0.100, t: [0.40, 0.40], sensors: { ret: "SHA_RET", ext: "SHA_EXT" } },
  shB: { tag: "-MM12", title: "Tote shuttle B: ISO 15552 Ø32 × 100 (rides on A)", stroke: 0.100, t: [0.40, 0.40], sensors: { ret: "SHB_RET", ext: "SHB_EXT" } },
  gD: { tag: "-MM13", title: "Delta gripper: parallel 20, V-groove fingers", stroke: 0.006, t: [0.05, 0.05], jaw: true, sensors: { part: "D_GPART", ret: "D_GOPEN" } },
};
export const TUBES = ["T00", "T01", "T01B", ...VALVES.flatMap((v) => [v.out4, v.out2].filter(Boolean))];
export const SUPPLY_INFO = { T00: "T00 supply: FRL -AZ1 -> soft-start / dump valve -QM6", T01: "T01 supply: -QM6 -> M1 valve terminal -QM0", T01B: "T01B supply: -QM6 -> feeder manifold -QM0B" };

// ---------------------------------------------------------------- I/O
// -KF1: the FabKit M1 PLC (M1 signals keep their M1 addresses); -KF2: second compact PLC in +UC2 used as remote I/O
export const PLC_IO = [
  ["X_RET", "KF1 DI0"], ["X_EXT", "KF1 DI1"], ["Z_UP", "KF1 DI2"], ["Z_DOWN", "KF1 DI3"], ["G_PART", "KF1 DI4"], ["G_OPEN", "KF1 DI5"],
  ["PART_IN", "KF1 DI6"], ["PART_OUT", "KF1 DI7"], ["START", "KF1 DI8"], ["RESET", "KF1 DI9"], ["ESTOP_OK", "KF1 DI10"], ["PART_OK", "KF1 DI11"],
  ["PART_NG", "KF1 DI12"], ["ROT_0", "KF1 DI13"], ["ROT_90", "KF1 DI14"], ["DOOR_REQ", "KF1 DI15"], ["GATE_OPEN", "KF1 DI16"], ["AIR_OK", "KF1 DI17"],
  ["CAM_T0", "KF1 DI18"], ["CAM_T1", "KF1 DI19"], ["LC_CLEAR", "KF1 DI20"], ["TOP_FREE", "KF1 DI21"], ["DOOR_CLOSED", "KF1 DI22"], ["DOOR_LOCKED", "KF1 DI23"],
  ["PICK0", "KF2 DI0"], ["PICK1", "KF2 DI1"], ["PICK2", "KF2 DI2"], ["LOW0", "KF2 DI3"], ["LOW1", "KF2 DI4"], ["LOW2", "KF2 DI5"],
  ["ESC0_RET", "KF2 DI6"], ["ESC0_EXT", "KF2 DI7"], ["ESC1_RET", "KF2 DI8"], ["ESC1_EXT", "KF2 DI9"], ["ESC2_RET", "KF2 DI10"], ["ESC2_EXT", "KF2 DI11"],
  ["CAP_PICK", "KF2 DI12"], ["TRACK_LOW", "KF2 DI13"], ["TRACK_FULL", "KF2 DI14"], ["SEP_RET", "KF2 DI15"], ["SEP_EXT", "KF2 DI16"], ["ASSY_PART", "KF2 DI17"],
  ["CLAMPED", "KF2 DI18"], ["UNCLAMPED", "KF2 DI19"], ["SHA_RET", "KF2 DI20"], ["SHA_EXT", "KF2 DI21"], ["SHB_RET", "KF2 DI22"], ["SHB_EXT", "KF2 DI23"],
  ["Y_X", "KF1 DO0"], ["Y_Z", "KF1 DO1"], ["Y_CLOSE", "KF1 DO2"], ["Y_OPEN", "KF1 DO3"], ["H_GREEN", "KF1 DO4"], ["H_AMBER", "KF1 DO5"], ["H_RED", "KF1 DO6"],
  ["CAM_TRIG", "KF1 DO7"], ["Y_GATE", "KF1 DO8"], ["Y_ROT", "KF1 DO9"], ["Y_AIR", "KF1 DO10"], ["Y_SHA", "KF1 DO11"], ["Y_SHB", "KF1 DO12"], ["Y_UNLOCK", "KF1 DO13"], ["D_RUN", "KF1 DO14"],
  ["Y_ESC0", "KF2 DO0"], ["Y_ESC1", "KF2 DO1"], ["Y_ESC2", "KF2 DO2"], ["Y_SEP", "KF2 DO3"], ["Y_CLAMP", "KF2 DO4"], ["K_BOWL", "KF2 DO5"],
];
// delta controller: network image with the PLC (In / Out seen from the delta) and its local gripper I/O
export const ROBOT_IO = [
  ["D_JOB", "net In 0"], ["D_T0", "net In 1"], ["D_T1", "net In 2"], ["D_CLAMPED", "net In 3"], ["D_CAP_OK", "net In 4"], ["D_OUT_OK", "net In 5"], ["D_HOLD", "net In 6"],
  ["D_READY", "net Out 0"], ["D_HOUSING_IN", "net Out 1"], ["D_CAP_DONE", "net Out 2"], ["D_DONE", "net Out 3"], ["D_STOPPED", "net Out 4"], ["D_ERROR", "net Out 5"],
  ["D_GPART", "local In 8"], ["D_GOPEN", "local In 9"], ["D_CLOSE", "local Out 8"], ["D_OPEN", "local Out 9"],
];
export const IO_NAMES = [...PLC_IO.map((r) => r[0]), ...ROBOT_IO.map((r) => r[0])];
export const IO_INFO = {
  PART_IN: "-BG7 part in the turntable nest (through the end stop)", PART_OUT: "-BG8 part on the chute landing", TOP_FREE: "-BG12 top of the infeed lane free: the delta may put a part down",
  PART_OK: "-BF1 part OK: bore present, cap seated", PART_NG: "-BF1 part rejected", CAM_T0: "-BF1 type bit 0 (steel 1, aluminium 2, black 3)", CAM_T1: "-BF1 type bit 1",
  PICK0: "-BG20 steel housing at the lane stop", PICK1: "-BG21 aluminium housing at the lane stop", PICK2: "-BG22 black housing at the lane stop",
  LOW0: "-BG23 steel lane: fewer than 3 housings", LOW1: "-BG24 aluminium lane low", LOW2: "-BG25 black lane low",
  CAP_PICK: "-BG26 cap at the chute stop", TRACK_LOW: "-BG27 cap queue low: bowl on", TRACK_FULL: "-BG28 cap queue full: bowl off",
  ASSY_PART: "-BG29 housing in the assembly nest", DOOR_CLOSED: "-BG30 refill door closed", DOOR_LOCKED: "-BG30 guard locking engaged", DOOR_REQ: "-SF3 door request (refill)",
  LC_CLEAR: "-BF2 light curtain at the totes clear", K_BOWL: "-QA1 bowl drive contactor", Y_UNLOCK: "-BG30 solenoid: release the guard locking",
  D_JOB: "PLC -> delta: build one part of type D_T1/D_T0", D_OUT_OK: "PLC -> delta: TOP_FREE", D_CAP_OK: "PLC -> delta: CAP_PICK", D_HOLD: "PLC -> delta: stop at the end of the move (door request)",
};

// ---------------------------------------------------------------- steps (FabKit M1 sequence = the timeline)
export const STEPS = [
  "S0 init: air on (soft start), open the gripper",
  "S1 home check",
  "S2 ready: START",
  "S3 park over the chute (camera view clear)",
  "S4 wait for a part in the nest",
  "S5 inspect (-BF1: type, bore, cap)",
  "S6 OK: tote shuttle to the type, turn 90 deg, open the gate",
  "S6n NG: gate closed",
  "S7 X to the nest",
  "S8 Z down to pick",
  "S9 close the gripper",
  "S10 Z up with the part, turntable back",
  "S11 X to the chute",
  "S12 Z down to place",
  "S13 open the gripper (part slides down the chute)",
  "S14 Z up empty",
  "S15 count",
  "END order complete",
];
export const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.split(" ")[0], i]));
export const PLC_SEQ = [
  ["S0", "set Y_AIR Y_OPEN H_AMBER", "AIR_OK & G_OPEN", "timeout 2 s"],
  ["S1", "reset Y_OPEN", "X_RET & Z_UP & G_OPEN & ROT_0 & !GATE_OPEN", "timeout 3 s"],
  ["S2", "set H_GREEN D_RUN", "START", ""],
  ["S3", "set Y_X", "X_EXT", "timeout 3 s"],
  ["S4", "-", "PART_IN & !PART_OUT & X_EXT & Z_UP", "no timeout: waits for the delta"],
  ["S5", "pulse CAM_TRIG", "PART_OK or PART_NG, type bits", "latch"],
  ["S6", "close the gate if the tote must change; Y_SHA/Y_SHB by type, Y_ROT; then Y_GATE", "shuttle in place & ROT_90, then GATE_OPEN", "timeout 2 s each"],
  ["S6n", "reset Y_GATE", "!GATE_OPEN", "spring = reject"],
  ["S7", "reset Y_X", "X_RET", "timeout 3 s"],
  ["S8", "set Y_Z", "Z_DOWN", "timeout 2 s"],
  ["S9", "set Y_CLOSE", "G_PART", "dwell 0.15 s"],
  ["S10", "reset Y_Z Y_CLOSE Y_ROT", "Z_UP & G_PART", "next part may roll in"],
  ["S11", "set Y_X", "X_EXT & ROT_0", "timeout 3 s"],
  ["S12", "set Y_Z", "Z_DOWN", "timeout 2 s"],
  ["S13", "set Y_OPEN", "G_OPEN", "dwell 0.1 s"],
  ["S14", "reset Y_Z Y_OPEN", "Z_UP", "dwell 0.3 s"],
  ["side", "escapements, cap separator, bowl hysteresis, job dispatcher, door lock", "run on their own", ""],
];

// ---------------------------------------------------------------- delta program (illustrative robot program, PLCopen-like motion)
export const PROGRAM = [
  ["fn", "PROGRAM delta_main          // -MR1 delta: housing + cap -> M1 infeed"],
  ["init", "  Power(ON); Speed(1.6 m/s); Accel(16 m/s2); Out(D_OPEN, ON)"],
  ["do", "  LOOP"],
  ["wjob", "    Out(D_READY, ON); WaitIn(D_JOB); type := In(D_T1)*2 + In(D_T0); Out(D_READY, OFF)"],
  ["jlane", "    Jump(P_lane[type], Z_SAFE)"],
  ["ghouse", "    Grip(); WaitIn(D_GPART, 0.5); IF timeout THEN Error(9101)"],
  ["jassy", "    Jump(P_assy, Z_SAFE); Release(); Out(D_HOUSING_IN, ON)"],
  ["wclamp", "    Jump(P_wait); WaitIn(D_CLAMPED); Out(D_HOUSING_IN, OFF); tries := 0"],
  ["wcap", "    REPEAT WaitIn(D_CAP_OK); Jump(P_cap, Z_SAFE); Grip(); WaitIn(D_GPART, 0.5)"],
  ["jcap", "      Jump(P_assy_cap, Z_SAFE)            // cap 2 mm proud over the housing"],
  ["chk", "      IF NOT In(D_GPART) THEN tries := tries + 1; cap := LOST     // cap slipped out on the way"],
  ["seat", "      ELSE MoveZ(-2 mm, force 40 N); seated := Z in [-2.0, -1.6] mm"],
  ["until", "    UNTIL seated OR tries >= 2       // second loss: the part goes on without a cap (camera NG)"],
  ["rcap", "    Release(); MoveZ(Z_SAFE); Out(D_CAP_DONE, ON); WaitIn(D_CLAMPED) = OFF; Out(D_CAP_DONE, OFF)"],
  ["gpart", "    Jump(P_assy, Z_SAFE); Grip(); WaitIn(D_GPART, 0.5)"],
  ["wout", "    WaitIn(D_OUT_OK); Jump(P_infeed_top, Z_SAFE); Release()"],
  ["done", "    Jump(P_wait, Z_SAFE); Pulse(D_DONE, 0.1 s)"],
  ["loop", "  END_LOOP"],
  ["fend", "END_PROGRAM"],
];
export const LN = Object.fromEntries(PROGRAM.map(([k], i) => [k, i]));

// ---------------------------------------------------------------- runs
// order: the mix the PLC dispatches (type per part); faults change the parts or inject events
export const ORDER = ["steel", "alu", "black", "steel", "alu", "black", "steel", "alu", "black"];
export const RUNS = [
  { id: "normal", label: "Normal run: 9-part mix", fault: null,
    explain: "Normal run: 3 steel, 3 aluminium and 3 black housings. The delta takes a housing from its lane, clamps it in the assembly nest, snaps a brass cap from the bowl feeder onto it and puts the part on the M1 infeed. The M1 inspects it, turns it 90 deg and the gantry drops it through the gate into the tote of its type." },
  { id: "defect", label: "Housing without a bore", fault: { noBore: [3] },
    explain: "The 4th housing (steel) has no centre bore. The camera sees no bore through the cap's hole: PART_NG. The gate stays closed (spring position) and the gantry's part slides over it into the reject bin. 8 good parts, 1 reject." },
  { id: "wrong", label: "Black housing in the steel lane", fault: { wrong: { lane: 0, k: 1, as: "black" } },
    explain: "A black housing was loaded into the steel lane. The delta does not know: it builds what the lane gives. The camera reads the type from the part, so the shuttle sends it to the black tote; the PLC logs the mismatch. Totes: steel 2, aluminium 3, black 4." },
  { id: "empty", label: "Aluminium lane runs empty", fault: { counts: [6, 2, 6] },
    explain: "Only 2 aluminium housings are in their lane. When the third aluminium part is due, PICK1 stays off: the PLC switches the amber lamp on (refill) and dispatches the next type that is available, so the delta never waits on an empty lane. 9 parts: steel 3, aluminium 2, black 4." },
  { id: "escjam", label: "Black lane escapement jams", fault: { escJam: { lane: 2, after: 1 } },
    explain: "After the first black housing the black escapement -MM8 sticks down: ESC2_RET never comes, the next housing cannot roll to the stop. The side sequence times out, the red lamp comes on and the dispatcher sends no new job; the 3 parts already built still finish in the M1." },
  { id: "starve", label: "Bowl feeder runs out of caps", fault: { caps: 5 },
    explain: "The bowl holds only 5 caps. The cap queue empties, TRACK_LOW switches the bowl on, but no cap arrives. After 6 s of running empty the PLC asks for a bowl refill (amber). The delta waits with the 6th housing clamped in the assembly nest: no housing is lost." },
  { id: "capdrop", label: "Cap slips out of the gripper", fault: { capDrop: { 2: 1, 5: 2 } },
    explain: "On part 3 the cap slips out of the delta gripper on the way (D_GPART drops): the program counts one loss and fetches another cap, part 3 is good. On part 6 the cap is lost twice: the program gives up, the housing goes on without a cap, the camera reports the missing cap and the part ends in the reject bin." },
  { id: "door", label: "Refill door opened during the cycle", fault: { door: 4 },
    explain: "After part 4 the operator presses the door request. The PLC sets D_HOLD: the delta finishes its move and stops, the bowl and escapements stop; only then does the guard locking release. The operator opens the door, tops up the lanes, closes it, the lock engages and RESET resumes the cell." },
  { id: "curtain", label: "Light curtain broken at the totes", fault: { curtain: 3 },
    explain: "While part 3 slides down the chute the operator reaches to the totes. LC_CLEAR drops: the shuttle, gate and gantry hold, the delta makes a protective stop. When the hand is out and RESET is pressed, everything resumes." },
];

// ---------------------------------------------------------------- component info (Part tab)
const M1 = "FabKit M1, unchanged";
export const PARTS = {
  delta: ["-MR1", "Delta robot (3 axes), FabKit delta arm links 450 mm", "Picks housings from the three lanes and caps from the bowl's chute, assembles them in the clamped nest and puts the part on the M1 infeed. Shoulder plane 700 mm, upper arms 300 mm, arms at -30 / 90 / 210 deg."],
  dlink: ["-MR1", "Delta parallelogram link (FabKit kit_delta_arm_link)", "Two rods with ball cups and spring retainers; three links make the delta's forearms."],
  gD: ["-MM13", "Delta gripper: parallel gripper 20 (FabKit)", "V-groove fingers for Ø20-40 parts: holds the Ø40 housing and the Ø40 cap. Valve -QM14 is switched by the delta controller."],
  post_l: ["", "M1 portal post", M1], post_r: ["", "M1 portal post", M1], beam: ["", "M1 portal beam", M1], rail_x: ["", "M1 X profile rail", M1], cplate: ["", "M1 Z carriage plate", M1],
  cyl_x: ["-MM1", "X axis: ISO 15552 Ø32 × 200", "Nest -> chute landing. Valve -QM1, sensors X_RET / X_EXT."], cyl_z: ["-MM2", "Z axis: guided cylinder Ø20 × 75", "Valve -QM2, sensors Z_UP / Z_DOWN."],
  gripper: ["-MM3", "M1 gripper: parallel gripper 20", "V-jaw fingers for Ø40 parts. Bistable valve -QM3."], finger_l: ["-MM3", "V-jaw finger", ""], finger_r: ["-MM3", "V-jaw finger", ""],
  rot_n: ["-MM4", "Orienting turntable (FabKit M1)", "Turns good parts 90 deg before the gantry picks them. Valve -QM5."], rot_g: ["-MM5", "Chute gate (FabKit M1)", "Spring position closed: parts slide over it into the reject bin. Only a good camera verdict opens it (fail-safe)."],
  lane_in: ["-WG1", "M1 gravity infeed lane (FabKit)", "Buffers up to 13 parts between the delta and the M1 gantry; slot 0 is the turntable nest."], infeedExt: ["-WG1", "Infeed lane extension", "Continues the M1 lane at its 10 deg slope to the delta's flat loading pad. -BG12 TOP_FREE watches the pad."],
  chute: ["", "M1 outfeed chute with gate", M1], cam: ["-BF1", "Smart camera with ring light (FabKit M1)", "Reads the housing type, the bore through the cap's hole and the cap."],
  bin0: ["-WB1", "Tote: steel housings", "On the 3-position shuttle under the gate."], bin1: ["-WB2", "Tote: aluminium housings", ""], bin2: ["-WB3", "Tote: black housings", ""], bin_r: ["-WB4", "Reject bin (FabKit M1)", ""],
  shA: ["-MM11", "Tote shuttle A: ISO 15552 Ø32 × 100", "Fixed under the plate. A out = tote 2 under the gate."], shB: ["-MM12", "Tote shuttle B: ISO 15552 Ø32 × 100", "Rides on A's rod: A and B out = tote 3. Two 2-position cylinders in tandem give 3 positions."],
  shRail: ["", "Profile rail guide 15 × 480 (FabKit)", "Carries the three totes under the plate."],
  lane0: ["-WG2", "Steel lane: FabKit gravity feed lane (copy of the M1 lane)", "6 housings; the stop and -BG20 at the low end."], lane1: ["-WG2", "Aluminium lane", ""], lane2: ["-WG2", "Black lane", ""],
  esc0: ["-MM6", "Escapement steel: guided cylinder Ø16 × 25", "Holds the second housing down while the delta takes the first; released, the queue rolls on one place."], esc1: ["-MM7", "Escapement aluminium", ""], esc2: ["-MM8", "Escapement black", ""],
  bowl: ["-WG4", "Vibratory bowl feeder d250 (FabKit kit)", "Feeds brass caps onto the outlet chute. Drive -QA1 runs while the queue is below TRACK_FULL and starts again at TRACK_LOW."],
  capChute: ["-WG5", "Cap outlet chute (FabKit reject chute kit, scaled)", "Caps slide to the end stop; -BG26 CAP_PICK, -BG27 TRACK_LOW, -BG28 TRACK_FULL."],
  sep: ["-MM9", "Cap separator: guided cylinder Ø16 × 25", "Holds the second cap down while the delta takes the first."],
  clamp: ["-MM10", "Assembly clamp: guided cylinder Ø16 × 25", "Clamps the housing against the V-block while the delta snaps the cap on."], assy: ["", "Assembly nest with V-block", "-BG29 ASSY_PART."],
  vt: ["-QM0", "M1 valve terminal, 5 stations (FabKit M1)", "QM1-QM5: X, Z, gripper, gate, turntable."], y1: ["-QM1", "", ""], mvB: ["-QM0B", "Valve manifold ISO 15407-1, 8 stations", "Escapements, separator, clamp, shuttle, delta gripper."],
  frl: ["-AZ1", "Air service unit (FabKit M1)", ""], dv: ["-QM6", "Soft-start / dump valve (FabKit M1)", "Coil Y_AIR from the E-stop-switched group; pressure switch AIR_OK."],
  cab: ["+UC1", "M1 control cabinet (FabKit M1)", "PLC -KF1, PSU, MCB, terminals."], kf1: ["-KF1", "Compact PLC (FabKit M1)", "M1 sequence S0-S17 plus the shuttle, door lock and delta handshake."],
  cab2: ["+UC2", "Feeder cabinet 300 × 300 × 150 (FabKit)", "Remote I/O -KF2, bowl contactor -QA1, MCB -FC2."], kf2: ["-KF2", "Compact PLC used as remote I/O", "Lanes, cap chute, assembly nest, shuttle sensors; escapements, separator, clamp, bowl."],
  qa1: ["-QA1", "Contactor 9 A, 24 V DC coil (FabKit)", "Switches the bowl drive."], fc2: ["-FC2", "MCB C6 (FabKit)", ""],
  stack: ["-PF1", "Stack light (FabKit M1)", ""], estop: ["-SF1", "E-stop (FabKit M1)", ""], buttons: ["-SF2", "START / RESET (FabKit M1)", ""],
  lcTX: ["-BF2", "Safety light curtain, emitter (FabKit)", "Guards the totes and the reject bin."], lcRX: ["-BF2", "Safety light curtain, receiver", ""],
  guard: ["-BG30", "Hinged polycarbonate refill door (FabKit kit)", "Refill access to the lanes and the bowl. Guard locking releases only after the delta has stopped."], lock: ["-BG30", "Interlock switch with guard locking (FabKit)", ""],
  housing: ["", "Housing Ø40 × 25", "Steel, aluminium or black anodised; Ø14 centre bore."], cap: ["", "Brass cap Ø40 × 8", "Snaps 2 mm down over the housing; Ø16 hole shows the bore."],
  frame: ["", "Delta frame: slot-8 profiles (FabKit)", "Posts on the table legs, 40 × 80 beams along y, 40 × 40 cross beams."],
};

// ---------------------------------------------------------------- quiz
export const QUIZ = [
  { q: "Which device decides which tote a part goes into?", answer: ["cam"], hint: "It looks at the turntable nest.", explain: "The camera -BF1 reads the type from the part itself (CAM_T0 / CAM_T1); the PLC moves the tote shuttle accordingly. The lane the part came from does not matter." },
  { q: "Which cylinder gives the tote shuttle its third position?", answer: ["shB"], hint: "It rides on the other one.", explain: "-MM12 rides on -MM11's rod: A out = tote 2, A and B out = tote 3." },
  { q: "Which actuator keeps an NG part out of the good totes?", answer: ["rot_g", "gate"], hint: "On the M1 chute.", explain: "The gate -MM5: its spring position is closed, so an NG part (or any part when the air fails) slides over it into the reject bin." },
  { q: "What lets the delta and the M1 gantry work without waiting for each other?", answer: ["lane_in", "infeedExt"], hint: "It holds up to 13 parts.", explain: "The M1 infeed lane with its extension is a buffer: the delta only needs TOP_FREE, the gantry only PART_IN." },
  { q: "Which component switches the bowl feeder on and off?", answer: ["qa1"], hint: "In the feeder cabinet.", explain: "The contactor -QA1, driven by K_BOWL: on at TRACK_LOW, off at TRACK_FULL (hysteresis)." },
  { q: "Which cylinder lets one housing at a time roll to the steel lane's stop?", answer: ["esc0"], hint: "Above the steel lane.", explain: "The escapement -MM6 holds the second housing down; released, the queue rolls on by one place." },
  { q: "What stops the operator opening the refill door while the delta moves?", answer: ["lock", "guard"], hint: "Guard locking.", explain: "The interlock switch -BG30 keeps the door locked until the delta reports D_STOPPED; only then does the PLC energise Y_UNLOCK." },
];
export { TYPES };
