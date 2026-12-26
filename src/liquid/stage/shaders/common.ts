import { TIER_LOOKS } from "../tiers";

// GLSL shared by the passes. All colour maths is linear; the glass pass is the
// only one that encodes to sRGB, everything else writes SRGB8_ALPHA8 targets.
// Off-screen targets keep row 0 at the TOP of the screen, so `p` is always in
// CSS px with y pointing down (see README, "Coordinates").

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
`;

const f = (n: number) => n.toFixed(4);

export const TIER_TABLE = `const vec3 TIER[${TIER_LOOKS.length}] = vec3[${TIER_LOOKS.length}](${TIER_LOOKS.map(
  (t) => `vec3(${t.rgb.map(f).join(",")})`,
).join(",")});
`;

/** Rounded box: signed distance in x, outward normal in yz. `b` excludes the radius. */
export const ROUND_BOX = `
vec3 roundBox(vec2 p, vec2 b, float r) {
  vec2 s = vec2(p.x < 0. ? -1. : 1., p.y < 0. ? -1. : 1.), q = abs(p) - b, m = max(q, 0.);
  if (q.x > 0. || q.y > 0.) { float l = max(length(m), 1e-4); return vec3(l - r, s * m / l); }
  return vec3(max(q.x, q.y) - r, q.x > q.y ? vec2(s.x, 0.) : vec2(0., s.y));
}
`;

/** Full-screen triangle strip without any buffers. */
export const FULLSCREEN_VS = `${HEADER}
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(q * 2. - 1., 0, 1);
}`;
