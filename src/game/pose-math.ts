// Vectors and quaternions as plain tuples, shared by the dragons' pose maths. A quaternion is x, y, z, w.
export type Vec = [number, number, number];
export type Quat = [number, number, number, number];

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const IDENTITY: Quat = [0, 0, 0, 1];
export const X: Vec = [1, 0, 0], Y: Vec = [0, 1, 0], Z: Vec = [0, 0, 1];
export function about(axis: Vec, angle: number): Quat { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
export function qmul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export const inv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function turn(q: Quat, v: Vec): Vec {
  const u: Vec = [q[0], q[1], q[2]], t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
}
/** The shortest turn taking unit vector `from` to unit vector `to`. */
export function arc(from: Vec, to: Vec): Quat {
  const d = dot(from, to);
  if (d < -.9999) return about(unit(Math.abs(from[0]) < .9 ? cross(from, X) : cross(from, Y)), Math.PI);
  const c = cross(from, to), w = 1 + d, l = Math.hypot(c[0], c[1], c[2], w) || 1;
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
}
/** The turn that carries the x axis onto `dir` and the y axis as near as it can onto `up`. */
export function facing(dir: Vec, up: Vec): Quat {
  const x = unit(dir), y = unit(sub(up, mul(x, dot(up, x)))), first = arc(X, x), side = turn(first, Y);
  return qmul(about(x, Math.atan2(dot(x, cross(side, y)), dot(side, y))), first);
}
