import { createHash, randomBytes } from 'node:crypto';
import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser, getAppOrigin } from './_lib/server.js';

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const admin = getAdminSupabase();

  if (req.method === 'GET') {
    const { data, error } = await admin
      .from('family_members')
      .select('role,family:families(id,name,owner_id,created_at)')
      .eq('user_id', user.id)
      .order('joined_at', { ascending: true });
    if (error) return res.status(500).json({ error: 'Family operation failed' });
    return res.status(200).json({ families: data || [] });
  }

  if (req.method === 'POST') {
    const action = String(req.body?.action || 'create');

    if (action === 'create') {
      const name = String(req.body?.name || '').trim().slice(0, 100);
      if (!name) return res.status(400).json({ error: 'Family name required' });
      const { data: family, error } = await admin.from('families').insert({ name, owner_id: user.id }).select('id,name,owner_id,created_at').single();
      if (error) return res.status(500).json({ error: 'Family operation failed' });
      const { error: memberError } = await admin.from('family_members').insert({ family_id: family.id, user_id: user.id, role: 'owner' });
      if (memberError) {
        await admin.from('families').delete().eq('id', family.id);
        return res.status(500).json({ error: 'Family operation failed' });
      }
      return res.status(201).json({ family, role: 'owner' });
    }

    if (action === 'invite') {
      const familyId = String(req.body?.familyId || '');
      const role = ['admin', 'member', 'child'].includes(String(req.body?.role)) ? String(req.body?.role) : 'member';
      const invitedEmail = String(req.body?.email || '').trim().toLowerCase() || null;
      if ((role === 'admin' && !invitedEmail) || (invitedEmail && (invitedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)))) {
        return res.status(400).json({ error: 'A valid email address is required' });
      }
      const { data: membership } = await admin.from('family_members').select('role').eq('family_id', familyId).eq('user_id', user.id).maybeSingle();
      if (!membership || !['owner', 'admin'].includes(membership.role)) return res.status(403).json({ error: 'Family administrator access required' });

      const token = randomBytes(32).toString('base64url');
      const { error } = await admin.from('family_invitations').insert({
        family_id: familyId,
        created_by: user.id,
        token_hash: hashToken(token),
        invited_email: invitedEmail,
        role,
      });
      if (error) return res.status(500).json({ error: 'Family operation failed' });
      return res.status(201).json({ inviteUrl: `${getAppOrigin()}/#familyInvite=${token}`, expiresInDays: 7 });
    }

    if (action === 'accept') {
      const token = String(req.body?.token || '');
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return res.status(400).json({ error: 'Invalid invitation' });
      const { data: familyId, error } = await admin.rpc('accept_family_invitation', {
        p_hash: hashToken(token), p_user: user.id,
        p_verified_email: user.email_confirmed_at ? user.email?.toLowerCase() ?? null : null,
      });
      if (error) return res.status(500).json({ error: 'Family operation failed' });
      if (!familyId) return res.status(410).json({ error: 'Invitation unavailable for this account' });
      return res.status(200).json({ ok: true, familyId });
    }
    return res.status(400).json({ error: 'Unknown family action' });
  }
  return res.status(405).json({ error: 'Method not allowed' });
}
