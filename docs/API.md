# API REST v1

Base local: `http://localhost:3001/api/v1`. Frontend en desarrollo usa el proxy de Vite desde `localhost:5173/api/v1`.

JSON de entrada/salida en UTF-8. Las fechas utilizan ISO 8601 con zona (`2026-12-03T22:00:00.000Z`); la interfaz las presenta en America/Lima. Los IDs bigint y los decimales de PostgreSQL se devuelven como cadenas para no perder precisión. La moneda de todas las operaciones es PEN.

## Autenticación

JWT en cookie `cm_session`, HttpOnly, SameSite Strict, vida de dos horas. En producción además es Secure. El cliente utiliza `credentials: 'include'`. No se entrega un JWT en el cuerpo ni se guarda en almacenamiento web. `logout` revoca el identificador de sesión en la BD.

Solo las rutas públicas indicadas permiten acceso sin cuenta. Los middleware comprueban rol y vigencia de sesión; cada operación de local verifica su propietario. Los POST/PUT/DELETE con cabecera Origin requieren el `CLIENT_ORIGIN` exacto.

## Convenciones y errores

Éxito de creación: 201. Otras acciones exitosas: 200. Error: `{ "error": "Mensaje comprensible" }`.

| HTTP | Uso |
| --- | --- |
| 400 | Datos inválidos, código de canje inválido/repetido o cancelación fuera de plazo |
| 401 | Sesión ausente, expirada o revocada; credenciales incorrectas |
| 403 | Rol incorrecto, local sin verificar, origen no autorizado o acceso anticipado no permitido |
| 404 | Registro no encontrado en el ámbito autorizado |
| 409 | Stock agotado, duplicado, edición incompatible con reservas o estado incompatible |
| 429 | Límite de solicitudes alcanzado |
| 500 | Error inesperado, sin detalles internos |

Límites: autenticación/registro 30 intentos por IP en 15 minutos; reserva 30 por usuario por minuto; API general 600 por IP por minuto. No se configura confianza general en proxies externos.

## Públicas y autenticación

| Método | Ruta | Entrada / salida principal |
| --- | --- | --- |
| GET | `/salud` | Comprueba PostgreSQL. `{estado,modo}` |
| GET | `/paquetes` | Query `distrito`, `categoria`, `buscar`. `{paquetes:[...]}`, máximo 100 |
| GET | `/paquetes/:id` | `{paquete}` si es visible para la cuenta y está vigente |
| GET | `/locales` | `{locales}` verificados, máximo 100 |
| GET | `/simulacion/tarifas` | `{cuota_premium,tarifa_visibilidad}` |
| POST | `/auth/registro` | Datos de registro; crea sesión; `{usuario}` |
| POST | `/auth/login` | `{email,password}`; crea cookie; `{mensaje}` |
| GET | `/auth/yo` | Requiere sesión. `{usuario}` con rol, local y Premium vigente |
| POST | `/auth/logout` | Revoca sesión y borra cookie. `{mensaje}` |

El catálogo excluye ofertas vencidas, bloqueadas, agotadas y locales no verificados. Ofertas con apertura futura solo son visibles en la ventana anticipada de quince minutos para Premium vigente. El destaque ordena primero los locales promocionados, sin saltarse estas condiciones.

Registro consumidor:

```json
{
  "nombre": "Persona de prueba",
  "email": "persona@ceromerma.test",
  "password": "UnaClaveDePrueba2026!",
  "rol": "CONSUMIDOR",
  "privacidad": true
}
```

Para `ESTABLECIMIENTO`, agregar:

```json
{
  "local": {
    "nombre_comercial": "Panadería ficticia",
    "ruc": "20000000009",
    "distrito": "Miraflores",
    "direccion": "Av. Ficticia 100",
    "horario_atencion": "08:00 – 22:00"
  }
}
```

Contraseña de registro: mínimo diez caracteres y máximo 72 bytes UTF-8. El RUC debe tener once dígitos, pero no se consulta SUNAT ni se acredita que exista. No está permitido registrar ADMIN públicamente.

## Consumidor

| Método | Ruta | Datos / resultado |
| --- | --- | --- |
| POST | `/consumidor/reservas` | `{id_paquete,cantidad}` (1–50). 201 `{reserva}`, 409 sin stock |
| GET | `/consumidor/reservas` | `{reservas}` propias, código, horarios y `puede_cancelar`; máximo 100 |
| POST | `/consumidor/reservas/:id/cancelar` | `{reserva}` actualizada; solo propia y confirmada |
| GET | `/consumidor/resumen` | `{activas,entregas,paquetes_rescatados,ahorro}` |
| GET | `/consumidor/favoritos` | `{favoritos}` |
| PUT | `/consumidor/favoritos/:id` | id del local; `{guardado:true}`; idempotente |
| DELETE | `/consumidor/favoritos/:id` | `{guardado:false}`; idempotente |
| GET | `/consumidor/alertas` | `{alertas}` propias con paquete y nombre del local; máximo 50 |
| POST | `/consumidor/alertas/:id/leer` | Marca una alerta propia; `{leida:true}` |
| POST | `/consumidor/premium` | Activa 30 días, registra cuota simulada y devuelve vigencia. 409 si ya está vigente |
| POST | `/paquetes/:id/reportar` | `{motivo}` de 5–1000 caracteres. 201 `{reporte}` |

Ejemplo de reserva:

```json
{ "id_paquete": 1, "cantidad": 1 }
```

Código generado: ocho letras/números sin guiones. El QR contiene ese mismo código. La cancelación se admite hasta treinta minutos antes del cierre. No se emite una comisión hasta confirmar la entrega.

## Establecimiento

| Método | Ruta | Datos / resultado |
| --- | --- | --- |
| GET | `/local/perfil` | `{local}` propio |
| PUT | `/local/perfil` | `{nombre_comercial,distrito,direccion,horario_atencion}`; `{local}` |
| GET | `/local/paquetes` | `{paquetes}` propios; máximo 100 |
| POST | `/local/paquetes` | Publicación completa; requiere local verificado; 201 `{paquete}` |
| PUT | `/local/paquetes/:id` | Publicación completa; edición protegida; `{paquete}` |
| POST | `/local/paquetes/:id/desactivar` | Sin reservas confirmadas y sin bloqueo administrativo; `{paquete}` |
| GET | `/local/reservas` | Reservas del propio local, sin códigos de recojo; máximo 100 |
| POST | `/local/canjear` | `{codigo:"ABCDEFGH"}`; confirma entrega y devuelve `{mensaje,transaccion}` |
| GET | `/local/resumen` | Publicados, reservados, recogidos, bruto, comisión y neto del local |
| POST | `/local/destacar` | Activa siete días y registra tarifa simulada; 409 si sigue vigente |

### Cuerpo de publicación

| Campo | Condición |
| --- | --- |
| `titulo` | 3–120 caracteres |
| `descripcion` | 10–1500 caracteres |
| `categoria` | Panadería, Pastelería, Cafetería o Mixto |
| `precio_regular` | Positivo, máximo dos decimales, hasta 99 999 |
| `precio_oferta` | Positivo, menor al regular, máximo dos decimales |
| `stock_inicial` | Entero 1–10 000; total publicado, no stock restante |
| `hora_apertura_general` | Fecha ISO con zona |
| `hora_inicio_recojo` | Mayor o igual a apertura; futuro al crear |
| `hora_cierre_recojo` | Posterior al inicio y futuro |
| `acceso_anticipado` | Booleano, por defecto false |
| `alimento_apto` | Debe ser true |
| `imagen` | pan, croissant, cafe o mixto; referencia a asset local |

Con reservas activas solo puede variar el stock total; debe ser mayor o igual a las unidades comprometidas. La reserva conserva sus precios históricos. El canje exige local verificado, código propio, estado confirmado, publicación no bloqueada e instante dentro del recojo.

## Administrador

| Método | Ruta | Datos / resultado |
| --- | --- | --- |
| GET | `/admin/resumen` | `{publicaciones,paquetes_publicados,reservados,recogidos,no_recogidos,ventas_brutas,comisiones,neto_local,membresias,visibilidad}` |
| GET | `/admin/locales` | `{locales}` con estado; máximo 100 |
| POST | `/admin/locales/:id/aprobar` | Marca VERIFICADO y limpia motivo de bloqueo |
| POST | `/admin/locales/:id/bloquear` | `{motivo}`; marca BLOQUEADO |
| GET | `/admin/reportes` | `{reportes}` con publicación/local; máximo 100 |
| POST | `/admin/reportes/:id/resolver` | `{motivo,bloquear:boolean}`; `{reporte}`; motivo obligatorio |
| GET | `/admin/auditoria` | `{registros}`; páginas de 50, cursor query `antes=id_log` |
| GET | `/admin/configuracion` | Fecha de lanzamiento, tasas y cuotas de prueba |
| PUT | `/admin/configuracion` | Campos completos descritos abajo; devuelve configuración |
| GET | `/admin/transacciones` | Historial financiero simulado, máximo 100 |
| POST | `/admin/cerrar-vencidas` | `{ofertas_cerradas,reservas_no_recogidas}` |

Configuración:

```json
{
  "fecha_lanzamiento": "2026-12-03T05:00:00.000Z",
  "tasa_lanzamiento": 0.10,
  "tasa_regular": 0.15,
  "cuota_premium": 9.90,
  "tarifa_visibilidad": 14.90
}
```

Tasas entre 0 y 1. La interfaz las presenta como porcentajes. Fechas y tasas nuevas afectan ventas futuras; no recalculan transacciones previas. Las cuotas se registran como ingreso de prueba al activar el servicio, sin procesamiento de pagos.

## Extensiones v1.1

| Método | Ruta | Entrada / resultado |
| --- | --- | --- |
| GET | `/locales/:id` | Público para local verificado. `{local,fotos,paquetes}`; respeta vigencias y acceso Premium |
| GET | `/locales/:id/fotos/:foto` | JPEG. Local verificado, o propietario/administrador para un local pendiente |
| GET | `/local/perfil/fotos` | Establecimiento: `{fotos}` propias sin contenido binario |
| POST | `/local/perfil/fotos` | Establecimiento: multipart, campo `foto`. JPEG/PNG/WebP, 4 MB, 16 MP, hasta seis fotos; 201 `{foto}` |
| DELETE | `/local/perfil/fotos/:foto` | Elimina una foto propia; 404 para otra tienda |
| GET | `/cuenta` | Sesión de cualquier rol: nombre, correo, rol y preferencia de recordatorios |
| PUT | `/cuenta` | `{nombre,recordatorios:boolean}`. No modifica correo, rol ni permisos |
| POST | `/cuenta/password` | `{actual,nueva}`; revoca sesiones y borra cookie al guardar |
| POST | `/auth/recuperar` | Público: `{email}`; respuesta genérica sin token. Máximo 10 intentos/15 min/IP; limita reenvíos por cuenta a uno por minuto |
| POST | `/auth/restablecer` | Público: `{token,nueva}`. Token hexadecimal de 64 caracteres, válido durante 20 min y una sola vez; revoca sesiones |
| GET | `/notificaciones` | `{notificaciones,sin_leer}` propias, últimas 100 y total de no leídas |
| POST | `/notificaciones/:id/leer` | Marca una propia; 404 si pertenece a otra cuenta |
| POST | `/notificaciones/leer-todas` | Marca únicamente las propias |

`PUT /local/perfil` acepta además `descripcion` (hasta 2000 caracteres), `telefono` (opcional, hasta 25 caracteres) e `indicaciones_recojo` (hasta 600). Las imágenes se sirven con `image/jpeg`, `nosniff` y ETag; se comprueban permisos antes de servir o responder 304.

Repetir paquete utiliza el POST de publicación ya existente: la interfaz prepara una copia editable sin ID, reservas ni horarios antiguos. No se duplica una reserva ni se modifica el stock original.

La cola de correo no tiene endpoint público de lectura. Los tokens no aparecen en respuestas, auditoría ni registros del servidor. La bandeja local privada se consulta con `npm run mail:demo`.
