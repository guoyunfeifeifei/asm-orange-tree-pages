import * as THREE from 'three';
import { gunzipSync } from 'fflate';
import { createBotanicalMaterials } from './shaders.js';

const VERTEX_FLOATS = 16;
const CHUNK_MATERIAL = {
  WOOD: 'wood', LEAF: 'leaf', CALX: 'leaf', FRUT: 'fruit', BLOS: 'blossom', BUDD: 'blossom',
};
const CHUNK_SHADOW = {
  WOOD: [true, true], LEAF: [true, true], CALX: [false, true], FRUT: [true, true],
  BLOS: [true, true], BUDD: [false, true],
};

/**
 * Parse the ORANGEA1 stream produced by build/treegen.exe and build a THREE.Group.
 * Nothing in this file generates botanical geometry: it only unpacks bytes.
 */
export async function loadTreeFromUrl(url, sharedUniforms) {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) throw new Error('tree stream HTTP ' + response.status);
  const pathname = new URL(response.url, location.href).pathname;
  const contentEncoding = (response.headers.get('content-encoding') || '').toLowerCase();
  const gzOnWire = /\.gz$/.test(pathname) && contentEncoding !== 'gzip';
  let buffer;
  if (gzOnWire) {
    // GitHub Pages stores tree.bin.gz as-is: decompress in the browser.
    if (typeof DecompressionStream !== 'undefined' && response.body) {
      const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
      buffer = await new Response(stream).arrayBuffer();
    } else {
      buffer = gunzipSync(new Uint8Array(await response.arrayBuffer())).buffer;
    }
  } else {
    buffer = await response.arrayBuffer();
  }
  return buildTreeFromBuffer(buffer, sharedUniforms);
}

export function buildTreeFromBuffer(buffer, sharedUniforms) {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3), dv.getUint8(4), dv.getUint8(5), dv.getUint8(6), dv.getUint8(7));
  if (magic !== 'ORANGEA1') throw new Error('Not an ORANGEA1 stream: ' + magic);
  const version = dv.getUint32(8, true);
  const seed = dv.getUint32(12, true);
  const chunkCount = dv.getUint32(16, true);
  const materials = createBotanicalMaterials(sharedUniforms);
  const group = new THREE.Group();
  group.name = 'OrangeTree_AsmGenerated';
  const meshes = [];
  const chunks = [];
  let stats = new Array(16).fill(0);
  let anchors = { fruit: [1.9, 2.6, 1.5], blossom: [2.5, 3.3, 0.7], crown: [0.05, 3.12, 0], trunk: [0.02, 0.25, 0] };
  let totalTris = 0;
  let totalVerts = 0;

  let offset = 24;
  for (let c = 0; c < chunkCount; c++) {
    if (offset + 16 > buffer.byteLength) throw new Error('truncated chunk table');
    const id = String.fromCharCode(dv.getUint8(offset), dv.getUint8(offset + 1), dv.getUint8(offset + 2), dv.getUint8(offset + 3));
    const vcount = dv.getUint32(offset + 4, true);
    const icount = dv.getUint32(offset + 8, true);
    const dataBytes = dv.getUint32(offset + 12, true);
    const payloadStart = offset + 16;
    const payloadEnd = payloadStart + dataBytes;

    if (id === 'STAT') {
      for (let i = 0; i < 16; i++) stats[i] = dv.getUint32(payloadStart + i * 4, true);
    } else if (id === 'ANCH') {
      anchors = {
        fruit: [dv.getFloat32(payloadStart, true), dv.getFloat32(payloadStart + 4, true), dv.getFloat32(payloadStart + 8, true)],
        blossom: [dv.getFloat32(payloadStart + 12, true), dv.getFloat32(payloadStart + 16, true), dv.getFloat32(payloadStart + 20, true)],
        crown: [dv.getFloat32(payloadStart + 24, true), dv.getFloat32(payloadStart + 28, true), dv.getFloat32(payloadStart + 32, true)],
        trunk: [dv.getFloat32(payloadStart + 36, true), dv.getFloat32(payloadStart + 40, true), dv.getFloat32(payloadStart + 44, true)],
      };
    } else if (vcount > 0) {
      if (payloadStart % 4 !== 0) throw new Error('unaligned payload');
      const f32 = new Float32Array(buffer, payloadStart, vcount * VERTEX_FLOATS);
      const position = new Float32Array(vcount * 3);
      const normal = new Float32Array(vcount * 3);
      const aUv = new Float32Array(vcount * 2);
      const aTint = new Float32Array(vcount * 3);
      const aAux = new Float32Array(vcount * 4);
      for (let i = 0; i < vcount; i++) {
        const s = i * VERTEX_FLOATS;
        position[i * 3] = f32[s]; position[i * 3 + 1] = f32[s + 1]; position[i * 3 + 2] = f32[s + 2];
        normal[i * 3] = f32[s + 3]; normal[i * 3 + 4] = f32[s + 4]; normal[i * 3 + 5] = f32[s + 5];
        aUv[i * 2] = f32[s + 6]; aUv[i * 2 + 1] = f32[s + 7];
        aTint[i * 3] = f32[s + 8]; aTint[i * 3 + 1] = f32[s + 9]; aTint[i * 3 + 2] = f32[s + 10];
        aAux[i * 4] = f32[s + 11]; aAux[i * 4 + 1] = f32[s + 12]; aAux[i * 4 + 2] = f32[s + 13]; aAux[i * 4 + 3] = f32[s + 14];
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      geometry.setAttribute('aUv', new THREE.BufferAttribute(aUv, 2));
      geometry.setAttribute('aTint', new THREE.BufferAttribute(aTint, 3));
      geometry.setAttribute('aAux', new THREE.BufferAttribute(aAux, 4));
      const indices = new Uint32Array(buffer.slice(payloadStart + vcount * 64, payloadStart + vcount * 64 + icount * 4));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();

      const material = materials[CHUNK_MATERIAL[id]];
      if (!material) throw new Error('unknown chunk ' + id);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'asm_' + id;
      const sh = CHUNK_SHADOW[id] || [true, true];
      mesh.castShadow = sh[0];
      mesh.receiveShadow = sh[1];
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
      meshes.push(mesh);

      const tris = Math.floor(icount / 3);
      totalTris += tris;
      totalVerts += vcount;
      chunks.push({ id, vcount, icount, tris, bytes: dataBytes });
    }
    offset = payloadEnd;
  }

  group.updateMatrixWorld(true);
  return {
    group, meshes, chunks, stats, anchors, materials, seed, version, chunkCount,
    totalTris, totalVerts, bytesTotal: buffer.byteLength,
    leafHanging: Math.max(0, stats[1] - stats[7]),
    fruitHanging: Math.max(0, stats[2] - stats[8]),
  };
}
