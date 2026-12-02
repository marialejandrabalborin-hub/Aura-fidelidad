# Aura Beauty · Tarjeta de fidelidad digital (PWA)

Tarjeta de sellos que cada clienta ancla en la pantalla de su celular, como una app.

- **10 sellos**: el **décimo servicio tiene 50% OFF**.
- **QR impreso en el local**: la clienta lo escanea con la cámara → crea su tarjeta.
- **En cada visita**: toca **“Escanear QR y sumar sello”** dentro de la app, elige el servicio y **la esteticista pone el PIN** (así nadie se suma sellos desde su casa con una foto del QR).
- **Recordatorio automático por notificación** a quien no vino en la última semana:
  *“¡Te extrañamos, Malena! 💖 Te faltan 4 sellos para tu 50% OFF”* / *“¡Ya casi llegás al 50% OFF!”* / *“¡Te falta 1 solo sello!”*
- **Panel del local** (`/admin`): lista de clientas, sellos, últimas visitas, botón para imprimir el cartel con el QR y para mandar avisos a mano.
- Botón de **WhatsApp** para agendar turno, y botón para anclar la tarjeta en la pantalla.

No usa librerías externas: solo hace falta **Node.js 18 o más nuevo**.

---

## 1. Probarla en tu compu

```bash
npm run claves     # crea el archivo .env con tus claves, PIN y código del QR
npm start          # abre en http://localhost:3000  (panel: http://localhost:3000/admin)
```

Abrí el archivo `.env` para ver tu **ADMIN_KEY** (clave del panel), tu **STAFF_PIN** (PIN de las chicas) y el **QR_CODE**.
Podés cambiar el PIN cuando quieras; si cambiás `QR_CODE` tenés que reimprimir el cartel.

> Las notificaciones y la cámara solo funcionan con **https** (o en localhost). Para usarla con clientas, publicala (paso 2).

## 2. Publicarla en internet (para que la usen las clientas)

Necesita un servidor que esté siempre prendido y que **guarde el archivo de clientas** (`data/clientas.json`). La opción más simple:

**Render.com** (o Railway, o cualquier hosting con Node):
1. Subí esta carpeta a un repositorio de GitHub (el `.env` NO se sube; ya está en `.gitignore`).
2. En Render: *New → Web Service* → elegí el repo. Build command: *(vacío)*. Start command: `npm start`.
3. En *Environment* cargá las mismas variables que tenés en tu `.env` (ADMIN_KEY, STAFF_PIN, QR_CODE, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT con tu mail).
4. **Importante:** agregá un *Disk* (disco persistente) montado en `/data` y poné la variable `DATA_FILE=/data/clientas.json`. Sin disco, los planes gratis borran los datos en cada reinicio.
5. Si querés, conectá un dominio propio (ej. `tarjeta.aurabeauty.com.ar`). Hacelo **antes** de imprimir el QR.

**Recordatorios semanales:** el servidor revisa cada hora a quién le toca el aviso. Si tu plan "duerme" el servidor cuando no hay visitas, creá una tarea gratis en **cron-job.org** que abra una vez por día:
`https://TU-DOMINIO/api/cron?key=TU_ADMIN_KEY`
(El servidor solo le escribe a cada clienta una vez por semana, aunque se llame todos los días.)

## 3. Imprimir el QR del local

Entrá a `https://TU-DOMINIO/admin` → **Imprimir cartel QR** (tamaño A5, fondo negro y rosa) o **Descargar solo el QR**.
El QR apunta a `https://TU-DOMINIO/?c=TU_QR_CODE`.

## Cómo la usa la clienta

1. Escanea el QR con la cámara → se abre la página.
2. **iPhone:** Safari → Compartir → *Agregar a inicio* → abre la app desde el ícono y ahí crea la tarjeta.
   **Android:** crea la tarjeta y toca *Anclar en mi pantalla*.
3. Toca **Activar recordatorios**.
4. En cada visita: **Escanear QR y sumar sello** → elige el servicio → la esteticista pone el PIN.
5. Con 9 sellos se desbloquea el **50% OFF del décimo servicio** → *Canjear en el local* (con PIN) → arranca una tarjeta nueva.

Si cambia de celu o borra la app: *Ya tengo tarjeta* → pone su número y la recupera.

## Bueno saber

- **iPhone**: las notificaciones funcionan desde **iOS 16.4** y solo si la tarjeta está agregada a la pantalla de inicio.
- Un sello por visita y por servicio: si una clienta se hace pestañas y cejas el mismo día, la esteticista puede cargar dos sellos (hay 1 minuto de espera entre uno y otro para evitar dobles toques; se cambia con `MINUTOS_ENTRE_SELLOS`).
- `DIAS_RECORDATORIO=7` define cada cuánto llega el aviso. Quien vino esa semana no recibe el “te extrañamos”.
- Para otro rubro/local: cambiá los datos de `NEGOCIO` al principio de `public/app.js`, el logo en `public/icons/` y los colores en `public/app.css` (`--pink`, `--bg`).

## Archivos

```
server.js              servidor + API + recordatorios semanales
lib/webpush.js         envío de notificaciones (estándar Web Push, sin librerías)
scripts/generar-claves.js
public/index.html      la tarjeta (PWA)
public/app.js · app.css
public/sw.js           funciona sin internet + recibe notificaciones
public/admin.html      panel del local + cartel QR
public/manifest.webmanifest · icons/
```
