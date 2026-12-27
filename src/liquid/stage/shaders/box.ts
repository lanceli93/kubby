import { HEADER, OPTICS, ROUND_BOX } from "./common";

// A library on the home shelf: a dark case, posters fanned out in it, and a
// frosted glass front that carries the name. One quad per box; the front looks
// at the same posters again, bent and blurred, so no extra pass is needed.

export const MAX_CARDS = 5;
/** Floats per instance; attribute layout must match `BoxBatch` in renderer.ts. */
export const BOX_FLOATS = 16 + MAX_CARDS * 4;

const each = (f: (i: number) => string) => Array.from({ length: MAX_CARDS }, (_, i) => f(i)).join("\n");

export const BOX_VS = `${HEADER}
layout(location=0) in vec4 aRect;   // x, y, w, h in CSS px
layout(location=1) in vec4 aMat;    // alpha, corner radius, height of the front, lit 0..1
layout(location=2) in vec4 aLabel;  // layer, width, height | number of posters
layout(location=3) in vec4 aHalf;   // half size of a poster, case and posters visible 0..1
${each((i) => `layout(location=${4 + i}) in vec4 aCard${i};`)} // centre, rotation, layer + sharpness
uniform vec2 uRes;
out vec2 vP;
out vec2 vPos;
flat out vec4 vRect, vMat, vLabel, vHalf;
flat out vec4 vCard[${MAX_CARDS}];
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vP = (q * 2. - 1.) * (aRect.zw * .5 + aRect.w * .12); // posters lean out a little
  vPos = aRect.xy + aRect.zw * .5 + vP;
  vRect = aRect; vMat = aMat; vLabel = aLabel; vHalf = aHalf;
${each((i) => `  vCard[${i}] = aCard${i};`)}
  gl_Position = vec4(vPos / uRes * 2. - 1., 0, 1);
}`;

export const BOX_FS = `${HEADER}
in vec2 vP;
in vec2 vPos;
flat in vec4 vRect, vMat, vLabel, vHalf;
flat in vec4 vCard[${MAX_CARDS}];
uniform sampler2DArray uPoster, uLabel;
uniform vec2 uDpr;    // pixel ratio, width of a poster texture
uniform vec4 uLamp;   // x, y, intensity, design-px scale
uniform vec2 uVeil;   // height, strength
out vec4 o;
const vec2 L2 = vec2(-.52, -.854);
${ROUND_BOX}
${OPTICS}

// what stands in the box, premultiplied. soft = blur of the outlines in px
vec4 cards(vec2 p, float lod, float soft) {
  vec4 c = vec4(0);
  float u = uLamp.w, r = 7. * u;
  int n = int(vLabel.w);
  for (int i = 0; i < n; i++) {
    vec4 s = vCard[i];
    vec2 q = p - s.xy;
    float cs = cos(s.z), sn = sin(s.z);
    q = vec2(cs * q.x + sn * q.y, cs * q.y - sn * q.x);
    float d = roundBox(q, vHalf.xy - r, r).x;
    if (d > 26. * u + soft) continue;
    c.rgb *= 1. - .62 * smoothstep(22. * u, -10. * u, d); // the shadow it throws on the ones behind
    float a = smoothstep(soft, -soft, d);
    vec2 uv = clamp(q / vHalf.xy * .5 + .5, 0., 1.);
    vec3 k = vec3(.012, .012, .018) * (1.3 - uv.y * .5);
    if (s.w >= 0.) k = mix(k, textureLod(uPoster, vec3(uv, floor(s.w)), lod).rgb, fract(s.w) / .99);
    float back = float(n - 1 - i);
    k *= mix(1. - .2 * min(ceil(back * .5), 2.), 1., vMat.w * .75);
    k += smoothstep(-1.4, -.2, d) * mix(.04, .13, smoothstep(.4, -1., q.y / vHalf.y)) * step(soft, 1.5);
    c = mix(c, vec4(k, 1), a);
  }
  return c;
}

void main() {
  vec2 hs = vRect.zw * .5, p = vP;
  float u = uLamp.w, dpr = uDpr.x, r = vMat.y, aa = .5 / dpr, lit = vMat.w;
  float lod = max(log2(uDpr.y / max(2. * vHalf.x * dpr, 1.)) - .3, 0.);
  vec2 L = uLamp.xy - vPos;
  float near = exp(-dot(L, L) / (2. * 12000. * u * u)) * uLamp.z;

  // the case: a dark back wall
  float up = vRect.w * .30;
  vec3 b = roundBox(p - vec2(0., up * .5), vec2(hs.x, hs.y - up * .5) - r, r);
  float cb = clamp(.5 - b.x * dpr, 0., 1.);
  float yb = (p.y + hs.y - up) / (vRect.w - up);
  vec3 wall = vec3(.0125, .0125, .018) * (1.5 - yb * .7) + vec3(.02, .021, .03) * near;
  wall += smoothstep(-1.5, -.3, b.x) * (vec3(.055, .057, .07) * (.35 + .65 * max(dot(b.yz, L2), 0.)) + .12 * near);
  vec4 c = vec4(wall, 1) * cb * .92;

  vec4 k = cards(p, lod, aa) * step(p.y, hs.y - vMat.z * .5); // below that only the front shows them
  c = k + c * (1. - k.a);

  c *= vHalf.z;

  // the glass front
  vec2 fh = vec2(hs.x, vMat.z * .5), fp = p - vec2(0., hs.y - fh.y);
  vec3 f = roundBox(fp, fh - r, r);
  if (fp.y < 0.) c.rgb *= 1. - .5 * smoothstep(20. * u, 0., f.x) * step(abs(p.x), hs.x);
  if (f.x < aa) {
    float w = 13. * u, h = 8. * u, x = clamp(-f.x / w, 0., 1.);
    float m = min(1. - x, .992), m3 = 1. - m * m * m;
    vec3 n = normalize(vec3(f.yz * h / w * m * m / pow(m3, .6667), 1.));
    vec2 sp = p + refr(n, h * pow(m3, .3333) + 26. * u);
    vec3 g = vec3(0);
    for (int i = 0; i < 9; i++) {
      float an = float(i) * 2.3999, q = sqrt((float(i) + .5) / 9.);
      vec4 s = cards(sp + vec2(cos(an), sin(an)) * q * 13. * u, lod + 3.4, 7. * u);
      g += s.rgb + wall * (1. - s.a);
    }
    g /= 9.;
    g = g * .95 / (1. + g * 2.6) + vec3(.014, .0145, .019);
    g *= mix(1., .8, smoothstep(-1., 1., fp.y / fh.y)) * (1. + .22 * lit);
    float e = 1. - n.z;
    g *= mix(vec3(1), vec3(.62, .67, .74), smoothstep(.15, .95, e));
    g += pow(max(dot(f.yz, -L2), 0.), 2.5) * smoothstep(1., .1, x) * smoothstep(0., .12, x) * .03;
    vec3 li = vec3(0);
    for (int i = 0; i < 4; i++) {
      float d = min(f.x + dot(f.yz, (vec2(i & 1, i >> 1) * .5 - .25) / dpr), -.02);
      float z = min(1. - clamp(-d / w, 0., 1.), .992);
      vec3 nn = normalize(vec3(f.yz * h / w * z * z / pow(1. - z * z * z, .6667), 1.));
      li += min(env(reflect(vec3(0, 0, -1), nn)) * (.04 + .96 * pow(1. - nn.z, 4.2)) + smoothstep(1.7, 0., -d) * (.06 + .26 * max(dot(f.yz, L2), 0.) + .12 * max(dot(f.yz, -L2), 0.)), vec3(1.6));
    }
    g += li * .25 * (.75 + .35 * lit);
    g += vec3(.80, .84, 1.) * near * (.012 + .30 * smoothstep(1.9, .2, -f.x));
    if (vLabel.x > -.5) {
      vec2 t = vec2((p.x + vLabel.y * .5) / vLabel.y, 1. - (hs.y - p.y) / vLabel.z);
      if (all(greaterThan(t, vec2(0.))) && all(lessThan(t, vec2(1.)))) g = mix(g, vec3(.92, .92, .95), textureLod(uLabel, vec3(t, vLabel.x), 0.).r);
    }
    float cf = clamp(.5 - f.x * dpr, 0., 1.);
    c = mix(c, vec4(g, 1), cf);
  }
  o = c * vMat.x * (1. - uVeil.y * smoothstep(uVeil.x, uVeil.x * .25, vPos.y));
}`;
