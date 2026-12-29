// Lector de COMPR.AR: fragmentos de fichas reales guardados como texto, sin red.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { provinciaDe, completar, primeraPagina } = require('../lib/fuentes/comprar');

const P = 'ctl00_CPH1_UCVistaPreviaPliego_UC_';
const ficha = ({ recepcion = '', direccion = '', telefono = '' }) => `
<span id="${P}InformacionBasica_lblLugarRecepcionFisica">${recepcion}</span>
<table><tr class="tr-header"><th scope="col">Direcci&#243;n</th><th scope="col">Tel&#233;fono</th>
</tr><tr><td>375 - Organismo</td><td>37/024 - Unidad</td><td>${direccion}</td><td>${telefono}</td></tr></table>`;
const renglon = (...filas) => filas.map(([lugar, obs], i) => `
<td><span id="${P}DetalleProductos_PopUpTableEntrega_ctl0${i + 2}_LugarGrid">${lugar}</span></td>
<td><span id="${P}DetalleProductos_PopUpTableEntrega_ctl0${i + 2}_ObsGrid">${obs || ''}</span></td>`).join('');

const ubicar = (datos, filas = [], organismo = 'Gendarmeria Nacional') => {
    const fila = { organismo, objeto: '', jurisdiccion: 'Nación', presupuesto: null };
    completar(fila, ficha(datos), renglon(...filas));
    return fila;
};

describe('COMPR.AR: lugar de entrega', () => {
    test('provincia escrita en la dirección, sin confundir calles', () => {
        assert.strictEqual(provinciaDe('Juan Bautista Lasalle 4397 Villa Martelli, Pcia de Bs As.'), 'Buenos Aires');
        assert.strictEqual(provinciaDe('AZOPARDO 250- CABA - 7MO PISO'), 'CABA');
        assert.strictEqual(provinciaDe('Av INDEPENDENCIA SIN NRO - TARTAGAL (SALTA) CP 4560'), 'Salta');
        assert.strictEqual(provinciaDe('Avenida Teniente Masaferro 148 - Capital - Formosa - CP 3.600'), 'Formosa');
        assert.strictEqual(provinciaDe('Santa Fe 1234'), '');
        assert.strictEqual(provinciaDe('Av. Córdoba 374'), '');
        assert.strictEqual(provinciaDe('AV. 9 DE JULIO Nº 3.320'), '');
    });

    test('manda el lugar de entrega y no dónde se presentan los papeles', () => {
        const f = ubicar({ recepcion: 'Av. Del Libertador 8250 – CABA' },
            [['COMPLEJO MINERO SIERRA PINTADA', 'Ubicación: Provincia de Mendoza, Departamento de San Rafael']]);
        assert.strictEqual(f.jurisdiccion, 'Mendoza');
        assert.match(f.lugar, /SIERRA PINTADA — Ubicación/);
        assert.strictEqual(f.presupuesto, null);
    });

    test('lugares conocidos cuando no dice la provincia', () => {
        assert.strictEqual(ubicar({}, [['Puerta 4 - Campo De Mayo Ruta 8']]).jurisdiccion, 'Buenos Aires');
        assert.strictEqual(ubicar({}, [['HOSPITAL AERONAUTICO CENTRAL']]).jurisdiccion, 'CABA');
        assert.strictEqual(ubicar({}, [['Ruta Nac 152 - Km 27', 'GENERAL ACHA LA PAMPA RUTA N 152']]).jurisdiccion, 'La Pampa');
    });

    test('entrega en varios lados: alcanza con uno de la zona', () => {
        assert.strictEqual(ubicar({}, [['Ruta 1 - Córdoba'], ['Chacabuco 463, CABA']]).jurisdiccion, 'CABA');
    });

    test('sin lugar de entrega: organismo, dirección, recepción y teléfono', () => {
        assert.strictEqual(ubicar({}, [['Cruz Roja Argentina 1174']], 'Ejercito - Hospital Militar Regional Córdoba').jurisdiccion, 'Córdoba');
        assert.strictEqual(ubicar({ recepcion: 'Sarmiento 151, Ciudad Autónoma de Buenos Aires' }, [['Según Pliego']]).jurisdiccion, 'CABA');
        assert.strictEqual(ubicar({ direccion: 'Gendarme Apenino Y España - C.P: 3355', telefono: '(03758) 470227' }).jurisdiccion, 'Misiones');
        assert.strictEqual(ubicar({ direccion: 'Ruta 202 - Sin número', telefono: '011-46643142' }).jurisdiccion, 'Nación');
        assert.strictEqual(ubicar({ telefono: '43176000/13411' }).jurisdiccion, 'Nación');
    });
});

describe('COMPR.AR: si el portal cambia, avisa', () => {
    test('sin el cartel de resultados falla en vez de devolver nada', () => {
        assert.throws(() => primeraPagina('<html><body>Ocurrió un error</body></html>'), /no devolvió la lista/);
    });
    test('dice que hay procesos pero la tabla no se puede leer', () => {
        assert.throws(() => primeraPagina('<span>Se han encontrado (313) resultados</span><div></div>'), /no se pudo leer la tabla/);
    });
    test('cero resultados de verdad no es un error', () => {
        assert.strictEqual(primeraPagina('<span>Se han encontrado (0) resultados</span>'), 0);
    });
});
