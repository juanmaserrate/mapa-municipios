// Deja el mapa en blanco: borra altas y licitaciones (con sus competidores).
// No toca sociedades, perfiles, municipios, rubros, radar ni el historial.
// Uso: node scripts/vaciar-mapa.js            → solo cuenta lo que borraría
//      node scripts/vaciar-mapa.js --confirmo → borra (hacer antes la copia de respaldos/)
const { enTransaccion, consultar } = require('../db/pool');
(async () => {
    const n = async (t) => Number((await consultar('SELECT count(*) AS n FROM ' + t))[0].n);
    const antes = { inscripciones: await n('inscripciones'), licitaciones: await n('licitaciones'),
        licitacion_competidores: await n('licitacion_competidores'), licitacion_sociedades: await n('licitacion_sociedades') };
    console.log('Hay:', JSON.stringify(antes));
    if (!process.argv.includes('--confirmo')) { console.log('Sin --confirmo no se borra nada.'); process.exit(0); }
    await enTransaccion(async (c) => {
        // Lo que venía del radar vuelve al radar, para poder recorrerlo de nuevo
        await c.query("UPDATE oportunidades SET licitacion_id=NULL, estado=CASE WHEN estado='en-carrera' THEN 'interesa' ELSE estado END WHERE licitacion_id IS NOT NULL");
        for (const t of ['pliegos', 'cotizaciones', 'contratos']) await c.query(`UPDATE ${t} SET licitacion_id=NULL WHERE licitacion_id IS NOT NULL`);
        await c.query('DELETE FROM licitacion_competidores');
        await c.query('DELETE FROM licitacion_sociedades');
        await c.query('DELETE FROM licitaciones');
        await c.query('DELETE FROM inscripciones');
        await c.query(`INSERT INTO auditoria (perfil_id, perfil_nombre, accion, entidad, entidad_id, antes, despues)
            VALUES ('sistema','Sistema','vaciar','mapa','mapa',$1,$2)`, [JSON.stringify(antes), JSON.stringify({ motivo: 'Se empieza de cero desde el radar', copia: 'respaldos/' })]);
    });
    console.log('Mapa en blanco. Quedan:', await n('inscripciones'), 'altas y', await n('licitaciones'), 'licitaciones.');
    process.exit(0);
})().catch(e => { console.error('ERROR, no se borró nada:', e.message); process.exit(1); });
