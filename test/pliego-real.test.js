// Lector de pliegos contra pliegos reales, con el texto TAL COMO lo saca el navegador
// (números partidos, sílabas sueltas, páginas ilegibles). Los fixtures son documentos públicos.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { analizar, normalizarTexto } = require('../lib/pliego');

const lanus = analizar(require('./fixtures/pliego-lanus.json'));
const sanIsidro = analizar(require('./fixtures/pliego-sanisidro.json'));
const ids = (lista) => lista.map(x => x.id);
const textos = (s) => s.requisitos.map(r => r.texto).join(' | ');

describe('normalizarTexto: repara el texto partido', () => {
    test('números de proceso, fechas y horas', () => {
        assert.strictEqual(normalizarTexto('LICITACION N° 1 8 /202 6'), 'LICITACION N° 18/2026');
        assert.strictEqual(normalizarTexto('APERTURA: 07 / 0 7 /202 6 a las 1 0 :00 horas'), 'APERTURA: 07/07/2026 a las 10:00 horas');
        assert.strictEqual(normalizarTexto('18 / 0 6 A 29 / 0 6'), '18/06 A 29/06');
    });
    test('importes', () => {
        assert.strictEqual(normalizarTexto('VALOR PLIEGO: $ 2 0 0.000,00'), 'VALOR PLIEGO: $ 200.000,00');
        assert.strictEqual(normalizarTexto('$ 489 . 600 . 000 , 0 0'), '$ 489.600.000,00');
    });
    test('sílabas sueltas (ligaduras fi y fl)', () => {
        assert.strictEqual(normalizarTexto('balance certi fi cado'), 'balance certificado');
        assert.strictEqual(normalizarTexto('presupuesto o fi cial'), 'presupuesto oficial');
        assert.strictEqual(normalizarTexto('re fl ejen una variación'), 'reflejen una variación');
        assert.strictEqual(normalizarTexto('día y hora fi jados'), 'día y hora fijados');
        assert.strictEqual(normalizarTexto('la fi rma del oferente'), 'la firma del oferente');
        assert.strictEqual(normalizarTexto('certiﬁcado'), 'certificado');
    });
    test('un texto bien escrito queda igual', () => {
        for (const t of ['$ 180.000.000,00 y 30 días', 'el 5 % de $ 1.000 en 3 cuotas', 'Ley 24.557, art. 3 y 4',
            'entre 10 y 20 días hábiles', 'Licitación Pública N° 25/2026', 'a las 10:00 horas del 7 de julio de 2026',
            'renglones 1 2 3 y 4', 'el fin del plazo', 'al final del contrato']) {
            assert.strictEqual(normalizarTexto(t), t);
        }
    });
});

describe('Pliego unificado de Lanús (texto del navegador)', () => {
    test('carátula: proceso, apertura, valor del pliego y presupuesto', () => {
        assert.strictEqual(lanus.version, 2);
        assert.strictEqual(lanus.datos.proceso.valor, 'Licitación Pública 18/2026');
        assert.strictEqual(lanus.datos.apertura.valor, '2026-07-07');
        assert.strictEqual(lanus.datos.apertura.hora, '10:00');
        assert.strictEqual(lanus.datos.valorPliego.valor, 200000);
        assert.strictEqual(lanus.datos.presupuesto.valor, 489600000);
    });
    test('"No habrá redeterminación" no es un pedido: es precio fijo', () => {
        assert.ok(!ids(lanus.pide).includes('redeterminacion'));
        assert.ok(ids(lanus.negadas).includes('redeterminacion'));
        const fijo = lanus.pide.find(p => p.id === 'precio-fijo');
        assert.ok(fijo && fijo.alerta);
        assert.match(fijo.cita.texto, /No habrá redeterminacion/);
    });
    test('adjudicación global: no aparece "por renglón"', () => {
        assert.strictEqual(lanus.datos.adjudicacion.valor, 'global');
        assert.ok(!ids(lanus.pide).includes('por-renglon'));
        assert.ok(ids(lanus.pide).includes('adjudicacion-global'));
    });
    test('seguros detectados', () => {
        assert.ok(ids(lanus.pide).includes('seguros'));
    });
    test('garantías: manda el particular y se muestra el valor del general', () => {
        assert.strictEqual(lanus.datos.garantiaOferta.valor, '5 %');
        assert.strictEqual(lanus.datos.baseGarantiaOferta.valor, 'presupuesto oficial');
        assert.strictEqual(lanus.datos.garantiaContrato.valor, '5 %');
        assert.strictEqual(lanus.datos.garantiaContrato.origen, 'particular');
        assert.deepStrictEqual(lanus.datos.garantiaContrato.alternativas.map(a => [a.valor, a.origen]), [['10 %', 'general']]);
        assert.ok(lanus.avisos.some(a => a.includes('porcentajes distintos')));
    });
    test('formas de garantía: el particular remite al general, valen las tres del general', () => {
        assert.deepStrictEqual([...lanus.datos.formasGarantia.formas].sort(),
            ['efectivo o depósito', 'fianza o aval bancario', 'seguro de caución']);
        assert.strictEqual(lanus.datos.formasGarantia.origen, 'general');
    });
    test('mantenimiento de oferta, consultas e impugnaciones', () => {
        assert.strictEqual(lanus.datos.mantenimientoOferta.dias, 30);
        assert.strictEqual(lanus.datos.mantenimientoOferta.renovacion, true);
        assert.strictEqual(lanus.datos.consultas.valor, 'hasta 3 días antes de la apertura');
        assert.strictEqual(lanus.datos.impugnaciones.valor, '3 días · depósito 3 % de la oferta');
    });
    test('la lista de papeles incluye los del pliego particular', () => {
        const delParticular = lanus.requisitos.filter(r => r.origen === 'particular');
        assert.ok(delParticular.length >= 10);
        const t = textos(lanus);
        assert.match(t, /Constancia de adquisición del pliego/);
        assert.match(t, /libre deuda alimentaria/);
        assert.match(t, /juicios pendientes/);
        assert.match(t, /propuesta económica/);
        assert.ok(lanus.requisitos.every(r => r.archivo && r.pagina && r.id));
    });
    test('avisa las páginas que no se pudieron leer', () => {
        assert.deepStrictEqual(lanus.paginasIlegibles.map(p => p.pagina), [41, 42, 43]);
        assert.ok(lanus.avisos.some(a => a.includes('No se pudo leer el texto de las páginas 41, 42, 43')));
    });
    test('"no encontrado" reemplaza a "no pide"', () => {
        assert.deepStrictEqual(lanus.noPide, []);
        assert.ok(ids(lanus.noEncontrado).includes('balances'));
    });
});

describe('Pliego de San Isidro en tres archivos (texto del navegador)', () => {
    test('datos de la carátula', () => {
        assert.strictEqual(sanIsidro.datos.proceso.valor, 'Licitación Pública 25/2026');
        assert.strictEqual(sanIsidro.datos.presupuesto.valor, 180000000);
        assert.strictEqual(sanIsidro.datos.valorPliego.valor, 0);
        assert.strictEqual(sanIsidro.datos.apertura, null);
        assert.ok(sanIsidro.avisos.some(a => a.includes('decreto de llamado o la carátula')));
    });
    test('balances detectados aunque el texto venga partido ("certi fi cado")', () => {
        assert.ok(ids(sanIsidro.pide).includes('balances'));
    });
    test('"Art. 12" no es ART: seguros no se da por pedido', () => {
        assert.ok(!ids(sanIsidro.pide).includes('seguros'));
    });
    test('adjudicación global', () => {
        assert.strictEqual(sanIsidro.datos.adjudicacion.valor, 'global');
        assert.strictEqual(sanIsidro.datos.adjudicacion.origen, 'particular');
        assert.ok(!ids(sanIsidro.pide).includes('por-renglon'));
    });
    test('multa: la del particular, con la del general como alternativa', () => {
        const m = sanIsidro.datos.multa;
        assert.strictEqual(m.valor, '0,25 % por día');
        assert.strictEqual(m.origen, 'particular');
        assert.deepStrictEqual(m.alternativas.map(a => [a.valor, a.origen]), [['1 % por día', 'general']]);
        assert.ok(m.alternativas[0].cita.texto.includes('Multa del 1%'));
        assert.ok(sanIsidro.avisos.some(a => a.startsWith('Multa:') && a.includes('Manda el particular')));
    });
    test('garantía de oferta: sobre la oferta, y solo caución o fianza', () => {
        assert.strictEqual(sanIsidro.datos.garantiaOferta.valor, '5 %');
        assert.strictEqual(sanIsidro.datos.baseGarantiaOferta.valor, 'oferta');
        assert.strictEqual(sanIsidro.datos.garantiaContrato.valor, '20 %');
        assert.deepStrictEqual(sanIsidro.datos.formasGarantia.formas, ['seguro de caución', 'fianza o aval bancario']);
    });
    test('mantenimiento de oferta 90 días corridos, con renovación automática', () => {
        const m = sanIsidro.datos.mantenimientoOferta;
        assert.strictEqual(m.valor, '90 días corridos');
        assert.strictEqual(m.dias, 90);
        assert.strictEqual(m.unidad, 'corridos');
        assert.strictEqual(m.renovacion, true);
    });
    test('consultas e impugnaciones', () => {
        assert.strictEqual(sanIsidro.datos.consultas.dias, 3);
        assert.strictEqual(sanIsidro.datos.impugnaciones.plazo, '2 días hábiles');
        assert.strictEqual(sanIsidro.datos.impugnaciones.deposito, 'depósito 3 % del presupuesto oficial');
    });
    test('plazo y pago salen del particular', () => {
        assert.strictEqual(sanIsidro.datos.plazo.valor, '8 meses');
        assert.strictEqual(sanIsidro.datos.pago.valor, '30 a 60 días');
    });
    test('papeles: suma general y particular, sin los factores de la redeterminación', () => {
        const t = textos(sanIsidro);
        assert.doesNotMatch(t, /El precio de los insumos|costo de la mano de obra|amortización/i);
        assert.match(t, /Un ejemplar firmado y sellado del Pliego/);
        assert.match(t, /último balance certificado/);
        assert.match(t, /haber provisto bienes\/servicios similares/);
        assert.match(t, /Planilla de Cotización/);
        assert.ok(sanIsidro.requisitos.some(r => r.origen === 'general'));
        assert.strictEqual(sanIsidro.requisitos.filter(r => r.origen === 'particular').length, 4);
        assert.strictEqual(new Set(sanIsidro.requisitos.map(r => r.texto)).size, sanIsidro.requisitos.length);
    });
});

describe('Reglas nuevas, casos cortos', () => {
    const leer = (...paginas) => analizar([{ nombre: 'pliego.pdf', paginas }]);
    test('"Art. 12" o "art. 5" no son ART; "A.R.T." y "ART" sola sí', () => {
        assert.ok(!ids(leer('Vencido el plazo del Art. 12 se abrirán las ofertas. Ver ART. 5 del pliego.').pide).includes('seguros'));
        assert.ok(ids(leer('El personal deberá contar con cobertura de A.R.T. vigente.').pide).includes('seguros'));
        assert.ok(ids(leer('Presentar certificado de cobertura de ART del personal afectado.').pide).includes('seguros'));
    });
    test('una exigencia negada no va en "pide"', () => {
        const s = leer('ARTICULO 9: VISITA DE OBRA. No se exigirá visita obligatoria para este llamado.');
        assert.ok(!ids(s.pide).includes('visita'));
        assert.ok(ids(s.negadas).includes('visita'));
    });
    test('adjudicación por renglón: recién ahí aparece la señal', () => {
        const s = leer('La adjudicación se hará por renglón, pudiendo resultar más de un adjudicatario.');
        assert.strictEqual(s.datos.adjudicacion.valor, 'por renglón');
        assert.ok(ids(s.pide).includes('por-renglon'));
        // "cotizar por renglón" no dice cómo se adjudica
        const t = leer('El oferente deberá cotizar por renglón el precio unitario.');
        assert.strictEqual(t.datos.adjudicacion, null);
        assert.ok(!ids(t.pide).includes('por-renglon'));
        assert.ok(ids(t.noEncontrado).includes('adjudicacion'));
    });
    test('formas de garantía: no se listan las que el pliego no nombra', () => {
        const s = leer('La garantía de oferta podrá constituirse de las siguientes formas: a) seguro de caución; b) fianza bancaria. No se aceptarán pagarés.');
        assert.deepStrictEqual(s.datos.formasGarantia.formas, ['seguro de caución', 'fianza o aval bancario']);
    });
});
