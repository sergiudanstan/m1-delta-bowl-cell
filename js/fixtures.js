// Fixture positions shared by the station builder, the page and the clearance model: lane escapements
// (guided 16 x 25 over slot 2 with a hold-down pad reaching slot 1) and the cap separator (horizontal pin from the
// chute's side wall onto the second cap).
import { LANES, laneSlot, CAPTRACK, CAP } from "./layout.js";

export const ESC_Z = laneSlot(LANES[0], 1)[2] + 0.033 + 0.006 + 0.069;    // cylinder origin: pad 6 mm above the second housing
export const ESC_TOP = ESC_Z + 0.006;
export const escPos = (i) => { const s2 = laneSlot(LANES[i], 2); return [s2[0], s2[1], ESC_Z]; };
// cap chute frame: u along the chute (up), n horizontal across it (to the left looking up the chute)
const d = CAPTRACK.start.map((v, j) => v - CAPTRACK.end[j]), Lh = Math.hypot(d[0], d[1]);
export const CHUTE_U = [d[0] / Lh, d[1] / Lh], CHUTE_N = [-d[1] / Lh, d[0] / Lh];
export const SEP_AT = (() => { const s = 0.020 + 0.042, L = Math.hypot(...d); return CAPTRACK.end.map((v, j) => v + d[j] / L * s); })();   // slot 1 cap centre (bottom)
export const SEP_OFF = CAP.d / 2 + 0.006 + 0.069;                         // pin face 6 mm from the cap edge when retracted
export const sepPos = () => [SEP_AT[0] + CHUTE_N[0] * SEP_OFF, SEP_AT[1] + CHUTE_N[1] * SEP_OFF, SEP_AT[2] + CAP.h / 2];
export const SEP_YAW = Math.atan2(-CHUTE_N[1], -CHUTE_N[0]);              // the pin pushes towards the chute
export const SEP_BOX = (() => { const p = sepPos(), r = 0.045; return [[p[0] - r, p[1] - r, p[2] - 0.03], [p[0] + r, p[1] + r, p[2] + 0.03]]; })();
