# Validación de la entrega

Fecha: 03/12/2026 19:21, America/Lima. Esta evidencia corresponde al código de esta entrega, no a las pruebas o liberaciones descritas como terminadas en el Word.

## Compilación y comprobación de sintaxis

`node scripts/check.mjs`: aprobado. Comprueba sintaxis de los módulos del servidor, scripts y pruebas, y compila React con Vite/Tailwind. La compilación produce `dist/` y puede servirse desde Express.

## Integración con PostgreSQL

`node --test --test-concurrency=1 tests/integration.test.js`: **25 pruebas aprobadas, cero fallos**.

La suite inicia PostgreSQL 18 real en un directorio temporal y puerto 54330, aplica el esquema/semillas y usa HTTP contra una instancia Express en un puerto libre. No sustituye PostgreSQL por mocks ni modifica la base de demostración. Al terminar cierra conexiones y elimina esa base temporal.

Los casos incluyen:

- Semillas y hash de contraseñas; registro sin autoasignación administrativa; aprobación de locales.
- Aislamiento por rol/local, entradas inválidas, origen ajeno, sesión expirada y logout con revocación.
- Dos solicitudes por la última unidad: una respuesta 201 y otra 409, stock final cero.
- Canje de código por otro local y dos canjes simultáneos: un rechazo del local ajeno y una sola entrega/transacción.
- Comisión de lanzamiento, tasa del séptimo mes, redondeo NUMERIC y protección del historial.
- Cancelación hasta treinta minutos antes del cierre y reposición de una sola vez.
- Canje fuera de horario, cierre de oferta y reserva no recogida sin comisión.
- Premium vigente, vencido y ventana de quince minutos; no hay activación duplicada.
- Favoritos, publicación con alertas, edición segura y protección de reservas existentes.
- Visibilidad ordenada y etiquetada solo durante su vigencia.
- Reportes, bloqueo con motivo y auditoría sin hash/código ni borrado permitido.
- Fuentes de ingreso de plataforma separadas del bruto de los comercios.
- Respaldo y recuperación de todas las tablas operativas en una base vacía, con igual conteo y protección histórica conservada.
- Credenciales separadas del propietario y rol de aplicación sin superusuario ni inserción directa en auditoría.

Resultados individuales: `evidencias/resultados.json`.

## Rendimiento medido

100 identidades de consumidor concurrentes, 200 solicitudes HTTP: cada identidad consulta el catálogo y reserva una unidad. Stock inicial 100, stock final cero. Se incluye tiempo de cola del pool, HTTP y consultas.

- p95 de consulta + reserva: **619 ms**.
- Máximo: **629 ms**.
- Objetivo de referencia: 3000 ms.

Resultado aprobado en este equipo, con Express y PostgreSQL portátiles en localhost. No es un benchmark de infraestructura publicada ni una garantía de tiempos en Internet. Las identidades se preparan antes de medir; el tiempo de login no se incluye.

Resultado original: `evidencias/carga.json`. Reproducible con `npm run test:load`.

## Revisión en navegador

Se comprobó el catálogo, el acceso de demostración y el recorrido real consumidor → reserva → código QR → establecimiento → entrega. La venta de S/ 10.90 generó S/ 1.09 de comisión simulada y S/ 9.81 netos para el local. El panel administrativo mostró el bruto y la comisión separados. Se abrió también el formulario de configuración.

Con viewport 360 × 800 se inspeccionaron catálogo y formulario administrativo: el documento no excedía el ancho del viewport y los campos del formulario quedaban dentro de su contenedor. El filtrado Miraflores + Pastelería devolvió una tarjeta. Horarios y botones del catálogo se verificaron a 14 px. Las categorías y tablas pueden desplazarse horizontalmente dentro de sus propios contenedores.

## Dependencias

`pnpm audit --prod --json`: cero vulnerabilidades reportadas en la consulta realizada en esta entrega. Esta comprobación refleja la información disponible en ese momento; no sustituye la revisión del código ni implica certificación.

## Límites verificados y pendientes externos

No existe una publicación HTTPS ni un servicio contratado. La demostración local usa HTTP; para producción se requiere configurar TLS y secretos, proveedor y políticas operativas. No se ejecutó el objetivo de usabilidad con diez participantes ni se recabó validación comercial de establecimientos. No se inventan reuniones, revisiones grupales, certificaciones, ventas reales ni métricas ambientales.


## Funciones nuevas v1.1

Se sumaron siete casos de integración a los dieciocho anteriores:

- Migración incremental repetible que conserva los datos de reservas existentes.
- Edición y consulta pública del perfil sin exponer datos privados ni locales pendientes.
- Fotografías: JPEG procesado sin EXIF/ICC, rechazo de SVG y de archivos mayores a 4 MB, máximo de seis bajo concurrencia, aislamiento entre tiendas y acceso restringido a fotos pendientes.
- Confirmación y cancelación notificadas por rol, recordatorios sin duplicados, preferencia de recordatorios y lectura limitada a la cuenta propietaria.
- Edición de cuenta, cambio con contraseña actual, rechazo de contraseña incorrecta y revocación de sesiones.
- Recuperación con respuesta genérica, correo cifrado, envío a archivo privado, hash de token, dos intentos concurrentes con un único éxito, expiración, contraseña nueva funcional y revocación de sesiones.
- Respaldo y recuperación de fotos binarias y notificaciones; se excluyen tokens y correos de acceso.

En navegador se comprobó la edición del perfil de Miga & Masa y la subida de una imagen de demostración desde el selector de archivos. La página pública mostró esa foto, descripción, dirección, indicaciones y sus ofertas. La acción Repetir abrió una publicación nueva precargada con precios/contenido, horarios renovados y aptitud sin marcar. No se publicó la copia durante esa comprobación.

También se abrió Mi cuenta para tienda y comprador, se solicitó recuperación para una dirección ficticia inexistente y se verificó la respuesta genérica. Se confirmó una reserva de prueba de croissants y la campana mostró su aviso de confirmación. La comprobación de cambio/restablecimiento de contraseñas se realizó en la base aislada de pruebas, sin cambiar las contraseñas de las cuentas de demostración.

En viewport 360 × 800 las páginas de cuenta y notificaciones presentaron un documento de 345 px (sin exceder los 360 px del viewport, con barra de desplazamiento vertical) y los campos de cuenta quedaron dentro de su panel. Se restableció el viewport normal al finalizar.

El correo SMTP real no se probó porque no hay proveedor ni credenciales configurados. La recuperación local sí se verificó de extremo a extremo en las pruebas. Los recordatorios son internos: no se anuncia entrega push ni notificaciones con la web cerrada.
