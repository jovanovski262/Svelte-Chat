import { json } from '@sveltejs/kit';
import { StreamChat } from 'stream-chat';
import { STREAM_KEY, STREAM_SECRET } from '$env/static/private';
import { env } from '$env/dynamic/private';

export async function POST({ request }) {
  if (!STREAM_KEY || !STREAM_SECRET) {
    console.error('STREAM_KEY/STREAM_SECRET missing.');
    return json({ error: 'Server not configured' }, { status: 500 });
  }
  if (STREAM_KEY.startsWith('YOUR_') || STREAM_SECRET.startsWith('YOUR_')) {
    console.error('Placeholders detected in Stream env vars.');
    return json({ error: 'Server not configured' }, { status: 500 });
  }

  const serverClient = StreamChat.getInstance(env.STREAM_KEY, env.STREAM_SECRET);

  try {
    const { userId, name, image } = await request.json();
    if (!userId) return json({ error: 'userId required' }, { status: 400 });

    await serverClient.upsertUser({ id: userId, name, image });
    const token = serverClient.createToken(userId);
    return json({ token });
  } catch (e: any) {
    console.error('Token endpoint error:', e);
    return json({ error: e?.message ?? 'internal error' }, { status: 500 });
  }
}
