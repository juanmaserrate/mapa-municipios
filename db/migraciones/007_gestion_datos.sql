-- ============================================================
-- Datos de arranque de la gestión comercial
-- ============================================================
-- Salen de los papeles de cada sociedad que guarda Comercial:
-- constancias de ARCA, Convenio Multilateral, estatutos, credenciales
-- de proveedor y órdenes de compra. Relevado el 28-dic-2026.
-- Todo se puede corregir después desde la pantalla "Sociedades".

INSERT INTO rubros (id, nombre, color, orden, palabras, excluir) VALUES
('servicio-alimentario', 'Servicio alimentario y viandas', '#6366f1', 1,
  ARRAY['servicio alimentario','sae','comedor','comedores','desayuno','merienda','dmc','dm','com','colacion','alimentacion','vianda','racion','racionamiento','refrigerio','colonia','colonias de verano','catering','lunch','coffee break','servicio de comida','almuerzo','cena'],
  ARRAY['mantenimiento','reparacion','obra','refaccion','ampliacion','construccion','gas','pintura']),
('alimentos-secos', 'Alimentos secos y módulos', '#0ea5e9', 2,
  ARRAY['alimento','alimentos','modulo alimentario','modulos alimentarios','mesa bonaerense','bolson','canasta alimenticia','viveres','viveres secos','no perecedero','mercaderia','leche','leche en polvo','aceite','arroz','harina','fideo','yerba','azucar','legumbre','sin gluten','celiaco','productos alimenticios','productos alimentarios','cajas alimentarias','comestibles','almacen','secos','granel','graneles','abastecimiento','enlatado','jardinera','conserva'],
  ARRAY['balanceado','alimento para animales','alimento para perros','mascotas','caninos','equinos','forraje']),
('frescos', 'Frescos, carnes y verduras', '#16a34a', 3,
  ARRAY['viveres frescos','frescos','carne','carnes','carne vacuna','pollo','ave','aves','huevo','fruta','frutas','verdura','verduras','hortaliza','lacteo','panificado','pan','fiambre','pescado'],
  ARRAY['balanceado','mascotas','huevos de pascua']),
('navidenos', 'Cajas navideñas y estacionales', '#dc2626', 4,
  ARRAY['caja navidena','cajas navidenas','navideno','navidena','navidad','pan dulce','turron','sidra','huevos de pascua','pascua','golosina','dia del nino','reyes'],
  ARRAY['iluminacion','luces','arbol','decoracion','ornamentacion']),
('limpieza', 'Limpieza e higiene', '#0d9488', 5,
  ARRAY['articulos de limpieza','productos de limpieza','elementos de limpieza','insumos de limpieza','lavandina','detergente','desinfectante','higiene personal','papel higienico','jabon','perfumeria','bolsas de residuo','bolsas de residuos','bolsas de consorcio','bolsas patologicas','polietileno','bolsa'],
  ARRAY['servicio de limpieza','limpieza de','mano de obra','desmalezado','barrido de calles']),
('blanqueria', 'Colchones, ropa de cama y textiles', '#9333ea', 6,
  ARRAY['colchon','colchones','frazada','sabana','almohada','ropa de cama','kit de cama','blanqueria','manteleria','guardapolvo','indumentaria','textil','confeccion','uniforme','ropa de trabajo'],
  ARRAY[]::text[]),
('muebles-electro', 'Muebles y electrodomésticos', '#ea580c', 7,
  ARRAY['mueble','muebles','mobiliario','mesa','silla','cama','cucheta','heladera','cocina','cocinas','electrodomestico','freezer','ventilador','estufa','termotanque','lavarropa','microondas','horno'],
  ARRAY['mantenimiento','reparacion','obra','instalacion de gas']),
('bazar', 'Bazar, menaje y descartables', '#ca8a04', 8,
  ARRAY['bazar','menaje','vajilla','descartable','vaso','cubierto','bandeja','olla','utensilio','agua mineral','bidon','dispenser','bebidas sin alcohol','gaseosa','jugo'],
  ARRAY[]::text[]),
('eventos', 'Eventos y logística', '#db2777', 9,
  ARRAY['servicio de salon','evento','eventos','carpa','gazebo','logistica','distribucion','armado de cajas','almacenamiento','deposito','flete'],
  ARRAY['sonido','iluminacion','escenario','pirotecnia','seguridad','vigilancia']),
('libreria', 'Librería, juguetes y kits escolares', '#475569', 10,
  ARRAY['libreria','utiles escolares','kit escolar','kits escolares','mochila','juguete','juguetes','cuaderno'],
  ARRAY['toner','cartucho','impresora','resma'])
ON CONFLICT (id) DO NOTHING;

-- ---------- Datos de cada sociedad ----------
UPDATE sociedades SET razon_social='Real de Catorce S.A.', cuit='30-71229194-6', condicion_iva='Responsable Inscripto',
  domicilio='Ombú 1269, Parque Industrial Burzaco · Lugano 73, Lomas de Zamora', mipyme_vto='2027-07-31',
  objeto_social='Compra, venta, distribución, fabricación, importación y exportación de: alimentos y productos gastronómicos; textiles; colchones, almohadas, muebles y electrodomésticos; herramientas, electricidad y materiales de construcción; librería, higiene personal y juguetes. Servicios de banquetes, viandas o catering, eventos y reparto de alimentos.',
  notas='Nombre de fantasía: Lakota Catering. MiPyME Tramo 1 Comercio. Habilitación municipal de Lomas (Lugano 73) para elaboración y distribución de alimentos para catering. Revisar: tarjetas SENASA de los vehículos y altas vencidas (E. Echeverría, Gral. Pueyrredón, Lanús, Moreno).'
  WHERE id='r14' AND cuit='';
UPDATE sociedades SET razon_social='Ailiel S.A.', cuit='30-71860369-9', condicion_iva='Responsable Inscripto',
  domicilio='Santiago del Estero 1315, CABA · H. Yrigoyen 20042, Longchamps',
  objeto_social='Elaboración, comercialización y suministro de alimentos, comidas, bebidas, banquetes, viandas o catering y eventos; reparto de mercaderías. Fabricación y venta de bienes de consumo: alimentos secos, frescos y congelados, bebidas, limpieza y cuidado personal.',
  notas='Su actividad principal es limpieza, pero todavía no hay ninguna venta de limpieza registrada. Sin códigos propios de carnes ni de frutas y verduras. Falta el certificado MiPyME. El alta de Quilmes vence el 29-dic-2026.'
  WHERE id='ailiel' AND cuit='';
UPDATE sociedades SET razon_social='Villa de Reyes S.A.', cuit='30-71912559-6', condicion_iva='Responsable Inscripto (alta 12/2025)',
  domicilio='Av. Córdoba 1351 piso 6, CABA',
  objeto_social='Igual al de Real de Catorce, más productos de limpieza y cuidado personal: alimentos, textiles, colchones, muebles, electrodomésticos, herramientas, materiales, librería y juguetes. Servicios de banquetes, viandas o catering y reparto de alimentos.',
  notas='Tiene una sola actividad fiscal (alimentos al por mayor). No tiene ningún registro de proveedores, habilitación ni venta. Para presentarse primero hay que darla de alta como proveedor.'
  WHERE id='villa-reyes' AND cuit='';
UPDATE sociedades SET razon_social='Pisabalun S.A.', cuit='30-71877799-9', condicion_iva='Sin constancia',
  domicilio='Juana Manso 1122, piso 4 depto 1, CABA',
  objeto_social='Fabricación, venta y comercialización de bienes de consumo: alimentos secos, frescos y congelados, bebidas, limpieza y cuidado personal, y bolsas de residuo, consorcio, patológicas y para escombros.',
  notas='Solo existe el estatuto: no hay constancia de ARCA, Ingresos Brutos, registros ni ventas. El estatuto no incluye viandas ni catering. El CUIT se leyó de un sello escaneado: verificarlo.'
  WHERE id='pisabalun' AND cuit='';

INSERT INTO sociedad_actividades (id, sociedad_id, origen, codigo, descripcion, principal, fuente) VALUES
('act_r14_01','r14','arca','463199','Venta al por mayor de productos alimenticios n.c.p.',TRUE,'Constancia ARCA 13-04-2026'),
('act_r14_02','r14','arca','562010','Servicios de preparación de comidas para empresas y eventos',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_03','r14','arca','463121','Venta al por mayor de carnes rojas y derivados',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_04','r14','arca','463129','Venta al por mayor de aves, huevos y productos de granja',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_05','r14','arca','463140','Venta al por mayor de frutas, legumbres y hortalizas frescas',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_06','r14','arca','464632','Venta al por mayor de artículos de bazar y menaje',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_07','r14','arca','522099','Servicios de almacenamiento y depósito',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_08','r14','arca','475420','Venta al por menor de colchones y somieres',FALSE,'Constancia ARCA 13-04-2026'),
('act_r14_09','r14','iibb','464920','Venta al por mayor de productos de limpieza',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_10','r14','iibb','464119','Venta al por mayor de textiles',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_11','r14','iibb','465690','Venta al por mayor de muebles e instalaciones',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_12','r14','iibb','464501','Venta al por mayor de electrodomésticos',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_13','r14','iibb','475300','Venta al por menor de electrodomésticos',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_14','r14','iibb','475410','Venta al por menor de muebles para el hogar',FALSE,'Convenio Multilateral 21-09-2026'),
('act_r14_15','r14','iibb','475440','Venta al por menor de bazar',FALSE,'Convenio Multilateral 21-09-2026'),
('act_ail_01','ailiel','arca','464920','Venta al por mayor de materiales y productos de limpieza',TRUE,'Constancia ARCA 30-01-2026'),
('act_ail_02','ailiel','arca','463199','Venta al por mayor de productos alimenticios n.c.p.',FALSE,'Constancia ARCA 30-01-2026'),
('act_ail_03','ailiel','arca','562010','Servicios de preparación de comidas para empresas y eventos',FALSE,'Constancia ARCA 30-01-2026'),
('act_ail_04','ailiel','arca','523090','Servicios de gestión y logística para el transporte de mercaderías',FALSE,'Constancia ARCA 30-01-2026'),
('act_vdr_01','villa-reyes','arca','463199','Venta al por mayor de productos alimenticios n.c.p.',TRUE,'Constancia ARCA 26-12-2025')
ON CONFLICT (id) DO NOTHING;

INSERT INTO sociedad_rubros (sociedad_id, rubro_id, respaldo, vendio, nota) VALUES
('r14','servicio-alimentario','fiscal',TRUE,'SAE en Lanús, Lomas, Brown y Quilmes; viandas y catering en Brown'),
('r14','alimentos-secos','fiscal',TRUE,'Módulos y secos a municipios y a la Provincia'),
('r14','frescos','fiscal',TRUE,'Tiene códigos propios de carnes, aves y verduras'),
('r14','navidenos','fiscal',TRUE,'Cajas navideñas y huevos de Pascua'),
('r14','limpieza','fiscal',FALSE,'Solo en Ingresos Brutos, no en ARCA. Sin ventas'),
('r14','blanqueria','fiscal',TRUE,'Colchones a la Provincia; kit de cama en Lomas'),
('r14','muebles-electro','fiscal',TRUE,'Solo en Ingresos Brutos. Mesas y sillas en Lomas'),
('r14','bazar','fiscal',FALSE,'Cotizó vasos y agua, sin orden de compra'),
('r14','eventos','fiscal',TRUE,'Catering y eventos en Brown; depósito y transporte propio'),
('r14','libreria','objeto',FALSE,'Solo por estatuto'),
('ailiel','servicio-alimentario','fiscal',FALSE,'Cotizó viandas, sin orden de compra'),
('ailiel','alimentos-secos','fiscal',TRUE,'Yerba a la Provincia; módulos junto a Real de Catorce'),
('ailiel','frescos','objeto',FALSE,'Sin códigos de carnes ni verduras; la Provincia no la habilita en carnes'),
('ailiel','navidenos','fiscal',TRUE,'9.043 cajas navideñas en Lomas'),
('ailiel','limpieza','fiscal',FALSE,'Es su actividad principal, pero sin ventas'),
('ailiel','bazar','objeto',FALSE,'Solo bebidas sin alcohol en la Provincia'),
('ailiel','eventos','fiscal',TRUE,'Servicio de salón en Brown; logística y armado de cajas'),
('villa-reyes','alimentos-secos','fiscal',FALSE,'Única actividad inscripta. Sin altas de proveedor'),
('villa-reyes','navidenos','fiscal',FALSE,'Entra por alimentos'),
('villa-reyes','servicio-alimentario','objeto',FALSE,'Solo por estatuto: falta el alta de la actividad'),
('villa-reyes','frescos','objeto',FALSE,'Solo por el código genérico de alimentos'),
('villa-reyes','limpieza','objeto',FALSE,'Solo por estatuto'),
('villa-reyes','blanqueria','objeto',FALSE,'Solo por estatuto'),
('villa-reyes','muebles-electro','objeto',FALSE,'Solo por estatuto'),
('villa-reyes','libreria','objeto',FALSE,'Solo por estatuto'),
('pisabalun','limpieza','objeto',FALSE,'Bolsas de residuos expresas en el estatuto. Sin alta fiscal comprobada'),
('pisabalun','alimentos-secos','objeto',FALSE,'Solo por estatuto'),
('pisabalun','frescos','objeto',FALSE,'Solo por estatuto'),
('pisabalun','navidenos','objeto',FALSE,'Solo por estatuto')
ON CONFLICT DO NOTHING;

INSERT INTO fuentes (id, nombre, url, tipo) VALUES
('manual', 'Carga a mano', '', 'manual'),
('planilla-comercial', 'Planilla de búsquedas de Comercial', '', 'planilla')
ON CONFLICT (id) DO NOTHING;
