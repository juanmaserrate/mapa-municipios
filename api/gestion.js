// API de gestión comercial: sociedades y rubros, radar de oportunidades,
// pliegos, cotizaciones y contratos. Se apoya en las tablas del mapa.
const express = require('express');
const crypto = require('crypto');
const { consultar, enTransaccion } = require('../db/pool');
const { leerMunicipios } = require('../db/migrar');
const radar = require('../lib/radar');
const { analizar } = require('../lib/pliego');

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
            res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo completar: ' + e.message });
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
    estado: f.estado, motivo: f.motivo, licitacionId: f.licitacion_id, detectada: f.detectada_en
});

const aPliego = (f, conTexto) => ({
    id: f.id, licitacionId: f.licitacion_id, oportunidadId: f.oportunidad_id, titulo: f.titulo,
    archivos: f.archivos || [], sumario: f.sumario || {}, requisitos: f.requisitos || [],
    creadoPor: f.creado_por, creado: f.creado_en, ...(conTexto ? { texto: f.texto } : {})
});

const aCotizacion = (f) => ({
    id: f.id, licitacionId: f.licitacion_id, pliegoId: f.pliego_id, sociedadId: f.sociedad_id,
    municipioId: f.municipio_id, titulo: f.titulo, tipo: f.tipo, estado: f.estado,
    parametros: f.parametros || {}, renglones: f.renglones || [], total: num(f.total), costo: num(f.costo),
    fecha: fecha(f.fecha), notas: f.notas, creadoPor: f.creado_por, creado: f.creado_en, actualizado: f.actualizado_en
});

const aContrato = (f) => ({
    id: f.id, licitacionId: f.licitacion_id, cotizacionId: f.cotizacion_id, sociedadId: f.sociedad_id,
    municipioId: f.municipio_id, organismo: f.organismo, objeto: f.objeto, rubroId: f.rubro_id,
    ocNumero: f.oc_numero, expediente: f.expediente, fechaInicio: fecha(f.fecha_inicio), fechaFin: fecha(f.fecha_fin),
    montoTotal: num(f.monto_total), montoMensual: num(f.monto_mensual), estado: f.estado, prorroga: f.prorroga,
    redeterminacion: !!f.redeterminacion, redetDetalle: f.redet_detalle, redetUltima: fecha(f.redet_ultima),
    polizaVto: fecha(f.poliza_vto), polizaDetalle: f.poliza_detalle, notas: f.notas,
    diasFin: radar.diasHasta(f.fecha_fin), diasPoliza: radar.diasHasta(f.poliza_vto)
});

async function contexto() {
    const [sociedades, inscripciones, socRubros, rubros] = await Promise.all([
        consultar('SELECT * FROM sociedades WHERE activa ORDER BY orden, nombre'),
        consultar('SELECT * FROM inscripciones'),
        consultar('SELECT * FROM sociedad_rubros'),
        consultar('SELECT * FROM rubros ORDER BY orden, nombre')
    ]);
    return { sociedades, inscripciones, socRubros, rubros };
}

// ---------- Todo de una ----------

// Lo que el mapa necesita del radar: avisos abiertos que tienen municipio
router.get('/gestion/mapa', manejar(async (req, res) => {
    const ctx = await contexto();
    const ops = await consultar(`SELECT * FROM oportunidades
        WHERE estado IN ('nueva','interesa') AND municipio_id IS NOT NULL
          AND (fecha_apertura IS NULL OR fecha_apertura >= current_date) ORDER BY fecha_apertura NULLS LAST`);
    res.json({ oportunidades: ops.map(o => {
        const e = radar.evaluar(o, ctx);
        return { id: o.id, municipioId: o.municipio_id, objeto: o.objeto, tipo: o.tipo, numero: o.numero,
            fechaApertura: fecha(o.fecha_apertura), presupuesto: num(o.presupuesto), puntaje: e.puntaje, dias: e.dias,
            listas: e.porSociedad.filter(p => p.situacion === 'lista').map(p => p.sociedadId),
            enTramite: e.porSociedad.filter(p => p.situacion === 'sin-alta' && p.alta === 'en-tramite').map(p => p.sociedadId),
            sinAlta: e.porSociedad.filter(p => p.situacion === 'sin-alta' && p.alta !== 'en-tramite').map(p => p.sociedadId) };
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
        hoy: new Date().toISOString().slice(0, 10),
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
            sociedadId: i.sociedad_id, municipioId: i.municipio_id, estado: i.estado,
            fechaVto: fecha(i.fecha_vto), sinVto: i.sin_vto })),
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

// Alta de avisos: de a uno (carga a mano) o de a muchos (planilla, lectores)
async function guardarAvisos(avisos, fuenteId, perfil) {
    const rubros = await consultar('SELECT * FROM rubros');
    let nuevos = 0, repetidos = 0, sinMunicipio = 0;
    for (const a of avisos) {
        const objeto = txt(a.objeto, 600).trim();
        if (!objeto) continue;
        const jurisdiccion = txt(a.jurisdiccion, 200).trim();
        const organismo = txt(a.organismo, 300).trim();
        // Las compras de Nación no dependen de ningún municipio, aunque el texto nombre uno
        const municipioId = a.sinMunicipio ? null : (a.municipioId || ubicar(jurisdiccion, organismo));
        if (!municipioId) sinMunicipio++;
        const c = radar.clasificar(objeto + ' ' + organismo, rubros);
        const apertura = fechaONull(a.fechaApertura);
        const numero = txt(a.numero, 60).trim();
        // La misma licitación no entra dos veces aunque la traigan dos fuentes
        const clave = txt(a.clave) || [radar.normalizar(jurisdiccion || organismo), radar.normalizar(numero), apertura || '',
            numero ? '' : radar.normalizar(objeto).slice(0, 50)].join('|');
        const filas = await consultar(
            `INSERT INTO oportunidades
               (id, fuente_id, clave, municipio_id, jurisdiccion, organismo, objeto, tipo, numero, presupuesto,
                fecha_apertura, hora_apertura, fecha_pliego, valor_pliego, garantia, muestras, url, rubro_id, coincide,
                estado, actualizado_por)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
             ON CONFLICT (clave) DO NOTHING RETURNING id`,
            [nuevoId('op'), fuenteId, clave, municipioId, jurisdiccion, organismo, objeto, txt(a.tipo, 60), numero,
             num(a.presupuesto), apertura, txt(a.horaApertura, 8), fechaONull(a.fechaPliego), num(a.valorPliego),
             txt(a.garantia, 80), txt(a.muestras, 80), txt(a.url, 600), c.rubroId, c.coincide,
             a.estado === 'descartada' ? 'descartada' : 'nueva', perfil.nombre]
        );
        if (filas.length) nuevos++; else repetidos++;
    }
    if (fuenteId) {
        await consultar(
            `UPDATE fuentes SET ultima_lectura=now(), ultimo_estado='Leído', leidos=$2, nuevos=$3 WHERE id=$1`,
            [fuenteId, avisos.length, nuevos]
        );
    }
    return { recibidos: avisos.length, nuevos, repetidos, sinMunicipio };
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
    reclasificar().catch(e => console.error('[rubros]', e.message));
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
    if (!r.nuevos) throw falta(r.repetidos ? 'Ese aviso ya estaba cargado' : 'Falta el objeto de la licitación');
    res.json(r);
}));

router.post('/gestion/oportunidades/:id/estado', manejar(async (req, res) => {
    const b = req.body || {};
    if (!['nueva', 'interesa', 'descartada'].includes(b.estado)) throw falta('Estado no válido');
    await consultar(
        'UPDATE oportunidades SET estado=$2, motivo=$3, actualizado_por=$4, actualizado_en=now() WHERE id=$1',
        [req.params.id, b.estado, txt(b.motivo, 300), perfilDe(req).nombre]
    );
    res.json({ ok: true });
}));

// "Vamos por esta": la oportunidad pasa a ser una licitación en preparación
router.post('/gestion/oportunidades/:id/a-licitacion', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    const b = req.body || {};
    const id = await enTransaccion(async (c) => {
        const { rows } = await c.query('SELECT * FROM oportunidades WHERE id=$1', [req.params.id]);
        const o = rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        if (o.licitacion_id) return o.licitacion_id;
        if (!o.municipio_id) throw falta('Primero indicá de qué municipio es');
        const rubro = o.rubro_id ? (await c.query('SELECT nombre FROM rubros WHERE id=$1', [o.rubro_id])).rows[0] : null;
        const licId = nuevoId('lic');
        await c.query(
            `INSERT INTO licitaciones (id, municipio_id, expediente, objeto, tipo, rubro, estado_proceso,
                 fecha_apertura, fecha_pliego, monto_presupuesto, notas, origen, creado_por)
             VALUES ($1,$2,$3,$4,$5,$6,'en-preparacion',$7,$8,$9,$10,'radar',$11)`,
            [licId, o.municipio_id, o.numero, o.objeto, o.tipo, rubro ? rubro.nombre : '', o.fecha_apertura, o.fecha_pliego,
             o.presupuesto, [o.organismo, o.url].filter(Boolean).join(' · '), perfil.nombre]
        );
        for (const s of (b.sociedades || [])) {
            await c.query('INSERT INTO licitacion_sociedades (licitacion_id, sociedad_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [licId, s]);
        }
        await c.query("UPDATE oportunidades SET estado='en-carrera', licitacion_id=$2, actualizado_por=$3, actualizado_en=now() WHERE id=$1",
            [o.id, licId, perfil.nombre]);
        await registrar(c, perfil, 'crear', 'licitacion', licId, null, { desde: 'radar', objeto: o.objeto });
        return licId;
    });
    res.json({ ok: true, licitacionId: id });
}));

// Del aviso al alta: anota en el mapa que la sociedad empieza (o terminó) la inscripción
// en el municipio de esta oportunidad. No pisa los datos que ya tenga el alta.
router.post('/gestion/oportunidades/:id/alta', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    const b = req.body || {};
    if (!b.sociedadId || !['iniciar', 'inscripta'].includes(b.paso)) throw falta('Falta la sociedad o el paso');
    const ins = await enTransaccion(async (c) => {
        const o = (await c.query('SELECT * FROM oportunidades WHERE id=$1', [req.params.id])).rows[0];
        if (!o) throw falta('No existe esa oportunidad');
        if (!o.municipio_id) throw falta('Primero indicá de qué municipio es');
        const motivo = 'Por el aviso ' + [o.tipo, o.numero].filter(Boolean).join(' ') + ': ' + txt(o.objeto, 140)
            + (o.fecha_apertura ? ' (abre ' + fecha(o.fecha_apertura).split('-').reverse().join('/') + ')' : '');
        const previa = (await c.query('SELECT * FROM inscripciones WHERE municipio_id=$1 AND sociedad_id=$2', [o.municipio_id, b.sociedadId])).rows[0];
        let fila;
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
                `UPDATE inscripciones SET estado='inscripto', fecha_alta=current_date, fecha_vto=NULL,
                    descripcion = CASE WHEN descripcion IN ('', 'Alta en trámite') THEN 'Inscripta' ELSE descripcion END,
                    actualizado_por=$2, actualizado_en=now() WHERE id=$1 RETURNING *`, [previa.id, perfil.nombre])).rows[0];
        }
        await registrar(c, perfil, 'guardar', 'inscripcion', fila.id, previa || null, { desde: 'radar', paso: b.paso, oportunidad: o.id, estado: fila.estado });
        if (o.estado === 'nueva') await c.query("UPDATE oportunidades SET estado='interesa', actualizado_por=$2, actualizado_en=now() WHERE id=$1", [o.id, perfil.nombre]);
        return fila;
    });
    res.json({ ok: true, inscripcionId: ins.id, estado: ins.estado });
}));

router.post('/gestion/oportunidades/:id/municipio', manejar(async (req, res) => {
    await consultar('UPDATE oportunidades SET municipio_id=$2 WHERE id=$1', [req.params.id, num((req.body || {}).municipioId)]);
    res.json({ ok: true });
}));

// ---------- Pliegos ----------

router.post('/gestion/pliegos/analizar', manejar(async (req, res) => {
    const b = req.body || {};
    const archivos = (b.archivos || []).filter(a => a && Array.isArray(a.paginas));
    if (!archivos.length) throw falta('No llegó el texto del pliego');
    const resultado = analizar(archivos);
    const { requisitos, ...sumario } = resultado;
    const id = nuevoId('pl');
    const titulo = txt(b.titulo, 200) || (sumario.datos.proceso ? sumario.datos.proceso.valor : archivos[0].nombre);
    const texto = archivos.map(a => a.paginas.join('\n')).join('\n').slice(0, 1500000);
    await consultar(
        `INSERT INTO pliegos (id, licitacion_id, oportunidad_id, titulo, archivos, texto, sumario, requisitos, creado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, b.licitacionId || null, b.oportunidadId || null, titulo,
         JSON.stringify(archivos.map(a => ({ nombre: txt(a.nombre, 200), paginas: a.paginas.length }))),
         texto, JSON.stringify(sumario), JSON.stringify(requisitos), perfilDe(req).nombre]
    );
    res.json({ ok: true, id });
}));

router.post('/gestion/pliegos/:id', manejar(async (req, res) => {
    const b = req.body || {};
    const filas = await consultar(
        `UPDATE pliegos SET titulo=COALESCE($2,titulo), sumario=COALESCE($3,sumario), requisitos=COALESCE($4,requisitos),
                licitacion_id=COALESCE($5,licitacion_id), actualizado_en=now() WHERE id=$1 RETURNING id`,
        [req.params.id, b.titulo ? txt(b.titulo, 200) : null, b.sumario ? JSON.stringify(b.sumario) : null,
         b.requisitos ? JSON.stringify(b.requisitos) : null, b.licitacionId || null]
    );
    if (!filas.length) throw falta('No existe ese pliego');
    res.json({ ok: true });
}));

router.delete('/gestion/pliegos/:id', manejar(async (req, res) => {
    await consultar('DELETE FROM pliegos WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
}));

// ---------- Cotizaciones ----------

// La cuenta se hace acá y también en el navegador (para verla mientras se
// escribe). Es la misma que usa Comercial en sus planillas:
//   costo al contado = costo con IVA / (1 + tasa mensual × plazo de pago del proveedor / 30)
//   precio = costo / (1 − gastos − utilidad − impuestos) llevado al plazo de cobro
function calcular(renglones, p) {
    const tasa = (Number(p.tasaMensual) || 0) / 100;
    const cargas = ((Number(p.gastos) || 0) + (Number(p.utilidad) || 0) + (Number(p.impuestos) || 0)) / 100;
    const cobro = Number(p.diasCobro) || 0;
    let total = 0, costo = 0;
    const filas = (renglones || []).map(r => {
        const cant = Number(r.cantidad) || 0;
        const cu = Number(r.costo) || 0;
        const contado = cu / (1 + tasa * (Number(r.diasPago) || 0) / 30);
        const sugerido = cargas < 0.95 ? (contado / (1 - cargas)) * (1 + tasa * cobro / 30) : 0;
        const precio = r.precio !== '' && r.precio !== null && r.precio !== undefined ? Number(r.precio) : Math.round(sugerido);
        total += precio * cant; costo += contado * cant;
        return { ...r, contado, sugerido, precioFinal: precio };
    });
    return { filas, total, costo };
}

router.post('/gestion/cotizaciones', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    const id = b.id || nuevoId('cot');
    const { total, costo } = calcular(b.renglones, b.parametros || {});
    await consultar(
        `INSERT INTO cotizaciones (id, licitacion_id, pliego_id, sociedad_id, municipio_id, titulo, tipo, estado,
              parametros, renglones, total, costo, fecha, notas, creado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO UPDATE SET licitacion_id=EXCLUDED.licitacion_id, pliego_id=EXCLUDED.pliego_id,
              sociedad_id=EXCLUDED.sociedad_id, municipio_id=EXCLUDED.municipio_id, titulo=EXCLUDED.titulo,
              tipo=EXCLUDED.tipo, estado=EXCLUDED.estado, parametros=EXCLUDED.parametros, renglones=EXCLUDED.renglones,
              total=EXCLUDED.total, costo=EXCLUDED.costo, fecha=EXCLUDED.fecha, notas=EXCLUDED.notas,
              actualizado_por=$15, actualizado_en=now()`,
        [id, b.licitacionId || null, b.pliegoId || null, b.sociedadId || null, num(b.municipioId), txt(b.titulo, 200),
         txt(b.tipo || 'licitacion', 20), txt(b.estado || 'borrador', 20), JSON.stringify(b.parametros || {}),
         JSON.stringify(b.renglones || []), total, costo, fechaONull(b.fecha), txt(b.notas), perfil.nombre]
    );
    if (b.licitacionId && total) {
        await consultar('UPDATE licitaciones SET monto_ofertado=$2 WHERE id=$1 AND (monto_ofertado IS NULL OR $3)',
            [b.licitacionId, total, b.estado === 'presentada']);
    }
    res.json({ ok: true, id, total, costo });
}));

router.delete('/gestion/cotizaciones/:id', manejar(async (req, res) => {
    await consultar('DELETE FROM cotizaciones WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
}));

// ---------- Contratos ----------

router.post('/gestion/contratos', manejar(async (req, res) => {
    const b = req.body || {};
    const perfil = perfilDe(req);
    if (!txt(b.objeto).trim()) throw falta('El contrato necesita un objeto');
    const id = b.id || nuevoId('ct');
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM contratos WHERE id=$1', [id])).rows[0] || null;
        await c.query(
            `INSERT INTO contratos (id, licitacion_id, cotizacion_id, sociedad_id, municipio_id, organismo, objeto, rubro_id,
                  oc_numero, expediente, fecha_inicio, fecha_fin, monto_total, monto_mensual, estado, prorroga,
                  redeterminacion, redet_detalle, redet_ultima, poliza_vto, poliza_detalle, notas, creado_por)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
             ON CONFLICT (id) DO UPDATE SET licitacion_id=EXCLUDED.licitacion_id, sociedad_id=EXCLUDED.sociedad_id,
                  municipio_id=EXCLUDED.municipio_id, organismo=EXCLUDED.organismo, objeto=EXCLUDED.objeto,
                  rubro_id=EXCLUDED.rubro_id, oc_numero=EXCLUDED.oc_numero, expediente=EXCLUDED.expediente,
                  fecha_inicio=EXCLUDED.fecha_inicio, fecha_fin=EXCLUDED.fecha_fin, monto_total=EXCLUDED.monto_total,
                  monto_mensual=EXCLUDED.monto_mensual, estado=EXCLUDED.estado, prorroga=EXCLUDED.prorroga,
                  redeterminacion=EXCLUDED.redeterminacion, redet_detalle=EXCLUDED.redet_detalle,
                  redet_ultima=EXCLUDED.redet_ultima, poliza_vto=EXCLUDED.poliza_vto,
                  poliza_detalle=EXCLUDED.poliza_detalle, notas=EXCLUDED.notas, actualizado_por=$23, actualizado_en=now()`,
            [id, b.licitacionId || null, b.cotizacionId || null, b.sociedadId || null, num(b.municipioId), txt(b.organismo, 300),
             txt(b.objeto, 600), b.rubroId || null, txt(b.ocNumero, 60), txt(b.expediente, 80), fechaONull(b.fechaInicio),
             fechaONull(b.fechaFin), num(b.montoTotal), num(b.montoMensual), txt(b.estado || 'en-ejecucion', 20),
             txt(b.prorroga, 200), !!b.redeterminacion, txt(b.redetDetalle, 600), fechaONull(b.redetUltima),
             fechaONull(b.polizaVto), txt(b.polizaDetalle, 300), txt(b.notas), perfil.nombre]
        );
        await registrar(c, perfil, antes ? 'editar' : 'crear', 'contrato', id, antes, b);
    });
    res.json({ ok: true, id });
}));

router.delete('/gestion/contratos/:id', manejar(async (req, res) => {
    const perfil = perfilDe(req);
    await enTransaccion(async (c) => {
        const antes = (await c.query('SELECT * FROM contratos WHERE id=$1', [req.params.id])).rows[0];
        await c.query('DELETE FROM contratos WHERE id=$1', [req.params.id]);
        if (antes) await registrar(c, perfil, 'borrar', 'contrato', req.params.id, antes, null);
    });
    res.json({ ok: true });
}));

module.exports = router;
module.exports.calcular = calcular;
module.exports.guardarAvisos = guardarAvisos;
module.exports.correrLector = correrLector;
module.exports.programarLectores = programarLectores;
