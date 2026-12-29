// Vuelve a cargar una copia del Mapa Comercial en una base.
// Uso:  DATABASE_URL=... node respaldos/restaurar.js respaldos/<archivo>.json [--solo-mapa]
// --solo-mapa repone solo altas y licitaciones (lo que se dejó en blanco).
// No borra nada: si una fila ya existe, la deja como está.
const fs = require('fs');
const { Pool } = require('pg');
const archivo = process.argv[2];
if (!archivo || !process.env.DATABASE_URL) { console.error('Falta el archivo o DATABASE_URL'); process.exit(1); }
const MAPA = ['inscripciones', 'licitaciones', 'licitacion_sociedades', 'licitacion_competidores'];
const TODO = ['municipios', 'sociedades', 'perfiles', ...MAPA, 'rubros', 'sociedad_actividades', 'sociedad_rubros',
    'fuentes', 'oportunidades', 'pliegos', 'cotizaciones', 'contratos', 'auditoria'];
(async () => {
    const { tablas } = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    for (const t of (process.argv.includes('--solo-mapa') ? MAPA : TODO)) {
        const filas = tablas[t] || []; let puestas = 0;
        for (const f of filas) {
            const cols = Object.keys(f);
            const vals = cols.map(c => (f[c] !== null && typeof f[c] === 'object' && !Array.isArray(f[c])) ? JSON.stringify(f[c]) : f[c]);
            const r = await pool.query(`INSERT INTO ${t} (${cols.map(c => '"' + c + '"').join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) ON CONFLICT DO NOTHING`, vals);
            puestas += r.rowCount;
        }
        console.log(t, '→', puestas, 'de', filas.length);
    }
    await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
