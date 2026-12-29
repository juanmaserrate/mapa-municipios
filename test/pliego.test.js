// Lector de pliegos: un caso corto por cada regla que se rompió con pliegos reales.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { analizar, aNumero } = require('../lib/pliego');

const leer = (...paginas) => analizar([{ nombre: 'pliego.pdf', paginas }]);
const dato = (texto, k) => leer(texto).datos[k];
const valor = (texto, k) => { const d = dato(texto, k); return d ? d.valor : null; };

describe('Lector de pliegos', () => {
    test('un importe con punto colgado no se multiplica por cien', () => {
        assert.strictEqual(aNumero('122.655,73.'), 122655.73);
        assert.strictEqual(valor('Valor del pliego : $ 122.655,73.- Capacidad', 'valorPliego'), 122655.73);
    });

    test('valor del pliego: sin valor y "valor para la adquisición"', () => {
        assert.strictEqual(valor('Costo del Pliego SIN VALOR Moneda Pesos', 'valorPliego'), 0);
        assert.strictEqual(valor('El valor para la adquisición del Pliego se fija en la Suma de Pesos Doscientos Mil ($200.000).', 'valorPliego'), 200000);
    });

    test('número de proceso en formato de cuadro', () => {
        assert.strictEqual(valor('Tipo Licitación Pública Número 25 Ejercicio 2026', 'proceso'), 'Licitación Pública 25/2026');
        assert.strictEqual(valor('Lic. Pública 25/2026 - EX-2026', 'proceso'), 'Licitación Pública 25/2026');
    });

    test('objeto: corta en el renglón siguiente y no toma comillas sueltas', () => {
        assert.strictEqual(valor('ARTICULO 1. OBJETO: Compra de pintura vial e imprimación para señalización.- ARTICULO 2. REQUISITOS: dos sobres', 'objeto'),
            'Compra de pintura vial e imprimación para señalización.');
        assert.strictEqual(dato('OBRA EN " C.I.C. SPURR " Municipalidad', 'objeto'), null);
    });

    test('presupuesto escrito en letras con "00/100" antes del número', () => {
        assert.strictEqual(valor('Presupuesto oficial El presupuesto oficial asciende a la suma de PESOS UN MIL MILLONES CON 00/100 CVOS.- ($ 1.318.692.816,00.-)', 'presupuesto'), 1318692816);
        assert.strictEqual(dato('La garantía es del 5% del presupuesto oficial, o un monto de $ 50.000', 'presupuesto'), null);
    });

    test('hora partida por el PDF y fecha que fija el decreto', () => {
        assert.strictEqual(dato('Fecha de Apertura: 26 de agosto de 2025 a las 10: 0 0 hs.', 'apertura').hora, '10:00');
        const r = leer('La apertura se realizará el día y hora fijados en el Decreto de Llamado.');
        assert.strictEqual(r.datos.apertura, null);
        assert.ok(r.avisos.some(a => a.includes('decreto de llamado o la carátula')));
    });

    test('plazo: el del contrato o la entrega, no plazos de trámites', () => {
        assert.strictEqual(dato('Podrá rescindir en cualquier periodo de vigencia del mismo con antelación de cinco (5) días.', 'plazo'), null);
        assert.strictEqual(dato('Personas cuyo plazo de vigencia restante no supere dos (2) años.', 'plazo'), null);
        assert.strictEqual(valor('PLAZO DE ENTREGA El plazo de entrega será parcial, una entrega por mes, durante 6 meses.', 'plazo'), '6 meses');
        assert.strictEqual(valor('Plazo de Entrega Los artículos de limpieza deberán entregarse en un plazo de siete (7) días hábiles.', 'plazo'), '7 días');
        assert.strictEqual(valor('La contratación comenzará a regir con la Orden y tendrá una vigencia de OCHO (8) meses.', 'plazo'), '8 meses');
    });

    test('garantías: busca la mención que trae el porcentaje', () => {
        assert.strictEqual(valor('Constancia de la garantía de mantenimiento de la oferta. Art 11: GARANTÍA DE MANTENIMIENTO DE OFERTAS. Los oferentes deberán presentarla. La misma será por el CINCO POR CIENTO (5%) del total.', 'garantiaOferta'), '5 %');
        assert.strictEqual(valor('Deberá constituir una garantía de cumplimiento de contrato por un monto equivalente al 20 (veinte)% del total.', 'garantiaContrato'), '20 %');
        assert.strictEqual(valor('Garantía de mantenimiento de oferta por $10.000.000 por cualquiera de las formas.', 'garantiaOferta'), '$ 10.000.000');
        assert.strictEqual(valor('El adjudicatario deberá garantizar el cumplimiento de todas las prestaciones a su cargo con el 10% del valor adjudicado.', 'garantiaContrato'), '10 %');
    });

    test('garantías distintas en general y particular: toma la particular y avisa', () => {
        const r = analizar([
            { nombre: 'condiciones_particulares.pdf', paginas: ['Garantía de cumplimiento de contrato: será equivalente al 5% del total.'] },
            { nombre: 'general.pdf', paginas: ['Garantía de cumplimiento de contrato: será equivalente al 10% del total.'] }
        ]);
        assert.strictEqual(r.datos.garantiaContrato.valor, '5 %');
        assert.ok(r.avisos.some(a => a.includes('porcentajes distintos')));
    });

    test('forma de pago con otras redacciones', () => {
        assert.strictEqual(valor('La factura será abonada por la Municipalidad y los plazos serán dentro de los SESENTA (60) días corridos.', 'pago'), '60 días');
        assert.strictEqual(valor('El pago por las contrataciones de bienes se efectuará dentro de los treinta (30) días.', 'pago'), '30 días');
    });

    test('multas: por día, por mil, con tope, graduadas y sin porcentaje', () => {
        assert.strictEqual(valor('Será aplicable la multa por mora equivalente al 0,25 % diario del total.', 'multa'), '0,25 % por día');
        assert.strictEqual(valor('Multa del uno por mil del valor total por cada día de atraso.', 'multa'), '1 por mil por día');
        assert.strictEqual(valor('Las multas serán graduadas y podrán alcanzar hasta el cien por ciento (100 %).', 'multa'), 'hasta 100 %');
        assert.strictEqual(valor('a) se aplicará una multa equivalente al cincuenta por ciento (50%). b) se aplicará una multa equivalente al ochenta por ciento (80%). c) se aplicará una multa equivalente al sesenta por ciento (60%).', 'multa'), 'Varias según la falta');
        const r = leer('Penalidades: serán las establecidas en los artículos 119 y 121 del Decreto 2980/2000.');
        assert.strictEqual(r.datos.multa, null);
        assert.ok(r.avisos.some(a => a.includes('remite al decreto')));
    });
});
