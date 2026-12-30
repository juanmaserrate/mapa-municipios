// API de licitaciones: el registro propio de cada proceso, con su
// expediente, sus fechas, su resultado y sus competidores.
const express = require('express');
const { consultar, enTransaccion } = require('../db/pool');
const { leerImporte } = require('../js/numeros');
const { calcularFechasClave, regimenSugerido } = require('../js/fechas-clave');

const router = express.Router();

const ESTADOS = ['oportunidad', 'en-preparacion', 'presentada', 'en-evaluacion',
                 'ganada', 'perdida', 'desierta', 'desistida', 'a-clasificar'];

// Rubros: la lista es una sola para todo el sistema, la de la tabla `rubros`
// (la misma que usa el Radar). Estos seis son los nombres de la lista anterior:
// se siguen aceptando en las licitaciones que ya los tienen, para no partir los
// totales del Tablero ni borrar nada al editar.
const RUBROS = ['Alimentos', 'SAE', 'Colonias', 'Navideños', 'Electrodomésticos', 'Suministros'];
const JURISDICCIONES = ['municipio', 'provincia', 'nacion', 'caba'];
const REGIMENES = ['', 'pba-2147', 'pba-59', 'nacion-1030', 'municipal'];

// Mismo nombre aunque esté escrito distinto: "TUX S.A" = "TUX SA" = "Tux s.a."
function claveEmpresa(nombre) {
    return String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
}
const soloFechas = (o) => {
    const r = {};
    for (const [k, v] of Object.entries(o || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) r[String(k).slice(0, 40)] = v;
    return r;
};

function perfilDe(req) {
    return {
        id: (req.get('X-Perfil-Id') || '').slice(0, 60) || null,
        // Gestión manda el nombre codificado (acentos); el mapa lo manda tal cual
        nombre: (() => { const n = (req.get('X-Perfil-Nombre') || '').slice(0, 240); try { return decodeURIComponent(n); } catch (e) { return n; } })() || null
    };
}

function fecha(d) {
    return d ? d.toISOString().slice(0, 10) : '';
}

function numero(n) {
    return n === null || n === undefined ? null : Number(n);
}

function aLicitacion(f) {
    const fechasClave = f.fechas_clave || {};
    const base = {
        jurisdiccion: f.jurisdiccion || 'municipio', regimen: f.regimen || '',
        fechaApertura: fecha(f.fecha_apertura), fechaPublicacion: fecha(f.fecha_publicacion), fechasClave
    };
    return {
        id: f.id,
        municipioId: f.municipio_id,
        jurisdiccion: base.jurisdiccion,
        regimen: base.regimen,
        regimenSugerido: regimenSugerido(base.jurisdiccion, base.fechaPublicacion, base.fechaApertura),
        organismo: f.organismo || '',
        horaApertura: f.hora_apertura || '',
        valorPliego: numero(f.valor_pliego),
        url: f.url || '',
        presentacion: f.presentacion || '',
        fechasClave,
        fechasCalculadas: calcularFechasClave(base),
        sociedades: f.sociedades || [],
        expediente: f.expediente || '',
        objeto: f.objeto || '',
        tipo: f.tipo || '',
        rubro: f.rubro || '',
        estadoProceso: f.estado_proceso,
        fechaPliego: fecha(f.fecha_pliego),
        fechaMuestras: fecha(f.fecha_muestras),
        fechaPublicacion: fecha(f.fecha_publicacion),
        fechaApertura: fecha(f.fecha_apertura),
        fechaResultado: fecha(f.fecha_resultado),
        montoPresupuesto: numero(f.monto_presupuesto),
        montoOfertado: numero(f.monto_ofertado),
        montoAdjudicado: numero(f.monto_adjudicado),
        plazoMeses: f.plazo_meses === null ? null : Number(f.plazo_meses),
        notas: f.notas || '',
        origen: f.origen,
        competidores: f.competidores || [],
        creadoPor: f.creado_por,
        creado: f.creado_en,
        actualizadoPor: f.actualizado_por,
        actualizado: f.actualizado_en
    };
}

const SQL_LISTA = `
    SELECT l.*,
           COALESCE(
               (SELECT array_agg(ls.sociedad_id) FROM licitacion_sociedades ls WHERE ls.licitacion_id = l.id),
               ARRAY[]::text[]
           ) AS sociedades,
           COALESCE(
               (SELECT json_agg(json_build_object(
                   'id', c.id, 'nombre', c.nombre,
                   'montoOfertado', c.monto_ofertado, 'resultado', c.resultado, 'notas', c.notas,
                   'tipoGarantia', c.tipo_garantia, 'montoGarantia', c.monto_garantia, 'zonas', c.zonas
               ) ORDER BY c.monto_ofertado NULLS LAST) FROM licitacion_competidores c WHERE c.licitacion_id = l.id),
               '[]'::json
           ) AS competidores
      FROM licitaciones l
`;

function malo(mensaje, extra) { const e = new Error(mensaje); e.status = 400; Object.assign(e, extra || {}); return e; }

router.get('/licitaciones', async (req, res) => {
    try {
        const filas = await consultar(SQL_LISTA + ' ORDER BY COALESCE(l.fecha_apertura, l.creado_en::date) DESC');
        res.json(filas.map(aLicitacion));
    } catch (e) {
        console.error('[api] error leyendo licitaciones:', e.message);
        res.status(500).json({ error: 'No se pudieron leer las licitaciones: ' + e.message });
    }
});

router.post('/licitaciones', async (req, res) => {
    const perfil = perfilDe(req);
    const b = req.body || {};

    try {
        // La pantalla del mapa no manda la jurisdicción: al editar se conserva la que tenía
        const previa = b.id ? (await consultar('SELECT jurisdiccion FROM licitaciones WHERE id = $1', [b.id]))[0] : null;
        const jurisdiccion = JURISDICCIONES.includes(b.jurisdiccion) ? b.jurisdiccion : (previa ? previa.jurisdiccion : 'municipio');
        // Solo dos cosas obligatorias: así el área comercial puede cargar
        // una oportunidad en 10 segundos y completarla después.
        // El municipio solo es obligatorio en las compras municipales.
        if (jurisdiccion === 'municipio' && !b.municipioId) throw malo('Falta el municipio');
        if (!b.objeto || !String(b.objeto).trim()) throw malo('Falta el objeto de la licitación');

        // Importes: se leen todos igual y, si alguno no se entiende, no se guarda nada
        const imp = {};
        for (const [k, nombre] of [['montoPresupuesto', 'El presupuesto oficial'], ['montoOfertado', 'Lo ofertado'],
            ['montoAdjudicado', 'Lo adjudicado'], ['valorPliego', 'El valor del pliego']]) {
            const r = leerImporte(b[k], nombre);
            if (r.error) throw malo(r.error);
            imp[k] = r.valor;
        }
        const competidores = [];
        for (const c of (b.competidores || [])) {
            if (!c.nombre || !String(c.nombre).trim()) continue;
            const m = leerImporte(c.montoOfertado, 'La oferta de ' + String(c.nombre).trim());
            const g = leerImporte(c.montoGarantia, 'La garantía de ' + String(c.nombre).trim());
            if (m.error || g.error) throw malo(m.error || g.error);
            // Si la pantalla no manda el campo de garantía, más abajo se conserva el que había
            competidores.push({ ...c, nombre: String(c.nombre).trim(), montoOfertado: m.valor, montoGarantia: g.valor,
                mandoGarantia: Object.prototype.hasOwnProperty.call(c, 'montoGarantia') });
        }

        const estado = ESTADOS.includes(b.estadoProceso) ? b.estadoProceso : 'oportunidad';
        const id = b.id || 'lic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);

        await enTransaccion(async (cli) => {
            const antes = (await cli.query(SQL_LISTA + ' WHERE l.id = $1', [id])).rows[0] || null;

            // El rubro vale si está en la lista única, si es uno de los nombres anteriores
            // o si es el que la licitación ya tenía (editar otra cosa nunca lo borra).
            let rubro = String(b.rubro || '');
            if (b.rubro === undefined && antes) rubro = antes.rubro;
            else if (rubro && !RUBROS.includes(rubro) && !(antes && antes.rubro === rubro)) {
                const existe = (await cli.query('SELECT 1 FROM rubros WHERE nombre = $1', [rubro])).rows.length;
                if (!existe) throw malo('Ese rubro no está en la lista de rubros');
            }

            // La misma acta no se carga dos veces sin avisar: mismo lugar, mismo número, misma apertura
            if (!antes && !b.confirmarRepetida && String(b.expediente || '').trim() && b.fechaApertura) {
                const repetida = (await cli.query(
                    `SELECT id, objeto FROM licitaciones
                      WHERE municipio_id IS NOT DISTINCT FROM $1 AND jurisdiccion = $2
                        AND lower(trim(expediente)) = lower(trim($3)) AND fecha_apertura = $4::date LIMIT 1`,
                    [b.municipioId || null, jurisdiccion, b.expediente, b.fechaApertura])).rows[0];
                if (repetida) {
                    throw Object.assign(new Error('Ya hay una licitación cargada con ese número y esa fecha de apertura: "'
                        + String(repetida.objeto).slice(0, 80) + '". Si la cargás de nuevo, los competidores se cuentan dos veces.'),
                        { status: 409, repetidaId: repetida.id });
                }
            }

            // Lo que la pantalla no manda se conserva (el formulario del mapa no conoce todos los campos)
            const conserva = (k, col, def) => (b[k] !== undefined ? b[k] : (antes ? antes[col] : def));
            const fc = b.fechasClave !== undefined
                ? { manual: soloFechas((b.fechasClave || {}).manual), hitos: soloFechas((b.fechasClave || {}).hitos) }
                : (antes ? antes.fechas_clave : {});
            const regimen = conserva('regimen', 'regimen', '');

            await cli.query(
                `INSERT INTO licitaciones
                   (id, municipio_id, expediente, objeto, tipo, rubro, estado_proceso,
                    fecha_pliego, fecha_muestras,
                    fecha_publicacion, fecha_apertura, fecha_resultado,
                    monto_presupuesto, monto_ofertado, monto_adjudicado,
                    plazo_meses, notas, creado_por,
                    jurisdiccion, regimen, organismo, hora_apertura, valor_pliego, url, fechas_clave, presentacion)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,
                         NULLIF($8,'')::date, NULLIF($9,'')::date,
                         NULLIF($10,'')::date, NULLIF($11,'')::date, NULLIF($12,'')::date,
                         $13,$14,$15,$16,$17,$18,
                         $19,$20,$21,$22,$23,$24,$25,$26)
                 ON CONFLICT (id) DO UPDATE SET
                    municipio_id = EXCLUDED.municipio_id,
                    expediente = EXCLUDED.expediente,
                    objeto = EXCLUDED.objeto,
                    tipo = EXCLUDED.tipo,
                    rubro = EXCLUDED.rubro,
                    estado_proceso = EXCLUDED.estado_proceso,
                    fecha_pliego = EXCLUDED.fecha_pliego,
                    fecha_muestras = EXCLUDED.fecha_muestras,
                    fecha_publicacion = EXCLUDED.fecha_publicacion,
                    fecha_apertura = EXCLUDED.fecha_apertura,
                    fecha_resultado = EXCLUDED.fecha_resultado,
                    monto_presupuesto = EXCLUDED.monto_presupuesto,
                    monto_ofertado = EXCLUDED.monto_ofertado,
                    monto_adjudicado = EXCLUDED.monto_adjudicado,
                    plazo_meses = EXCLUDED.plazo_meses,
                    notas = EXCLUDED.notas,
                    jurisdiccion = EXCLUDED.jurisdiccion,
                    regimen = EXCLUDED.regimen,
                    organismo = EXCLUDED.organismo,
                    hora_apertura = EXCLUDED.hora_apertura,
                    valor_pliego = EXCLUDED.valor_pliego,
                    url = EXCLUDED.url,
                    fechas_clave = EXCLUDED.fechas_clave,
                    presentacion = EXCLUDED.presentacion,
                    actualizado_por = $18,
                    actualizado_en = now()`,
                [id, b.municipioId || null, b.expediente || '', String(b.objeto).trim(), b.tipo || '',
                 rubro, estado,
                 b.fechaPliego || '', b.fechaMuestras || '',
                 b.fechaPublicacion || '', b.fechaApertura || '', b.fechaResultado || '',
                 imp.montoPresupuesto, imp.montoOfertado, imp.montoAdjudicado,
                 b.plazoMeses ?? null, b.notas || '', perfil.nombre,
                 jurisdiccion, REGIMENES.includes(regimen) ? regimen : '',
                 String(conserva('organismo', 'organismo', '') || '').slice(0, 300),
                 String(conserva('horaApertura', 'hora_apertura', '') || '').slice(0, 8),
                 b.valorPliego !== undefined ? imp.valorPliego : (antes ? antes.valor_pliego : null),
                 String(conserva('url', 'url', '') || '').slice(0, 600),
                 JSON.stringify(fc || {}),
                 ['', 'ute', 'separado'].includes(conserva('presentacion', 'presentacion', '')) ? conserva('presentacion', 'presentacion', '') : '']
            );

            // Sociedades: se reemplaza el conjunto completo (soporta UTE)
            await cli.query('DELETE FROM licitacion_sociedades WHERE licitacion_id = $1', [id]);
            for (const sid of (b.sociedades || [])) {
                await cli.query(
                    'INSERT INTO licitacion_sociedades (licitacion_id, sociedad_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
                    [id, sid]
                );
            }

            // Competidores: idem. Si la pantalla no manda el monto de la garantía, se conserva el que había.
            const previos = new Map(((antes && antes.competidores) || []).map(c => [c.id, c]));
            await cli.query('DELETE FROM licitacion_competidores WHERE licitacion_id = $1', [id]);
            for (const c of competidores) {
                const previo = c.id ? previos.get(c.id) : null;
                const garantia = c.mandoGarantia ? c.montoGarantia : (previo ? previo.montoGarantia : null);
                await cli.query(
                    `INSERT INTO licitacion_competidores
                       (id, licitacion_id, nombre, monto_ofertado, resultado, notas,
                        tipo_garantia, monto_garantia, zonas)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                    [c.id || 'comp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                     id, c.nombre, c.montoOfertado,
                     ['gano', 'perdio', 'participo'].includes(c.resultado) ? c.resultado : 'participo',
                     c.notas || (previo ? previo.notas : '') || '', c.tipoGarantia || '', garantia, c.zonas || '']
                );
            }

            await cli.query(
                `INSERT INTO auditoria (perfil_id, perfil_nombre, accion, entidad, entidad_id, antes, despues)
                 VALUES ($1,$2,$3,'licitacion',$4,$5,$6)`,
                [perfil.id, perfil.nombre, antes ? 'editar' : 'crear', id,
                 antes ? JSON.stringify(aLicitacion(antes)) : null,
                 JSON.stringify({ ...b, municipioId: b.municipioId || null })]
            );
        });

        const [fila] = await consultar(SQL_LISTA + ' WHERE l.id = $1', [id]);
        res.json(aLicitacion(fila));
    } catch (e) {
        if (e.status) return res.status(e.status).json({ error: e.message, repetidaId: e.repetidaId });
        console.error('[api] error guardando licitación:', e.message);
        res.status(500).json({ error: 'No se pudo guardar: ' + e.message });
    }
});

router.delete('/licitaciones/:id', async (req, res) => {
    const perfil = perfilDe(req);
    try {
        await enTransaccion(async (cli) => {
            const { rows } = await cli.query('SELECT * FROM licitaciones WHERE id = $1', [req.params.id]);
            if (!rows.length) return;
            // El aviso del radar que la originó no puede quedar "en carrera" sin licitación: vuelve a "interesa"
            await cli.query("UPDATE oportunidades SET estado='interesa', licitacion_id=NULL WHERE licitacion_id = $1 AND estado='en-carrera'", [req.params.id]);
            await cli.query('DELETE FROM licitaciones WHERE id = $1', [req.params.id]);
            await cli.query(
                `INSERT INTO auditoria (perfil_id, perfil_nombre, accion, entidad, entidad_id, antes)
                 VALUES ($1,$2,'borrar','licitacion',$3,$4)`,
                [perfil.id, perfil.nombre, req.params.id, JSON.stringify(rows[0])]
            );
        });
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: 'No se pudo eliminar: ' + e.message });
    }
});

module.exports = router;
module.exports.RUBROS = RUBROS;
module.exports.claveEmpresa = claveEmpresa;
module.exports.aLicitacion = aLicitacion;
module.exports.SQL_LISTA = SQL_LISTA;
