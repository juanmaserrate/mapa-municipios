-- ============================================================
-- Gestión comercial: radar, pliegos, cotizaciones y contratos
-- ============================================================
-- Todo se apoya en lo que ya existe: `sociedades`, `inscripciones` y
-- `licitaciones`. La licitación sigue siendo el centro; acá se suma lo
-- que pasa ANTES (encontrarla) y DESPUÉS (cotizarla y ejecutarla).

-- ---------- Sociedades: quiénes son y qué pueden vender ----------
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS razon_social  TEXT NOT NULL DEFAULT '';
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS cuit          TEXT NOT NULL DEFAULT '';
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS condicion_iva TEXT NOT NULL DEFAULT '';
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS domicilio     TEXT NOT NULL DEFAULT '';
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS objeto_social TEXT NOT NULL DEFAULT '';
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS mipyme_vto    DATE;
ALTER TABLE sociedades ADD COLUMN IF NOT EXISTS notas         TEXT NOT NULL DEFAULT '';

-- Rubros: el idioma común entre "lo que licita el Estado" y "lo que
-- puede vender cada sociedad". Las palabras son las que busca el radar.
CREATE TABLE IF NOT EXISTS rubros (
    id        TEXT PRIMARY KEY,
    nombre    TEXT NOT NULL,
    color     TEXT NOT NULL DEFAULT '#6366f1',
    palabras  TEXT[] NOT NULL DEFAULT '{}',   -- si aparece alguna, es de este rubro
    excluir   TEXT[] NOT NULL DEFAULT '{}',   -- si aparece alguna, NO es de este rubro
    orden     INTEGER NOT NULL DEFAULT 0,
    activo    BOOLEAN NOT NULL DEFAULT TRUE
);

-- Actividades tal como figuran en los papeles (ARCA, Ingresos Brutos, estatuto)
CREATE TABLE IF NOT EXISTS sociedad_actividades (
    id          TEXT PRIMARY KEY,
    sociedad_id TEXT NOT NULL REFERENCES sociedades(id) ON DELETE CASCADE,
    origen      TEXT NOT NULL,              -- arca | iibb | objeto | registro
    codigo      TEXT NOT NULL DEFAULT '',
    descripcion TEXT NOT NULL,
    principal   BOOLEAN NOT NULL DEFAULT FALSE,
    fuente      TEXT NOT NULL DEFAULT ''    -- de qué documento salió
);
CREATE INDEX IF NOT EXISTS idx_soc_act ON sociedad_actividades(sociedad_id);

-- En qué rubros puede presentarse cada sociedad y con qué respaldo.
-- respaldo: fiscal (actividad inscripta) | objeto (solo estatuto) |
--           de-hecho (ya vendió) | sin-respaldo
CREATE TABLE IF NOT EXISTS sociedad_rubros (
    sociedad_id TEXT NOT NULL REFERENCES sociedades(id) ON DELETE CASCADE,
    rubro_id    TEXT NOT NULL REFERENCES rubros(id) ON DELETE CASCADE,
    respaldo    TEXT NOT NULL DEFAULT 'sin-respaldo',
    vendio      BOOLEAN NOT NULL DEFAULT FALSE,
    nota        TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (sociedad_id, rubro_id)
);

-- ---------- Radar: lo que aparece publicado ----------
CREATE TABLE IF NOT EXISTS fuentes (
    id              TEXT PRIMARY KEY,
    nombre          TEXT NOT NULL,
    url             TEXT NOT NULL DEFAULT '',
    tipo            TEXT NOT NULL DEFAULT 'manual',  -- manual | planilla | lector
    activa          BOOLEAN NOT NULL DEFAULT TRUE,
    ultima_lectura  TIMESTAMPTZ,
    ultimo_estado   TEXT NOT NULL DEFAULT '',
    leidos          INTEGER NOT NULL DEFAULT 0,
    nuevos          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS oportunidades (
    id             TEXT PRIMARY KEY,
    fuente_id      TEXT REFERENCES fuentes(id),
    clave          TEXT NOT NULL UNIQUE,      -- para no cargar dos veces el mismo aviso
    municipio_id   INTEGER REFERENCES municipios(id),
    jurisdiccion   TEXT NOT NULL DEFAULT '',  -- tal como vino escrito
    organismo      TEXT NOT NULL DEFAULT '',
    objeto         TEXT NOT NULL DEFAULT '',
    tipo           TEXT NOT NULL DEFAULT '',
    numero         TEXT NOT NULL DEFAULT '',
    presupuesto    NUMERIC(18,2),
    fecha_apertura DATE,
    hora_apertura  TEXT NOT NULL DEFAULT '',
    fecha_pliego   DATE,
    valor_pliego   NUMERIC(16,2),
    garantia       TEXT NOT NULL DEFAULT '',
    muestras       TEXT NOT NULL DEFAULT '',
    url            TEXT NOT NULL DEFAULT '',
    rubro_id       TEXT REFERENCES rubros(id),
    coincide       TEXT[] NOT NULL DEFAULT '{}',  -- qué palabras lo hicieron entrar
    estado         TEXT NOT NULL DEFAULT 'nueva', -- nueva | interesa | descartada | en-carrera
    motivo         TEXT NOT NULL DEFAULT '',
    licitacion_id  TEXT REFERENCES licitaciones(id) ON DELETE SET NULL,
    detectada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_por TEXT,
    actualizado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_op_apertura ON oportunidades(fecha_apertura);
CREATE INDEX IF NOT EXISTS idx_op_estado   ON oportunidades(estado);
CREATE INDEX IF NOT EXISTS idx_op_muni     ON oportunidades(municipio_id);

-- ---------- Pliegos: qué pide cada uno ----------
CREATE TABLE IF NOT EXISTS pliegos (
    id             TEXT PRIMARY KEY,
    licitacion_id  TEXT REFERENCES licitaciones(id) ON DELETE SET NULL,
    oportunidad_id TEXT REFERENCES oportunidades(id) ON DELETE SET NULL,
    titulo         TEXT NOT NULL DEFAULT '',
    archivos       JSONB NOT NULL DEFAULT '[]',   -- nombre y páginas; el PDF no se guarda
    texto          TEXT NOT NULL DEFAULT '',
    sumario        JSONB NOT NULL DEFAULT '{}',
    requisitos     JSONB NOT NULL DEFAULT '[]',   -- la lista de papeles, tildable
    creado_por     TEXT,
    creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_pliegos_lic ON pliegos(licitacion_id);

-- ---------- Cotizaciones ----------
CREATE TABLE IF NOT EXISTS cotizaciones (
    id             TEXT PRIMARY KEY,
    licitacion_id  TEXT REFERENCES licitaciones(id) ON DELETE SET NULL,
    pliego_id      TEXT REFERENCES pliegos(id) ON DELETE SET NULL,
    sociedad_id    TEXT REFERENCES sociedades(id),
    municipio_id   INTEGER REFERENCES municipios(id),
    titulo         TEXT NOT NULL DEFAULT '',
    tipo           TEXT NOT NULL DEFAULT 'licitacion', -- licitacion | presupuesto
    estado         TEXT NOT NULL DEFAULT 'borrador',
    parametros     JSONB NOT NULL DEFAULT '{}',        -- gastos, utilidad, impuestos, tasa
    renglones      JSONB NOT NULL DEFAULT '[]',
    total          NUMERIC(18,2),
    costo          NUMERIC(18,2),
    fecha          DATE,
    notas          TEXT NOT NULL DEFAULT '',
    creado_por     TEXT,
    creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_por TEXT,
    actualizado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_cot_lic ON cotizaciones(licitacion_id);

-- ---------- Contratos y órdenes de compra ----------
CREATE TABLE IF NOT EXISTS contratos (
    id              TEXT PRIMARY KEY,
    licitacion_id   TEXT REFERENCES licitaciones(id) ON DELETE SET NULL,
    cotizacion_id   TEXT REFERENCES cotizaciones(id) ON DELETE SET NULL,
    sociedad_id     TEXT REFERENCES sociedades(id),
    municipio_id    INTEGER REFERENCES municipios(id),
    organismo       TEXT NOT NULL DEFAULT '',
    objeto          TEXT NOT NULL DEFAULT '',
    rubro_id        TEXT REFERENCES rubros(id),
    oc_numero       TEXT NOT NULL DEFAULT '',
    expediente      TEXT NOT NULL DEFAULT '',
    fecha_inicio    DATE,
    fecha_fin       DATE,
    monto_total     NUMERIC(18,2),
    monto_mensual   NUMERIC(18,2),
    estado          TEXT NOT NULL DEFAULT 'en-ejecucion',
    prorroga        TEXT NOT NULL DEFAULT '',
    redeterminacion BOOLEAN NOT NULL DEFAULT FALSE,
    redet_detalle   TEXT NOT NULL DEFAULT '',
    redet_ultima    DATE,
    poliza_vto      DATE,
    poliza_detalle  TEXT NOT NULL DEFAULT '',
    notas           TEXT NOT NULL DEFAULT '',
    creado_por      TEXT,
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_por TEXT,
    actualizado_en  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_contratos_fin ON contratos(fecha_fin);
