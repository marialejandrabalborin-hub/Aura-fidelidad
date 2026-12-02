// Genera las claves VAPID y un archivo .env listo para usar.
// Uso: npm run claves
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { generateVAPIDKeys } = require('../lib/webpush');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath) && fs.readFileSync(envPath, 'utf8').includes('VAPID_PRIVATE_KEY=') && !process.argv.includes('--forzar')) {
  console.log('Ya existe un .env con claves VAPID. Si las cambiás, las clientas tienen que volver a activar los avisos.');
  console.log('Para regenerar igual: node scripts/generar-claves.js --forzar');
  process.exit(0);
}
const k = generateVAPIDKeys();
const env = `# Aura Beauty · configuración (NO compartir este archivo)
PORT=3000
ADMIN_KEY=${crypto.randomBytes(9).toString('base64url')}
STAFF_PIN=${String(crypto.randomInt(1000, 9999))}
QR_CODE=AURA-${crypto.randomBytes(4).toString('hex').toUpperCase()}
TOTAL_SELLOS=10
MINUTOS_ENTRE_SELLOS=1
DIAS_RECORDATORIO=7
VAPID_SUBJECT=mailto:tu-mail@gmail.com
VAPID_PUBLIC_KEY=${k.publicKey}
VAPID_PRIVATE_KEY=${k.privateKey}
`;
fs.writeFileSync(envPath, env);
console.log('✔ Archivo .env creado:\n');
console.log(env);
