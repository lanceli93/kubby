import { HEADER, TIER_TABLE } from "./common";

// Posters, portraits, landscape stills and their edge light, as instanced
// quads. One instance = one tile (or one tile's ambient glow).

/** Floats per instance; attribute layout must match `TileBatch` in tile-batch.ts. */
export const TILE_FLOATS = 20;

export const TILE_VS = `${HEADER}
layout(location=0) in vec4 aRect;   // x, y, w, h in CSS px
layout(location=1) in vec4 aMat;    // texture layer, corner radius, rotation, alpha
layout(location=2) in vec4 aFx;     // 0 tile, 1 glow, 2 text only | tier, SSS angle, raised 0..1
layout(location=3) in vec4 aSrc;    // source: 0 poster, 1 large poster, 2 landscape | blur layer | sharp-over-blur 0..1 | progress (-1 none)
layout(location=4) in vec4 aLabel;  // label layer (-1 none), alpha, label height px, label width px
uniform vec2 uRes;
out vec2 vLocal;
out vec2 vPos;
flat out vec4 vRect, vMat, vFx, vSrc, vLabel;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 h = aRect.zw * .5 * (aFx.x == 1. ? 2.1 : 1.) + 1.;
  vec2 c = aRect.xy + aRect.zw * .5;
  vLocal = (q * 2. - 1.) * h;
  float cs = cos(aMat.z), sn = sin(aMat.z);
  vPos = c + vec2(cs * vLocal.x - sn * vLocal.y, sn * vLocal.x + cs * vLocal.y);
  vRect = aRect; vMat = aMat; vFx = aFx; vSrc = aSrc; vLabel = aLabel;
  gl_Position = vec4(vPos / uRes * 2. - 1., 0, 1);
}`;

// Resting edge light by rating tier: a short glint wrapped round the lit
// corner, plus whatever the lamp (the pointer) grazes. SSS adds an inner line
// and light that orbits the frame.
const TIER_RIM = `${TIER_TABLE}
vec3 tierRim(vec3 c, int tier, vec2 l, vec2 hs, float d, vec2 P, vec3 lamp, float u, float px, float on, float br) {
  float k = float(tier);
  vec2 e = l + hs, e2 = hs - l;
  vec3 T = TIER[tier];
  bool top = tier == 5;
  float len = (10. + k * k * 2.6) * u;
  float s = e.x + e.y, s2 = e2.x + e2.y;
  float g = exp(-s * s / (len * len));
  float g2 = k > 3.5 ? exp(-s2 * s2 / (len * len * .3)) * .5 : 0.;
  vec2 L = lamp.xy - P;
  float near = exp(-dot(L, L) / (2. * 8100. * u * u)) * lamp.z * (.35 + .11 * k);
  float t = -d / u, q = px / u;
  float l1 = smoothstep(-q * .5, q * .5, t - .25) * smoothstep(q * .7, -q * .7, t - 1.75);
  float b1 = 1., b2 = 1.;
  if (top) {
    float an = atan(l.y / hs.y, l.x / hs.x) - br;
    float o1 = pow(.5 + .5 * cos(an), 5.), o2 = pow(.5 - .5 * cos(an), 5.);
    g = .10 + 1.05 * o1; g2 = .28 * o2;
    b1 = .62 + .75 * o1; b2 = .12 + .55 * o2 + .4 * o1;
  }
  float a = l1 * min((g * (.40 + .10 * k) * min(b1, 1.1) + g2 * b2) + near, 1.);
  c = mix(c, T * (.34 + .075 * k) * b1 * (1. + near * .8), a * on);
  if (top) {
    float l2 = exp(-pow((t - 4.6) / max(.62, q * .6), 2.));
    c = mix(c, vec3(.86, .74, .52) * .66, l2 * min(g * .75 * b2 + near * .6, 1.) * on);
  }
  return c + T * exp(-t / 5.) * step(0., t) * (g * (top ? .15 : .02 * max(k - 2., 0.)) + near * .05) * on;
}
`;

export const TILE_FS = `${HEADER}
in vec2 vLocal;
in vec2 vPos;
flat in vec4 vRect, vMat, vFx, vSrc, vLabel;
uniform sampler2DArray uPoster, uLarge, uWide, uBlur, uLabel, uHero;
uniform float uDpr;
uniform vec4 uLamp;   // x, y, intensity, design-px scale
uniform vec4 uVeil;   // top veil height, its strength, bottom veil height, its strength
uniform float uHeight;
uniform vec4 uEnds;   // scroller: left, right, fade width at each end
out vec4 o;
${TIER_RIM}
const vec3 ACCENT = vec3(.27, .31, .98);

vec3 sharp(vec2 uv) {
  if (vSrc.x < .5) return texture(uPoster, vec3(uv, vMat.x)).rgb;
  if (vSrc.x < 1.5) return texture(uLarge, vec3(uv, vMat.x)).rgb;
  if (vSrc.x < 2.5) return texture(uWide, vec3(uv, vMat.x)).rgb;
  float k = vRect.z / vRect.w / (16. / 9.); // blocks are not exactly 16:9: crop, don't stretch
  return texture(uHero, vec3((uv - vec2(.5, .4)) * vec2(min(k, 1.), min(1. / k, 1.)) + vec2(.5, .4), vMat.x)).rgb;
}

float veil(float y) {
  float t = uVeil.y * smoothstep(uVeil.x, uVeil.x * .25, y);
  float b = uVeil.w * smoothstep(uHeight - uVeil.z, uHeight, y);
  return (1. - t) * (1. - b);
}

void main() {
  vec2 hs = vRect.zw * .5;
  float shade = veil(vPos.y);
  if (vFx.x > 1.5) { // a heading
    float t = textureLod(uLabel, vec3(vLocal / vRect.zw + .5, vLabel.x), 0.).r * vMat.w * shade;
    vec3 ink = vec3(.86, .86, .90);
    if (vFx.y > .5 && vLocal.x > 0. && vLocal.y > hs.y - 18. * uLamp.w) { vec3 T = TIER[int(vFx.y + .5)]; ink = mix(ink, T / max(max(T.r, T.g), T.b), .8); } // my score under a poster
    o = vec4(ink * t, t);
    return;
  }
  if (vFx.x > .5) { // the faint colour a poster throws on the dark behind it
    vec3 g = textureLod(uPoster, vec3(.5, .5, vMat.x), 8.).rgb;
    vec2 e = vLocal / hs;
    float f = exp(-dot(e, e) * 1.5) * max(0., 1. - dot(e * .48, e * .48));
    g = max(mix(vec3(dot(g, vec3(.3, .6, .1))), g, .7), 0.);
    o = vec4(g * f * .055 * vMat.w * vSrc.z * shade, 0.);
    return;
  }
  vec2 uv = vLocal / vRect.zw + .5;
  vec3 c = vec3(.0105, .0105, .0155) * (1.25 - uv.y * .5);
  if (vSrc.y > -.5) c = texture(uBlur, vec3(uv, vSrc.y)).rgb;
  if (vSrc.z > .001) c = mix(c, sharp(uv), vSrc.z);

  float r = vMat.y;
  vec2 q = abs(vLocal) - hs + r;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
  float a = clamp(.5 - d * uDpr, 0., 1.) * vMat.w;
  a *= smoothstep(-.01, uEnds.z, vPos.x - uEnds.x) * smoothstep(-.01, uEnds.w, uEnds.y - vPos.x);

  if (vLabel.x > -.5 && vLabel.y > .002) {
    float fromBottom = hs.y - vLocal.y;
    float fade = smoothstep(vLabel.z * 1.45, vLabel.z * .36, fromBottom);
    c = mix(c, min(c, vec3(.5)) * .13, fade * vLabel.y); // bright pictures are capped first, or white on white stays unreadable
    vec2 t = vec2((vLocal.x + vLabel.w * .5) / vLabel.w, 1. - fromBottom / vLabel.z);
    if (all(greaterThan(t, vec2(0.))) && all(lessThan(t, vec2(1.))))
      c = mix(c, vec3(.88, .88, .92), textureLod(uLabel, vec3(t, vLabel.x), 0.).r * vLabel.y);
  }
  if (vSrc.w >= 0.) { // resume line
    float y = hs.y - vLocal.y, u = uLamp.w;
    float on = smoothstep(3.4 * u + .5 / uDpr, 3.4 * u - .5 / uDpr, y);
    float done = smoothstep(.75 / vRect.z, -.75 / vRect.z, uv.x - max(vSrc.w, .02));
    c = mix(c, mix(c * .35 + .10, ACCENT, done), on);
  }

  float rim = smoothstep(-1.4, -.2, d);
  c += rim * mix(.05, .13, smoothstep(.3, -1., vLocal.y / hs.y));
  if (vFx.y > .5)
    c = tierRim(c, int(vFx.y + .5), vLocal, hs, d, vPos, uLamp.xyz, uLamp.w, 1. / uDpr, 1. - vFx.w, vFx.z);
  o = vec4(c * a * shade, a);
}`;
