/** Loads chunks around the player, builds their meshes and frees distant ones. */
import * as THREE from 'three';
import { CHUNK } from '../core/config.js';
import { meshChunk } from './mesher.js';
import { chunkKey } from './voxels.js';

const MAX_PENDING = 4;
const MESH_BUDGET_MS = 7;

export function createStreamer({ scene, voxels, worker, atlas }) {
  const materials = {
    solid: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 }),
    water: new THREE.MeshBasicMaterial({
      map: atlas, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }),
  };
  // Low mist: fog that is thickest near a chosen height. Shared by both materials.
  const fogUniforms = { uGroundFog: { value: 0 }, uFogTop: { value: 40 }, uFogThick: { value: 12 } };
  for (const material of Object.values(materials)) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, fogUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'varying float vWorldY;\n#include <common>')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', 'varying float vWorldY;\nuniform float uGroundFog, uFogTop, uFogThick;\n#include <common>')
        .replace('#include <fog_fragment>', `#ifdef USE_FOG
  float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  float lowMist = clamp((uFogTop - vWorldY) / uFogThick, 0.0, 1.0);
  fogFactor = clamp(fogFactor + uGroundFog * lowMist * smoothstep(0.0, fogFar * 0.5, vFogDepth) * 0.9, 0.0, 1.0);
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`);
    };
  }
  const meshes = new Map();  // key -> { cx, cz, parts: Mesh[] }
  const pending = new Set();
  const dirty = new Set();
  let offsets = [], radius = 0;

  function setRadius(r) {
    radius = r;
    offsets = [];
    for (let z = -r - 1; z <= r + 1; z++) {
      for (let x = -r - 1; x <= r + 1; x++) offsets.push([x, z]);
    }
    offsets.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  }

  function dispose(key) {
    for (const part of meshes.get(key)?.parts ?? []) {
      scene.remove(part);
      part.geometry.dispose();
    }
    meshes.delete(key);
  }

  function build(cx, cz) {
    const key = chunkKey(cx, cz);
    const result = meshChunk((dx, dz) => voxels.chunks.get(chunkKey(cx + dx, cz + dz)));
    dispose(key);
    const parts = [];
    for (const name of ['solid', 'water']) {
      const buf = result[name];
      if (!buf.index.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(buf.position, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(buf.uv, 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(buf.color, 3));
      geometry.setIndex(new THREE.BufferAttribute(buf.index, 1));
      geometry.computeBoundingSphere(); // used by Three.js for frustum culling
      const mesh = new THREE.Mesh(geometry, materials[name]);
      mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
      scene.add(mesh);
      parts.push(mesh);
    }
    meshes.set(key, { cx, cz, parts });
  }

  const ready = (cx, cz) => {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) if (!voxels.chunks.has(chunkKey(cx + dx, cz + dz))) return false;
    }
    return true;
  };

  return {
    fogUniforms,
    /** Multiplies every block colour: how the time of day and weather light the terrain. */
    setTint(r, g, b) { materials.solid.color.setRGB(r, g, b); materials.water.color.setRGB(r, g, b); },
    setRadius,
    receive({ cx, cz, data }) {
      pending.delete(chunkKey(cx, cz));
      voxels.add(cx, cz, data);
    },
    markDirty(keys) { for (const key of keys) dirty.add(key); },
    update(px, pz) {
      const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
      const far = (cx, cz, extra) => Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > radius + extra;

      for (const [key, m] of meshes) if (far(m.cx, m.cz, 1)) dispose(key);
      for (const key of voxels.chunks.keys()) {
        const [cx, cz] = key.split(',').map(Number);
        if (far(cx, cz, 2)) voxels.remove(key);
      }

      // Player edits rebuild immediately so there is no visible lag.
      for (const key of dirty) {
        const m = meshes.get(key);
        if (m && ready(m.cx, m.cz)) build(m.cx, m.cz);
      }
      dirty.clear();

      const start = performance.now();
      for (const [dx, dz] of offsets) {
        const cx = pcx + dx, cz = pcz + dz, key = chunkKey(cx, cz);
        if (!voxels.chunks.has(key)) {
          if (!pending.has(key) && pending.size < MAX_PENDING) {
            pending.add(key);
            worker.postMessage({ type: 'generate', cx, cz });
          }
        } else if (!meshes.has(key) && Math.abs(dx) <= radius && Math.abs(dz) <= radius
          && performance.now() - start < MESH_BUDGET_MS && ready(cx, cz)) {
          build(cx, cz);
        }
      }
    },
    stats: () => ({ chunks: voxels.chunks.size, meshes: meshes.size, pending: pending.size }),
    destroy() {
      for (const key of [...meshes.keys()]) dispose(key);
      for (const key of [...voxels.chunks.keys()]) voxels.remove(key);
      materials.solid.dispose();
      materials.water.dispose();
    },
  };
}
