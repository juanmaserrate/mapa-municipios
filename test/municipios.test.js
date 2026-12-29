// Lector de municipios: fragmentos guardados de las páginas reales, sin red.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { MUNICIPIOS, partes } = require('../lib/fuentes/municipios');

const muni = { id: 'prueba', nombre: 'Prueba', url: 'https://ejemplo.gob.ar/' };

describe('Lector de municipios', () => {
    test('vigencia: entra lo que abre hoy o después', () => {
        assert.strictEqual(partes.vencido('2026-12-28', '2026-12-29'), true);
        assert.strictEqual(partes.vencido('2026-12-29', '2026-12-29'), false);
        assert.strictEqual(partes.vencido(partes.diaAr()), false);
        assert.strictEqual(partes.vencido(partes.diaAr(-1)), true);
    });

    test('corte por lista: los vencidos recientes no cortan, los viejos sí', async () => {
        const correr = async (dias) => {
            const ctx = { muni, leidos: 0, avisos: [], errores: [], interesa: async () => true };
            const filas = [...Array(8).fill(dias), 5].map(d => ({ fechaApertura: partes.diaAr(d) }));
            await partes.porFichas(ctx, filas, async () => {});
            return ctx.avisos.length;
        };
        assert.strictEqual(await correr(-2), 1);
        assert.strictEqual(await correr(-60), 0);
    });

    test('Bahía Blanca: tipo aparte, número sin "Suministro" y pliego', () => {
        const [f] = partes.filasBahia(muni, `<td class='cen sum1'>SUMINISTRO<br><a href='/compras/data/sum/2026/5687/'>5687</a></td>
            <td rowspan='2' class='bco'><strong>LICITACIÓN PÚBLICA</strong><br>rubro: INMUEBLES<br>monto: <strong>$ 293.133.850,00</strong><br>descripción:<br>PUESTA EN VALOR...</td>
            <td class='adjuntos'><a href='/docs/mesa/1298284-0.pdf'>x</a></td><td class='cen sum2'>APERTURA<br><h3>04-01-2027<br>10:00 hs</h3></td>`);
        assert.strictEqual(f.a.tipo, 'Licitación Pública');
        assert.strictEqual(f.a.numero, '5687/2026');
        assert.strictEqual(f.a.clave, 'muni|prueba|suministro 2026/5687');
        assert.strictEqual(f.a.fechaApertura, '2027-01-04');
        assert.strictEqual(f.a.horaApertura, '10:00');
        assert.strictEqual(f.a.presupuesto, 293133850);
        assert.strictEqual(f.cortado, true);
        assert.strictEqual(f.pliego, 'https://www.bahia.gob.ar/docs/mesa/1298284-0.pdf');
        assert.strictEqual(partes.montoTras('Valor del pliego: $ 201.997,80-.', 'VALOR\\s+DEL\\s+PLIEGO'), 201997.8);
    });

    test('Bahía Blanca: la ficha da los renglones completos', () => {
        const ficha = `<table><tr><th>cantidad</th><th>unidad</th><th>descripción</th><th>costo</th></tr>
            <tr><td>72</td><td>ENVASES</td><td>CREMA DE LECHE</td><td class='der'>$ 5.650,00</td></tr>
            <tr><td>36</td><td>CAJA</td><td>HUEVOS - TAMAÑO GRANDES</td><td class='der'>$ 4.600,00</td></tr>
            <tr><td class='der' colspan='3'>Total suministro:</td><td class='der'>$ 1,00</td></tr></table>`;
        assert.strictEqual(partes.itemsBahia(ficha), 'CREMA DE LECHE; HUEVOS - TAMAÑO GRANDES');
    });

    test('General Pueyrredón: "Lic. Privada 31-26" en el calendario', () => {
        const [a] = partes.calendarioMdp(muni, `<td valign="top">07<br><a href="GetLic.php?Evnt=9506"> <b>10:00</b> MGP - Lic. Privada 31-26 "Adq. de Servidor"</a></td>`.replace('<td', '<tr><td'), 2027, 1);
        assert.strictEqual(a.tipo, 'Licitación Privada');
        assert.strictEqual(a.numero, '31/26');
        assert.strictEqual(a.objeto, 'Adq. de Servidor');
        assert.strictEqual(a.fechaApertura, '2027-01-07');
        assert.strictEqual(a.horaApertura, '10:00');
    });

    test('General Pueyrredón: elige el pliego del llamado y lee el presupuesto', () => {
        const base = 'https://appsb.mardelplata.gob.ar/Files/x/';
        const html = ['PBC%20Licitaciones%20Publicas%20Clausulas%20Generales.pdf', '33-26%20CLP.pdf', 'PC%20917.pdf']
            .map(n => `<a href="${base}${n}">x</a>`).join('');
        assert.strictEqual(partes.pliegoMdp(html), base + '33-26%20CLP.pdf');
        assert.strictEqual(partes.presupuestoMdp('El equivalente al 5% del presupuesto oficial. Multa $ 100. ARTÍCULO 1º.- PRESUPUESTO OFICIAL: El presupuesto oficial se establece en la suma de PESOS TRESCIENTOS CON 00/100 ($324.000.000,00).-'), 324000000);
        assert.strictEqual(partes.presupuestoMdp('El 5% del presupuesto oficial, $ 100'), null);
    });

    test('Berazategui: enlace relativo al PDF y objeto largo', () => {
        assert.strictEqual(partes.pdfBerazategui('<a href="/descargas/licitaciones/2026/licitacion-publica-89-2026.pdf" class="x">89</a>'),
            'https://berazategui.gob.ar/descargas/licitaciones/2026/licitacion-publica-89-2026.pdf');
        assert.strictEqual(partes.pdfBerazategui('<a href="https://otro.com/a.pdf">a</a>'), null);
        const largo = 'ALQUILER DE CAMIONES '.repeat(30).trim();
        const d = partes.datosBerazategui(`Llamase a Licitación Pública para el objeto: “${largo}” Presupuesto Oficial Total: $2.806.984.000,00 Venta de pliegos. Recepción de ofertas: hasta el 7 de enero de 2027, a las 10.30. Apertura de ofertas: con presencia de los participantes que deseen asistir el 7 de enero de 2027, a las 11.00, en Compras. Valor del pliego: $2.807.000,00`, 'título');
        assert.deepStrictEqual(d, { objeto: largo, fechaApertura: '2027-01-07', horaApertura: '11:00', presupuesto: 2806984000, valorPliego: 2807000 });
    });

    test('San Isidro: apertura anterior a la publicación es error del sitio', () => {
        const ficha = '<a href="/sites/default/files/documentos/2026/11/decreto.pdf">d</a><a href="/sites/default/files/documentos/2026/12/circular.pdf">c</a>';
        assert.strictEqual(partes.fechaImposible('2026-01-06', ficha), true);
        assert.strictEqual(partes.fechaImposible('2027-01-06', ficha), false);
        assert.strictEqual(partes.fechaImposible('2026-11-30', ficha), false);
    });

    test('Tres de Febrero: bloque por licitación', () => {
        const [a, ...resto] = partes.filasTresDeFebrero(muni, `<h3></h3><h3>Licitación 45/2026</h3>
<p><strong>PUESTA EN VALOR DE INSTITUCIONES EDUCATIVAS </strong></p>
<p>Presupuesto oficial: <strong>$600.000.000,00</strong> (pesos seiscientos millones con 00/100).</p>
<p>Valor del Pliego: <strong>$300.000,00</strong></p>
<p>Fecha de apertura: <strong>11 de enero de 2027 a las 12 horas.</strong></p>`, muni.url);
        assert.strictEqual(resto.length, 0);
        assert.strictEqual(a.numero, '45/2026');
        assert.strictEqual(a.objeto, 'PUESTA EN VALOR DE INSTITUCIONES EDUCATIVAS');
        assert.strictEqual(a.fechaApertura, '2027-01-11');
        assert.strictEqual(a.horaApertura, '12:00');
        assert.strictEqual(a.presupuesto, 600000000);
        assert.strictEqual(a.valorPliego, 300000);
    });

    test('fechas y horas como las escriben los pliegos', () => {
        assert.strictEqual(partes.fechaDe('9 de octubre de 2026'), '2026-10-09');
        assert.strictEqual(partes.fechaDe('11-1-2027'), '2027-01-11');
        assert.strictEqual(partes.horaDe('11hs.'), '');
        assert.strictEqual(partes.horaDe('HORA: 11hs.'), '11:00');
        assert.strictEqual(partes.horaDe('HORA: 09.30'), '09:30');
    });

    test('Avellaneda: cambio de certificadora se avisa en castellano', () => {
        const e = partes.errorCertificado(Object.assign(new Error('unable to verify'), { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }));
        assert.strictEqual(e.message, 'cambió el certificado del sitio, hay que actualizar el lector');
        const otro = Object.assign(new Error('corte'), { code: 'ECONNRESET' });
        assert.strictEqual(partes.errorCertificado(otro), otro);
    });

    test('la lista pública de municipios mantiene su forma', () => {
        for (const m of MUNICIPIOS) assert.deepStrictEqual(Object.keys(m), ['id', 'nombre', 'url']);
    });
});
