
import { get, head, put } from '@vercel/blob';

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

const DEFAULT_STATE = {
  players: DEFAULT_PLAYERS,
  activity: []
};

const MAX_LEGACY_AVATAR_CHARS = 450000;

function isAllowedAvatar(value) {
  if (!value) return true;

  // Keep support for older data-URL avatars already stored by previous versions.
  if (/^data:image\/(jpeg|png|webp);base64,/i.test(value)) {
    return value.length <= MAX_LEGACY_AVATAR_CHARS;
  }

  // New avatars must be HTTPS URLs from this project's Vercel Blob folder.
  try {
    const url = new URL(value);

    const allowedHost =
      /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname);

    const allowedPath =
      /^\/world-bu-snooker\/avatars\/[a-z0-9-]+\.jpg$/i.test(
        decodeURIComponent(url.pathname)
      );

    return url.protocol === 'https:' && allowedHost && allowedPath;
  } catch (_) {
    return false;
  }
}

function normalizeETag(value) {
  // Compare weak/strong ETags by their quoted tag value.
  return String(value || '').replace(/^W\//, '');
}

async function readCurrent() {
  // Read the JSON body and obtain a strong ETag suitable for ifMatch.
  // Retry if the blob changes between GET and HEAD.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await get(DATA_PATH, {
      access: 'public'
    });

    if (!result) return null;

    if (result.statusCode !== 200 || !result.stream) {
      throw new Error('Unable to read current league state.');
    }

    const text = await new Response(result.stream).text();

    const metadata = await head(DATA_PATH);

    // Make sure the JSON body and ETag describe the same version.
    if (
      normalizeETag(result.blob?.etag) !==
      normalizeETag(metadata?.etag)
    ) {
      continue;
    }

    return {
      state: JSON.parse(text),
      etag: metadata.etag
    };
  }

  throw new Error(
    'League state changed while being read. Please retry.'
  );
}

function cleanState(body) {
  if (
    !body ||
    !Array.isArray(body.players) ||
    body.players.length > 250
  ) {
    throw new Error('Invalid players list.');
  }

  const players = body.players.map((p) => {
    const name = String(p?.name || '').trim().slice(0, 30);
    const points = Number(p?.points);
    const avatar = typeof p?.avatar === 'string' ? p.avatar : '';

    if (
      !name ||
      !Number.isSafeInteger(points) ||
      points < 0 ||
      points > 1000000
    ) {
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

  return {
    players,
    activity
  };
}

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return send(res, 405, {
      error: 'Method not allowed.'
    });
  }

  try {
    const current = await readCurrent();

    // GET: return the latest shared league state.
    if (req.method === 'GET') {
      return send(res, 200, {
        ...(current?.state || DEFAULT_STATE),
        version: current?.etag || null
      });
    }

    // PUT: save the updated league state.
    const incoming =
      typeof req.body === 'string'
        ? JSON.parse(req.body)
        : req.body;

    const nextState = cleanState(incoming);

    const expectedVersion = incoming?.version || null;
    const currentVersion = current?.etag || null;

    // Detect an update made by another user or device.
    if (expectedVersion !== currentVersion) {
      return send(res, 409, {
        error: 'The league changed in another browser. Reload the latest version and retry.',
        latest: {
          ...(current?.state || DEFAULT_STATE),
          version: currentVersion
        }
      });
    }

    const options = {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: Boolean(current),
      cacheControlMaxAge: 60,
      contentType: 'application/json; charset=utf-8'
    };

    // Use the strong ETag from head() for conditional writing.
    if (current) {
      options.ifMatch = current.etag;
    }

    const saved = await put(
      DATA_PATH,
      JSON.stringify(nextState),
      options
    );

    return send(res, 200, {
      ok: true,
      version: saved.etag || null
    });

  } catch (error) {
    const message = String(
      error?.message || 'Unexpected storage error.'
    );

    if (
      /precondition|etag|already exists|conflict/i.test(message)
    ) {
      let latest = null;

      try {
        const current = await readCurrent();

        latest = {
          ...(current?.state || DEFAULT_STATE),
          version: current?.etag || null
        };
      } catch (_) {}

      return send(res, 409, {
        error: 'The league changed in another browser. Please refresh and retry.',
        latest
      });
    }

    console.error('World BU league API error:', error);

    return send(res, 400, {
      error: message.slice(0, 220)
    });
  }
}
