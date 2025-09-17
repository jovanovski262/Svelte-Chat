import { json } from '@sveltejs/kit';
import { StreamChat } from 'stream-chat';
import { env } from '$env/dynamic/private';
import { authAdmin } from '$lib/server/firebaseAdmin';

export async function POST({ request }) {
  
  const authz = request.headers.get('authorization') || '';
  const idToken = authz.startsWith('Bearer ') ? authz.slice(7) : '';
  try {
    if (!idToken) throw new Error('No token');
    await authAdmin.verifyIdToken(idToken);
  } catch {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  const key = env.STREAM_KEY;
  const secret = env.STREAM_SECRET;
  if (!key || !secret) return json({ error: 'Server not configured' }, { status: 500 });

  const server = StreamChat.getInstance(key, secret);

  const body = await request.json().catch(() => ({}));
  const users = Array.isArray(body?.users) ? body.users : [];
  if (users.length === 0) return json({ ok: true });

  
  await server.upsertUsers(users);
  return json({ ok: true });
}
