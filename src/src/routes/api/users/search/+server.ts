import { json } from '@sveltejs/kit';
import { authAdmin } from '$lib/server/firebaseAdmin';

export async function GET({ url, request }) {
  const authz = request.headers.get('authorization') || '';
  const idToken = authz.startsWith('Bearer ') ? authz.slice(7) : '';
  try {
    if (!idToken) throw new Error('No token');
    await authAdmin.verifyIdToken(idToken);
  } catch {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  const q = (url.searchParams.get('q') ?? '').toLowerCase().trim();
  const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '20', 10) || 20, 50);
  if (q.length < 2) return json({ users: [] });

  let nextPageToken: string | undefined;
  const results: Array<{ id: string; name?: string; email?: string; image?: string }> = [];
  let scanned = 0;
  const MAX_SCANNED = 2000; 

  do {
    const page = await authAdmin.listUsers(1000, nextPageToken);
    for (const u of page.users) {
      const email = (u.email ?? '').toLowerCase();
      const name = (u.displayName ?? '').toLowerCase();
      if (email.includes(q) || name.includes(q)) {
        results.push({
          id: u.uid,
          name: u.displayName ?? u.email?.split('@')[0] ?? 'User',
          email: u.email ?? '',
          image: u.photoURL ?? `https://getstream.io/random_png/?name=${encodeURIComponent(u.displayName ?? u.uid)}`
        });
        if (results.length >= limit) break;
      }
    }
    scanned += page.users.length;
    nextPageToken = page.pageToken;
    if (results.length >= limit || scanned >= MAX_SCANNED || !nextPageToken) break;
  } while (true);

  return json({ users: results, more: !!nextPageToken });
}
