// The bookmark timeline, seen through the glass: liquid fill, hard glass beads
// inside the tube, and the frame shown in the lens. Called on the refracted
// background colour before the rim light is added. Data: see stage/marks.ts.

export const MAX_BEADS = 24;

export const MARKS_DECL = `
#define NB ${MAX_BEADS}
uniform vec4 uSlab;               // the lens body: centre, half size
uniform sampler2D uShotTex;       // picture inside the lens
uniform vec4 uShot, uShotUV;      // its box (x, y, w, h) | crop (u, v, w, h)
uniform vec2 uShotA;              // alpha, lod
uniform vec4 uTube, uFill;        // centre, half size | level x, -, slosh, alpha
uniform vec3 uLiquid;             // liquid tint
uniform vec4 uBead[NB], uBeadC[NB]; // x, y, r, lit | colour, capsule half length
uniform int uBeads;
`;

export const MARKS_FN = `
void marksUnder(inout vec3 c, vec2 p, vec2 sp, float lod) {
  if (uShotA.x > .004 && abs(p.x - uSlab.x) < uSlab.z + 1.5 && abs(p.y - uSlab.y) < uSlab.w + 1.5) {
    vec2 q = (sp - uShot.xy) / uShot.zw;
    float k = uShotA.x * smoothstep(1.02, .95, q.y);
    if (k > .002) c = mix(c, textureLod(uShotTex, uShotUV.xy + clamp(q, 0., 1.) * uShotUV.zw, uShotA.y + lod).rgb, k);
  }
  float yy = (p.y - uTube.y) / uTube.w;
  if (abs(yy) > 1.06 || abs(p.x - uTube.x) > uTube.z) return;
  if (uFill.w > .01) {
    float cv = max(0., 1. - yy * yy), mx = uFill.x + uFill.z * yy * 3. + cv * 3. - 3.;
    float lv = clamp((mx - p.x) * uDpr + .5, 0., 1.) * uFill.w;
    c = mix(c, c * uLiquid * .5 + uLiquid * (.07 + .17 * smoothstep(-.9, .8, yy)), lv);
    c += uLiquid * lv * .13 * exp(-pow((yy + .48) / .13, 2.));
    c += uLiquid * .5 * uFill.w * exp(-pow((p.x - mx + 1.) / 1.2, 2.)) * cv;
  }
  // hard-edged beads; a crowded spot is one plain capsule, beads never blend into each other
  float b = 1e3, lit = 0., R = 1.;
  vec2 g = vec2(0); vec3 bc = vec3(0);
  for (int i = 0; i < uBeads; i++) {
    vec2 q = p - uBead[i].xy;
    q.x -= clamp(q.x, -uBeadC[i].a, uBeadC[i].a);
    float l = length(q), r = uBead[i].z;
    if (r < .4) continue;
    if (l - r < b) { b = l - r; g = q / max(l, .01); bc = uBeadC[i].rgb; lit = uBead[i].w; R = r; }
  }
  float m = clamp(.5 - b * uDpr, 0., 1.);
  c *= 1. - .32 * smoothstep(2.4, 0., b) * (1. - m);
  if (m <= 0.) return;
  float v = clamp(1. + b / R, 0., 1.);
  vec2 w = g * v;
  float lo = dot(w, vec2(.52, .854));
  vec3 k = content(p - g * v * v * 8., 1.).rgb * .22 + bc * (.22 + .14 * lit + (.34 + .2 * lit) * smoothstep(-.7, 1., lo));
  k += smoothstep(1.5 / uDpr, 0., -b - .15) * (bc * .45 + .12 + .55 * max(-lo, 0.));
  vec2 z = (w - vec2(-.26, -.58)) * vec2(.55, 1.);
  k += .5 * smoothstep(.26, .10, length(z));
  c = mix(c, k, m);
}
`;
