/** Hotbar, toast messages and the debug readout. */
import { BLOCKS, ID } from '../blocks/registry.js';
import { COLUMNS, TILE, tileIndex } from '../blocks/atlas.js';

export const HOTBAR = [
  ID.grass, ID.dirt, ID.stone, ID.cobblestone, ID.oak_planks, ID.oak_log, ID.bricks, ID.glass, ID.sand,
];

export function createHud({ hotbar, toast, debug }, atlasCanvas) {
  let selected = 0, timer = 0, onChange = () => {};
  const slots = [...HOTBAR];

  function icon(id) {
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    const i = tileIndex(BLOCKS[id].tex[1]);
    c.getContext('2d').drawImage(atlasCanvas, (i % COLUMNS) * TILE, Math.floor(i / COLUMNS) * TILE,
      TILE, TILE, 0, 0, TILE, TILE);
    return c;
  }

  function render() {
    hotbar.replaceChildren(...slots.map((id, i) => {
      const b = document.createElement('button');
      b.className = i === selected ? 'slot active' : 'slot';
      b.title = BLOCKS[id].name;
      b.setAttribute('aria-label', BLOCKS[id].name);
      b.append(icon(id));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); select(i); });
      return b;
    }));
  }

  function message(text, ms = 1200) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove("show"), ms);
  }

  function select(i) {
    selected = (i + slots.length) % slots.length;
    render();
    message(BLOCKS[slots[selected]].name);
    onChange();
  }

  render();
  return {
    select, message,
    cycle: (step) => select(selected + step),
    /** Eyedropper: put the targeted block in the current slot. */
    pick(id) {
      const found = slots.indexOf(id);
      if (found >= 0) return select(found);
      slots[selected] = id;
      return select(selected);
    },
    current: () => slots[selected],
    /** Inventory state for saving: the 9 hotbar block ids and the selected slot. */
    snapshot: () => ({ slots: [...slots], selected }),
    restore(snap) { if (!snap || snap.slots?.length !== slots.length) return; slots.splice(0, slots.length, ...snap.slots); selected = snap.selected; render(); },
    onChange(fn) { onChange = fn; },
    setDebug: (text) => { debug.textContent = text; },
  };
}
