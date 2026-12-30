// ============================================================
// Competencia
// ============================================================
// Responde lo que hoy está enterrado en actas de apertura en PDF:
// quién se presenta, dónde, a qué precio, y cómo nos fue contra cada uno.
// Abierto a cualquier perfil, como el resto.
const express = require('express');
const { consultar } = require('../db/pool');

const router = express.Router();

// Los nombres vienen escritos a mano en cada acta: se agrupan por el
// nombre en minúscula y sin espacios de más, pero se muestra el original.
// Mismo competidor aunque el acta lo escriba distinto: "TUX S.A" = "TUX SA" = "Tux s.a."
// (sin mayúsculas, acentos, puntos ni espacios). Es la misma regla que claveEmpresa() en api/licitaciones.js.
const CLAVE = `regexp_replace(lower(translate(c.nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^a-z0-9]+', '', 'g')`;
const LUGAR = `COALESCE(m.nombre, NULLIF(l.organismo, ''), CASE l.jurisdiccion WHEN 'provincia' THEN 'Provincia de Buenos Aires' WHEN 'nacion' THEN 'Nación' WHEN 'caba' THEN 'CABA' ELSE 'Sin municipio' END)`;

router.get('/competencia', async (req, res) => {
    try {
        const [porCompetidor, porMunicipio, caraACara, resumen] = await Promise.all([

            // --- Un renglón por competidor ---
            consultar(`
                SELECT ${CLAVE} AS clave,
                       MIN(c.nombre) AS nombre,
                       COUNT(*)::int AS veces,
                       COUNT(*) FILTER (WHERE c.resultado = 'gano')::int AS gano,
                       COUNT(DISTINCT ${LUGAR})::int AS municipios,
                       string_agg(DISTINCT NULLIF(trim(c.tipo_garantia), ''), ', ') AS garantias,
                       ROUND(AVG(c.monto_garantia))::bigint AS garantia_promedio,
                       string_agg(DISTINCT NULLIF(trim(c.zonas), ''), ' · ') AS zonas,
                       COUNT(DISTINCT c.nombre)::int AS formas_de_escribirlo,
                       ROUND(AVG(c.monto_ofertado))::bigint AS promedio,
                       MIN(c.monto_ofertado) AS minimo,
                       MAX(c.monto_ofertado) AS maximo,
                       -- Cuánto más caro o barato oferta respecto de nosotros. Quien
                       -- cotizó solo algunas zonas o renglones no es comparable.
                       ROUND(AVG(
                           CASE WHEN l.monto_ofertado > 0 AND c.monto_ofertado IS NOT NULL
                                     AND lower(trim(c.zonas)) IN ('', 'todas', 'todos')
                                THEN ((c.monto_ofertado - l.monto_ofertado) / l.monto_ofertado) * 100
                           END
                       )::numeric, 1) AS desvio_vs_nosotros,
                       to_char(MAX(COALESCE(l.fecha_apertura, l.creado_en::date)), 'YYYY-MM-DD') AS ultima_vez,
                       string_agg(DISTINCT ${LUGAR}, ', ') AS donde
                  FROM licitacion_competidores c
                  JOIN licitaciones l ON l.id = c.licitacion_id
                  LEFT JOIN municipios m ON m.id = l.municipio_id
                 GROUP BY ${CLAVE}
                 ORDER BY veces DESC, gano DESC
            `),

            // --- Dónde hay más competencia ---
            consultar(`
                SELECT ${LUGAR} AS municipio,
                       COUNT(DISTINCT l.id)::int AS licitaciones,
                       COUNT(DISTINCT ${CLAVE})::int AS competidores,
                       ROUND(AVG(sub.cuantos), 1) AS promedio_por_licitacion
                  FROM licitaciones l
                  LEFT JOIN municipios m ON m.id = l.municipio_id
                  JOIN licitacion_competidores c ON c.licitacion_id = l.id
                  JOIN (SELECT licitacion_id, COUNT(*)::int AS cuantos
                          FROM licitacion_competidores GROUP BY licitacion_id) sub
                       ON sub.licitacion_id = l.id
                 GROUP BY 1
                 ORDER BY competidores DESC, licitaciones DESC
            `),

            // --- Cara a cara: cuando nos cruzamos con cada uno, cómo salió ---
            consultar(`
                SELECT ${CLAVE} AS clave,
                       MIN(c.nombre) AS nombre,
                       -- Si la ganamos y el otro también figura como ganador, fue compartida (por zonas o renglones): no es una victoria sobre él
                       COUNT(*) FILTER (WHERE l.estado_proceso = 'ganada' AND c.resultado <> 'gano')::int AS ganamos,
                       COUNT(*) FILTER (WHERE l.estado_proceso = 'ganada' AND c.resultado = 'gano')::int  AS compartidas,
                       COUNT(*) FILTER (WHERE l.estado_proceso = 'perdida')::int AS perdimos,
                       COUNT(*) FILTER (WHERE l.estado_proceso IN
                            ('oportunidad','en-preparacion','presentada','en-evaluacion'))::int AS sin_resolver
                  FROM licitacion_competidores c
                  JOIN licitaciones l ON l.id = c.licitacion_id
                 GROUP BY ${CLAVE}
                 HAVING COUNT(*) FILTER (WHERE l.estado_proceso IN ('ganada','perdida')) > 0
                 ORDER BY (COUNT(*) FILTER (WHERE l.estado_proceso = 'perdida')) DESC
            `),

            // --- Números generales ---
            consultar(`
                SELECT COUNT(DISTINCT ${CLAVE})::int AS distintos,
                       COUNT(*)::int AS presentaciones,
                       COUNT(DISTINCT c.licitacion_id)::int AS licitaciones_con_datos,
                       (SELECT COUNT(*)::int FROM licitaciones) AS licitaciones_totales
                  FROM licitacion_competidores c
            `)
        ]);

        const r = resumen[0];
        res.json({
            resumen: {
                distintos: r.distintos,
                presentaciones: r.presentaciones,
                licitacionesConDatos: r.licitaciones_con_datos,
                licitacionesTotales: r.licitaciones_totales
            },
            competidores: porCompetidor.map(c => ({
                nombre: c.nombre,
                veces: c.veces,
                gano: c.gano,
                municipios: c.municipios,
                promedio: c.promedio === null ? null : Number(c.promedio),
                minimo: c.minimo === null ? null : Number(c.minimo),
                maximo: c.maximo === null ? null : Number(c.maximo),
                desvio: c.desvio_vs_nosotros === null ? null : Number(c.desvio_vs_nosotros),
                ultimaVez: c.ultima_vez || '',
                donde: c.donde || '',
                garantias: c.garantias || '',
                garantiaPromedio: c.garantia_promedio === null ? null : Number(c.garantia_promedio),
                zonas: c.zonas || '',
                formasDeEscribirlo: c.formas_de_escribirlo
            })),
            porMunicipio: porMunicipio.map(m => ({
                municipio: m.municipio,
                licitaciones: m.licitaciones,
                competidores: m.competidores,
                promedioPorLicitacion: m.promedio_por_licitacion === null ? null : Number(m.promedio_por_licitacion)
            })),
            caraACara: caraACara.map(c => ({
                nombre: c.nombre,
                ganamos: c.ganamos,
                compartidas: c.compartidas,
                perdimos: c.perdimos,
                sinResolver: c.sin_resolver
            }))
        });
    } catch (e) {
        console.error('[api] error armando competencia:', e.message);
        res.status(500).json({ error: 'No se pudo armar la competencia: ' + e.message });
    }
});

module.exports = router;
