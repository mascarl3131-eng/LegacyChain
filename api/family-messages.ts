import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser } from './_lib/server.js';
import { moderateText } from './_lib/moderation.js';

const EMOTIONS = new Set(['hope', 'love', 'wisdom', 'memory', 'warning']);
const TYPES = new Set(['standard', 'birth', 'capsule']);

type DbError = { message: string; details?: string; hint?: string; code?: string };
type FamilyMessageRow = {
  id: string;
  author_id: string;
  author_name: string;
  message: string;
  emotion: string;
  message_type: string;
  unlock_year: number | null;
  baby_name: string | null;
  adulthood_year: number | null;
  photo_path: string | null;
  audio_path: string | null;
  video_path?: string | null;
  created_at: string;
};

function params(req: ApiRequest) {
  return new URL(req.url || '/', 'https://thechainlegacy.com').searchParams;
}

async function membership(admin: ReturnType<typeof getAdminSupabase>, familyId: string, userId: string) {
  const { data } = await admin.from('family_members').select('role').eq('family_id', familyId).eq('user_id', userId).maybeSingle();
  return data;
}

function isMissingVideoPathError(error: { message?: string; details?: string; hint?: string; code?: string } | null) {
  const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`.toLowerCase();
  return text.includes('video_path') || error?.code === '42703';
}

function validMediaPath(path: string, familyId: string, userId: string) {
  const prefix = `${familyId}/${userId}/`;
  return path.startsWith(prefix) && /^[a-zA-Z0-9_-]+[.][a-zA-Z0-9]+$/.test(path.slice(prefix.length));
}

function mediaKind(path: string | null | undefined, videoPath: string | null | undefined) {
  if (!path) return 'none';
  if (videoPath === path) return 'video';
  const file = path.split('/').pop() || '';
  if (file.startsWith('video-') || /\.(mp4|mov)$/i.test(file)) return 'video';
  return 'audio';
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const admin = getAdminSupabase();
  const currentYear = new Date().getUTCFullYear();

  if (req.method === 'GET') {
    const familyId = String(params(req).get('familyId') || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    let { data, error }: { data: FamilyMessageRow[] | null; error: DbError | null } = await admin
      .from('family_messages')
      .select('id,author_id,author_name,message,emotion,message_type,unlock_year,baby_name,adulthood_year,photo_path,audio_path,video_path,created_at')
      .eq('family_id', familyId)
      .or(`unlock_year.is.null,unlock_year.lte.${currentYear},author_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error && isMissingVideoPathError(error)) {
      const fallback = await admin
        .from('family_messages')
        .select('id,author_id,author_name,message,emotion,message_type,unlock_year,baby_name,adulthood_year,photo_path,audio_path,created_at')
        .eq('family_id', familyId)
        .or(`unlock_year.is.null,unlock_year.lte.${currentYear},author_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(200);
      data = fallback.data;
      error = fallback.error;
    }
    if (error) return res.status(500).json({ error: error.message });

    const messages = await Promise.all((data || []).map(async row => {
      const rowVideoPath = 'video_path' in row ? row.video_path : null;
      const rowAudioKind = mediaKind(row.audio_path, rowVideoPath);
      const paths = [row.photo_path, row.audio_path, rowVideoPath].filter(
        (path): path is string => Boolean(path && validMediaPath(path, familyId, row.author_id))
      );
      const signed = paths.length
        ? await admin.storage.from('family-media').createSignedUrls(paths, 60 * 60)
        : { data: [] };
      const urls = new Map((signed.data || []).map(item => [item.path, item.signedUrl]));
      return {
        id: row.id,
        authorId: row.author_id,
        a: row.author_name,
        y: new Date(row.created_at).getFullYear(),
        text: row.message,
        e: row.emotion,
        type: row.message_type,
        lock: row.unlock_year,
        baby: row.baby_name,
        dy: row.adulthood_year,
        photo: row.photo_path ? urls.get(row.photo_path) || null : null,
        audioUrl: row.audio_path && rowAudioKind === 'audio' ? urls.get(row.audio_path) || null : null,
        videoUrl: rowVideoPath
          ? urls.get(rowVideoPath) || null
          : row.audio_path && rowAudioKind === 'video'
            ? urls.get(row.audio_path) || null
            : null,
        canEdit: row.author_id === user.id,
      };
    }));
    return res.status(200).json({ messages });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const familyId = String(body.familyId || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    const message = String(body.message || '').trim();
    const emotion = String(body.emotion || '');
    const messageType = String(body.messageType || 'standard');
    const authorName = String(body.authorName || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Member').trim().slice(0, 80);
    const unlockYear = body.unlockYear ? Number(body.unlockYear) : null;
    const babyName = String(body.babyName || '').trim().slice(0, 80) || null;
    const adulthoodYear = body.adulthoodYear ? Number(body.adulthoodYear) : null;
    const photoPath = String(body.photoPath || '') || null;
    const audioPath = String(body.audioPath || '') || null;
    const videoPath = String(body.videoPath || '') || null;


    if (!message || message.length > 500 || !EMOTIONS.has(emotion) || !TYPES.has(messageType)) {
      return res.status(400).json({ error: 'Invalid family message' });
    }
    const moderation = moderateText(message);
    if (!moderation.allowed) return res.status(422).json({ error: 'Message rejected by safety moderation', reason: moderation.reason });
    if ([photoPath, audioPath, videoPath].some(path => path && !validMediaPath(path, familyId, user.id))) {
      return res.status(400).json({ error: 'Invalid media path' });
    }

    const insertPayload = {
      family_id: familyId,
      author_id: user.id,
      author_name: authorName,
      message,
      emotion,
      message_type: messageType,
      unlock_year: unlockYear,
      baby_name: babyName,
      adulthood_year: adulthoodYear,
      photo_path: photoPath,
      audio_path: audioPath,
      ...(videoPath ? { video_path: videoPath } : {}),
    };
    let { data, error } = await admin.from('family_messages').insert(insertPayload).select('id,created_at').single();
    if (error && videoPath && isMissingVideoPathError(error) && !audioPath) {
      const fallback = await admin.from('family_messages').insert({
        family_id: insertPayload.family_id,
        author_id: insertPayload.author_id,
        author_name: insertPayload.author_name,
        message: insertPayload.message,
        emotion: insertPayload.emotion,
        message_type: insertPayload.message_type,
        unlock_year: insertPayload.unlock_year,
        baby_name: insertPayload.baby_name,
        adulthood_year: insertPayload.adulthood_year,
        photo_path: insertPayload.photo_path,
        audio_path: videoPath,
      }).select('id,created_at').single();
      data = fallback.data;
      error = fallback.error;
    }
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(500).json({ error: 'Missing saved message' });
    return res.status(201).json({ id: data.id, createdAt: data.created_at });
  }

  if (req.method === 'PATCH') {
    const body = req.body || {};
    const messageId = String(body.messageId || '');
    const message = String(body.message || '').trim();
    if (!messageId || message.length < 1 || message.length > 500) return res.status(400).json({ error: 'Invalid family message' });

    const moderation = moderateText(message);
    if (!moderation.allowed) return res.status(422).json({ error: 'Message rejected by safety moderation', reason: moderation.reason });

    const { data: existing, error: readError } = await admin
      .from('family_messages')
      .select('id,family_id,author_id')
      .eq('id', messageId)
      .single();
    if (readError) return res.status(404).json({ error: 'Family message not found' });
    if (!await membership(admin, existing.family_id, user.id)) return res.status(403).json({ error: 'Family access required' });
    if (existing.author_id !== user.id) return res.status(403).json({ error: 'Only the message owner can edit this message' });

    const { error } = await admin
      .from('family_messages')
      .update({ message, updated_at: new Date().toISOString() })
      .eq('id', messageId);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
