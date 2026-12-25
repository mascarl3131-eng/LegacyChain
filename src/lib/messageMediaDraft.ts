import { useEffect, useState } from 'react';
import { readBlob } from './vault';
import { supabase } from './supabase';

export const kinds = ['photo', 'audio', 'video'] as const;
export type Kind = typeof kinds[number];
export const MAX_MEDIA_BYTES = 15 * 1024 * 1024;
const extensions: Record<Kind, Record<string, string>> = {
  photo: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' },
  audio: { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav' },
  video: { 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov' },
};

export function extension(kind: Kind, blob: Pick<Blob, 'type' | 'size'>) {
  const mime = blob.type.split(';')[0].trim();
  return blob.size && blob.size <= MAX_MEDIA_BYTES && Object.hasOwn(extensions[kind], mime)
    ? extensions[kind][mime] : null;
}

export function mediaKey(user: string, family: string, kind: Kind, id?: string) {
  return id ? 'legacychain-media-' + JSON.stringify([user, family, kind, id]) : '';
}

export function usePreview(key: string) {
  const [preview, setPreview] = useState({ key: '', url: '' });
  useEffect(() => {
    if (!key) return;
    let active = true;
    let url = '';
    void readBlob(key).catch(() => null).then(blob => {
      if (!active) return;
      if (blob) url = URL.createObjectURL(blob);
      setPreview({ key, url });
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  return {
    url: key === preview.key ? preview.url : '',
    loading: !!key && key !== preview.key,
    missing: !!key && key === preview.key && !preview.url,
  };
}

export class AttachmentError extends Error {}

export async function uploadAttachment(kind: Kind, key: string, base: string, requestId: string, current: () => boolean) {
  const blob = await readBlob(key).catch(() => null);
  const ext = blob && extension(kind, blob);
  if (!blob || !ext) throw new AttachmentError();
  if (!current()) throw new Error();
  // The request and its attachment set are immutable once queued. Retrying
  // a lost upload acknowledgement must never overwrite or duplicate a file.
  const path = `${base}/${kind}-${requestId}.${ext}`;
  const mime = blob.type.split(';')[0].trim();
  const { error } = await supabase.storage.from('family-media').upload(path, blob.slice(0, blob.size, mime), {
    contentType: mime, upsert: false,
  });
  if (error && error.statusCode !== '409' && error.status !== 409 && !/already exists|duplicate/i.test(error.message)) {
    if ([400, 403, 413, 415, 422].includes(error.status ?? 0)) throw new AttachmentError();
    throw error;
  }
  return { path, created: !error };
}
