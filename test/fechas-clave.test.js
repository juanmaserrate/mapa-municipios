// Fechas clave de una licitación según la jurisdicción.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const F = require('../js/fechas-clave');

const fecha = (lista, id) => lista.find(x => x.id === id);

describe('Días hábiles', () => {
    test('saltea fines de semana y feriados nacionales', () => {
        assert.strictEqual(F.esHabil('2027-03-22'), true);     // lunes
        assert.strictEqual(F.esHabil('2027-03-20'), false);    // sábado
        assert.strictEqual(F.esHabil('2027-03-24'), false);    // feriado
        assert.strictEqual(F.sumarHabiles('2027-03-23', 1), '2027-03-25');   // el 24 es feriado
        assert.strictEqual(F.sumarHabiles('2027-03-25', 1), '2027-03-29');   // viernes 26 feriado + fin de semana
        assert.strictEqual(F.sumarHabiles('2027-03-15', -1), '2027-03-12');  // lunes -> viernes anterior
        assert.strictEqual(F.sumarCorridos('2027-01-31', 1), '2027-02-01');
    });
});

describe('Régimen sugerido', () => {
    test('Provincia depende de la fecha del llamado', () => {
        assert.strictEqual(F.regimenSugerido('provincia', '2026-12-20', '2027-02-10'), 'pba-59');
        assert.strictEqual(F.regimenSugerido('provincia', '2027-01-04', '2027-02-10'), 'pba-2147');
        assert.strictEqual(F.regimenSugerido('provincia', '', '2027-02-10'), 'pba-2147');
        assert.strictEqual(F.regimenSugerido('provincia', '', ''), '');
    });
    test('Nación, municipio y Ciudad', () => {
        assert.strictEqual(F.regimenSugerido('nacion'), 'nacion-1030');
        assert.strictEqual(F.regimenSugerido('municipio'), 'municipal');
        assert.strictEqual(F.regimenSugerido('caba'), '');
    });
});

describe('Fechas clave', () => {
    test('Provincia con el Decreto 2147: se calculan desde la apertura', () => {
        const l = F.calcularFechasClave({ jurisdiccion: 'provincia', regimen: 'pba-2147', fechaApertura: '2027-03-15' });
        assert.strictEqual(fecha(l, 'impugnacionPliego').fecha, '2027-03-12');
        // 30 días hábiles desde el lunes 15-mar-2027, con feriados 24-mar, 26-mar y 2-abr
        assert.strictEqual(fecha(l, 'vencimientoOferta').fecha, F.sumarHabiles('2027-03-15', 30));
        assert.strictEqual(fecha(l, 'vencimientoOferta').fecha, '2027-04-29');
        assert.strictEqual(fecha(l, 'avisoNoRenovar').fecha, F.sumarHabiles('2027-04-29', -10));
        assert.strictEqual(fecha(l, 'consultas').fecha, null);
        assert.match(fecha(l, 'impugnacionPreadjudicacion').falta, /preadjudicación/);
        for (const x of l.filter(y => y.fecha)) assert.ok(x.regla, x.id + ' tiene que decir con qué regla salió');
    });

    test('Provincia: las que dependen de una notificación salen al cargarla', () => {
        const l = F.calcularFechasClave({ regimen: 'pba-2147', fechaApertura: '2027-03-15',
            fechasClave: { hitos: { notificacionPreadjudicacion: '2027-05-03', notificacionAdjudicacion: '2027-05-10', factura: '2027-07-01' } } });
        assert.strictEqual(fecha(l, 'impugnacionPreadjudicacion').fecha, '2027-05-06');
        assert.strictEqual(fecha(l, 'garantiaCumplimiento').fecha, '2027-05-19');
        assert.strictEqual(fecha(l, 'topeOrdenCompra').fecha, '2027-07-09');
        assert.strictEqual(fecha(l, 'cobroEstimado').fecha, F.sumarHabiles('2027-07-01', 30));
    });

    test('Nación: 60 días corridos de mantenimiento y aviso 10 antes', () => {
        const l = F.calcularFechasClave({ jurisdiccion: 'nacion', fechaApertura: '2027-03-15' });
        assert.strictEqual(fecha(l, 'vencimientoOferta').fecha, '2027-05-14');
        assert.strictEqual(fecha(l, 'avisoNoRenovar').fecha, '2027-05-04');
        assert.strictEqual(fecha(l, 'consultas').fecha, '2027-03-10');
        assert.strictEqual(fecha(l, 'impugnacionPliego').fecha, null);
    });

    test('municipios y Decreto 59/19: no se calcula nada', () => {
        for (const regimen of ['municipal', 'pba-59']) {
            const l = F.calcularFechasClave({ regimen, fechaApertura: '2027-03-15', fechasClave: { hitos: { factura: '2027-06-01' } } });
            assert.ok(l.every(x => x.fecha === null && x.falta), regimen);
        }
        assert.match(F.calcularFechasClave({ jurisdiccion: 'municipio', fechaApertura: '2027-03-15' })[0].falta, /manda el pliego/);
    });

    test('la fecha corregida a mano gana y dice cuánto daba el cálculo', () => {
        const l = F.calcularFechasClave({ regimen: 'pba-2147', fechaApertura: '2027-03-15', fechasClave: { manual: { vencimientoOferta: '2027-05-05', consultas: '2027-03-08' } } });
        const v = fecha(l, 'vencimientoOferta');
        assert.strictEqual(v.fecha, '2027-05-05');
        assert.strictEqual(v.manual, true);
        assert.match(v.regla, /29\/04\/2027/);
        assert.strictEqual(fecha(l, 'consultas').fecha, '2027-03-08');
        // El aviso de no renovación se cuenta desde el vencimiento corregido
        assert.strictEqual(fecha(l, 'avisoNoRenovar').fecha, F.sumarHabiles('2027-05-05', -10));
        // Una fecha manual mal escrita no rompe ni se usa
        const mala = F.calcularFechasClave({ regimen: 'pba-2147', fechaApertura: '2027-03-15', fechasClave: { manual: { vencimientoOferta: 'mañana' } } });
        assert.strictEqual(fecha(mala, 'vencimientoOferta').fecha, '2027-04-29');
    });

    test('sin apertura o sin jurisdicción dice qué falta', () => {
        assert.match(F.calcularFechasClave({ regimen: 'nacion-1030' }).find(x => x.id === 'vencimientoOferta').falta, /apertura/);
        assert.match(F.calcularFechasClave({ fechaApertura: '2027-03-15' })[0].falta, /jurisdicción/);
    });
});
