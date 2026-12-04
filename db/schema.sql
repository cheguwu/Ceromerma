-- Migración 001. PostgreSQL 16+. La aplicación utiliza nombres en minúscula.
CREATE TABLE usuarios (
 id_usuario bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 nombre varchar(100) NOT NULL CHECK (length(trim(nombre)) >= 2),
 email varchar(254) NOT NULL UNIQUE CHECK (email = lower(email)),
 password_hash text NOT NULL CHECK (password_hash LIKE '$2%'),
 rol text NOT NULL CHECK (rol IN ('CONSUMIDOR','ESTABLECIMIENTO','ADMIN')),
 es_premium boolean NOT NULL DEFAULT false, vigencia_premium timestamptz,
 fecha_registro timestamptz NOT NULL DEFAULT now(), privacidad_aceptada_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE establecimientos (
 id_local bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 id_usuario bigint NOT NULL UNIQUE REFERENCES usuarios,
 nombre_comercial varchar(120) NOT NULL, ruc varchar(11) NOT NULL UNIQUE CHECK (ruc ~ '^[0-9]{11}$'),
 distrito varchar(80) NOT NULL, direccion varchar(200) NOT NULL, horario_atencion varchar(100) NOT NULL,
 estado_verificacion text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_verificacion IN ('PENDIENTE','VERIFICADO','BLOQUEADO')),
 motivo_bloqueo text, destacado_hasta timestamptz, fecha_destacado_desde timestamptz,
 CHECK (estado_verificacion <> 'BLOQUEADO' OR length(trim(motivo_bloqueo)) >= 5)
);
CREATE TABLE paquetes_excedentes (
 id_paquete bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id_local bigint NOT NULL REFERENCES establecimientos,
 titulo varchar(120) NOT NULL, descripcion varchar(1500) NOT NULL,
 categoria text NOT NULL CHECK (categoria IN ('Panadería','Pastelería','Cafetería','Mixto')),
 precio_regular numeric(10,2) NOT NULL CHECK (precio_regular > 0),
 precio_oferta numeric(10,2) NOT NULL CHECK (precio_oferta > 0 AND precio_oferta < precio_regular),
 stock_inicial integer NOT NULL CHECK (stock_inicial > 0),
 stock_disponible integer NOT NULL CHECK (stock_disponible >= 0 AND stock_disponible <= stock_inicial),
 hora_apertura_general timestamptz NOT NULL, hora_inicio_recojo timestamptz NOT NULL,
 hora_cierre_recojo timestamptz NOT NULL, acceso_anticipado boolean NOT NULL DEFAULT false,
 alimento_apto boolean NOT NULL CHECK (alimento_apto), imagen varchar(40) NOT NULL DEFAULT 'pan',
 estado text NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO','AGOTADO','VENCIDO','BLOQUEADO')),
 motivo_bloqueo text, fecha_publicacion timestamptz NOT NULL DEFAULT now(),
 CHECK (hora_cierre_recojo > hora_inicio_recojo AND hora_inicio_recojo >= hora_apertura_general),
 CHECK (estado <> 'AGOTADO' OR stock_disponible = 0)
);
CREATE TABLE reservas (
 id_reserva bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id_paquete bigint NOT NULL REFERENCES paquetes_excedentes,
 id_consumidor bigint NOT NULL REFERENCES usuarios, cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 50),
 codigo_recojo varchar(8) NOT NULL UNIQUE CHECK (codigo_recojo ~ '^[A-Z0-9]{8}$'),
 estado text NOT NULL DEFAULT 'CONFIRMADA' CHECK (estado IN ('CONFIRMADA','ENTREGADA','CANCELADA','NO_RECOGIDA')),
 precio_unitario numeric(10,2) NOT NULL CHECK (precio_unitario > 0), precio_regular_unitario numeric(10,2) NOT NULL,
 fecha_reserva timestamptz NOT NULL DEFAULT now(), fecha_entrega timestamptz,
 CHECK ((estado = 'ENTREGADA') = (fecha_entrega IS NOT NULL))
);
CREATE TABLE transacciones_simuladas (
 id_tx bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id_reserva bigint UNIQUE REFERENCES reservas,
 id_local bigint REFERENCES establecimientos, id_usuario bigint REFERENCES usuarios,
 monto_venta numeric(10,2) NOT NULL CHECK (monto_venta >= 0),
 tasa_comision_aplicada numeric(5,4) NOT NULL DEFAULT 0 CHECK (tasa_comision_aplicada BETWEEN 0 AND 1),
 monto_comision numeric(10,2) NOT NULL DEFAULT 0 CHECK (monto_comision >= 0 AND monto_comision <= monto_venta),
 tipo_ingreso text NOT NULL CHECK (tipo_ingreso IN ('COMISION','PREMIUM','VISIBILIDAD')),
 fecha_registro timestamptz NOT NULL DEFAULT now(),
 CHECK ((tipo_ingreso='COMISION' AND id_reserva IS NOT NULL AND id_local IS NOT NULL) OR
 (tipo_ingreso='PREMIUM' AND id_usuario IS NOT NULL AND id_reserva IS NULL) OR
 (tipo_ingreso='VISIBILIDAD' AND id_local IS NOT NULL AND id_reserva IS NULL))
);
CREATE TABLE favoritos (id_usuario bigint REFERENCES usuarios, id_local bigint REFERENCES establecimientos, fecha_creacion timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(id_usuario,id_local));
CREATE TABLE alertas (
 id_alerta bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id_usuario bigint NOT NULL REFERENCES usuarios,
 id_paquete bigint NOT NULL REFERENCES paquetes_excedentes, leida boolean NOT NULL DEFAULT false,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), UNIQUE(id_usuario,id_paquete)
);
CREATE TABLE reportes_calidad (
 id_reporte bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id_paquete bigint NOT NULL REFERENCES paquetes_excedentes,
 id_consumidor bigint NOT NULL REFERENCES usuarios, motivo varchar(1000) NOT NULL CHECK (length(trim(motivo)) >= 5),
 estado text NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO','RESUELTO')),
 fecha_reporte timestamptz NOT NULL DEFAULT now(), resolucion text,
 UNIQUE(id_paquete,id_consumidor)
);
CREATE TABLE configuracion_comercial (
 id integer PRIMARY KEY CHECK(id=1), fecha_lanzamiento timestamptz NOT NULL,
 tasa_lanzamiento numeric(5,4) NOT NULL DEFAULT 0.10 CHECK (tasa_lanzamiento BETWEEN 0 AND 1),
 tasa_regular numeric(5,4) NOT NULL DEFAULT 0.15 CHECK (tasa_regular BETWEEN 0 AND 1),
 cuota_premium numeric(10,2) NOT NULL DEFAULT 9.90 CHECK (cuota_premium > 0),
 tarifa_visibilidad numeric(10,2) NOT NULL DEFAULT 14.90 CHECK (tarifa_visibilidad > 0)
);
INSERT INTO configuracion_comercial(id,fecha_lanzamiento) VALUES(1,now());
CREATE TABLE auth_sesiones (
 jti uuid PRIMARY KEY, id_usuario bigint NOT NULL REFERENCES usuarios, expira_en timestamptz NOT NULL,
 revocada boolean NOT NULL DEFAULT false
);
CREATE TABLE auditoria_log (
 id_log bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, entidad text NOT NULL, id_registro text NOT NULL,
 actor_id bigint REFERENCES usuarios, accion text NOT NULL, estado_anterior jsonb, estado_nuevo jsonb,
 timestamp timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_catalogo ON paquetes_excedentes(estado,hora_cierre_recojo,id_local);
CREATE INDEX idx_paquete_local ON paquetes_excedentes(id_local,fecha_publicacion DESC);
CREATE INDEX idx_local_filtros ON establecimientos(distrito,estado_verificacion);
CREATE INDEX idx_reserva_consumidor ON reservas(id_consumidor,fecha_reserva DESC);
CREATE INDEX idx_reserva_paquete_estado ON reservas(id_paquete,estado);
CREATE INDEX idx_tx_local_fecha ON transacciones_simuladas(id_local,fecha_registro DESC);
CREATE INDEX idx_alertas_usuario ON alertas(id_usuario,leida,fecha_creacion DESC);
CREATE INDEX idx_reportes_estado ON reportes_calidad(estado,fecha_reporte DESC);
CREATE INDEX idx_auditoria_fecha ON auditoria_log(timestamp DESC);
CREATE INDEX idx_sesion_usuario ON auth_sesiones(id_usuario,expira_en);
CREATE INDEX idx_favoritos_local ON favoritos(id_local);

-- Append-only: también se rechazan TRUNCATE y cambios de transacciones históricas.
CREATE FUNCTION impedir_mutacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registro histórico inmutable' USING ERRCODE='42501'; END $$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON auditoria_log FOR EACH STATEMENT EXECUTE FUNCTION impedir_mutacion();
CREATE TRIGGER tx_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON transacciones_simuladas FOR EACH STATEMENT EXECUTE FUNCTION impedir_mutacion();
CREATE FUNCTION registrar_auditoria() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE anterior jsonb; nuevo jsonb; ident text; actor bigint;
BEGIN
 anterior := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) - ARRAY['password_hash','codigo_recojo','email','nombre','direccion','ruc'] END;
 nuevo := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) - ARRAY['password_hash','codigo_recojo','email','nombre','direccion','ruc'] END;
 ident := coalesce(nuevo->>TG_ARGV[0],anterior->>TG_ARGV[0]);
 actor := nullif(current_setting('app.actor_id',true),'')::bigint;
 INSERT INTO auditoria_log(entidad,id_registro,actor_id,accion,estado_anterior,estado_nuevo)
 VALUES(TG_TABLE_NAME,ident,actor,TG_OP,anterior,nuevo);
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER audit_usuarios AFTER INSERT OR UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_usuario');
CREATE TRIGGER audit_locales AFTER INSERT OR UPDATE ON establecimientos FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_local');
CREATE TRIGGER audit_paquetes AFTER INSERT OR UPDATE ON paquetes_excedentes FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_paquete');
CREATE TRIGGER audit_reservas AFTER INSERT OR UPDATE ON reservas FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_reserva');
CREATE TRIGGER audit_comercial AFTER UPDATE ON configuracion_comercial FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id');
CREATE TRIGGER audit_reportes AFTER INSERT OR UPDATE ON reportes_calidad FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_reporte');
CREATE TRIGGER audit_transacciones AFTER INSERT ON transacciones_simuladas FOR EACH ROW EXECUTE FUNCTION registrar_auditoria('id_tx');
