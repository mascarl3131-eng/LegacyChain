import type { getAdminSupabase } from './server.js';

export async function canReadPublicVoice(admin: ReturnType<typeof getAdminSupabase>, id: string, userId?: string) {
  const { data, error } = await admin.from('humanity_messages')
    .select('author_id,unlock_year').eq('id', id)
    .eq('visibility', 'public').eq('status', 'published').maybeSingle();
  return !error && !!data && (data.unlock_year == null ||
    data.unlock_year <= new Date().getUTCFullYear() || (!!userId && data.author_id === userId));
}
