
import { get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';

const DATA_PATH = 'world-bu-snooker/league-state.json';
const MAX_DATA_URL_CHARS = 1_000_000;
const MAX_IMAGE_BYTES = 700 * 1024;

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

async function readLeagueState() {
  const result = await get(DATA_PATH, { access: 'public' });

  if (!result || result.statusCode !== 200 || !result.stream) {
    return null;
  }

  const text = await new Response(result.stream).text();

  return {
    state: JSON.parse(text),
    etag: result.blob.etag
  };
}

function isConflict(error) {
  return /precondition|etag|already exists|conflict/i.test(
    String(error?.message || error)
  );
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed.' });
  }

  let blobUrl = '';

  try {
    const body = typeof req.body === 'string'
      ? JSON.parse(req.body)
      : req.body;

    const image = body?.image;
    const playerId = typeof body?.playerId === 'string'
      ? body.playerId.slice(0, 80)
      : '';

    const match = typeof image === 'string'
      ? image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/i)
      : null;

    if (!match || image.length > MAX_DATA_URL_CHARS) {
      return send(res, 400, {
        error: 'รูปไม่ถูกต้องหรือมีขนาดใหญ่เกินไป กรุณาเลือกรูปใหม่'
      });
    }

    const bytes = Buffer.from(match[1], 'base64');

    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
      return send(res, 413, {
        error: 'รูปมีขนาดใหญ่เกินไป กรุณาเลือกรูปที่เล็กลง'
      });
    }

    // 1. Upload actual image to Vercel Blob.
    const blob = await put(
      `world-bu-snooker/avatars/${randomUUID()}.jpg`,
      bytes,
      {
        access: 'public',
        addRandomSuffix: false,
        contentType: 'image/jpeg',
        cacheControlMaxAge: 31536000
      }
    );

    blobUrl = blob.url;

    // New-player mode: return URL.
    // The normal player save will store it.
    if (!playerId) {
      return send(res, 200, { url: blobUrl });
    }

    // 2. Save avatar URL into shared league data.
    // Retry if another visitor updates the league simultaneously.
    for (let attempt = 0; attempt < 6; attempt++) {
      const current = await readLeagueState();

      if (!current) {
        return send(res, 409, {
          error: 'ยังไม่พบข้อมูลลีกกลาง กรุณารีเฟรชหน้าเว็บแล้วลองใหม่'
        });
      }

      const currentState = current.state || {};

      const players = Array.isArray(currentState.players)
        ? currentState.players.map(p => ({ ...p }))
        : [];

      const playerIndex = players.findIndex(
        p => String(p.id) === playerId
      );

      if (playerIndex < 0) {
        return send(res, 404, {
          error: 'ไม่พบผู้เล่นคนนี้ในข้อมูลกลาง กรุณารีเฟรชแล้วลองใหม่'
        });
      }

      players[playerIndex].avatar = blobUrl;

      const nextState = {
        ...currentState,
        players,
        activity: Array.isArray(currentState.activity)
          ? currentState.activity.slice(0, 30)
          : []
      };

      const options = {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
        contentType: 'application/json; charset=utf-8'
      };

      if (current.etag) {
        options.ifMatch = current.etag;
      }

      try {
        const saved = await put(
          DATA_PATH,
          JSON.stringify(nextState),
          options
        );

        return send(res, 200, {
          url: blobUrl,
          version: saved.etag || null,
          state: nextState,
          persisted: true
        });

      } catch (error) {
        if (!isConflict(error) || attempt === 5) {
          throw error;
        }

        await new Promise(resolve =>
          setTimeout(resolve, 150 * (attempt + 1))
        );
      }
    }

    return send(res, 409, {
      error: 'มีการแก้ไขข้อมูลพร้อมกันหลายครั้ง กรุณาลองอัปโหลดรูปอีกครั้ง'
    });

  } catch (error) {
    console.error('World BU avatar upload/persist error:', error);

    return send(res, 500, {
      error: 'อัปโหลดหรือบันทึกรูปไม่สำเร็จ: ' +
        String(error?.message || 'Unexpected error').slice(0, 120),
      uploaded: Boolean(blobUrl)
    });
  }
}
