
import { put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';

const MAX_DATA_URL_CHARS = 1000000;
const MAX_IMAGE_BYTES = 700 * 1024;

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(data);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body =
      typeof req.body === 'string'
        ? JSON.parse(req.body)
        : req.body;

    const image = body?.image;

    const match =
      typeof image === 'string'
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

    // Upload only. The frontend saves the returned URL
    // through /api/league, avoiding duplicate Blob writes.
    return send(res, 200, {
      url: blob.url,
      uploaded: true
    });

  } catch (error) {
    console.error('World BU avatar upload error:', error);

    return send(res, 500, {
      error:
        'อัปโหลดรูปไม่สำเร็จ: ' +
        String(error?.message || 'Unexpected error').slice(0, 120)
    });
  }
}
