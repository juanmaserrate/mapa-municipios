-- Segundo ajuste de rubros (29-dic-2026): avisos reales que cayeron donde no iban.
-- Se puede correr más de una vez sin duplicar nada.

-- Gas a granel, comida para animales y "abastecimiento" (demasiado genérico) no son alimentos secos
UPDATE rubros SET excluir = excluir || ARRAY['gas a granel','recarga de gas','para animales','para perros','viruta','material rodante']
 WHERE id = 'alimentos-secos' AND NOT ('gas a granel' = ANY(excluir));
UPDATE rubros SET palabras = array_remove(palabras, 'abastecimiento')
 WHERE id = 'alimentos-secos' AND 'abastecimiento' = ANY(palabras);

-- El pan para comedores es panificado, no servicio de comida
UPDATE rubros SET palabras = palabras || ARRAY['pan frances','pan tipo frances']
 WHERE id = 'frescos' AND NOT ('pan frances' = ANY(palabras));

-- Maquinaria vial y ropa para la colonia no son servicio alimentario
UPDATE rubros SET excluir = excluir || ARRAY['excavadora','equipos viales','malla','bermuda']
 WHERE id = 'servicio-alimentario' AND NOT ('excavadora' = ANY(excluir));
UPDATE rubros SET palabras = palabras || ARRAY['bermuda']
 WHERE id = 'blanqueria' AND NOT ('bermuda' = ANY(palabras));

-- Bolsas de nutrición no son bolsas de residuo
UPDATE rubros SET excluir = excluir || ARRAY['parenteral','enteral']
 WHERE id = 'limpieza' AND NOT ('parenteral' = ANY(excluir));

-- Productos médicos no son bazar; repuestos no son muebles; el aire acondicionado sí es electrodoméstico
UPDATE rubros SET excluir = excluir || ARRAY['productos medicos','insumos medicos']
 WHERE id = 'bazar' AND NOT ('productos medicos' = ANY(excluir));
UPDATE rubros SET excluir = excluir || ARRAY['repuesto','repuestos']
 WHERE id = 'muebles-electro' AND NOT ('repuesto' = ANY(excluir));
UPDATE rubros SET palabras = palabras || ARRAY['aire acondicionado']
 WHERE id = 'muebles-electro' AND NOT ('aire acondicionado' = ANY(palabras));

-- "distribucion" y "logistica" solas traían remedios, correo y venta de trenes
UPDATE rubros SET palabras = array_remove(palabras, 'distribucion')
   || ARRAY['distribucion de alimentos','distribucion de mercaderia','distribucion de modulos','distribucion de cajas']
 WHERE id = 'eventos' AND 'distribucion' = ANY(palabras);
UPDATE rubros SET excluir = excluir || ARRAY['termomecanica','material rodante']
 WHERE id = 'eventos' AND NOT ('termomecanica' = ANY(excluir));
