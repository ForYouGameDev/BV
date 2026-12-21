/**
 * TEST STAND-IN, not Three.js and never shipped. Implements only the calls this
 * game makes, on raw WebGL, so the game can run where `three` is not installed.
 */
export const ColorManagement = { enabled: true };
export const LinearSRGBColorSpace = 'srgb-linear', NearestFilter = 1003, DoubleSide = 2;

class Vec3 {
  x = 0; y = 0; z = 0; order = 'XYZ';
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
export class Color { constructor(hex) { this.rgb = [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; } }
export class Fog { constructor(hex, near, far) { Object.assign(this, { color: new Color(hex), near, far }); } }
export class Scene { children = new Set(); add(o) { this.children.add(o); } remove(o) { this.children.delete(o); } }
export class BufferAttribute { constructor(array, itemSize) { Object.assign(this, { array, itemSize }); } }
export class BufferGeometry {
  attributes = {}; index = null; buffers = new Map(); gl = null;
  setAttribute(n, a) { this.attributes[n] = a; }
  setIndex(a) { this.index = a; }
  computeBoundingSphere() {}
  dispose() { for (const b of this.buffers.values()) this.gl.deleteBuffer(b); this.buffers.clear(); }
}
class Material { constructor(o) { Object.assign(this, o); } dispose() {} }
export class MeshBasicMaterial extends Material {}
export class LineBasicMaterial extends Material {}
export class Mesh { visible = true; position = new Vec3(); constructor(g, m) { this.geometry = g; this.material = m; } }
export class LineSegments extends Mesh {}
export class CanvasTexture { constructor(image) { this.image = image; } }
export class PerspectiveCamera {
  position = new Vec3(); rotation = new Vec3(); aspect = 1;
  constructor(fov, aspect, near, far) { Object.assign(this, { fov, near, far }); }
  updateProjectionMatrix() {}
}

const VS = `attribute vec3 position, color; attribute vec2 uv;
uniform vec3 offset, eye; uniform vec2 angle; uniform mat4 proj;
varying vec2 vUv; varying vec3 vColor; varying float vDist;
void main() {
  vec3 p = position + offset - eye;
  float cy = cos(angle.y), sy = sin(angle.y), cx = cos(angle.x), sx = sin(angle.x);
  p = vec3(cy * p.x - sy * p.z, p.y, sy * p.x + cy * p.z);
  p = vec3(p.x, cx * p.y + sx * p.z, -sx * p.y + cx * p.z);
  vUv = uv; vColor = color; vDist = length(p);
  gl_Position = proj * vec4(p, 1.0);
}`;
const FS = `precision mediump float;
uniform sampler2D map; uniform vec3 fogColor, flatColor; uniform vec2 fog; uniform float textured, cut;
varying vec2 vUv; varying vec3 vColor; varying float vDist;
void main() {
  vec4 c = textured > 0.5 ? texture2D(map, vUv) * vec4(vColor, 1.0) : vec4(flatColor, 1.0);
  if (c.a < cut) discard;
  gl_FragColor = vec4(mix(c.rgb, fogColor, smoothstep(fog.x, fog.y, vDist)), c.a);
}`;

export class WebGLRenderer {
  constructor({ canvas }) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
    gl.getExtension('OES_element_index_uint');
    const program = this.program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    gl.linkProgram(program); gl.useProgram(program);
    this.textures = new Map(); this.ratio = 1;
  }
  setPixelRatio(r) { this.ratio = r; }
  setSize(w, h) { this.canvas.width = w * this.ratio; this.canvas.height = h * this.ratio; }
  setAnimationLoop(fn) { const tick = (t) => { fn(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  render(scene, camera) {
    const gl = this.gl, loc = (n) => gl.getUniformLocation(this.program, n);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(...scene.background.rgb, 1); gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const f = 1 / Math.tan(camera.fov * Math.PI / 360), { near, far } = camera;
    gl.uniformMatrix4fv(loc('proj'), false, [f / camera.aspect, 0, 0, 0, 0, f, 0, 0,
      0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    gl.uniform3f(loc('eye'), camera.position.x, camera.position.y, camera.position.z);
    gl.uniform2f(loc('angle'), camera.rotation.x, camera.rotation.y);
    gl.uniform3fv(loc('fogColor'), scene.fog.color.rgb);
    gl.uniform2f(loc('fog'), scene.fog.near, scene.fog.far);
    const list = [...scene.children].filter((o) => o.visible)
      .sort((a, b) => Number(!!a.material.transparent) - Number(!!b.material.transparent));
    for (const object of list) this.draw(object, loc);
  }
  draw({ geometry: g, material: m, position: p }, loc) {
    const gl = this.gl;
    g.gl = gl;
    const upload = (key, target, array) => {
      let b = g.buffers.get(key);
      if (!b) { b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, array, gl.STATIC_DRAW); g.buffers.set(key, b); }
      gl.bindBuffer(target, b);
    };
    for (const name of ['position', 'uv', 'color']) {
      const at = gl.getAttribLocation(this.program, name), a = g.attributes[name];
      if (!a) { gl.disableVertexAttribArray(at); continue; }
      upload(name, gl.ARRAY_BUFFER, a.array);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, a.itemSize, gl.FLOAT, false, 0, 0);
    }
    if (m.map) {
      if (!this.textures.has(m.map)) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.map.image);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
        this.textures.set(m.map, t);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.textures.get(m.map));
    }
    gl.uniform1f(loc('textured'), m.map ? 1 : 0);
    gl.uniform1f(loc('cut'), m.alphaTest ?? 0);
    gl.uniform3fv(loc('flatColor'), new Color(m.color ?? 0).rgb);
    gl.uniform3f(loc('offset'), p.x, p.y, p.z);
    if (m.transparent) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    else { gl.disable(gl.BLEND); gl.depthMask(true); }
    if (g.index) {
      upload('index', gl.ELEMENT_ARRAY_BUFFER, g.index.array);
      gl.drawElements(gl.TRIANGLES, g.index.array.length, gl.UNSIGNED_INT, 0);
    } else {
      gl.drawArrays(gl.LINES, 0, g.attributes.position.array.length / 3);
    }
  }
}
