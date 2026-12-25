import { cryptoInt } from './logic.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

const stubFor = (rooms, code) => rooms.get(rooms.idFromName(code));

/** يمنع مواقع ثانية من فتح اتصال باسم اللاعب. */
function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

/**
 * POST /api/new        يفتح غرفة ويرجع الرقم
 * GET  /api/room/1234  هل الغرفة موجودة
 * GET  /api/room/1234/ws  الاتصال المباشر
 */
export async function route(request, rooms) {
  const { pathname } = new URL(request.url);
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);

  if (pathname === '/api/new' && request.method === 'POST') {
    const text = await request.text();
    if (text.length > 16384) return json({ error: 'too big' }, 413);
    let body = {};
    try { body = JSON.parse(text || '{}') || {}; } catch { return json({ error: 'bad json' }, 400); }
    for (let i = 0; i < 25; i++) {
      const code = String(1000 + cryptoInt(9000));
      const ok = await stubFor(rooms, code)
        .create({ code, theme: body.theme, settings: body.settings, cards: body.cards });
      if (ok) return json({ code });
    }
    return json({ error: 'busy' }, 503);
  }

  const m = pathname.match(/^\/api\/room\/(\d{4})(\/ws)?$/);
  if (m && request.method === 'GET') {
    const stub = stubFor(rooms, m[1]);
    if (m[2]) return stub.fetch(request);
    return json({ exists: await stub.exists() });
  }
  return json({ error: 'not found' }, 404);
}
