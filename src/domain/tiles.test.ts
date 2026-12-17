import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { corridorTiles, fitTileBudget, OFFLINE, tileFor, tileUrl } from './tiles.ts';
import { sampleTrack } from './sampleRoute.ts';

describe('tileFor', () => {
  it('matches known slippy-map tiles', () => {
    assert.deepEqual(tileFor(0, 0, 1), { z: 1, x: 1, y: 1 });
    // Nairobi CBD at zoom 14 (checked against openstreetmap.org tile URLs)
    assert.deepEqual(tileFor(-1.2864, 36.8172, 14), { z: 14, x: 9867, y: 8250 });
  });
});

describe('corridorTiles', () => {
  const walk = sampleTrack(7, 0, () => 0.5).points;
  const tiles = corridorTiles(walk, OFFLINE.zooms, OFFLINE.bufferM);

  it('covers a city walk with a small number of tiles at every zoom', () => {
    for (const z of OFFLINE.zooms) assert.ok(tiles.some((t) => t.z === z), `zoom ${z} present`);
    assert.ok(tiles.length < 60, `${tiles.length} tiles`);
  });

  it('contains no duplicates and is ordered from low to high zoom', () => {
    const keys = tiles.map((t) => `${t.z}/${t.x}/${t.y}`);
    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual([...tiles].sort((a, b) => a.z - b.z), tiles);
  });
});

describe('fitTileBudget', () => {
  it('drops whole zoom levels from the detailed end to fit the budget', () => {
    const tiles = [
      { z: 10, x: 0, y: 0 },
      { z: 11, x: 0, y: 0 },
      { z: 11, x: 1, y: 0 },
      { z: 12, x: 0, y: 0 },
      { z: 12, x: 1, y: 0 },
      { z: 12, x: 2, y: 0 },
    ];
    const { tiles: kept, maxZoom } = fitTileBudget(tiles, 4);
    assert.equal(kept.length, 3);
    assert.equal(maxZoom, 11);
  });
});

describe('tileUrl', () => {
  it('fills the template', () => {
    assert.equal(tileUrl('https://t/{z}/{x}/{y}.pbf', { z: 3, x: 4, y: 5 }), 'https://t/3/4/5.pbf');
  });
});
