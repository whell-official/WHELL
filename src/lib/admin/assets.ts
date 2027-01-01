import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MeshInfo } from '@/types/admin';

const DB_NAME = 'whell-assets';
const STORE = 'files';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function putBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}
export async function getBlob(id: string): Promise<Blob | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result as Blob | undefined); req.onerror = () => reject(req.error);
  });
}
export async function deleteBlob(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>(resolve => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(id); tx.oncomplete = () => resolve(); });
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  meshes: MeshInfo[];
  triangleCount: number;
  textureIssues: string[];
  fileName: string;
  fileSize: number;
}

export async function validateModelFile(file: File): Promise<ValidationResult> {
  const errors: string[] = [], warnings: string[] = [], textureIssues: string[] = [];
  const name = file.name.toLowerCase();
  if (!name.endsWith('.glb')) errors.push('Only binary .glb files are accepted in this studio. glTF bundles must be packed into GLB first.');
  if (file.size > 50 * 1024 * 1024) errors.push('File exceeds the 50 MB upload limit.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = String.fromCharCode(...header.slice(0, 4));
  const version = new DataView(header.buffer).getUint32(4, true);
  if (magic !== 'glTF') errors.push('Invalid GLB magic header — the file may be corrupt.');
  if (version !== 2) errors.push(`Unsupported glTF version ${version}; version 2 is required.`);
  if (errors.length) return { ok: false, errors, warnings, meshes: [], triangleCount: 0, textureIssues, fileName: file.name, fileSize: file.size };

  let meshes: MeshInfo[] = [], triangleCount = 0;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  try {
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const gltf = await loader.parseAsync(buffer, '');
    gltf.scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const geo = mesh.geometry;
        const tris = geo.index ? geo.index.count / 3 : (geo.attributes.position?.count || 0) / 3;
        triangleCount += tris;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        meshes.push({ name: mesh.name || `Mesh ${meshes.length + 1}`, displayName: mesh.name || `Mesh ${meshes.length + 1}`, vertices: geo.attributes.position?.count || 0, triangles: Math.floor(tris), materials: mats.length, visible: true, parent: mesh.parent?.name });
        mats.forEach(m => {
          const mat = m as THREE.MeshStandardMaterial;
          const tex = mat.map as THREE.Texture | undefined;
          if (tex?.image && (tex.image as HTMLImageElement).width) {
            const w = (tex.image as HTMLImageElement).width, h = (tex.image as HTMLImageElement).height;
            if (w > 4096 || h > 4096) textureIssues.push(`${mesh.name}: ${w}×${h} texture exceeds 4096px`);
            if (!Number.isInteger(Math.log2(w)) || !Number.isInteger(Math.log2(h))) warnings.push(`${mesh.name}: non-power-of-two texture ${w}×${h}`);
          }
        });
      }
    });
    if (!meshes.length) errors.push('No meshes found in the model.');
    if (triangleCount > 500000) warnings.push(`High polygon count (${triangleCount.toLocaleString()} triangles) — consider optimizing for web.`);
    if (meshes.length === 1) warnings.push('Single combined mesh detected. An exploded layer view requires separately modelled components.');
  } catch (e) {
    errors.push(`Asset parse failed: ${e instanceof Error ? e.message : 'unknown error'}`);
  } finally {
    draco.dispose();
  }
  return { ok: errors.length === 0, errors, warnings, meshes, triangleCount, textureIssues, fileName: file.name, fileSize: file.size };
}

export async function uploadImage(file: File): Promise<{ url: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve({ url: reader.result as string, width: img.width, height: img.height });
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.readAsDataURL(file);
  });
}
