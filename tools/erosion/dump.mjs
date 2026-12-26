import { naturalHeight, shoreZ, TERRAIN, buildTrack } from './js/world.js';
import fs from 'fs';
const R = +(process.argv[2] || 2), HALF = TERRAIN.HALF, n = Math.round(TERRAIN.SIZE / R) + 1;
const H = new Float32Array(n * n), D = new Float32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -HALF + i * R, z = -HALF + j * R; H[j * n + i] = naturalHeight(x, z); D[j * n + i] = z - shoreZ(x); }
fs.writeFileSync('h.f32', Buffer.from(H.buffer)); fs.writeFileSync('shore.f32', Buffer.from(D.buffer));
const t = buildTrack(); const T = new Float32Array(t.N * 3); for (let i = 0; i < t.N; i++) { T[i * 3] = t.x[i]; T[i * 3 + 1] = t.z[i]; T[i * 3 + 2] = t.half[i]; }
fs.writeFileSync('track.f32', Buffer.from(T.buffer));
console.log(JSON.stringify({ n, R, HALF, SIZE: TERRAIN.SIZE, N: TERRAIN.N, CELL: TERRAIN.CELL, trackN: t.N }));
