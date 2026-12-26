import { canReadPublicVoice } from './_lib/visibility.js';
import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser, getBearerToken } from './_lib/server.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const messageId = String(req.body?.messageId || '');
  const visitorId = String(req.body?.visitorId || '').slice(0, 100);
  const reaction = ['hope', 'love', 'support'].includes(String(req.body?.reaction)) ? String(req.body?.reaction) : 'support';
  const user = await getAuthenticatedUser(req);
  res.setHeader('Cache-Control', 'private, no-store');
  if (getBearerToken(req) && !user) return res.status(401).json({ error: 'Authentication required' });
  if (!messageId || (!user && !visitorId)) return res.status(400).json({ error: 'Invalid reaction' });

  const admin = getAdminSupabase();
  if (!await canReadPublicVoice(admin, messageId, user?.id)) {
    return res.status(404).json({ error: 'Voice unavailable' });
  }
  const identity = user ? { user_id: user.id, visitor_id: null } : { user_id: null, visitor_id: visitorId };
  const match = user ? { message_id: messageId, user_id: user.id, reaction } : { message_id: messageId, visitor_id: visitorId, reaction };
  const { data: existing, error: lookupError } = await admin.from('humanity_reactions').select('id').match(match).maybeSingle();
  if (lookupError) return res.status(500).json({ error: 'Reaction unavailable' });

  // New clients send the intended state, so retries never accidentally undo a like.
  // Keep the old toggle contract for existing clients.
  const desired = typeof req.body?.active === 'boolean' ? req.body.active : !existing;
  if (!desired && existing) {
    const { error } = await admin.from('humanity_reactions').delete().eq('id', existing.id);
    if (error) return res.status(500).json({ error: 'Reaction unavailable' });
  } else if (desired && !existing) {
    const { error } = await admin.from('humanity_reactions').insert({ message_id: messageId, reaction, ...identity });
    if (error && error.code !== '23505') return res.status(500).json({ error: 'Reaction unavailable' });
  }

  const { data: message, error } = await admin.from('humanity_messages').select('reaction_count').eq('id', messageId).single();
  if (error || !message) return res.status(500).json({ error: 'Reaction unavailable' });
  return res.status(200).json({ active: desired, count: message.reaction_count });
}
