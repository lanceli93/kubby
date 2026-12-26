import * as THREE from "three";

/**
 * Shadows that sharpen towards the point of contact: a page about to land has a
 * crisp shadow, one standing upright a wide one. The depth map only answers
 * "is this point lit", so caster distance is estimated by asking again for two
 * points lifted towards the light.
 */
const CHUNK = THREE.ShaderChunk.shadowmap_pars_fragment.replace("float getShadow( sampler2DShadow", "float getShadowPlain( sampler2DShadow").replace(
  /#endif\s*$/,
  /* glsl */ `
  float getShadow(sampler2DShadow map, vec2 size, float strength, float bias, float radius, vec4 c) {
    c.xyz /= c.w;
    c.z += bias;
    if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
    float phi = interleavedGradientNoise(gl_FragCoord.xy) * PI2;
    float low = 0., high = 0.;
    for (int i = 0; i < 7; i++) {
      vec2 o = vogelDiskSample(i, 7, phi) * .010;
      low += textureLod(map, vec3(c.xy + o, c.z - .005), 0.);
      high += textureLod(map, vec3(c.xy + o, c.z - .022), 0.);
    }
    float r = mix(.0010, .0042, clamp((1. - low / 7.) * 2.6, 0., 1.));
    r = mix(r, .0086, clamp((1. - high / 7.) * 2.6, 0., 1.)) * radius;
    float s = 0.;
    for (int i = 0; i < 32; i++) s += textureLod(map, vec3(c.xy + vogelDiskSample(i, 32, phi) * r, c.z), 0.);
    // Paper lets some light through; only where it nearly touches is the shadow full.
    return mix(1., s / 32., strength * mix(1., .78, clamp(1. - high / 7., 0., 1.)));
  }
#endif`,
);

export const softShadowChunk = CHUNK;

export function softShadows<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <shadowmap_pars_fragment>", CHUNK);
  };
  return m;
}
