import * as THREE from "three";
import { softShadowChunk } from "./soft-shadow";

/** Old walnut under a warm lamp. The grain is baked at 320 px per world unit. */
const GRAIN_URL = "/liquid/book/walnut.webp";

export interface Desk {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Resolves once the grain is on the GPU (or could not be loaded). */
  load(r: THREE.WebGLRenderer): Promise<void>;
  dispose(): void;
  u: {
    /** 0 = only the shadow is drawn (book lying on the page), 1 = the table covers the page. */
    uDesk: { value: number };
    /** Lamp over the table: 0 = dark room, 1 = fully lit. Spreads out from the book. */
    uLamp: { value: number };
    uFoot: { value: THREE.Vector4 };
    uLeft: { value: THREE.Color };
    uRight: { value: THREE.Color };
    uRefl: { value: THREE.Texture | null };
    uReflM: { value: THREE.Matrix4 };
    uWood: { value: THREE.Texture };
  };
}

export function makeDesk(): Desk {
  const blank = new THREE.DataTexture(new Uint8Array([34, 19, 12, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;
  blank.needsUpdate = true;
  let wood: THREE.Texture | null = null;
  let gone = false;
  const own = {
    uDesk: { value: 0 },
    uLamp: { value: 0 },
    uFoot: { value: new THREE.Vector4(0, 0, 0.77, 1.04) },
    uLeft: { value: new THREE.Color(0, 0, 0) },
    uRight: { value: new THREE.Color(0, 0, 0) },
    uRefl: { value: null as THREE.Texture | null },
    uReflM: { value: new THREE.Matrix4() },
    uWood: { value: blank as THREE.Texture },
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
      uniform float uDesk, uLamp;
      uniform vec4 uFoot;
      uniform vec3 uLeft, uRight;
      uniform sampler2D uRefl, uWood;
      varying vec3 vW;
      varying vec4 vR;
      float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
      // Filmic curve: deep shadows, rich browns.
      vec3 film(vec3 x) {
        const mat3 A = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777);
        const mat3 B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
        x = A * x;
        x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
        return clamp(B * x, 0., 1.);
      }
      void main() {
        vec2 p = vW.xz, c = p - uFoot.xy;
        float d = max(box(c, uFoot.zw), 0.);
        float lit = getShadowMask();
        // Contact: tight and dark where the board touches, wide and faint further out.
        float ao = 1. - (.62 * exp(-d / .035) + .30 * exp(-d / .26));

        // Lamp to the upper left, dying away towards the right.
        const vec3 lamp = vec3(-4.6, 4.9, -.4), aim = vec3(.1, 0., .1);
        vec3 l = lamp - vW;
        float r = length(l);
        l /= r;
        float cone = smoothstep(cos(.62), 1., dot(-l, normalize(aim - lamp)));
        vec3 key = vec3(1., .757, .539) * 190. * pow(r, -1.6) * cone * l.y * RECIPROCAL_PI;
        vec3 sky = vec3(.17, .165, .20);

        vec2 uv = p / vec2(8., 4.) + vec2(.37, .31);
        vec3 wood = texture(uWood, uv).rgb;
        // Lacquer follows the pores: a hint of relief and sheen from the grain itself.
        float g0 = dot(wood, vec3(.4));
        float g1 = dot(texture(uWood, uv + vec2(0., .0011)).rgb, vec3(.4));
        float relief = clamp((g0 - g1) * 26., -.35, .35);
        vec3 h = normalize(l + normalize(vec3(0., 6., 2.1) - vW));
        float sheen = pow(max(h.y, 0.), 30.) * .010 * (.6 + g0 * 14.);

        // Light thrown back by the open pages.
        float dl = max(box(c + vec2(uFoot.z * .5, 0.), vec2(uFoot.z * .5, uFoot.w)), 0.);
        float dr = max(box(c - vec2(uFoot.z * .5, 0.), vec2(uFoot.z * .5, uFoot.w)), 0.);
        vec3 bounce = (uLeft * exp(-dl / .34) + uRight * exp(-dr / .34)) * vec3(1., .85, .68);

        vec3 refl = vec3(0.);
        vec2 q = vR.xy / vR.w;
        for (int i = 0; i < 7; i++) {
          float a = float(i) * 2.399, s = sqrt(float(i) / 7.) * .018;
          refl += textureLod(uRefl, q + vec2(cos(a), sin(a) * 1.6) * s, 2.4).rgb;
        }
        refl /= 7.;

        vec3 light = key * mix(.05, 1., lit) * (1. + relief) + sky + bounce * .55;
        vec3 col = wood * light * ao + key * sheen * lit + refl * .035;
        col = film(col * 1.5);

        // The lamp comes up around the book first and reaches the far corners last.
        float reach = smoothstep(0., 1., uLamp * 1.75 - d * .24);
        vec3 room = vec3(.00304, .00304, .00478);
        col = mix(room * ao, col, reach);

        // On the page there is only the shadow, premultiplied; it crossfades to the dark room.
        float shade = mix(.30, 1., lit) * ao;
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
  return {
    mesh,
    u: own,
    async load(r) {
      if (wood) return;
      try {
        const res = await fetch(GRAIN_URL);
        if (!res.ok) return;
        const bmp = await createImageBitmap(await res.blob());
        if (gone || wood) { bmp.close(); return; }
        const t = new THREE.Texture(bmp);
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false;
        t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
        t.anisotropy = 8;
        t.needsUpdate = true;
        r.initTexture(t);
        bmp.close();
        wood = own.uWood.value = t;
      } catch {
        /* a plain brown table is still a table */
      }
    },
    dispose() {
      gone = true;
      blank.dispose();
      wood?.dispose();
    },
  };
}
