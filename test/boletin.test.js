// Lector del Boletín Oficial: un caso corto por cada regla que se rompió con ediciones reales.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { avisosDe } = require('../lib/fuentes/boletin-pba');

const TAPA = 'AÑO CXVII La Plata, lunes 28 de diciembre de 2026.- texto de tapa. ';
const leer = (texto) => avisosDe([TAPA, texto], 1);
const uno = (cuerpo, cabeza = 'MUNICIPALIDAD DE PRUEBA Licitación Pública N° 1/2026') => leer(`${cabeza} POR 2 DÍAS - ${cuerpo} dic. 28 v. dic. 29`)[0];

describe('Lector del Boletín PBA', () => {
    test('avisos de un solo día (sin marca de fin) no se pegan', () => {
        const a = leer('HIGA EVA PERÓN Licitación Privada N° 55/2026 POR 1 DÍA - Llámese a Licitación Privada N° 55/2026, para la Adquisición de Guantes. EX-2026-1-GDEBA-HIEPMSALGP. ' +
            'Licitación Privada N° 56/2026 POR 1 DÍA - Llámese a Licitación Privada N° 56/2026, para la Adquisición de Gasas. EX-2026-2-GDEBA-HIEPMSALGP. ' +
            'HZGA VIRGEN DEL CARMEN Licitación Privada N° 4/2027 POR 1 DÍA - Llámese a Licitación Privada N° 4/2027 para la Compra de Leche.');
        assert.deepStrictEqual(a.map(x => [x.organismo, x.numero, x.objeto]), [
            ['HIGA EVA PERÓN', '55/2026', 'Adquisición de Guantes'],
            ['HIGA EVA PERÓN', '56/2026', 'Adquisición de Gasas'],
            ['HZGA VIRGEN DEL CARMEN', '4/2027', 'Compra de Leche']
        ]);
    });

    test('dos títulos seguidos: el organismo no se hereda del aviso anterior', () => {
        const a = uno('El Consejo Escolar de Escobar llama a Contratación Directa (Procedimiento abreviado) Número 36/2026 para la Compra de Alimentos.',
            'DIRECCIÓN GENERAL DE CULTURA Y EDUCACIÓN CONSEJO ESCOLAR DE ESCOBAR Contratación Directa - Procedimiento Abreviado Nº 36/2026');
        assert.strictEqual(a.organismo, 'DIRECCIÓN GENERAL DE CULTURA Y EDUCACIÓN CONSEJO ESCOLAR DE ESCOBAR');
        assert.strictEqual(a.numero, '36/2026');
    });

    test('las anulaciones no son avisos', () => {
        assert.strictEqual(uno('Anúlese/déjese sin efecto la Licitación Privada N° 2/2027, para la Adquisición de Insumos.'), undefined);
    });

    test('número en formatos raros', () => {
        const numero = (titulo) => uno('Llamado para la Compra de Pan.', 'MUNICIPALIDAD DE PRUEBA ' + titulo).numero;
        assert.strictEqual(numero('Licitación Pública Nº 437R-7400-2026'), '437R-7400-2026');
        assert.strictEqual(numero('Licitación Pública CMC N° 3/2026'), '3/2026');
        assert.strictEqual(numero('Licitación Pública de Etapa Única Nacional Nº F-140/26'), 'F-140/26');
        assert.strictEqual(numero('Licitación Pública N° 14/2026 - Proceso de Compra PBAC N° 170-1175-LPU26'), '14/2026');
    });

    test('el objeto queda sin el encabezado del llamado', () => {
        const casos = {
            'Llámese a licitación para de la Adquisición de Heladeras.': 'Adquisición de Heladeras',
            'Se llama a Licitación Pública 65/2026, para contratar la ejecución de la obra: Cubierta EEP 29.': 'Ejecución de la obra: Cubierta EEP 29',
            'Llámase a Licitación Privada N° 01/2027 para la Adquisición de Descartables, solicitado por el Servicio.': 'Adquisición de Descartables',
            'Llámase a Licitación Pública para el objeto: Compra de Emulsión Bituminosa. Presupuesto oficial: $1.000.000': 'Compra de Emulsión Bituminosa',
            'Objeto. Obra: Refacciones Varias en EP N° 93. Fecha de apertura: 7/1/2027': 'Refacciones Varias en EP N° 93',
            'El Consejo Escolar de Escobar llama a Contratación Directa (Procedimiento abreviado) Número 36/2026 La misma tiene por objeto EES17- Refacción.': 'EES17- Refacción',
            'Llámese a la Licitación Pública N° 14/2026, (Proceso de Compra PBAC 170-1175-LPU26), tendiente a lograr la Renovación de Licencias.': 'Renovación de Licencias',
            'Aguas SA, concesionaria del Servicio de Provisión de Agua, llama a licitación para la Construcción de Edificio.': 'Construcción de Edificio'
        };
        for (const [texto, objeto] of Object.entries(casos)) assert.strictEqual(uno(texto).objeto, objeto, texto);
    });

    test('presupuesto sin signo $ no toma el valor del pliego', () => {
        const a = uno('Compra de Piedra. Presupuesto oficial: 246.000.000 (Doscientos Millones) Valor del pliego: $492.000');
        assert.strictEqual(a.presupuesto, 246000000);
        assert.strictEqual(a.valorPliego, 492000);
    });

    test('pliego gratuito queda vacío y no toma el presupuesto', () => {
        const a = uno('Construcción. Valor del pliego: Gratuito. Presupuesto oficial: $3.493.218.041,00 + IVA.');
        assert.strictEqual(a.valorPliego, null);
        assert.strictEqual(a.presupuesto, 3493218041);
    });

    test('importes con otros formatos y otras formas de decir el pliego', () => {
        assert.strictEqual(uno('Compra. El presupuesto estimado asciende a ($87,882,730.00)').presupuesto, 87882730);
        assert.strictEqual(uno('Compra. Valor pliego: Pesos Doscientos Mil ($201.997.80).').valorPliego, 201997.8);
        assert.strictEqual(uno('Compra. La adquisición de los pliegos tendrá un valor de $100.000,00').valorPliego, 100000);
        assert.strictEqual(uno('Compra. Presupuesto: $165.185.570.- Valor del pliego: $166.000.-').presupuesto, 165185570);
        assert.strictEqual(uno('Compra. Garantía: 1 % del presupuesto oficial, $11.955.500,00.').presupuesto, null);
    });

    test('apertura: segunda mención, día entre paréntesis y hora sin minutos', () => {
        const a = uno('Se informa la fecha de apertura de la Licitación. ' + 'x '.repeat(130) + 'Fecha de apertura: 19 de enero de 2027. Hora: 13:00 hs.');
        assert.deepStrictEqual([a.fechaApertura, a.horaApertura], ['2027-01-19', '13:00']);
        const b = uno('Compra. La apertura se realizará el día 8 (ocho) de enero de 2027 a las 10 horas.');
        assert.deepStrictEqual([b.fechaApertura, b.horaApertura], ['2027-01-08', '10:00']);
    });

    test('una apertura anterior a la publicación queda vacía', () => {
        assert.strictEqual(uno('Compra. Apertura: el día 04/01/2026 a las 9:00 hs.').fechaApertura, null);
    });

    test('la dirección apunta a la página del título', () => {
        assert.ok(uno('Compra de Pan.').url.endsWith('/secciones/1/ver#page=2'));
    });
});
