import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

// A rejected access token can mean an expired session or a temporary auth
// failure. Share recovery across the family loader and membership verifier;
// do not loop token rotations or resurrect a signed-out/other account.
const RECOVERY_COOLDOWN_MS = 30_000;
let lastAttempt: {
  userId: string;
  token: string;
  started: number;
  promise: Promise<Session | null>;
} | null = null;

export async function recoverSession(rejected: Session): Promise<Session | null> {
  if (!navigator.onLine) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    const current = data.session;
    if (error || !current || current.user.id !== rejected.user.id) return null;
    // The SDK may already have refreshed the session, including in another tab.
    if (current.access_token !== rejected.access_token) return current;
    let promise: Promise<Session | null>;
    if (lastAttempt?.userId === current.user.id && Date.now() - lastAttempt.started < RECOVERY_COOLDOWN_MS) {
      // Never reuse the result of a refresh initiated for a different token.
      if (lastAttempt.token !== current.access_token) return null;
      promise = lastAttempt.promise;
    } else {
      promise = supabase.auth.refreshSession().then(({ data, error }) => {
        const refreshed = data.session;
        return !error && refreshed?.user.id === current.user.id ? refreshed : null;
      }).catch(() => null);
      lastAttempt = { userId: current.user.id, token: current.access_token, started: Date.now(), promise };
    }
    const refreshed = await promise;
    if (!refreshed) return null;
    // A sign-out or account switch can occur while a refresh is in flight.
    // Only use the session that the SDK now holds for the original account.
    const latest = await supabase.auth.getSession();
    const active = latest.data.session;
    return !latest.error && active?.user.id === rejected.user.id &&
      active.access_token === refreshed.access_token && active.access_token !== rejected.access_token ? active : null;
  } catch {
    return null;
  }
}

// Only idempotent family GETs can be retried automatically. Write queues keep
// their original conflict/idempotency logic and resume after TOKEN_REFRESHED.
export async function readFamilyCloud(path: string, session: Session, options: { signal?: AbortSignal } = {}) {
  if (!/^\/api\/(?:families|family-[a-z-]+)(?:\?|$)/.test(path)) throw new Error('Invalid family read');
  const request = (token: string) => fetch(path, {
    method: 'GET', cache: 'no-store', signal: options.signal,
    headers: { Authorization: 'Bearer ' + token },
  });
  const response = await request(session.access_token);
  if (response.status !== 401 || options.signal?.aborted) return response;
  const recovered = await recoverSession(session);
  if (!recovered || options.signal?.aborted) return response;
  return request(recovered.access_token);
}
