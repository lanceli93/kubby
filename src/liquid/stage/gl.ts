// Thin WebGL2 helpers: programs that link off the main thread, mipped sRGB
// render targets, texture parameters.

export type GL = WebGL2RenderingContext;

export interface Program {
  handle: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}

interface PendingProgram extends Program {
  shaders: WebGLShader[];
  name: string;
}

export function beginProgram(gl: GL, name: string, vs: string, fs: string): PendingProgram {
  const handle = gl.createProgram()!;
  const shaders = ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const).map(([type, src]) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(handle, s);
    return s;
  });
  gl.linkProgram(handle);
  return { handle, shaders, name, u: {} };
}

/** Waits for all links without blocking the main thread, then collects uniforms. */
export async function finishPrograms(gl: GL, list: PendingProgram[]): Promise<void> {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  for (const p of list) {
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(p.handle, parallel.COMPLETION_STATUS_KHR))
      await new Promise((r) => setTimeout(r, 8));
    if (gl.isContextLost()) throw new Error("context lost");
    if (!gl.getProgramParameter(p.handle, gl.LINK_STATUS)) {
      const log = p.shaders.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p.handle);
      throw new Error(`liquid stage: ${p.name} shader failed\n${log}`);
    }
    const n = gl.getProgramParameter(p.handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p.handle, i)!.name;
      p.u[name.replace("[0]", "")] = gl.getUniformLocation(p.handle, name);
    }
    for (const s of p.shaders) gl.deleteShader(s);
  }
}

export function filterMipped(gl: GL, target: number, wrap: number = gl.CLAMP_TO_EDGE) {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
}

export function filterLinear(gl: GL, target: number) {
  filterMipped(gl, target);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
}

export const mipLevels = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1;

/** Screen-sized colour target with a full mip chain; allocated on first use. */
export class Target {
  tex: WebGLTexture | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: GL) {}

  bind(w: number, h: number) {
    const { gl } = this;
    if (!this.tex || this.w !== w || this.h !== h) {
      this.free();
      this.w = w;
      this.h = h;
      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texStorage2D(gl.TEXTURE_2D, mipLevels(w, h), gl.SRGB8_ALPHA8, w, h);
      filterMipped(gl, gl.TEXTURE_2D, gl.MIRRORED_REPEAT);
      this.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
  }

  /** Call when done drawing: the blurred reads come from the mips. */
  mip() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  free() {
    if (this.tex) this.gl.deleteTexture(this.tex);
    if (this.fbo) this.gl.deleteFramebuffer(this.fbo);
    this.tex = null;
    this.fbo = null;
  }
}
