// Delta robot -MR1 kinematics (3 rotary arms, parallelogram forearms) and Cartesian motion profiles.
// Arm i turns in the vertical plane at angle phi_i about the frame centre; theta is measured down from the
// shoulder plane. Platform positions p are the centre of the platform joint plane, in the cell frame.
import { DELTA } from "./layout.js";

const D = DELTA;
// joint angles for a platform position; null when out of reach
export function ik(p) {
  const out = [];
  for (const phi of D.phi) {
    const c = Math.cos(phi), s = Math.sin(phi), dx = p[0] - D.c[0], dy = p[1] - D.c[1];
    const x = c * dx + s * dy, y = -s * dx + c * dy, z = p[2] - D.H;
    const xr = x + D.re - D.rb, L2e2 = D.L2 * D.L2 - y * y;
    if (L2e2 <= 0) return null;
    const K = (xr * xr + z * z + D.L1 * D.L1 - L2e2) / (2 * D.L1), R = Math.hypot(xr, z);
    if (Math.abs(K) > R) return null;
    const a = Math.atan2(z, xr), w = Math.acos(K / R);
    const t1 = Math.atan2(Math.sin(-a + w), Math.cos(-a + w)), t2 = Math.atan2(Math.sin(-a - w), Math.cos(-a - w));
    out.push(Math.cos(t1) > Math.cos(t2) ? t1 : t2);                     // elbow out
  }
  return out;
}
export const withinLimits = (q, eps = 1e-9) => !!q && q.every((t) => t >= D.lim[0] - eps && t <= D.lim[1] + eps);
// shoulder, elbow and platform joint of every arm (cell frame)
export function arms(p, q) {
  return D.phi.map((phi, i) => {
    const u = [Math.cos(phi), Math.sin(phi)], t = q[i];
    return {
      phi, u, t,
      sh: [D.c[0] + D.rb * u[0], D.c[1] + D.rb * u[1], D.H],
      el: [D.c[0] + (D.rb + D.L1 * Math.cos(t)) * u[0], D.c[1] + (D.rb + D.L1 * Math.cos(t)) * u[1], D.H - D.L1 * Math.sin(t)],
      wr: [p[0] + D.re * u[0], p[1] + D.re * u[1], p[2]],
    };
  });
}
// forward kinematics (intersection of three spheres around the elbows, shifted by the platform radius)
export function fk(q) {
  const c = D.phi.map((phi, i) => { const u = [Math.cos(phi), Math.sin(phi)], r = D.rb + D.L1 * Math.cos(q[i]) - D.re; return [D.c[0] + r * u[0], D.c[1] + r * u[1], D.H - D.L1 * Math.sin(q[i])]; });
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mul = (a, k) => a.map((v) => v * k);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => mul(a, 1 / Math.hypot(...a));
  const ex = norm(sub(c[1], c[0])), i = dot(ex, sub(c[2], c[0])), ey = norm(sub(sub(c[2], c[0]), mul(ex, i))), ez = cross(ex, ey);
  const d = Math.hypot(...sub(c[1], c[0])), j = dot(ey, sub(c[2], c[0]));
  const x = d / 2, y = (i * i + j * j) / (2 * j) - (i / j) * x, zz = D.L2 * D.L2 - x * x - y * y;
  if (zz < 0) return null;
  const p1 = c[0].map((v, k) => v + ex[k] * x + ey[k] * y + ez[k] * Math.sqrt(zz)), p2 = c[0].map((v, k) => v + ex[k] * x + ey[k] * y - ez[k] * Math.sqrt(zz));
  return p1[2] < p2[2] ? p1 : p2;                                       // the platform hangs below the arms
}
// platform position for a grip point (TCP)
export const platformOf = (tcp) => [tcp[0], tcp[1], tcp[2] + D.tool];
export const tcpOf = (p) => [p[0], p[1], p[2] - D.tool];

// Cartesian move along a polyline with one trapezoidal speed profile over the whole length (corners blended by
// the planner: the jump path is up, across, down with 45 deg chamfers at the corners).
export function pathMove(pts, v = D.v, a = D.a) {
  const seg = []; let L = 0;
  for (let k = 1; k < pts.length; k++) { const l = Math.hypot(...pts[k].map((x, j) => x - pts[k - 1][j])); seg.push({ a: pts[k - 1], b: pts[k], s0: L, l }); L += l; }
  let ta = v / a, T;
  if (a * ta * ta >= L) { ta = Math.sqrt(L / a); T = 2 * ta; } else T = 2 * ta + (L - a * ta * ta) / v;
  const vp = ta > 0 ? L / (T - ta) : 0;
  const sOf = (t) => { if (L === 0) return 0; t = Math.min(Math.max(t, 0), T); if (t < ta) return 0.5 * vp / ta * t * t; if (t > T - ta) { const r = T - t; return L - 0.5 * vp / ta * r * r; } return 0.5 * vp * ta + vp * (t - ta); };
  const at = (t) => { const s = sOf(t); const g = seg.find((q) => s <= q.s0 + q.l + 1e-12) || seg[seg.length - 1]; if (!g) return pts[0].slice(); const u = g.l ? (s - g.s0) / g.l : 1; return g.a.map((x, j) => x + (g.b[j] - x) * u); };
  return { T, L, at, end: pts[pts.length - 1] };
}
// jump: lift to the travel height, move across, go down; chamfered corners keep the speed up
export function jumpPath(from, to, zTop) {
  const ch = 0.025, up = Math.max(zTop, from[2], to[2]);
  const pts = [from];
  const dir = [to[0] - from[0], to[1] - from[1]], dl = Math.hypot(...dir), u = dl > 1e-9 ? dir.map((x) => x / dl) : [0, 0];
  const c = Math.min(ch, dl / 3, up - from[2], up - to[2]);
  if (dl < 1e-6) { pts.push(to); return pts; }
  if (up - from[2] > c + 1e-6) pts.push([from[0], from[1], up - c]);
  pts.push([from[0] + u[0] * c, from[1] + u[1] * c, up]);
  pts.push([to[0] - u[0] * c, to[1] - u[1] * c, up]);
  if (up - to[2] > c + 1e-6) pts.push([to[0], to[1], up - c]);
  pts.push(to);
  return pts.filter((p, i, a) => !i || Math.hypot(...p.map((x, j) => x - a[i - 1][j])) > 1e-6);
}
