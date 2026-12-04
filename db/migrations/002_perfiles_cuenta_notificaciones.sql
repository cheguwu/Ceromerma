-- Extensión no destructiva: se conserva la migración 001 y todos los datos.
ALTER TABLE usuarios ADD COLUMN recordatorios boolean NOT NULL DEFAULT true;
ALTER TABLE establecimientos ADD COLUMN descripcion text NOT NULL DEFAULT '' CHECK(length(descripcion)<=2000);
ALTER TABLE establecimientos ADD COLUMN telefono varchar(25) NOT NULL DEFAULT '';
ALTER TABLE establecimientos ADD COLUMN indicaciones_recojo text NOT NULL DEFAULT '' CHECK(length(indicaciones_recojo)<=600);
CREATE TABLE fotos_local (
 id_foto uuid PRIMARY KEY, id_local bigint NOT NULL REFERENCES establecimientos,
 contenido bytea NOT NULL CHECK(octet_length(contenido) BETWEEN 1 AND 1048576),
 tipo_mime text NOT NULL DEFAULT 'image/jpeg' CHECK(tipo_mime='image/jpeg'),
 descripcion varchar(120) NOT NULL DEFAULT 'Fotografía del establecimiento', fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_fotos_local ON fotos_local(id_local,fecha_creacion);
CREATE TABLE recuperacion_cuenta (
 token_hash char(64) PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 id_usuario bigint NOT NULL REFERENCES usuarios, expira_en timestamptz NOT NULL,
 usada_en timestamptz, fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_recuperacion_usuario ON recuperacion_cuenta(id_usuario,fecha_creacion DESC);
CREATE TABLE correo_salida (
 id_correo uuid PRIMARY KEY, destinatario varchar(254) NOT NULL, asunto varchar(180) NOT NULL,
 contenido_cifrado text NOT NULL, estado text NOT NULL DEFAULT 'PENDIENTE' CHECK(estado IN ('PENDIENTE','ENVIADO','ERROR')),
 intentos integer NOT NULL DEFAULT 0, fecha_creacion timestamptz NOT NULL DEFAULT now(), proximo_intento timestamptz NOT NULL DEFAULT now(), enviado_en timestamptz
);
CREATE INDEX idx_correo_pendiente ON correo_salida(estado,proximo_intento);
CREATE TABLE notificaciones (
 id_notificacion bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 id_usuario bigint NOT NULL REFERENCES usuarios, id_reserva bigint REFERENCES reservas,
 tipo text NOT NULL CHECK(tipo IN ('CONFIRMACION','NUEVA_RESERVA','CANCELACION','ENTREGA','VENCIMIENTO','RECORDATORIO','BLOQUEO')),
 titulo varchar(140) NOT NULL, mensaje text NOT NULL CHECK(length(mensaje)<=1500),
 clave varchar(150) NOT NULL UNIQUE, leida boolean NOT NULL DEFAULT false, fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_notificaciones_usuario ON notificaciones(id_usuario,leida,fecha_creacion DESC);
CREATE FUNCTION notificar_reserva() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE paquete record; tipo_evento text; encabezado text; detalle text;
BEGIN
 SELECT p.titulo,l.id_usuario AS propietario,l.nombre_comercial INTO paquete FROM paquetes_excedentes p JOIN establecimientos l USING(id_local) WHERE p.id_paquete=NEW.id_paquete;
 IF TG_OP='INSERT' THEN
  tipo_evento:='CONFIRMACION'; encabezado:='Tu reserva está confirmada'; detalle:='Reservaste '||NEW.cantidad||' unidad(es) de '||paquete.titulo||' en '||paquete.nombre_comercial||'. Consulta tu código y horario en Mis reservas.';
  INSERT INTO notificaciones(id_usuario,id_reserva,tipo,titulo,mensaje,clave) VALUES(paquete.propietario,NEW.id_reserva,'NUEVA_RESERVA','Tienes una nueva reserva',NEW.cantidad||' unidad(es) reservadas de '||paquete.titulo||'.','local:nueva:'||NEW.id_reserva) ON CONFLICT DO NOTHING;
 ELSIF NEW.estado=OLD.estado THEN RETURN NEW;
 ELSIF NEW.estado='CANCELADA' THEN
  tipo_evento:='CANCELACION'; encabezado:='Reserva cancelada'; detalle:='La reserva de '||paquete.titulo||' fue cancelada. Consulta el historial para ver su estado.';
  INSERT INTO notificaciones(id_usuario,id_reserva,tipo,titulo,mensaje,clave) VALUES(paquete.propietario,NEW.id_reserva,'CANCELACION','Se canceló una reserva',detalle,'local:cancelada:'||NEW.id_reserva) ON CONFLICT DO NOTHING;
 ELSIF NEW.estado='ENTREGADA' THEN
  tipo_evento:='ENTREGA'; encabezado:='¡Gracias por tu rescate!'; detalle:='El local confirmó la entrega de '||paquete.titulo||'. Tu ahorro ya aparece en el panel.';
 ELSIF NEW.estado='NO_RECOGIDA' THEN
  tipo_evento:='VENCIMIENTO'; encabezado:='El horario de recojo terminó'; detalle:='Tu reserva de '||paquete.titulo||' quedó como no recogida. No se generó una comisión.';
 ELSE RETURN NEW;
 END IF;
 INSERT INTO notificaciones(id_usuario,id_reserva,tipo,titulo,mensaje,clave) VALUES(NEW.id_consumidor,NEW.id_reserva,tipo_evento,encabezado,detalle,'consumidor:'||NEW.estado||':'||NEW.id_reserva) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER reservas_notificaciones AFTER INSERT OR UPDATE OF estado ON reservas FOR EACH ROW EXECUTE FUNCTION notificar_reserva();
CREATE FUNCTION notificar_bloqueo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='paquetes_excedentes' AND NEW.estado='BLOQUEADO' AND OLD.estado<>'BLOQUEADO' THEN
  INSERT INTO notificaciones(id_usuario,id_reserva,tipo,titulo,mensaje,clave)
  SELECT r.id_consumidor,r.id_reserva,'BLOQUEO','Una publicación de tu reserva fue bloqueada','Administración bloqueó '||NEW.titulo||'. Consulta a tu local antes de acercarte. Se conserva tu reserva en el historial.','bloqueo:paquete:'||NEW.id_paquete||':'||r.id_reserva
  FROM reservas r WHERE r.id_paquete=NEW.id_paquete AND r.estado='CONFIRMADA' ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER paquetes_notificar_bloqueo AFTER UPDATE OF estado ON paquetes_excedentes FOR EACH ROW EXECUTE FUNCTION notificar_bloqueo();

-- Se audita la foto por su identificador; nunca se vuelca el contenido binario.
CREATE FUNCTION auditar_foto() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE registro record;
BEGIN
 registro:=CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 INSERT INTO auditoria_log(entidad,id_registro,actor_id,accion,estado_anterior,estado_nuevo)
 VALUES('fotos_local',registro.id_foto::text,nullif(current_setting('app.actor_id',true),'')::bigint,TG_OP,
 CASE WHEN TG_OP='DELETE' THEN jsonb_build_object('id_local',registro.id_local) ELSE NULL END,
 CASE WHEN TG_OP='INSERT' THEN jsonb_build_object('id_local',registro.id_local) ELSE NULL END);
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER fotos_auditoria AFTER INSERT OR DELETE ON fotos_local FOR EACH ROW EXECUTE FUNCTION auditar_foto();
