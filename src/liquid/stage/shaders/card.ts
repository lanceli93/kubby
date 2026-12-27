import { HEADER, ROUND_BOX } from "./common";

// While something travels: one solid card (the next picture) growing out of a
// poster, or coming in from the side, over whatever was on screen before.
export const CARD_FS = `${HEADER}
uniform sampler2D uUnder, uOver;
uniform sampler2DArray uPoster, uLarge, uWide, uHero;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uRect;   // card: centre, half size
uniform vec4 uCard;   // corner radius, progress 0..1, fade only 0..1, side shift of what is underneath (px)
uniform float uAlpha;
uniform vec3 uFace;   // texture layer (-1 none), source (0 poster, 1 large, 2 landscape), face aspect
out vec4 o;
${ROUND_BOX}
vec3 face(vec2 t) {
  if (uFace.y < .5) return texture(uPoster, vec3(t, uFace.x)).rgb;
  if (uFace.y < 1.5) return texture(uLarge, vec3(t, uFace.x)).rgb;
  if (uFace.y > 2.5) return texture(uHero, vec3(t, uFace.x)).rgb;
  return texture(uWide, vec3(t, uFace.x)).rgb;
}
void main() {
  vec2 p = gl_FragCoord.xy / uDpr, c = uRes * .5;
  float k = uCard.y;
  if (uCard.z > .5) { o = vec4(mix(textureLod(uUnder, p / uRes, 0.).rgb, textureLod(uOver, p / uRes, 0.).rgb, k), 1.); return; }
  float dim = smoothstep(0., .8, k);
  vec3 a = roundBox(p - uRect.xy, uRect.zw - uCard.x, uCard.x);
  // the wall steps back: a touch smaller, darker, softer, and shaded where the card floats over it
  vec2 back = (p - c - vec2(uCard.w, 0.)) / (1. - .03 * k) + c;
  vec3 w = textureLod(uUnder, back / uRes, dim * 2.).rgb * (1. - .7 * dim) * (1. - .5 * exp(-max(a.x, 0.) / 38.) * smoothstep(0., .1, k));
  float m = clamp(.5 - a.x * uDpr, 0., 1.) * smoothstep(.001, .012, k) * uAlpha;
  if (m <= 0.) { o = vec4(w, 1.); return; }
  vec2 q = p - uRect.xy;
  float s = max(uRect.z / c.x, uRect.w / c.y);
  vec3 v = textureLod(uOver, vec2((q.x + uRect.z) / s, q.y / s + c.y) / uRes, max(-log2(s), 0.)).rgb;
  float mx = uFace.x > -.5 ? smoothstep(.02, uFace.y > 2.5 ? .5 : .42, k) : 1.;
  if (mx < 1.) {
    if (uFace.y > 2.5) {
      // the tile shows the same still: move from its crop to the full-screen one, both layers together, or it is seen twice
      float I = 16. / 9., A = uRes.x / uRes.y, z = uRect.z / uRect.w / I;
      vec2 n = q / (2. * uRect.zw) + .5, sp = vec2((q.x + uRect.z) / s, q.y / s + c.y) / uRes;
      vec2 ut = (n - vec2(.5, .4)) * vec2(min(z, 1.), min(1. / z, 1.)) + vec2(.5, .4);
      vec2 us = A > I ? vec2(sp.x, sp.y * I / A + (1. - I / A) * .22) : vec2((sp.x - .5) * A / I + .5, sp.y);
      vec2 uv = mix(ut, us, smoothstep(0., .5, k));
      vec2 at = A > I ? vec2(uv.x, (uv.y - (1. - I / A) * .22) * A / I) : vec2((uv.x - .5) * I / A + .5, uv.y);
      vec2 e2 = smoothstep(-.08, 0., min(at, 1. - at));
      v = mix(face(uv), textureLod(uOver, at, max(-log2(s), 0.)).rgb, mx * e2.x * e2.y);
    } else {
      float h = max(uRect.z / uFace.z, uRect.w);
      v = mix(face(q / vec2(h * uFace.z, h) * .5 + .5), v, mx);
    }
  }
  float e = (a.x + 1.1) / .8;
  v += vec3(.8, .85, .95) * exp(-e * e) * .22 * (1. - dim) * smoothstep(0., .12, k) * max(dot(a.yz, vec2(.52, .854)), .25);
  o = vec4(mix(w, v, m), 1.);
}`;
