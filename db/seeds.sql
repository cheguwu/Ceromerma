-- Datos 100% ficticios. Clave de TODOS los usuarios: DemoCero2026!
-- Ejecutar exclusivamente en una base de demostración vacía. La CLI impide duplicados.
INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES
 ('Admin Demo','admin@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ADMIN'),
 ('Valeria Demo','cliente@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','CONSUMIDOR'),
 ('Lucía Demo','miraflores@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ESTABLECIMIENTO'),
 ('Mateo Demo','barranco@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ESTABLECIMIENTO'),
 ('Camila Demo','surco@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ESTABLECIMIENTO'),
 ('Diego Demo','sanborja@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ESTABLECIMIENTO'),
 ('Sofía Demo','magdalena@ceromerma.test','$2b$12$0zZ56U9PRoWRIw6G0bRdxOth3YwKcAbSzO27ULpIogRlPGcld8GEi','ESTABLECIMIENTO');
INSERT INTO establecimientos(id_usuario,nombre_comercial,ruc,distrito,direccion,horario_atencion,estado_verificacion)
 SELECT id_usuario, v.nombre,v.ruc,v.distrito,v.direccion,'08:00 – 22:00','VERIFICADO'
 FROM (VALUES
 ('miraflores@ceromerma.test','Miga & Masa','20000000001','Miraflores','Av. Demo Larco 240'),
 ('barranco@ceromerma.test','Café de la Esquina','20000000002','Barranco','Jr. Demo Unión 180'),
 ('surco@ceromerma.test','Horno de Barrio','20000000003','Surco','Av. Demo Caminos 560'),
 ('sanborja@ceromerma.test','Dulce Pausa','20000000004','San Borja','Av. Demo Artes 320'),
 ('magdalena@ceromerma.test','La Buena Miga','20000000005','Magdalena','Jr. Demo Libertad 410')
 ) v(email,nombre,ruc,distrito,direccion) JOIN usuarios USING(email);
INSERT INTO paquetes_excedentes(id_local,titulo,descripcion,categoria,precio_regular,precio_oferta,stock_inicial,stock_disponible,hora_apertura_general,hora_inicio_recojo,hora_cierre_recojo,alimento_apto,imagen)
 SELECT l.id_local,v.titulo,
 'Una selección del día preparada con cariño. El contenido varía según el excedente disponible. Consulta ingredientes y alérgenos con el local antes de reservar. Producto de demostración, aptitud declarada por el establecimiento.',
 v.categoria,v.regular,v.oferta, v.stock,v.stock, now()-interval '30 minutes',now()-interval '15 minutes',now()+interval '12 hours',true,v.imagen
 FROM establecimientos l CROSS JOIN (VALUES
 ('Bolsa de panes artesanales','Panadería',28.00,10.90,6,'pan'),
 ('Croissants para compartir','Pastelería',32.00,12.90,4,'croissant'),
 ('Tu pausa de café','Cafetería',25.00,9.90,5,'cafe'),
 ('Caja sorpresa del día','Mixto',36.00,14.90,3,'mixto')
 ) v(titulo,categoria,regular,oferta,stock,imagen);
