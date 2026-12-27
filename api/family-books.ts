import type { ApiRequest, ApiResponse } from './_lib/http.js';
import muralHandler from './_lib/family-mural.js';
import artworkHandler from './_lib/family-artworks.js';
import { getAdminSupabase, getAuthenticatedUser, lifetimeProduct } from './_lib/server.js';

type FamilyBookRow = {
  family_id: string;
  author_id: string;
  author_name: string;
  data: Record<string, string> | null;
  updated_at: string;
};

function params(req: ApiRequest) {
  return new URL(req.url || '/', 'https://thechainlegacy.com').searchParams;
}

async function membership(admin: ReturnType<typeof getAdminSupabase>, familyId: string, userId: string) {
  const { data } = await admin.from('family_members').select('role').eq('family_id', familyId).eq('user_id', userId).maybeSingle();
  return data;
}

function validBookData(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fields = Object.entries(value);
  return fields.length <= 200 && fields.every(([key, raw]) =>
    /^\d+-\d+$/.test(key) && typeof raw === 'string' && raw.length <= 3000 && !raw.includes('\0'));
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  // One exact operation, reusing the existing Vercel function budget.
  if (params(req).get('resource') === 'mural') return muralHandler(req,res);
  if (params(req).get('resource') === 'artworks') return artworkHandler(req,res);
  res.setHeader('Cache-Control', 'private, no-store');
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const admin = getAdminSupabase();
  const founder = user.email_confirmed_at && user.email?.toLowerCase() === 'mascarl3131@gmail.com';
  if (!founder) {
    const { data, error } = await admin.from('premium_entitlements').select('status')
      .eq('user_id', user.id).eq('product_code', lifetimeProduct).maybeSingle();
    if (error) return res.status(503).json({ error: 'Premium verification unavailable' });
    if (data?.status !== 'active') return res.status(403).json({ error: 'Premium required' });
  }

  if (req.method === 'GET') {
    const familyId = String(params(req).get('familyId') || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    const { data, error } = await admin
      .from('family_books')
      .select('family_id,author_id,author_name,data,updated_at')
      .eq('family_id', familyId)
      .order('updated_at', { ascending: false });

    if (error) return res.status(500).json({ error: 'Unable to load family books' });
    const books = ((data || []) as FamilyBookRow[]).map(row => ({
      authorId: row.author_id,
      authorName: row.author_name,
      data: row.data ?? {},
      updatedAt: row.updated_at,
      canEdit: row.author_id === user.id,
    }));
    return res.status(200).json({ books });
  }

  if (req.method === 'PUT') {
    const body = req.body || {};
    const familyId = String(body.familyId || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    const authorName = String(body.authorName || '').trim().slice(0, 120);
    const { data, expectedUpdatedAt } = body;
    if (!validBookData(data)) return res.status(422).json({ error: 'Invalid book. Use up to 200 answers of 3000 characters each.' });
    // An insert cannot overwrite another device's new book. Updates must match
    // the version the editor read, even when two requests arrive together.
    const previous = expectedUpdatedAt === null ? 0
      : typeof expectedUpdatedAt === 'string' ? Date.parse(expectedUpdatedAt) : NaN;
    const next = new Date(Math.max(Date.now(), previous + 1));
    if (!Number.isFinite(next.getTime())) return res.status(428).json({ error: 'Reload the book before saving.' });
    const changes = { author_name: authorName || 'Member', data, updated_at: next.toISOString() };
    const table = admin.from('family_books');
    const mutation = expectedUpdatedAt === null
      ? table.insert({ family_id: familyId, author_id: user.id, ...changes })
      : table.update(changes).eq('family_id', familyId).eq('author_id', user.id).eq('updated_at', expectedUpdatedAt);
    const { data: saved, error } = await mutation.select('author_id,author_name,data,updated_at').maybeSingle();

    if (error?.code === '23505' || (!saved && !error)) return res.status(409).json({ error: 'Book changed. Review the latest version before saving.' });
    if (error || !saved) return res.status(500).json({ error: 'Unable to save the book.' });
    return res.status(200).json({
      book: {
        authorId: saved.author_id,
        authorName: saved.author_name,
        data: saved.data,
        updatedAt: saved.updated_at,
        canEdit: true,
      },
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
