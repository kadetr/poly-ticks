import { generateMap, baseTileId } from '../src/engine/map';
import { tileRect, slotRect, type MapGeometry } from '../src/components/map/layout';
import { CONFIG } from '../src/config';

const TILE = 32;
const map = generateMap(CONFIG.map);
const geom: MapGeometry = { size: map.size, eventSize: CONFIG.map.eventSize, tileSize: TILE };
const side = map.size * TILE;
const COLOR = { road: '#9a9a9a', slot: '#f4f4f4', base: '#7bb274' } as const;

let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">`;
for (const t of map.tiles) {
  const r = tileRect(geom, t.id);
  svg += `<rect x="${r.left}" y="${r.top}" width="${r.width}" height="${r.height}" fill="${COLOR[t.kind]}" stroke="#0002"/>`;
}
for (const s of map.slots) {
  const r = slotRect(geom, s);
  svg += `<text x="${r.left + r.width / 2}" y="${r.top + 12}" font-size="11" font-family="sans-serif" font-weight="600" text-anchor="middle" fill="${s.kind === 'base' ? '#1d3b1a' : '#333'}">${s.label}</text>`;
}
const baseTile = baseTileId(CONFIG.map);
const br = Math.floor(baseTile / map.size), bc = baseTile % map.size;
const hx = bc * TILE + TILE / 2, hy = br * TILE + TILE / 2;
svg += `<circle cx="${hx}" cy="${hy}" r="${TILE / 2 - 5}" fill="#2f6fb0" stroke="#fff" stroke-width="2"/>`;
svg += `<text x="${hx}" y="${hy + 3}" font-size="9" text-anchor="middle" fill="#fff" font-weight="700">x4</text>`;
svg += `</svg>`;
console.log(svg);
