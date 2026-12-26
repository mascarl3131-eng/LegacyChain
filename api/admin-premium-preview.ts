import { createHash } from 'node:crypto';
import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser } from './_lib/server.js';

const OWNER_EMAIL = 'mascarl3131@gmail.com';
const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || OWNER_EMAIL)
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean),
);

const SUPPORT_STATUSES = new Set(['new', 'reviewing', 'resolved', 'closed']);
const PAGE_SIZE = 15;
const REPORT_FIELDS = 'id,created_at,category,severity,status';

function validMailbox(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 &&
    /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}

function mailConfig() {
  const key = process.env.SUPPORT_RESEND_API_KEY?.trim();
  if (!key) return null;
  if (process.env.VERCEL_ENV === 'preview') {
    return { mode: 'test' as const, from: 'onboarding@resend.dev', key };
  }
  const from = process.env.SUPPORT_FROM_EMAIL?.trim();
  if (process.env.VERCEL_ENV === 'production' && validMailbox(from) && from.endsWith('@thechainlegacy.com')) {
    return { mode: 'live' as const, from, key };
  }
  return null;
}

async function sendSupportReply(id: string, text: string, recipient: unknown, res: ApiResponse) {
  const config = mailConfig();
  if (!config) return res.status(503).json({ error: 'Mail not configured' });
  if (!validMailbox(recipient) || (config.mode === 'test' && recipient.toLowerCase() !== OWNER_EMAIL)) {
    return res.status(403).json({ error: 'Recipient unavailable' });
  }
  // Keep retries stable across tabs and function instances without storing message content.
  const payload = JSON.stringify({
    from: 'LegacyChain Support <' + config.from + '>',
    to: [recipient], reply_to: OWNER_EMAIL,
    subject: (config.mode === 'test' ? '[Test] ' : '') + 'LegacyChain · Assistance ' + id.slice(0, 8),
    text,
  });
  const digest = createHash('sha256').update(id).update(payload).digest('hex');
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json',
        'Idempotency-Key': 'support-' + digest },
      body: payload,
    });
    if (!response.ok) return res.status(502).json({ error: 'Send not confirmed' });
    const receipt = await response.json();
    if (typeof receipt?.id !== 'string' || !receipt.id) throw new Error();
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(504).json({ error: 'Send not confirmed' });
  }
}

async function support(req: ApiRequest, res: ApiResponse, params: URLSearchParams) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST', 'PATCH'].includes(req.method || '')) {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    if (!user.email_confirmed_at || user.email?.toLowerCase() !== OWNER_EMAIL || !ADMIN_EMAILS.has(OWNER_EMAIL)) {
      return res.status(403).json({ error: 'Owner access required' });
    }

    const reports = getAdminSupabase().from('bug_reports');
    if (req.method === 'GET') {
      const status = params.get('status') ?? 'new';
      const page = params.get('page') ?? '0';
      if (!SUPPORT_STATUSES.has(status) || !/^\d{1,6}$/.test(page)) {
        return res.status(400).json({ error: 'Invalid filter or page' });
      }
      const start = Number(page) * PAGE_SIZE;
      const { data, error } = await reports.select(REPORT_FIELDS)
        .eq('status', status).order('created_at').order('id').range(start, start + PAGE_SIZE);
      if (error) throw error;
      return res.status(200).json({ reports: data.slice(0, PAGE_SIZE), hasMore: data.length > PAGE_SIZE });
    }

    // Keep identifiers out of access logs and contact details out of the list.
    const { id, expectedStatus, status } = req.body || {};
    if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
      return res.status(400).json({ error: 'Invalid reference' });
    }
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'reply')) {
      const reply = req.body.reply;
      if (req.method !== 'POST' || expectedStatus !== 'reviewing' || typeof reply !== 'string' ||
          !reply.trim() || reply.length > 3000 || reply.includes('\0') ||
          Object.keys(req.body).some(key => !['id', 'expectedStatus', 'reply'].includes(key))) {
        return res.status(400).json({ error: 'Invalid reply' });
      }
      const { data, error } = await reports.select('contact_email')
        .eq('id', id).eq('status', 'reviewing').maybeSingle();
      if (error) throw error;
      if (!data) return res.status(409).json({ error: 'Reload the queue' });
      return await sendSupportReply(id, reply.trim(), data.contact_email, res);
    }
    if (req.method === 'POST' && expectedStatus === undefined) {
      const { data, error } = await reports.select(REPORT_FIELDS).eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Unknown reference' });
      return res.status(200).json({ report: data });
    }
    if (typeof expectedStatus !== 'string' || !SUPPORT_STATUSES.has(expectedStatus)) {
      return res.status(400).json({ error: 'Invalid expected status' });
    }
    if (req.method === 'POST') {
      const { data, error } = await reports.select('description,contact_email,language')
        .eq('id', id).eq('status', expectedStatus).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(409).json({ error: 'Reload the queue' });
      // The address is supplied by the reporter. Never use the account email.
      const email = data.contact_email;
      const safe = validMailbox(email);
      return res.status(200).json({
        description: data.description, language: data.language, contactEmail: safe ? email : null,
        replyMode: mailConfig()?.mode ?? 'disabled',
      });
    }

    if (typeof status !== 'string' || !SUPPORT_STATUSES.has(status) || status === expectedStatus) {
      return res.status(400).json({ error: 'Invalid status change' });
    }
    const { data, error } = await reports.update({ status })
      .eq('id', id).eq('status', expectedStatus).select('id').maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ error: 'Reload the queue' });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ error: 'Support unavailable' });
  }
}

type CountResult = { count: number | null; error: { message: string } | null };
type CountQuery = PromiseLike<CountResult> & {
  eq(column: string, value: string): CountQuery;
};

function headerValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || '';
}

function asText(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function visitorHash(req: ApiRequest) {
  const forwarded = headerValue(req.headers['x-forwarded-for']).split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || '';
  const ua = headerValue(req.headers['user-agent']);
  const salt = process.env.VISIT_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'legacychain';
  return createHash('sha256').update(`${salt}:${ip}:${ua}`).digest('hex').slice(0, 32);
}

function dayKey(value: string) {
  return value.slice(0, 10);
}

function addCount(map: Record<string, number>, key: string | null | undefined) {
  const clean = key || 'direct';
  map[clean] = (map[clean] || 0) + 1;
}

async function tableCount(
  table: string,
  applyFilters?: (query: CountQuery) => CountQuery,
) {
  const admin = getAdminSupabase();
  let query = admin.from(table).select('id', { count: 'exact', head: true }) as unknown as CountQuery;
  if (applyFilters) query = applyFilters(query);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

async function landingStats(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const [families, familyMessages, humanityMessages, capsules] = await Promise.all([
      tableCount('families'),
      tableCount('family_messages'),
      tableCount('humanity_messages', query => query.eq('visibility', 'public').eq('status', 'published')),
      tableCount('family_messages', query => query.eq('message_type', 'capsule')),
    ]);

    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');
    return res.status(200).json({
      families,
      messages: familyMessages + humanityMessages,
      capsules,
    });
  } catch {
    return res.status(500).json({ error: 'Unable to load landing stats' });
  }
}

async function trackVisit(req: ApiRequest, res: ApiResponse) {
  const body = req.body || {};
  const path = asText(body.path, 240) || '/';
  const referrer = asText(body.referrer, 500);
  const source = asText(body.source, 80);
  const userAgent = headerValue(req.headers['user-agent']).slice(0, 300);
  const country = headerValue(req.headers['x-vercel-ip-country']).slice(0, 8);

  const { error } = await getAdminSupabase().from('page_views').insert({
    visitor_hash: visitorHash(req),
    path,
    source: source || null,
    referrer: referrer || null,
    user_agent: userAgent || null,
    country: country || null,
  });

  if (error) return res.status(500).json({ error: 'Unable to record visit' });
  return res.status(200).json({ ok: true });
}

async function visitStats(res: ApiResponse) {
  const admin = getAdminSupabase();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [{ count: total }, { count: last24h }, { data, error }] = await Promise.all([
    admin.from('page_views').select('id', { count: 'exact', head: true }),
    admin.from('page_views').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
    admin.from('page_views').select('created_at,path,source,referrer,country,visitor_hash').gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
  ]);

  if (error) return res.status(500).json({ error: 'Unable to load visits' });

  const byDay: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byPath: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  const visitors = new Set<string>();

  for (const row of data || []) {
    addCount(byDay, dayKey(row.created_at));
    addCount(bySource, row.source || row.referrer);
    addCount(byPath, row.path);
    addCount(byCountry, row.country);
    if (row.visitor_hash) visitors.add(row.visitor_hash);
  }

  return res.status(200).json({
    total: total || 0,
    last24h: last24h || 0,
    last30d: data?.length || 0,
    uniqueLast30d: visitors.size,
    byDay,
    bySource,
    byPath,
    byCountry,
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const params = new URL(req.url || '/', 'https://legacychain.local').searchParams;
  const action = params.get('action');

  if (action === 'support') return support(req, res, params);
  if (req.method === 'GET' && action === 'landingStats') return landingStats(req, res);
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (req.method === 'POST' && req.body?.action === 'trackVisit') return await trackVisit(req, res);
    const stats = req.method === 'GET' && action === 'visitStats';
    if (!stats && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const user = await getAuthenticatedUser(req);
    const email = user?.email?.toLowerCase();
    if (!user?.email_confirmed_at || !email || !ADMIN_EMAILS.has(email)) {
      return res.status(403).json({ error: 'Administrator access required' });
    }
    if (stats) return await visitStats(res);
    const enabled = Boolean(req.body?.enabled);
    return res.status(200).json({ ok: true, enabled, administrator: email });
  } catch {
    return res.status(503).json({ error: 'Service unavailable' });
  }
}
