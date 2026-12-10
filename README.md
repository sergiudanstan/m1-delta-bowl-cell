# M1 + delta cell — FabKit M1, a delta robot, three gravity lanes and a vibratory bowl feeder

Interactive browser demo of an assembly-and-sorting cell built around the **FabKit M1** pick-and-place station on a
1.6 × 0.9 m table. A **3-axis delta robot** takes housings of three types from **three FabKit gravity lanes**, snaps a brass
cap from a **FabKit vibratory bowl feeder** onto each one in a clamped assembly nest and puts the part on the M1 infeed. The
**M1 runs as FabKit designed it**: turntable nest, smart camera, 90° turn, pneumatic X/Z gantry, chute with a fail-safe gate.
Under the gate a **3-position tote shuttle** sorts the parts by the type the camera reads. Air view, electrical view, live
ISO 1219 diagram, P&ID, PLC / remote I/O / delta I/O, the delta program, sequence, order, a timing chart, quiz and nine runs
with faults.

**Live:** https://sergiudanstan.github.io/m1-delta-bowl-cell/

Locally: open `Open demo.command` (macOS), or run `python3 -m http.server 8799 --bind 127.0.0.1` in this folder and visit
http://127.0.0.1:8799/. Tests: `npm ci --ignore-scripts && npm test && npm run test:smoke` (see CONTRIBUTING.md).

## The cell

1. **Three gravity lanes** (copies of the FabKit M1 lane) hold steel, aluminium and black anodised housings Ø40 × 25. A guided
   Ø16 × 25 escapement holds the second housing down; when the delta has taken the first one, the PLC releases it and the
   queue rolls on by one place.
2. **Vibratory bowl feeder** (FabKit kit, d250) feeds brass caps Ø40 × 8 down an outlet chute (FabKit reject-chute kit, scaled)
   to a stop. The drive (contactor -QA1) runs between TRACK_LOW and TRACK_FULL; a horizontal separator pin holds the second cap.
3. **Delta robot -MR1** on a slot-8 frame: three arms, FabKit delta arm links (450 mm), parallel gripper 20 with V-groove
   fingers. Per part: housing from the lane the PLC asks for → assembly nest → the PLC clamps it → cap from the chute, put on
   2 mm proud and snapped down with a force-limited move → unclamp → the assembled part onto the M1 infeed.
4. **M1 infeed**: the FabKit lane plus an extension at the same 10° slope; it buffers up to 13 parts between the delta and the
   M1, so neither waits for the other (the Timing tab shows who is the bottleneck).
5. **FabKit M1 station, unchanged**: the part rolls into the turntable nest, the camera -BF1 checks the bore through the cap's
   hole and the cap and reads the type; good parts are turned 90°; the X/Z gantry puts the part on the chute landing.
6. **Sorting**: for a good part the PLC moves the tote shuttle (two ISO 15552 Ø32 × 100 in tandem under the plate) to the
   tote of the camera's type, then opens the gate; the gate's spring position is closed, so a rejected part — or any part
   when the air fails — slides over it into the reject bin.
7. **Safety**: light curtain at the totes (gantry, shuttle and gate hold, the delta makes a protective stop); hinged
   polycarbonate refill door (FabKit kit) with a guard-locking interlock switch that releases only after the delta has
   stopped; E-stop and dump valve from the M1.

Valves: the M1's own 5-station terminal plus an 8-station ISO 15407 manifold. Controls: the M1 PLC -KF1, a second compact PLC
-KF2 as remote I/O in the feeder cabinet +UC2, and the delta controller on the PLC network. Simulated cycle about 3.7 s per part.

## Runs

Normal (9-part mix: 3 / 3 / 3) · housing without a bore: camera NG, reject bin · black housing in the steel lane: sorted by the
camera into the black tote, mismatch logged · aluminium lane runs empty: amber, the dispatcher skips the type · black lane
escapement jams: timeout, red · bowl runs out of caps: amber, the 6th housing waits clamped · cap slips out of the gripper:
one retry recovers, two losses send the part on without a cap to the reject bin · refill door during the cycle: delta stops,
lock releases, refill, lock, RESET · light curtain broken at the totes: hold and RESET.

## Files

- `js/sim.js` — simulator: the FabKit M1 sequence S0–S17, side sequences (3 escapements, cap separator, bowl hysteresis, job
  dispatcher, door lock), the delta program, a generic valve / cylinder model, the camera and every part.
  `js/data.js` — valves, actuators, I/O, steps, the delta program, runs, part info, quiz.
- `js/kin.js` — delta IK / FK and Cartesian jump moves. `js/layout.js`, `js/fixtures.js` — layout of the cell.
- `js/clearance.js` — clearance model: the delta's upper arms, both rods of every parallelogram, platform, gripper and held
  part against the M1 portal and moving gantry, the frame, feeders and cabinets.
- `js/iso.js` — ISO 1219 diagram and P&ID. `js/app.js` — the 3D page.
- `tools/fetch_components.mjs` downloads the FabKit catalogue parts and asset kits; `tools/build_station.mjs` builds
  `assets/station.glb` and `assets/ports.json` from them and from `FabKit_M1_machine.glb` (FabKit M1 engineering documents).
- `tests/run.mjs` — 110 checks (IK / FK, joint limits, clearance ≥ 10 mm, fail-safe sorting by type, one cap per good part,
  bowl hysteresis, guard locking, shuttle only with the gate closed, every fault run); `--perturb` ignores the camera verdict
  and must fail. `tests/smoke.mjs` — headless Chrome page test.

## FabKit parts used

| Part | Size | Standard | Source |
|---|---|---|---|
| ISO 15552 cylinder | 32_S100 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S100) |
| Guided cylinder | 16_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S25) |
| Pneumatic parallel gripper | 20 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=20) |
| Gripper finger | 20-v_groove | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=20-v_groove) |
| ISO 15407 5/2 valve | 18-S | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S) |
| ISO 15407 5/2 valve | 18-D | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D) |
| ISO 15407 valve manifold | 18_S8 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S8) |
| ISO 15407 blanking plate | 18 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_blank_plate_v2&v=18) |
| Exhaust silencer | G1-8 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=silencer_v2&v=G1-8) |
| Safety light curtain Type 4 | TX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=TX-450) |
| Safety light curtain Type 4 | RX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=RX-450) |
| Profile rail linear guide | 15_L480 | ISO 12090-1 | [catalogue](https://fabkit.dev/component.html?id=profile_rail_guide&v=15_L480) |
| Slot-8 aluminium profile | 40x80_L1000 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x80_L1000) |
| Slot-8 aluminium profile | 40x40_L1000 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x40_L1000) |
| Wall control enclosure | 300x300x150 | IEC 62208 | [catalogue](https://fabkit.dev/component.html?id=enclosure_v2&v=300x300x150) |
| Compact PLC | 16DI-16DO-8DI | IEC 61131-2 | [catalogue](https://fabkit.dev/component.html?id=plc_compact_v2&v=16DI-16DO-8DI) |
| 24 V DC power supply, 1-phase | 5A | IEC 61204-7 | [catalogue](https://fabkit.dev/component.html?id=psu_24v_v2&v=5A) |
| Miniature circuit breaker 1P | C6 | IEC 60898-1 | [catalogue](https://fabkit.dev/component.html?id=mcb_v2&v=C6) |
| Motor contactor | 9A-24VDC | IEC 60947-4-1 | [catalogue](https://fabkit.dev/component.html?id=contactor_v2&v=9A-24VDC) |
| Safety interlock switch | T2-M12 | ISO 14119 | [catalogue](https://fabkit.dev/component.html?id=interlock_switch_v2&v=T2-M12) |
| Vibratory bowl feeder | small | FabKit asset kit | [asset](https://fabkit.dev/asset?id=kit_vibratory_bowl_feeder) |
| Delta arm link | large | FabKit asset kit | [asset](https://fabkit.dev/asset?id=kit_delta_arm_link) |
| Reject chute | small | FabKit asset kit | [asset](https://fabkit.dev/asset?id=kit_reject_chute) |
| Polycarbonate guard panel hinged | small | FabKit asset kit | [asset](https://fabkit.dev/asset?id=kit_polycarbonate_guard_panel_hinged) |

From the FabKit M1 machine model: the whole M1 station (portal, X/Z gantry, gripper, lane, turntable, camera, chute and gate,
valve terminal, FRL, dump valve, cabinet, stack light, E-stop, START / RESET, reject bin); its lane is also copied for the three
feed lanes and its tote scaled for the three shuttle totes.

## Credits and limits

FabKit M1 machine model, catalogue parts and asset kits: © FabKit, https://fabkit.dev, CC BY 4.0, modified and assembled as
described (see THIRD_PARTY_NOTICES.md). The delta's base, motors, upper arms and platform are drawn by this page; its links are
FabKit's. Three.js (MIT). Code: MIT.
This is a teaching model, not a validated machine design: forces, cycle time, the snap-fit, the delta's dynamics, clearances
(coarse envelopes) and the safety concept need checking on real equipment.
