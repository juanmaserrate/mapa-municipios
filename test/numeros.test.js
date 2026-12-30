// Lector de números: el mismo para la cotización, el contrato, el aviso y la licitación.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { leerNumero, leerImporte, escribirNumero } = require('../js/numeros');

describe('Lector de números argentino', () => {
    test('el punto de miles no es un decimal', () => {
        assert.strictEqual(leerNumero('45.000'), 45000);
        assert.strictEqual(leerNumero('1.200'), 1200);
        assert.strictEqual(leerNumero('615.405.729'), 615405729);
        assert.strictEqual(leerNumero('$ 45.000.-'), 45000);
    });

    test('la coma es el decimal', () => {
        assert.strictEqual(leerNumero('7.800,50'), 7800.5);
        assert.strictEqual(leerNumero('7800,5'), 7800.5);
        assert.strictEqual(leerNumero('615.405.729,25'), 615405729.25);
        assert.strictEqual(leerNumero('0,25'), 0.25);
    });

    test('un punto que no arma miles es decimal', () => {
        assert.strictEqual(leerNumero('7800.5'), 7800.5);
        assert.strictEqual(leerNumero('0.25'), 0.25);
        assert.strictEqual(leerNumero('12.5'), 12.5);
        assert.strictEqual(leerNumero('1,234,567.89'), 1234567.89);
    });

    test('vacío es null y lo que no se entiende es NaN, nunca cero', () => {
        assert.strictEqual(leerNumero(''), null);
        assert.strictEqual(leerNumero('   '), null);
        assert.strictEqual(leerNumero(null), null);
        for (const malo of ['abc', '12abc', '1.2.3', '4,5,6', '1.234,56,7', '--5', '.', ','])
            assert.ok(Number.isNaN(leerNumero(malo)), malo);
    });

    test('los números que ya son números pasan igual', () => {
        assert.strictEqual(leerNumero(45000), 45000);
        assert.strictEqual(leerNumero(0), 0);
        assert.strictEqual(leerNumero(-3), -3);
        assert.strictEqual(leerNumero('-1.500'), -1500);
    });

    test('un importe no puede ser negativo ni inventarse', () => {
        assert.deepStrictEqual(leerImporte('45.000'), { valor: 45000, error: null });
        assert.deepStrictEqual(leerImporte(''), { valor: null, error: null });
        assert.match(leerImporte('-5000', 'El monto').error, /El monto no puede ser negativo/);
        const r = leerImporte('abc', 'El monto');
        assert.strictEqual(r.valor, null);
        assert.match(r.error, /no entiendo "abc"/);
    });

    test('lo que se escribe en un campo se vuelve a leer igual', () => {
        for (const n of [45000, 7800.5, 615405729.25, 0, 12]) assert.strictEqual(leerNumero(escribirNumero(n)), n);
        assert.strictEqual(escribirNumero(''), '');
        assert.strictEqual(escribirNumero(null), '');
    });
});
