import { get, put } from '@vercel/blob';

const DATA_PATH = 'world-bu-snooker/league-state.json';

const DEFAULT_PLAYERS = [
  { id: 's2-1', name: 'ภูพิง', points: 0, avatar: '' },
  { id: 's2-2', name: 'นนท์', points: 0, avatar: '' },
  { id: 's2-3', name: 'กัน', points: 0, avatar: '' },
  { id: 's2-4', name: 'แสตมป์', points: 0, avatar: '' },
  { id: 's2-5', name: 'เบล', points: 0, avatar: '' },
  { id: 's2-6', name: 'เพชร', points: 0, avatar: '' },
  { id: 's2-7', name: 'ขนุน', points: 0, avatar: '' },
  { id: 's2-8', name: 'โอ๊ค', points: 0, avatar: '' },
  { id: 's2-9', name: 'สายลม', points: 0, avatar: '' }
];

const DEFAULT_STATE = { players: DEFAULT_PLAYERS, activity: [] };
const MAX_LEGACY_AVATAR_CHARS = 450000;

function isAllowedAvatar(value) {
  if (!value) return true;

  // Keep support for older data-URL avatars already stored by previous versions.
  if (/^data:image\/(jpeg|png|webp);base64,/i.test(value)) {
    return value.length <= MAX_LEGACY_AVATAR_CHARS;
  }

  // New avatars are uploaded by /api/avatar into this project's Vercel Blob folder.
  // Only accept HTTPS URLs from Vercel's public Blob host and our avatar path.
  try {
    const url = new URL(value);
    const allowedHost = /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname);
    const allowedPath = /^\/world-bu-snooker\/avatars\/[a-z0-9-]+\.jpg$/i.test(decodeURIComponent(url.pathname));
    return url.protocol === 'https:' && allowedHost && allowedPath;
  } catch (_) {
    return false;
  }
}

async function readCurrent() {
  const result = await get(DATA_PATH, { access: 'public' });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const text = await new Response(result.stream).text();
  return { state: JSON.parse(text), etag: result.blob.etag };
}

function cleanState(body) {
  if (!body || !Array.isArray(body.players) || body.players.length > 250) {
    throw new Error('Invalid players list.');
  }

  const players = body.players.map((p) => {
    const name = String(p?.name || '').trim().slice(0, 30);
    const points = Number(p?.points);
    const avatar = typeof p?.avatar === 'string' ? p.avatar : '';

    if (!name || !Number.isSafeInteger(points) || points < 0 || points > 1000000) {
      throw new Error('Invalid player name or score.');
    }
    if (!isAllowedAvatar(avatar)) {
      throw new Error('Invalid profile image URL. Upload the image again.');
    }

    return {
      id: String(p.id || crypto.randomUUID()).slice(0, 80),
      name,
      points,
      avatar
    };
  });

  const activity = Array.isArray(body.activity)
    ? body.activity.slice(0, 30).map((x) => ({
        text: String(x?.text || '').slice(0, 180),
        time: String(x?.time || '').slice(0, 60)
      }))
    : [];

  return { players, activity };
}

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return send(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const current = await readCurrent();

    if (req.method === 'GET') {
      return send(res, 200, {
        ...(current?.state || DEFAULT_STATE),
        version: current?.etag || null
      });
    }

    const incoming = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const nextState = cleanState(incoming);
    const expectedVersion = incoming?.version || null;
    const currentVersion = current?.etag || null;

    if (expectedVersion !== currentVersion) {
      return send(res, 409, {
        error: 'The league changed in another browser. Reload the latest version and retry.',
        latest: { ...(current?.state || DEFAULT_STATE), version: currentVersion }
      });
    }

    const options = {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: Boolean(current),
      // Vercel Blob requires at least 60 seconds for cacheControlMaxAge.
      cacheControlMaxAge: 60,
      contentType: 'application/json; charset=utf-8'
    };

    if (current) options.ifMatch = current.etag;

    const saved = await put(DATA_PATH, JSON.stringify(nextState), options);
    return send(res, 200, { ok: true, version: saved.etag || null });
  } catch (error) {
    const message = String(error?.message || 'Unexpected storage error.');

    if (/precondition|etag|already exists|conflict/i.test(message)) {
      let latest = null;
      try {
        const current = await readCurrent();
        latest = { ...(current?.state || DEFAULT_STATE), version: current?.etag || null };
      } catch (_) {}

      return send(res, 409, {
        error: 'The league changed in another browser. Please refresh and retry.',
        latest
      });
    }

    console.error('World BU league API error:', error);
    return send(res, 400, { error: message.slice(0, 220) });
  }
}
