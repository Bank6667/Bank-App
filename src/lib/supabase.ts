import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('YOUR_PROJECT'));
export const supabase = isSupabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

export async function simulatorAction<T = any>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('The app is not connected. Add the Supabase environment variables in Vercel.');
  // Refresh the session before every privileged server action so an expired JWT
  // cannot be mistaken for a missing administrator permission.
  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  const session = refreshed.session;
  if (refreshError || !session?.access_token) {
    throw new Error('Your session has expired. Sign out and sign in again, then retry.');
  }
  const { data, error } = await supabase.functions.invoke('simulator-actions', {
    body,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    let message = error.message || 'Simulator action failed.';
    const context = (error as any).context;
    if (context && typeof context.clone === 'function') {
      try {
        const payload = await context.clone().json();
        if (typeof payload?.error === 'string' && payload.error.trim()) message = payload.error;
      } catch { /* keep the SDK message when no JSON error body is available */ }
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}
