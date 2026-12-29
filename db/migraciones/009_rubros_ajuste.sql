-- Ajustes vistos en la primera lectura real (29-dic-2026).
-- Insumos médicos y medicamentos no son de ningún rubro propio.
UPDATE rubros SET excluir = excluir || ARRAY['hemoterapia','quirurgico','camisolin','barbijo','material descartable','aguja','jeringa','sonda','farmacia','medicamento','biomedico','laboratorio']
 WHERE id = 'bazar' AND NOT ('hemoterapia' = ANY(excluir));
UPDATE rubros SET excluir = excluir || ARRAY['medicamento','medicamentos','obra','pavimento']
 WHERE id = 'eventos' AND NOT ('medicamento' = ANY(excluir));
UPDATE rubros SET excluir = excluir || ARRAY['parenteral','enteral']
 WHERE id = 'servicio-alimentario' AND NOT ('parenteral' = ANY(excluir));
UPDATE rubros SET excluir = excluir || ARRAY['uso medicinal','insecticida','larvicida']
 WHERE id = 'limpieza' AND NOT ('uso medicinal' = ANY(excluir));

-- Fuentes nuevas con lector automático
INSERT INTO fuentes (id, nombre, url, tipo) VALUES
  ('comprar', 'COMPR.AR (Nación)', 'https://comprar.gob.ar', 'lector'),
  ('municipios', 'Páginas de municipios', '', 'lector')
ON CONFLICT (id) DO NOTHING;
