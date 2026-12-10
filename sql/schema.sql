CREATE TABLE IF NOT EXISTS formatos (
  id TEXT PRIMARY KEY NOT NULL,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documentos (
  id TEXT PRIMARY KEY NOT NULL,
  titulo TEXT NOT NULL,
  formato_id TEXT NOT NULL REFERENCES formatos(id) ON DELETE RESTRICT,
  estado TEXT NOT NULL CHECK (estado IN ('preparando','procesando','disponible','incompleto','error')),
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fragmentos (
  id TEXT PRIMARY KEY NOT NULL,
  documento_id TEXT NOT NULL REFERENCES documentos(id) ON DELETE RESTRICT,
  seccion TEXT NOT NULL,
  orden INTEGER NOT NULL CHECK (orden > 0),
  texto TEXT NOT NULL,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  UNIQUE (documento_id, orden),
  UNIQUE (id, documento_id)
);

CREATE TABLE IF NOT EXISTS progresos (
  id TEXT PRIMARY KEY NOT NULL,
  documento_id TEXT NOT NULL REFERENCES documentos(id) ON DELETE RESTRICT,
  fragmento_id TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('en_lectura','leido')),
  origen TEXT NOT NULL CHECK (origen IN ('portal','android','muestra')),
  id_cliente TEXT UNIQUE,
  huella_envio TEXT,
  recibido_en TEXT,
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  FOREIGN KEY (fragmento_id, documento_id) REFERENCES fragmentos(id, documento_id) ON DELETE RESTRICT,
  CHECK ((origen = 'android' AND id_cliente IS NOT NULL AND huella_envio IS NOT NULL AND recibido_en IS NOT NULL)
    OR (origen <> 'android' AND id_cliente IS NULL AND huella_envio IS NULL AND recibido_en IS NULL))
);

CREATE TABLE IF NOT EXISTS repasos (
  id TEXT PRIMARY KEY NOT NULL,
  progreso_id TEXT NOT NULL REFERENCES progresos(id) ON DELETE RESTRICT,
  aciertos INTEGER NOT NULL CHECK (aciertos BETWEEN 0 AND 3),
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS documentos_formato ON documentos(formato_id);
CREATE INDEX IF NOT EXISTS progresos_fragmento ON progresos(fragmento_id, documento_id);
CREATE INDEX IF NOT EXISTS progresos_recibido ON progresos(recibido_en);
CREATE INDEX IF NOT EXISTS repasos_progreso ON repasos(progreso_id);

CREATE TABLE IF NOT EXISTS demo_moderacion (
  usuario_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  estado TEXT NOT NULL CHECK (estado IN ('activo','suspendido','bloqueado')),
  motivo TEXT NOT NULL,
  hasta TEXT,
  fecha TEXT NOT NULL,
  PRIMARY KEY (usuario_id, version),
  CHECK ((estado = 'suspendido' AND hasta IS NOT NULL) OR (estado <> 'suspendido' AND hasta IS NULL))
);
