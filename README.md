# M1 + Delta Cell | Interactive assembly and sorting simulation

[![CI](https://github.com/sergiudanstan/m1-delta-bowl-cell/actions/workflows/ci.yml/badge.svg)](https://github.com/sergiudanstan/m1-delta-bowl-cell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/sergiudanstan/m1-delta-bowl-cell/actions/workflows/codeql.yml/badge.svg)](https://github.com/sergiudanstan/m1-delta-bowl-cell/actions/workflows/codeql.yml)
[![Latest release](https://img.shields.io/github/v/release/sergiudanstan/m1-delta-bowl-cell)](https://github.com/sergiudanstan/m1-delta-bowl-cell/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Open the live demo](https://sergiudanstan.github.io/m1-delta-bowl-cell/) · [Download a release](https://github.com/sergiudanstan/m1-delta-bowl-cell/releases/latest)**

A browser-based teaching model of an industrial assembly and sorting cell built around
the FabKit M1 pick-and-place station. A three-axis delta robot, three gravity
lanes and a vibratory bowl feeder supply assembled housings. Camera inspection,
a pneumatic X/Z gantry and a three-position tote shuttle model good-part sorting
and rejection.

Explore a synchronized 3D replay, pneumatic/electrical overlays, ISO 1219 and
P&ID diagrams, simulated PLC and robot I/O, sequence and timing charts, a
short quiz and nine selectable scenarios, including fault recovery.

> **Simulation only.** This is an educational digital-twin-style demonstrator,
> not a validated machine design, PLC program or safety-rated controller.
> It does not communicate with or control physical equipment. The kinematics,
> dynamics, process forces, cycle times, clearances and interlock behavior are
> model assumptions, not certified real-world results.

## Quick start

No application server, account, API key or build step is required. The demo
ships with its 3D model and vendored three.js assets.

- **Online:** use the live demo above (WebGL-capable browser).
- **macOS:** open `Open demo.command` in the extracted or cloned folder. It
  starts a loopback-only server; keep its Terminal window open while viewing.
- **Other systems:** from the repository root, with Python 3 installed,

  ```bash
  python3 -m http.server 8799 --bind 127.0.0.1
  ```

  Visit <http://127.0.0.1:8799/>. Directly opening `index.html` as a
  `file://` URL is not supported because ES modules and model assets load over HTTP.
- After downloading the source, the local demo needs no Internet access for
  rendering or simulation. Asset regeneration and first-time test dependency
  installation are separate developer tasks and may require network access.

## Architecture

```text
js/data.js + js/layout.js       scenario, I/O, valve and geometry definitions
              |
              v
js/sim.js + js/kin.js           deterministic simulated sequence and delta IK/FK
              |
              +--> tests/run.mjs + js/clearance.js    offline model checks
              |
              v
js/app.js + js/iso.js           Three.js replay, signal views, diagrams and quiz
              ^
              |
assets/station.glb + ports.json  prebuilt geometry and modeled port locations
```

The simulator advances at a 1 ms model step and records replay frames every
10 ms, together with a time-stamped event log. The same simulation module is
used by the browser and the Node.js checks; the browser is a viewer, not a PLC.

## The cell

1. **Three gravity lanes** (copies of the FabKit M1 lane) hold steel, aluminium and black anodised housings Ø40 × 25. A guided
   Ø16 × 25 escapement holds the second housing down; when the delta has taken the first one, the PLC releases it and the
   queue rolls on by one place.
2. **Vibratory bowl feeder** (FabKit kit, d250) feeds brass caps Ø40 × 8 down an outlet chute (FabKit reject-chute kit, scaled)
   to a stop. The drive (contactor -QA1) runs between TRACK_LOW and TRACK_FULL; a horizontal separator pin holds the second cap.
3. **Delta robot -MR1** on a slot-8 frame: three arms, FabKit delta arm links (450 mm), parallel gripper 20 with V-groove
   fingers. Per part: housing from the lane the PLC asks for → assembly nest → the PLC clamps it → cap from the chute, put on
   2 mm proud and snapped down with a force-limited move → unclamp → the assembled part onto the M1 infeed.
4. **M1 infeed**: the FabKit lane plus an extension at the same 10° slope; it models a buffer of up to 13 parts between the delta and the
   M1 (the Timing tab illustrates the modeled bottleneck).
5. **FabKit M1 station (modeled sequence)**: the part rolls into the turntable nest, the camera -BF1 checks the bore through the cap's
   hole and the cap and reads the type; good parts are turned 90°; the X/Z gantry puts the part on the chute landing.
6. **Sorting**: for a good part the PLC moves the tote shuttle (two ISO 15552 Ø32 × 100 in tandem under the plate) to the
   tote of the camera's type, then opens the gate; the gate's spring position is closed, so a rejected part — or any part
   when the air fails — slides over it into the reject bin.
7. **Safety**: light curtain at the totes (gantry, shuttle and gate hold, the delta makes a protective stop); hinged
   polycarbonate refill door (FabKit kit) with a guard-locking interlock switch that releases only after the delta has
   stopped; E-stop and dump valve from the M1.

Valves: the M1's own 5-station terminal plus an 8-station ISO 15407 manifold. Controls: the M1 PLC -KF1, a second compact PLC
-KF2 as remote I/O in the feeder cabinet +UC2, and the delta controller on the PLC network. Nominal simulated cycle about 3.7 s per part under the modeled assumptions.

## Demonstration scenarios

| Run | What to observe in the simulation |
|---|---|
| Normal | Nine-part mix, three per type |
| Defect | Missing bore, camera NG and reject bin |
| Wrong | Type mismatch between lane and camera, sorting by camera type |
| Empty | Aluminium lane empties; dispatcher skips that type |
| Escapement jam | Black lane timeout and red indicator |
| Starve | Bowl runs out; the affected housing waits clamped |
| Cap drop | First loss recovers; repeated loss produces a reject |
| Door | Refill request, modeled interlock, stop and reset |
| Curtain | Modeled hold and resume after reset |

Use playback and the timeline to inspect individual simulated states, then
compare the run log with the timing, I/O and diagram tabs.

## Tests and development

Requires Node.js 24 (the CI runtime) and npm for the tests. Google Chrome
is required for the browser smoke test.

```bash
npm ci --ignore-scripts
npm test                   # 110 deterministic model checks
npm run test:perturb       # deliberately broken sorting; expected exit code 1
npm run test:smoke         # local headless Chrome, all nine replay scenarios
```

Model checks cover delta IK/FK and joint limits, coarse envelope clearances,
sorting and cap assembly, sequencing, and modeled interlocks/faults. The
negative-control run deliberately ignores the camera verdict; its failure
helps demonstrate that the tests detect a real simulation defect. The browser
test checks model loading, rendering, all nine runs and same-origin application
requests.

See [CONTRIBUTING.md](CONTRIBUTING.md) for regeneration, branch and release
procedures. Do not fetch or rebuild the FabKit components just to view the
demo.

## Releases, security and privacy

- The [changelog](CHANGELOG.md) distinguishes released versions from `main`.
  Published source archives are generated from the tagged tree and carry
  GitHub-hosted Sigstore build provenance. Verify an archive using:

  ```bash
  gh attestation verify m1-delta-bowl-cell-v0.1.1.tar.gz --repo sergiudanstan/m1-delta-bowl-cell
  ```

- Required CI checks include the simulation suite, negative control, browser
  smoke test, dependency/workflow audits and CodeQL. These are software
  quality measures, not machinery certification.
- The demo has no app backend, accounts or application telemetry. The online
  host receives ordinary content requests. Explicitly opening the credits link
  navigates to GitHub; local rendering and tests otherwise use local files.
- Report security issues privately using the process in [SECURITY.md](SECURITY.md).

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
This teaching model is not validated for commissioning or real-world safety assessment. Modeled geometry,
forces, cycle time, snap-fit behavior, dynamics and interlocks are illustrative; real machinery requires
independent engineering, verification and validation.
