# CeroMerma

Plataforma web de demostración para aprovechar excedentes de panaderías y cafeterías de Lima. Implementa los 22 requisitos funcionales y las nueve reglas del informe, con datos ficticios y operaciones comerciales simuladas.

## Abrir en este equipo

Desde esta carpeta:

```bash
./iniciar.sh
```

Abre **http://localhost:5173**. El script encuentra Node.js en el entorno de Codex, inicia PostgreSQL local, aplica la migración, carga las cuentas de prueba solo si la base está vacía y levanta la API y Vite. `Ctrl+C` detiene los procesos. Los datos permanecen en `.local/`, excluidos de Git. Si ya está ejecutándose, usa la instancia existente.

**No necesitas configurar PostgreSQL, Docker ni un secreto manual para esta demostración.** El iniciador genera credenciales locales aleatorias con permisos de archivo `0600`. La API utiliza un rol de PostgreSQL sin privilegios de superusuario ni permiso de alterar el historial de auditoría.

## Cuentas ficticias

Contraseña de todas: **`DemoCero2026!`**.

| Rol | Correo | Local |
| --- | --- | --- |
| Consumidor | cliente@ceromerma.test | — |
| Administrador | admin@ceromerma.test | — |
| Establecimiento | miraflores@ceromerma.test | Miga & Masa |
| Establecimiento | barranco@ceromerma.test | Café de la Esquina |
| Establecimiento | surco@ceromerma.test | Horno de Barrio |
| Establecimiento | sanborja@ceromerma.test | Dulce Pausa |
| Establecimiento | magdalena@ceromerma.test | La Buena Miga |

El modal «Ingresar» ofrece acceso directo a los tres roles de prueba. El registro público solo permite consumidor o establecimiento; las cuentas administrativas no se crean desde el navegador.

## Instalación en otro equipo

Requisitos: Node.js **22.12 o superior**, npm o pnpm, sistema compatible con `embedded-postgres`. La descarga inicial necesita conexión a Internet. Para instalaciones reproducibles, usa el archivo `pnpm-lock.yaml`:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

También funcionan los scripts con npm:

```bash
npm install
npm run dev
```

El modo portátil inicia PostgreSQL 18 en `127.0.0.1:54329`, API en `127.0.0.1:3001` y frontend en `127.0.0.1:5173`. Si esos puertos están ocupados, detén otra instancia del proyecto. No ejecutes PostgreSQL portátil como root. En un sistema no compatible, conecta una instalación normal de PostgreSQL.

### Usar PostgreSQL externo o Docker

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copia el valor generado en `JWT_SECRET` dentro de `.env`, configura `DATABASE_URL` y conserva `CLIENT_ORIGIN=http://localhost:5173`. No guardes `.env` en Git.

Para Docker, define una contraseña en tu entorno y levanta el servicio:

```bash
export POSTGRES_PASSWORD='elige-una-clave-local-larga'
docker compose up -d db
```

Configura en `.env` la URL `postgresql://ceromerma:TU_PASSWORD@127.0.0.1:5432/ceromerma` y ejecuta:

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

El iniciador también aplica migración y semillas automáticamente; los comandos separados permiten revisar cada paso. Las semillas no se vuelven a insertar cuando existen usuarios. `schema.sql` corresponde a la versión inicial. Para una instalación manual sobre una base vacía deben aplicarse después los archivos de `db/migrations/` en orden numérico y finalmente `seeds.sql`; se recomienda el migrador para registrar las versiones y sus checksums. Las fechas de los paquetes se calculan al sembrar y vencen doce horas después.

Si las ofertas de prueba ya vencieron, con PostgreSQL activo:

```bash
npm run demo:renovar
```

Crea cuatro ofertas nuevas por cada uno de los cinco locales semilla verificados, con ocho horas de vigencia. Conserva reservas e historial; no altera horarios de reservas existentes. Ejecuta este comando solo para preparar una nueva demostración.

## Recorrido de demostración

1. Entra como consumidor, filtra distrito/categoría y abre un paquete.
2. Reserva una o más unidades. «Mis reservas» muestra código alfanumérico de ocho caracteres, QR y cuenta regresiva. El código se utiliza sin guiones; el ejemplo `CM-8A9F2B` de la consigna tiene nueve caracteres y se normalizó a ocho letras/números, coherente con `VARCHAR(8)`.
3. Guarda el código, cierra sesión y entra como el local correspondiente.
4. Ingresa el código en «Confirmar entrega». El servidor comprueba local, horario y uso único; registra una venta y su comisión simulada.
5. Entra como administrador para comparar ventas brutas de comercios con comisiones, membresías y visibilidad de CeroMerma.
6. Para validar aprobaciones, registra un local ficticio nuevo. Permanecerá pendiente hasta la aprobación administrativa.
7. Guarda un local como favorito antes de publicar un nuevo paquete desde ese local para comprobar las alertas internas persistentes.

Premium habilita 30 días de prueba y acceso anticipado de 15 minutos únicamente en paquetes que lo habiliten. Destacar un local habilita siete días con etiqueta visible. Ambos registran importes simulados y bloquean activaciones duplicadas durante su vigencia.

## Estructura

```text
ceromerma/
├── db/
│   ├── schema.sql                # Migración 001: tablas, restricciones, índices y triggers
│   └── seeds.sql                 # 7 usuarios, 5 locales y 20 paquetes ficticios
├── src/
│   ├── client/
│   │   ├── main.jsx              # Inicio React y límite de errores
│   │   ├── App.jsx               # Sesión, navegación por rol y aviso de privacidad
│   │   ├── api.js                # Cliente HTTP y formatos de soles/hora de Lima
│   │   ├── styles.css            # Tailwind y diseño adaptable desde 360 px
│   │   ├── components/
│   │   │   ├── ui.jsx            # Modal accesible, tarjetas y estados
│   │   │   ├── AuthModal.jsx      # Acceso y registro
│   │   │   ├── PackageDetail.jsx # Reserva y reporte de calidad
│   │   │   └── PackageForm.jsx   # Publicación y edición
│   │   └── pages/
│   │       ├── Catalog.jsx       # Catálogo y favoritos
│   │       ├── Consumer.jsx      # Historial, QR, cancelación, alertas y Premium
│   │       ├── Local.jsx         # Publicaciones, canje, historial y perfil
│   │       └── Admin.jsx         # Aprobaciones, moderación, auditoría y tarifas
│   └── server/
│       ├── app.js                # Express, seguridad HTTP y rutas
│       ├── index.js              # Servidor y cierre de vencimientos cada 30 s
│       ├── config.js             # Configuración validada
│       ├── db.js                 # Pool y transacciones con actor de auditoría
│       ├── validation.js         # Esquemas Zod
│       ├── services.js           # Reserva, canje, cancelación e indicadores
│       ├── middleware/security.js# JWT, sesiones, roles, límites y errores
│       └── routes/
│           ├── auth.js
│           ├── catalog.js
│           ├── consumer.js
│           ├── local.js
│           └── admin.js
├── public/
│   ├── favicon.svg
│   └── images/                   # Fotografías descargadas, sin peticiones externas
├── scripts/
│   ├── dev.mjs                   # Arranque completo y preparación del rol de BD
│   ├── local-db.mjs              # PostgreSQL portátil persistente
│   ├── database.mjs              # Migración y carga semilla
│   ├── app-role.mjs              # Cuenta de BD independiente y permisos mínimos
│   ├── backup.mjs                # Respaldo consistente y recuperación en BD vacía
│   ├── renew-demo.mjs            # Nuevos paquetes ficticios sin borrar el historial
│   ├── check.mjs                 # Sintaxis y compilación
│   └── load-test.mjs             # Prueba aislada con 100 consumidores
├── tests/
│   └── integration.test.js       # API real contra PostgreSQL aislado
├── docs/
│   ├── ARQUITECTURA.md
│   ├── API.md
│   ├── TRAZABILIDAD.md
│   ├── VALIDACION.md
│   ├── evidencias/               # Resultados verificados de esta entrega
│   └── referencias/              # Word y especificación originales
├── .env.example
├── .gitignore
├── docker-compose.yml
├── iniciar.sh
├── index.html
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── vite.config.js
```

## Verificación

```bash
npm run check
npm test
npm run test:load
```

Las pruebas levantan una base temporal distinta de la demostración, en el puerto `54330`, y la eliminan al terminar. No modifican los datos de `54329`. Los resultados se escriben en `tests/artifacts/`, excluido de Git. Consulta los resultados de la entrega en `docs/evidencias/` y sus límites en `docs/VALIDACION.md`.

## Respaldo y recuperación

Con PostgreSQL activo:

```bash
npm run db:backup -- .local/respaldo.json
```

Usa una transacción de lectura consistente. Incluye usuarios con hashes, datos operativos y auditoría; no incluye sesiones ni secretos JWT. Protege el archivo como una copia de la base. Para recuperar, crea una base **vacía**, configura `DATABASE_URL` hacia ella con un usuario propietario y ejecuta:

```bash
npm run db:restore -- .local/respaldo.json
```

El recuperador rechaza una base que contenga tablas. Restaura datos, identidades, restricciones y triggers en una transacción, y mantiene la auditoría como solo adición. Nunca debe aplicarse para sobrescribir una base activa. Las sesiones deben iniciarse nuevamente. Verificación automática incluida en RNF08.

## Compilación y ejecución con frontend construido

```bash
npm run build
npm start
```

`npm start` necesita `DATABASE_URL`, `JWT_SECRET` y `CLIENT_ORIGIN` configurados. Express sirve `dist/` y la API desde `http://localhost:3001`. Si usas esa URL como frontend, configura `CLIENT_ORIGIN=http://localhost:3001`. El modo portátil de desarrollo sigue siendo el arranque recomendado para la exposición.

Para un despliegue real se requiere un proveedor y PostgreSQL persistente, HTTPS en un proxy inverso, `NODE_ENV=production`, `CLIENT_ORIGIN` con el dominio HTTPS exacto y un rol de BD de privilegios mínimos. No se ha contratado ni publicado un servicio externo. La aplicación escucha en loopback para poder usar un proxy local. La cookie es Secure en producción; HTTP solo funciona en desarrollo.

## Decisiones y límites

- Presupuesto de referencia: S/ 8 000 y 400 horas del MVP. Las cifras discrepantes del Word se documentan en `docs/ARQUITECTURA.md`; no representan dinero gastado ni horas reales medidas de esta implementación.
- Las funciones B de Premium, favoritos y visibilidad se incluyen aquí porque fueron solicitadas expresamente en la especificación posterior.
- No hay pasarela de pagos, reparto, IA, donaciones ni aplicación móvil nativa.
- Los controles implementados apoyan objetivos de calidad y seguridad. No implican certificación ISO 25010, ISO 27001, CMMI ni acreditan cumplimiento legal para operar con personas reales.
- No se realizaron entrevistas ni un estudio de usabilidad con diez participantes. La tasa de recojo del 90 % es una meta del informe, no un resultado comercial.
- Fotos referenciales de Unsplash: imágenes `photo-1509440159596-0249088772ff`, `photo-1555507036-ab1f4038808a`, `photo-1495474472287-4d71bcdd2085` y `photo-1484723091739-30a097e8f929`. Se almacenan localmente en `public/images/`.

## Novedades de la versión 1.1

Esta actualización conserva los datos existentes mediante la migración incremental `db/migrations/002_perfiles_cuenta_notificaciones.sql`. El iniciador aplica las migraciones pendientes y actualiza los permisos del rol de aplicación. No se debe modificar una migración ya aplicada. Se creó una copia local previa a esta actualización en `.local/respaldo-antes-mejoras-20261203.json`.

### Páginas de tiendas con fotos

Entra como establecimiento y abre **Mi panel → Perfil del local**. Puedes editar descripción, teléfono, dirección, horario e indicaciones de recojo. Sube hasta seis fotografías JPEG, PNG o WebP de hasta 4 MB. El servidor comprueba el formato real, limita la resolución, convierte la foto a JPEG y elimina sus metadatos antes de guardarla en PostgreSQL.

«Ver página pública» abre la página de una tienda verificada, con su galería y ofertas vigentes. Los compradores también acceden haciendo clic en el nombre del local de una tarjeta. Los locales pendientes pueden preparar sus fotos; solo su propietario o administrador pueden verlas hasta la verificación. La página pública no expone correo, RUC ni credenciales.

Las fotos de la tienda de demostración siguen siendo material de prueba. El resto de locales usa una imagen referencial mientras no tenga fotografías.

### Repetir un paquete

En **Mi panel → Mis publicaciones**, pulsa el icono de copiar de una publicación. Se abre un formulario nuevo con el contenido, la categoría y los precios anteriores. Se proponen horarios nuevos; revisa disponibilidad y confirma otra vez la aptitud del alimento antes de publicar. Las reservas y stock de la publicación original se conservan. Una publicación bloqueada no ofrece la acción de repetir.

### Notificaciones y recordatorios

La campana de la cabecera muestra los avisos sin leer. El comprador recibe confirmación de reserva, cancelación, entrega, vencimiento y bloqueo de la publicación. La tienda recibe avisos de nuevas reservas y cancelaciones.

Un proceso cada 30 segundos genera un único recordatorio por reserva desde una hora antes del inicio del recojo, siempre que continúe confirmada, vigente y disponible para entrega. Si reservas después de ese momento, se genera en la siguiente revisión. La bandeja se consulta cada 30 segundos mientras la web está abierta; son avisos internos, no notificaciones push del sistema operativo. En **Mi cuenta** el consumidor puede desactivar los recordatorios. Los avisos operativos permanecen activos.

### Mi cuenta y contraseña

Usa el icono de usuario o **Menú → Mi cuenta** en móvil. Permite editar tu nombre y preferencias. El correo de acceso se mantiene como identificador y no cambia desde este formulario. Cambiar la contraseña exige la actual; se revocan todas las sesiones al guardar.

**Ingresar → Olvidé mi contraseña** prepara un enlace válido durante 20 minutos y de un solo uso. El servidor responde lo mismo para cuentas existentes o inexistentes. Solo conserva el hash SHA-256 del token; el cuerpo pendiente del correo se cifra con AES-256-GCM y no se registra en auditoría. Al restablecer, también se revocan las sesiones anteriores.

### Correos de prueba

Por defecto se utiliza `MAIL_TRANSPORT=local`. El sistema **no envía correos por Internet**: el trabajador guarda los mensajes en `.local/correos/`, fuera del repositorio, con permisos privados. Tras solicitar la recuperación, espera unos segundos y ejecuta en la terminal de Visual Studio Code:

```bash
npm run mail:demo
```

En este equipo, si npm no está disponible:

```bash
/home/chegu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/mail-demo.mjs
```

Abre el enlace del mensaje que corresponde a tu cuenta para completar el cambio en la web. No compartas esos enlaces. La contraseña nueva la eliges en ese formulario. Cambiar la contraseña de una cuenta semilla también cambia la que requiere su botón de demostración.

Para envío real configura `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` en `.env`. Usa TLS directo (normalmente puerto 465) o STARTTLS (`SMTP_SECURE=false`, normalmente 587); la conexión exige TLS. Se reintenta la entrega hasta cinco veces ante fallos. Producción exige transporte SMTP y secretos propios; no existe una cuenta de correo real configurada en esta entrega.

### Archivos nuevos

- `src/client/pages/Shop.jsx`, `Account.jsx`, `Recovery.jsx` y `Notifications.jsx`.
- `src/client/components/ShopProfileEditor.jsx`.
- `src/server/routes/shopProfiles.js` y `account.js`.
- `src/server/notifications.js` y `mail.js`.
- `scripts/mail-demo.mjs` y `db/migrations/002_perfiles_cuenta_notificaciones.sql`.

Los respaldos incluyen fotos y notificaciones, y siguen recuperándose únicamente sobre una base vacía. No incluyen sesiones, enlaces de recuperación ni correos pendientes; después de una recuperación se deben solicitar enlaces nuevos.
