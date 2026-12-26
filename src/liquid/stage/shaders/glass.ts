import { HEADER, ROUND_BOX } from "./common";
import { MARKS_DECL, MARKS_FN } from "./marks";

// Final pass: refracts whatever is underneath through every glass body on
// screen (one signed-distance field, so close bodies melt together), adds rim
// light, contact shadow, the rating coating and the words inside the slab, and
// encodes to sRGB.

/** Glass bodies per frame. Index 0 is always the drop / slab. */
export const MAX_SHAPES = 34;
/** Raised parts on top of a body: selected segments, the buttons on the slab. */
export const MAX_THUMBS = 12;

const SLAB = `
uniform sampler2D uPlate;   // r letters, g near light, b far light (sqrt), a height inside the line
uniform vec4 uPlateRect;    // x, y, w, h
uniform vec4 uWords;        // letters alpha, ignition 0..1, -, tier
uniform vec4 uTint;         // tier tint, coat amount
uniform vec2 uGlow;         // near, far
uniform vec4 uLamp;         // x, y, -, design-px scale
uniform vec4 uBreath;       // SSS: swell, orbit angle, gleam x, gleam width
const vec2 KEY = vec2(-.52, -.854);

vec4 plateAt(vec2 p) {
  vec2 q = (p - uPlateRect.xy) / uPlateRect.zw;
  if (q.x <= 0. || q.y <= 0. || q.x >= 1. || q.y >= 1.) return vec4(0);
  vec4 t = textureLod(uPlate, q, 0.);
  t.gb *= t.gb;
  t.gb *= smoothstep(0., 1., uWords.y * 1.8 - clamp(q.x, 0., 1.) * .8); // lights up left to right, once
  return t;
}

// light from behind the letters first, then the letters themselves
vec3 slabWords(vec3 c, vec2 p) {
  if (uWords.x < .004) return c;
  vec4 t = plateAt(p);
  float a = uWords.x; vec3 T = uTint.rgb; bool top = uWords.w > 4.5;
  float gi = 1., go = 1.;
  if (top) { float k = exp(-pow((p.x - uBreath.z) / uBreath.w, 2.)); gi = (.42 + .34 * uBreath.x) + 1.05 * k; go = (.22 + .62 * uBreath.x) + 1.55 * k; }
  float near = t.g * uGlow.x * a * gi, far = t.b * uGlow.y * a * go;
  c = c * (1. + T * (far * 5. + near * 1.2)) + T * (near * .62 + far * .30);
  vec3 face = vec3(.92, .92, .95);
  if (top) {
    float y = t.a, m = .80 + .20 * smoothstep(.55, .0, y) - .16 * exp(-pow((y - .56) / .10, 2.)) + .16 * smoothstep(.62, 1., y);
    face = mix(face, vec3(1., .915, .73) * m, .8 * min(uWords.y * 1.5, 1.));
  }
  return mix(c, face, pow(t.r, 1.12) * a);
}

// lens coating on the slab edge. a = distance + outward normal
void tierCoat(inout vec3 c, inout vec3 li, vec2 p, vec3 a, vec2 ctr) {
  float am = uTint.w, u = uLamp.w;
  if (am < .004 || a.x > 1.) return;
  float t = -a.x / u;
  if (t > 24.) return;
  vec3 T = uTint.rgb; bool top = uWords.w > 4.5;
  float x = clamp(1. - t / 15., 0., 1.);
  vec2 L = uLamp.xy - p, M = 2. * ctr - uLamp.xy - p;
  float near = exp(-dot(L, L) / (2. * 78. * 78. * u * u)), far = exp(-dot(M, M) / (2. * 84. * 84. * u * u));
  float key = .5 + .5 * dot(a.yz, KEY), kk = pow(key, 7.), bk = pow(1. - key, 9.);
  float E = .035 + .50 * kk + .25 * bk + 1.75 * near + .45 * far;
  float o1 = 0., o2 = 0.;
  if (top) {
    vec2 e = (p - ctr) / max(uS[0].zw + uP[0].x, 1.);
    float an = atan(e.y, e.x) - uBreath.y;
    o1 = pow(.5 + .5 * cos(an), 4.); o2 = pow(.5 - .5 * cos(an), 4.);
    E = .05 + .05 * kk + .7 * near + .1 * far + 1.9 * o1 + .22 * o2;
  }
  float body = x * x * (1. - .45 * smoothstep(.82, 1., x)), line = exp(-pow((t - 2.3) / .85, 2.));
  float lum = dot(c, vec3(.3, .6, .1));
  c *= mix(vec3(1), T * .62 + .20, min(body * (top ? .8 : 1.2) + line * .35, 1.) * am * smoothstep(.12, .8, lum) * clamp(.30 + .75 * E, 0., .92));
  c += T * am * (body * (top ? .19 : .20) + line * (top ? 1.25 : .68)) * E;
  li *= mix(vec3(1), T * 1.25 + .06, .62 * am);
  if (top) {
    li *= .30 + .95 * o1;
    c += T * am * exp(-t / 6.5) * smoothstep(24., 16., t) * (o1 * .42 + near * .10);
    // a second coating sits deeper and answers from the other side
    float E2 = .012 + .2 * far + .05 * near + .42 * o2 + .30 * o1;
    float l2 = exp(-pow((t - 8.8) / .62, 2.)), b2 = smoothstep(4.5, 9., t) * smoothstep(15., 9.2, t);
    c = mix(c, c * vec3(.80, .78, .74), l2 * am * smoothstep(.3, .9, lum) * min(E2 * 1.5, 1.));
    c += vec3(1., .83, .56) * am * (l2 * .62 + b2 * .02) * E2;
  }
  // the lit letters show up in the lower wall of the glass
  vec4 w = plateAt(p - a.yz * (17. - t) * u * 1.35);
  c += T * w.b * (uGlow.y + uGlow.x * .35) * uWords.x * (body * .45 + line * .7);
}
`;

export const GLASS_FS = `${HEADER}
#define N ${MAX_SHAPES}
#define NT ${MAX_THUMBS}
uniform sampler2D uB;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uS[N], uP[N];     // centre, half size minus radius | radius, bevel width, bevel height, blend distance
uniform vec3 uM[N];            // edge profile (0 round, 1 squircle), frost 0..1, group (0 = the drop, melts with anything)
uniform int uN;
uniform vec3 uStretch;         // the moving drop: direction, factor
uniform vec4 uTh[NT];          // centre, half size
uniform vec2 uThK[NT];         // alpha, kind (0 milky segment, 1 button on the slab)
uniform int uThumbs;
uniform vec4 uInfo;            // dark, frosted foot of the slab: x, top, half width, fade height
uniform float uInfoA;
uniform vec3 uSheen;
uniform bool uOnTop;           // the slab covers other glass instead of melting with it
uniform float uSolid;          // slab presence: thins its shadow and rim with it
${MARKS_DECL}
out vec4 o;
const vec2 L2 = vec2(-.52, -.854);
const float REACH = 64.;       // nothing a body does reaches further than this
struct Field { float d; vec2 g; float w, h, e, f; };
${ROUND_BOX}

Field field(vec2 p) {
  Field f; f.d = 1e4; f.g = vec2(0); f.w = 20.; f.h = 10.; f.e = 1.; f.f = 0.;
  float group = 0.;
  for (int i = 0; i < uN; i++) {
    vec2 q = p - uS[i].xy, bb = abs(q) - uS[i].zw; vec3 a;
    if (max(bb.x, bb.y) - uP[i].x > REACH) continue;
    if (i == 0 && abs(uStretch.z - 1.) > .003) {
      vec2 u = uStretch.xy, v = vec2(-u.y, u.x);
      vec2 l = vec2(dot(q, u) / uStretch.z, dot(q, v) * uStretch.z);
      a = roundBox(u * l.x + v * l.y, uS[i].zw, uP[i].x);
      vec2 gl = vec2(dot(a.yz, u) / uStretch.z, dot(a.yz, v) * uStretch.z), g = u * gl.x + v * gl.y;
      float n = max(length(g), .3);
      a = vec3(a.x / n, g / n);
    } else a = roundBox(q, uS[i].zw, uP[i].x);
    if (i == 0 && uOnTop) {
      f.d = a.x; f.g = a.yz; f.w = uP[0].y; f.h = uP[0].z; f.e = uM[0].x; f.f = uM[0].y; group = -1.;
      if (a.x < 0.) return f;
      continue;
    }
    bool melt = group == 0. || uM[i].z == 0. || group == uM[i].z;
    float k = melt ? uP[i].w : 1.5, h = clamp(.5 + .5 * (f.d - a.x) / k, 0., 1.);
    f.d = mix(f.d, a.x, h) - k * h * (1. - h);
    if (h > .5) group = uM[i].z;
    f.g = mix(f.g, a.yz, h);
    f.w = mix(f.w, uP[i].y, h); f.h = mix(f.h, uP[i].z, h);
    f.e = mix(f.e, uM[i].x, h); f.f = mix(f.f, uM[i].y, h);
  }
  return f;
}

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

vec3 content(vec2 p, float l) { return textureLod(uB, p / uRes, l).rgb; }
vec3 soft(vec2 p, float l) {
  vec3 c = vec3(0); float r = exp2(l) * .8 / uDpr;
  for (int i = 0; i < 8; i++) { float a = float(i) * 2.3999, q = sqrt((float(i) + .5) / 8.); c += content(p + vec2(cos(a), sin(a)) * q * r * 1.6, l); }
  return c / 8.;
}
${MARKS_FN}
void profile(Field f, out vec2 gn, out float hh, out float x) {
  x = clamp(-f.d / f.w, 0., 1.);
  float u = min(1. - x, .992), s2 = u / sqrt(1. - u * u), s3 = u * u / pow(1. - u * u * u, .6667);
  gn = f.g * f.h / f.w * mix(s2, s3, f.e);
  hh = f.h * mix(sqrt(1. - u * u), pow(1. - u * u * u, .3333), f.e);
}
vec3 lightAt(Field f, vec2 add) {
  vec2 g; float h, x; profile(f, g, h, x);
  vec3 n = normalize(vec3(g + add, 1.));
  return env(reflect(vec3(0, 0, -1), n)) * (.04 + .96 * pow(1. - n.z, 4.2))
    + smoothstep(1.7, .0, -f.d) * (.05 + .26 * max(dot(f.g, L2), 0.) + .12 * max(dot(f.g, -L2), 0.));
}
${SLAB}
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 encode(vec3 c) {
  c = max(c, 0.);
  c = mix(c, 1. - exp(-(c - .86) / .14) * .14, step(.86, c)); // soft shoulder
  return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  Field f = field(p);
  if (f.d > REACH * .9) { o = vec4(encode(content(p, 0.)) + (hash(gl_FragCoord.xy) - .5) / 255., 1); return; }
  vec2 g0; float hh, x; profile(f, g0, hh, x);
  vec2 gn = g0; float milk = 0., key = 0.;
  for (int i = 0; i < uThumbs; i++) if (uThK[i].x > .01) {
    float r = min(uTh[i].z, uTh[i].w);
    vec3 a = roundBox(p - uTh[i].xy, max(uTh[i].zw - r, 0.), r);
    float y = clamp(-a.x / 10., 0., 1.), v = min(1. - y, .96), in1 = smoothstep(.6, -.6, a.x) * uThK[i].x;
    gn += a.yz * step(a.x, 0.) * (uThK[i].y < .5 ? .62 : .42) * v * v / pow(1. - v * v * v, .6667) * uThK[i].x;
    if (uThK[i].y < .5) milk += in1; else key = max(key, in1);
  }
  vec3 n = normalize(vec3(gn, 1.));
  float th = hh + mix(f.w * 1.15, 26., f.e);
  vec2 of = refr(n, th), sp = p + of;
  float fp = max(length(dFdx(sp)), length(dFdy(sp))) * uDpr, lod = clamp(log2(max(fp, 1.)) * .8, 0., 3.);
  vec2 ga = gn - g0;
  float cov = clamp(.5 - f.d * uDpr, 0., 1.);
  float solid = uSolid > .999 ? 1. : mix(1., uSolid, smoothstep(46., 6., roundBox(p - uS[0].xy, uS[0].zw, uP[0].x).x));
  vec3 col = vec3(0);
  if (cov < 1.) { // the wall around it: contact shadow and a little focused light
    col = content(p, 0.);
    Field g = field(p - vec2(5., 13.));
    float lift = smoothstep(6., 34., f.w + f.h);
    float sh = .62 * smoothstep(30., -22., g.d) + .25 * smoothstep(7., 0., f.d);
    sh *= solid;
    float ca = solid * exp(-pow((g.d + 9.) / 5.5, 2.)) * pow(max(dot(g.g, -L2), 0.), 2.) * mix(1., .45, g.e);
    col *= 1. - sh * mix(.55, 1., lift);
    col += (col * 3.2 + .02) * ca * (1. - .8 * smoothstep(.6, .8, f.f));
  }
  if (cov > 0.) {
    float inf = uInfoA * smoothstep(uInfo.y, uInfo.y + uInfo.w, p.y) * step(abs(p.x - uInfo.x), uInfo.z) * step(p.y, uSlab.y + uSlab.w + 1.5);
    float panel = smoothstep(.62, .78, f.f);
    float fr = max(max(f.f, inf), key * .62);
    vec3 c;
    if (fr > .02) {
      c = soft(sp, lod + fr * (3.6 + log2(uDpr)));
      if (inf > 0.) c = mix(c, min(c, vec3(.44)) * .155, inf);
      if (key > 0.) c = mix(c, min(c, vec3(.5)) * .34 + .012, key);
      c = mix(c, c * .72 / (1. + c * 3.4) + vec3(.016, .017, .022), min(f.f * 2., 1.));
      c = mix(c, c * .44 + vec3(.004, .004, .006), panel); // text sits on panels
    } else {
      float ch = .020;
      c = vec3(content(p + of * (1. - ch), lod).r, content(sp, lod).g, content(p + of * (1. + ch), lod).b);
    }
    marksUnder(c, p, sp, lod);
    float e = 1. - n.z;
    c *= mix(vec3(1), vec3(.62, .67, .74), smoothstep(.15, .95, e)); // longer path at the rim
    float cr = pow(max(dot(f.g, -L2), 0.), 2.5) * smoothstep(1., .1, x) * smoothstep(0., .12, x); // light gathered on the far side
    c *= 1. + cr * mix(1.5, .7, f.e); c += cr * .035;
    c += milk * vec3(.085, .088, .11);
    vec3 r = reflect(vec3(0, 0, -1), n);
    float F = .04 + .96 * pow(e, 4.2);
    vec3 rf = content(p + r.xy * 110., 5.5 + log2(uDpr)) * .9 * (1. - f.f * .5);
    c = c * (1. - F) + rf * F;
    vec3 li;
    if (f.d > -7.) { // the rim highlight is about a pixel wide: supersample it
      li = vec3(0);
      for (int i = 0; i < 4; i++) {
        vec2 q = (vec2(i & 1, i >> 1) * .5 - .25 + vec2(i == 1 || i == 2 ? .12 : -.12, 0.)) / uDpr;
        Field k = f; k.d = min(f.d + dot(f.g, q), -.02);
        li += min(lightAt(k, ga), vec3(1.6));
      }
      li *= .25;
    } else li = lightAt(f, ga);
    li *= (1. - .35 * panel) * solid;
    c = slabWords(c, p + of * .35);
    if (f.e > .9) { // no sparkling pixels on the silhouette
      float ed = smoothstep(.4, 2.4, -f.d);
      li = mix(min(li, vec3(.09)), li, ed);
      c = mix(min(c, content(p - f.g * 5., 3.5 + log2(uDpr)) * .6 + .02), c, ed);
    }
    tierCoat(c, li, p, roundBox(p - uS[0].xy, uS[0].zw, uP[0].x), uS[0].xy);
    c += li;
    if (f.e > .6) {
      float sh = dot(p - uSheen.xy, vec2(.80, .60));
      c += uSheen.z * (f.e - .6) * 2.5 * (1. - inf) * (1. - f.f) * (exp(-sh * sh / 2600.) * .03 + exp(-pow((sh - 74.) / 14., 2.)) * .022);
    }
    col = mix(col, c, cov);
  }
  o = vec4(encode(col) + (hash(gl_FragCoord.xy) - .5) / 255., 1);
}`;
