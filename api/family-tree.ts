import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser } from './_lib/server.js';

type TreeNodeRow = {
  id: number;
  userId?: string;
  birthCountry?: string;
  biography?: string;
  portraitMemoryId?: string;
  n: string;
  b: number;
  x?: number;
  y?: number;
  gen: number;
};

type TreeLinkRow = [number, number];

function params(req: ApiRequest) {
  return new URL(req.url || '/', 'https://thechainlegacy.com').searchParams;
}

async function membership(admin: ReturnType<typeof getAdminSupabase>, familyId: string, userId: string) {
  const { data } = await admin.from('family_members').select('role').eq('family_id', familyId).eq('user_id', userId).maybeSingle();
  return data;
}

function asText(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function asInt(value: unknown, fallback: number) {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value || ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asUuid(value: unknown) {
  const text = asText(value, 80);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text) ? text : undefined;
}

function sanitizeNodes(value: unknown): TreeNodeRow[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 500)
    .map((item, index) => {
      const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      return {
        id: Math.max(1, asInt(row.id, index + 1)),
        userId: asUuid(row.userId),
        birthCountry: typeof row.birthCountry==='string' && /^[A-Z]{2}$/.test(row.birthCountry) ? row.birthCountry : undefined,
        biography: asText(row.biography, 500) || undefined,
        portraitMemoryId: asUuid(row.portraitMemoryId),
        n: asText(row.n, 120),
        b: asInt(row.b, new Date().getFullYear()),
        x: asInt(row.x, 0),
        y: asInt(row.y, 0),
        gen: Math.min(30, Math.max(-30, asInt(row.gen, 1))),
      };
    })
    .filter(item => item.n);
}

type PortraitRow = {id:string;author_id:string;photo_path:string|null;unlock_year:number|null;message_type:string};
export function validPortrait(node:TreeNodeRow, row:PortraitRow|undefined, familyId:string, year=new Date().getUTCFullYear()) {
  if (!row || !node.userId || row.id !== node.portraitMemoryId || row.author_id !== node.userId || !row.photo_path) return false;
  const prefix = familyId+'/'+row.author_id+'/';
  return row.photo_path.startsWith(prefix) && /^[a-zA-Z0-9_-]+[.][a-zA-Z0-9]+$/.test(row.photo_path.slice(prefix.length)) &&
    (row.unlock_year === null ? row.message_type !== 'capsule' : Number.isInteger(row.unlock_year) && row.unlock_year <= year);
}
async function verifyPortraits(admin:ReturnType<typeof getAdminSupabase>, familyId:string, nodes:TreeNodeRow[]) {
  const ids = [...new Set(nodes.flatMap(node => node.portraitMemoryId && node.userId ? [node.portraitMemoryId] : []))];
  if (!ids.length) { for(const node of nodes) delete node.portraitMemoryId; return true; }
  const rows = new Map<string,PortraitRow>();
  // Keep PostgREST filter URLs bounded for large family trees.
  for (let offset=0; offset<ids.length; offset+=50) {
    const {data,error} = await admin.from('family_messages').select('id,author_id,photo_path,unlock_year,message_type').eq('family_id',familyId).in('id',ids.slice(offset,offset+50));
    if(error) return false;
    for(const row of data||[]) rows.set(row.id,row);
  }
  for(const node of nodes) if(!validPortrait(node,rows.get(node.portraitMemoryId??''),familyId)) delete node.portraitMemoryId;
  return true;
}

function sanitizeLinks(value: unknown, nodes: TreeNodeRow[]): TreeLinkRow[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(nodes.map(node => node.id));
  return value
    .slice(0, 1000)
    .map((item) => Array.isArray(item) ? [asInt(item[0], 0), asInt(item[1], 0)] as TreeLinkRow : [0, 0] as TreeLinkRow)
    .filter(([from, to]) => from > 0 && to > 0 && from !== to && ids.has(from) && ids.has(to));
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const admin = getAdminSupabase();
  if (req.method !== 'GET' && req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.body || {};
  const familyId = String((req.method === 'GET' ? params(req).get('familyId') : body.familyId) || '');
  const member = familyId ? await membership(admin, familyId, user.id) : null;
  if (!member) return res.status(403).json({ error: 'Family access required' });
  const { data: tree, error: readError } = await admin.from('family_trees')
    .select('nodes,links,updated_at').eq('family_id', familyId).maybeSingle();
  if (readError) return res.status(500).json({ error: 'Unable to load family tree' });
  const previous = sanitizeNodes(tree?.nodes);
  if (previous.some(node => node.userId)) {
    const { data: familyMembers, error: membersError } = await admin
      .from('family_members')
      .select('user_id')
      .eq('family_id', familyId);
    if (membersError) return res.status(500).json({ error: 'Unable to verify family members' });
    const allowedUserIds = new Set((familyMembers || []).map(row => String(row.user_id)));
    for (const node of previous) {
      if (node.userId && !allowedUserIds.has(node.userId)) delete node.userId;
    }
  }
  if (req.method === 'GET') {
    if (!await verifyPortraits(admin,familyId,previous)) return res.status(500).json({error:'Unable to verify family portraits'});
    return res.status(200).json({
      nodes: previous, links: sanitizeLinks(tree?.links, previous),
      role: member.role, updatedAt: tree?.updated_at || null,
    });
  }

  if (!Array.isArray(body.nodes) || body.nodes.length > 500 || !Array.isArray(body.links) || body.links.length > 1000) {
    return res.status(400).json({ error: 'Invalid family tree' });
  }
  const revision = 'expectedUpdatedAt' in body ? body.expectedUpdatedAt : tree?.updated_at ?? null;
  if (revision !== null && (typeof revision !== 'string' || !Number.isFinite(Date.parse(revision)))) {
    return res.status(400).json({ error: 'Invalid revision' });
  }
  if (revision !== (tree?.updated_at ?? null)) return res.status(409).json({ error: 'Version conflict' });
  const nodes = sanitizeNodes(body.nodes);
  if (nodes.length !== body.nodes.length || new Set(nodes.map(node => node.id)).size !== nodes.length ||
    nodes.filter(node => node.userId === user.id).length > 1) {
    return res.status(400).json({ error: 'Invalid family tree' });
  }
  // Nodes are collaborative, but account links can only be set or changed by their owner.
  const others = new Map(previous.filter(node => node.userId && node.userId !== user.id).map(node => [node.id, node.userId]));
  if (nodes.some(node => others.get(node.id) !== (node.userId === user.id ? undefined : node.userId))) {
    return res.status(403).json({ error: 'Cannot change another member’s account link' });
  }
  if (!await verifyPortraits(admin,familyId,nodes)) return res.status(500).json({error:'Unable to verify family portraits'});
  const row = {
    family_id: familyId, nodes, links: sanitizeLinks(body.links, nodes), updated_by: user.id,
    updated_at: new Date(Math.max(Date.now(), revision ? Date.parse(revision) + 1 : 0)).toISOString(),
  };
  // Even legacy clients may only write the version whose links we just checked.
  const table = admin.from('family_trees');
  const write = revision === null ? table.insert(row)
    : table.update(row).eq('family_id', familyId).eq('updated_at', revision);
  const { data, error } = await write.select('updated_at').maybeSingle();
  if (error?.code === '23505' || (!error && !data)) return res.status(409).json({ error: 'Version conflict' });
  if (error) return res.status(500).json({ error: 'Unable to save family tree' });
  return res.status(200).json({ ok: true, updatedAt: data?.updated_at });
}
