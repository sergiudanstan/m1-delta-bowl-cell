// Layout of the M1 + delta cell. Metres, Z up. Origin: centre of the 1.6 x 0.9 m plate top, +x to the right
// (feeders), -y to the operator. The FabKit M1 station is used unchanged on the left, moved by M1.dx / M1.dy.
export const deg = Math.PI / 180;
export const PLATE = { w: 1.6, d: 0.9, t: 0.015, legH: 0.85 };
export const M1 = { dx: -0.25, dy: 0.05 };
export const m1 = (x, y, z = 0) => [x + M1.dx, y + M1.dy, z];          // FabKit M1 machine frame -> cell

// ---------------------------------------------------------------- parts
export const TYPES = ["steel", "alu", "black"];                       // housing types = lanes 0..2 = totes 0..2
export const TYPE_NAME = { steel: "steel housing", alu: "aluminium housing", black: "black anodised housing" };
export const HOUSING = { d: 0.040, h: 0.025, bore: 0.014 };
export const CAP = { d: 0.040, h: 0.008, hole: 0.016, proud: 0.002 };   // brass cap, snaps 2 mm down onto the housing
export const PART_H = HOUSING.h + CAP.h;                               // assembled part

// ---------------------------------------------------------------- FabKit M1 station (cell frame)
// M1 infeed lane slots (part bottom centre, tilt about y): slot 0 = turntable nest, 1.. up the 10 deg lane.
// Slots 1-5 are the FabKit lane; 6-13 run on the infeed extension the delta loads at the top.
const LANE_PITCH = 0.04333, LANE_DZ = 0.00764;
export const NEST = { xy: m1(-0.05, 0.026), top: 0.042 };
export const INFEED = { slots: Array.from({ length: 15 }, (_, k) => k === 0 ? [...m1(-0.05, 0.026, 0.042), 0]
  : [...m1(-0.00629 + LANE_PITCH * (k - 1), 0.026, 0.04822 + LANE_DZ * (k - 1)), -10 * deg]), ext: [m1(0.221, 0)[0], m1(0.60, 0)[0]] };
INFEED.slots[INFEED.slots.length - 1] = [...INFEED.slots[INFEED.slots.length - 2].slice(0, 2), INFEED.slots[INFEED.slots.length - 2][2] + 0.010, 0].map((v, i) => (i === 0 ? v + LANE_PITCH : v));   // flat loading pad at the top
export const TOP = INFEED.slots.length - 1;                           // the delta places at the top slot
export const GANTRY = { xStroke: 0.200, zStroke: 0.075 };             // X: nest -> chute landing, Z: 75 mm down
export const CHUTE = { land: m1(-0.25, 0.026), landBottom: 0.0416, slope: 13 * deg, mu: 0.12, dropAt: 0.040, exit: 0.108 };
export const TOTES = { drop: m1(-0.272, 0.026), floor: -0.105, w: [0.128, 0.088], pitch: 0.100 };   // three bins on the shuttle
export const BIN = { c: m1(-0.434, -0.040), floor: -0.105 };          // reject bin (-WB4), M1 position
// tote shuttle (under the plate): carriage moves +y; bin k is under the drop at position k
export const SHUTTLE = { x: TOTES.drop[0], y0: TOTES.drop[1], step: 0.100, railZ: -0.150, cylX: TOTES.drop[0] + 0.095, cylZ: -0.128, rodRet: 0.227 };
SHUTTLE.cylRearY = SHUTTLE.y0 - 2 * SHUTTLE.rodRet - 0.010;           // cylinder A rear face; B rides on A's rod
export const binY = (k, pos) => SHUTTLE.y0 + SHUTTLE.step * pos - SHUTTLE.step * k;

// ---------------------------------------------------------------- feeders (right side)
// three FabKit gravity feed lanes (copies of the M1 lane), pick pad at the low end, hold-back escapement on slot 1
export const LANES = TYPES.map((type, i) => ({ type, x: 0.40, y: -0.04 - 0.11 * i, n: 6 }));
export const laneSlot = (L, k) => k === 0 ? [L.x, L.y, 0.042, 0] : [L.x + 0.04371 + LANE_PITCH * (k - 1), L.y, 0.04822 + LANE_DZ * (k - 1), -10 * deg];
export const ASSY = { x: 0.27, y: -0.10, top: 0.042 };                // assembly nest with clamp -MM5
export const BOWL = { x: 0.66, y: 0.30, rim: 0.265, n: 14 };          // FabKit vibratory bowl feeder d250 on the plate
export const CAPTRACK = { end: [0.42, 0.11, 0.160], start: [0.545, 0.215, 0.250], n: 6 };   // cap chute: caps queue at the end stop

// ---------------------------------------------------------------- delta robot -MR1 (FabKit delta arm links, links 450 mm)
export const DELTA = {
  c: [0.34, -0.07], H: 0.70, rb: 0.14, re: 0.07, L1: 0.30, L2: 0.45, phi: [-30, 90, 210].map((a) => a * deg),
  lim: [-35 * deg, 85 * deg], tool: 0.149,                 // shoulder plane, joint range; platform joint plane -> grip point
  rodGap: 0.090,                                          // spacing of the two rods of a parallelogram
  zSafe: 0.215, v: 1.6, a: 16,                            // travel height (grip point), Cartesian speed and acceleration
};
export const FRAME = { x: [-0.12, 0.78], y: [-0.43, 0.43], zBeam: [0.775, 0.855], cross: [-0.19, 0.05] };   // delta frame on the table legs

// ---------------------------------------------------------------- pneumatics, electrics, safety
export const MANIFOLD = [0.22, 0.21];                                 // FabKit ISO 15407 8-station manifold (feeders, shuttle, delta gripper)
export const CAB2 = { x: 0.27, y: 0.355 };                            // feeder cabinet +UC2 300 x 300 x 150 (back)
export const CURTAIN = { y: -0.415, x0: -0.78, x1: -0.33 };           // light curtain in front of the totes
export const DOOR = { x: 0.795, y0: -0.36, y1: 0.08 };                // hinged refill door on the right side
export const PANEL = { estop: [-0.25, -0.36], buttons: [-0.15, -0.36] };
