import { createClient } from '@supabase/supabase-js';
import jpeg from 'jpeg-js';

const origin = 'https://oqmigiosrpxesyonafgv.supabase.co';
const limit = 2 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, apikey, x-client-info, content-type, x-character, x-prior, x-audience, x-action',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};

function reply(status: number) {
  return new Response(null, { status, headers });
}

function validPath(id: string, path: string) {
  return path.startsWith(id + '/') && path.endsWith('.jpg') && uuid.test(path.slice(37, -4));
}

// Decode the actual image with allocation bounds. Rebuild from pixels alone
// to discard EXIF, comments, embedded thumbnails and trailing data.
async function sanitize(request: Request) {
  if (
    request.headers.get('content-type') !== 'image/jpeg' || !request.body ||
    Number(request.headers.get('content-length')) > limit
  ) return;
  const bytes = new Uint8Array(limit);
  let length = 0;
  for await (const chunk of request.body) {
    if (chunk.length > limit - length) return;
    bytes.set(chunk, length);
    length += chunk.length;
  }
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[length - 2] !== 255 || bytes[length - 1] !== 217) return;
  const { width, height, data } = jpeg.decode(bytes.subarray(0, length), {
    useTArray: true,
    tolerantDecoding: false,
    maxResolutionInMP: 1.05,
    maxMemoryUsageInMB: 40,
  });
  if (!width || !height || Math.max(width, height) > 1024) return;
  const output = jpeg.encode({ data, width, height }, 88).data;
  if (output.length <= limit) return new Uint8Array(output);
}

export async function handle(request: Request, env: Pick<typeof Deno.env, 'get'> = Deno.env) {
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  const authorization = request.headers.get('authorization');
  const id = request.headers.get('x-character') ?? '';
  const action = request.headers.get('x-action');
  const prior = request.headers.get('x-prior');
  const audience = request.headers.get('x-audience');
  if (!authorization?.startsWith('Bearer ')) return reply(401);
  if (!uuid.test(id) || (prior !== null && !validPath(id, prior))) return reply(400);

  try {
    if (env.get('SUPABASE_URL') !== origin) return reply(503);
    const key = JSON.parse(env.get('SUPABASE_PUBLISHABLE_KEYS')!)?.default;
    const secret = JSON.parse(env.get('SUPABASE_SECRET_KEYS')!)?.default;
    const options = { auth: { persistSession: false, autoRefreshToken: false }, db: { retry: false } };
    const member = createClient(origin, key, {
      ...options,
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error } = await member.auth.getUser(authorization.slice(7));
    if (
      error || !user?.email_confirmed_at || user.is_anonymous !== false ||
      user.role !== 'authenticated'
    ) return reply(401);
    const social = member.schema('asl_social');
    // Read under member RLS. Never use a caller-provided path for Storage.
    const { data: row, error: readError } = await social.from('characters')
      .select('portrait_path,visibility').eq('id', id).maybeSingle();
    if (readError) return reply(503);
    if (!row) return reply(404);
    const admin = createClient(origin, secret, options);
    const bucket = admin.storage.from('asl-portraits');
    if (action === 'read') {
      if (!prior || row.portrait_path !== prior) return reply(404);
      const file = await bucket.download(row.portrait_path);
      if (file.error || !file.data) return reply(503);
      return new Response(file.data, {
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      });
    }
    if (action !== 'upload' && action !== 'remove') return reply(400);
    const owned = await social.rpc('my_character_ids');
    if (owned.error || !Array.isArray(owned.data) || !owned.data.includes(id)) return reply(403);
    if (row.portrait_path !== prior || row.visibility !== audience) return reply(409);
    const db = admin.schema('asl_social');
    let replacement: string | null = null;
    if (action === 'upload') {
      const body = await sanitize(request).catch(() => undefined);
      if (!body) return reply(422);
      const reserved = await db.rpc('reserve_portrait', { target_id: id });
      if (reserved.error || typeof reserved.data !== 'string' || !validPath(id, reserved.data)) {
        return reply(503);
      }
      const stored = await bucket.upload(reserved.data, body, {
        contentType: 'image/jpeg',
        cacheControl: '0',
        upsert: false,
      });
      if (stored.error || stored.data?.path !== reserved.data) return reply(503);
      replacement = reserved.data;
    } else if (!prior) return reply(400);

    const change = await db.rpc('change_portrait', { target_id: id, prior, audience, replacement });
    if (change.error) return reply(503);
    if (change.data !== true) return reply(409);

    // Cleanup is retryable on later writes. Never delete on a lost commit response.
    try {
      const queue = await db.rpc('retired_portraits');
      if (!queue.error && Array.isArray(queue.data) && queue.data.length) {
        const removed = await bucket.remove(queue.data);
        if (!removed.error) await db.rpc('ack_portraits', { paths: queue.data });
      }
    } catch { /* Leave queued for retry. */ }
    return Response.json({ path: replacement }, { headers });
  } catch {
    return reply(503);
  }
}
