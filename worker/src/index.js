import { DurableObject } from 'cloudflare:workers';
import { Engine, GameError } from '../../shared/engine.js';
import { route } from '../../shared/router.js';

const MAX_MSG = 4096;

/** غرفة وحدة لكل لعبة. السيرفر هو المرجع الوحيد للأدوار. */
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.engine = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const state = await ctx.storage.get('state');
      if (!state) return;
      this.engine = new Engine(state);
      const here = this.onlineIds();
      const now = Date.now();
      for (const p of state.players) this.engine.setOnline(p.id, here.has(p.id), now);
    });
  }

  onlineIds(except) {
    const ids = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) ids.add(pid);
    }
    return ids;
  }

  async save() {
    await this.ctx.storage.put('state', this.engine.s);
    await this.ctx.storage.setAlarm(this.engine.nextWake(Date.now()));
  }

  broadcast() {
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const pid = ws.deserializeAttachment()?.pid;
      if (!pid) continue;
      const view = this.engine.viewFor(pid, now);
      try {
        if (view && this.engine.byId(pid).token) ws.send(JSON.stringify(view));
        else {
          ws.serializeAttachment({});
          ws.send(JSON.stringify({ t: 'gone' }));
          ws.close(4001, 'gone');
        }
      } catch { /* الاتصال مسكّر */ }
    }
  }

  /** يحجز الغرفة. يرجع false لو الرقم مستخدم. */
  async create(opts) {
    const now = Date.now();
    if (this.engine && !this.engine.expired(now)) return false;
    this.engine = new Engine(Engine.create({ ...opts, now }));
    await this.save();
    return true;
  }

  async exists() { return !!this.engine && !this.engine.expired(Date.now()); }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({});
    if (!this.engine) {
      server.send(JSON.stringify({ t: 'no_room' }));
      server.close(4004, 'no room');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG || !this.engine) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const now = Date.now();
    const { pid } = ws.deserializeAttachment() || {};
    let ticked = false;
    try {
      if (!pid) {
        if (m.t === 'hello') {
          const p = this.engine.byToken(typeof m.token === 'string' ? m.token : null);
          if (!p) { ws.send(JSON.stringify({ t: 'need_join', phase: this.engine.s.phase })); return; }
          ws.serializeAttachment({ pid: p.id });
          this.engine.setOnline(p.id, true, now);
        } else if (m.t === 'join') {
          const p = this.engine.join(m.name, now);
          ws.serializeAttachment({ pid: p.id });
          ws.send(JSON.stringify({ t: 'joined', token: p.token }));
        } else return;
      } else {
        // لو المنبه تأخر، لا نقبل اختيار بعد انتهاء الوقت
        ticked = this.engine.tick(now);
        this.engine.handle(pid, m, now);
      }
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
      ws.send(JSON.stringify({ t: 'err', msg: e.message }));
      if (!ticked) return; // الطلب مرفوض، بس اللي تحرك قبله لازم يوصل للكل
    }
    await this.save();
    this.broadcast();
  }

  async drop(ws) {
    const { pid } = ws.deserializeAttachment() || {};
    if (!pid || !this.engine) return;
    if (this.onlineIds(ws).has(pid)) return; // عنده تبويب ثاني مفتوح
    if (this.engine.setOnline(pid, false, Date.now())) {
      await this.save();
      this.broadcast();
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code >= 3000 ? code : 1000); } catch { /* مسكّر */ }
    await this.drop(ws);
  }

  async webSocketError(ws) { await this.drop(ws); }

  async alarm() {
    if (!this.engine) return;
    const now = Date.now();
    if (this.engine.expired(now)) {
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(JSON.stringify({ t: 'no_room' })); ws.close(4004, 'expired'); } catch { /* مسكّر */ }
      }
      this.engine = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    const changed = this.engine.tick(now);
    await this.save();
    if (changed) this.broadcast();
  }
}

export default {
  fetch: (request, env) => route(request, env.ROOMS),
};
