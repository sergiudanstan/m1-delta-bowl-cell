// Downloads the FabKit parts this cell uses into assets/components/: catalogue components (GLB + JSON spec,
// https://fabkit.dev/components) and asset kits (GLB, https://fabkit.dev/asset?id=...; files from FabKit's
// Hugging Face dataset). FabKit parts are CC BY 4.0 (attribution: FabKit, https://fabkit.dev); the licence and
// attribution of every file are copied from the catalogue into assets/components/SOURCES.json.
// Usage: node tools/fetch_components.mjs
import { mkdirSync, writeFileSync, existsSync } from "node:fs";

const BASE = "https://fabkit.dev/";
const HF_BASE = "https://huggingface.co/datasets/alaaeldakrory/fabkit/resolve/main/";
export const PARTS = [
  ["cylinder_iso15552", "32_S100"],         // tote shuttle, two in tandem -MM8 / -MM9
  ["guided_cylinder_v2", "16_S25"],         // lane escapements -MM1..-MM3, cap separator -MM4
  ["parallel_gripper_v2", "20"],            // delta gripper -MM10
  ["gripper_finger_v2", "20-v_groove"],
  ["valve_52_iso15407_v2", "18-S"],
  ["valve_52_iso15407_v2", "18-D"],
  ["valve_manifold_iso15407_v2", "18_S8"],
  ["valve_blank_plate_v2", "18"],
  ["silencer_v2", "G1-8"],
  ["safety_light_curtain_v2", "TX-450"],
  ["safety_light_curtain_v2", "RX-450"],
  ["profile_rail_guide", "15_L480"],        // tote shuttle rail (under the plate)
  ["profile_slot8_v2", "40x80_L1000"],      // delta frame: beams along y
  ["profile_slot8_v2", "40x40_L1000"],      // delta frame posts and cross beams, table frame
  ["enclosure_v2", "300x300x150"],          // feeder cabinet +UC2 (bowl contactor, remote I/O)
  ["plc_compact_v2", "16DI-16DO-8DI"],
  ["psu_24v_v2", "5A"],
  ["mcb_v2", "C6"],
  ["contactor_v2", "9A-24VDC"],             // bowl drive contactor -QA1
  ["interlock_switch_v2", "T2-M12"],        // guard-locking switch on the refill door -BG30
];
// asset kits: [id, preset]
export const KITS = [
  ["kit_vibratory_bowl_feeder", "small"],   // cap feeder -WG4 (d250)
  ["kit_delta_arm_link", "large"],          // delta parallelogram links
  ["kit_reject_chute", "small"],           // cap outlet chute from the bowl to the cap stop (scaled)
  ["kit_polycarbonate_guard_panel_hinged", "small"],
];

async function get(url, file) {
  if (existsSync(file)) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = new URL("../assets/components/", import.meta.url);
  mkdirSync(out, { recursive: true });
  const sources = [];
  const cat = await (await fetch(BASE + "data/components.json")).json();
  for (const [id, v] of PARTS) {
    const fam = cat.families.find((f) => f.id === id);
    const variant = fam?.variants.find((x) => x.id === v);
    if (!variant) throw new Error(`not in the FabKit catalogue: ${id} ${v}`);
    const name = `${id}_${v}`;
    for (const kind of ["glb", "json"]) await get(BASE + variant.files[kind].href, new URL(`${name}.${kind}`, out));
    sources.push({ file: `${name}.glb`, title: fam.title, variant: v, standard: fam.standard_short, licence: fam.licence,
      url: `${BASE}component.html?id=${id}&v=${encodeURIComponent(v)}` });
    console.log("ok", name);
  }
  const assets = await (await fetch(BASE + "data/catalog.json")).json();
  for (const [id, preset] of KITS) {
    const fam = assets.families.find((f) => f.id === id);
    const p = fam?.presets.find((x) => x.id === preset);
    if (!p) throw new Error(`not in the FabKit asset catalogue: ${id} ${preset}`);
    const name = `${id}_${preset}`;
    await get(HF_BASE + p.glb, new URL(`${name}.glb`, out));
    sources.push({ file: `${name}.glb`, title: fam.name, variant: preset, dimensions_m: p.dimensions_m, licence: fam.licence,
      attribution: fam.attribution, url: `${BASE}asset?id=${id}` });
    console.log("ok", name);
  }
  writeFileSync(new URL("SOURCES.json", out), JSON.stringify(sources, null, 2) + "\n");
}
