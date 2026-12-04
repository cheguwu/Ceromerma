# Arquitectura de CeroMerma

La solución conserva la arquitectura cliente-servidor de tres capas del apartado 13.1 del Word. El código funciona localmente con PostgreSQL real; no utiliza almacenamiento del navegador como sustituto de la base.

```mermaid
flowchart TB
    U[Consumidor, establecimiento y administrador] --> F[Presentación: React + Vite + Tailwind]
    F <-->|HTTPS / JSON en despliegue; HTTP en localhost| B[Lógica: API Express /api/v1]
    B <-->|SQL parametrizado y transacciones ACID| D[(Persistencia: PostgreSQL)]
```

## Presentación

Interfaz en español, soles y horarios de Lima. React escapa el contenido ingresado. La navegación distingue catálogo, reservas, favoritos, panel de local y panel administrativo. Incluye estados de carga, vacíos y errores, navegación con teclado, etiquetas de formulario, avisos con `aria-live`, enfoque atrapado en modales y adaptación desde 360 px. La sesión se consulta al servidor; no se guardan JWT ni credenciales en `localStorage`.

## Servidor y dominio

`routes/` contiene adaptadores HTTP y orquestación de los módulos. `services.js` concentra el flujo transaccional de reserva, cancelación, recojo e indicadores. `validation.js` valida entradas con Zod. `db.js` entrega un cliente dedicado por transacción y establece el actor de auditoría mediante `set_config(..., true)`, limitado a esa transacción. Middleware comprueba identidad, rol y origen antes de cada operación; la propiedad de los registros se verifica en SQL.

Sesiones JWT HS256 de dos horas con `iss`, `aud`, `sub` y `jti`. La cookie es HttpOnly y SameSite Strict; Secure cuando `NODE_ENV=production`. El servidor verifica la sesión persistente y su revocación, vuelve a consultar el rol y las vigencias desde la base, y no confía en atributos comerciales del JWT. El registro público rechaza el rol ADMIN. Contraseñas bcrypt con costo 12 y máximo de 72 bytes UTF-8 para evitar truncamiento silencioso.

Rate limiting de login/registro, reservas por identidad y API general; Helmet y CORS con un origen exacto. El cuerpo JSON está limitado a 32 KB. Todas las entradas variables en consultas utilizan parámetros. Los mensajes de error no exponen trazas ni consultas SQL. El proxy de Vite evita configurar cookies entre orígenes distintos durante el desarrollo.

## Persistencia y concurrencia

La base contiene las ocho tablas solicitadas, más configuración comercial, sesiones y alertas persistentes. Las reservas incluyen precio regular y de oferta capturados al reservar; las publicaciones incluyen inicio de recojo y motivo de bloqueo. Son extensiones necesarias para ahorro histórico, validación completa de horario y moderación.

Al reservar:

1. Se comprueba y bloquea compartidamente el local verificado.
2. Se bloquea el paquete con `SELECT ... FOR UPDATE`.
3. Se comprueba estado, vigencia, acceso Premium y stock.
4. Se genera un código criptográficamente aleatorio de ocho caracteres. Un bloqueo consultivo corto serializa la comprobación de colisiones; la restricción UNIQUE conserva la integridad.
5. Se descuenta stock, se marca AGOTADO si corresponde y se crea la reserva en la misma transacción. Un error revierte todo.

Canje y cancelación bloquean primero el paquete y después la reserva. Dos canjes concurrentes de un código generan una entrega y un rechazo, nunca dos transacciones. Las reservas canceladas solo restituyen unidades a ofertas vigentes y no bloqueadas. El proceso de cierre se ejecuta cada 30 segundos; también existe un endpoint administrativo. Las consultas del catálogo y el canje comprueban las fechas sin depender de que el proceso ya se haya ejecutado.

Con reservas activas solo se permite ajustar stock total de una publicación; no se puede cambiar silenciosamente precio, contenido, horarios ni acceso anticipado. Las cantidades comprometidas incluyen entregas y reservas no canceladas. El bloqueo administrativo conserva el historial y evita nuevos canjes.

## Dinero e ingresos

PostgreSQL calcula con `NUMERIC`, no con coma flotante de JavaScript. Cada entrega genera exactamente una transacción por reserva. Se redondea la comisión a dos decimales mediante `round(numeric, 2)`; la tasa es un decimal de cuatro posiciones. Los primeros seis meses se calculan como meses calendario desde una fecha configurable. Después se aplica la tasa regular.

La tasa y los importes quedan guardados, y triggers rechazan modificaciones o eliminaciones de la transacción histórica. Premium y visibilidad usan `monto_venta` como importe del servicio simulado y cero comisión; el campo se interpreta según `tipo_ingreso`. El panel separa ventas brutas del comercio, neto recuperado y fuentes de ingreso de plataforma.

## Auditoría, operación y respaldos

Triggers registran automáticamente cambios en usuarios, locales, publicaciones, reservas, reportes, condiciones comerciales y transacciones. Excluyen hashes, códigos de recojo y varios identificadores personales. Las tareas automáticas se registran con actor Sistema. `auditoria_log` rechaza UPDATE, DELETE y TRUNCATE. En modo portátil la API recibe un rol que tampoco puede insertar manualmente en auditoría; los triggers autorizados generan las entradas. Un propietario/superusuario de PostgreSQL conserva autoridad para alterar su propio sistema: «inmutable» describe los controles normales de la aplicación y no resistencia frente al administrador del servidor.

Las migraciones registran checksum y versión; las semillas solo se cargan en una base sin usuarios. El respaldo usa una instantánea consistente y recuperación únicamente sobre una base nueva, sin sesiones de autenticación. La prueba de recuperación compara el número de filas de cada tabla y verifica que las protecciones históricas sigan activas.

## Resolución de diferencias entre fuentes

| Punto | Decisión para esta implementación |
| --- | --- |
| S/ 8 000 frente a S/ 23 380 | Se conserva S/ 8 000 como referencia del MVP, sin afirmar validación financiera. |
| 400, 640 y 600 horas | Se usa el plan documental de 400 horas; no se presenta como esfuerzo real registrado. |
| Premium y visibilidad como futuros o entregados | La especificación posterior solicita expresamente su simulación; ambas se implementan. |
| Funciones declaradas terminadas en el Word | Solo se consideran verificadas aquí las que tienen evidencia propia de código o ejecución. |
| Código de 8 caracteres frente a ejemplo con 9 | Ocho letras/números sin guiones, con QR que contiene exactamente ese código. |
| Infraestructura HTTPS descrita en el informe | Se entrega ejecución local comprobada; no se afirma que exista hosting contratado o publicación HTTPS. |

## Referencias técnicas

- [Transacciones con node-postgres](https://node-postgres.com/features/transactions).
- [Buenas prácticas de seguridad de Express](https://expressjs.com/en/advanced/best-practice-security/).
- [Tailwind con Vite](https://tailwindcss.com/docs/installation/using-vite).
- [PostgreSQL portátil](https://github.com/leinelissen/embedded-postgres).

Las fuentes de negocio originales se conservan sin editar en `docs/referencias/`.

## Actualización v1.1

La migración 002 agrega descripciones públicas, teléfono e indicaciones del establecimiento; preferencias de recordatorios; fotos binarias; recuperación de cuenta; cola cifrada de correos; y notificaciones persistentes. El esquema 001 conserva su checksum. El migrador aplica versiones nuevas ordenadamente dentro de una transacción.

Las fotos se procesan con Sharp y se guardan como JPEG saneado en PostgreSQL, separadas de las tablas auditadas de perfil para evitar registrar binarios. Un trigger propio audita únicamente foto/local/actor. El límite de seis fotos se comprueba bloqueando la fila del establecimiento, incluso ante cargas simultáneas. Las fotografías de un local pendiente requieren propietario o administrador.

Los eventos de reserva generan notificaciones mediante triggers dentro de la misma transacción. Los recordatorios se crean mediante INSERT SELECT con una clave única por reserva; el consumidor puede desactivarlos sin perder avisos de cambios operativos. No se requiere que la página esté abierta para generar avisos, pero la visualización y actualización de la bandeja sí requiere abrirla. No existe entrega push al dispositivo.

La recuperación emplea tokens aleatorios de 256 bits, hash SHA-256 en BD, expiración de veinte minutos, límite de solicitudes, respuesta genérica y uso único con bloqueo de usuario/token. Cambiar o recuperar contraseña revoca todas las sesiones e invalida los enlaces anteriores. El correo se pone en una cola transaccional y su texto se cifra con AES-256-GCM usando una clave derivada del secreto de instancia. El trabajador usa archivos privados en modo local o Nodemailer con SMTP/TLS configurado por entorno. Un cambio del secreto JWT invalida la capacidad de leer correos pendientes anteriores; se deben solicitar enlaces nuevos.

Las cuentas existentes conservan su correo de acceso: el formulario modifica nombre y preferencias. El cambio de dirección de correo requeriría un flujo independiente de verificación, y no se presenta como implementado.

Referencias de la actualización: [recuperación de contraseñas de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), [salida de imágenes de Sharp](https://sharp.pixelplumbing.com/api-output/) y [SMTP de Nodemailer](https://nodemailer.com/smtp).
