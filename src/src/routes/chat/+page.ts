import { StreamChat, type Channel, type DefaultGenerics } from 'stream-chat';
import { redirect, error } from '@sveltejs/kit';

export const ssr = false;

export type LoadData = {
  userId: string;
  channels: { [key: string]: Channel };
  client: StreamChat;
};

export async function load(): Promise<LoadData> {
  
  
  const apiKey = import.meta.env.VITE_STREAM_KEY; // reads from .env

  if (!apiKey) throw error(500, 'Missing VITE_APP_API_KEY');

  const userId = sessionStorage.getItem('userId') ?? '';
  const userName = sessionStorage.getItem('userName') ?? '';
  const token = sessionStorage.getItem('userToken') ?? '';
  if (!userId || !userName || !token) throw redirect(302, '/login');

  
  const client = StreamChat.getInstance(apiKey);
  await client.connectUser(
    { id: userId, name: userName, image: `https://getstream.io/random_png/?name=${encodeURIComponent(userName)}` },
    token
  );

  const channels = await loadChannels(userId, client);
  return { userId, channels, client };
}

async function loadChannels(userId: string, client: StreamChat) {
  const filters = { type: 'messaging', members: { $in: [userId] } };
  const sort = { last_message_at: -1 as const };
  const options = { limit: 10, watch: true };
  const queried = await client.queryChannels(filters, sort, options);
  const map: { [key: string]: Channel<DefaultGenerics> } = {};
  for (const ch of queried) map[ch.cid] = ch;
  return map;
}
