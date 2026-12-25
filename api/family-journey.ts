import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser } from './_lib/server.js';

type CityEntry = { id: string; city: string; country: string; from: string; to: string; note: string };
type CarEntry = { id: string; model: string; from: string; to: string; note: string };
type JourneyItem = { id: string; section: string; title: string; place: string; from: string; to: string; note: string };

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

function sanitizeCities(value: unknown): CityEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 100)
    .map((item, index) => {
      const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      return {
        id: asText(row.id, 80) || `city-${index + 1}`,
        city: asText(row.city, 120),
        country: asText(row.country, 120),
        from: asText(row.from, 40),
        to: asText(row.to, 40),
        note: asText(row.note, 300),
      };
    })
    .filter(item => item.city || item.country || item.from || item.to || item.note);
}

function sanitizeJourneyItems(value: unknown, defaultSection = 'cities'): JourneyItem[] {
  if (!Array.isArray(value)) return [];
  const allowedSections = new Set(['cities', 'cars', 'schools', 'jobs', 'countries', 'stars', 'traditions', 'music']);
  return value
    .slice(0, 240)
    .map((item, index) => {
      const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      const section = asText(row.section, 40);
      const title = asText(row.title, 140) || asText(row.city, 120) || asText(row.model, 120);
      const place = asText(row.place, 140) || asText(row.country, 120);
      return {
        id: asText(row.id, 80) || `${defaultSection}-${index + 1}`,
        section: allowedSections.has(section) ? section : defaultSection,
        title,
        place,
        from: asText(row.from, 40),
        to: asText(row.to, 40),
        note: asText(row.note, 300),
      };
    })
    .filter(item => item.title || item.place || item.from || item.to || item.note);
}

function sanitizeCars(value: unknown): CarEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 100)
    .map((item, index) => {
      const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      return {
        id: asText(row.id, 80) || `car-${index + 1}`,
        model: asText(row.model, 120),
        from: asText(row.from, 40),
        to: asText(row.to, 40),
        note: asText(row.note, 300),
      };
    })
    .filter(item => item.model || item.from || item.to || item.note);
}

function mergeStoredItems(cities: unknown, cars: unknown): JourneyItem[] {
  const items = sanitizeJourneyItems(cities);
  const existingCars = new Set(items.filter(item => item.section === 'cars').map(item => item.id));
  return [...items, ...sanitizeJourneyItems(cars, 'cars').filter(item => !existingCars.has(item.id))];
}

function legacyCities(items: JourneyItem[]): CityEntry[] {
  return sanitizeCities(items.filter(item => item.section === 'cities').map(item => ({ ...item, city: item.title, country: item.place })));
}

function legacyCars(items: JourneyItem[]): CarEntry[] {
  return sanitizeCars(items.filter(item => item.section === 'cars').map(item => ({ ...item, model: item.title })));
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader?.('Cache-Control', 'private, no-store');
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  const admin = getAdminSupabase();

  if (req.method === 'GET') {
    const familyId = String(params(req).get('familyId') || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    const { data, error } = await admin
      .from('family_journeys')
      .select('cities,cars,updated_at')
      .eq('family_id', familyId)
      .maybeSingle();

    if (error) return res.status(500).json({ error: 'Unable to load family journey' });
    const items = mergeStoredItems(data?.cities, data?.cars);
    return res.status(200).json({
      cities: legacyCities(items),
      items,
      cars: legacyCars(items),
      updatedAt: data?.updated_at || null,
    });
  }

  if (req.method === 'PUT') {
    const body = req.body || {};
    const familyId = String(body.familyId || '');
    if (!familyId || !await membership(admin, familyId, user.id)) return res.status(403).json({ error: 'Family access required' });

    if ('items' in body ? !Array.isArray(body.items) || body.items.length > 240
      : !Array.isArray(body.cities) || body.cities.length > 100 || !Array.isArray(body.cars) || body.cars.length > 100) {
      return res.status(400).json({ error: 'Invalid family journey' });
    }
    const items = Array.isArray(body.items) ? sanitizeJourneyItems(body.items) : null;
    const cities = items ?? sanitizeCities(body.cities);
    const cars = items ? legacyCars(items) : sanitizeCars(body.cars);

    const row = {
      family_id: familyId, cities, cars, updated_by: user.id, updated_at: new Date().toISOString(),
    };
    const table = admin.from('family_journeys');
    // Older clients do not send a revision. Offline drafts must match the version they edited.
    if (!('expectedUpdatedAt' in body)) {
      const { error } = await table.upsert(row, { onConflict: 'family_id' });
      if (error) return res.status(500).json({ error: 'Unable to save family journey' });
      return res.status(200).json({ ok: true, updatedAt: row.updated_at });
    }
    const revision = body.expectedUpdatedAt;
    if (revision !== null && (typeof revision !== 'string' || !Number.isFinite(Date.parse(revision)))) {
      return res.status(400).json({ error: 'Invalid revision' });
    }
    const write = revision === null ? table.insert(row)
      : table.update(row).eq('family_id', familyId).eq('updated_at', revision);
    const { data, error } = await write.select('updated_at').maybeSingle();
    if (error?.code === '23505' || (!error && !data)) return res.status(409).json({ error: 'Version conflict' });
    if (error) return res.status(500).json({ error: 'Unable to save family journey' });
    return res.status(200).json({ ok: true, updatedAt: data?.updated_at });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
