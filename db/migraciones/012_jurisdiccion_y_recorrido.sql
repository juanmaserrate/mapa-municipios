-- ============================================================
-- Jurisdicción, registros de Provincia/Nación y enlaces entre etapas
-- (30-dic-2026, a partir de la prueba de los tres licitadores)
-- ============================================================
-- Todo es agregado: no borra ni reescribe ningún dato existente.
-- Se puede correr dos veces sin romper nada.

-- ---------- Altas ----------
-- Enlace a la constancia (reemplaza al adjunto, que nunca llegó a guardarse en el servidor)
ALTER TABLE inscripciones ADD COLUMN IF NOT EXISTS enlace TEXT NOT NULL DEFAULT '';

-- Registros que no son de un municipio: Registro de Proveedores PBA, SICOPRO (Nación), BAC (CABA).
-- Un renglón por sociedad y por registro.
CREATE TABLE IF NOT EXISTS registros_proveedor (
    id              TEXT PRIMARY KEY,
    sociedad_id     TEXT NOT NULL REFERENCES sociedades(id) ON DELETE CASCADE,
    registro        TEXT NOT NULL,                      -- pba | sicopro | bac
    estado          TEXT NOT NULL DEFAULT 'sin-alta',   -- vigente | en-tramite | sin-alta
    numero          TEXT NOT NULL DEFAULT '',
    fecha_inicio    DATE,                               -- cuándo se inició el trámite
    fecha_vto       DATE,
    sin_vto         BOOLEAN NOT NULL DEFAULT FALSE,
    rubros          TEXT NOT NULL DEFAULT '',           -- rubros inscriptos en ese registro, texto libre
    enlace          TEXT NOT NULL DEFAULT '',
    notas           TEXT NOT NULL DEFAULT '',
    actualizado_por TEXT,
    actualizado_en  TIMESTAMPTZ,
    UNIQUE (sociedad_id, registro)
);

-- ---------- Avisos del radar ----------
-- NULL = se deduce sola (fuente, organismo, municipio). Con valor = la corrigió una persona.
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS ambito TEXT;
-- Clave para reconocer el mismo proceso aunque lo traigan dos fuentes (jurisdicción + número + año)
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS clave_union TEXT;
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS unida_con TEXT;
CREATE INDEX IF NOT EXISTS idx_op_clave_union ON oportunidades(clave_union);

-- ---------- Licitaciones ----------
-- Una licitación de Provincia o Nación no tiene municipio
ALTER TABLE licitaciones ALTER COLUMN municipio_id DROP NOT NULL;
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS jurisdiccion  TEXT NOT NULL DEFAULT 'municipio';  -- municipio | provincia | nacion | caba
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS regimen       TEXT NOT NULL DEFAULT '';           -- pba-2147 | pba-59 | nacion-1030 | municipal
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS organismo     TEXT NOT NULL DEFAULT '';
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS hora_apertura TEXT NOT NULL DEFAULT '';
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS valor_pliego  NUMERIC(16,2);
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS url           TEXT NOT NULL DEFAULT '';
-- { manual: {id: 'AAAA-MM-DD'}, hitos: {id: 'AAAA-MM-DD'} }: lo corregido a mano y las fechas que disparan el cálculo
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS fechas_clave  JSONB NOT NULL DEFAULT '{}';
-- Cuando van dos sociedades: '' | ute | separado
ALTER TABLE licitaciones ADD COLUMN IF NOT EXISTS presentacion  TEXT NOT NULL DEFAULT '';

-- ---------- Cotizaciones y contratos ----------
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS jurisdiccion TEXT NOT NULL DEFAULT '';
ALTER TABLE contratos    ADD COLUMN IF NOT EXISTS jurisdiccion TEXT NOT NULL DEFAULT '';
ALTER TABLE contratos    ADD COLUMN IF NOT EXISTS prorroga_limite DATE;   -- hasta cuándo se puede pedir la prórroga
ALTER TABLE contratos    ADD COLUMN IF NOT EXISTS plazo_meses INTEGER;

-- Las que ya existen: municipio si tienen municipio (es lo que eran); el resto queda sin definir.
UPDATE cotizaciones SET jurisdiccion = 'municipio' WHERE jurisdiccion = '' AND municipio_id IS NOT NULL;
UPDATE contratos    SET jurisdiccion = 'municipio' WHERE jurisdiccion = '' AND municipio_id IS NOT NULL;

-- ---------- Rubros: palabras que hacían entrar avisos ajenos ----------
-- "com" entraba por el ".com.ar" de los correos y "dm" suelto por siglas de hospitales.
-- Quedan las formas completas, que son las que usa el SAE.
UPDATE rubros SET palabras = array_remove(array_remove(palabras, 'com'), 'dm')
    || ARRAY['dmc y comedor','desayuno merienda','dm y comedor','modulo dm']
 WHERE id = 'servicio-alimentario' AND ('com' = ANY(palabras) OR 'dm' = ANY(palabras));
-- "almacen" solo hacía entrar depósitos y áreas de hospitales ("Servicio de Almacén")
UPDATE rubros SET palabras = array_remove(palabras, 'almacen') || ARRAY['articulos de almacen','productos de almacen']
 WHERE id = 'alimentos-secos' AND 'almacen' = ANY(palabras);
