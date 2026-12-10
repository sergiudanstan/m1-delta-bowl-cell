// Live ISO 1219-1 circuit diagram generated from the valve list in data.js, plus the P&ID / control overview.
import { VALVES, ACTUATORS } from "./data.js";

const NS = "http://www.w3.org/2000/svg";
const C = { air: "#22d3ee", exh: "#c084fc", vent: "#5c5048", trap: "#fb923c", coil: "#facc15", on: "#4ade80", off: "#2e2824", sym: "#a39a92", txt: "#ddd4cc", dim: "#b3a89f", hi: "#facc15" };
export const ACT_INST = { gx: "cyl_x", gz: "cyl_z", g: "gripper", rot: "rot_n", gate: "rot_g", esc0: "esc0", esc1: "esc1", esc2: "esc2", sep: "sep", clamp: "clamp", shA: "shA", shB: "shB", gD: "gD" };
const JAW = (k) => !!ACTUATORS[k]?.jaw;
const NA = VALVES.filter((v) => v.mf === "T").length, PITCH = 116, X0 = 330, VY = 330, AY = 120, W = X0 + VALVES.length * PITCH + 120, H = 460;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x, y, s, c = "t", a = "middle") => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${esc(s)}</text>`;

function valveSym(v, x) {
  const n = v.type === "C" ? 3 : 2, w = 30, h = 26, g = [];
  const sq = (i) => {
    const sx = i * w, kind = n === 3 ? ["a", "c", "b"][i] : ["b", "a"][i];   // left square = coil 14 position
    let inner;
    if (kind === "c") inner = `<path d="M${sx + 8},${h}v-8M${sx + 4},${h - 8}h8M${sx + 22},${h}v-8M${sx + 18},${h - 8}h8M${sx + 8},0v8M${sx + 4},8h8M${sx + 22},0v8M${sx + 18},8h8" class="sym"/>`;
    else if (kind === "b") inner = `<path d="M${sx + 15},${h}L${sx + 6},2M${sx + 24},2L${sx + 24},${h}" class="sym" marker-end="url(#ah)"/>`;
    else inner = `<path d="M${sx + 15},${h}L${sx + 24},2M${sx + 6},2L${sx + 6},${h}" class="sym" marker-end="url(#ah)"/>`;
    return `<g><rect x="${sx}" width="${w}" height="${h}" class="sq" data-sq="${kind}"/>${inner}</g>`;
  };
  for (let i = 0; i < n; i++) g.push(sq(i));
  const wtot = n * w;
  const coilL = `<g data-coil="${v.coils.c14 || ""}"><rect x="-14" y="6" width="12" height="14" class="coil"/><path d="M-14,20L-2,6" class="sym"/></g>`;
  const right = v.coils.c12 ? `<g data-coil="${v.coils.c12}"><rect x="${wtot + 2}" y="6" width="12" height="14" class="coil"/><path d="M${wtot + 2},20L${wtot + 14},6" class="sym"/></g>`
    : `<path d="M${wtot},13h4l2,-5 3,10 3,-10 3,10 2,-5h3" class="sym"/>`;
  return `<g transform="translate(${x - 15},${VY})"><g class="spool" data-v="${v.id}">${g.join("")}${coilL}${right}</g></g>`;
}
function actSym(k, a, x) {
  const tag = a.tag, y = AY;
  let body;
  if (JAW(k)) body = `<rect x="-26" y="-14" width="52" height="28" class="act"/><path d="M-12,-14v-12h-8M12,-14v-12h8" class="sym" data-jaw="${k}"/>`;
  else body = `<rect x="-36" y="-12" width="72" height="24" class="act"/><g data-rod="${k}"><rect x="-30" y="-12" width="5" height="24" class="piston"/><path d="M-25,0H44" class="rod"/></g>`;
  const lab = a.title.split(":")[0];
  return `<g transform="translate(${x},${y})" data-inst="${ACT_INST[k]}" class="pick">${body}${T(0, -34, tag, "g")}${T(0, 30, lab.length > 24 ? lab.slice(0, 23) + "…" : lab, "d")}</g>`;
}

export function createIso(container, { onPick } = {}) {
  const parts = [];
  // supply: source, FRL -AZ1, dump valve -QM0, bus
  parts.push(`<g data-inst="frl" class="pick"><circle cx="40" cy="${VY + 70}" r="9" class="sym"/><path d="M36,${VY + 66}l8,4 -8,4z" fill="${C.sym}"/>
    <rect x="70" y="${VY + 52}" width="70" height="36" rx="3" class="box"/>${T(105, VY + 74, "-AZ1 FRL", "d")}</g>
    <g data-inst="dv" class="pick"><rect x="170" y="${VY + 52}" width="64" height="36" rx="3" class="box"/>${T(202, VY + 68, "-QM6", "g")}${T(202, VY + 81, "dump / soft start", "d")}</g>`);
  parts.push(`<path data-line="T00" d="M49,${VY + 70}H70M140,${VY + 70}H170" class="ln"/><path data-line="T01" d="M234,${VY + 70}H${X0 - 40}V${VY + 60}H${X0 + NA * PITCH - 40}" class="ln"/>`);
  parts.push(`<path data-line="T01B" d="M${X0 + NA * PITCH - 40},${VY + 60}H${X0 + VALVES.length * PITCH - 40}" class="ln"/>`);
  parts.push(`<g data-inst="vt" class="pick"><rect x="${X0 - 55}" y="${VY - 18}" width="${NA * PITCH}" height="96" rx="4" class="mf"/>${T(X0 - 48, VY + 92, `-QM0 FabKit M1 valve terminal, ${NA} stations: X, Z, gripper, gate, turntable`, "d", "start")}</g>`);
  parts.push(`<g data-inst="mvB" class="pick"><rect x="${X0 + NA * PITCH - 55}" y="${VY - 18}" width="${(VALVES.length - NA) * PITCH}" height="96" rx="4" class="mf"/>${T(X0 + NA * PITCH - 48, VY + 92, "-QM0B feeder manifold, 8 stations: escapements, separator, clamp, tote shuttle, delta gripper", "d", "start")}</g>`);
  VALVES.forEach((v, i) => {
    const x = X0 + i * PITCH;
    parts.push(`<g data-inst="${v.id}" class="pick">${valveSym(v, x)}${T(x, VY + 44, v.tag, "g")}${T(x, VY - 26, v.type === "C" ? "5/3 CC" : v.type === "D" ? "5/2 bistable" : v.type === "F" ? "5/2 as 3/2" : "5/2", "d")}</g>`);
    parts.push(`<path d="M${x},${VY + 26}V${VY + 60}" class="ln" data-line="${v.mf === "T" ? "T01" : "T01B"}"/>`);
    const a = ACTUATORS[v.act];
    if (a) {
      parts.push(actSym(v.act, a, x));
      const pA = JAW(v.act) ? v.out2 : v.out4, pB = pA === v.out4 ? v.out2 : v.out4;
      parts.push(`<path data-line="${pA}" d="M${x - 8},${VY}V${AY + 60}H${x - 24}V${AY + 12}" class="ln"/>${T(x - 12, VY - 6, pA, "p", "end")}`);
      if (pB) parts.push(`<path data-line="${pB}" d="M${x + 8},${VY}V${AY + 48}H${x + 24}V${AY + 12}" class="ln"/>${T(x + 12, VY - 6, pB, "p", "start")}`);
      const sens = Object.values(a.sensors);
      parts.push(`<g>${sens.map((s, j) => `<g data-sens="${s}"><rect x="${x + 28}" y="${AY + 50 + j * 13}" width="10" height="8" class="sens"/></g>${T(x + 41, AY + 57 + j * 13, s, "p", "start")}`).join("")}</g>`);   // one row per sensor, right of the tubes
    }
  });
  container.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="iso" preserveAspectRatio="xMidYMid meet">
  <style>.iso text{font-family:system-ui,sans-serif;pointer-events:none}.iso .t{fill:${C.txt};font-size:11px}.iso .d{fill:${C.dim};font-size:10px}.iso .p{fill:${C.dim};font-size:8.5px}
  .iso .g{fill:#f1ebe5;font-size:11.5px;font-weight:600}.iso .o{fill:#fbbf24;font-size:12px;font-weight:600}.iso .sym{fill:none;stroke:${C.sym};stroke-width:1.3}
  .iso .sq{fill:#151210;stroke:#6b5d52;stroke-width:1.3}.iso .sq.on{fill:#3a2a1a;stroke:#f1ebe5}.iso .coil{fill:${C.off};stroke:${C.sym}}.iso .coil.on{fill:${C.coil}}
  .iso .act{fill:#1d1916;stroke:${C.sym};stroke-width:1.4}.iso .piston{fill:${C.sym}}.iso .rod{stroke:${C.sym};stroke-width:3}.iso .sens{fill:${C.off};stroke:${C.dim}}.iso .sens.on{fill:${C.on}}
  .iso .ln{fill:none;stroke:${C.vent};stroke-width:2}.iso .box{fill:#1d1916;stroke:${C.sym}}.iso .mf{fill:none;stroke:#6b5d52;stroke-dasharray:5 4}.iso .pick{cursor:pointer}.iso .hl{filter:drop-shadow(0 0 4px ${C.hi})}</style>
  <defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L6,3L0,6z" fill="${C.sym}"/></marker></defs>
  <rect width="${W}" height="${H}" fill="#151210"/><g id="vp">${parts.join("")}</g></svg>`;
  const svg = container.querySelector("svg");
  const lines = [...svg.querySelectorAll("[data-line]")], spools = [...svg.querySelectorAll(".spool")];
  const coils = [...svg.querySelectorAll("[data-coil]")], sens = [...svg.querySelectorAll("[data-sens]")], rods = [...svg.querySelectorAll("[data-rod]")];
  let vb = [0, 0, W, H]; const apply = () => svg.setAttribute("viewBox", vb.map((n) => n.toFixed(1)).join(" "));
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const mx = vb[0] + (e.clientX - r.left) / r.width * vb[2], my = vb[1] + (e.clientY - r.top) / r.height * vb[3];
    vb = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k]; apply(); }, { passive: false });
  let drag = null;
  svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, vb: vb.slice(), moved: false }; });
  svg.addEventListener("pointermove", (e) => { if (!drag) return; const r = svg.getBoundingClientRect(); const dx = (e.clientX - drag.x) / r.width * vb[2], dy = (e.clientY - drag.y) / r.height * vb[3];
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true; vb = [drag.vb[0] - dx, drag.vb[1] - dy, vb[2], vb[3]]; apply(); });
  svg.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (d && !d.moved) { const g = e.target.closest("[data-inst],[data-line]"); if (g && onPick) onPick(g.dataset.inst || "line:" + g.dataset.line); } });
  return {
    update(st) {
      for (const l of lines) { const s = st.lines[l.dataset.line] || "vent"; l.style.stroke = C[s] || C.vent; l.style.strokeWidth = s === "vent" ? 1.6 : 2.4; }
      for (const sp of spools) {
        const v = VALVES.find((x) => x.id === sp.dataset.v), pos = st.spool[v.id], n = v.type === "C" ? 3 : 2;
        const idx = n === 3 ? { a: 0, c: 1, b: 2 }[pos] : pos === "b" ? 0 : 1;
        const shift = n === 3 ? (1 - idx) * 30 : (idx === 0 ? 0 : -30) + 15;
        sp.setAttribute("transform", `translate(${shift},0)`);
        sp.querySelectorAll(".sq").forEach((q) => q.classList.toggle("on", q.dataset.sq === pos));
      }
      for (const c of coils) c.querySelector("rect").classList.toggle("on", !!st.io(c.dataset.coil));
      for (const s of sens) s.querySelector("rect").classList.toggle("on", !!st.io(s.dataset.sens));
      for (const r of rods) { const x = st.act[r.dataset.rod] ?? 0; r.setAttribute("transform", `translate(${(x * 40).toFixed(1)},0)`); }
    },
    highlight(inst) { svg.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl")); if (inst) svg.querySelectorAll(`[data-inst="${inst}"]`).forEach((e) => e.classList.add("hl")); },
    fit() { vb = [0, 0, W, H]; apply(); },
  };
}

export function pidSvg() {
  const bx = (x, y, w, h, t, lines = [], cls = "b") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="${cls}"/><text x="${x + 10}" y="${y + 20}" class="h2">${esc(t)}</text>${lines.map((l, i) => `<text x="${x + 10}" y="${y + 38 + i * 15}" class="d">${esc(l)}</text>`).join("")}`;
  const ar = (d, c = "#22d3ee") => `<path d="${d}" stroke="${c}" stroke-width="2" fill="none" marker-end="url(#pm)"/>`;
  const sig = (d) => ar(d, "#4ade80");
  return `<svg xmlns="${NS}" viewBox="0 0 1500 900" width="100%" style="display:block;background:#151210" class="pid">
  <style>.pid text{font-family:system-ui,sans-serif}.pid .h{fill:#f1ebe5;font-size:18px;font-weight:600}.pid .h2{fill:#f1ebe5;font-size:13px;font-weight:600}.pid .d{fill:#b3a89f;font-size:11.5px}.pid .b{fill:#1d1916;stroke:#a39a92}.pid .r{fill:#1d1916;stroke:#f0a050;stroke-dasharray:6 4}</style>
  <defs><marker id="pm" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8z" fill="context-stroke"/></marker></defs>
  <text x="30" y="40" class="h">M1 + delta cell - P&amp;ID / control overview</text>
  ${bx(30, 80, 150, 70, "-AZ1 FRL (FabKit M1)", ["filter, regulator 6 bar", "lockable shut-off"])}${bx(220, 80, 160, 70, "-QM6 dump valve", ["soft start, AIR_OK KF1 DI17", "coil Y_AIR KF1 DO10"])}
  ${ar("M180,115H220")}${ar("M380,105H430")}${ar("M380,125H410V330H430")}
  ${bx(430, 60, 300, 200, "-QM0 FabKit M1 valve terminal (5)", ["QM1 X axis -> MM1 ISO 15552 Ø32×200", "QM2 Z axis -> MM2 guided Ø20×75", "QM3 gripper (bistable) -> MM3", "QM4 chute gate -> MM5 (spring = closed:", "   NG parts slide to the reject bin)", "QM5 turntable -> MM4 (90 deg)"])}
  ${bx(430, 300, 300, 200, "-QM0B feeder manifold (8)", ["QM7-QM9 lane escapements -> MM6-MM8", "   guided Ø16×25 hold-down pins", "QM10 cap separator -> MM9", "QM11 assembly clamp -> MM10", "QM12 / QM13 tote shuttle -> MM11 / MM12", "   ISO 15552 Ø32×100 in tandem", "QM14 delta gripper (bistable) -> MM13"])}
  ${bx(800, 60, 270, 120, "FabKit M1 station", ["X_RET/EXT, Z_UP/DOWN, G_PART/G_OPEN", "PART_IN (nest), PART_OUT (chute)", "ROT_0/90, GATE_OPEN", "-BF1 camera: OK/NG + type bits"])}
  ${bx(800, 200, 270, 130, "Feeders", ["PICK0-2 / LOW0-2 three lanes", "ESC0-2 RET/EXT, SEP RET/EXT", "CAP_PICK, TRACK_LOW, TRACK_FULL", "-QA1 bowl drive K_BOWL (hysteresis)"])}
  ${bx(800, 350, 270, 110, "Assembly nest, shuttle, door", ["ASSY_PART, CLAMPED / UNCLAMPED", "SHA/SHB RET/EXT -> tote 1/2/3", "DOOR_CLOSED / DOOR_LOCKED, Y_UNLOCK", "-BF2 light curtain LC_CLEAR"])}
  ${ar("M730,140H800")}${ar("M730,380H765V250H800")}${ar("M730,420H800")}
  ${bx(1150, 80, 300, 270, "-KF1 PLC (FabKit M1) + -KF2 remote I/O", ["M1 sequence S0-S17 (as FabKit)", "S6: tote shuttle to the camera type", "side sequences: 3 escapements, cap", "   separator, bowl, job dispatcher, door", "job: D_JOB + type -> delta", "D_HOUSING_IN -> clamp -> D_CLAMPED", "D_CAP_DONE -> unclamp", "TOP_FREE -> D_OUT_OK", "door request: D_HOLD, D_STOPPED -> unlock"])}
  ${bx(1150, 400, 300, 190, "-MR1 delta controller", ["3 axes, FabKit links 450 mm", "network image with -KF1", "local Out 8/9 -> QM14 gripper", "local In 8/9 <- gripper sensors", "protective stop on LC_CLEAR off", "D_HOLD: stops at the end of the move"])}
  ${sig("M1070,120H1150")}${sig("M1070,260H1150")}${sig("M1070,400H1110V330H1150")}${sig("M1300,350V400")}
  ${bx(30, 610, 1420, 130, "Cycle (about 3.7 s per part, simulated)", ["delta: housing from the lane of the requested type -> assembly nest -> clamp -> brass cap from the bowl chute snapped on (force-limited, 2 mm) -> unclamp -> part onto the M1 infeed top",
    "M1 infeed lane (FabKit lane + extension, 10 deg) buffers up to 13 parts -> turntable nest (PART_IN) -> camera: type, bore through the cap, cap seated",
    "OK: tote shuttle to the tote of the type, turntable 90 deg, gate open | NG: gate closed | gantry X/Z puts the part on the chute landing -> tote or reject bin",
    "in parallel: escapements and separator release one part at a time, the bowl runs between TRACK_LOW and TRACK_FULL"], "r")}
  </svg>`;
}
