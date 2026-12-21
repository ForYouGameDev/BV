/**
 * Biome map: shows only the places the player has actually visited (32 m cells coloured by biome),
 * the player's position and heading, and the list of discovered biomes. Nothing unexplored is revealed.
 */
import { MAP_CELL } from '../world/biomes/discovery.js';
import { BIOMES, OCEAN } from '../world/biomes/registry.js';

export function createBiomeMap({ root, canvas, listEl, getDiscovery }) {
  const ctx = canvas.getContext('2d');
  let isOpen = false, view = null, timer = 0, scale = 4;   // scale = pixels per map cell
  const colorOf = (i) => { const c = i < 0 ? OCEAN.color : BIOMES[i]?.color ?? [90, 90, 90]; return `rgb(${c[0]},${c[1]},${c[2]})`; };

  function draw(player) {
    const d = getDiscovery(); if (!d) return;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0d1520'; ctx.fillRect(0, 0, W, H);
    const px = player.pos.x / MAP_CELL, pz = player.pos.z / MAP_CELL;
    // Zoom out until every visited cell fits (never below 1 px per cell).
    let reach = 12;
    for (const k of d.cells.keys()) { const [cx, cz] = k.split(',').map(Number); reach = Math.max(reach, Math.abs(cx - px), Math.abs(cz - pz)); }
    scale = Math.max(1, Math.min(8, (Math.min(W, H) / 2 - 6) / (reach + 1)));
    for (const [k, i] of d.cells) {
      const [cx, cz] = k.split(',').map(Number);
      ctx.fillStyle = colorOf(i);
      ctx.fillRect(W / 2 + (cx - px) * scale, H / 2 + (cz - pz) * scale, Math.ceil(scale), Math.ceil(scale));
    }
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-player.yaw);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffffffb0'; ctx.font = '11px sans-serif'; ctx.fillText('N ↑  (map follows you, shows visited places only)', 8, H - 8);
  }

  function renderList() {
    const d = getDiscovery(); if (!d) return;
    const s = d.stats();
    listEl.textContent = '';
    const head = document.createElement('div'); head.className = 'bm-head';
    head.textContent = `Biomes found ${s.found}/${s.total} · ${s.kmWalked.toFixed(1)} km travelled · ${s.cells} map cells`;
    listEl.append(head);
    for (const b of d.list()) {
      const row = document.createElement('div'); row.className = 'bm-row' + (b.found ? ' found' : '');
      const sw = document.createElement('i'); sw.style.background = b.found ? `rgb(${b.color.join(',')})` : '#333';
      row.append(sw, document.createTextNode(b.found ? b.name : '???'));
      listEl.append(row);
    }
  }

  return {
    get isOpen() { return isOpen; },
    open(player) { isOpen = true; root.hidden = false; view = player; renderList(); draw(player); },
    close() { isOpen = false; root.hidden = true; },
    update(player) {
      if (!isOpen) return;
      timer += 1 / 60; if (timer < 0.5) return; timer = 0;
      view = player; draw(player);
    },
    refresh() { if (isOpen && view) { renderList(); draw(view); } },
  };
}
