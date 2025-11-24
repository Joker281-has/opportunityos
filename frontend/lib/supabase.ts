import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedClient: SupabaseClient | null = null;

const getEnv = () =>
  (globalThis as unknown as {
    process?: {
      env?: Record<string, string | undefined>;
    };
  })?.process?.env ?? {};

export const getSupabaseClient = (): SupabaseClient | null => {
  if (cachedClient) {
    return cachedClient;
  }

  const env = getEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return null;
  }

  cachedClient = createClient(url, anonKey);
  return cachedClient;
};
