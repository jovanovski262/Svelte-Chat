import { json } from '@sveltejs/kit';
import { StreamChat } from 'stream-chat';
import { STREAM_KEY, STREAM_SECRET } from '$env/static/private';

export async function POST({ request }) {
  if (!STREAM_KEY || !STREAM_SECRET) {
    console.error('STREAM_KEY/STREAM_SECRET not set');
    return new Response('STREAM_KEY/STREAM_SECRET not set', { status: 500 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const {
    type = 'messaging',
    members,
    name,
    distinct = false,
  } = body || {};

  if (!Array.isArray(members) || members.length < 2) {
    return new Response('Need at least 2 members', { status: 400 });
  }

  const deduped = Array.from(new Set(members.map((x: any) => String(x).trim()).filter(Boolean)));
  if (deduped.length < 2) {
    return new Response('Need at least 2 distinct members', { status: 400 });
  }

  try {
    const server = StreamChat.getInstance(STREAM_KEY, STREAM_SECRET);

    await server.upsertUsers(deduped.map((id) => ({ id })));

    const extra: Record<string, any> = { members: deduped, distinct };
    if (name && String(name).trim()) extra.name = String(name).trim();

    const channel = server.channel(type, extra);

    await channel.create({ created_by_id: deduped[0] });

    return json({ cid: channel.cid, type: channel.type, id: channel.id });
  } catch (err: any) {
    console.error('Channel create failed:', err?.message || err);
    const msg = err?.response?.data?.message || err?.message || 'Unknown error';
    return new Response(`Create failed: ${msg}`, { status: 500 });
  }
}
