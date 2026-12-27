/** Dropped items: ONE pooled InstancedMesh (1 draw call, max 96 drops), tiny physics (gravity + floor), magnet pickup, merging. */
import * as THREE from 'three';
import { BLOCKS } from '../blocks/registry.js';
import { itemColor } from './icons.js';

export const MAX_DROPS = 96, PICKUP = 1.0, MAGNET = 2.6, LIFETIME = 300;

export function createDrops({ scene }) {
  const list = [], free = [];
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_DROPS);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 3), 3); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'drops'; scene.add(mesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const solidAt = (voxels, x, y, z) => { const b = BLOCKS[voxels.get(Math.floor(x), Math.floor(y), Math.floor(z))]; return Boolean(b && b.solid); };

  const api = {
    get count() { return list.length; },
    /** Spawns a drop (merges into a close drop of the same item). Returns false when the pool is full (caller keeps the item). */
    spawn(id, count, x, y, z, vx = 0, vy = 2.2, vz = 0, dur = undefined) {
      for (const d of list) if (d.id === id && dur === undefined && d.dur === undefined && d.count < 64 && Math.hypot(d.x - x, d.y - y, d.z - z) < 0.9) { d.count = Math.min(64, d.count + count); d.age = 0; return true; }
      if (list.length >= MAX_DROPS) return false;
      list.push({ id, count, x, y, z, vx, vy, vz, age: 0, t: Math.random() * 6, dur }); return true;
    },
    /** collect(id,count,dur) -> leftover count (inventory.add). Items that do not fit stay in the world. */
    update(dt, player, voxels, collect) {
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i]; d.age += dt; d.t += dt;
        if (d.age > LIFETIME) { list.splice(i, 1); continue; }
        const dx = player.pos.x - d.x, dy = player.pos.y + 0.7 - d.y, dz = player.pos.z - d.z, dist = Math.hypot(dx, dy, dz);
        if (d.age > 0.5 && dist < MAGNET) { const k = (MAGNET - dist + 0.5) * 4 * dt / Math.max(dist, 0.1); d.vx += dx * k * 6; d.vy += dy * k * 6; d.vz += dz * k * 6; }
        d.vy -= 18 * dt;
        const nx = d.x + d.vx * dt, ny = d.y + d.vy * dt, nz = d.z + d.vz * dt;
        if (!solidAt(voxels, nx, d.y, d.z)) d.x = nx; else d.vx = 0;
        if (!solidAt(voxels, d.x, d.y, nz)) d.z = nz; else d.vz = 0;
        if (!solidAt(voxels, d.x, ny - 0.12, d.z)) d.y = ny; else { d.vy = 0; d.vx *= 0.6; d.vz *= 0.6; d.y = Math.floor(d.y - 0.12) + 1.12; }
        if (dist < PICKUP && d.age > 0.4) { const left = collect(d.id, d.count, d.dur); if (left < d.count) { api.onCollected?.(d.id, d.count - left); d.count = left; } if (d.count <= 0) { list.splice(i, 1); continue; } }
      }
      mesh.count = list.length;
      for (let i = 0; i < list.length; i++) {
        const d = list[i]; q.setFromAxisAngle(up, d.t * 1.6); p.set(d.x, d.y + 0.14 + Math.sin(d.t * 3) * 0.04, d.z); m4.compose(p, q, s); mesh.setMatrixAt(i, m4);
        col.set(itemColor(d.id)); mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.visible = list.length > 0;
    },
    setTint(r, g, b) { mesh.material.color.setRGB(r, g, b); },
    clear() { list.length = 0; free.length = 0; mesh.count = 0; },
    dispose() { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); list.length = 0; },
    list,
  };
  return api;
}
