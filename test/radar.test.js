// Radar: zona, puntaje fuera de zona y rubros que se asignaban mal.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { zonaDe, evaluar, clasificar, crearUbicador } = require('../lib/radar');

// Rubros como quedan en la base: los de la migración 007 más los ajustes 009 y 010
function cargarRubros() {
    const leer = (n) => fs.readFileSync(path.join(__dirname, '..', 'db', 'migraciones', n), 'utf8').replace(/^\s*--.*$/gm, '');
    const lista = (t) => [...t.matchAll(/'([^']*)'/g)].map(m => m[1]);
    const alta = leer('007_gestion_datos.sql').split('INSERT INTO rubros')[1].split('ON CONFLICT')[0];
    const rubros = [...alta.matchAll(/\('([a-z-]+)',\s*'[^']*',\s*'#\w+',\s*\d+,\s*ARRAY\[([^\]]*)\],\s*ARRAY\[([^\]]*)\]/g)]
        .map(m => ({ id: m[1], palabras: lista(m[2]), excluir: lista(m[3]) }));
    for (const st of (leer('009_rubros_ajuste.sql') + leer('010_rubros_ajuste2.sql')).split(';')) {
        const u = st.match(/UPDATE rubros SET (\w+) =[\s\S]*id = '([^']+)'/);
        if (!u) continue;
        const r = rubros.find(x => x.id === u[2]);
        const quita = st.match(/array_remove\(\w+, '([^']+)'\)/);
        if (quita) r[u[1]] = r[u[1]].filter(p => p !== quita[1]);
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
