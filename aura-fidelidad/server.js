// Aura Beauty · Tarjeta de fidelidad (PWA)
// Servidor Node.js sin dependencias externas. Ejecutar: node server.js
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sendNotification } = require('./lib/webpush');

// ---------- Configuración (variables de entorno o archivo .env) ----------
loadDotEnv(path.join(__dirname, '.env'));
const CFG = {
  port: Number(process.env.PORT || 3000),
  adminKey: process.env.ADMIN_KEY || 'cambiar-esta-clave',
  qrCode: process.env.QR_CODE || 'AURA2026', // código secreto impreso en el QR del local
  staffPin: process.env.STAFF_PIN || '1234', // PIN que ingresa la esteticista al sumar sello
  totalStamps: Number(process.env.TOTAL_SELLOS || 10),
  cooldownMinutes: Number(process.env.MINUTOS_ENTRE_SELLOS ?? 1), // evita doble toque; con PIN la esteticista controla
  reminderDays: Number(process.env.DIAS_RECORDATORIO || 7),
  dataFile: process.env.DATA_FILE || path.join(__dirname, 'data', 'clientas.json'),
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:aura.beauty@example.com',
  },
};
const pushEnabled = Boolean(CFG.vapid.publicKey && CFG.vapid.privateKey);

// ---------- Base de datos (archivo JSON) ----------
fs.mkdirSync(path.dirname(CFG.dataFile), { recursive: true });
let db = { clients: {} };
try { db = JSON.parse(fs.readFileSync(CFG.dataFile, 'utf8')); } catch { /* primera vez */ }
db.clients ||= {};
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = CFG.dataFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, CFG.dataFile);
  }, 200);
}

const normPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const safeEq = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};
function publicCard(c) {
  return {
    id: c.id, name: c.name, phone: c.phone, stamps: c.stamps, total: CFG.totalStamps,
    completed: c.completed || 0, lastVisit: c.lastVisit || null, history: (c.history || []).slice(-15),
  };
}

// ---------- API ----------
const routes = {
  'GET /api/config': () => ({
    total: CFG.totalStamps, vapidPublicKey: pushEnabled ? CFG.vapid.publicKey : null,
  }),

  'POST /api/register': (b) => {
    const name = String(b.name || '').trim().slice(0, 40);
    const phone = normPhone(b.phone);
    if (!name) throw httpErr(400, 'Escribí tu nombre');
    if (phone.length < 8) throw httpErr(400, 'Escribí tu número de celular');
    const existing = Object.values(db.clients).find((c) => c.phone === phone);
    if (existing) return { card: publicCard(existing), recovered: true };
    const id = crypto.randomUUID();
    db.clients[id] = { id, name, phone, stamps: 0, completed: 0, createdAt: Date.now(), history: [] };
    save();
    return { card: publicCard(db.clients[id]) };
  },

  'POST /api/recover': (b) => {
    const phone = normPhone(b.phone);
    const c = Object.values(db.clients).find((x) => x.phone === phone);
    if (!c) throw httpErr(404, 'No encontramos una tarjeta con ese número');
    return { card: publicCard(c) };
  },

  'POST /api/card': (b) => {
    const c = db.clients[b.id];
    if (!c) throw httpErr(404, 'Tarjeta no encontrada');
    return { card: publicCard(c) };
  },

  'POST /api/stamp': (b) => {
    const c = db.clients[b.id];
    if (!c) throw httpErr(404, 'Tarjeta no encontrada');
    if (!safeEq(String(b.code || '').trim().toUpperCase(), CFG.qrCode.toUpperCase()))
      throw httpErr(400, 'Ese QR no es el de Aura Beauty');
    if (!safeEq(String(b.pin || ''), CFG.staffPin)) throw httpErr(403, 'PIN incorrecto');
    if (c.stamps >= CFG.totalStamps - 1)
      throw httpErr(409, '¡Este servicio tiene 50% OFF! Tocá "Canjear en el local"');
    const wait = c.lastVisit ? c.lastVisit + CFG.cooldownMinutes * 60e3 - Date.now() : 0;
    if (wait > 0) throw httpErr(429, `Ya sumaste un sello hace poco. Probá en ${Math.ceil(wait / 60000)} min`);
    c.stamps += 1;
    c.lastVisit = Date.now();
    c.history = [...(c.history || []), { t: c.lastVisit, type: 'sello', service: String(b.service || '').slice(0, 40) }];
    save();
    return { card: publicCard(c) };
  },

  'POST /api/redeem': (b) => {
    const c = db.clients[b.id];
    if (!c) throw httpErr(404, 'Tarjeta no encontrada');
    if (!safeEq(String(b.pin || ''), CFG.staffPin)) throw httpErr(403, 'PIN incorrecto');
    if (c.stamps < CFG.totalStamps - 1) throw httpErr(409, 'Todavía no llegaste al décimo servicio');
    c.stamps = 0; // el décimo servicio (con 50% OFF) cierra la tarjeta y empieza una nueva
    c.completed = (c.completed || 0) + 1;
    c.lastVisit = Date.now();
    c.history = [...(c.history || []), { t: c.lastVisit, type: 'canje', service: String(b.service || '').slice(0, 40) }];
    save();
    return { card: publicCard(c) };
  },

  'POST /api/subscribe': (b) => {
    const c = db.clients[b.id];
    if (!c) throw httpErr(404, 'Tarjeta no encontrada');
    if (!b.subscription?.endpoint || !b.subscription?.keys?.p256dh) throw httpErr(400, 'Suscripción inválida');
    c.subscriptions = (c.subscriptions || []).filter((s) => s.endpoint !== b.subscription.endpoint);
    c.subscriptions.push(b.subscription);
    save();
    return { ok: true };
  },

  // --- Panel del local (requiere ADMIN_KEY) ---
  'POST /api/admin/clients': (b) => {
    requireAdmin(b);
    return {
      qrCode: CFG.qrCode, pushEnabled,
      clients: Object.values(db.clients)
        .map((c) => ({ ...publicCard(c), push: (c.subscriptions || []).length > 0, lastNotified: c.lastNotified || null }))
        .sort((a, b) => (b.lastVisit || 0) - (a.lastVisit || 0)),
    };
  },
  'POST /api/admin/remind-now': async (b) => {
    requireAdmin(b);
    return runReminders({ force: true, onlyId: b.clientId });
  },
};

// Cron externo (ej. cron-job.org) para servidores que se "duermen": GET /api/cron?key=ADMIN_KEY
async function cronRoute(url) {
  if (!safeEq(url.searchParams.get('key') || '', CFG.adminKey)) throw httpErr(403, 'Clave incorrecta');
  return runReminders({});
}

function requireAdmin(b) {
  if (!safeEq(String(b.key || ''), CFG.adminKey)) throw httpErr(403, 'Clave de administración incorrecta');
}
function httpErr(status, message) { return Object.assign(new Error(message), { status }); }

// ---------- Recordatorios semanales ----------
function reminderText(c) {
  const left = CFG.totalStamps - 1 - c.stamps; // sellos que faltan para el servicio con 50% OFF
  const name = c.name.split(' ')[0];
  if (left <= 0) return { title: `¡${name}, tu 50% OFF te espera! 🎁`, body: 'Tu décimo servicio tiene 50% OFF. ¡Agendá tu turno y aprovechalo! 💖' };
  if (left === 1) return { title: `¡Te falta 1 solo sello, ${name}! 😍`, body: 'Una visita más y tu décimo servicio sale con 50% OFF. ¡Te esperamos!' };
  if (left <= 3) return { title: `¡Ya casi llegás al 50% OFF! 💕`, body: `${name}, te faltan solo ${left} sellos. Escribinos y reservá tu turno ✨` };
  return { title: `¡Te extrañamos, ${name}! 💖`, body: `Te faltan ${left} sellos para tu 50% OFF. ¿Agendamos tu próximo turno?` };
}

let reminding = false;
async function runReminders({ force = false, onlyId = null }) {
  if (!pushEnabled) return { sent: 0, note: 'Faltan las claves VAPID: las notificaciones están desactivadas' };
  if (reminding) return { sent: 0, note: 'Ya se están enviando' };
  reminding = true;
  const week = CFG.reminderDays * 86400e3;
  let sent = 0, failed = 0;
  try {
    for (const c of Object.values(db.clients)) {
      if (onlyId && c.id !== onlyId) continue;
      if (!c.subscriptions?.length) continue;
      const idle = Date.now() - (c.lastVisit || c.createdAt) >= week; // no vino en la última semana
      const notRecent = Date.now() - (c.lastNotified || 0) >= week; // no le escribimos esta semana
      if (!force && !(idle && notRecent)) continue;
      const msg = { ...reminderText(c), url: '/?desde=recordatorio' };
      for (const sub of [...c.subscriptions]) {
        try {
          const r = await sendNotification(sub, msg, CFG.vapid);
          if (r.ok) sent++;
          else { failed++; if (r.gone) c.subscriptions = c.subscriptions.filter((s) => s !== sub); }
        } catch (e) { failed++; console.error('push error', e.message); }
      }
      c.lastNotified = Date.now();
    }
    save();
  } finally { reminding = false; }
  console.log(`[recordatorios] enviados ${sent}, fallidos ${failed}`);
  return { sent, failed };
}
// Revisa cada hora (si el servidor está siempre encendido, esto alcanza).
setInterval(() => runReminders({}).catch(console.error), 3600e3);

// ---------- Servidor HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
const PUBLIC = path.join(__dirname, 'public');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      let result;
      if (url.pathname === '/api/cron') result = await cronRoute(url);
      else {
        const handler = routes[`${req.method} ${url.pathname}`];
        if (!handler) throw httpErr(404, 'No existe');
        const body = req.method === 'POST' ? await readJson(req) : {};
        result = await handler(body);
      }
      return send(res, 200, JSON.stringify(result), 'application/json');
    }
    let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
    if (!file.startsWith(PUBLIC)) throw httpErr(403, 'Prohibido');
    if (url.pathname === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = url.pathname === '/admin' ? path.join(PUBLIC, 'admin.html') : path.join(PUBLIC, 'index.html');
    }
    const ext = path.extname(file);
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (ext === '.png') headers['Cache-Control'] = 'public, max-age=604800';
    else headers['Cache-Control'] = 'no-cache';
    if (path.basename(file) === 'sw.js') headers['Service-Worker-Allowed'] = '/';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    send(res, e.status || 500, JSON.stringify({ error: e.status ? e.message : 'Error del servidor' }), 'application/json');
    if (!e.status) console.error(e);
  }
});

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(httpErr(400, 'JSON inválido')); } });
  });
}
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

server.listen(CFG.port, () => {
  console.log(`Aura Beauty · tarjeta de fidelidad en http://localhost:${CFG.port}`);
  console.log(`Panel del local: http://localhost:${CFG.port}/admin`);
  if (!pushEnabled) console.log('⚠  Sin claves VAPID: corré "npm run claves" para activar las notificaciones.');
  if (CFG.adminKey === 'cambiar-esta-clave') console.log('⚠  Cambiá ADMIN_KEY, STAFF_PIN y QR_CODE en el archivo .env');
});
