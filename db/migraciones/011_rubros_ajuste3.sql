-- Tercer ajuste de rubros (29-dic-2026).
-- "Servicio de Depósito" es el área del hospital que pide, no un servicio que se licita.
UPDATE rubros SET palabras = array_remove(array_remove(palabras, 'deposito'), 'almacenamiento')
   || ARRAY['alquiler de deposito','servicio de almacenamiento','almacenamiento de mercaderia']
 WHERE id = 'eventos' AND 'deposito' = ANY(palabras);
-- Formas cortas con que los hospitales nombran la limpieza
UPDATE rubros SET palabras = palabras || ARRAY['insumos limpieza','articulos limpieza','art de limpieza','limpieza y desinfeccion','utiles de limpieza']
 WHERE id = 'limpieza' AND NOT ('insumos limpieza' = ANY(palabras));
