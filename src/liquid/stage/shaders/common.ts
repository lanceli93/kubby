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

/** Refraction through a flat plate and the studio the rims reflect. */
export const OPTICS = `
vec2 refr(vec3 n, float t) { vec3 r = refract(vec3(0, 0, -1), n, 1. / 1.46); return r.xy / max(-r.z, .25) * t; }
float softbox(vec2 p, vec2 c, vec2 b, float s) { vec2 q = abs(p - c) - b; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); return smoothstep(s, -s, d); }

// studio: one large softbox up-left, a faint strip down-right, dim ceiling
vec3 env(vec3 r) {
  vec2 s = r.xy / (1. + max(r.z, -.6)), u = mat2(.854, .52, -.52, .854) * s;
  float a = softbox(u, vec2(.04, -.52), vec2(.27, .075), .035) * 11.;
  a += softbox(u, vec2(.0, -.86), vec2(.62, .05), .09) * 5.;
  a += softbox(u, vec2(.05, .80), vec2(.34, .035), .07) * 3.6;
  a += softbox(s, vec2(-.70, .04), vec2(.028, .42), .06) * 3.2;
  a += softbox(s, vec2(.80, -.1), vec2(.02, .4), .07) * 1.6;
  float c = smoothstep(.2, -1.1, s.y);
  return vec3(.90, .95, 1.) * a + vec3(.30, .34, .42) * c * 1.2 + .02;
}
`;

/** Full-screen triangle strip without any buffers. */
export const FULLSCREEN_VS = `${HEADER}
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(q * 2. - 1., 0, 1);
}`;
