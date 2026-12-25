import type { SupabaseClient } from '@supabase/supabase-js';
import type { Persona } from '../types/models';

// The mobile deployment passed two-member hosted acceptance on 25 December 2026.
export const cloudPortraitsEnabled = true;
const limit = 2 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export class PortraitError extends Error {}

function checkPath(id: string, path: string) {
  if (!uuid.test(id) || typeof path !== 'string' || !path.startsWith(id + '/') ||
      !path.endsWith('.jpg') || !uuid.test(path.slice(37, -4))) throw new Error('Invalid portrait');
}

function checkJpeg(file: ArrayBuffer) {
  const b = new Uint8Array(file);
  if (b.length > limit) throw new PortraitError('The compressed photo exceeds 2 MB. Choose a smaller image.');
  if (b[0] !== 255 || b[1] !== 216 || b[2] !== 255 || b[b.length - 2] !== 255 || b[b.length - 1] !== 217) {
    throw new PortraitError('Could not prepare a JPEG. Choose another image.');
  }
}

// Only keep bytes in memory for the mounted view. Avoid signed URLs and disk caches.
function imageUri(blob: Blob) {
  if (!blob.size || blob.size > limit) throw new Error('Invalid portrait size');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error('Could not read portrait'));
    reader.onload = () => {
      const value = reader.result;
      if (typeof value !== 'string' || !value.includes(';base64,/9j/')) return reject(new Error('Invalid JPEG'));
      resolve('data:image/jpeg;base64,' + value.slice(value.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
}

export function createPortraitService(client: Pick<SupabaseClient, 'functions'>, lifetime: AbortSignal) {
  const loading = new Map<string, Promise<string>>();
  function active() {
    if (lifetime.aborted) throw new Error('Account changed');
  }
  async function invoke(headers: Record<string, string>, body?: ArrayBuffer) {
    active();
    const response = await client.functions.invoke('portrait', {
      headers, body, signal: lifetime, timeout: 30000,
    });
    active();
    if (response.error) {
      const status = response.error.context?.status;
      if (status === 422) throw new PortraitError('This image could not be processed. Choose another photo.');
      if (status === 409) throw new PortraitError('This character changed on another device. Reopen the app before trying again.');
      throw new Error('Portrait request failed');
    }
    return response.data;
  }
  return {
    async read(path: string) {
      active();
      const id = path.split('/')[0];
      checkPath(id, path);
      let result = loading.get(path);
      if (!result) {
        result = invoke({ 'x-action': 'read', 'x-character': id, 'x-prior': path })
          .then(imageUri).finally(() => loading.delete(path));
        loading.set(path, result);
      }
      const uri = await result;
      active();
      return uri;
    },
    async change(character: Persona, file: ArrayBuffer | null) {
      const { id, cloudPortrait: prior, visibility } = character;
      if (!uuid.test(id) || !visibility || (!file && !prior)) throw new Error('Invalid character');
      if (prior) checkPath(id, prior);
      if (file) checkJpeg(file);
      const data = await invoke({
        'x-action': file ? 'upload' : 'remove', 'x-character': id, 'x-audience': visibility,
        ...(prior && { 'x-prior': prior }), ...(file && { 'Content-Type': 'image/jpeg' }),
      }, file ?? undefined);
      if (!file && data?.path === null) return undefined;
      if (!file || data?.path === prior) throw new Error('Photo change not confirmed');
      checkPath(id, data?.path);
      return data.path as string;
    },
  };
}
