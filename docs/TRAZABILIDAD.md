# Trazabilidad del MVP

Base: informe original RF01–RF22 y RN01–RN09, más la especificación de implementación adjuntada posteriormente. Estado de código de esta entrega: los 22 RF están implementados. Los resultados de verificación se documentan aparte en `VALIDACION.md`; implementación no significa operación comercial validada.

| Requisito | Implementación | Interfaz / verificación |
| --- | --- | --- |
| RF01 Registro y sesión | `routes/auth.js`, `security.js` | AuthModal; pruebas de hash, JWT, expiración y revocación |
| RF02 Solicitud y verificación de locales | `auth.js`, `admin.js` | Registro de local + panel Admin; pendiente impide publicar |
| RF03 Perfil del local | `local.js` perfil GET/PUT | Local, pestaña Perfil |
| RF04 Publicar paquetes | `local.js` POST; restricciones SQL | PackageForm; validación de precio, stock, horarios y aptitud |
| RF05 Editar/desactivar sin afectar reservas | `local.js`, bloqueo de fila | Local; pruebas de stock comprometido, propiedad y reservas activas |
| RF06 Ofertas y filtros | `catalog.js` | Catalog; distrito, categoría y búsqueda |
| RF07 Reserva consistente | `services.js` reserve | PackageDetail; dos intentos de última unidad: 201/409 |
| RF08 Código único | `services.js`, UNIQUE en reservas | Consumer; ocho caracteres y QR |
| RF09 Confirmar entrega una sola vez | `services.js` redeem | Local; aislamiento y canjes concurrentes |
| RF10 Cancelación controlada | `services.js` cancel | Consumer; restitución única y bloqueo fuera de plazo |
| RF11 Vencimientos y no recogidas | `services.js` closeExpired, job y endpoint Admin | Prueba de cierre y rechazo de canje tardío |
| RF12 Historial según rol | `consumer.js`, `local.js` | Consumer historial y Local reservas/publicaciones |
| RF13 Comisión simulada | SQL NUMERIC en redeem | Ledger, paneles; redondeo 9.99 × 15 % = 1.50 |
| RF14 Fecha y tasas configurables | `admin.js`, configuracion_comercial | Admin Configuración; mes 7 y tasa histórica |
| RF15 Premium de prueba | `consumer.js` POST premium | Consumer; vigencia 30 días sin doble activación |
| RF16 Anticipación de 15 minutos | `catalog.js` y `services.js` | Consulta y reserva con comprobación de vigencia real |
| RF17 Favoritos y alertas | `consumer.js`, creación de paquetes en `local.js` | Corazones, favoritos y alertas persistentes |
| RF18 Visibilidad por periodo | `local.js` destacar + catálogo | Local; siete días, orden y etiqueta Destacado |
| RF19 Indicadores operativos | `services.js` dashboard | Consumer, Local y Admin; agregación de cantidades por estado |
| RF20 Fuentes de ingresos separadas | `transacciones_simuladas`, dashboard | Admin; bruto comercio separado de comisión, Premium y visibilidad |
| RF21 Reportar y bloquear con motivo | `catalog.js`, `admin.js` | PackageDetail reportar; Admin moderar |
| RF22 Actor, fecha y estado | Triggers SQL + transacción con actor | Admin auditoría de solo lectura |

## Reglas de negocio

| Regla | Control |
| --- | --- |
| RN01 Publicación | Local verificado en servidor, `alimento_apto=true`, precios y horarios validados |
| RN02 Inventario | FOR UPDATE + misma transacción para stock/reserva + CHECK no negativo |
| RN03 Recojo | Código único, local propio, horario válido y estado CONFIRMADA |
| RN04 Cancelación | Hasta 30 minutos antes del cierre; reposición solo en oferta vigente y no bloqueada |
| RN05 Comisión | Solo ENTREGADA; transacción única por reserva e historial protegido |
| RN06 Lanzamiento | Fecha configurable; seis meses calendario, tasa regular desde el séptimo |
| RN07 Premium | Membresía vigente; ventana de 15 minutos, sin garantía de stock |
| RN08 Visibilidad | Orden y etiqueta solo mientras dura; no evita bloqueos ni vencimientos |
| RN09 Simulación | Avisos permanentes; sin pasarela, tarjetas ni pagos reales |

## Requisitos no funcionales

| Requisito | Evidencia / límite |
| --- | --- |
| RNF01 Rendimiento | Prueba de 100 identidades concurrentes; resultado local en evidencias/carga.json |
| RNF02 Contraseñas | bcrypt costo 12; pruebas y sin hash/código en auditoría |
| RNF03 Autorización | Middleware por rol + ámbito SQL; pruebas de aislamiento |
| RNF04 Integridad | Prueba de última unidad y doble canje concurrente |
| RNF05 Usabilidad | Flujo de reserva comprobado manualmente; meta de 8/10 participantes en 2 min no evaluada |
| RNF06 Adaptabilidad | Inspección de navegador en viewport 360 × 800; sin desbordamiento horizontal del documento |
| RNF07 HTTPS | Configuración de producción preparada; instancia local por HTTP, sin despliegue HTTPS acreditado |
| RNF08 Recuperación | Respaldo/recuperación sobre base vacía probados con conteo de filas y auditoría protegida |
| RNF09 Auditoría | Triggers, actor transaccional, redacción de campos sensibles y append-only |
| RNF10 Mantenibilidad | Código modular, scripts, SQL, documentación y pruebas; sin inventar revisión por otro integrante |
| RNF11 Datos personales | Semillas .test, direcciones ficticias y aviso de demostración |
| RNF12 Exactitud comercial | NUMERIC, redondeo SQL y tasa histórica por entrega; pruebas de mes 7 |


## Extensiones posteriores al MVP original (v1.1)

| Mejora autorizada | Implementación | Evidencia |
| --- | --- | --- |
| Perfil público con fotografías | Shop.jsx, ShopProfileEditor.jsx, shopProfiles.js y fotos_local | Pruebas de perfil, carga saneada, permisos y límite concurrente; subida y consulta en navegador |
| Publicación rápida | PackageForm.jsx y acción Repetir de Local.jsx; POST de publicación existente | Formulario de copia revisado en navegador; pruebas existentes del alta, stock y permisos |
| Recordatorios y avisos | notificaciones, triggers transaccionales, notifications.js y Notifications.jsx | Notificación por rol, lectura propia, recordatorio único y preferencias probados |
| Gestión de cuenta | Account.jsx, Recovery.jsx, account.js, mail.js | Cambio con clave actual, recuperación temporal, sesión revocada y correo local cifrado probados |

La referencia de 400 horas y S/ 8 000 pertenece al informe original; las ampliaciones no se declaran como esfuerzo real medido ni costo comercial aprobado.
