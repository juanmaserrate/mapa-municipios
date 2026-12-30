// Radar: zona, puntaje fuera de zona y rubros que se asignaban mal.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { zonaDe, evaluar, clasificar, crearUbicador, ambitoDe, claveUnion, mismoProceso, sinCorreosNiEnlaces, hoyIso } = require('../lib/radar');

// Rubros como quedan en la base: los de la migración 007 más los ajustes 009 a 012
function cargarRubros() {
    const leer = (n) => fs.readFileSync(path.join(__dirname, '..', 'db', 'migraciones', n), 'utf8').replace(/^\s*--.*$/gm, '');
    const lista = (t) => [...t.matchAll(/'([^']*)'/g)].map(m => m[1]);
    const alta = leer('007_gestion_datos.sql').split('INSERT INTO rubros')[1].split('ON CONFLICT')[0];
    const rubros = [...alta.matchAll(/\('([a-z-]+)',\s*'[^']*',\s*'#\w+',\s*\d+,\s*ARRAY\[([^\]]*)\],\s*ARRAY\[([^\]]*)\]/g)]
        .map(m => ({ id: m[1], palabras: lista(m[2]), excluir: lista(m[3]) }));
    for (const st of (leer('009_rubros_ajuste.sql') + leer('010_rubros_ajuste2.sql') + leer('011_rubros_ajuste3.sql') + leer('012_jurisdiccion_y_recorrido.sql')).split(';')) {
        const u = st.match(/UPDATE rubros SET (\w+) =[\s\S]*id = '([^']+)'/);
        if (!u) continue;
        const r = rubros.find(x => x.id === u[2]);
        // Puede haber varios array_remove anidados en la misma sentencia
        const quita = st.includes('array_remove(') ? [...st.split('||')[0].matchAll(/, '([^']+)'\)/g)].map(m => m[1]) : [];
        if (quita.length) r[u[1]] = r[u[1]].filter(p => !quita.includes(p));
        const suma = st.match(/\|\| ARRAY\[([^\]]*)\]/);
        if (suma) r[u[1]] = r[u[1]].concat(lista(suma[1]));
    }
    return rubros;
}

const nacion = (organismo, objeto = 'Elementos de limpieza') => ({ jurisdiccion: 'Nación', organismo, objeto });

describe('Zona', () => {
    test('en zona: municipio, CABA y Provincia', () => {
        assert.strictEqual(zonaDe({ municipio_id: 1, jurisdiccion: 'LANÚS' }).tipo, 'zona');
        assert.deepStrictEqual(zonaDe({ jurisdiccion: 'CABA' }), { tipo: 'zona', provincia: 'CABA' });
        assert.strictEqual(zonaDe({ jurisdiccion: 'Buenos Aires' }).tipo, 'zona');
        assert.strictEqual(zonaDe({ jurisdiccion: 'PBAC' }).tipo, 'zona');
    });

    test('fuera: otra provincia en la jurisdicción o clara en el organismo', () => {
        assert.deepStrictEqual(zonaDe({ jurisdiccion: 'Córdoba' }), { tipo: 'fuera', provincia: 'Córdoba' });
        assert.strictEqual(zonaDe({ jurisdiccion: 'Gob. Corrientes' }).provincia, 'Corrientes');
        assert.strictEqual(zonaDe({ jurisdiccion: 'Tierra del Fuego' }).tipo, 'fuera');
        assert.strictEqual(zonaDe(nacion('Comando de Brigada de Monte III (Chaco)')).provincia, 'Chaco');
        assert.strictEqual(zonaDe(nacion('Ejercito - Comando de Brigada de Monte XII')).provincia, 'Misiones');
        assert.strictEqual(zonaDe(nacion('Hospital Militar Regional Córdoba')).provincia, 'Córdoba');
        assert.strictEqual(zonaDe(nacion('Gendarmeria - ESCUADRÓN 53 JUJUY')).provincia, 'Jujuy');
    });

    test('un nombre de calle no es una provincia', () => {
        assert.strictEqual(zonaDe({ municipio_id: 1, jurisdiccion: 'Mun. Lanús', objeto: 'Viandas para la escuela de Santa Fe 1234 y Córdoba' }).tipo, 'zona');
        assert.strictEqual(zonaDe(nacion('Ministerio de Salud', 'Entrega en calle San Luis 50, Buenos Aires')).tipo, 'incierta');
    });

    test('Nación sin lugar es incierta', () => {
        assert.deepStrictEqual(zonaDe(nacion('INDEC')), { tipo: 'incierta', provincia: null });
    });
});

describe('Puntaje según la zona', () => {
    const ctx = {
        sociedades: [{ id: 'a' }],
        socRubros: [{ sociedad_id: 'a', rubro_id: 'limpieza', respaldo: 'fiscal', vendio: true }],
        inscripciones: []
    };
    const aviso = (extra) => ({ rubro_id: 'limpieza', presupuesto: 600e6, fecha_apertura: '2999-01-01', ...extra });

    test('fuera de zona: puntaje bajo, razón clara y nadie queda lista', () => {
        const r = evaluar(aviso({ jurisdiccion: 'Córdoba' }), ctx);
        assert.ok(r.puntaje <= 25);
        assert.strictEqual(r.porSociedad[0].situacion, 'fuera-zona');
        assert.strictEqual(r.razones[0].texto, 'Es en Córdoba, fuera de nuestra zona');
    });

    test('Nación sin lugar: igual que antes, pero avisa que hay que confirmar', () => {
        const r = evaluar(aviso(nacion('INDEC')), ctx);
        assert.strictEqual(r.porSociedad[0].situacion, 'lista');
        assert.ok(r.puntaje > 25);
        assert.ok(r.razones.some(z => /confirmar el lugar de entrega/.test(z.texto)));
    });

    test('una compra de Nación no pide alta municipal aunque tenga un municipio mal deducido', () => {
        const r = evaluar(aviso({ ...nacion('Línea General San Martín'), municipio_id: 66 }), ctx);
        assert.strictEqual(r.porSociedad[0].alta, 'no-aplica');
    });
});

describe('Municipio', () => {
    const ubicar = crearUbicador([{ id: 1, nombre: 'Monte' }, { id: 2, nombre: 'Campana' }, { id: 3, nombre: 'General San Martín' }]);

    test('frases que no hablan del municipio', () => {
        assert.strictEqual(ubicar('Comando de Brigada de Monte III'), null);
        assert.strictEqual(ubicar('Artillería de Campaña 601'), null);
        assert.strictEqual(ubicar('Venta de material - Línea General San Martín'), null);
        assert.strictEqual(ubicar('Municipalidad de Monte'), 1);
        assert.strictEqual(ubicar('Campana'), 2);
    });
});

describe('Rubros corregidos', () => {
    const rubros = cargarRubros();
    const rubro = (t) => clasificar(t, rubros).rubroId;

    test('lo que no es de la empresa queda sin rubro', () => {
        for (const t of [
            'RECARGA DE GAS A GRANEL (ZEPELIN)',
            'ALQUILERES: ALQUILER DE EQUIPOS VIALES - EXCAVADORA. COM',
            'EJECUCION DE TAREAS PARA INSTALACION TERMOMECANICA PARA SALON DE EVENTOS',
            'Adquisición de Equipos y Accesorios - LNC INAME Administración Nacional de Medicamentos, Alimentos y Tecnología Médica - ANMAT - Dirección de Compras, Suministros, Logística y Arquitectura',
            'ALIMENTO PARA PERROS',
            'ADQUISICIÓN DE ALIMENTO Y VIRUTA PARA ANIMALES DE LABORATORIO',
            'Adquisición de Bolsas de Nutrición Parenteral',
            'ADQUISICIÓN DE PRODUCTOS MEDICOS DESCARTABLES PARA EL HOSPITAL MILITAR',
            'Venta de material rodante - Belgrano Cargas y Logística S.A.',
            'Provisión y distribución en el Ámbito Nacional de Tezepelumab 210 mg'
        ]) assert.strictEqual(rubro(t), null, t);
    });

    test('lo que cambia de rubro', () => {
        assert.strictEqual(rubro('Servicio de Alimentacion y abastecimiento'), 'servicio-alimentario');
        assert.strictEqual(rubro('Adquisicion de mallas y bermudas para la colonia municipal'), 'blanqueria');
        assert.strictEqual(rubro('ADQUISICION DE PAN FRANCES CON DESTINO A LOS COMEDORES MUNICIPALES'), 'frescos');
        assert.strictEqual(rubro('Adquisición de Equipos de Aire Acondicionado Split'), 'muebles-electro');
    });

    test('lo que estaba bien sigue igual', () => {
        assert.strictEqual(rubro('Graneles CDIFI x 3 meses'), 'alimentos-secos');
        assert.strictEqual(rubro('SAE ZONA 1'), 'servicio-alimentario');
        assert.strictEqual(rubro('COMPRA Y DISTRIBUCION DE ARTICULOS DE LIMPIEZA'), 'limpieza');
        assert.strictEqual(rubro('Provisión y distribución de alimentos'), 'alimentos-secos');
    });
});

describe('Correos y páginas web no dicen qué se compra', () => {
    const rubros = cargarRubros();
    const rubro = (t) => clasificar(t, rubros).rubroId;

    test('se sacan del texto antes de buscar el rubro', () => {
        const limpio = sinCorreosNiEnlaces('Consultas a compras@aguas.com.ar o en www.munilanus.gob.ar/licitaciones y https://pbac.cgp.gba.gov.ar');
        assert.ok(!/aguas|munilanus|pbac|\.com|gob/.test(limpio), limpio);
        assert.match(limpio, /Consultas a/);
    });

    test('un ".com" o un "almacén" suelto no arman un rubro', () => {
        assert.strictEqual(rubro('REPARACION DE BOMBA CENTRIFUGA - consultas: compras@aguasbonaerenses.com.ar'), null);
        assert.strictEqual(rubro('Mantenimiento de ascensores. Pliegos en www.hospital.com.ar'), null);
        assert.strictEqual(rubro('Reparación de estanterías del Servicio de Almacén'), null);
        assert.strictEqual(rubro('Adquisición de Art. de Aseo Personal a requerimiento del Área de Almacenes y Depósitos del Hospital'), null);
    });

    test('las siglas del SAE en la planilla de Comercial siguen entrando', () => {
        assert.strictEqual(rubro('COM Marzo- Mayo 2026 Dirección Gral. de Cultura y Educación'), 'servicio-alimentario');
        assert.strictEqual(rubro('DM  Junio- Agosto 2026'), 'servicio-alimentario');
        assert.strictEqual(rubro('DM- COM (Cofex, Ricci, Lococo)'), 'servicio-alimentario');
        assert.strictEqual(rubro('ADQUISICION DE ARTICULOS DE ALMACEN'), 'alimentos-secos');
    });
});

describe('Jurisdicción: con qué reglas se compra', () => {
    test('un hospital provincial o un Consejo Escolar no son compras municipales', () => {
        assert.strictEqual(ambitoDe({ municipio_id: 5, jurisdiccion: 'La Plata', organismo: 'H.I.G.A. San Martín' }), 'provincia');
        assert.strictEqual(ambitoDe({ municipio_id: 5, jurisdiccion: 'La Plata', organismo: 'HIGA San Martín' }), 'provincia');
        assert.strictEqual(ambitoDe({ municipio_id: 5, organismo: 'Hospital Interzonal General de Agudos' }), 'provincia');
        assert.strictEqual(ambitoDe({ municipio_id: 9, organismo: 'Consejo Escolar de Lanús' }), 'provincia');
        assert.strictEqual(ambitoDe({ municipio_id: 9, organismo: 'Ministerio de Salud' }), 'provincia');
    });

    test('municipio, Nación, Ciudad y lo que no se sabe', () => {
        assert.strictEqual(ambitoDe({ municipio_id: 9, jurisdiccion: 'Mun. Lanús' }), 'municipio');
        assert.strictEqual(ambitoDe({ fuente_id: 'comprar', organismo: 'Ejército Argentino' }), 'nacion');
        assert.strictEqual(ambitoDe({ jurisdiccion: 'Nación' }), 'nacion');
        assert.strictEqual(ambitoDe({ jurisdiccion: 'CABA' }), 'caba');
        assert.strictEqual(ambitoDe({ jurisdiccion: 'Buenos Aires' }), 'provincia');
        assert.strictEqual(ambitoDe({ organismo: 'Cooperativa de Obras' }), null);
    });

    test('lo que corrigió una persona manda', () => {
        assert.strictEqual(ambitoDe({ ambito: 'municipio', municipio_id: 9, organismo: 'Consejo Escolar de Lanús' }), 'municipio');
        assert.strictEqual(ambitoDe({ ambito: 'provincia', fuente_id: 'comprar' }), 'provincia');
    });
});

describe('La regla de "lista"', () => {
    const dia = (n) => { const d = new Date(hoyIso() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const base = {
        sociedades: [{ id: 'a' }],
        socRubros: [{ sociedad_id: 'a', rubro_id: 'limpieza', respaldo: 'fiscal', vendio: false }]
    };
    const muni = (extra) => ({ rubro_id: 'limpieza', municipio_id: 9, jurisdiccion: 'Mun. Lanús', fecha_apertura: dia(20), ...extra });
    const alta = (extra) => ({ ...base, inscripciones: [{ sociedad_id: 'a', municipio_id: 9, estado: 'inscripto', ...extra }], registros: [] });

    test('alta vigente que llega a la apertura: lista', () => {
        const r = evaluar(muni(), alta({ fecha_vto: dia(60) }));
        assert.strictEqual(r.porSociedad[0].situacion, 'lista');
        assert.strictEqual(r.porSociedad[0].alta, 'vigente');
        assert.strictEqual(evaluar(muni(), alta({ sin_vto: true })).porSociedad[0].situacion, 'lista');
    });

    test('alta que vence antes de la apertura: no está lista, hay que renovar', () => {
        const r = evaluar(muni(), alta({ fecha_vto: dia(15) }));
        assert.strictEqual(r.porSociedad[0].situacion, 'renovar');
        assert.strictEqual(r.porSociedad[0].alta, 'vence-antes');
        assert.strictEqual(r.porSociedad[0].antesDeApertura, 5);
        assert.ok(r.razones.some(z => /vence 5 días antes de la apertura/.test(z.texto)));
        assert.ok(!r.razones.some(z => /lista para presentarse/.test(z.texto)));
    });

    test('alta vencida o sin alta: no está lista', () => {
        assert.strictEqual(evaluar(muni(), alta({ fecha_vto: dia(-3) })).porSociedad[0].situacion, 'sin-alta');
        assert.strictEqual(evaluar(muni(), { ...base, inscripciones: [], registros: [] }).porSociedad[0].situacion, 'sin-alta');
    });

    test('trámite iniciado: puede ofertar, falta la credencial', () => {
        const r = evaluar(muni(), alta({ estado: 'por-iniciar' }));
        assert.strictEqual(r.porSociedad[0].situacion, 'falta-credencial');
        assert.ok(r.razones.some(z => /Puede ofertar, falta la credencial/.test(z.texto)));
        const lista = evaluar(muni(), alta({ fecha_vto: dia(60) }));
        assert.ok(r.puntaje < lista.puntaje);
    });

    test('Provincia mira el Registro de Proveedores PBA, no el alta municipal', () => {
        const hospital = muni({ organismo: 'Hospital Interzonal General de Agudos Evita' });
        const conAltaMunicipal = alta({ fecha_vto: dia(60) });
        const r = evaluar(hospital, conAltaMunicipal);
        assert.strictEqual(r.ambito, 'provincia');
        assert.strictEqual(r.registro, 'pba');
        assert.strictEqual(r.porSociedad[0].situacion, 'sin-alta');
        assert.ok(r.razones.some(z => /Registro de Proveedores PBA/.test(z.texto)));
        const conRegistro = { ...conAltaMunicipal, registros: [{ sociedad_id: 'a', registro: 'pba', estado: 'vigente', fecha_vto: dia(90) }] };
        assert.strictEqual(evaluar(hospital, conRegistro).porSociedad[0].situacion, 'lista');
        const enTramite = { ...conAltaMunicipal, registros: [{ sociedad_id: 'a', registro: 'pba', estado: 'en-tramite' }] };
        assert.strictEqual(evaluar(hospital, enTramite).porSociedad[0].situacion, 'falta-credencial');
    });

    test('Nación mira SICOPRO', () => {
        const op = { rubro_id: 'limpieza', fuente_id: 'comprar', jurisdiccion: 'Nación', organismo: 'INDEC', fecha_apertura: dia(20) };
        assert.strictEqual(evaluar(op, { ...base, inscripciones: [], registros: [] }).porSociedad[0].situacion, 'sin-alta');
        assert.strictEqual(evaluar(op, { ...base, inscripciones: [], registros: [{ sociedad_id: 'a', registro: 'sicopro', estado: 'vigente', sin_vto: true }] }).porSociedad[0].situacion, 'lista');
    });

    test('sin saber quién compra no se da por lista', () => {
        const r = evaluar({ rubro_id: 'limpieza', organismo: 'Cooperativa de Obras', fecha_apertura: dia(20) }, { ...base, inscripciones: [], registros: [] });
        assert.strictEqual(r.porSociedad[0].situacion, 'sin-definir');
        assert.ok(r.razones.some(z => /Falta definir la jurisdicción/.test(z.texto)));
    });

    test('el estatuto solo no alcanza', () => {
        const ctx = { ...alta({ fecha_vto: dia(60) }), socRubros: [{ sociedad_id: 'a', rubro_id: 'limpieza', respaldo: 'estatuto' }] };
        assert.strictEqual(evaluar(muni(), ctx).porSociedad[0].situacion, 'sin-rubro');
    });
});

describe('El mismo proceso traído por dos fuentes', () => {
    test('misma clave aunque el número venga escrito distinto', () => {
        const a = { municipio_id: 12, numero: '3/2026', fecha_apertura: '2026-12-10' };
        assert.strictEqual(claveUnion(a), 'm12|3/2026');
        assert.strictEqual(claveUnion({ municipio_id: 12, numero: '03/26' }), 'm12|3/2026');
        assert.strictEqual(claveUnion({ municipio_id: 12, numero: 'N° 3', fecha_apertura: '2026-12-10' }), 'm12|3/2026');
        assert.strictEqual(claveUnion({ municipioId: 12, numero: '3-2026', fechaApertura: '2026-12-10' }), 'm12|3/2026');
    });

    test('sin número o sin lugar no se une nada', () => {
        assert.strictEqual(claveUnion({ municipio_id: 12, numero: '' }), null);
        assert.strictEqual(claveUnion({ numero: '3/2026' }), null);
    });

    test('otro municipio, otro año u otro tipo de proceso son procesos distintos', () => {
        const a = { municipio_id: 12, numero: '3/2026', tipo: 'Licitación Pública' };
        assert.strictEqual(mismoProceso(a, { municipio_id: 12, numero: '03/26', tipo: 'LICITACION PUBLICA' }), true);
        assert.strictEqual(mismoProceso(a, { municipio_id: 12, numero: '3/2026', tipo: '' }), true);
        assert.strictEqual(mismoProceso(a, { municipio_id: 13, numero: '3/2026', tipo: 'Licitación Pública' }), false);
        assert.strictEqual(mismoProceso(a, { municipio_id: 12, numero: '3/2027', tipo: 'Licitación Pública' }), false);
        assert.strictEqual(mismoProceso(a, { municipio_id: 12, numero: '3/2026', tipo: 'Licitación Privada' }), false);
    });

    test('sin municipio se compara la jurisdicción escrita', () => {
        assert.strictEqual(mismoProceso({ jurisdiccion: 'Ministerio de Salud', numero: '45/2026' }, { jurisdiccion: 'MINISTERIO DE SALUD', numero: '45/26' }), true);
        assert.strictEqual(mismoProceso({ jurisdiccion: 'Ministerio de Salud', numero: '45/2026' }, { jurisdiccion: 'Ministerio de Seguridad', numero: '45/2026' }), false);
    });
});
