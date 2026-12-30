// La cuenta de la cotización (la misma en el navegador y en el servidor).
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { calcularCotizacion } = require('../js/cotizador');

const cerca = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} no es ${b}`);
const SIN_NADA = { tasaMensual: 0, gastos: 0, utilidad: 0, diasCobro: 0 };

describe('Cotizador', () => {
    test('"45.000" es cuarenta y cinco mil, no cuarenta y cinco', () => {
        const k = calcularCotizacion([{ cantidad: '45.000', costo: '7.800,50', diasPago: 0, precio: '10.000' }], SIN_NADA);
        assert.deepStrictEqual(k.errores, []);
        assert.strictEqual(k.total, 450000000);
        cerca(k.costo, 45000 * 7800.5);
    });

    test('un número mal escrito es un error, no un cero', () => {
        const k = calcularCotizacion([{ cantidad: 'diez', costo: '100', diasPago: 0, precio: '' }], SIN_NADA);
        assert.strictEqual(k.errores.length, 1);
        assert.match(k.errores[0], /Renglón 1, cantidad/);
        const neg = calcularCotizacion([{ cantidad: '-5', costo: '100', diasPago: 0 }], SIN_NADA);
        assert.match(neg.errores[0], /no puede ser negativo/);
    });

    test('precio sugerido: costo al contado, cargas sobre el precio y espera del cobro', () => {
        const k = calcularCotizacion([{ cantidad: 1, costo: 1040, diasPago: 30 }],
            { tasaMensual: 4, gastos: 10, utilidad: 8, iibb: 4, cheque: 1.2, impuestos: 0.8, diasCobro: 45 });
        cerca(k.filas[0].contado, 1000);
        cerca(k.filas[0].sugerido, 1000 / (1 - 0.24) * 1.06);
        assert.strictEqual(k.filas[0].precio, Math.round(k.filas[0].sugerido));
        assert.strictEqual(k.filas[0].manual, false);
        assert.strictEqual(k.impuestosPct, 6);
    });

    test('sin alícuotas cargadas avisa que el precio no incluye impuestos', () => {
        assert.strictEqual(calcularCotizacion([{ cantidad: 1, costo: 100, diasPago: 0 }], SIN_NADA).sinImpuestos, true);
        assert.strictEqual(calcularCotizacion([{ cantidad: 1, costo: 100, diasPago: 0 }], { ...SIN_NADA, iibb: '3,5' }).sinImpuestos, false);
    });

    test('la utilidad neta no es el margen bruto', () => {
        const k = calcularCotizacion([{ cantidad: 100, costo: 600, diasPago: 0, precio: 1000 }],
            { tasaMensual: 0, gastos: 10, utilidad: 8, iibb: 4, cheque: 1, impuestos: 0, diasCobro: 0 });
        assert.strictEqual(k.total, 100000);
        assert.strictEqual(k.margenBruto, 40000);
        cerca(k.margenPct, 40);
        // 100.000 − 60.000 de costo − 10.000 de gastos − 4.000 de IIBB − 1.000 de cheque
        cerca(k.utilidadNeta, 25000);
        cerca(k.utilidadNetaPct, 25);
        const conEspera = calcularCotizacion([{ cantidad: 100, costo: 600, diasPago: 0, precio: 1000 }],
            { tasaMensual: 4, gastos: 10, utilidad: 8, iibb: 4, cheque: 1, diasCobro: 60 });
        cerca(conEspera.financiero, 100000 - 100000 / 1.08);
        assert.ok(conEspera.utilidadNeta < k.utilidadNeta);
    });

    test('contra el presupuesto oficial', () => {
        const k = calcularCotizacion([{ cantidad: 1, costo: 50, diasPago: 0, precio: 110 }], { ...SIN_NADA, presupuestoOficial: '100' });
        cerca(k.sobreOficialPct, 10);
        assert.strictEqual(calcularCotizacion([{ cantidad: 1, costo: 50, diasPago: 0, precio: 110 }], SIN_NADA).sobreOficialPct, null);
    });

    test('garantía de oferta: sobre la oferta o sobre el presupuesto oficial', () => {
        const r = [{ cantidad: 1, costo: 50, diasPago: 0, precio: '200.000' }];
        const sobreOferta = calcularCotizacion(r, { ...SIN_NADA, garantiaPct: 5, presupuestoOficial: '300.000' });
        assert.strictEqual(sobreOferta.garantia.base, 'oferta');
        cerca(sobreOferta.garantia.monto, 10000);
        const sobrePpto = calcularCotizacion(r, { ...SIN_NADA, garantiaPct: 5, garantiaBase: 'presupuesto', presupuestoOficial: '300.000' });
        cerca(sobrePpto.garantia.monto, 15000);
        const falta = calcularCotizacion(r, { ...SIN_NADA, garantiaPct: 5, garantiaBase: 'presupuesto' });
        assert.strictEqual(falta.garantia.faltaBase, true);
        assert.strictEqual(falta.garantia.monto, 0);
    });

    test('cargas imposibles se informan', () => {
        const k = calcularCotizacion([{ cantidad: 1, costo: 100, diasPago: 0 }], { ...SIN_NADA, gastos: 50, utilidad: 50 });
        assert.ok(k.errores.some(e => /no queda precio posible/.test(e)));
    });
});
