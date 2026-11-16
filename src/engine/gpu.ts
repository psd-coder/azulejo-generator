import common from "./shaders/common.glsl?raw";
import grout from "./shaders/grout.frag?raw";
import quadVertex from "./shaders/quad.vert?raw";
import textureColor from "./shaders/texture-color.frag?raw";
import textureHeight from "./shaders/texture-height.frag?raw";
import tileColor from "./shaders/tile-color.frag?raw";
import tileHeight from "./shaders/tile-height.frag?raw";

// The names of the glaze frequencies in the order of `uWaves` in common.glsl.
export const WAVE_NAMES = [
  "crack",
  "crackWarp",
  "crackSeen",
  "undulation",
  "rippleWarp",
  "ripple",
  "rippleSeen",
  "peel",
  "wavesWarp",
  "waves",
  "wash",
  "warm",
  "glossU",
  "glossV",
  "rippleBreak",
  "peelWarp",
] as const;

const PROGRAMS = {
  tileHeight,
  tileColor,
  textureHeight,
  textureColor,
  grout,
} as const;

export type ProgramName = keyof typeof PROGRAMS;

export type UniformValue = number | boolean | readonly number[] | WebGLTexture;
export type Uniforms = Record<string, UniformValue>;

// `size` is the length of an array uniform and 1 for any other uniform.
type ActiveUniform = { location: WebGLUniformLocation; type: number; size: number; array: boolean };

type Program = { program: WebGLProgram; uniforms: Map<string, ActiveUniform> };

type Target = { framebuffer: WebGLFramebuffer; textures: WebGLTexture[]; w: number; h: number };

type Gpu = {
  gl: WebGL2RenderingContext;
  programs: Map<ProgramName, Program>;
  targets: Map<string, Target>;
  textures: Map<string, WebGLTexture>;
};

let current: Gpu | null = null;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL could not create a shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`a shader does not compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, fragment: string): Program {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, `#version 300 es\n${quadVertex}`));
  gl.attachShader(
    program,
    compile(gl, gl.FRAGMENT_SHADER, `#version 300 es\n${common}\n${fragment}`),
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`a shader program does not link: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = new Map<string, ActiveUniform>();
  const count: number = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const location = gl.getUniformLocation(program, info.name);
    if (!location) continue;
    const array = info.name.endsWith("[0]");
    const name = array ? info.name.slice(0, -3) : info.name;
    uniforms.set(name, { location, type: info.type, size: info.size, array });
  }
  return { program, uniforms };
}

function createGpu(): Gpu {
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
  });
  if (!gl) throw new Error("this browser has no WebGL2, which the renderer needs");
  if (!gl.getExtension("EXT_color_buffer_float")) {
    throw new Error("this browser cannot render to float textures in WebGL2");
  }
  gl.bindVertexArray(gl.createVertexArray());
  return { gl, programs: new Map(), targets: new Map(), textures: new Map() };
}

// The context of the worker. A lost context is created again, and its programs and textures
// with it.
function gpu(): Gpu {
  if (!current || current.gl.isContextLost()) current = createGpu();
  return current;
}

function programOf(state: Gpu, name: ProgramName): Program {
  let program = state.programs.get(name);
  if (!program) {
    program = link(state.gl, PROGRAMS[name]);
    state.programs.set(name, program);
  }
  return program;
}

function setUniforms(gl: WebGL2RenderingContext, program: Program, uniforms: Uniforms): void {
  let unit = 0;
  for (const [name, value] of Object.entries(uniforms)) {
    const uniform = program.uniforms.get(name);
    if (!uniform) continue;
    const { location, type } = uniform;
    if (value instanceof WebGLTexture) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value);
      gl.uniform1i(location, unit++);
      continue;
    }
    const list = typeof value === "object" ? value : [Number(value)];
    switch (type) {
      case gl.FLOAT:
        gl.uniform1fv(location, list);
        break;
      case gl.FLOAT_VEC2:
        gl.uniform2fv(location, list);
        break;
      case gl.FLOAT_VEC3:
        gl.uniform3fv(location, list);
        break;
      case gl.FLOAT_VEC4:
        gl.uniform4fv(location, list);
        break;
      case gl.INT:
      case gl.BOOL:
        gl.uniform1iv(location, list);
        break;
      case gl.UNSIGNED_INT:
        gl.uniform1uiv(location, list);
        break;
      default:
        throw new Error(`the uniform ${name} has a type the renderer does not set`);
    }
  }
}

const COMPONENTS: Record<number, number> = {
  [WebGL2RenderingContext.FLOAT]: 1,
  [WebGL2RenderingContext.FLOAT_VEC2]: 2,
  [WebGL2RenderingContext.FLOAT_VEC3]: 3,
  [WebGL2RenderingContext.FLOAT_VEC4]: 4,
  [WebGL2RenderingContext.INT]: 1,
  [WebGL2RenderingContext.BOOL]: 1,
  [WebGL2RenderingContext.UNSIGNED_INT]: 1,
};

// WebGL leaves a uniform at 0 when a pass does not set it, and ignores a value of the wrong
// length. So in development the first pass of each program checks every uniform that its
// shader reads. A value that the shader lacks is not an error: the compiler drops each uniform
// that a shader does not use, and the passes share their glaze values.
const checkedPrograms = new Set<ProgramName>();

function checkUniforms(name: ProgramName, program: Program, uniforms: Uniforms): void {
  if (checkedPrograms.has(name)) return;
  checkedPrograms.add(name);
  for (const [uniform, { type, size, array }] of program.uniforms) {
    const value = uniforms[uniform];
    if (value === undefined) {
      throw new Error(`the shader ${name} reads ${uniform}, but the pass does not set it`);
    }
    const components = COMPONENTS[type];
    if (components === undefined) {
      if (!(value instanceof WebGLTexture)) {
        throw new Error(`the shader ${name} reads ${uniform} as a texture, but gets a number`);
      }
      continue;
    }
    const length = typeof value === "object" && !(value instanceof WebGLTexture) ? value.length : 1;
    const fits = array
      ? length % components === 0 && length >= size * components
      : length === components;
    if (!fits) {
      throw new Error(
        `the shader ${name} reads ${uniform} with ${size * components} values, got ${length}`,
      );
    }
  }
}

const FORMATS = {
  rgba32f: { internal: WebGL2RenderingContext.RGBA32F, type: WebGL2RenderingContext.FLOAT },
  rgba8: { internal: WebGL2RenderingContext.RGBA8, type: WebGL2RenderingContext.UNSIGNED_BYTE },
} as const;

function nearestTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

// A render target at least w by h, which grows as needed. A draw only uses its top left part.
function targetOf(
  state: Gpu,
  name: string,
  formats: (keyof typeof FORMATS)[],
  w: number,
  h: number,
): Target {
  const { gl } = state;
  const known = state.targets.get(name);
  if (known && known.w >= w && known.h >= h) return known;
  if (known) {
    gl.deleteFramebuffer(known.framebuffer);
    for (const texture of known.textures) gl.deleteTexture(texture);
  }
  const size = { w: Math.max(w, known?.w ?? 0), h: Math.max(h, known?.h ?? 0) };
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const textures = formats.map((format, i) => {
    const { internal, type } = FORMATS[format];
    const texture = nearestTexture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, size.w, size.h, 0, gl.RGBA, type, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
    return texture;
  });
  gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error("WebGL cannot render to the textures of the renderer");
  }
  const target = { framebuffer, textures, ...size };
  state.targets.set(name, target);
  return target;
}

export type DataTexture =
  | { format: "r32f"; w: number; h: number; data: Float32Array }
  | { format: "rgba8"; w: number; h: number; data: Uint8Array | Uint8ClampedArray };

// Uploads `data` into the texture of `slot`, which the next draw that names it reads.
function upload(state: Gpu, slot: string, texture: DataTexture): WebGLTexture {
  const { gl } = state;
  let handle = state.textures.get(slot);
  if (!handle) {
    handle = nearestTexture(gl);
    state.textures.set(slot, handle);
  }
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (texture.format === "r32f") {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R32F,
      texture.w,
      texture.h,
      0,
      gl.RED,
      gl.FLOAT,
      texture.data,
    );
  } else {
    const bytes = new Uint8Array(texture.data.buffer, texture.data.byteOffset, texture.data.length);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      texture.w,
      texture.h,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bytes,
    );
  }
  return handle;
}

// Keeps an uploaded texture while its key stays the same, such as the paint of the frame.
const keptKeys = new Map<string, string>();

function uploadKept(state: Gpu, slot: string, key: string, texture: () => DataTexture) {
  const handle = state.textures.get(slot);
  if (handle && keptKeys.get(slot) === key) return handle;
  keptKeys.set(slot, key);
  return upload(state, slot, texture());
}

// `outputs` names the sampler uniform through which later passes read each output.
export type Pass = {
  program: ProgramName;
  outputs: { name: string; format: keyof typeof FORMATS }[];
  w: number;
  h: number;
  uniforms: Uniforms;
};

export type Inputs = {
  data?: Record<string, DataTexture>;
  kept?: Record<string, { key: string; texture: () => DataTexture }>;
};

// Runs `passes` one after another and reads the RGBA pixels of the first output of the last
// one, row y = 0 of the shaders first. Everything binds and reads within this call, so renders
// that wait in between do not disturb each other.
export function runPasses(passes: Pass[], inputs: Inputs): Uint8Array<ArrayBuffer> {
  const state = gpu();
  const { gl } = state;
  const textures: Record<string, WebGLTexture> = {};
  for (const [name, texture] of Object.entries(inputs.data ?? {})) {
    textures[name] = upload(state, name, texture);
  }
  for (const [name, { key, texture }] of Object.entries(inputs.kept ?? {})) {
    textures[name] = uploadKept(state, name, key, texture);
  }
  let last: Target | null = null;
  let size = { w: 0, h: 0 };
  for (const pass of passes) {
    const program = programOf(state, pass.program);
    const formats = pass.outputs.map((output) => output.format);
    const target = targetOf(state, pass.program, formats, pass.w, pass.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, pass.w, pass.h);
    gl.useProgram(program.program);
    const uniforms = { ...textures, ...pass.uniforms };
    if (import.meta.env.DEV) checkUniforms(pass.program, program, uniforms);
    setUniforms(gl, program, uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    pass.outputs.forEach((output, i) => {
      const texture = target.textures[i];
      if (texture) textures[output.name] = texture;
    });
    last = target;
    size = { w: pass.w, h: pass.h };
  }
  if (!last) throw new Error("a render on the GPU needs a pass");
  const pixels = new Uint8Array(size.w * size.h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, last.framebuffer);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.readPixels(0, 0, size.w, size.h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  if (gl.isContextLost()) throw new Error("the GPU context was lost during a render");
  return pixels;
}
