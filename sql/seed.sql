INSERT INTO formatos VALUES
('txt','TXT','Texto plano','Archivo de texto UTF-8.','2026-12-05T14:00:00Z','2026-12-05T14:00:00Z'),
('epub','EPUB','Libro electrónico','EPUB sin DRM.','2026-12-05T14:00:00Z','2026-12-05T14:00:00Z'),
('pdf','PDF','Documento PDF','PDF digital o PDF escaneado.','2026-12-05T14:00:00Z','2026-12-05T14:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO documentos VALUES
('ideas','Ideas','epub','disponible','2026-12-05T14:15:00Z','2026-12-07T15:20:00Z'),
('cuaderno','Cuaderno de campo','pdf','disponible','2026-12-05T16:30:00Z','2026-12-07T14:40:00Z'),
('apuntes','Apuntes sobre el agua','txt','disponible','2026-12-06T10:20:00Z','2026-12-06T17:00:00Z'),
('mapa','Mapa de lecturas','epub','disponible','2026-12-06T10:00:00Z','2026-12-06T11:15:00Z'),
('escaneado','Cuaderno de campo (escaneado)','pdf','incompleto','2026-12-07T12:20:00Z','2026-12-07T13:10:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO fragmentos VALUES
('ideas-intro','ideas','Introducción',1,'Una idea puede viajar entre personas y épocas. Su historia también depende de quienes la conservaron y la transmitieron.','2026-12-05T14:20:00Z','2026-12-05T14:20:00Z'),
('ideas-prologo','ideas','Prólogo. El descubrimiento del tiempo',2,'Si la misma señal vuelve cada año, puede servir para anticipar la próxima estación.','2026-12-05T14:20:00Z','2026-12-05T14:20:00Z'),
('ideas-capitulo','ideas','Ideas antes del lenguaje',3,'Una demostración puede enseñar un movimiento antes de que alguien lo describa con palabras.','2026-12-05T14:20:00Z','2026-12-05T14:20:00Z'),
('cuaderno-orilla','cuaderno','El borde del río',1,'Las primeras marcas se ven donde la corriente pierde fuerza, cerca de las raíces expuestas.','2026-12-05T16:35:00Z','2026-12-05T16:35:00Z'),
('cuaderno-ribera','cuaderno','Vegetación de la ribera',2,'Las raíces a la vista distinguen la ribera alta de la zona que cubre el agua con más frecuencia.','2026-12-05T16:35:00Z','2026-12-05T16:35:00Z'),
('apuntes-registro','apuntes','Registro de la ribera',1,'En el primer tramo se observaron 12 aves y en el segundo, 8. La observación duró 30 minutos.','2026-12-06T10:25:00Z','2026-12-06T10:25:00Z'),
('apuntes-visita','apuntes','Una segunda visita al río',2,'Volvimos al sendero del río para comparar las orillas entre las dos visitas.','2026-12-06T10:25:00Z','2026-12-06T10:25:00Z'),
('mapa-cierre','mapa','Notas de lectura',1,'Cada fragmento del mapa incluye una referencia que permite volver a la fuente.','2026-12-06T10:00:00Z','2026-12-06T10:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO progresos (id,documento_id,fragmento_id,estado,origen,creado_en,actualizado_en) VALUES
('avance-ideas-intro','ideas','ideas-intro','leido','muestra','2026-12-06T12:00:00Z','2026-12-07T15:12:00Z'),
('avance-ideas-tiempo','ideas','ideas-prologo','leido','muestra','2026-12-06T12:10:00Z','2026-12-06T12:10:00Z'),
('avance-cuaderno','cuaderno','cuaderno-orilla','en_lectura','muestra','2026-12-07T13:12:00Z','2026-12-07T14:35:00Z'),
('avance-apuntes','apuntes','apuntes-registro','leido','muestra','2026-12-06T16:50:00Z','2026-12-06T17:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO repasos VALUES
('repaso-intro','avance-ideas-intro',2,'2026-12-07T15:13:00Z','2026-12-07T15:13:00Z'),
('repaso-tiempo','avance-ideas-tiempo',3,'2026-12-06T12:23:00Z','2026-12-06T12:23:00Z'),
('repaso-apuntes','avance-apuntes',1,'2026-12-06T17:10:00Z','2026-12-06T17:10:00Z')
ON CONFLICT (id) DO NOTHING;
