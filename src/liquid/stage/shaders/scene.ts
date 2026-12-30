import { HEADER } from "./common";

// The picture behind a detail page: still (or a soft enlargement of the
// poster until the still is there), scrims, optional title text with halo.
export const SCENE_FS = `${HEADER}
uniform sampler2D uStill, uText;
uniform sampler2DArray uPoster;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uK;       // shadow floor, scrim 0..1, exposure, extra dim 0..1
uniform vec4 uFrom;    // still-over-poster 0..1, poster layer (-1 none), still aspect, poster aspect
uniform float uShade;  // 0 = scrim from the left, 1 = from below, 2 = even
uniform vec4 uTextRect;
uniform vec4 uTint, uGlow; // tint, coat amount | near px, far px, near strength, far strength
out vec4 o;

// a square cover is all there ever is behind an album: softer than a poster that waits for its still
vec3 softer(vec2 uv, float layer) {
  vec3 c = vec3(0.); float w = 0.;
  for (int i = 0; i < 28; i++) {
    float f = (float(i) + .5) / 28., a = float(i) * 2.39996, r = sqrt(f) * .2, k = exp(-f * 1.6);
    c += textureLod(uPoster, vec3(uv + vec2(cos(a), sin(a)) * r, layer), 5.).rgb * k; w += k;
  }
  return c / w;
}

vec3 soft(vec2 uv, float layer) {
  vec3 c = vec3(0.); float w = 0.;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 12.) * .09;
    c += textureLod(uPoster, vec3(uv + vec2(cos(a) * 1.5, sin(a)) * r, layer), 4.).rgb; w += 1.;
  }
  return c / w;
}

// halo gathered from the mipped text mask (r = title ink)
vec3 titleGlow(vec3 c, vec2 tu, vec2 size, float ui) {
  if (uTint.w < .002 || any(lessThan(tu, vec2(-.12))) || any(greaterThan(tu, vec2(1.12)))) return c;
  float i1 = 0., w1 = 0., i2 = 0.;
  for (int i = 0; i < 40; i++) {
    float f = (float(i) + .5) / 40., r = sqrt(f) * 2.2, an = float(i) * 2.39996, w = exp(-r * r * .5);
    vec2 d = vec2(cos(an), sin(an)) * r / size;
    i1 += w * textureLod(uText, tu + d * uGlow.x, log2(max(uGlow.x * uDpr * .42, 1.))).r;
    i2 += w * textureLod(uText, tu + d * uGlow.y, log2(max(uGlow.y * uDpr * .42, 1.))).r;
    w1 += w;
  }
  i1 /= w1; i2 /= w1;
  return c * (1. + uTint.rgb * (i1 * uGlow.z + i2 * uGlow.w) * uTint.w * 2. * ui)
    + uTint.rgb * (i1 * uGlow.z * .42 + i2 * uGlow.w * .30) * uTint.w * ui;
}

void main() {
  vec2 p = gl_FragCoord.xy / uDpr, s = p / uRes;
  float A = uRes.x / uRes.y, I = uFrom.z;
  // cover fit; when the screen is wider than the still keep the upper part
  vec2 uv = A > I ? vec2(s.x, s.y * I / A + (1. - I / A) * .22) : vec2((s.x - .5) * A / I + .5, s.y);
  vec3 c = vec3(.004, .004, .0065);
  if (uFrom.x < .999 && uFrom.y > -.5) {
    float P = uFrom.w;
    vec2 pv = A > P ? vec2(s.x, s.y * P / A + (1. - P / A) * .3) : vec2((s.x - .5) * A / P + .5, s.y);
    c = (P > .9 ? softer(pv, uFrom.y) : soft(pv, uFrom.y)) * .5;
  }
  if (uFrom.x > .001) c = mix(c, texture(uStill, uv).rgb, uFrom.x);

  float ui = uK.y;
  float left = smoothstep(.0, .66, s.x), below = smoothstep(1.02, .56, s.y), top = smoothstep(-.12, .16, s.y);
  vec2 el = (s - vec2(.08, .74)) / vec2(.56, .62);
  float desk = mix(.30, 1., smoothstep(.1, 1., length(el))) * mix(uK.x * .7, 1., left) * mix(.05, 1., below) * mix(.35, 1., top);
  float phone = mix(uK.x * .3, 1., smoothstep(.78, .22, s.y)) * mix(.35, 1., top);
  float even = .62 * mix(.45, 1., top) * mix(.7, 1., smoothstep(1.1, .5, s.y));
  float shade = uShade > 1.5 ? even : mix(desk, phone, uShade);
  c *= mix(1., shade * uK.z, ui);
  c *= 1. - .82 * uK.w;

  if (uTextRect.z > 1.) {
    vec2 tu = (p - uTextRect.xy) / uTextRect.zw;
    c = titleGlow(c, tu, uTextRect.zw, ui);
    if (all(greaterThan(tu, vec2(0))) && all(lessThan(tu, vec2(1)))) {
      vec4 t = textureLod(uText, tu, 0.);
      c = mix(c, mix(vec3(.93, .93, .96), mix(uTint.rgb, vec3(1.), .42), t.g / max(t.a, .01)), t.a * ui);
    }
  }
  o = vec4(c, 1.);
}`;
