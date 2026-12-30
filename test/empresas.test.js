// Unificación de nombres de competidores: el mismo nombre escrito distinto es una sola empresa.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { claveEmpresa } = require('../api/licitaciones');

describe('Nombre de competidor', () => {
    test('mayúsculas, acentos, puntos y espacios no hacen otra empresa', () => {
        const clave = claveEmpresa('Cook Master S.R.L.');
        for (const n of ['COOK MASTER SRL', 'cook master s.r.l', 'Cook-Master  S. R. L.', ' Cóok Máster SRL '])
            assert.strictEqual(claveEmpresa(n), clave, n);
    });

    test('empresas distintas siguen separadas', () => {
        assert.notStrictEqual(claveEmpresa('Cook Master SRL'), claveEmpresa('Cook Master SA'));
        assert.notStrictEqual(claveEmpresa('Alimentos del Sur'), claveEmpresa('Alimentos del Norte'));
        assert.strictEqual(claveEmpresa(''), '');
        assert.strictEqual(claveEmpresa(null), '');
    });
});
