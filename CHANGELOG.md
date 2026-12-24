# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-24

### Changed
- Clarified the educational demo's architecture, offline quick start, simulation-only limits,
  release verification and security/privacy boundaries.
- Updated the browser test tooling to `playwright-core` 1.66.1.
- The browser replay smoke test now blocks and reports unexpected off-origin HTTP(S)
  requests and always closes the local browser/server, including on failure.

## [0.1.0] - 2026-12-10

First release: the FabKit M1 station fed by a delta robot that assembles housings from three gravity lanes with brass caps from a vibratory bowl feeder, and a 3-position tote shuttle that sorts the parts by type under the M1 gate, on a 1.6 × 0.9 m table. Published at https://sergiudanstan.github.io/m1-delta-bowl-cell/.

### Added
- Simulator of the FabKit M1 sequence, six side sequences (escapements, cap separator, bowl hysteresis, job dispatcher, door lock), the delta program, 13 valves and their actuators, the camera and every part; nine runs (normal, defect, wrong part, empty lane, escapement jam, bowl empty, cap drop, refill door, light curtain).
- 3D replay with the delta built on FabKit links, air and electrical views, ISO 1219 diagram and P&ID, PLC / remote I/O / delta I/O, the delta program, order and timing (Gantt) tabs, quiz and run log.
- Tools that fetch the FabKit catalogue parts and asset kits and build the station model; 110 checks, a perturbed run that must fail and a headless page test; CI, CodeQL, OpenSSF Scorecard, a tag-triggered release with build provenance and Dependabot.

[Unreleased]: https://github.com/sergiudanstan/m1-delta-bowl-cell/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/sergiudanstan/m1-delta-bowl-cell/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/sergiudanstan/m1-delta-bowl-cell/releases/tag/v0.1.0
