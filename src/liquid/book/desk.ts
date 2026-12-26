import * as THREE from "three";
import { softShadowChunk } from "./soft-shadow";

/** Table top: near black, matt, in the interface's own #0a0a0f family. */
export interface Desk {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  u: {
    /** 0 = only the shadow is drawn (book lying on the page), 1 = the full table. */
    uDesk: { value: number };
    uFoot: { value: THREE.Vector4 };
    uLeft: { value: THREE.Color };
    uRight: { value: THREE.Color };
    uRefl: { value: THREE.Texture | null };
    uReflM: { value: THREE.Matrix4 };
  };
}

export function makeDesk(): Desk {
  const own = {
    uDesk: { value: 0 },
    uFoot: { value: new THREE.Vector4(0, 0, 0.77, 1.04) },
    uLeft: { value: new THREE.Color(0, 0, 0) },
    uRight: { value: new THREE.Color(0, 0, 0) },
    uRefl: { value: null as THREE.Texture | null },
    uReflM: { value: new THREE.Matrix4() },
  };
  const mat = new THREE.ShaderMaterial({
    lights: true,
    transparent: true,
    blending: THREE.NoBlending,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...own },
    vertexShader: /* glsl */ `
      #include <common>
      #include <shadowmap_pars_vertex>
      uniform mat4 uReflM;
      varying vec3 vW;
      varying vec4 vR;
      void main() {
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        #include <worldpos_vertex>
        #include <shadowmap_vertex>
        vec4 w = modelMatrix * vec4(position, 1.);
        vW = w.xyz;
        vR = uReflM * w;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      ${softShadowChunk}
      #include <shadowmask_pars_fragment>
      uniform float uDesk;
      uniform vec4 uFoot;
      uniform vec3 uLeft, uRight;
      uniform sampler2D uRefl;
      varying vec3 vW;
      varying vec4 vR;
      float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
      void main() {
        vec2 p = vW.xz, c = p - uFoot.xy;
        float d = max(box(c, uFoot.zw), 0.);
        float lit = getShadowMask();
        // Contact: tight and dark where the board touches, wide and faint further out.
        float ao = 1. - (.62 * exp(-d / .035) + .30 * exp(-d / .26));
        float shade = mix(.30, 1., lit) * ao;

        // A soft pool of light that dies into the page background.
        float pool = exp(-dot(p * vec2(.29, .40), p * vec2(.29, .40)));
        float grain = (noise(p * 190.) - .5) * .30 + (noise(p * 74.) - .5) * .14 + (noise(p * vec2(3.1, 5.3)) - .5) * .07;
        vec3 edge = vec3(.00304, .00304, .00478);
        vec3 desk = mix(edge, vec3(.0100, .0104, .0140) * (1. + grain), pool);

        // Light thrown back by the open pages.
        float dl = max(box(c + vec2(uFoot.z * .5, 0.), vec2(uFoot.z * .5, uFoot.w)), 0.);
        float dr = max(box(c - vec2(uFoot.z * .5, 0.), vec2(uFoot.z * .5, uFoot.w)), 0.);
        vec3 glow = uLeft * exp(-dl / .34) + uRight * exp(-dr / .34);

        vec3 refl = vec3(0.);
        vec2 q = vR.xy / vR.w;
        for (int i = 0; i < 7; i++) {
          float a = float(i) * 2.399, r = sqrt(float(i) / 7.) * .02;
          refl += textureLod(uRefl, q + vec2(cos(a), sin(a) * 1.6) * r, 2.6).rgb;
        }
        refl /= 7.;

        vec3 col = desk * shade + glow * .013 * mix(.5, 1., lit) + refl * .06 * (1. + grain * 2.);
        // Shadow only, premultiplied; crossfades to the solid table.
        vec4 bare = vec4(0., 0., 0., (1. - shade) * .82 * (1. - smoothstep(.12, .40, d)));
        vec4 o = mix(bare, vec4(col, 1.), uDesk);
        gl_FragColor = vec4(o.rgb, o.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255. * uDesk;
      }`,
  });
  // UniformsUtils merged copies; keep live references to our own.
  Object.assign(mat.uniforms, own);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return { mesh, u: own };
}
