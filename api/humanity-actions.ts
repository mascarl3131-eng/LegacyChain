import type { ApiRequest, ApiResponse } from './_lib/http.js';
import react from './_lib/humanity-reactions.js';
import report from './_lib/humanity-reports.js';

// Keep both existing public routes, but use one serverless function on Hobby.
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/humanity-reactions') return react(req, res);
  if (url.pathname === '/api/humanity-reports') return report(req, res);
  if (url.pathname === '/api/humanity-actions') {
    const values = url.searchParams.getAll('operation');
    if (values.length === 1 && values[0] === 'reaction') return react(req, res);
    if (values.length === 1 && values[0] === 'report') return report(req, res);
  }
  return res.status(404).json({ error: 'Unknown humanity action' });
}
