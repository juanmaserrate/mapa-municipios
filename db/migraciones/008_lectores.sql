-- Lectores automáticos del radar: fuentes públicas que se leen solas, sin usuario ni clave.
INSERT INTO fuentes (id, nombre, url, tipo) VALUES
  ('boletin-pba', 'Boletín Oficial de la Provincia', 'https://boletinoficial.gba.gob.ar', 'lector'),
  ('pba-contrataciones', 'Contrataciones de la Provincia', 'https://sistemas.gba.gob.ar/consulta/contrataciones/contrataciones.php', 'lector')
ON CONFLICT (id) DO NOTHING;

-- Qué ediciones del Boletín ya se leyeron, para no bajarlas dos veces
CREATE TABLE IF NOT EXISTS fuente_lecturas (
    fuente_id TEXT NOT NULL REFERENCES fuentes(id) ON DELETE CASCADE,
    clave     TEXT NOT NULL,
    leido_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
    avisos    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (fuente_id, clave)
);
