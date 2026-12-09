// Edge Function « generate-analysis » (spec 0058, phase 2). Deno runtime: this file only plugs the real services into `handler.ts`.
// Secrets (Supabase dashboard > Edge Functions > Secrets, never in the repository): ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional).
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase. The function requires the JWT of the signed-in user (default `verify_jwt = true`).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleGenerate, type Deps } from './handler.ts';

const DEFAULT_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 1500;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'request' });

  // The client acts as the user: the counter and the table are protected by row level security, not by a service key.
  const authorization = req.headers.get('Authorization') ?? '';
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  });
  // The token is checked explicitly: without it (or with an invalid one) `getUser` finds no user and the request is refused with 401.
  const token = authorization.replace('Bearer ', '');
  const { data } = await client.auth.getUser(token);
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  const model = Deno.env.get('ANTHROPIC_MODEL') ?? DEFAULT_MODEL;

  const deps: Deps = {
    model,
    now: () => new Date().toISOString(),
    async consume(limit) {
      const { data: allowed, error } = await client.rpc('consume_generation', { max_per_day: limit });
      if (error) throw error;
      return allowed === true;
    },
    async complete(system, user) {
      if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!res.ok) throw new Error(`Anthropic ${res.status}`);
      const out = await res.json();
      return out.content?.[0]?.text ?? '';
    },
    async save(a) {
      const { error } = await client
        .from('yearly_analyses')
        .upsert({ year: a.year, text: a.text, suggestions: a.suggestions, fingerprint: a.fingerprint, generated_at: a.generatedAt, model: a.model });
      if (error) throw error;
    },
  };

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    // An unreadable body is refused by `handleGenerate` as a bad request.
  }
  const reply = await handleGenerate(token !== '' && data.user !== null, body, deps);
  return json(reply.status, reply.body);
});
