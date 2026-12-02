// Aura Beauty · Tarjeta de fidelidad — lógica de la PWA
'use strict';

const NEGOCIO = {
  nombre: 'Aura Beauty',
  whatsapp: '5493815618414', // 381 5618414 en formato internacional
  instagram: 'aura.beauty777_',
  direccion: 'San Martín 205 · S. M. de Tucumán',
  servicios: ['Pestañas', 'Lifting', 'Cejas', 'Uñas manos', 'Uñas pies', 'Otro'],
};

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const store = {
  get card() { try { return JSON.parse(localStorage.getItem('aura_card')); } catch { return null; } },
  set card(v) { try { v ? localStorage.setItem('aura_card', JSON.stringify(v)) : localStorage.removeItem('aura_card'); } catch {} },
};
const params = new URLSearchParams(location.search);
const qrCodeFromUrl = params.get('c'); // viene del QR del local escaneado con la cámara del celu
let config = { total: 10, vapidPublicKey: null };
let deferredInstall = null;
let screen = 'card'; // 'card' | 'recover'

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.6-.1 1.2z"/></svg>',
  install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14"/></svg>',
};

// ---------------- API ----------------
async function api(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'No hay conexión. Probá de nuevo');
  return data;
}

// ---------------- Render ----------------
function render() {
  const card = store.card;
  if (!card) return screen === 'recover' ? renderRecover() : renderWelcome();
  renderCard(card);
}

function brand(small) {
  return `<header class="brand ${small ? 'small' : ''}">
    <img src="/icons/logo.png" alt="Aura Beauty">
    ${small ? '' : '<h1 class="neon-title">Tarjeta de fidelidad</h1><div class="flourish">Gracias por elegirnos</div>'}
  </header>`;
}

function iosInstallTip() {
  if (!isIOS || isStandalone) return '';
  return `<section class="panel ios-tip">
    <div class="ic">📲</div>
    <div><h3>Anclala en tu pantalla</h3>
    <p class="muted" style="margin:0">En Safari tocá <b>Compartir</b> <span aria-hidden="true">⬆︎</span> y después <b>“Agregar a inicio”</b>. Abrí Aura Beauty desde el ícono nuevo y creá tu tarjeta ahí (así te llegan los avisos).</p></div>
  </section>`;
}

function renderWelcome() {
  app.innerHTML = `
    ${brand()}
    ${iosInstallTip()}
    <section class="panel">
      <h3>Creá tu tarjeta</h3>
      <p class="muted" style="margin:0 0 4px">Sumá un sello en cada servicio. <b style="color:#fff">Al décimo, 50% OFF</b> 💖</p>
      <form id="reg-form">
        <label class="label" for="name">Tu nombre</label>
        <input id="name" autocomplete="given-name" placeholder="Ej: Malena" required>
        <label class="label" for="phone">Tu celular</label>
        <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="381 555 1234" required>
        <p class="error" id="reg-error"></p>
        <button class="btn">Crear mi tarjeta ✨</button>
      </form>
    </section>
    <p class="center"><button class="link" id="go-recover">Ya tengo tarjeta</button></p>
    ${footer()}`;
  $('#reg-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true;
    try {
      const { card, recovered } = await api('/api/register', { name: $('#name').value, phone: $('#phone').value });
      store.card = card;
      toast(recovered ? `¡Hola de nuevo, ${card.name}! Recuperamos tu tarjeta 💕` : '¡Tarjeta creada! 🎉');
      render();
      if (qrCodeFromUrl) setTimeout(() => askPin({ mode: 'stamp', code: qrCodeFromUrl }), 500);
    } catch (err) { $('#reg-error').textContent = err.message; btn.disabled = false; }
  };
  $('#go-recover').onclick = () => { screen = 'recover'; render(); };
}

function renderRecover() {
  app.innerHTML = `${brand(true)}
    <section class="panel">
      <h3>Recuperar mi tarjeta</h3>
      <form id="rec-form">
        <label class="label" for="phone">Celular con el que te registraste</label>
        <input id="phone" type="tel" inputmode="tel" placeholder="381 555 1234" required>
        <p class="error" id="rec-error"></p>
        <button class="btn">Buscar mi tarjeta</button>
      </form>
    </section>
    <p class="center"><button class="link" id="back">Volver</button></p>`;
  $('#rec-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const { card } = await api('/api/recover', { phone: $('#phone').value });
      store.card = card; screen = 'card'; toast(`¡Hola ${card.name}! 💕`); render();
    } catch (err) { $('#rec-error').textContent = err.message; }
  };
  $('#back').onclick = () => { screen = 'card'; render(); };
}

function renderCard(card, popIndex = -1) {
  const total = card.total || config.total;
  const left = total - 1 - card.stamps; // sellos que faltan para el servicio con 50% OFF
  const done = left <= 0; // el décimo servicio es el del descuento
  const stamps = Array.from({ length: total }, (_, i) => {
    const on = i < card.stamps || (done && i === total - 1);
    const prize = i === total - 1;
    const next = i === card.stamps && !done;
    const cls = ['stamp', on && 'on', prize && 'prize', next && !prize && 'next', i === popIndex && 'pop'].filter(Boolean).join(' ');
    const inner = prize ? `<span><b>50%</b>OFF</span>` : on ? ICON.check : i + 1;
    return `<div class="${cls}" aria-label="Sello ${i + 1}${on ? ' sumado' : ''}">${inner}</div>`;
  }).join('');

  let msg;
  if (done) msg = '';
  else if (card.stamps === 0) msg = `Tu primer sello te espera ✨`;
  else if (left === 1) msg = `¡Te falta <em>1 solo sello</em> para tu 50% OFF! 😍`;
  else if (left <= 3) msg = `¡Ya casi! Te faltan <em>${left} sellos</em> 💕`;
  else msg = `Te faltan <em>${left} sellos</em> para tu 50% OFF`;

  const pushOn = localStorage.getItem('aura_push') === '1';
  const canPush = 'serviceWorker' in navigator && 'PushManager' in window && config.vapidPublicKey;

  app.innerHTML = `
    ${brand(true)}
    <section class="card" aria-label="Tu tarjeta de sellos">
      <div class="card-top">
        <div><div class="who">Clienta</div><div class="name script">${esc(card.name)}</div></div>
        <div class="count"><div class="lbl">Sellos</div><div class="num">${Math.min(card.stamps + (done ? 1 : 0), total)}<small> / ${total}</small></div></div>
      </div>
      <p class="promo">Completá todos los sellos y obtené un 50% de descuento en tu décimo servicio</p>
      <div class="stamps">${stamps}</div>
      ${done ? `<div class="unlocked"><div class="big">¡50% OFF!</div><p style="margin:6px 0 12px">Tu décimo servicio tiene 50% de descuento 🎉 Mostrá esta pantalla en tu próximo turno.</p><button class="btn" id="redeem">Canjear en el local</button></div>`
        : `<p class="progress-msg">${msg}</p><div class="bar"><i style="width:${(card.stamps / total) * 100}%"></i></div>`}
    </section>

    <div class="stack">
      ${done ? '' : `<button class="btn" id="scan">${ICON.scan} Escanear QR y sumar sello</button>`}
      ${canPush && !pushOn ? `<button class="btn ghost" id="push">${ICON.bell} Activar recordatorios</button>` : ''}
      ${!canPush && isIOS && !isStandalone ? iosInstallTip() : ''}
      ${deferredInstall ? `<button class="btn ghost" id="install">${ICON.install} Anclar en mi pantalla</button>` : ''}
      <a class="btn dark" href="https://wa.me/${NEGOCIO.whatsapp}?text=${encodeURIComponent(`¡Hola Aura! Soy ${card.name}, quiero agendar un turno 💖`)}" target="_blank" rel="noopener">${ICON.wa} Agendar mi próximo turno</a>
    </div>

    ${card.history?.length ? `<section class="panel" style="margin-top:16px"><h3>Mis visitas</h3><ul class="history">${
      card.history.slice().reverse().slice(0, 8).map((h) => `<li><b>${h.type === 'canje' ? '🎁 Canje 50% OFF' : '💗 ' + esc(h.service || 'Servicio')}</b><span>${fmtDate(h.t)}</span></li>`).join('')
    }</ul></section>` : ''}
    ${card.completed ? `<p class="center muted tiny">Tarjetas completadas: ${card.completed} 🏆</p>` : ''}
    ${footer()}`;

  $('#scan') && ($('#scan').onclick = openScanner);
  $('#push') && ($('#push').onclick = enablePush);
  $('#install') && ($('#install').onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); });
  $('#redeem') && ($('#redeem').onclick = () => askPin({ mode: 'redeem' }));
}

function footer() {
  return `<footer class="footer">📍 ${NEGOCIO.direccion}<br>
    <a href="https://instagram.com/${NEGOCIO.instagram}" target="_blank" rel="noopener">@${NEGOCIO.instagram}</a> ·
    <a href="https://wa.me/${NEGOCIO.whatsapp}" target="_blank" rel="noopener">381 5618414</a></footer>`;
}

// ---------------- Escáner QR ----------------
let stream = null, scanning = false, jsQRLoaded = null;

function extractCode(text) {
  try { const u = new URL(text); return u.searchParams.get('c'); } catch { return text.trim(); }
}

async function openScanner() {
  const dlg = $('#scanner');
  dlg.showModal();
  $('#scan-status').textContent = 'Apuntá la cámara al QR impreso en Aura Beauty';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = $('#video');
    video.srcObject = stream;
    await video.play();
    scanning = true;
    scanLoop(video);
  } catch {
    $('#scan-status').textContent = 'No pudimos abrir la cámara. Dale permiso en la configuración o ingresá el código abajo.';
    $('.manual').open = true;
  }
}

function closeScanner() {
  scanning = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('#scanner').open && $('#scanner').close();
}

async function scanLoop(video) {
  let detector = null;
  if ('BarcodeDetector' in window) {
    try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
  }
  if (!detector) {
    jsQRLoaded ||= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
      s.onload = ok; s.onerror = fail; document.head.appendChild(s);
    });
    try { await jsQRLoaded; } catch { $('#scan-status').textContent = 'Sin conexión para leer el QR. Ingresá el código abajo.'; return; }
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const tick = async () => {
    if (!scanning) return;
    if (video.readyState >= 2) {
      let value = null;
      if (detector) {
        const codes = await detector.detect(video).catch(() => []);
        value = codes[0]?.rawValue;
      } else {
        const w = 480, h = Math.round((video.videoHeight / video.videoWidth) * 480) || 480;
        canvas.width = w; canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        value = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data;
      }
      if (value) {
        navigator.vibrate?.(60);
        closeScanner();
        return askPin({ mode: 'stamp', code: extractCode(value) });
      }
    }
    setTimeout(() => requestAnimationFrame(tick), 120);
  };
  tick();
}

$('#manual-form').onsubmit = (e) => {
  e.preventDefault();
  const code = $('#manual-code').value.trim();
  if (!code) return;
  closeScanner();
  askPin({ mode: 'stamp', code });
};

// ---------------- PIN del local ----------------
let pinCtx = null;
function askPin(ctx) {
  pinCtx = ctx;
  const stamp = ctx.mode === 'stamp';
  $('#pin-title').textContent = stamp ? 'Sumar sello 💗' : 'Canjear 50% OFF 🎁';
  $('#service-wrap').hidden = false;
  $('#pin-submit').textContent = stamp ? 'Sumar mi sello' : 'Confirmar canje';
  $('#pin-error').textContent = '';
  $('#pin').value = '';
  $('#service-chips').innerHTML = NEGOCIO.servicios.map((s) => `<button type="button" class="chip" aria-pressed="false">${s}</button>`).join('');
  $('#service-chips').onclick = (e) => {
    const chip = e.target.closest('.chip'); if (!chip) return;
    $('#service-chips').querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', c === chip));
  };
  $('#pin-dialog').showModal();
}

$('#pin-form').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#pin-submit'); btn.disabled = true;
  const card = store.card;
  try {
    const service = $('#service-chips [aria-pressed="true"]')?.textContent || '';
    const before = card.stamps;
    const { card: updated } = pinCtx.mode === 'stamp'
      ? await api('/api/stamp', { id: card.id, code: pinCtx.code, pin: $('#pin').value, service })
      : await api('/api/redeem', { id: card.id, pin: $('#pin').value, service });
    store.card = updated;
    $('#pin-dialog').close();
    if (pinCtx.mode === 'stamp') {
      renderCard(updated, before);
      const left = updated.total - 1 - updated.stamps;
      if (left <= 0) { confetti(); toast('¡Desbloqueaste tu 50% OFF para el décimo servicio! 🎉'); }
      else { confetti(40); toast(`¡Sello sumado! ${left === 1 ? 'Te falta 1 para el 50% OFF 😍' : `Te faltan ${left} para el 50% OFF`}`); }
    } else { render(); confetti(); toast('¡Disfrutá tu 50% OFF! Arrancamos una tarjeta nueva 💖'); }
  } catch (err) {
    $('#pin-error').textContent = err.message;
  } finally { btn.disabled = false; }
};

document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => { closeScanner(); $('#pin-dialog').open && $('#pin-dialog').close(); }));
$('#scanner').addEventListener('close', closeScanner);

// ---------------- Notificaciones ----------------
async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Activalas desde la configuración del celu para recibir avisos');
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: urlB64ToUint8(config.vapidPublicKey),
    });
    await api('/api/subscribe', { id: store.card.id, subscription: sub.toJSON() });
    localStorage.setItem('aura_push', '1');
    toast('¡Listo! Te avisamos cuando te extrañemos 💕');
    render();
  } catch (err) {
    toast(isIOS && !isStandalone ? 'En iPhone primero agregá la app a tu inicio' : 'No se pudieron activar: ' + err.message);
  }
}

// Si ya tenía permiso, re-sincroniza la suscripción (por si el servidor la perdió)
async function resyncPush() {
  if (!store.card || !config.vapidPublicKey || !('serviceWorker' in navigator) || Notification?.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { api('/api/subscribe', { id: store.card.id, subscription: sub.toJSON() }).catch(() => {}); localStorage.setItem('aura_push', '1'); }
}

function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// ---------------- Utilidades ----------------
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtDate(t) { return new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }); }
let toastTimer;
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
function confetti(n = 140) {
  const c = $('#confetti'), ctx = c.getContext('2d');
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; ctx.scale(devicePixelRatio, devicePixelRatio);
  const colors = ['#ff2e9a', '#ff6fbf', '#f9a9d0', '#ffffff', '#ffd1e7'];
  const parts = Array.from({ length: n }, () => ({
    x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 12, vy: Math.random() * -12 - 3,
    s: Math.random() * 7 + 4, r: Math.random() * 6, c: colors[(Math.random() * colors.length) | 0],
  }));
  let f = 0;
  (function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach((p) => { p.vy += .35; p.x += p.vx; p.y += p.vy; p.r += .1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
    if (++f < 110) requestAnimationFrame(draw); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })();
}

// ---------------- Inicio ----------------
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; if (store.card) render(); });

(async function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
  try { config = await api('/api/config'); } catch {}
  const card = store.card;
  if (card) {
    try { const { card: fresh } = await api('/api/card', { id: card.id }); store.card = fresh; } catch (e) {
      if (/no encontrada/i.test(e.message)) { /* conservar la local si el servidor no responde */ }
    }
    render();
    resyncPush();
    // Escaneó el QR con la cámara del celu y ya tenía tarjeta → sumar sello directo
    if (qrCodeFromUrl) askPin({ mode: 'stamp', code: qrCodeFromUrl });
  } else render();
  if (qrCodeFromUrl) history.replaceState(null, '', '/');
})();
