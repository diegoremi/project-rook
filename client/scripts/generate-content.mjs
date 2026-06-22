import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const TILE_SIZE = 32;
const TILES = 4;
const WIDTH = TILE_SIZE * TILES;
const HEIGHT = TILE_SIZE;

const TILE_COLORS = [
  [59, 131, 88],    // grass green
  [168, 148, 120],  // path/dirt
  [72, 72, 88],     // wall gray
  [48, 96, 130],    // water blue
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function generateTilesetPng(outputPath) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 2;   // color type: RGB
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter
  ihdr[12] = 0;  // interlace

  const rawPixels = [];
  for (let y = 0; y < HEIGHT; y++) {
    rawPixels.push(0); // filter: none
    for (let x = 0; x < WIDTH; x++) {
      const tileIdx = Math.floor(x / TILE_SIZE);
      const [r, g, b] = TILE_COLORS[tileIdx];
      rawPixels.push(r, g, b);
    }
  }

  const compressed = zlib.deflateSync(Buffer.from(rawPixels));

  const png = Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, png);
  console.log(`Generated tileset: ${outputPath} (${WIDTH}x${HEIGHT}, ${png.length} bytes)`);
}

const MAP_WIDTH = 20;
const MAP_HEIGHT = 15;
const GRASS = 1;
const PATH = 2;
const WALL = 3;
const WATER = 4;

const G = GRASS;
const P = PATH;
const W = WALL;
const A = WATER;

const MAP_GRID = [
  [W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,G,W,W,W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,G,W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,G,W,G,G,G,G,P,P,P,P,P,G,G,G,G,G,G,G,W],
  [W,G,W,G,G,G,G,P,G,G,G,P,G,G,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,P,G,A,A,G,P,G,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,P,P,P,P,P,G,G,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,W,W,W,W,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,W,G,G,W,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,W,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,G,W],
  [W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W,W],
];

function generateTiledJson(outputPath) {
  const groundData = MAP_GRID.flatMap(row => [...row]);

  const spawnX = 10;
  const spawnY = 8;

  const tiledMap = {
    compressionlevel: -1,
    height: MAP_HEIGHT,
    width: MAP_WIDTH,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tileheight: TILE_SIZE,
    tilewidth: TILE_SIZE,
    type: 'map',
    version: 1,
    layers: [
      {
        data: groundData,
        height: MAP_HEIGHT,
        width: MAP_WIDTH,
        name: 'Ground',
        opacity: 1,
        type: 'tilelayer',
        visible: true,
        x: 0,
        y: 0,
      },
      {
        type: 'objectgroup',
        name: 'Objects',
        opacity: 1,
        visible: true,
        x: 0,
        y: 0,
        objects: [
          {
            name: 'Spawn',
            type: 'spawn',
            x: spawnX * TILE_SIZE,
            y: spawnY * TILE_SIZE,
            width: TILE_SIZE,
            height: TILE_SIZE,
          },
        ],
      },
    ],
    tilesets: [
      {
        columns: TILES,
        firstgid: 1,
        image: 'tileset-placeholder.png',
        imageheight: HEIGHT,
        imagewidth: WIDTH,
        margin: 0,
        name: 'placeholder',
        spacing: 0,
        tilecount: TILES,
        tileheight: TILE_SIZE,
        tilewidth: TILE_SIZE,
        tiles: [
          {
            id: 2,
            properties: [{ name: 'solid', type: 'bool', value: true }],
          },
          {
            id: 3,
            properties: [{ name: 'solid', type: 'bool', value: true }],
          },
        ],
      },
    ],
  };

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(tiledMap, null, 2));
  console.log(`Generated map: ${outputPath} (${MAP_WIDTH}x${MAP_HEIGHT} tiles)`);
  console.log(`Spawn: (${spawnX}, ${spawnY})`);
}

const CONTENT_DIR = path.resolve(process.argv[2] ?? '../content');

generateTilesetPng(path.join(CONTENT_DIR, 'tilesets', 'tileset-placeholder.png'));
generateTiledJson(path.join(CONTENT_DIR, 'maps', 'harbor-village.json'));
