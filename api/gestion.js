// API de gestión comercial: sociedades y rubros, radar de oportunidades,
// pliegos, cotizaciones y contratos. Se apoya en las tablas del mapa.
const express = require('express');
const crypto = require('crypto');
const { consultar, enTransaccion } = require('../db/pool');
const { leerMunicipios } = require('../db/migrar');
const radar = require('../lib/radar');
const { analizar } = require('../lib/pliego');
const { leerNumero, leerImporte } = require('../js/numeros');
const { regimenSugerido } = require('../js/fechas-clave');
const { calcularCotizacion } = require('../js/cotizador');

const router = express.Router();

const ubicar = radar.crearUbicador(leerMunicipios());

function perfilDe(req) {
    return {
        id: (req.get('X-Perfil-Id') || '').slice(0, 60) || null,
        nombre: decodeURIComponent((req.get('X-Perfil-Nombre') || '').slice(0, 240)) || null
    };
}
const nuevoId = (pre) => pre + '_' + crypto.randomBytes(6).toString('hex');
const fecha = (d) => (d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : '');
const num = (n) => (n === null || n === undefined || n === '' ? null : Number(n));
const txt = (v, max = 4000) => String(v === null || v === undefined ? '' : v).slice(0, max);
const fechaONull = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);
// Un importe que llega de la pantalla: número argentino, nunca negativo. Si no se entiende, se corta con el motivo.
function importe(v, nombre) {
    const r = leerImporte(v, nombre);
    if (r.error) throw falta(r.error);
    return r.valor;
}
// El municipio llega como número, texto o vacío: vacío es "sin municipio", nunca ""
const muniONull = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const AMBITOS = radar.AMBITOS;
const ambitoONull = (v) => (AMBITOS.includes(v) ? v : null);

async function registrar(cliente, perfil, accion, entidad, entidadId, antes, despues) {
    await cliente.query(
        `INSERT INTO auditoria (perfil_id, perfil_nombre, accion, entidad, entidad_id, antes, despues)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [perfil.id, perfil.nombre, accion, entidad, entidadId,
         antes ? JSON.stringify(antes) : null, despues ? JSON.stringify(despues) : null]
    );
}

function manejar(fn) {
    return async (req, res) => {
        try { await fn(req, res); }
        catch (e) {
            console.error('[gestion]', req.method, req.path, e.message);
            res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo completar: ' + e.message, ...(e.confirmar ? { confirmar: e.confirmar } : {}) });
        }
    };
}
function falta(mensaje) { const e = new Error(mensaje); e.status = 400; return e; }

// ---------- Formas que ve el navegador ----------

const aOportunidad = (f) => ({
    id: f.id, fuenteId: f.fuente_id, municipioId: f.municipio_id, jurisdiccion: f.jurisdiccion,
    organismo: f.organismo, objeto: f.objeto, tipo: f.tipo, numero: f.numero,
    presupuesto: num(f.presupuesto), fechaApertura: fecha(f.fecha_apertura), horaApertura: f.hora_apertura,
    fechaPliego: fecha(f.fecha_pliego), valorPliego: num(f.valor_pliego), garantia: f.garantia,
    muestras: f.muestras, url: f.url, rubroId: f.rubro_id, coincide: f.coincide || [],
    estado: f.estado, motivo: f.motivo, licitacionId: f.licitacion_id, detectada: f.detectada_en,
    ambitoElegido: f.ambito || null, unidaCon: f.unida_con || null
});

const aPliego = (f, conTexto) => ({
    id: f.id, licitacionId: f.licitacion_id, oportunidadId: f.oportunidad_id, titulo: f.titulo,
    archivos: f.archivos || [], sumario: f.sumario || {}, requisitos: f.requisitos || [],
    creadoPor: f.creado_por, creado: f.creado_en, ...(conTexto ? { texto: f.texto } : {})
});

const aCotizacion = (f) => ({
    id: f.id, licitacionId: f.licitacion_id, pliegoId: f.pliego_id, sociedadId: f.sociedad_id,
    municipioId: f.municipio_id, jurisdiccion: f.jurisdiccion || '', titulo: f.titulo, tipo: f.tipo, estado: f.estado,
    parametros: f.parametros || {}, renglones: f.renglones || [], total: num(f.total), costo: num(f.costo),
    fecha: fecha(f.fecha), notas: f.notas, creadoPor: f.creado_por, creado: f.creado_en, actualizado: f.actualizado_en
});

// Un contrato "en ejecución" que todavía no empezó está por iniciar: no factura ni cuenta como activo
function estadoReal(f) {
    if (f.estado !== 'en-ejecucion' && f.estado !== 'por-iniciar') return f.estado;
    const d = radar.diasHasta(f.fecha_inicio);
    return d !== null && d > 0 ? 'por-iniciar' : 'en-ejecucion';
}

const aContrato = (f) => ({
    id: f.id, licitacionId: f.licitacion_id, cotizacionId: f.cotizacion_id, sociedadId: f.sociedad_id,
    municipioId: f.municipio_id, jurisdiccion: f.jurisdiccion || '', estadoReal: estadoReal(f),
    prorrogaLimite: fecha(f.prorroga_limite), plazoMeses: f.plazo_meses === null || f.plazo_meses === undefined ? null : Number(f.plazo_meses),
    diasInicio: radar.diasHasta(f.fecha_inicio), diasProrroga: radar.diasHasta(f.prorroga_limite), organismo: f.organismo, objeto: f.objeto, rubroId: f.rubro_id,
    ocNumero: f.oc_numero, expediente: f.expediente, fechaInicio: fecha(f.fecha_inicio), fechaFin: fecha(f.fecha_fin),
    montoTotal: num(f.monto_total), montoMensual: num(f.monto_mensual), estado: f.estado, prorroga: f.prorroga,
    redeterminacion: !!f.redeterminacion, redetDetalle: f.redet_detalle, redetUltima: fecha(f.redet_ultima),
    polizaVto: fecha(f.poliza_vto), polizaDetalle: f.poliza_detalle, notas: f.notas,
    diasFin: radar.diasHasta(f.fecha_fin), diasPoliza: radar.diasHasta(f.poliza_vto)
});

async function contexto() {
    const [sociedades, inscripciones, socRubros, rubros, registros] = await Promise.all([
        consultar('SELECT * FROM sociedades WHERE activa ORDER BY orden, nombre'),
        consultar('SELECT * FROM inscripciones'),
        consultar('SELECT * FROM sociedad_rubros'),
        consultar('SELECT * FROM rubros ORDER BY orden, nombre'),
        consultar('SELECT * FROM registros_proveedor')
    ]);
    return { sociedades, inscripciones, socRubros, rubros, registros };
}

// ---------- Todo de una ----------

// Lo que el mapa necesita del radar: avisos abiertos que tienen municipio
router.get('/gestion/mapa', manejar(async (req, res) => {
    const ctx = await contexto();
    // Solo las compras municipales: un hospital provincial no se resuelve con el alta del municipio
    const todas = await consultar(`SELECT * FROM oportunidades
        WHERE estado IN ('nueva','interesa') AND municipio_id IS NOT NULL
          AND (fecha_apertura IS NULL OR fecha_apertura >= current_date) ORDER BY fecha_apertura NULLS LAST`);
    const ops = todas.filter(o => radar.ambitoDe(o) === 'municipio');
    const de = (e, s) => e.porSociedad.filter(p => p.situacion === s).map(p => p.sociedadId);
    res.json({ oportunidades: ops.map(o => {
        const e = radar.evaluar(o, ctx);
        return { id: o.id, municipioId: o.municipio_id, objeto: o.objeto, tipo: o.tipo, numero: o.numero,
            fechaApertura: fecha(o.fecha_apertura), presupuesto: num(o.presupuesto), puntaje: e.puntaje, dias: e.dias,
            listas: de(e, 'lista'), enTramite: de(e, 'falta-credencial'), renovar: de(e, 'renovar'), sinAlta: de(e, 'sin-alta') };
    }) });
}));

router.get('/gestion/estado', manejar(async (req, res) => {
    const ctx = await contexto();
    const [actividades, fuentes, ops, pliegos, cotizaciones, contratos] = await Promise.all([
        consultar('SELECT * FROM sociedad_actividades ORDER BY principal DESC, origen, codigo'),
        consultar('SELECT * FROM fuentes ORDER BY nombre'),
        consultar(`SELECT * FROM oportunidades
                   WHERE estado <> 'descartada' OR actualizado_en > now() - interval '60 days'
                   ORDER BY fecha_apertura NULLS LAST`),
        consultar('SELECT id, licitacion_id, oportunidad_id, titulo, archivos, sumario, requisitos, creado_por, creado_en FROM pliegos ORDER BY creado_en DESC'),
        consultar('SELECT * FROM cotizaciones ORDER BY creado_en DESC'),
        consultar('SELECT * FROM contratos ORDER BY fecha_fin NULLS LAST')
    ]);

    res.json({
        hoy: radar.hoyIso(),
        registros: ctx.registros.map(r => ({ id: r.id, sociedadId: r.sociedad_id, registro: r.registro, estado: r.estado,
            numero: r.numero, fechaInicio: fecha(r.fecha_inicio), fechaVto: fecha(r.fecha_vto), sinVto: r.sin_vto,
            rubros: r.rubros, enlace: r.enlace, notas: r.notas, diasVto: r.fecha_vto && !r.sin_vto ? radar.diasHasta(r.fecha_vto) : null })),
        nombresRegistro: radar.NOMBRE_REGISTRO,
        rubros: ctx.rubros.map(r => ({ id: r.id, nombre: r.nombre, color: r.color, palabras: r.palabras, excluir: r.excluir, activo: r.activo })),
        sociedades: ctx.sociedades.map(s => ({
            id: s.id, nombre: s.nombre, color: s.color, razonSocial: s.razon_social, cuit: s.cuit,
            condicionIva: s.condicion_iva, domicilio: s.domicilio, objetoSocial: s.objeto_social,
            mipymeVto: fecha(s.mipyme_vto), notas: s.notas,
            actividades: actividades.filter(a => a.sociedad_id === s.id).map(a => ({
                id: a.id, origen: a.origen, codigo: a.codigo, descripcion: a.descripcion, principal: a.principal, fuente: a.fuente })),
            rubros: ctx.socRubros.filter(r => r.sociedad_id === s.id).map(r => ({
                rubroId: r.rubro_id, respaldo: r.respaldo, vendio: r.vendio, nota: r.nota }))
        })),
        inscripciones: ctx.inscripciones.map(i => ({
            id: i.id, sociedadId: i.sociedad_id, municipioId: i.municipio_id, estado: i.estado,
            fechaAlta: fecha(i.fecha_alta), fechaVto: fecha(i.fecha_vto), sinVto: i.sin_vto })),
        fuentes: fuentes.map(f => ({ id: f.id, nombre: f.nombre, url: f.url, tipo: f.tipo, activa: f.activa,
            ultimaLectura: f.ultima_lectura, ultimoEstado: f.ultimo_estado, leidos: f.leidos, nuevos: f.nuevos })),
        oportunidades: ops.map(o => ({ ...aOportunidad(o), ...radar.evaluar(o, ctx) })),
        pliegos: pliegos.map(p => aPliego(p, false)),
        cotizaciones: cotizaciones.map(aCotizacion),
        contratos: contratos.map(aContrato)
    });
}));

// ---------- Sociedades y rubros ----------

router.post('/gestion/rubros', manejar(async (req, res) => {
    const b = req.body || {};
    if (!txt(b.nombre).trim()) throw falta('El rubro necesita un nombre');
    const id = b.id || radar.normalizar(b.nombre).replace(/ /g, '-').slice(0, 40);
    const lista = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x).trim().toLowerCase()).filter(Boolean);
    await consultar(
        `INSERT INTO rubros (id, nombre, color, palabras, excluir, orden, activo)
         VALUES ($1,$2,$3,$4,$5,COALESCE($6,99),COALESCE($7,TRUE))
         ON CONFLICT (id) DO UPDATE SET nombre=EXCLUDED.nombre, color=EXCLUDED.color,
            palabras=EXCLUDED.palabras, excluir=EXCLUDED.excluir, activo=EXCLUDED.activo`,
        [id, txt(b.nombre, 80), txt(b.color || '#6366f1', 9), lista(b.palabras), lista(b.excluir), b.orden ?? null, b.activo ?? null]
    );
    const cambios = await reclasificar();
    res.json({ ok: true, id, reclasificadas: cambios });
}));

router.post('/gestion/sociedades/:id', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const { rows } = await c.query('SELECT * FROM sociedades WHERE id=$1', [req.params.id]);
        if (!rows.length) throw falta('No existe esa sociedad');
        await c.query(
            `UPDATE sociedades SET razon_social=$2, cuit=$3, condicion_iva=$4, domicilio=$5,
                    objeto_social=$6, mipyme_vto=$7, notas=$8 WHERE id=$1`,
            [req.params.id, txt(b.razonSocial, 200), txt(b.cuit, 20), txt(b.condicionIva, 60), txt(b.domicilio, 300),
             txt(b.objetoSocial), fechaONull(b.mipymeVto), txt(b.notas)]
        );
        if (Array.isArray(b.rubros)) {
            await c.query('DELETE FROM sociedad_rubros WHERE sociedad_id=$1', [req.params.id]);
            for (const r of b.rubros) {
                await c.query(
                    'INSERT INTO sociedad_rubros (sociedad_id, rubro_id, respaldo, vendio, nota) VALUES ($1,$2,$3,$4,$5)',
                    [req.params.id, r.rubroId, txt(r.respaldo || 'sin-respaldo', 20), !!r.vendio, txt(r.nota, 400)]
                );
            }
        }
        if (Array.isArray(b.actividades)) {
            await c.query('DELETE FROM sociedad_actividades WHERE sociedad_id=$1', [req.params.id]);
            for (const a of b.actividades) {
                if (!txt(a.descripcion).trim()) continue;
                await c.query(
                    `INSERT INTO sociedad_actividades (id, sociedad_id, origen, codigo, descripcion, principal, fuente)
                     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                    [a.id || nuevoId('act'), req.params.id, txt(a.origen || 'arca', 12), txt(a.codigo, 20),
                     txt(a.descripcion, 400), !!a.principal, txt(a.fuente, 300)]
                );
            }
        }
        await registrar(c, perfil, 'editar', 'sociedad', req.params.id, rows[0], b);
    });
    res.json({ ok: true });
}));

// ---------- Radar ----------

async function reclasificar() {
    const rubros = await consultar('SELECT * FROM rubros');
    const ops = await consultar(`SELECT o.id, o.objeto, o.organismo, o.jurisdiccion, o.rubro_id, o.municipio_id, o.estado, f.tipo AS fuente_tipo
        FROM oportunidades o LEFT JOIN fuentes f ON f.id = o.fuente_id WHERE o.estado IN ('nueva','interesa')`);
    let cambios = 0;
    for (const o of ops) {
        const c = radar.clasificar(o.objeto + ' ' + o.organismo, rubros);
        if (c.rubroId !== o.rubro_id) {
            await consultar('UPDATE oportunidades SET rubro_id=$2, coincide=$3 WHERE id=$1', [o.id, c.rubroId, c.coincide]);
            cambios++;
        }
        // Lo que trajo un lector y no es de ningún rubro propio sale de la lista
        if (!c.rubroId && o.fuente_tipo === 'lector' && o.estado === 'nueva') {
            await consultar("UPDATE oportunidades SET estado='descartada', motivo='No es de ningún rubro propio' WHERE id=$1", [o.id]);
        }
        if (!o.municipio_id) {
            const m = ubicar(o.jurisdiccion, o.organismo);
            if (m) await consultar('UPDATE oportunidades SET municipio_id=$2 WHERE id=$1', [o.id, m]);
        }
    }
    return cambios;
}

// ---------- Avisos repetidos ----------
// El mismo proceso suele llegar dos veces: por la planilla de Comercial y por una fuente automática.
// Se reconocen por jurisdicción + número + año (radar.claveUnion). Al unir, queda UNO solo a la vista,
// con todos los datos de los dos; el otro no se borra: pasa a "descartada" con el motivo "Repetido".

// Los datos que el aviso principal no tiene se completan con los del repetido. Nada se pisa.
const CAMPOS_UNION = ['organismo', 'tipo', 'presupuesto', 'fecha_apertura', 'hora_apertura', 'fecha_pliego',
    'valor_pliego', 'garantia', 'muestras', 'url', 'municipio_id'];
function completarCon(principal, otro) {
    const cambios = {};
    for (const k of CAMPOS_UNION) {
        const vacio = principal[k] === null || principal[k] === undefined || principal[k] === '';
        const tiene = !(otro[k] === null || otro[k] === undefined || otro[k] === '');
        if (vacio && tiene) cambios[k] = otro[k];
    }
    return cambios;
}
async function aplicarUnion(q, principal, cambios) {
    const cols = Object.keys(cambios);
    if (!cols.length) return;
    await q(`UPDATE oportunidades SET ${cols.map((c, i) => c + '=$' + (i + 2)).join(', ')} WHERE id=$1`,
        [principal.id, ...cols.map(c => cambios[c])]);
}
// Cuál de dos avisos del mismo proceso queda a la vista: el que ya se está trabajando;
// a igualdad, el de la planilla de Comercial (trae las notas escritas a mano); después, el más viejo.
function pesoAviso(o) {
    return (o.licitacion_id ? 100 : 0) + (o.estado === 'en-carrera' ? 50 : o.estado === 'interesa' ? 40 : 0)
        + (o.fuente_id === 'planilla-comercial' || o.fuente_id === 'manual' ? 10 : 0);
}

async function unirRepetidos() {
    // 1. Completar la clave de los avisos que todavía no la tienen
    const sinClave = await consultar("SELECT id, municipio_id, jurisdiccion, organismo, numero, fecha_apertura FROM oportunidades WHERE clave_union IS NULL AND numero <> ''");
    for (const o of sinClave) {
        const k = radar.claveUnion(o);
        if (k) await consultar('UPDATE oportunidades SET clave_union=$2 WHERE id=$1', [o.id, k]);
    }
    // 2. Unir los que comparten clave y siguen abiertos
    const grupos = await consultar(`SELECT clave_union FROM oportunidades
        WHERE clave_union IS NOT NULL AND clave_union <> '' AND estado <> 'descartada' GROUP BY clave_union HAVING COUNT(*) > 1`);
    let unidos = 0;
    for (const g of grupos) {
        const filas = await consultar("SELECT * FROM oportunidades WHERE clave_union=$1 AND estado <> 'descartada' ORDER BY detectada_en", [g.clave_union]);
        filas.sort((a, b) => pesoAviso(b) - pesoAviso(a));
        const principal = filas[0];
        for (const otro of filas.slice(1)) {
            // Pública 5/2026 y Privada 5/2026 son procesos distintos; dos licitaciones ya armadas tampoco se tocan
            if (!radar.mismoProceso(principal, otro) || otro.licitacion_id) continue;
            await enTransaccion(async (c) => {
                const cambios = completarCon(principal, otro);
                await aplicarUnion((s, p) => c.query(s, p), principal, cambios);
                Object.assign(principal, cambios);
                await c.query(`UPDATE oportunidades SET estado='descartada', unida_con=$2,
                        motivo='Repetido: es el mismo proceso que otro aviso, quedó unido a ese'
                               || CASE WHEN COALESCE(motivo, '') <> '' THEN ' · Nota que tenía: ' || motivo ELSE '' END,
                        actualizado_por='Unión automática', actualizado_en=now()
                     WHERE id=$1`, [otro.id, principal.id]);
                await registrar(c, { id: null, nombre: 'Unión automática' }, 'unir', 'oportunidad', principal.id,
                    { repetido: otro.id, fuente: otro.fuente_id, objeto: otro.objeto, nota: otro.motivo || '' }, { completado: Object.keys(cambios) });
            });
            unidos++;
        }
    }
    return unidos;
}

// Alta de avisos: de a uno (carga a mano) o de a muchos (planilla, lectores)
async function guardarAvisos(avisos, fuenteId, perfil) {
    const rubros = await consultar('SELECT * FROM rubros');
    let nuevos = 0, repetidos = 0, sinMunicipio = 0, unidos = 0;
    const ids = [];
    for (const a of avisos) {
        const objeto = txt(a.objeto, 600).trim();
        if (!objeto) continue;
        const jurisdiccion = txt(a.jurisdiccion, 200).trim();
        const organismo = txt(a.organismo, 300).trim();
        // Las compras de Nación no dependen de ningún municipio, aunque el texto nombre uno
        const municipioId = a.sinMunicipio ? null : (muniONull(a.municipioId) || ubicar(jurisdiccion, organismo));
        if (!municipioId) sinMunicipio++;
        const c = radar.clasificar(objeto + ' ' + organismo, rubros);
        const apertura = fechaONull(a.fechaApertura);
        const numero = txt(a.numero, 60).trim();
        const presupuesto = importe(a.presupuesto, 'El presupuesto oficial');
        const valorPliego = importe(a.valorPliego, 'El valor del pliego');
        // La misma licitación no entra dos veces aunque la traigan dos fuentes
        const clave = txt(a.clave) || [radar.normalizar(jurisdiccion || organismo), radar.normalizar(numero), apertura || '',
            numero ? '' : radar.normalizar(objeto).slice(0, 50)].join('|');
        const nuevo = { municipio_id: municipioId, jurisdiccion, organismo, numero, fecha_apertura: apertura, tipo: txt(a.tipo, 60),
            presupuesto, hora_apertura: txt(a.horaApertura, 8), fecha_pliego: fechaONull(a.fechaPliego), valor_pliego: valorPliego,
            garantia: txt(a.garantia, 80), muestras: txt(a.muestras, 80), url: txt(a.url, 600) };
        const union = radar.claveUnion(nuevo);
        if (union) {
            // ¿Ya está el mismo proceso, traído por otra fuente? Se completa ese y no se crea otro.
            const iguales = (await consultar('SELECT * FROM oportunidades WHERE clave_union=$1 AND unida_con IS NULL ORDER BY detectada_en', [union]))
                .filter(o => radar.mismoProceso(o, nuevo));
            if (iguales.length) {
                const principal = iguales.sort((x, y) => pesoAviso(y) - pesoAviso(x))[0];
                await aplicarUnion(consultar, principal, completarCon(principal, nuevo));
                repetidos++; unidos++;
                continue;
            }
        }
        const filas = await consultar(
            `INSERT INTO oportunidades
               (id, fuente_id, clave, municipio_id, jurisdiccion, organismo, objeto, tipo, numero, presupuesto,
                fecha_apertura, hora_apertura, fecha_pliego, valor_pliego, garantia, muestras, url, rubro_id, coincide,
                estado, actualizado_por, ambito, clave_union)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
             ON CONFLICT (clave) DO NOTHING RETURNING id`,
            [nuevoId('op'), fuenteId, clave, municipioId, jurisdiccion, organismo, objeto, nuevo.tipo, numero,
             presupuesto, apertura, nuevo.hora_apertura, nuevo.fecha_pliego, valorPliego,
             nuevo.garantia, nuevo.muestras, nuevo.url, c.rubroId, c.coincide,
             a.estado === 'descartada' ? 'descartada' : 'nueva', perfil.nombre, ambitoONull(a.ambito), union]
        );
        if (filas.length) { nuevos++; ids.push(filas[0].id); } else repetidos++;
    }
    if (fuenteId) {
        await consultar(
            `UPDATE fuentes SET ultima_lectura=now(), ultimo_estado='Leído', leidos=$2, nuevos=$3 WHERE id=$1`,
            [fuenteId, avisos.length, nuevos]
        );
    }
    return { recibidos: avisos.length, nuevos, repetidos, unidos, sinMunicipio, ids };
}

router.post('/gestion/oportunidades/importar', manejar(async (req, res) => {
    const b = req.body || {};
    if (!Array.isArray(b.avisos)) throw falta('Falta la lista de avisos');
    if (b.fuente && b.fuente.id) {
        await consultar(
            `INSERT INTO fuentes (id, nombre, url, tipo) VALUES ($1,$2,$3,$4)
             ON CONFLICT (id) DO UPDATE SET nombre=EXCLUDED.nombre, url=EXCLUDED.url`,
            [b.fuente.id, txt(b.fuente.nombre, 120), txt(b.fuente.url, 400), txt(b.fuente.tipo || 'planilla', 20)]
        );
    }
    res.json(await guardarAvisos(b.avisos, b.fuente ? b.fuente.id : null, perfilDe(req)));
}));

// ---------- Lectores automáticos ----------
// Cada lector trae los avisos de una fuente pública. Solo se guardan los que caen
// en alguno de los rubros configurados; el resto (obras, asfalto, etc.) se descarta.

const LECTORES = {};
for (const [id, archivo] of [['pba-contrataciones', 'pba-contrataciones'], ['boletin-pba', 'boletin-pba'],
    ['comprar', 'comprar'], ['municipios', 'municipios']]) {
    // Un lector que todavía no existe o que no carga no tiene que voltear el resto
    try { LECTORES[id] = require('../lib/fuentes/' + archivo); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') console.error('[lector ' + id + ']', e.message); }
}
const leyendo = new Set();
const estadoFuente = (id, texto) => consultar('UPDATE fuentes SET ultimo_estado=$2 WHERE id=$1', [id, texto]);

async function correrLector(id, perfil) {
    const rubros = await consultar('SELECT * FROM rubros WHERE activo');
    const deRubro = (a) => !!radar.clasificar((a.objeto || '') + ' ' + (a.organismo || ''), rubros).rubroId;
    let r;
    if (id !== 'boletin-pba') {
        // Solo se pide la ficha de lo que es de un rubro propio y todavía no está cargado
        r = await LECTORES[id].leer({
            interesa: async (f) => deRubro(f) && !(f.clave && (await consultar('SELECT 1 FROM oportunidades WHERE clave=$1', [f.clave])).length)
        });
    } else {
        r = await LECTORES[id].leer({
            dias: 7,
            yaLeida: async (ed) => (await consultar('SELECT 1 FROM fuente_lecturas WHERE fuente_id=$1 AND clave=$2', [id, ed])).length > 0,
            progreso: (t) => estadoFuente(id, t)
        });
    }
    const propios = r.avisos.filter(deRubro).map(a => id === 'comprar' ? { ...a, sinMunicipio: true }
        : { ...a, municipioId: ubicar(a.jurisdiccion, a.organismo) || ubicar((a.objeto || '').slice(0, 300), '') });
    const g = await guardarAvisos(propios, id, perfil);
    for (const ed of r.ediciones || []) {
        await consultar('INSERT INTO fuente_lecturas (fuente_id, clave, avisos) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, ed, r.avisos.length]);
    }
    const partes = [`${r.leidos} avisos leídos`, `${g.nuevos} nuevos de tus rubros`];
    if (r.ediciones) partes.unshift(r.ediciones.length ? `${r.ediciones.length} ediciones` : 'Sin ediciones nuevas');
    if (r.errores && r.errores.length) partes.push('con errores: ' + r.errores.join('; ').slice(0, 160));
    await consultar('UPDATE fuentes SET ultima_lectura=now(), ultimo_estado=$2, leidos=$3, nuevos=$4 WHERE id=$1',
        [id, partes.join(' · '), r.leidos, g.nuevos]);
    return g;
}

// Lee sola, una vez por día, cada fuente activa. Se revisa cada media hora; solo de 7 a 21 (hora argentina).
function lanzar(id, perfil) {
    if (!LECTORES[id] || leyendo.has(id)) return false;
    leyendo.add(id);
    estadoFuente(id, 'Leyendo…')
        .then(() => correrLector(id, perfil))
        .catch(e => estadoFuente(id, 'No se pudo leer: ' + String(e.message).slice(0, 200)).catch(() => {}))
        .finally(() => leyendo.delete(id));
    return true;
}
async function revisarLectores() {
    const hora = +new Intl.DateTimeFormat('es-AR', { hour: 'numeric', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    if (hora < 7 || hora >= 21) return;
    const fuentes = await consultar("SELECT id, ultima_lectura FROM fuentes WHERE tipo='lector' AND activa");
    for (const f of fuentes) {
        if (f.ultima_lectura && Date.now() - new Date(f.ultima_lectura).getTime() < 20 * 3600e3) continue;
        lanzar(f.id, { id: null, nombre: 'Lectura automática' });
    }
}
function programarLectores() {
    const tic = () => revisarLectores().catch(e => console.error('[lectores]', e.message));
    // Si cambiaron las palabras de un rubro, los avisos abiertos se vuelven a clasificar
    reclasificar().then(unirRepetidos).catch(e => console.error('[rubros]', e.message));
    setTimeout(tic, 60e3);
    setInterval(tic, 30 * 60e3).unref();
}

// Arranca la lectura y responde enseguida: el Boletín puede tardar un par de minutos
router.post('/gestion/fuentes/:id/leer', manejar(async (req, res) => {
    const id = req.params.id;
    if (!LECTORES[id]) throw falta('Esa fuente no tiene lector automático');
    lanzar(id, perfilDe(req));
    res.json({ enCurso: true });
}));

router.post('/gestion/oportunidades', manejar(async (req, res) => {
    const r = await guardarAvisos([req.body || {}], 'manual', perfilDe(req));
    if (r.unidos) throw falta('Ese proceso ya estaba en el radar (mismo número y jurisdicción): se completó con los datos nuevos');
    if (!r.nuevos) throw falta(r.repetidos ? 'Ese aviso ya estaba cargado' : 'Falta el objeto de la licitación');
    res.json(r);
}));

router.post('/gestion/oportunidades/:id/estado', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    if (!['nueva', 'interesa', 'descartada'].includes(b.estado)) throw falta('Estado no válido');
    await enTransaccion(async (c) => {
        const o = (await c.query('SELECT id, estado, objeto, unida_con FROM oportunidades WHERE id=$1', [req.params.id])).rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        await c.query('UPDATE oportunidades SET estado=$2, motivo=$3, actualizado_por=$4, actualizado_en=now() WHERE id=$1',
            [req.params.id, b.estado, txt(b.motivo, 300), perfil.nombre]);
        // Si una persona vuelve a abrir un aviso que se había unido por repetido, no se vuelve a unir solo
        // (clave_union vacía = "no unir")
        if (o.unida_con && b.estado !== 'descartada') await c.query("UPDATE oportunidades SET unida_con=NULL, clave_union='' WHERE id=$1", [o.id]);
        await registrar(c, perfil, 'editar', 'oportunidad', o.id, { estado: o.estado, objeto: o.objeto }, { estado: b.estado, motivo: txt(b.motivo, 300), objeto: o.objeto });
    });
    res.json({ ok: true });
}));

// "Vamos por esta": la oportunidad pasa a ser una licitación en preparación.
// Sirve para municipios, Provincia, Nación y CABA: el municipio solo se exige en las municipales.
router.post('/gestion/oportunidades/:id/a-licitacion', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    const b = req.body || {};
    const id = await enTransaccion(async (c) => {
        const { rows } = await c.query('SELECT * FROM oportunidades WHERE id=$1', [req.params.id]);
        const o = rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        if (o.licitacion_id) return o.licitacion_id;
        const ambito = radar.ambitoDe(o);
        if (!ambito) throw falta('Primero indicá la jurisdicción: municipio, Provincia o Nación');
        if (ambito === 'municipio' && !o.municipio_id) throw falta('Primero indicá de qué municipio es');
        const sociedades = (b.sociedades || []).slice(0, 4);
        if (sociedades.length > 1 && !['ute', 'separado'].includes(b.presentacion)) {
            throw falta('Elegiste dos sociedades: indicá si van juntas en UTE o si se presentan por separado');
        }
        const rubro = o.rubro_id ? (await c.query('SELECT nombre FROM rubros WHERE id=$1', [o.rubro_id])).rows[0] : null;
        const licId = nuevoId('lic');
        // El aviso entero pasa a la licitación: también la hora, el valor del pliego, el organismo y el enlace
        await c.query(
            `INSERT INTO licitaciones (id, municipio_id, expediente, objeto, tipo, rubro, estado_proceso,
                 fecha_apertura, fecha_pliego, monto_presupuesto, notas, origen, creado_por,
                 jurisdiccion, regimen, organismo, hora_apertura, valor_pliego, url, presentacion)
             VALUES ($1,$2,$3,$4,$5,$6,'en-preparacion',$7,$8,$9,$10,'radar',$11,$12,$13,$14,$15,$16,$17,$18)`,
            [licId, ambito === 'municipio' ? o.municipio_id : (o.municipio_id || null), o.numero, o.objeto, o.tipo, rubro ? rubro.nombre : '',
             o.fecha_apertura, o.fecha_pliego, o.presupuesto,
             [o.garantia ? 'Garantía: ' + o.garantia : '', o.muestras ? 'Muestras: ' + o.muestras : ''].filter(Boolean).join(' · '),
             perfil.nombre, ambito, regimenSugerido(ambito, null, fecha(o.fecha_apertura)),
             [o.organismo, o.jurisdiccion].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ').slice(0, 300),
             o.hora_apertura || '', o.valor_pliego, o.url || '', sociedades.length > 1 ? b.presentacion : '']
        );
        for (const s of sociedades) {
            await c.query('INSERT INTO licitacion_sociedades (licitacion_id, sociedad_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [licId, s]);
        }
        await c.query("UPDATE oportunidades SET estado='en-carrera', licitacion_id=$2, actualizado_por=$3, actualizado_en=now() WHERE id=$1",
            [o.id, licId, perfil.nombre]);
        // Los pliegos leídos desde este aviso quedan unidos a la licitación
        await c.query('UPDATE pliegos SET licitacion_id=$2 WHERE oportunidad_id=$1 AND licitacion_id IS NULL', [o.id, licId]);
        await registrar(c, perfil, 'crear', 'licitacion', licId, null, { desde: 'radar', objeto: o.objeto, municipioId: o.municipio_id || null, jurisdiccion: ambito });
        return licId;
    });
    res.json({ ok: true, licitacionId: id });
}));

// Del aviso al alta: anota que la sociedad empieza (o terminó) la inscripción donde corresponde
// a esta oportunidad: el municipio, o el registro de Provincia / Nación / CABA.
// No pisa los datos que ya tenga el alta: la fecha de alta original se conserva.
router.post('/gestion/oportunidades/:id/alta', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    const b = req.body || {};
    if (!b.sociedadId || !['iniciar', 'inscripta'].includes(b.paso)) throw falta('Falta la sociedad o el paso');
    // Al dar el alta por vigente hay que decir hasta cuándo: sin esa fecha el sistema no puede avisar
    const vto = fechaONull(b.fechaVto);
    if (b.paso === 'inscripta' && !vto && !b.sinVto) throw falta('Indicá hasta cuándo vale el alta, o marcá que no tiene vencimiento');
    if (b.paso === 'inscripta' && vto && vto < radar.hoyIso()) throw falta('Esa fecha de vencimiento ya pasó');
    const ins = await enTransaccion(async (c) => {
        const o = (await c.query('SELECT * FROM oportunidades WHERE id=$1', [req.params.id])).rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        const ambito = radar.ambitoDe(o);
        if (!ambito) throw falta('Primero indicá la jurisdicción: municipio, Provincia o Nación');
        const motivo = 'Por el aviso ' + [o.tipo, o.numero].filter(Boolean).join(' ') + ': ' + txt(o.objeto, 140)
            + (o.fecha_apertura ? ' (abre ' + fecha(o.fecha_apertura).split('-').reverse().join('/') + ')' : '');
        let fila, previa, entidad;

        if (ambito === 'municipio') {
            if (!o.municipio_id) throw falta('Primero indicá de qué municipio es');
            entidad = 'inscripcion';
            previa = (await c.query('SELECT * FROM inscripciones WHERE municipio_id=$1 AND sociedad_id=$2', [o.municipio_id, b.sociedadId])).rows[0];
            if (b.paso === 'iniciar') {
                fila = (await c.query(
                    `INSERT INTO inscripciones (id, municipio_id, sociedad_id, estado, descripcion, notas, creado_por)
                     VALUES ($1,$2,$3,'por-iniciar','Alta en trámite',$4,$5)
                     ON CONFLICT (municipio_id, sociedad_id) DO UPDATE SET estado='por-iniciar',
                        notas = CASE WHEN inscripciones.notas = '' THEN EXCLUDED.notas ELSE inscripciones.notas || E'\n' || EXCLUDED.notas END,
                        actualizado_por=$5, actualizado_en=now()
                     RETURNING *`, [nuevoId('ins'), o.municipio_id, b.sociedadId, motivo, perfil.nombre])).rows[0];
            } else {
                if (!previa) throw falta('Esa sociedad no tiene un alta iniciada en este municipio');
                fila = (await c.query(
                    `UPDATE inscripciones SET estado='inscripto', fecha_alta=COALESCE(fecha_alta, current_date),
                        fecha_vto=$3, sin_vto=$4,
                        descripcion = CASE WHEN descripcion IN ('', 'Alta en trámite') THEN 'Inscripta' ELSE descripcion END,
                        actualizado_por=$2, actualizado_en=now() WHERE id=$1 RETURNING *`,
                    [previa.id, perfil.nombre, b.sinVto ? null : vto, !!b.sinVto])).rows[0];
            }
        } else {
            const registro = radar.REGISTRO_DE[ambito];
            entidad = 'registro';
            previa = (await c.query('SELECT * FROM registros_proveedor WHERE sociedad_id=$1 AND registro=$2', [b.sociedadId, registro])).rows[0];
            if (b.paso === 'iniciar') {
                fila = (await c.query(
                    `INSERT INTO registros_proveedor (id, sociedad_id, registro, estado, fecha_inicio, notas, actualizado_por, actualizado_en)
                     VALUES ($1,$2,$3,'en-tramite',current_date,$4,$5,now())
                     ON CONFLICT (sociedad_id, registro) DO UPDATE SET estado='en-tramite',
                        fecha_inicio=COALESCE(registros_proveedor.fecha_inicio, current_date),
                        notas = CASE WHEN registros_proveedor.notas = '' THEN EXCLUDED.notas ELSE registros_proveedor.notas || E'\n' || EXCLUDED.notas END,
                        actualizado_por=$5, actualizado_en=now()
                     RETURNING *`, [nuevoId('reg'), b.sociedadId, registro, motivo, perfil.nombre])).rows[0];
            } else {
                if (!previa) throw falta('Esa sociedad no tiene el trámite iniciado en ese registro');
                fila = (await c.query(
                    `UPDATE registros_proveedor SET estado='vigente', fecha_vto=$3, sin_vto=$4, actualizado_por=$2, actualizado_en=now()
                      WHERE id=$1 RETURNING *`, [previa.id, perfil.nombre, b.sinVto ? null : vto, !!b.sinVto])).rows[0];
            }
        }
        await registrar(c, perfil, previa ? 'editar' : 'crear', entidad, fila.id, previa || null,
            { desde: 'radar', paso: b.paso, oportunidad: o.id, estado: fila.estado, sociedadId: b.sociedadId,
              municipioId: ambito === 'municipio' ? o.municipio_id : null, registro: fila.registro || null,
              fechaVto: fecha(fila.fecha_vto), sinVto: !!fila.sin_vto });
        if (o.estado === 'nueva') await c.query("UPDATE oportunidades SET estado='interesa', actualizado_por=$2, actualizado_en=now() WHERE id=$1", [o.id, perfil.nombre]);
        return fila;
    });
    res.json({ ok: true, inscripcionId: ins.id, estado: ins.estado });
}));

// Jurisdicción y municipio del aviso: siempre se pueden corregir (también volver a "se deduce sola").
router.post('/gestion/oportunidades/:id/jurisdiccion', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const o = (await c.query('SELECT * FROM oportunidades WHERE id=$1', [req.params.id])).rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        const ambito = b.ambito === undefined ? o.ambito : ambitoONull(b.ambito);
        const municipio = b.municipioId === undefined ? o.municipio_id : muniONull(b.municipioId);
        const nuevo = { ...o, ambito, municipio_id: municipio };
        await c.query('UPDATE oportunidades SET ambito=$2, municipio_id=$3, clave_union=$4, actualizado_por=$5, actualizado_en=now() WHERE id=$1',
            [o.id, ambito, municipio, o.clave_union === '' ? '' : radar.claveUnion(nuevo), perfil.nombre]);
        // La licitación que salió de este aviso acompaña la corrección
        if (o.licitacion_id) {
            const real = radar.ambitoDe(nuevo);
            if (real) await c.query('UPDATE licitaciones SET jurisdiccion=$2, municipio_id=$3 WHERE id=$1', [o.licitacion_id, real, municipio]);
        }
        await registrar(c, perfil, 'editar', 'oportunidad', o.id, { ambito: o.ambito, municipioId: o.municipio_id, objeto: o.objeto },
            { ambito, municipioId: municipio, objeto: o.objeto });
    });
    res.json({ ok: true });
}));
// Nombre anterior de la misma ruta (lo usaban pantallas ya abiertas)
router.post('/gestion/oportunidades/:id/municipio', manejar(async (req, res) => {
    await consultar('UPDATE oportunidades SET municipio_id=$2 WHERE id=$1', [req.params.id, muniONull((req.body || {}).municipioId)]);
    res.json({ ok: true });
}));

// ---------- Registros de Provincia, Nación y CABA ----------
router.post('/gestion/registros', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    if (!b.sociedadId || !radar.NOMBRE_REGISTRO[b.registro]) throw falta('Falta la sociedad o el registro');
    if (!['vigente', 'en-tramite', 'sin-alta'].includes(b.estado)) throw falta('Estado no válido');
    const vto = fechaONull(b.fechaVto);
    if (b.estado === 'vigente' && !vto && !b.sinVto) throw falta('Indicá hasta cuándo vale la credencial, o marcá que no tiene vencimiento');
    await enTransaccion(async (c) => {
        const previa = (await c.query('SELECT * FROM registros_proveedor WHERE sociedad_id=$1 AND registro=$2', [b.sociedadId, b.registro])).rows[0];
        const fila = (await c.query(
            `INSERT INTO registros_proveedor (id, sociedad_id, registro, estado, numero, fecha_inicio, fecha_vto, sin_vto, rubros, enlace, notas, actualizado_por, actualizado_en)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
             ON CONFLICT (sociedad_id, registro) DO UPDATE SET estado=EXCLUDED.estado, numero=EXCLUDED.numero,
                fecha_inicio=EXCLUDED.fecha_inicio, fecha_vto=EXCLUDED.fecha_vto, sin_vto=EXCLUDED.sin_vto, rubros=EXCLUDED.rubros,
                enlace=EXCLUDED.enlace, notas=EXCLUDED.notas, actualizado_por=EXCLUDED.actualizado_por, actualizado_en=now()
             RETURNING *`,
            [nuevoId('reg'), b.sociedadId, b.registro, b.estado, txt(b.numero, 60), fechaONull(b.fechaInicio),
             b.sinVto ? null : vto, !!b.sinVto, txt(b.rubros, 600), txt(b.enlace, 600), txt(b.notas), perfil.nombre])).rows[0];
        await registrar(c, perfil, previa ? 'editar' : 'crear', 'registro', fila.id, previa || null,
            { sociedadId: b.sociedadId, registro: b.registro, estado: b.estado, fechaVto: vto || '', sinVto: !!b.sinVto, numero: txt(b.numero, 60) });
    });
    res.json({ ok: true });
}));

// ---------- Pliegos ----------

router.post('/gestion/pliegos/analizar', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    const archivos = (b.archivos || []).filter(a => a && Array.isArray(a.paginas));
    if (!archivos.length) throw falta('No llegó el texto del pliego');
    const resultado = analizar(archivos);
    const { requisitos, ...sumario } = resultado;
    const id = nuevoId('pl');
    const titulo = txt(b.titulo, 200) || (sumario.datos.proceso ? sumario.datos.proceso.valor : archivos[0].nombre);
    const texto = archivos.map(a => a.paginas.join('\n')).join('\n').slice(0, 1500000);
    await enTransaccion(async (c) => {
        await c.query(
            `INSERT INTO pliegos (id, licitacion_id, oportunidad_id, titulo, archivos, texto, sumario, requisitos, creado_por)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [id, b.licitacionId || null, b.oportunidadId || null, titulo,
             JSON.stringify(archivos.map(a => ({ nombre: txt(a.nombre, 200), paginas: a.paginas.length }))),
             texto, JSON.stringify(sumario), JSON.stringify(requisitos), perfil.nombre]
        );
        await registrar(c, perfil, 'crear', 'pliego', id, null, { titulo, archivos: archivos.map(a => txt(a.nombre, 200)), licitacionId: b.licitacionId || null });
    });
    res.json({ ok: true, id });
}));

// Todo lo que leyó la máquina se puede corregir a mano: título, datos, papeles y a qué licitación pertenece.
router.post('/gestion/pliegos/:id', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT id, titulo, licitacion_id FROM pliegos WHERE id=$1', [req.params.id])).rows[0];
        if (!antes) throw falta('No existe ese pliego');
        if (b.titulo !== undefined && !txt(b.titulo).trim()) throw falta('El pliego necesita un título');
        const cambiaLic = Object.prototype.hasOwnProperty.call(b, 'licitacionId');
        if (cambiaLic && b.licitacionId && !(await c.query('SELECT 1 FROM licitaciones WHERE id=$1', [b.licitacionId])).rows.length) throw falta('No existe esa licitación');
        await c.query(
            `UPDATE pliegos SET titulo=COALESCE($2,titulo), sumario=COALESCE($3,sumario), requisitos=COALESCE($4,requisitos),
                    licitacion_id=CASE WHEN $6 THEN $5 ELSE licitacion_id END, actualizado_en=now() WHERE id=$1`,
            [req.params.id, b.titulo !== undefined ? txt(b.titulo, 200).trim() : null, b.sumario ? JSON.stringify(b.sumario) : null,
             Array.isArray(b.requisitos) ? JSON.stringify(b.requisitos) : null, b.licitacionId || null, cambiaLic]
        );
        // Tildar un papel no ensucia el historial: solo queda lo que cambia el contenido
        if (b.titulo !== undefined || b.sumario || cambiaLic || b.cambio) {
            await registrar(c, perfil, 'editar', 'pliego', antes.id, { titulo: antes.titulo, licitacionId: antes.licitacion_id },
                { titulo: b.titulo !== undefined ? txt(b.titulo, 200).trim() : antes.titulo,
                  licitacionId: cambiaLic ? (b.licitacionId || null) : antes.licitacion_id, cambio: txt(b.cambio, 200) });
        }
    });
    res.json({ ok: true });
}));

router.delete('/gestion/pliegos/:id', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT id, titulo, licitacion_id FROM pliegos WHERE id=$1', [req.params.id])).rows[0];
        await c.query('DELETE FROM pliegos WHERE id=$1', [req.params.id]);
        if (antes) await registrar(c, perfil, 'borrar', 'pliego', antes.id, { titulo: antes.titulo, licitacionId: antes.licitacion_id }, null);
    });
    res.json({ ok: true });
}));

// ---------- Cotizaciones ----------

// La cuenta está en js/cotizador.js: es el mismo archivo que usa el navegador.
function calcular(renglones, p) {
    const k = calcularCotizacion(renglones, p || {});
    return { ...k, filas: (renglones || []).map((r, i) => ({ ...r, ...k.filas[i] })) };
}

const ESTADOS_COT = ['borrador', 'presentada', 'ganada', 'perdida'];

router.post('/gestion/cotizaciones', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    const id = b.id || nuevoId('cot');
    const k = calcular(b.renglones, b.parametros || {});
    // Un número que no se entiende o es negativo no se guarda: se avisa cuál es
    if (k.errores.length) throw falta(k.errores[0] + '. Escribilo como 45.000 o 7.800,50.');
    const estado = ESTADOS_COT.includes(b.estado) ? b.estado : 'borrador';
    const { total, costo } = k;
    let licitacionEstado = null;
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM cotizaciones WHERE id=$1', [id])).rows[0] || null;
        const lic = b.licitacionId ? (await c.query('SELECT * FROM licitaciones WHERE id=$1', [b.licitacionId])).rows[0] : null;
        if (b.licitacionId && !lic) throw falta('No existe esa licitación');
        // "Ganada" antes de la apertura casi siempre es un error de dedo: se pide confirmar
        if (estado === 'ganada' && (!antes || antes.estado !== 'ganada') && lic && lic.fecha_apertura
            && radar.diasHasta(lic.fecha_apertura) > 0 && !b.confirmaGanada) {
            throw Object.assign(new Error('La apertura de esa licitación todavía no pasó (' + fecha(lic.fecha_apertura).split('-').reverse().join('/') + '). ¿Seguro que ya está ganada?'),
                { status: 409, confirmar: 'ganada' });
        }
        const jurisdiccion = lic ? lic.jurisdiccion : (ambitoONull(b.jurisdiccion) || (muniONull(b.municipioId) ? 'municipio' : ''));
        const municipioId = lic ? lic.municipio_id : (jurisdiccion === 'municipio' || !jurisdiccion ? muniONull(b.municipioId) : null);
        await c.query(
            `INSERT INTO cotizaciones (id, licitacion_id, pliego_id, sociedad_id, municipio_id, titulo, tipo, estado,
                  parametros, renglones, total, costo, fecha, notas, creado_por, jurisdiccion)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
             ON CONFLICT (id) DO UPDATE SET licitacion_id=EXCLUDED.licitacion_id, pliego_id=EXCLUDED.pliego_id,
                  sociedad_id=EXCLUDED.sociedad_id, municipio_id=EXCLUDED.municipio_id, titulo=EXCLUDED.titulo,
                  tipo=EXCLUDED.tipo, estado=EXCLUDED.estado, parametros=EXCLUDED.parametros, renglones=EXCLUDED.renglones,
                  total=EXCLUDED.total, costo=EXCLUDED.costo, fecha=EXCLUDED.fecha, notas=EXCLUDED.notas,
                  jurisdiccion=EXCLUDED.jurisdiccion, actualizado_por=$15, actualizado_en=now()`,
            [id, b.licitacionId || null, b.pliegoId || null, b.sociedadId || null, municipioId, txt(b.titulo, 200),
             txt(b.tipo || 'licitacion', 20), estado, JSON.stringify(b.parametros || {}),
             JSON.stringify(b.renglones || []), total, costo, fechaONull(b.fecha), txt(b.notas), perfil.nombre, jurisdiccion]
        );
        if (lic) {
            // La licitación acompaña a la cotización, pero nunca retrocede ni pisa un resultado ya cargado
            const previo = lic.estado_proceso;
            let nuevoEstado = previo;
            if (estado === 'presentada' && ['oportunidad', 'en-preparacion'].includes(previo)) nuevoEstado = 'presentada';
            if (estado === 'ganada' && ['oportunidad', 'en-preparacion', 'presentada'].includes(previo)) nuevoEstado = 'ganada';
            const ponerMonto = total > 0 && (lic.monto_ofertado === null || estado === 'presentada' || estado === 'ganada');
            await c.query('UPDATE licitaciones SET estado_proceso=$2, monto_ofertado=CASE WHEN $4 THEN $3 ELSE monto_ofertado END, actualizado_por=$5, actualizado_en=now() WHERE id=$1',
                [lic.id, nuevoEstado, total, ponerMonto, perfil.nombre]);
            if (b.sociedadId) await c.query('INSERT INTO licitacion_sociedades (licitacion_id, sociedad_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [lic.id, b.sociedadId]);
            if (b.pliegoId) await c.query('UPDATE pliegos SET licitacion_id=$2 WHERE id=$1 AND licitacion_id IS NULL', [b.pliegoId, lic.id]);
            if (nuevoEstado !== previo) {
                licitacionEstado = nuevoEstado;
                await registrar(c, perfil, 'editar', 'licitacion', lic.id, { estadoProceso: previo, objeto: lic.objeto, municipioId: lic.municipio_id },
                    { estadoProceso: nuevoEstado, objeto: lic.objeto, municipioId: lic.municipio_id, desde: 'cotizacion', montoOfertado: total });
            }
        }
        await registrar(c, perfil, antes ? 'editar' : 'crear', 'cotizacion', id,
            antes ? { titulo: antes.titulo, estado: antes.estado, total: num(antes.total), sociedadId: antes.sociedad_id, municipioId: antes.municipio_id } : null,
            { titulo: txt(b.titulo, 200), estado, total, sociedadId: b.sociedadId || null, municipioId, licitacionId: b.licitacionId || null });
    });
    res.json({ ok: true, id, total, costo, licitacionEstado });
}));

router.delete('/gestion/cotizaciones/:id', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM cotizaciones WHERE id=$1', [req.params.id])).rows[0];
        await c.query('DELETE FROM cotizaciones WHERE id=$1', [req.params.id]);
        if (antes) await registrar(c, perfil, 'borrar', 'cotizacion', antes.id,
            { titulo: antes.titulo, estado: antes.estado, total: num(antes.total), sociedadId: antes.sociedad_id, municipioId: antes.municipio_id }, null);
    });
    res.json({ ok: true });
}));

// ---------- Contratos ----------

const ESTADOS_CONTRATO = ['en-ejecucion', 'terminado', 'rescindido'];

router.post('/gestion/contratos', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    if (!txt(b.objeto).trim()) throw falta('El contrato necesita un objeto');
    const inicio = fechaONull(b.fechaInicio), fin = fechaONull(b.fechaFin);
    if (inicio && fin && fin < inicio) throw falta('El contrato no puede terminar antes de empezar: revisá las fechas');
    const montoTotal = importe(b.montoTotal, 'El monto total');
    const montoMensual = importe(b.montoMensual, 'El monto por mes');
    const plazo = leerNumero(b.plazoMeses);
    if (Number.isNaN(plazo) || (plazo !== null && (plazo < 0 || plazo > 240))) throw falta('El plazo en meses no se entiende');
    // "Por iniciar" no se guarda: sale solo de la fecha de inicio
    const estado = ESTADOS_CONTRATO.includes(b.estado) ? b.estado : 'en-ejecucion';
    const municipioId = muniONull(b.municipioId);
    const jurisdiccion = ambitoONull(b.jurisdiccion) || (municipioId ? 'municipio' : '');
    const id = b.id || nuevoId('ct');
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM contratos WHERE id=$1', [id])).rows[0] || null;
        const fila = (await c.query(
            `INSERT INTO contratos (id, licitacion_id, cotizacion_id, sociedad_id, municipio_id, organismo, objeto, rubro_id,
                  oc_numero, expediente, fecha_inicio, fecha_fin, monto_total, monto_mensual, estado, prorroga,
                  redeterminacion, redet_detalle, redet_ultima, poliza_vto, poliza_detalle, notas, creado_por,
                  jurisdiccion, prorroga_limite, plazo_meses)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
             ON CONFLICT (id) DO UPDATE SET licitacion_id=EXCLUDED.licitacion_id, sociedad_id=EXCLUDED.sociedad_id,
                  municipio_id=EXCLUDED.municipio_id, organismo=EXCLUDED.organismo, objeto=EXCLUDED.objeto,
                  rubro_id=EXCLUDED.rubro_id, oc_numero=EXCLUDED.oc_numero, expediente=EXCLUDED.expediente,
                  fecha_inicio=EXCLUDED.fecha_inicio, fecha_fin=EXCLUDED.fecha_fin, monto_total=EXCLUDED.monto_total,
                  monto_mensual=EXCLUDED.monto_mensual, estado=EXCLUDED.estado, prorroga=EXCLUDED.prorroga,
                  redeterminacion=EXCLUDED.redeterminacion, redet_detalle=EXCLUDED.redet_detalle,
                  redet_ultima=EXCLUDED.redet_ultima, poliza_vto=EXCLUDED.poliza_vto,
                  poliza_detalle=EXCLUDED.poliza_detalle, notas=EXCLUDED.notas,
                  jurisdiccion=EXCLUDED.jurisdiccion, prorroga_limite=EXCLUDED.prorroga_limite, plazo_meses=EXCLUDED.plazo_meses,
                  actualizado_por=$23, actualizado_en=now()
             RETURNING *`,
            [id, b.licitacionId || null, b.cotizacionId || null, b.sociedadId || null, jurisdiccion === 'municipio' || !jurisdiccion ? municipioId : null, txt(b.organismo, 300),
             txt(b.objeto, 600), b.rubroId || null, txt(b.ocNumero, 60), txt(b.expediente, 80), inicio,
             fin, montoTotal, montoMensual, estado,
             txt(b.prorroga, 200), !!b.redeterminacion, txt(b.redetDetalle, 600), fechaONull(b.redetUltima),
             fechaONull(b.polizaVto), txt(b.polizaDetalle, 300), txt(b.notas), perfil.nombre,
             jurisdiccion, fechaONull(b.prorrogaLimite), plazo === null ? null : Math.round(plazo)]
        )).rows[0];
        // Al historial va lo que quedó guardado (ya limpio), no lo que mandó la pantalla
        await registrar(c, perfil, antes ? 'editar' : 'crear', 'contrato', id, antes ? aContrato(antes) : null, aContrato(fila));
    });
    res.json({ ok: true, id });
}));

router.delete('/gestion/contratos/:id', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM contratos WHERE id=$1', [req.params.id])).rows[0];
        await c.query('DELETE FROM contratos WHERE id=$1', [req.params.id]);
        if (antes) await registrar(c, perfil, 'borrar', 'contrato', req.params.id, aContrato(antes), null);
    });
    res.json({ ok: true });
}));

module.exports = router;
module.exports.calcular = calcular;
module.exports.guardarAvisos = guardarAvisos;
module.exports.correrLector = correrLector;
module.exports.programarLectores = programarLectores;
