/**
 * Five original dragon species. Colours, proportions and horn/spine/tail shapes differ,
 * and so do speed, turning and size. Units are blocks (1 block = 1 m).
 */
export const TYPE_ORDER = ['ember', 'frost', 'storm', 'moss', 'sand'];

export const DRAGONS = {
  ember: {
    name: 'Emberwing', element: 'Fire', scale: 1.0, speed: 27, boost: 1.65, turn: 1.7,
    colors: { body: 0xb8432b, belly: 0xe9b56e, wing: 0x7a2a1a, membrane: 0xd9692f, horn: 0xf1e2c4, eye: 0xffd23a, glow: 0xff7a2a },
    shape: { horns: 'crown', spines: 'spikes', tail: 'flame', wing: 1.0, neck: 1.0, snoutL: 1.0, snoutW: 1.0, frill: false },
  },
  frost: {
    name: 'Frostmaw', element: 'Ice', scale: 1.1, speed: 23, boost: 1.5, turn: 1.4,
    colors: { body: 0xcfe6f2, belly: 0xf6fbff, wing: 0x7fa9c9, membrane: 0xa9d6f0, horn: 0x8fd0ff, eye: 0x58c8ff, glow: 0x7fe0ff },
    shape: { horns: 'spire', spines: 'crystal', tail: 'crystal', wing: 0.95, neck: 0.85, snoutL: 0.8, snoutW: 1.25, frill: false },
  },
  storm: {
    name: 'Stormcaller', element: 'Lightning', scale: 0.9, speed: 34, boost: 1.8, turn: 2.1,
    colors: { body: 0x4b4f7a, belly: 0x9a9ccb, wing: 0x32355a, membrane: 0x6f6fb8, horn: 0xd8d8ff, eye: 0xfff06a, glow: 0xffe14d },
    shape: { horns: 'swept', spines: 'fins', tail: 'fork', wing: 1.3, neck: 1.2, snoutL: 1.25, snoutW: 0.8, frill: false },
  },
  moss: {
    name: 'Mossback', element: 'Nature', scale: 1.4, speed: 19, boost: 1.4, turn: 1.0,
    colors: { body: 0x4f7a3a, belly: 0xcdbd7a, wing: 0x35552a, membrane: 0x7fb04e, horn: 0xcbb98a, eye: 0xb6ff5a, glow: 0x9dff6a },
    shape: { horns: 'antler', spines: 'leaves', tail: 'club', wing: 0.9, neck: 0.8, snoutL: 0.9, snoutW: 1.1, frill: false },
  },
  sand: {
    name: 'Dunescale', element: 'Earth', scale: 1.15, speed: 24, boost: 1.55, turn: 1.5,
    colors: { body: 0xc99a4b, belly: 0xf0dca0, wing: 0x9a6f2e, membrane: 0xe5b866, horn: 0x6b4a2a, eye: 0xff9a3a, glow: 0xffc15a },
    shape: { horns: 'ram', spines: 'plates', tail: 'spade', wing: 1.1, neck: 1.0, snoutL: 1.0, snoutW: 1.0, frill: true },
  },
};

for (const def of Object.values(DRAGONS)) {
  def.stand = 1.55 * def.scale;            // body centre height above the ground when standing
  def.radius = 1.7 * def.scale;            // collision reach in front of the body
  def.stall = 0.3 * def.speed;             // below this speed it sinks
  def.cruise = 0.55 * def.speed;
}
