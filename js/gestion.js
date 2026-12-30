// ============================================================
// Gestión Comercial: radar, pliegos, cotizaciones, contratos, sociedades
// ============================================================
// Una sola página, sin framework. El estado viene entero de /api/gestion/estado
// y cada pantalla se dibuja de nuevo cuando cambia.

const E = { datos: null, vista: 'radar', filtro: { texto: '', rubro: '', sociedad: '', cuando: 'vigentes', municipio: null }, lics: [] };
const MUNI = new Map(MUNICIPIOS.map(m => [m.id, m.nombre]));

// ---------- Utilidades ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plata = (n) => (n === null || n === undefined || isNaN(n)) ? '—' : '$ ' + Math.round(n).toLocaleString('es-AR');
const plataCorta = (n) => {
    if (!n) return '—';
    // Siempre en millones: "$ 1.200 M" se lee mejor que "$ 1,2 mil M"
    if (n >= 1e9) return '$ ' + Math.round(n / 1e6).toLocaleString('es-AR') + ' M';
    if (n >= 1e6) return '$ ' + (n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M';
    return plata(n);
};
const fechaLinda = (f) => f ? new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dias = (f) => f ? Math.round((new Date(f + 'T00:00:00Z') - new Date(E.datos.hoy + 'T00:00:00Z')) / 86400000) : null;
function cuando(d) {
    if (d === null) return 'Sin fecha';
    if (d < 0) return d === -1 ? 'Ayer' : `Hace ${-d} días`;
    if (d === 0) return 'Hoy'; if (d === 1) return 'Mañana';
    return `En ${d} días`;
}
// Para buscar sin que importen los acentos ni las mayúsculas: "lanus" encuentra "Lanús"
const sinAcentos = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const AMBITO = Object.fromEntries(FechasClave.JURISDICCIONES);
const licDe = (id) => E.lics.find(l => l.id === id);
const lugarLic = (l) => l.municipioId ? MUNI.get(l.municipioId) : (l.organismo || AMBITO[l.jurisdiccion] || '');
// Lee un importe de un campo; si no se entiende avisa y devuelve undefined (así no se guarda nada a medias)
function importeDe(texto, nombre) {
    const r = leerImporte(texto, nombre);
    if (r.error) { avisar(r.error, true); return undefined; }
    return r.valor;
}
const rubro = (id) => E.datos.rubros.find(r => r.id === id);
const soc = (id) => E.datos.sociedades.find(s => s.id === id);
const sigla = (s) => ({ r14: 'R14', ailiel: 'AIL', 'villa-reyes': 'VDR', pisabalun: 'PIS' }[s.id] || s.nombre.slice(0, 3).toUpperCase());

function perfil() {
    try { return JSON.parse(localStorage.getItem('mapa_comercial_perfil')) || null; } catch (e) { return null; }
}
async function api(ruta, cuerpo, metodo) {
    const p = perfil();
    const cab = { 'Content-Type': 'application/json' };
    if (p) { cab['X-Perfil-Id'] = p.id; cab['X-Perfil-Nombre'] = encodeURIComponent(p.nombre); }
    const r = await fetch('/api' + ruta, { method: metodo || (cuerpo ? 'POST' : 'GET'), headers: cab, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'No se pudo completar'), j, { status: r.status });
    return j;
}
function avisar(texto, mal) {
    const t = document.createElement('div');
    t.className = 'toast' + (mal ? ' mal' : ''); t.textContent = texto;
    $('#avisos').appendChild(t);
    setTimeout(() => { t.classList.add('sale'); setTimeout(() => t.remove(), 160); }, mal ? 5000 : 2600);
}
async function hacer(fn, ok) {
    try { const r = await fn(); if (ok) avisar(ok); await cargar(); return r; }
    catch (e) { avisar(e.message, true); return null; }
}

async function cargar() {
    const [g, l] = await Promise.all([api('/gestion/estado'), api('/licitaciones').catch(() => [])]);
    E.datos = g; E.lics = Array.isArray(l) ? l : (l.licitaciones || []);
    dibujar();
}

function dibujar() {
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('activa', b.dataset.vista === E.vista));
    const vig = E.datos.oportunidades.filter(o => o.estado === 'nueva' && (o.dias === null || o.dias >= 0));
    $('#cuenta-radar').textContent = vig.length || '';
    const urg = E.datos.contratos.filter(c => c.estadoReal === 'en-ejecucion' && ((c.diasFin !== null && c.diasFin <= 60) || (c.diasPoliza !== null && c.diasPoliza <= 30)));
    $('#cuenta-contratos').textContent = urg.length || '';
    if (window.barraRefrescar) window.barraRefrescar();
    ({ radar: vistaRadar, pliegos: vistaPliegos, cotizaciones: vistaCotizaciones, contratos: vistaContratos, sociedades: vistaSociedades, calendario: vistaCalendario })[E.vista]();
}

// ---------- Panel lateral ----------
function abrirPanel(html, ancho) {
    const p = $('#panel'); p.innerHTML = html; p.classList.toggle('ancho', !!ancho);
    p.classList.add('abierto'); $('#panel-fondo').classList.add('abierto');
    const c = $('.cerrar', p); if (c) c.onclick = cerrarPanel;
    return p;
}
function cerrarPanel() { $('#panel').classList.remove('abierto'); $('#panel-fondo').classList.remove('abierto'); }
$('#panel-fondo').onclick = cerrarPanel;
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarPanel(); });
$('#nav').onclick = (e) => { const b = e.target.closest('button'); if (b) { E.vista = b.dataset.vista; location.hash = E.vista; dibujar(); } };

// ============================================================
// RADAR
// ============================================================
const colorPuntaje = (p) => p >= 75 ? '#059669' : p >= 50 ? '#6366f1' : p >= 30 ? '#d97706' : '#94a3b8';

// Qué puede hacer cada sociedad con un aviso. Tres niveles: puede ofertar y adjudicar,
// puede ofertar pero falta la credencial (trámite iniciado), o no puede.
const SITUACION = {
    lista: ['ok', 'Puede ofertar y adjudicar', 'Puede ofertar y adjudicar: rubro habilitado y alta vigente'],
    'falta-credencial': ['ojo', 'Puede ofertar, falta la credencial', 'Puede ofertar con el trámite iniciado; para adjudicar tiene que estar la credencial'],
    renovar: ['mal', 'Renovar antes de la apertura', 'El alta está vigente hoy pero vence antes de la apertura'],
    'sin-alta': ['ojo', 'No puede: falta el alta', 'Tiene el rubro, falta el alta de proveedor'],
    'sin-definir': ['gris', 'Falta definir la jurisdicción', 'No se sabe qué alta hace falta: indicá la jurisdicción'],
    'sin-rubro': ['gris', 'No puede: sin el rubro', 'Inscripta, pero no tiene este rubro'],
    'fuera-zona': ['gris', 'Fuera de zona', 'Fuera de nuestra zona'],
    no: ['gris', 'No puede: sin el rubro', 'No tiene este rubro']
};
function socsDe(o) {
    return o.porSociedad.filter(p => p.situacion !== 'no').map(p => {
        const s = soc(p.sociedadId);
        const cls = p.situacion === 'lista' ? 'lista-ya' : ['sin-alta', 'falta-credencial', 'renovar'].includes(p.situacion) ? 'sin-alta' : 'no';
        return `<span class="soc ${cls}" style="--c:${s.color}" title="${esc(s.nombre)}: ${SITUACION[p.situacion][2]}">${sigla(s)}</span>`;
    }).join('');
}

function vistaRadar() {
    const f = E.filtro;
    const todas = E.datos.oportunidades;
    const vigentes = todas.filter(o => o.estado !== 'descartada' && o.estado !== 'en-carrera' && (o.dias === null || o.dias >= 0));
    let lista = todas.filter(o => {
        if (f.cuando === 'vigentes' && !(o.estado !== 'descartada' && o.estado !== 'en-carrera' && (o.dias === null || o.dias >= 0))) return false;
        if (f.cuando === 'en-carrera' && o.estado !== 'en-carrera') return false;
        if (f.cuando === 'descartadas' && o.estado !== 'descartada') return false;
        if (f.cuando === 'pasadas' && !(o.dias !== null && o.dias < 0 && o.estado !== 'descartada')) return false;
        if (f.municipio && o.municipioId !== f.municipio) return false;
        if (f.rubro && o.rubroId !== f.rubro) return false;
        if (f.sociedad && !o.porSociedad.some(p => p.sociedadId === f.sociedad && p.situacion === 'lista')) return false;
        if (f.texto) {
            const t = sinAcentos(o.objeto + ' ' + o.jurisdiccion + ' ' + o.organismo + ' ' + o.numero + ' ' + (o.municipioId ? MUNI.get(o.municipioId) : ''));
            if (!sinAcentos(f.texto).split(/\s+/).filter(Boolean).every(p => t.includes(p))) return false;
        }
        return true;
    });
    lista.sort((a, b) => f.cuando === 'pasadas' ? (b.fechaApertura || '').localeCompare(a.fechaApertura || '') : (b.puntaje - a.puntaje) || ((a.dias ?? 999) - (b.dias ?? 999)));

    // Lo urgente es lo que podemos ir a buscar: lo que está fuera de zona no cuenta
    const semana = vigentes.filter(o => o.dias !== null && o.dias <= 7 && o.zona !== 'fuera');
    const listas = vigentes.filter(o => o.porSociedad.some(p => p.situacion === 'lista'));
    const faltaAlta = vigentes.filter(o => !o.porSociedad.some(p => p.situacion === 'lista') && o.porSociedad.some(p => ['sin-alta', 'renovar', 'falta-credencial'].includes(p.situacion)));
    const enJuego = vigentes.reduce((n, o) => n + (o.presupuesto || 0), 0);
    const rubrosUsados = E.datos.rubros.filter(r => todas.some(o => o.rubroId === r.id));

    $('#vista').innerHTML = `
    <div class="cabecera">
        <div><h1>Radar de oportunidades</h1>
        <p class="sub">Cada aviso se cruza con lo que puede vender cada sociedad y con sus altas de proveedor. El puntaje dice cuánto conviene mirarlo.</p></div>
        <div class="acciones-cab"><button class="btn suave" id="buscar-nuevos" ${leyendoFuentes() ? 'disabled' : ''}>${leyendoFuentes() ? 'Buscando…' : 'Buscar avisos nuevos'}</button>
        <button class="btn" id="nuevo-aviso">+ Cargar aviso</button></div>
    </div>
    ${tiraFuentes()}
    <div class="kpis">
        <div class="kpi" style="--c:#6366f1"><b>${vigentes.length}</b><span>Oportunidades abiertas</span><small>${plataCorta(enJuego)} en presupuestos oficiales</small></div>
        <div class="kpi" style="--c:#dc2626"><b>${semana.length}</b><span>Abren en 7 días o menos</span><small>${semana.length ? esc(lugarOp(semana.sort((a, b) => a.dias - b.dias)[0])) + ' · ' + cuando(semana[0].dias).toLowerCase() : 'Nada urgente'} · sin contar fuera de zona</small></div>
        <div class="kpi" style="--c:#059669"><b>${listas.length}</b><span>Con una sociedad lista</span><small>Rubro habilitado y alta vigente a la apertura</small></div>
        <div class="kpi" style="--c:#d97706"><b>${faltaAlta.length}</b><span>Se pierden por falta de alta</span><small>Hay rubro; falta inscribirse, renovar o la credencial</small></div>
    </div>
    <div class="filtros">
        <input class="buscar" id="buscar" placeholder="Buscar por objeto, municipio u organismo…" value="${esc(f.texto)}">
        <div class="segmento" id="seg">${[['vigentes', 'Abiertas'], ['en-carrera', 'En carrera'], ['pasadas', 'Ya abrieron'], ['descartadas', 'Descartadas']].map(([k, n]) => `<button data-k="${k}" class="${f.cuando === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    </div>
    <div id="chips">
        <div class="filtros"><span class="rotulo">Rubro</span>
        ${f.municipio ? `<button class="chip on" data-muni="1" title="Quitar el filtro">Solo ${esc(MUNI.get(f.municipio) || 'un municipio')} ✕</button><a class="chip" href="/?municipio=${f.municipio}">Ver en el mapa →</a>` : ''}
        ${rubrosUsados.map(r => `<button class="chip ${f.rubro === r.id ? 'on' : ''}" data-rubro="${r.id}" style="--c:${r.color}"><i></i>${esc(r.nombre)}</button>`).join('')}
        </div>
        <div class="filtros"><span class="rotulo" title="Sociedades con rubro habilitado y alta vigente a la fecha de apertura">Lista para</span>
        ${E.datos.sociedades.map(s => `<button class="chip ${f.sociedad === s.id ? 'on' : ''}" data-soc="${s.id}" style="--c:${s.color}"><i></i>${esc(s.nombre)}</button>`).join('')}
        ${f.rubro || f.sociedad || f.texto ? '<button class="chip" data-limpiar="1">Quitar filtros ✕</button>' : ''}
        </div>
    </div>
    <div class="lista">${lista.length ? lista.slice(0, 150).map(tarjetaOp).join('') : `<div class="vacio"><b>Nada por acá</b>Probá con otro filtro o cargá un aviso nuevo.</div>`}</div>`;

    $('#buscar').oninput = (e) => { f.texto = e.target.value; const pos = e.target.selectionStart; vistaRadar(); const b = $('#buscar'); b.focus(); b.setSelectionRange(pos, pos); };
    $('#seg').onclick = (e) => { const b = e.target.closest('button'); if (b) { f.cuando = b.dataset.k; vistaRadar(); } };
    $('#chips').onclick = (e) => {
        const b = e.target.closest('.chip'); if (!b) return;
        if (b.dataset.limpiar) { f.rubro = ''; f.sociedad = ''; f.texto = ''; }
        if (b.dataset.muni) { f.municipio = null; history.replaceState(null, '', '/gestion'); }
        if (b.dataset.rubro) f.rubro = f.rubro === b.dataset.rubro ? '' : b.dataset.rubro;
        if (b.dataset.soc) f.sociedad = f.sociedad === b.dataset.soc ? '' : b.dataset.soc;
        vistaRadar();
    };
    $('.lista').onclick = (e) => { const t = e.target.closest('.op'); if (t) panelOp(t.dataset.id); };
    $('#nuevo-aviso').onclick = panelNuevoAviso;
    $('#buscar-nuevos').onclick = buscarNuevos;
    const tira = $('.fuentes'); if (tira) tira.ontoggle = () => { E.fuentesAbiertas = tira.open; };
}

// Las fuentes en un renglón: el detalle se abre solo si alguien lo pide
function tiraFuentes() {
    const ls = lectores(); if (!ls.length) return '';
    const clase = (l) => /^Leyendo/.test(l.ultimoEstado) ? 'viva' : /^No se pudo/.test(l.ultimoEstado) ? 'mal' : /con errores/.test(l.ultimoEstado || '') ? 'ojo' : '';
    const flojas = ls.filter(l => ['mal', 'ojo'].includes(clase(l))).length;
    const ultima = ls.map(l => l.ultimaLectura).filter(Boolean).sort().pop();
    const resumen = leyendoFuentes() ? '<b>Buscando avisos nuevos…</b>'
        : `<b>${ls.length} fuentes leídas solas</b> ${ultima ? '· última lectura ' + hace(ultima) : '· todavía sin leer'}${flojas ? ' · ' + flojas + (flojas === 1 ? ' con algo sin leer' : ' con algo sin leer') : ''}`;
    return `<details class="fuentes" ${E.fuentesAbiertas ? 'open' : ''}>
        <summary><span class="puntos">${ls.map(l => `<i class="${clase(l)}"></i>`).join('')}</span><span>${resumen}</span>
        <em><span>Detalle</span> <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.5 5 6.5 8 3.5"/></svg></em></summary>
        <div class="fuentes-lista">${ls.map(l => `<div class="fuente ${clase(l)}"><i></i><b>${esc(l.nombre)}</b><span>${esc(l.ultimoEstado || 'Todavía no se leyó')}${l.ultimaLectura && !/^Leyendo/.test(l.ultimoEstado) ? ' · ' + hace(l.ultimaLectura) : ''}</span></div>`).join('')}</div>
    </details>`;
}

// ---------- Lectores automáticos ----------
const lectores = () => E.datos.fuentes.filter(x => x.tipo === 'lector');
const leyendoFuentes = () => lectores().some(l => /^Leyendo/.test(l.ultimoEstado));
function hace(cuando) {
    const min = Math.round((Date.now() - new Date(cuando).getTime()) / 60000);
    if (min < 1) return 'recién';
    if (min < 60) return 'hace ' + min + ' min';
    if (min < 1440) return 'hace ' + Math.round(min / 60) + ' h';
    return 'hace ' + Math.round(min / 1440) + ' días';
}
let _sondeo = null;
async function buscarNuevos() {
    const antes = E.datos.oportunidades.length;
    let lanzados = 0;
    for (const l of lectores()) {
        try { await api('/gestion/fuentes/' + l.id + '/leer', {}); lanzados++; } catch (e) { /* esa fuente no tiene lector todavía */ }
    }
    if (!lanzados) return avisar('No hay fuentes para leer', true);
    await cargar();
    clearInterval(_sondeo);
    _sondeo = setInterval(async () => {
        try { E.datos = await api('/gestion/estado'); } catch (e) { return; }
        if (E.vista === 'radar' && !$('#panel').classList.contains('abierto')) vistaRadar();
        if (!leyendoFuentes()) {
            clearInterval(_sondeo);
            const n = E.datos.oportunidades.length - antes;
            avisar(n > 0 ? n + (n === 1 ? ' aviso nuevo' : ' avisos nuevos') : 'No hay avisos nuevos');
        }
    }, 3000);
}

const lugarOp = (o) => o.municipioId && o.ambito === 'municipio' ? MUNI.get(o.municipioId) : (o.jurisdiccion || o.organismo || (o.municipioId ? MUNI.get(o.municipioId) : ''));
const enlaceBueno = (u) => /^https?:\/\//i.test(u || '');

function tarjetaOp(o) {
    const r = rubro(o.rubroId);
    const urg = o.dias !== null && o.dias >= 0 && o.dias <= 3;
    return `<article class="op ${o.dias !== null && o.dias < 0 ? 'pasada' : ''}" data-id="${o.id}">
        <div class="aro" style="--p:${o.puntaje};--c:${colorPuntaje(o.puntaje)}"><b>${o.puntaje}</b></div>
        <div>
            <div class="op-titulo">${esc(o.objeto)}</div>
            <div class="op-meta">
                <span>${esc(lugarOp(o))}</span>
                ${o.ambito && o.ambito !== 'municipio' ? `<span class="etq gris">${esc(AMBITO[o.ambito])}</span>` : ''}
                ${o.tipo || o.numero ? `<span>${esc([o.tipo, o.numero].filter(Boolean).join(' '))}</span>` : ''}
                ${r ? `<span class="etq" style="--c:${r.color}">${esc(r.nombre)}</span>` : '<span class="etq gris">Sin rubro</span>'}
                ${o.estado === 'interesa' ? '<span class="etq azul">Interesa</span>' : ''}${o.estado === 'en-carrera' ? '<span class="etq ok">En carrera</span>' : ''}
            </div>
        </div>
        <div class="op-der">
            ${o.presupuesto ? `<span class="monto">${plataCorta(o.presupuesto)}</span>` : ''}
            <span class="etq ${urg ? 'mal' : o.dias !== null && o.dias < 0 ? 'gris' : 'azul'}">${o.fechaApertura ? fechaLinda(o.fechaApertura) + ' · ' + cuando(o.dias) : 'Sin fecha'}</span>
            <div class="socs">${socsDe(o)}</div>
        </div>
    </article>`;
}

function panelOp(id) {
    const o = E.datos.oportunidades.find(x => x.id === id); if (!o) return;
    const r = rubro(o.rubroId);
    const donde = o.registro ? 'en el ' + E.datos.nombresRegistro[o.registro] : 'en este municipio';
    const texto = { vigente: 'Alta vigente', 'vence-antes': 'Alta vigente hoy, pero vence antes de la apertura', vencida: 'Alta vencida', 'en-tramite': 'Alta en trámite',
        'sin-alta': 'Sin alta ' + donde, 'no-aplica': 'No depende de un alta', 'sin-definir': o.ambito === 'municipio' ? 'Falta indicar el municipio' : 'Falta definir quién compra' };
    const resp = { fiscal: 'actividad inscripta', objeto: 'solo por estatuto', 'sin-respaldo': 'sin el rubro' };
    // Se propone una sola sociedad: la primera que puede adjudicar (mejor si ya vendió el rubro). Ir con dos es una decisión.
    const listas = o.porSociedad.filter(x => x.situacion === 'lista');
    const propuesta = (listas.find(x => x.vendio) || listas[0] || {}).sociedadId;
    const unida = o.unidaCon ? E.datos.oportunidades.find(x => x.id === o.unidaCon) : null;
    const botonAlta = (ps, s) => {
        if (!['sin-alta', 'renovar', 'falta-credencial'].includes(ps.situacion)) return '';
        if (ps.alta === 'en-tramite') return `<button class="btn chico suave" data-alta="inscripta" data-soc="${s.id}" title="Ya nos dieron el alta">Ya está inscripta</button>`;
        if (ps.alta === 'vencida' || ps.alta === 'vence-antes') return `<button class="btn chico suave" data-alta="inscripta" data-soc="${s.id}" title="Cargar hasta cuándo vale la renovación">Ya la renové</button>`;
        return `<button class="btn chico" data-alta="iniciar" data-soc="${s.id}" title="Queda anotada como alta en trámite">Iniciar alta</button>`;
    };
    const p = abrirPanel(`
    <div class="panel-cab">
        <div class="aro" style="--p:${o.puntaje};--c:${colorPuntaje(o.puntaje)}"><b>${o.puntaje}</b></div>
        <h2>${esc(o.objeto)}</h2><button class="cerrar">✕</button>
    </div>
    <div class="panel-cuerpo">
        ${unida ? `<div class="aviso">Este aviso es el mismo proceso que otro que ya estaba cargado y quedó unido a ese. <button class="btn chico suave" data-ir="${unida.id}">Abrir el principal</button></div>` : ''}
        <div class="bloque"><h3>Por qué este puntaje</h3><div class="razones">
            ${o.razones.map(z => `<div class="razon ${z.ok ? '' : 'no'}"><i>${z.ok ? '✓' : '!'}</i>${esc(z.texto)}</div>`).join('')}
            ${o.coincide.length ? `<div class="razon"><i>✓</i>Entró por: ${o.coincide.map(c => `<span class="palabra">${esc(c)}</span>`).join(' ')}</div>` : ''}
        </div></div>
        <div class="bloque"><h3>Datos del aviso</h3><div class="datos">
            <div class="dato"><small>Quién licita</small><b>${esc(o.jurisdiccion || '—')}</b></div>
            <div class="dato"><small>Organismo</small><b>${esc(o.organismo || '—')}</b></div>
            <div class="dato"><small>Proceso</small><b>${esc([o.tipo, o.numero].filter(Boolean).join(' ') || '—')}</b></div>
            <div class="dato"><small>Presupuesto oficial</small><b>${plata(o.presupuesto)}</b></div>
            <div class="dato"><small>Apertura</small><b>${fechaLinda(o.fechaApertura)} ${esc(o.horaApertura)}</b></div>
            <div class="dato"><small>Compra del pliego hasta</small><b>${fechaLinda(o.fechaPliego)}</b></div>
            <div class="dato"><small>Valor del pliego</small><b>${plata(o.valorPliego)}</b></div>
            <div class="dato"><small>Rubro</small><b>${esc(r ? r.nombre : 'Sin clasificar')}</b></div>
            ${o.garantia ? `<div class="dato"><small>Garantía</small><b>${esc(o.garantia)}</b></div>` : ''}
            ${o.muestras ? `<div class="dato"><small>Muestras</small><b>${esc(o.muestras)}</b></div>` : ''}
        </div>
        ${enlaceBueno(o.url) ? `<a class="btn suave" style="margin-top:10px" href="${esc(o.url)}" target="_blank" rel="noopener">Ver el aviso original ↗</a>` : '<p class="sub" style="font-size:12px;margin-top:8px">Este aviso no trae enlace al original.</p>'}
        </div>
        <div class="bloque"><h3>Quién compra</h3>
            <div class="form">
                <label class="c">Jurisdicción
                    <select class="campo" id="op-ambito">
                        <option value="">Que la deduzca el sistema${!o.ambitoElegido && o.ambito ? ' (hoy: ' + esc(AMBITO[o.ambito]) + ')' : ''}</option>
                        ${FechasClave.JURISDICCIONES.map(([k, n]) => `<option value="${k}" ${o.ambitoElegido === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                    </select></label>
                <label class="c">Municipio
                    <select class="campo" id="op-muni"><option value="">— Ninguno —</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === o.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
            </div>
            <p class="sub" style="font-size:12px;margin-top:6px">${!o.ambito ? 'No se pudo deducir: elegí la jurisdicción para saber qué alta hace falta.'
                : o.ambito === 'municipio' ? 'Compra municipal: hace falta el alta de proveedor en el municipio.'
                : 'Compra de ' + esc(AMBITO[o.ambito]) + ': no depende del alta municipal sino del ' + esc(E.datos.nombresRegistro[o.registro] || 'registro de esa jurisdicción') + ' (se carga en Sociedades).'} Se puede corregir cuando quieras.</p>
            ${o.municipioId ? `<a class="btn suave chico" style="margin-top:8px" href="/?municipio=${o.municipioId}">Ver ${esc(MUNI.get(o.municipioId) || 'el municipio')} en el mapa →</a>` : ''}
        </div>
        <div class="bloque"><h3>Con qué sociedad nos presentamos</h3>
            ${o.porSociedad.map(ps => { const s = soc(ps.sociedadId); const [cls, etiqueta] = SITUACION[ps.situacion];
                return `<label class="fila-soc" data-fila="${s.id}"><input type="checkbox" value="${s.id}" ${s.id === propuesta ? 'checked' : ''}>
                    <div><b><span class="punto" style="--c:${s.color}"></span> ${esc(s.nombre)}</b>
                    <small>${texto[ps.alta]}${ps.diasVto !== null && ps.diasVto >= 0 && (ps.diasVto <= 45 || ps.alta === 'vence-antes') ? ` (vence en ${ps.diasVto} días)` : ''} · rubro: ${resp[ps.respaldo]}${ps.vendio ? ' · ya lo vendió' : ''}</small></div>
                    ${botonAlta(ps, s)}
                    <span class="etq ${cls}">${etiqueta}</span></label>`; }).join('')}
            <div id="op-presentacion" class="aviso" hidden>
                <b>Elegiste más de una sociedad. ¿Cómo van?</b>
                <label class="opcion"><input type="radio" name="op-pres" value="ute"> Juntas, en UTE: una sola oferta a nombre de las dos.</label>
                <label class="opcion"><input type="radio" name="op-pres" value="separado"> Por separado: cada una con su oferta.</label>
                <small>Ojo con "por separado": dos empresas del mismo grupo ofertando en la misma licitación pueden verse como ofertas coordinadas. Revisá el pliego y decidilo a conciencia.</small>
            </div>
        </div>
        ${o.estado === 'descartada' && o.motivo ? `<div class="aviso">Descartada: ${esc(o.motivo)}</div>` : ''}
    </div>
    <div class="panel-pie">
        ${o.estado === 'descartada' ? `<button class="btn fantasma" data-a="nueva">Volver a mirar</button>` : `<button class="btn peligro" data-a="descartar">Descartar</button>`}
        ${o.estado === 'nueva' ? `<button class="btn suave" data-a="interesa">Me interesa</button>` : ''}
        ${o.licitacionId ? `<button class="btn" data-a="ver-lic">Ya está en licitaciones: abrirla →</button>` : `<button class="btn" data-a="vamos">Vamos por esta →</button>`}
    </div>`);

    // Alta: iniciar es un clic; darla por vigente pide hasta cuándo vale (sin esa fecha el sistema no puede avisar)
    p.querySelectorAll('[data-alta]').forEach(b => b.onclick = async (e) => {
        e.preventDefault();
        const fila = b.closest('.fila-soc');
        p.querySelectorAll('.mini-alta').forEach(x => x.remove());
        if (b.dataset.alta === 'iniciar') {
            const r2 = await hacer(() => api(`/gestion/oportunidades/${id}/alta`, { sociedadId: b.dataset.soc, paso: 'iniciar' }), 'Alta iniciada: quedó anotada en trámite');
            if (r2) panelOp(id);
            return;
        }
        const mini = document.createElement('div');
        mini.className = 'mini-alta';
        mini.innerHTML = `<label class="c">Vale hasta<input class="campo" type="date" id="ma-vto" min="${E.datos.hoy}"></label>
            <label class="opcion"><input type="checkbox" id="ma-sin"> No tiene vencimiento</label>
            <button class="btn chico" id="ma-ok">Guardar</button><button class="btn chico fantasma" id="ma-no">Cancelar</button>`;
        fila.after(mini);
        $('#ma-vto', mini).focus();
        $('#ma-sin', mini).onchange = (ev) => { $('#ma-vto', mini).disabled = ev.target.checked; };
        $('#ma-no', mini).onclick = () => mini.remove();
        $('#ma-ok', mini).onclick = async () => {
            const fechaVto = $('#ma-vto', mini).value, sinVto = $('#ma-sin', mini).checked;
            if (!fechaVto && !sinVto) return avisar('Indicá hasta cuándo vale el alta, o marcá que no tiene vencimiento', true);
            const r2 = await hacer(() => api(`/gestion/oportunidades/${id}/alta`, { sociedadId: b.dataset.soc, paso: 'inscripta', fechaVto, sinVto }), 'Alta registrada');
            if (r2) panelOp(id);
        };
    });
    const guardarJur = () => hacer(() => api(`/gestion/oportunidades/${id}/jurisdiccion`, { ambito: $('#op-ambito', p).value || null, municipioId: $('#op-muni', p).value || null }), 'Guardado').then((r2) => { if (r2) panelOp(id); });
    $('#op-ambito', p).onchange = guardarJur;
    $('#op-muni', p).onchange = guardarJur;
    const marcadas = () => [...p.querySelectorAll('.fila-soc input:checked')].map(i => i.value);
    p.querySelectorAll('.fila-soc input').forEach(i => i.onchange = () => { $('#op-presentacion', p).hidden = marcadas().length < 2; });
    const ir = $('[data-ir]', p); if (ir) ir.onclick = () => panelOp(ir.dataset.ir);
    $('.panel-pie', p).onclick = async (e) => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'descartar') {
            const motivo = prompt('¿Por qué la descartamos? (queda anotado para la próxima)', 'No es de nuestro rubro'); if (motivo === null) return;
            await hacer(() => api(`/gestion/oportunidades/${id}/estado`, { estado: 'descartada', motivo }), 'Descartada'); cerrarPanel();
        } else if (a === 'interesa' || a === 'nueva') {
            await hacer(() => api(`/gestion/oportunidades/${id}/estado`, { estado: a }), 'Listo'); cerrarPanel();
        } else if (a === 'ver-lic') {
            panelLicitacion(o.licitacionId);
        } else if (a === 'vamos') {
            const sociedades = marcadas();
            const pres = (p.querySelector('[name="op-pres"]:checked') || {}).value || '';
            if (sociedades.length > 1 && !pres) { $('#op-presentacion', p).hidden = false; return avisar('Indicá si van juntas en UTE o por separado', true); }
            const r2 = await hacer(() => api(`/gestion/oportunidades/${id}/a-licitacion`, { sociedades, presentacion: pres }), 'Pasó a licitaciones en preparación');
            if (r2) panelLicitacion(r2.licitacionId);
        }
    };
}

function panelNuevoAviso() {
    const p = abrirPanel(`
    <div class="panel-cab"><h2>Cargar un aviso</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo"><div class="form">
        <label class="c todo">Objeto de la licitación<textarea class="campo" id="a-objeto" placeholder="Ej.: Adquisición de alimentos secos para Desarrollo Social"></textarea></label>
        <label class="c">Quién licita<input class="campo" id="a-jur" placeholder="Municipalidad de…, Ministerio de…"></label>
        <label class="c">Organismo<input class="campo" id="a-org" placeholder="Desarrollo Social, Consejo Escolar…"></label>
        <label class="c">Jurisdicción<select class="campo" id="a-ambito"><option value="">Que la deduzca el sistema</option>${FechasClave.JURISDICCIONES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
        <label class="c">Tipo<select class="campo" id="a-tipo"><option>Licitación Pública</option><option>Licitación Privada</option><option>Concurso de Precios</option><option>Contratación Directa</option></select></label>
        <label class="c">Número<input class="campo" id="a-num" placeholder="25/2027"></label>
        <label class="c">Presupuesto oficial<input class="campo" id="a-ppto" inputmode="decimal" placeholder="180.000.000"></label>
        <label class="c">Valor del pliego<input class="campo" id="a-vp" inputmode="decimal" placeholder="45.000"></label>
        <label class="c">Fecha de apertura<input class="campo" type="date" id="a-ap"></label>
        <label class="c">Hora<input class="campo" id="a-hora" type="time"></label>
        <label class="c todo">Enlace al aviso<input class="campo" id="a-url" placeholder="https://"></label>
    </div><p class="sub">El municipio y el rubro se reconocen solos por el texto. Los importes se escriben como 45.000 o 7.800,50.</p></div>
    <div class="panel-pie"><button class="btn" id="a-guardar">Guardar aviso</button></div>`);
    const v = (id) => $('#' + id, p).value.trim();
    $('#a-guardar', p).onclick = async () => {
        const presupuesto = importeDe(v('a-ppto'), 'El presupuesto oficial'); if (presupuesto === undefined) return;
        const valorPliego = importeDe(v('a-vp'), 'El valor del pliego'); if (valorPliego === undefined) return;
        if (v('a-url') && !enlaceBueno(v('a-url'))) return avisar('El enlace tiene que empezar con http:// o https://', true);
        const r = await hacer(() => api('/gestion/oportunidades', { objeto: v('a-objeto'), jurisdiccion: v('a-jur'), organismo: v('a-org'), tipo: v('a-tipo'), numero: v('a-num'),
            ambito: v('a-ambito') || null, presupuesto, valorPliego, fechaApertura: v('a-ap'), horaApertura: v('a-hora'), url: v('a-url') }), 'Aviso cargado');
        if (r) cerrarPanel();
    };
}

// ============================================================
// LICITACIÓN: el proceso entero en un panel (sirve para municipio, Provincia y Nación)
// ============================================================
const ESTADOS_LIC = [['oportunidad', 'Oportunidad'], ['en-preparacion', 'En preparación'], ['presentada', 'Presentada'], ['en-evaluacion', 'En evaluación'],
    ['ganada', 'Ganada'], ['perdida', 'Perdida'], ['desierta', 'Desierta'], ['desistida', 'Desistida'], ['a-clasificar', 'A clasificar']];
const estadoLic = (e) => (ESTADOS_LIC.find(x => x[0] === e) || [e, e])[1];

function panelLicitacion(id) {
    const base = licDe(id); if (!base) return avisar('No encuentro esa licitación', true);
    const l = JSON.parse(JSON.stringify(base));
    l.fechasClave = { manual: { ...((l.fechasClave || {}).manual || {}) }, hitos: { ...((l.fechasClave || {}).hitos || {}) } };
    const pliegos = E.datos.pliegos.filter(x => x.licitacionId === id);
    const cots = E.datos.cotizaciones.filter(x => x.licitacionId === id);
    const contrato = E.datos.contratos.find(x => x.licitacionId === id);
    const aviso = E.datos.oportunidades.find(x => x.licitacionId === id);
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${esc(l.objeto)}<br><small style="font-weight:500;color:var(--suave);font-size:12.5px">${esc([lugarLic(l), [l.tipo, l.expediente].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</small></h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        <div class="bloque"><h3>El proceso</h3><div class="form">
            <label class="c">Estado<select class="campo" id="l-estado">${ESTADOS_LIC.filter(([k]) => k !== 'a-clasificar' || l.estadoProceso === k).map(([k, n]) => `<option value="${k}" ${k === l.estadoProceso ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label class="c">Jurisdicción<select class="campo" id="l-jur">${FechasClave.JURISDICCIONES.map(([k, n]) => `<option value="${k}" ${k === l.jurisdiccion ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <label class="c" id="l-muni-caja">Municipio<select class="campo" id="l-muni"><option value="">— Ninguno —</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === l.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
            <label class="c">Organismo<input class="campo" id="l-org" value="${esc(l.organismo)}"></label>
            <label class="c">Apertura<input class="campo" type="date" id="l-ap" value="${esc(l.fechaApertura || '')}"></label>
            <label class="c">Hora<input class="campo" type="time" id="l-hora" value="${esc((l.horaApertura || '').slice(0, 5))}"></label>
            <label class="c">Publicación<input class="campo" type="date" id="l-pub" value="${esc(l.fechaPublicacion || '')}"></label>
            <label class="c">Compra del pliego hasta<input class="campo" type="date" id="l-pliego" value="${esc(l.fechaPliego || '')}"></label>
            <label class="c">Presupuesto oficial<input class="campo" id="l-ppto" inputmode="decimal" value="${esc(escribirNumero(l.montoPresupuesto))}"></label>
            <label class="c">Valor del pliego<input class="campo" id="l-vp" inputmode="decimal" value="${esc(escribirNumero(l.valorPliego))}"></label>
            <label class="c">Ofertamos<input class="campo" id="l-of" inputmode="decimal" value="${esc(escribirNumero(l.montoOfertado))}"></label>
            <label class="c">Adjudicado<input class="campo" id="l-adj" inputmode="decimal" value="${esc(escribirNumero(l.montoAdjudicado))}"></label>
        </div>
        <div class="socs-lic" id="l-socs"><span class="rotulo">Sociedades</span>${E.datos.sociedades.map(s => `<label class="opcion"><input type="checkbox" value="${s.id}" ${l.sociedades.includes(s.id) ? 'checked' : ''}> <span class="punto" style="--c:${s.color}"></span> ${esc(s.nombre)}</label>`).join('')}
            <select class="campo" id="l-pres" style="width:auto" ${l.sociedades.length > 1 ? '' : 'hidden'}><option value="">¿Cómo van?</option><option value="ute" ${l.presentacion === 'ute' ? 'selected' : ''}>Juntas, en UTE</option><option value="separado" ${l.presentacion === 'separado' ? 'selected' : ''}>Por separado</option></select></div>
        ${enlaceBueno(l.url) ? `<a class="btn suave chico" style="margin-top:10px" href="${esc(l.url)}" target="_blank" rel="noopener">Ver el aviso original ↗</a>` : ''}
        </div>

        <div class="bloque"><h3>Fechas clave</h3>
            <label class="c" style="max-width:360px">Reglas que se aplican<select class="campo" id="l-reg">${FechasClave.REGIMENES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label>
            <p class="sub" id="l-reg-nota" style="font-size:12px;margin:6px 0 10px"></p>
            <div id="l-fechas"></div>
            <div class="form" style="margin-top:12px">${FechasClave.HITOS.map(([k, n]) => `<label class="c">${esc(n)}<input class="campo" type="date" data-hito="${k}" value="${esc(l.fechasClave.hitos[k] || '')}"></label>`).join('')}</div>
            <p class="sub" style="font-size:12px;margin-top:8px">Los días hábiles se cuentan de lunes a viernes sin los feriados nacionales. <b>No cuenta feriados locales ni asuetos</b>: si hay alguno, corregí la fecha a mano. Toda fecha calculada se puede cambiar; las cambiadas quedan marcadas.</p>
        </div>

        <div class="bloque"><h3>Las etapas de esta licitación</h3><div class="etapas">
            <div class="etapa"><b>Aviso</b>${aviso ? `<button class="btn chico suave" data-op="${aviso.id}">Abrir el aviso del radar</button>` : '<span class="sub">Cargada a mano, sin aviso del radar.</span>'}</div>
            <div class="etapa"><b>Pliego</b>${pliegos.map(x => `<button class="btn chico suave" data-pl="${x.id}">${esc(x.titulo.slice(0, 50))}</button>`).join('') || '<span class="sub">Todavía no hay un pliego leído para esta licitación. Leelo en Pliegos y elegí esta licitación.</span>'}</div>
            <div class="etapa"><b>Cotización</b>${cots.map(x => `<button class="btn chico suave" data-cot="${x.id}">${esc((x.titulo || 'Sin título').slice(0, 40))} · ${plataCorta(x.total)} · ${esc(ESTADO_COT[x.estado] || x.estado)}</button>`).join('')}<button class="btn chico" id="l-cot">+ Nueva cotización</button></div>
            <div class="etapa"><b>Contrato</b>${contrato ? `<button class="btn chico suave" data-ct="${contrato.id}">${esc(contrato.objeto.slice(0, 50))}</button>`
                : l.estadoProceso === 'ganada' ? '<button class="btn chico" id="l-contrato">Crear el contrato con estos datos →</button>' : '<span class="sub">Se carga cuando la licitación se gana.</span>'}</div>
        </div></div>
        <label class="c">Notas<textarea class="campo" id="l-notas">${esc(l.notas || '')}</textarea></label>
    </div>
    <div class="panel-pie">${l.municipioId ? `<a class="btn fantasma" href="/?municipio=${l.municipioId}">Ver en el mapa</a>` : ''}<button class="btn" id="l-guardar">Guardar</button></div>`, true);

    const leer = () => ({ jurisdiccion: $('#l-jur', p).value, regimen: $('#l-reg', p).value, fechaApertura: $('#l-ap', p).value, fechaPublicacion: $('#l-pub', p).value, fechasClave: l.fechasClave });
    const pintarFechas = () => {
        const d = leer();
        const sug = FechasClave.regimenSugerido(d.jurisdiccion, d.fechaPublicacion, d.fechaApertura);
        $('#l-muni-caja', p).hidden = d.jurisdiccion !== 'municipio' && !$('#l-muni', p).value;
        $('#l-reg-nota', p).textContent = d.regimen === 'pba-59' ? 'Con el Decreto 59/19 (anterior) no se calcula nada: cargá las fechas a mano según el pliego.'
            : d.regimen === 'municipal' ? 'En los municipios manda el pliego: leé las fechas ahí y cargalas a mano.'
            : !d.regimen ? 'Elegí las reglas para que se calculen las fechas.'
            : d.regimen !== sug && sug ? 'Ojo: por la jurisdicción y la fecha, lo esperable sería "' + (FechasClave.REGIMENES.find(x => x[0] === sug) || ['', ''])[1] + '".' : '';
        $('#l-fechas', p).innerHTML = FechasClave.calcularFechasClave(d).map(f => `<div class="fecha-clave ${f.manual ? 'manual' : ''}">
            <div><b>${esc(f.nombre)}</b><small>${esc(f.manual ? 'Corregida a mano' : (f.regla || f.falta || ''))}</small></div>
            <input class="campo" type="date" data-fc="${f.id}" value="${esc(f.fecha || '')}" aria-label="${esc(f.nombre)}">
            ${f.manual ? `<button class="btn chico fantasma" data-fc-x="${f.id}" title="Volver a la fecha calculada">Deshacer</button>` : '<span></span>'}</div>`).join('');
    };
    $('#l-reg', p).value = l.regimen || FechasClave.regimenSugerido(l.jurisdiccion, l.fechaPublicacion, l.fechaApertura) || '';
    pintarFechas();
    ['l-reg', 'l-ap', 'l-pub', 'l-muni'].forEach(k => { $('#' + k, p).onchange = pintarFechas; });
    $('#l-jur', p).onchange = () => { $('#l-reg', p).value = FechasClave.regimenSugerido($('#l-jur', p).value, $('#l-pub', p).value, $('#l-ap', p).value) || ''; pintarFechas(); };
    $('#l-fechas', p).onchange = (e) => { const k = e.target.dataset.fc; if (!k) return; if (e.target.value) l.fechasClave.manual[k] = e.target.value; else delete l.fechasClave.manual[k]; pintarFechas(); };
    $('#l-fechas', p).onclick = (e) => { const k = e.target.dataset.fcX; if (k) { delete l.fechasClave.manual[k]; pintarFechas(); } };
    p.querySelectorAll('[data-hito]').forEach(i => i.onchange = () => { if (i.value) l.fechasClave.hitos[i.dataset.hito] = i.value; else delete l.fechasClave.hitos[i.dataset.hito]; pintarFechas(); });
    const socs = () => [...p.querySelectorAll('#l-socs input:checked')].map(i => i.value);
    $('#l-socs', p).onchange = () => { $('#l-pres', p).hidden = socs().length < 2; };

    const guardar = async () => {
        const montos = {};
        for (const [k, campo, nombre] of [['montoPresupuesto', 'l-ppto', 'El presupuesto oficial'], ['valorPliego', 'l-vp', 'El valor del pliego'], ['montoOfertado', 'l-of', 'Lo ofertado'], ['montoAdjudicado', 'l-adj', 'Lo adjudicado']]) {
            const v = importeDe($('#' + campo, p).value, nombre); if (v === undefined) return null; montos[k] = v;
        }
        const jur = $('#l-jur', p).value, muni = Number($('#l-muni', p).value) || null, estado = $('#l-estado', p).value, ap = $('#l-ap', p).value;
        if (jur === 'municipio' && !muni) { avisar('Una licitación municipal necesita el municipio', true); return null; }
        if (socs().length > 1 && !$('#l-pres', p).value) { avisar('Indicá si las sociedades van en UTE o por separado', true); return null; }
        if (estado === 'ganada' && base.estadoProceso !== 'ganada' && ap && ap > E.datos.hoy
            && !confirm(`La apertura es el ${fechaLinda(ap)} y todavía no pasó. ¿Seguro que ya está ganada?`)) return null;
        return hacer(() => api('/licitaciones', { ...base, ...montos, jurisdiccion: jur, municipioId: muni, regimen: $('#l-reg', p).value, estadoProceso: estado,
            organismo: $('#l-org', p).value.trim(), fechaApertura: ap, horaApertura: $('#l-hora', p).value, fechaPublicacion: $('#l-pub', p).value, fechaPliego: $('#l-pliego', p).value,
            sociedades: socs(), presentacion: socs().length > 1 ? $('#l-pres', p).value : '', fechasClave: l.fechasClave, notas: $('#l-notas', p).value }), 'Licitación guardada');
    };
    $('#l-guardar', p).onclick = async () => { const r2 = await guardar(); if (r2) panelLicitacion(id); };
    $('#l-cot', p).onclick = () => panelCotizacion(null, pliegos[0] || null, licDe(id));
    const bc = $('#l-contrato', p); if (bc) bc.onclick = () => panelContrato(null, licDe(id));
    p.querySelectorAll('[data-op]').forEach(b => b.onclick = () => panelOp(b.dataset.op));
    p.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => panelPliego(b.dataset.pl));
    p.querySelectorAll('[data-cot]').forEach(b => b.onclick = () => panelCotizacion(b.dataset.cot));
    p.querySelectorAll('[data-ct]').forEach(b => b.onclick = () => panelContrato(b.dataset.ct));
}

// Para elegir a qué licitación pertenece un pliego o una cotización: primero las que están vivas
function opcionesLicitacion(elegida) {
    const vivas = ['oportunidad', 'en-preparacion', 'presentada', 'en-evaluacion'];
    const orden = E.lics.slice().sort((a, b) => (vivas.includes(b.estadoProceso) - vivas.includes(a.estadoProceso)) || String(b.fechaApertura || '').localeCompare(String(a.fechaApertura || '')));
    return '<option value="">— Sin licitación —</option>' + orden.map(l => `<option value="${l.id}" ${l.id === elegida ? 'selected' : ''}>${esc([lugarLic(l), l.expediente, l.objeto.slice(0, 60)].filter(Boolean).join(' · '))} (${estadoLic(l.estadoProceso)})</option>`).join('');
}

// ============================================================
// PLIEGOS
// ============================================================
function vistaPliegos() {
    const ps = E.datos.pliegos;
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Pliegos</h1>
        <p class="sub">Soltá el pliego y en segundos tenés los datos clave, qué pide, qué hay que verificar a mano y la lista de papeles. Cada dato muestra la página de donde salió y se puede corregir. El PDF no sale de tu computadora: solo viaja el texto.</p></div></div>
    <div class="soltar" id="soltar"><div class="icono">📄</div><b>Soltá acá los PDF del pliego</b>
        <span>o hacé clic para elegirlos · podés soltar varios juntos (general, particular, técnico)</span>
        <div class="progreso" id="prog" hidden><i></i></div><input type="file" id="archivos" accept="application/pdf" multiple hidden></div>
    <div class="grilla">${ps.map(pl => {
        const d = (pl.sumario.datos) || {}; const req = pl.requisitos || []; const hechos = req.filter(q => q.listo).length;
        const dd = d.apertura ? dias(d.apertura.valor) : null;
        return `<div class="tarjeta" data-id="${pl.id}"><h4>${esc(pl.titulo)}</h4>
            <p>${esc(d.objeto ? d.objeto.valor.slice(0, 120) : pl.archivos.map(a => a.nombre).join(', '))}</p>
            <div class="renglon">${d.presupuesto ? `<span class="etq azul">${plataCorta(d.presupuesto.valor)}</span>` : ''}
                ${d.apertura ? `<span class="etq ${dd !== null && dd >= 0 && dd <= 5 ? 'mal' : 'gris'}">Abre ${fechaLinda(d.apertura.valor)}</span>` : '<span class="etq ojo">Sin fecha de apertura</span>'}
                <span class="etq gris">${pl.sumario.paginas || 0} páginas</span>
                ${pl.licitacionId && licDe(pl.licitacionId) ? '' : '<span class="etq ojo" title="Abrilo y elegí a qué licitación pertenece">Sin licitación</span>'}
                ${(pl.sumario.paginasIlegibles || []).length ? `<span class="etq mal">${pl.sumario.paginasIlegibles.length} pág. sin leer</span>` : ''}</div>
            ${req.length ? `<div class="barrita"><i style="width:${Math.round(hechos / req.length * 100)}%"></i></div><p>${hechos} de ${req.length} papeles listos</p>` : ''}</div>`; }).join('')
        || '<div class="vacio" style="grid-column:1/-1"><b>Todavía no hay pliegos leídos</b>Soltá el primero arriba.</div>'}</div>`;
    const zona = $('#soltar'), inp = $('#archivos');
    zona.onclick = () => inp.click();
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('encima'); };
    zona.ondragleave = () => zona.classList.remove('encima');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('encima'); leerPdfs([...e.dataTransfer.files]); };
    inp.onchange = () => leerPdfs([...inp.files]);
    $('.grilla').onclick = (e) => { const t = e.target.closest('.tarjeta'); if (t) panelPliego(t.dataset.id); };
}

async function leerPdfs(files, extra) {
    files = files.filter(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (!files.length) return avisar('Solo se pueden leer archivos PDF', true);
    if (!window.pdfjsLib) return avisar('No se pudo cargar el lector de PDF (revisá la conexión)', true);
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const barra = $('#prog'); if (barra) barra.hidden = false;
    try {
        const archivos = []; let hechas = 0, total = 0;
        const docs = [];
        for (const f of files) { const d = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise; docs.push([f, d]); total += d.numPages; }
        for (const [f, d] of docs) {
            const paginas = [];
            for (let i = 1; i <= d.numPages; i++) {
                const c = await (await d.getPage(i)).getTextContent();
                let t = '', y = null;
                for (const it of c.items) { if (y !== null && Math.abs(it.transform[5] - y) > 2) t += '\n'; t += it.str + (it.hasEOL ? '\n' : ' '); y = it.transform[5]; }
                paginas.push(t);
                if (barra) $('i', barra).style.width = Math.round(++hechas / total * 100) + '%';
            }
            archivos.push({ nombre: f.name, paginas });
        }
        const r = await api('/gestion/pliegos/analizar', { archivos, ...(extra || {}) });
        avisar('Pliego leído'); await cargar(); panelPliego(r.id);
    } catch (e) { avisar('No se pudo leer el pliego: ' + e.message, true); if (barra) barra.hidden = true; }
}

const ETIQUETAS = { proceso: 'Proceso', objeto: 'Objeto', presupuesto: 'Presupuesto oficial', apertura: 'Apertura', valorPliego: 'Valor del pliego', plazo: 'Plazo',
    adjudicacion: 'Cómo se adjudica', garantiaOferta: 'Garantía de oferta', baseGarantiaOferta: 'La garantía de oferta se calcula sobre', formasGarantia: 'Formas de garantía admitidas',
    garantiaContrato: 'Garantía de contrato', mantenimientoOferta: 'Mantenimiento de la oferta', consultas: 'Consultas al pliego', impugnaciones: 'Impugnaciones',
    pago: 'Plazo de pago', multa: 'Multa por atraso' };
const ORIGEN = { particular: 'pliego particular', general: 'pliego general', manual: 'agregado a mano' };

function panelPliego(id) {
    const pl = E.datos.pliegos.find(x => x.id === id); if (!pl) return;
    const s = pl.sumario, d = s.datos || (s.datos = {}); const req = pl.requisitos || [];
    const viejo = !s.version;                     // leído antes de la versión 2 del lector
    const noEncontrado = s.noEncontrado || s.noPide || [];
    const valor = (k, x) => x.valor === null || x.valor === undefined || x.valor === '' ? '—'
        : k === 'presupuesto' || k === 'valorPliego' ? plata(x.valor) : k === 'apertura' ? fechaLinda(x.valor) + (x.hora ? ' · ' + x.hora : '') : String(x.valor);
    const guardar = (cuerpo) => api('/gestion/pliegos/' + id, cuerpo).catch(err => avisar(err.message, true));
    const dato = (k) => {
        const x = d[k];
        if (!x) return `<div class="dato falta" data-k="${k}"><small>${ETIQUETAS[k]}</small><b>No lo encontré</b><button class="lapiz" data-editar="${k}" title="Cargarlo a mano">Cargar</button></div>`;
        return `<div class="dato ${x.cita ? 'cita' : ''} ${k === 'objeto' || k === 'formasGarantia' ? 'largo' : ''} ${x.manual ? 'manual' : ''}" data-k="${k}">
            <small>${ETIQUETAS[k]}${x.origen && ORIGEN[x.origen] ? ` · <span class="origen">${ORIGEN[x.origen]}</span>` : ''}</small><b>${esc(valor(k, x))}</b>
            ${x.manual ? `<em class="revisado">Corregido por ${esc(x.revisadoPor || 'alguien')}</em>` : x.cita ? `<em>pág. ${x.cita.pagina}</em>` : ''}
            ${(x.alternativas || []).map((a, i) => `<span class="alternativa" data-alt="${k}:${i}">El ${ORIGEN[a.origen] || 'otro pliego'} dice otra cosa: ${esc(String(a.valor))} (pág. ${a.cita.pagina})</span>`).join('')}
            <button class="lapiz" data-editar="${k}" title="Corregir este dato">Corregir</button></div>`;
    };
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${esc(pl.titulo)}<br><small style="font-weight:500;color:var(--suave);font-size:12.5px">${pl.archivos.map(a => esc(a.nombre) + ' (' + a.paginas + ' pág.)').join(' · ')}</small></h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        <div class="form">
            <label class="c">Título<input class="campo" id="pl-titulo" value="${esc(pl.titulo)}"></label>
            <label class="c">Pertenece a la licitación<select class="campo" id="pl-lic">${opcionesLicitacion(pl.licitacionId)}</select></label>
        </div>
        ${viejo ? '<div class="aviso">Este pliego se leyó con la versión anterior del lector. Soltalo de nuevo en Pliegos para tener la lectura completa (mantenimiento de oferta, consultas, formas de garantía, impugnaciones).</div>' : ''}
        ${(s.avisos || []).map(a => `<div class="aviso">⚠ ${esc(a)}</div>`).join('')}
        <div class="bloque"><h3>Datos clave · tocá un dato para ver de dónde salió</h3><div class="datos" id="datos">
            ${Object.keys(ETIQUETAS).filter(k => !viejo || d[k] || ['proceso', 'objeto', 'presupuesto', 'apertura', 'valorPliego', 'plazo', 'garantiaOferta', 'garantiaContrato', 'pago', 'multa'].includes(k)).map(dato).join('')}
        </div><p class="sub" style="font-size:12px;margin-top:8px">La lectura es automática y puede fallar: cualquier dato se corrige con "Corregir" y queda marcado quién lo cambió. Cuando el pliego particular y el general dicen cosas distintas, se muestra el particular y se avisa.</p></div>
        <div class="dos">
            <div class="bloque"><h3>Qué pide (${(s.pide || []).length})</h3><div class="pide" id="pide">
                ${(s.pide || []).map((x, i) => `<div class="pide-item ${x.alerta ? 'alerta' : ''}" data-i="${i}"><b>${x.alerta ? '⚠' : '•'} ${esc(x.nombre)} <span class="etq gris" style="margin-left:auto">pág. ${x.cita.pagina}</span></b><small>${esc(x.importa)}</small></div>`).join('') || '<p class="sub">Nada reconocido.</p>'}
            </div></div>
            <div class="bloque">
                ${(s.negadas || []).length ? `<h3>El pliego dice que no</h3><div class="pide" id="negadas">${s.negadas.map((x, i) => `<div class="pide-item" data-i="${i}"><b>✕ ${esc(x.nombre)} <span class="etq gris" style="margin-left:auto">pág. ${x.cita.pagina}</span></b><small>El texto lo niega expresamente. Tocá para leerlo.</small></div>`).join('')}</div>` : ''}
                <h3 ${(s.negadas || []).length ? 'style="margin-top:14px"' : ''}>No encontrado: verificar</h3>
                <div class="nopide">${noEncontrado.map(x => `<span class="etq gris">? ${esc(x.nombre)}</span>`).join('') || '<span class="sub">Nada pendiente.</span>'}</div>
                <p class="sub" style="margin-top:10px;font-size:12px">Que no aparezca no quiere decir que el pliego no lo pida: puede estar escrito de otra forma, en un anexo o en una página que no se pudo leer. Revisalo antes de darlo por descartado.</p></div>
        </div>
        <div class="bloque"><h3>Papeles a presentar (<span id="pl-cuenta">${req.filter(q => q.listo).length} de ${req.length}</span> listos)</h3>
            <div id="checks"></div>
            <div class="agregar-papel"><input class="campo" id="pl-nuevo" placeholder="Agregar un papel que falta en la lista…"><button class="btn chico suave" id="pl-mas">Agregar</button></div></div>
    </div>
    <div class="panel-pie"><button class="btn peligro" id="pl-borrar">Borrar</button><button class="btn" id="pl-cot">Armar cotización →</button></div>`, true);

    // ---------- Título y licitación ----------
    $('#pl-titulo', p).onchange = async (e) => {
        const t = e.target.value.trim(); if (!t) { e.target.value = pl.titulo; return avisar('El pliego necesita un título', true); }
        pl.titulo = t; await guardar({ titulo: t }); avisar('Título guardado');
    };
    $('#pl-lic', p).onchange = async (e) => { pl.licitacionId = e.target.value || null; await guardar({ licitacionId: pl.licitacionId }); avisar(pl.licitacionId ? 'Pliego unido a la licitación' : 'Pliego sin licitación'); };

    // ---------- Citas ----------
    const mostrarCita = (cont, antes, c) => { cont.querySelectorAll('.cita-texto, .editor-dato').forEach(x => x.remove()); if (!c) return; const el = document.createElement('div'); el.className = 'cita-texto'; el.innerHTML = `<small>${esc(c.archivo)} · página ${c.pagina}</small>${esc(c.texto)}`; antes.after(el); };
    $('#pide', p).onclick = (e) => { const t = e.target.closest('.pide-item'); if (t) mostrarCita($('#pide', p), t, s.pide[t.dataset.i].cita); };
    const neg = $('#negadas', p); if (neg) neg.onclick = (e) => { const t = e.target.closest('.pide-item'); if (t) mostrarCita(neg, t, s.negadas[t.dataset.i].cita); };

    // ---------- Corregir un dato a mano ----------
    const editar = (k, tile) => {
        const cont = $('#datos', p); cont.querySelectorAll('.cita-texto, .editor-dato').forEach(x => x.remove());
        const x = d[k];
        const ed = document.createElement('div'); ed.className = 'editor-dato';
        const actual = x ? (k === 'presupuesto' || k === 'valorPliego' ? escribirNumero(x.valor) : x.valor) : '';
        ed.innerHTML = `<label class="c">${ETIQUETAS[k]}<input class="campo" id="ed-valor" ${k === 'apertura' ? 'type="date"' : ''} value="${esc(actual ?? '')}" placeholder="${k === 'presupuesto' || k === 'valorPliego' ? '45.000 o 7.800,50' : k === 'pago' ? 'Ej.: 30 días' : k === 'plazo' ? 'Ej.: 6 meses' : ''}"></label>
            ${k === 'apertura' ? `<label class="c">Hora<input class="campo" type="time" id="ed-hora" value="${esc((x && x.hora) || '')}"></label>` : ''}
            <button class="btn chico" id="ed-ok">Guardar</button><button class="btn chico fantasma" id="ed-no">Cancelar</button>
            ${x && x.manual && x.leido !== undefined ? '<button class="btn chico fantasma" id="ed-volver">Volver a lo que leyó el sistema</button>' : ''}`;
        tile.after(ed); $('#ed-valor', ed).focus();
        $('#ed-no', ed).onclick = () => ed.remove();
        const aplicar = async (nuevo) => { if (nuevo) d[k] = nuevo; else delete d[k]; await guardar({ sumario: s, cambio: 'Corrigió "' + ETIQUETAS[k] + '"' }); avisar('Dato guardado'); panelPliego(id); };
        const volver = $('#ed-volver', ed);
        if (volver) volver.onclick = () => aplicar(x.leido);
        $('#ed-ok', ed).onclick = () => {
            let v = $('#ed-valor', ed).value.trim();
            if (!v) return avisar('Escribí el valor, o cancelá', true);
            if (k === 'presupuesto' || k === 'valorPliego') { v = importeDe(v, ETIQUETAS[k]); if (v === undefined) return; }
            // Lo que leyó el sistema se guarda aparte, para poder volver
            const nuevo = { ...(x || {}), valor: v, manual: true, revisadoPor: (perfil() || {}).nombre || 'Sin identificar', leido: x && x.manual ? x.leido : (x ? { ...x } : null) };
            delete nuevo.alternativas;
            const num = parseInt(String(v), 10);
            if (k === 'pago') nuevo.dias = Number.isFinite(num) ? num : null;
            if (k === 'plazo') nuevo.meses = /mes/i.test(String(v)) && Number.isFinite(num) ? num : null;
            if (k === 'apertura') nuevo.hora = ($('#ed-hora', ed).value || '');
            aplicar(nuevo);
        };
    };
    $('#datos', p).onclick = (e) => {
        const lap = e.target.closest('[data-editar]'); if (lap) return editar(lap.dataset.editar, lap.closest('.dato'));
        const alt = e.target.closest('[data-alt]'); if (alt) { const [k, i] = alt.dataset.alt.split(':'); return mostrarCita($('#datos', p), alt.closest('.dato'), d[k].alternativas[i].cita); }
        const t = e.target.closest('.cita'); if (t) mostrarCita($('#datos', p), t, d[t.dataset.k].cita);
    };

    // ---------- Papeles: tildar, corregir, quitar y agregar ----------
    const guardarPapeles = () => guardar({ requisitos: req });
    const pintarPapeles = () => {
        $('#pl-cuenta', p).textContent = `${req.filter(q => q.listo).length} de ${req.length}`;
        $('#checks', p).innerHTML = req.map((q, i) => `<div class="check ${q.listo ? 'listo' : ''}" data-i="${i}"><input type="checkbox" ${q.listo ? 'checked' : ''} aria-label="Listo">
            <span class="texto">${esc(q.texto)}</span>
            <small>${q.origen && ORIGEN[q.origen] ? ORIGEN[q.origen] + (q.pagina ? ' · ' : '') : ''}${q.pagina ? 'pág. ' + q.pagina : ''}</small>
            <button class="lapiz" data-ed="${i}" title="Corregir el texto">Corregir</button><button class="lapiz" data-q="${i}" title="Quitar de la lista">Quitar</button></div>`).join('')
            || '<p class="sub">No encontré una lista numerada de documentación en este pliego. Agregá los papeles a mano acá abajo.</p>';
    };
    pintarPapeles();
    $('#checks', p).onchange = (e) => {
        if (e.target.type !== 'checkbox') return;
        const fila = e.target.closest('.check'); req[fila.dataset.i].listo = e.target.checked; fila.classList.toggle('listo', e.target.checked);
        $('#pl-cuenta', p).textContent = `${req.filter(q => q.listo).length} de ${req.length}`; guardarPapeles();
    };
    $('#checks', p).onclick = (e) => {
        const q = e.target.dataset.q, ed = e.target.dataset.ed;
        if (q !== undefined) { if (!confirm('¿Quitar este papel de la lista?')) return; req.splice(Number(q), 1); pintarPapeles(); guardarPapeles(); }
        if (ed !== undefined) {
            const t = prompt('Texto del papel:', req[ed].texto); if (t === null) return;
            if (!t.trim()) return avisar('El papel necesita un texto', true);
            req[ed].texto = t.trim(); req[ed].corregido = true; pintarPapeles(); guardarPapeles();
        }
    };
    const agregar = () => { const t = $('#pl-nuevo', p).value.trim(); if (!t) return; req.push({ id: 'm' + Date.now(), texto: t, listo: false, origen: 'manual', archivo: '', pagina: null }); pl.requisitos = req; $('#pl-nuevo', p).value = ''; pintarPapeles(); guardarPapeles(); };
    $('#pl-mas', p).onclick = agregar;
    $('#pl-nuevo', p).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } };

    $('#pl-borrar', p).onclick = async () => { if (confirm('¿Borrar la lectura de este pliego?')) { await hacer(() => api('/gestion/pliegos/' + id, null, 'DELETE'), 'Borrado'); cerrarPanel(); } };
    $('#pl-cot', p).onclick = () => panelCotizacion(null, pl, pl.licitacionId ? licDe(pl.licitacionId) : null);
}

// ============================================================
// COTIZACIONES
// ============================================================
// Gastos, utilidad y costo del dinero arrancan con los valores de siempre.
// Las alícuotas de impuestos NO tienen valor por defecto propio: las define la contadora.
// Una cotización nueva copia las de la última cotización guardada; si no hay ninguna, quedan vacías.
const PARAMS = { gastos: 10, utilidad: 8, iibb: '', cheque: '', impuestos: '', iva: '', tasaMensual: 4, diasCobro: 45, garantiaPct: '', garantiaBase: 'oferta', garantiaForma: '' };
const ESTADO_COT = { borrador: 'Borrador', presentada: 'Presentada', ganada: 'Ganada', perdida: 'Perdida' };
const FORMAS_GARANTIA = ['seguro de caución', 'fianza o aval bancario', 'efectivo o depósito', 'cheque certificado', 'pagaré', 'títulos públicos', 'afectación de créditos'];

// La cuenta está en js/cotizador.js (el mismo archivo que usa el servidor)
const calcular = (renglones, pr) => calcularCotizacion(renglones, pr);

function vistaCotizaciones() {
    const cs = E.datos.cotizaciones;
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Cotizaciones</h1>
        <p class="sub">Renglón por renglón: costo, plazo de pago del proveedor y plazo de cobro. El precio sugerido ya incluye gastos, utilidad, impuestos y el costo de esperar el cobro.</p></div>
        <button class="btn" id="nueva-cot">+ Nueva cotización</button></div>
    <div class="grilla">${cs.map(c => { const s = soc(c.sociedadId); const margen = c.total ? (c.total - c.costo) / c.total * 100 : 0; const l = c.licitacionId ? licDe(c.licitacionId) : null;
        return `<div class="tarjeta" data-id="${c.id}"><h4>${esc(c.titulo || 'Sin título')}</h4>
            <p>${esc(l ? lugarLic(l) : c.municipioId ? MUNI.get(c.municipioId) : (AMBITO[c.jurisdiccion] || ''))} ${s ? '· ' + esc(s.nombre) : ''}</p>
            <div class="renglon"><span class="etq azul">${plataCorta(c.total)}</span><span class="etq ${margen >= 15 ? 'ok' : margen >= 8 ? 'ojo' : 'mal'}">Margen bruto ${margen.toFixed(1)} %</span>
            <span class="etq ${c.estado === 'ganada' ? 'ok' : c.estado === 'perdida' ? 'mal' : 'gris'}">${esc(ESTADO_COT[c.estado] || c.estado)}</span><span class="etq gris">${c.renglones.length} renglones</span>
            ${l ? '' : '<span class="etq ojo" title="Elegí a qué licitación pertenece para que quede unida al proceso">Sin licitación</span>'}</div></div>`; }).join('')
        || '<div class="vacio" style="grid-column:1/-1"><b>Todavía no hay cotizaciones</b>Empezá una desde un pliego leído o con el botón de arriba.</div>'}</div>`;
    $('#nueva-cot').onclick = () => panelCotizacion(null, null);
    $('.grilla').onclick = (e) => { const t = e.target.closest('.tarjeta'); if (t) panelCotizacion(t.dataset.id); };
}

// ¿Esa sociedad puede presentarse ahí? Devuelve los avisos para mostrar antes de guardar.
function avisosDeSociedad(sociedadId, lic, municipioId, jurisdiccion) {
    const s = soc(sociedadId); if (!s) return [];
    const avisos = [];
    const jur = lic ? lic.jurisdiccion : jurisdiccion;
    const muni = lic ? lic.municipioId : municipioId;
    const apertura = lic ? lic.fechaApertura : '';
    if (jur === 'municipio' && muni) {
        const i = E.datos.inscripciones.find(x => x.sociedadId === sociedadId && x.municipioId === muni);
        const vencida = i && i.fechaVto && !i.sinVto && i.fechaVto < E.datos.hoy;
        if (!i || i.estado === 'no-inscripto') avisos.push(`${s.nombre} no tiene alta de proveedor en ${MUNI.get(muni)}.`);
        else if (i.estado === 'por-iniciar') avisos.push(`${s.nombre} tiene el alta en trámite en ${MUNI.get(muni)}: todavía no está la credencial.`);
        else if (vencida) avisos.push(`El alta de ${s.nombre} en ${MUNI.get(muni)} está vencida.`);
        else if (apertura && i.fechaVto && !i.sinVto && i.fechaVto < apertura) avisos.push(`El alta de ${s.nombre} en ${MUNI.get(muni)} vence antes de la apertura.`);
    } else if (['provincia', 'nacion', 'caba'].includes(jur)) {
        const reg = { provincia: 'pba', nacion: 'sicopro', caba: 'bac' }[jur];
        const r = E.datos.registros.find(x => x.sociedadId === sociedadId && x.registro === reg);
        const nombre = E.datos.nombresRegistro[reg];
        if (!r || r.estado === 'sin-alta') avisos.push(`${s.nombre} no figura inscripta en el ${nombre}.`);
        else if (r.estado === 'en-tramite') avisos.push(`${s.nombre} tiene en trámite el ${nombre}: todavía no está la credencial.`);
        else if (r.diasVto !== null && r.diasVto < 0) avisos.push(`La inscripción de ${s.nombre} en el ${nombre} está vencida.`);
    }
    const rb = lic && lic.rubro ? E.datos.rubros.find(x => x.nombre === lic.rubro) : null;
    if (rb) {
        const sr = s.rubros.find(x => x.rubroId === rb.id);
        if (!sr || sr.respaldo !== 'fiscal') avisos.push(`${s.nombre} no tiene inscripta la actividad del rubro "${rb.nombre}".`);
    }
    return avisos;
}

function panelCotizacion(id, pliego, lic) {
    const base = id ? E.datos.cotizaciones.find(c => c.id === id) : null;
    const dp = pliego ? (pliego.sumario.datos || {}) : {};
    if (!lic && pliego && pliego.licitacionId) lic = licDe(pliego.licitacionId);
    // Las alícuotas de la última cotización guardada sirven de punto de partida
    const ultima = E.datos.cotizaciones[0] ? E.datos.cotizaciones[0].parametros || {} : {};
    const heredadas = Object.fromEntries(['gastos', 'utilidad', 'iibb', 'cheque', 'impuestos', 'iva', 'tasaMensual'].filter(k => ultima[k] !== undefined && ultima[k] !== '').map(k => [k, ultima[k]]));
    const pctPliego = dp.garantiaOferta ? leerNumero(String(dp.garantiaOferta.valor).replace('%', '').trim()) : null;
    const c = base ? JSON.parse(JSON.stringify(base)) : {
        titulo: pliego ? pliego.titulo : (lic ? lic.objeto.slice(0, 120) : ''), pliegoId: pliego ? pliego.id : null, licitacionId: lic ? lic.id : null,
        sociedadId: (lic && lic.sociedades && lic.sociedades[0]) || 'r14', municipioId: lic ? lic.municipioId : null, jurisdiccion: lic ? lic.jurisdiccion : '',
        estado: 'borrador', parametros: { ...PARAMS, ...heredadas, ...(dp.pago && dp.pago.dias ? { diasCobro: dp.pago.dias } : {}),
            presupuestoOficial: dp.presupuesto ? dp.presupuesto.valor : (lic && lic.montoPresupuesto ? lic.montoPresupuesto : ''),
            ...(pctPliego && !Number.isNaN(pctPliego) ? { garantiaPct: pctPliego } : {}),
            ...(dp.baseGarantiaOferta ? { garantiaBase: dp.baseGarantiaOferta.valor === 'presupuesto oficial' ? 'presupuesto' : 'oferta' } : {}) },
        renglones: [{ descripcion: '', unidad: '', cantidad: '', costo: '', diasPago: 30, precio: '' }], notas: ''
    };
    c.parametros = { ...PARAMS, ...(base ? {} : {}), ...c.parametros };
    const formasPliego = (dp.formasGarantia && dp.formasGarantia.formas) || [];
    const escrito = (v) => typeof v === 'number' ? escribirNumero(v, 4) : (v ?? '');
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${id ? 'Cotización' : 'Nueva cotización'}</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        <div class="form">
            <label class="c todo">Título<input class="campo" id="c-titulo" value="${esc(c.titulo)}" placeholder="Ej.: Viandas San Isidro — Lic. Pública 25/2026"></label>
            <label class="c todo">Es para la licitación<select class="campo" id="c-lic">${opcionesLicitacion(c.licitacionId)}</select></label>
            <label class="c">Sociedad que cotiza<select class="campo" id="c-soc">${E.datos.sociedades.map(s => `<option value="${s.id}" ${s.id === c.sociedadId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
            <label class="c" id="c-jur-caja">Jurisdicción<select class="campo" id="c-jur"><option value="">—</option>${FechasClave.JURISDICCIONES.map(([k, n]) => `<option value="${k}" ${k === c.jurisdiccion ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <label class="c" id="c-muni-caja">Municipio<select class="campo" id="c-muni"><option value="">—</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === c.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
        </div>
        <p class="sub" id="c-lic-nota" style="font-size:12px;margin-top:6px"></p>
        <div class="bloque"><h3>Cómo se arma el precio</h3><div class="params">
            ${[['gastos', 'Gastos generales %'], ['utilidad', 'Utilidad %'], ['iibb', 'Ingresos Brutos %'], ['cheque', 'Impuesto al cheque %'], ['impuestos', 'Otros impuestos %'], ['tasaMensual', 'Costo del dinero % mes'], ['diasCobro', 'Días hasta cobrar'], ['iva', 'IVA % (opcional)']].map(([k, n]) => `<label class="c">${n}<input class="campo n" data-p="${k}" value="${esc(escrito(c.parametros[k]))}" inputmode="decimal"></label>`).join('')}
        </div><p class="sub" style="font-size:12px;margin-top:6px">Los porcentajes se calculan sobre el precio de venta, como en las planillas de Comercial. <b>Las alícuotas de impuestos las define la contadora</b>: el sistema no trae ninguna cargada como cierta. El IVA solo se usa para estimar la utilidad neta (supone la misma alícuota en compras y ventas).</p>
        <div class="aviso" id="c-sin-imp" hidden>Los impuestos están en cero: el precio sugerido no incluye Ingresos Brutos ni impuesto al cheque. Pedile las alícuotas a la contadora.</div></div>
        <div class="bloque"><h3>Renglones</h3>
            <div class="tabla-ancha"><table class="tabla"><thead><tr><th style="width:30%">Descripción</th><th>Unidad</th><th class="n">Cantidad</th><th class="n">Costo unit.</th><th class="n">Pago prov. (días)</th><th class="n">Sugerido</th><th class="n">Precio</th><th class="n">Subtotal</th><th></th></tr></thead><tbody id="rengs"></tbody></table></div>
            <button class="btn suave chico" id="mas" style="margin-top:8px">+ Agregar renglón</button>
            <p class="sub" style="font-size:12px;margin-top:6px">Los números se escriben como 45.000 (cuarenta y cinco mil) o 7.800,50.</p></div>
        <div class="aviso mal" id="c-errores" hidden></div>
        <div class="totales" id="tots"></div>
        <label class="c">Presupuesto oficial (para comparar)<input class="campo" id="c-ppto" value="${esc(escrito(c.parametros.presupuestoOficial))}" inputmode="decimal"></label>
        <div class="bloque"><h3>Garantía de oferta</h3><div class="form">
            <label class="c">Porcentaje %<input class="campo n" data-p="garantiaPct" value="${esc(escrito(c.parametros.garantiaPct))}" inputmode="decimal" placeholder="Según el pliego"></label>
            <label class="c">Se calcula sobre<select class="campo" id="c-gbase"><option value="oferta" ${c.parametros.garantiaBase !== 'presupuesto' ? 'selected' : ''}>El total de la oferta</option><option value="presupuesto" ${c.parametros.garantiaBase === 'presupuesto' ? 'selected' : ''}>El presupuesto oficial</option></select></label>
            <label class="c">Forma<select class="campo" id="c-gforma"><option value="">Sin definir</option>${FORMAS_GARANTIA.map(f => `<option value="${f}" ${f === c.parametros.garantiaForma ? 'selected' : ''}>${f.charAt(0).toUpperCase() + f.slice(1)}${formasPliego.includes(f) ? ' (la admite el pliego)' : ''}</option>`).join('')}</select></label>
            <div class="dato" id="c-gmonto"></div>
        </div><p class="sub" style="font-size:12px;margin-top:6px">${dp.garantiaOferta ? 'El porcentaje y la base salen del pliego leído (pág. ' + dp.garantiaOferta.cita.pagina + '): revisalos.' : 'El porcentaje, la base y las formas admitidas los fija el pliego.'}</p></div>
        <label class="c">Notas<textarea class="campo" id="c-notas">${esc(c.notas)}</textarea></label>
    </div>
    <div class="panel-pie">${id ? '<button class="btn peligro" id="c-borrar">Borrar</button>' : ''}
        <select class="campo" id="c-estado" style="width:auto" aria-label="Estado">${Object.entries(ESTADO_COT).map(([k, n]) => `<option value="${k}" ${k === c.estado ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <button class="btn" id="c-guardar">Guardar</button></div>`, true);

    const licElegida = () => licDe($('#c-lic', p).value) || null;
    const pintarLic = () => {
        const l = licElegida();
        $('#c-jur-caja', p).hidden = !!l; $('#c-muni-caja', p).hidden = !!l || !['', 'municipio'].includes($('#c-jur', p).value);
        $('#c-lic-nota', p).textContent = l ? `${AMBITO[l.jurisdiccion]}${l.municipioId ? ' · ' + MUNI.get(l.municipioId) : ''}${l.fechaApertura ? ' · abre el ' + fechaLinda(l.fechaApertura) : ''}. Al marcarla "Presentada", la licitación pasa a presentada con este total.`
            : 'Sin licitación la cotización queda suelta: no actualiza ningún proceso ni aparece en sus etapas.';
    };
    const pintarFilas = () => {
        $('#rengs', p).innerHTML = c.renglones.map((r, i) => `<tr data-i="${i}">
            <td><input data-f="descripcion" value="${esc(r.descripcion)}" placeholder="Producto o servicio"></td><td><input data-f="unidad" value="${esc(r.unidad)}" placeholder="kg, un…"></td>
            <td><input class="n" data-f="cantidad" value="${esc(escrito(r.cantidad))}" inputmode="decimal"></td><td><input class="n" data-f="costo" value="${esc(escrito(r.costo))}" inputmode="decimal"></td>
            <td><input class="n" data-f="diasPago" value="${esc(escrito(r.diasPago))}" inputmode="numeric"></td><td class="calc" data-c="sug"></td>
            <td><input class="n" data-f="precio" value="${esc(escrito(r.precio))}" placeholder="auto" inputmode="decimal"></td><td class="calc" data-c="sub"></td>
            <td><button class="cerrar" data-q="${i}" title="Quitar">✕</button></td></tr>`).join('');
        pintarTotales();
    };
    const pintarTotales = () => {
        c.parametros.presupuestoOficial = $('#c-ppto', p).value.trim();
        c.parametros.garantiaBase = $('#c-gbase', p).value; c.parametros.garantiaForma = $('#c-gforma', p).value;
        const k = calcular(c.renglones, c.parametros);
        p.querySelectorAll('#rengs tr').forEach((tr, i) => { $('[data-c=sug]', tr).textContent = plata(k.filas[i].sugerido); $('[data-c=sub]', tr).textContent = plata(k.filas[i].sub); });
        const err = $('#c-errores', p); err.hidden = !k.errores.length; err.textContent = k.errores.length ? 'Hay números que no entiendo: ' + k.errores.join(' · ') + '. No se puede guardar hasta corregirlos.' : '';
        $('#c-sin-imp', p).hidden = !k.sinImpuestos;
        const color = (v, bien, regular) => v >= bien ? 'var(--ok)' : v >= regular ? 'var(--ojo)' : 'var(--mal)';
        const dif = k.sobreOficialPct;
        $('#tots', p).innerHTML = `<div class="total fuerte"><small>Total de la oferta</small><b>${plata(k.total)}</b></div>
            <div class="total"><small>Costo al contado</small><b>${plata(k.costo)}</b></div>
            <div class="total"><small>Margen bruto (antes de gastos e impuestos)</small><b style="color:${color(k.margenPct, 15, 8)}">${k.margenPct.toFixed(1)} %</b></div>
            <div class="total" title="Total menos costo, gastos generales, impuestos${k.iva ? ', IVA a ingresar' : ''} y lo que cuesta esperar el cobro"><small>Utilidad neta (lo que queda de verdad)</small><b style="color:${color(k.utilidadNetaPct, 5, 0.01)}">${plata(k.utilidadNeta)} · ${k.utilidadNetaPct.toFixed(1)} %</b></div>
            <div class="total"><small>Contra el presupuesto oficial</small><b style="color:${dif === null ? 'var(--tenue)' : dif > 0 ? 'var(--mal)' : 'var(--ok)'}">${dif === null ? '—' : (dif > 0 ? '+' : '') + dif.toFixed(1) + ' %'}</b></div>
            <div class="total detalle"><small>Qué se descuenta para llegar a la utilidad neta</small><span>Gastos ${plata(k.montoGastos)} · Ing. Brutos ${plata(k.montoIibb)} · Cheque ${plata(k.montoCheque)} · Otros ${plata(k.montoOtros)} · Esperar el cobro ${plata(k.financiero)}${k.iva ? ' · IVA a ingresar ' + plata(k.ivaAIngresar) : ''}</span></div>`;
        const g = k.garantia;
        $('#c-gmonto', p).innerHTML = `<small>Monto de la garantía</small><b>${g.pct ? (g.faltaBase ? 'Falta el presupuesto oficial' : plata(g.monto)) : '—'}</b>`;
        return k;
    };
    pintarLic(); pintarFilas();
    $('#c-lic', p).onchange = pintarLic; $('#c-jur', p).onchange = pintarLic;
    // Se guarda lo que la persona escribe, tal cual: el lector de números decide qué vale
    $('#rengs', p).oninput = (e) => { const tr = e.target.closest('tr'); if (!tr) return; const f = e.target.dataset.f; c.renglones[tr.dataset.i][f] = e.target.value; if (f !== 'descripcion' && f !== 'unidad') pintarTotales(); };
    $('#rengs', p).onclick = (e) => { const q = e.target.dataset.q; if (q !== undefined && c.renglones.length > 1) { c.renglones.splice(q, 1); pintarFilas(); } };
    $('#mas', p).onclick = () => { c.renglones.push({ descripcion: '', unidad: '', cantidad: '', costo: '', diasPago: 30, precio: '' }); pintarFilas(); p.querySelector('#rengs tr:last-child input').focus(); };
    p.querySelectorAll('[data-p]').forEach(i => i.oninput = () => { c.parametros[i.dataset.p] = i.value.trim(); pintarTotales(); });
    $('#c-ppto', p).oninput = pintarTotales; $('#c-gbase', p).onchange = pintarTotales; $('#c-gforma', p).onchange = pintarTotales;

    $('#c-guardar', p).onclick = async () => {
        const k = pintarTotales();
        if (k.errores.length) return avisar(k.errores[0] + '. Escribilo como 45.000 o 7.800,50.', true);
        const l = licElegida(), estado = $('#c-estado', p).value, sociedadId = $('#c-soc', p).value;
        const jur = l ? l.jurisdiccion : $('#c-jur', p).value, muni = l ? l.municipioId : (Number($('#c-muni', p).value) || null);
        // Avisos antes de guardar: no frenan, pero hay que verlos
        const avisos = avisosDeSociedad(sociedadId, l, muni, jur);
        if (k.sobreOficialPct !== null && k.sobreOficialPct > 0) avisos.push(`La oferta supera el presupuesto oficial en ${k.sobreOficialPct.toFixed(1)} %.`);
        if (avisos.length && !confirm('Antes de guardar, mirá esto:\n\n• ' + avisos.join('\n• ') + '\n\n¿Guardar igual?')) return;
        const cuerpo = { ...c, id: id || undefined, titulo: $('#c-titulo', p).value, sociedadId, licitacionId: l ? l.id : null, jurisdiccion: jur, municipioId: muni,
            estado, notas: $('#c-notas', p).value, renglones: c.renglones.filter(r => r.descripcion || r.costo) };
        let r;
        try { r = await api('/gestion/cotizaciones', cuerpo); }
        catch (e) {
            if (e.confirmar !== 'ganada') return avisar(e.message, true);
            if (!confirm(e.message)) return;
            try { r = await api('/gestion/cotizaciones', { ...cuerpo, confirmaGanada: true }); } catch (e2) { return avisar(e2.message, true); }
        }
        avisar(r.licitacionEstado ? 'Cotización guardada: la licitación pasó a ' + estadoLic(r.licitacionEstado).toLowerCase() : 'Cotización guardada');
        await cargar();
        // Ganada: el paso que sigue es el contrato, que se arma con los datos de la licitación
        if (estado === 'ganada' && l && !E.datos.contratos.some(x => x.licitacionId === l.id) && confirm('La cotización quedó como ganada. ¿Cargar ahora el contrato con los datos de la licitación?')) return panelContrato(null, licDe(l.id), r.id);
        cerrarPanel(); E.vista = 'cotizaciones'; location.hash = 'cotizaciones'; dibujar();
    };
    const b = $('#c-borrar', p); if (b) b.onclick = async () => { if (confirm('¿Borrar esta cotización?')) { await hacer(() => api('/gestion/cotizaciones/' + id, null, 'DELETE'), 'Borrada'); cerrarPanel(); } };
}

// ============================================================
// CONTRATOS
// ============================================================
const ESTADO_CONTRATO = { 'por-iniciar': 'Por iniciar', 'en-ejecucion': 'En ejecución', terminado: 'Terminado', rescindido: 'Rescindido' };

function vistaContratos() {
    const cs = E.datos.contratos;
    // "Por iniciar" todavía no factura: no cuenta como contrato en ejecución
    const activos = cs.filter(c => c.estadoReal === 'en-ejecucion');
    const porIniciar = cs.filter(c => c.estadoReal === 'por-iniciar');
    const mensual = activos.reduce((n, c) => n + (c.montoMensual || 0), 0);
    const porVencer = activos.filter(c => c.diasFin !== null && c.diasFin <= 60);
    const polizas = [...activos, ...porIniciar].filter(c => c.diasPoliza !== null && c.diasPoliza <= 30);
    const ganadas = E.lics.filter(l => l.estadoProceso === 'ganada' && !cs.some(c => c.licitacionId === l.id));
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Contratos y órdenes de compra</h1>
        <p class="sub">Lo que ya se ganó: hasta cuándo dura, cuánto factura por mes, cuándo vence la póliza y si toca pedir la actualización de precios.</p></div>
        <button class="btn" id="nuevo-ct">+ Nuevo contrato</button></div>
    <div class="kpis">
        <div class="kpi" style="--c:#6366f1"><b>${activos.length}</b><span>Contratos en ejecución</span><small>${porIniciar.length ? porIniciar.length + ' más por iniciar' : 'Ninguno por iniciar'}</small></div>
        <div class="kpi" style="--c:#059669"><b>${plataCorta(mensual)}</b><span>Facturación mensual contratada</span><small>Solo los que ya empezaron</small></div>
        <div class="kpi" style="--c:#dc2626"><b>${porVencer.length}</b><span>Terminan en 60 días o menos</span><small>Hay que buscar la renovación</small></div>
        <div class="kpi" style="--c:#d97706"><b>${polizas.length}</b><span>Pólizas por vencer</span></div>
    </div>
    ${ganadas.length ? `<div class="aviso" style="margin-bottom:16px">Hay ${ganadas.length} licitación${ganadas.length > 1 ? 'es ganadas' : ' ganada'} sin contrato cargado: ${ganadas.map(l => `<button class="btn chico suave" data-lic="${l.id}" style="margin:2px">${esc((lugarLic(l) || '') + ' · ' + l.objeto.slice(0, 40))}</button>`).join('')}</div>` : ''}
    <div class="grilla" id="cts">${cs.map(c => { const s = soc(c.sociedadId); const r = rubro(c.rubroId);
        const tot = c.fechaInicio && c.fechaFin ? (new Date(c.fechaFin) - new Date(c.fechaInicio)) / 864e5 : 0;
        const empezo = c.estadoReal !== 'por-iniciar';
        const av = empezo && tot && c.diasFin !== null ? Math.max(0, Math.min(100, (1 - c.diasFin / tot) * 100)) : 0;
        const col = !empezo ? '#64748b' : c.diasFin !== null && c.diasFin <= 30 ? '#dc2626' : c.diasFin !== null && c.diasFin <= 60 ? '#d97706' : '#6366f1';
        return `<div class="tarjeta contrato" data-id="${c.id}"><h4>${esc(c.objeto)}</h4>
            <p>${esc(c.municipioId ? MUNI.get(c.municipioId) : (c.organismo || AMBITO[c.jurisdiccion] || ''))} ${s ? '· ' + esc(s.nombre) : ''} ${c.ocNumero ? '· OC ' + esc(c.ocNumero) : ''}</p>
            <div class="renglon">${r ? `<span class="etq" style="--c:${r.color}">${esc(r.nombre)}</span>` : ''}<span class="etq azul">${plataCorta(c.montoTotal)}</span>
                ${c.estadoReal !== 'en-ejecucion' ? `<span class="etq gris">${esc(ESTADO_CONTRATO[c.estadoReal] || c.estadoReal)}</span>` : ''}
                ${c.redeterminacion ? '<span class="etq ok">Con actualización de precios</span>' : '<span class="etq ojo">Precio fijo</span>'}
                ${c.diasPoliza !== null && c.diasPoliza <= 30 ? `<span class="etq mal">Póliza ${c.diasPoliza < 0 ? 'vencida' : 'vence en ' + c.diasPoliza + ' d'}</span>` : ''}
                ${c.diasProrroga !== null && c.diasProrroga >= 0 && c.diasProrroga <= 30 ? `<span class="etq ojo">Pedir la prórroga antes de ${c.diasProrroga} d</span>` : ''}</div>
            <div class="barrita" style="--c:${col}"><i style="width:${av}%;background:${col}"></i></div>
            <div class="linea"><span>${fechaLinda(c.fechaInicio)}</span><b style="color:${col}">${!empezo ? 'Empieza en ' + c.diasInicio + ' días' : c.diasFin === null ? '' : c.diasFin < 0 ? 'Terminó' : 'Quedan ' + c.diasFin + ' días'}</b><span>${fechaLinda(c.fechaFin)}</span></div></div>`; }).join('')
        || '<div class="vacio" style="grid-column:1/-1"><b>Todavía no hay contratos cargados</b>Cuando una licitación se gana, cargala acá para seguir sus vencimientos.</div>'}</div>`;
    $('#nuevo-ct').onclick = () => panelContrato(null);
    $('#cts').onclick = (e) => { const t = e.target.closest('.tarjeta'); if (t) panelContrato(t.dataset.id); };
    $('#vista').querySelectorAll('[data-lic]').forEach(b => b.onclick = () => panelContrato(null, licDe(b.dataset.lic)));
}

// Fecha de fin a partir del inicio y los meses de plazo (el día anterior al mismo día del mes de cierre)
function finPorPlazo(inicio, meses) {
    if (!inicio || !meses) return '';
    const [a, m, d] = inicio.split('-').map(Number);
    const f = new Date(Date.UTC(a, m - 1 + Number(meses), d)); f.setUTCDate(f.getUTCDate() - 1);
    return f.toISOString().slice(0, 10);
}

function panelContrato(id, lic, cotizacionId) {
    // Desde una licitación ganada el contrato nace completo: rubro, organismo, plazo, monto y lo que dice el pliego
    const pl = lic ? E.datos.pliegos.find(x => x.licitacionId === lic.id) : null;
    const dp = pl ? (pl.sumario.datos || {}) : {};
    const cot = lic ? (E.datos.cotizaciones.find(x => x.id === cotizacionId) || E.datos.cotizaciones.find(x => x.licitacionId === lic.id && x.estado === 'ganada')) : null;
    const rb = lic && lic.rubro ? E.datos.rubros.find(x => x.nombre === lic.rubro) : null;
    const plazo = lic ? (lic.plazoMeses || (dp.plazo && dp.plazo.meses) || '') : '';
    const total = lic ? (lic.montoAdjudicado || lic.montoOfertado || (cot && cot.total) || '') : '';
    const c = id ? E.datos.contratos.find(x => x.id === id) : {
        objeto: lic ? lic.objeto : '', municipioId: lic ? lic.municipioId : null, jurisdiccion: lic ? lic.jurisdiccion : '',
        sociedadId: (cot && cot.sociedadId) || (lic && lic.sociedades && lic.sociedades[0]) || 'r14', licitacionId: lic ? lic.id : null, cotizacionId: cot ? cot.id : null,
        organismo: lic ? lic.organismo : '', rubroId: rb ? rb.id : '', plazoMeses: plazo,
        expediente: lic ? [lic.tipo, lic.expediente].filter(Boolean).join(' ') : '', montoTotal: total,
        montoMensual: total && plazo ? Math.round(total / plazo) : '',
        redeterminacion: !!(pl && (pl.sumario.pide || []).some(x => x.id === 'redeterminacion')),
        estado: 'en-ejecucion' };
    const f = (k) => esc(c[k] ?? '');
    const fm = (k) => esc(escribirNumero(c[k]));
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${id ? 'Contrato' : 'Nuevo contrato'}</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        ${!id && lic ? `<div class="aviso">Completado con los datos de la licitación${pl ? ' y del pliego leído' : ''}. Revisalo y agregá fechas, orden de compra y póliza.</div>` : ''}
        <div class="form">
        <label class="c todo">Objeto<input class="campo" id="k-objeto" value="${f('objeto')}"></label>
        <label class="c">Sociedad<select class="campo" id="k-sociedadId">${E.datos.sociedades.map(s => `<option value="${s.id}" ${s.id === c.sociedadId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
        <label class="c">Jurisdicción<select class="campo" id="k-jurisdiccion"><option value="">—</option>${FechasClave.JURISDICCIONES.map(([k, n]) => `<option value="${k}" ${k === c.jurisdiccion ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label class="c">Municipio<select class="campo" id="k-municipioId"><option value="">— Ninguno —</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === c.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
        <label class="c">Organismo<input class="campo" id="k-organismo" value="${f('organismo')}"></label>
        <label class="c">Rubro<select class="campo" id="k-rubroId"><option value="">—</option>${E.datos.rubros.map(r => `<option value="${r.id}" ${r.id === c.rubroId ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></label>
        <label class="c">Orden de compra Nº<input class="campo" id="k-ocNumero" value="${f('ocNumero')}"></label>
        <label class="c">Expediente / licitación<input class="campo" id="k-expediente" value="${f('expediente')}"></label>
        <label class="c">Empieza<input class="campo" type="date" id="k-fechaInicio" value="${f('fechaInicio')}"></label>
        <label class="c">Plazo (meses)<input class="campo" id="k-plazoMeses" value="${f('plazoMeses')}" inputmode="numeric"></label>
        <label class="c">Termina<input class="campo" type="date" id="k-fechaFin" value="${f('fechaFin')}"></label>
        <label class="c">Monto total<input class="campo" id="k-montoTotal" value="${fm('montoTotal')}" inputmode="decimal"></label>
        <label class="c">Monto por mes<input class="campo" id="k-montoMensual" value="${fm('montoMensual')}" inputmode="decimal"></label>
        <label class="c">Póliza: vence<input class="campo" type="date" id="k-polizaVto" value="${f('polizaVto')}"></label>
        <label class="c">Póliza: detalle<input class="campo" id="k-polizaDetalle" value="${f('polizaDetalle')}" placeholder="Aseguradora y Nº"></label>
        <label class="c todo" style="display:flex;gap:8px;align-items:center;font-size:13.5px;color:var(--texto)"><input type="checkbox" id="k-redeterminacion" ${c.redeterminacion ? 'checked' : ''} style="width:17px;height:17px"> Permite pedir actualización de precios</label>
        <label class="c">Cómo se actualiza<input class="campo" id="k-redetDetalle" value="${f('redetDetalle')}" placeholder="Lo que diga el pliego o el contrato"></label>
        <label class="c">Último pedido<input class="campo" type="date" id="k-redetUltima" value="${f('redetUltima')}"></label>
        <label class="c">Prórroga<input class="campo" id="k-prorroga" value="${f('prorroga')}" placeholder="Ej.: hasta 100 % por única vez"></label>
        <label class="c">Pedir la prórroga antes del<input class="campo" type="date" id="k-prorrogaLimite" value="${f('prorrogaLimite')}"></label>
        <label class="c">Estado<select class="campo" id="k-estado">${[['en-ejecucion', 'Vigente (por iniciar o en ejecución, según la fecha)'], ['terminado', 'Terminado'], ['rescindido', 'Rescindido']].map(([k, n]) => `<option value="${k}" ${k === c.estado ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="c todo">Notas<textarea class="campo" id="k-notas">${f('notas')}</textarea></label>
    </div><p class="sub" style="font-size:12px;margin-top:8px">Mientras no llegue la fecha de inicio el contrato figura "por iniciar" y no suma a la facturación mensual. Los importes se escriben como 45.000 o 7.800,50.</p></div>
    <div class="panel-pie">${id ? '<button class="btn peligro" id="k-borrar">Borrar</button>' : ''}<button class="btn" id="k-guardar">Guardar</button></div>`);
    // Con inicio y plazo, la fecha de fin se propone sola (y se puede cambiar)
    const proponerFin = () => { const fin = finPorPlazo($('#k-fechaInicio', p).value, leerNumero($('#k-plazoMeses', p).value)); if (fin && !$('#k-fechaFin', p).dataset.tocada) $('#k-fechaFin', p).value = fin; };
    $('#k-fechaInicio', p).onchange = proponerFin; $('#k-plazoMeses', p).onchange = proponerFin;
    $('#k-fechaFin', p).onchange = (e) => { e.target.dataset.tocada = '1'; };
    if (c.fechaFin) $('#k-fechaFin', p).dataset.tocada = '1';
    $('#k-guardar', p).onclick = async () => {
        const b = { id: id || undefined, licitacionId: c.licitacionId || null, cotizacionId: c.cotizacionId || null };
        p.querySelectorAll('[id^="k-"]').forEach(el => { const k = el.id.slice(2); if (k === 'guardar' || k === 'borrar') return; b[k] = el.type === 'checkbox' ? el.checked : el.value; });
        for (const [k, nombre] of [['montoTotal', 'El monto total'], ['montoMensual', 'El monto por mes']]) { const v = importeDe(b[k], nombre); if (v === undefined) return; b[k] = v; }
        if (b.fechaInicio && b.fechaFin && b.fechaFin < b.fechaInicio) return avisar('El contrato no puede terminar antes de empezar: revisá las fechas', true);
        b.municipioId = b.municipioId || null;
        const r = await hacer(() => api('/gestion/contratos', b), 'Contrato guardado'); if (r) { cerrarPanel(); if (E.vista !== 'contratos' && !id) { E.vista = 'contratos'; location.hash = 'contratos'; dibujar(); } }
    };
    const br = $('#k-borrar', p); if (br) br.onclick = async () => { if (confirm('¿Borrar este contrato?')) { await hacer(() => api('/gestion/contratos/' + id, null, 'DELETE'), 'Borrado'); cerrarPanel(); } };
}

// ============================================================
// CALENDARIO: todo lo que tiene fecha, en un mes
// ============================================================
const TIPOS_CAL = [
    ['seguimos', 'Aperturas que seguimos', '#059669'],
    ['clave', 'Plazos de nuestras licitaciones', '#7c3aed'],
    ['pliego', 'Compra de pliego y muestras', '#d97706'],
    ['alta', 'Vencen altas y certificados', '#dc2626'],
    ['contrato', 'Contratos y pólizas', '#1d4ed8'],
    ['apertura', 'Otras aperturas del radar', '#94a3b8']
];
const colorCal = (t) => TIPOS_CAL.find(x => x[0] === t)[2];
// Al entrar se ve solo lo nuestro: las aperturas del radar que nadie marcó quedan apagadas
const VER_AL_ENTRAR = { seguimos: true, clave: true, pliego: true, alta: true, contrato: true, apertura: false };

function eventosCalendario() {
    const d = E.datos, ev = [];
    const rubroDe = (id) => (rubro(id) || {}).nombre || '';
    const corto = (lugar, que) => [lugar, que].filter(Boolean).join(' · ');
    const TERMINADAS = ['perdida', 'desierta', 'desistida'];

    // Avisos del radar que todavía no son una licitación
    for (const o of d.oportunidades) {
        if (o.estado === 'descartada' || o.licitacionId) continue;
        const sigue = o.estado === 'interesa';
        const socs = o.porSociedad.filter(p => p.situacion === 'lista').map(p => p.sociedadId);
        const lugar = lugarOp(o);
        if (o.fechaApertura) ev.push({ f: o.fechaApertura, tipo: sigue ? 'seguimos' : 'apertura', hora: o.horaApertura, celda: corto(lugar, rubroDe(o.rubroId) || 'apertura'),
            texto: 'Apertura: ' + o.objeto, sub: [lugar, o.presupuesto ? plataCorta(o.presupuesto) : ''].filter(Boolean).join(' · '), op: o.id, peso: o.puntaje, socs });
        if (o.fechaPliego && sigue) ev.push({ f: o.fechaPliego, tipo: 'pliego', celda: corto(lugar, 'compra del pliego'), texto: 'Último día para comprar el pliego', sub: o.objeto, op: o.id, peso: 100, socs });
    }

    // Licitaciones: mandan sus propias fechas (si hubo prórroga, la apertura es la de la licitación, no la del aviso)
    for (const l of E.lics) {
        const lugar = lugarLic(l), socs = l.sociedades || [];
        const base = { lic: l.id, socs, peso: 100 };
        const viva = !TERMINADAS.includes(l.estadoProceso);
        if (l.fechaApertura && viva) ev.push({ ...base, f: l.fechaApertura, tipo: 'seguimos', hora: l.horaApertura, celda: corto(lugar, l.rubro || 'apertura'), texto: 'Apertura: ' + l.objeto, sub: [lugar, l.montoPresupuesto ? plataCorta(l.montoPresupuesto) : ''].filter(Boolean).join(' · ') });
        if (!viva) continue;
        if (l.fechaPliego) ev.push({ ...base, f: l.fechaPliego, tipo: 'pliego', celda: corto(lugar, 'compra del pliego'), texto: 'Último día para comprar el pliego', sub: l.objeto });
        if (l.fechaMuestras) ev.push({ ...base, f: l.fechaMuestras, tipo: 'pliego', celda: corto(lugar, 'muestras'), texto: 'Entrega de muestras', sub: l.objeto });
        if (l.fechaResultado && l.estadoProceso !== 'ganada') ev.push({ ...base, f: l.fechaResultado, tipo: 'clave', celda: corto(lugar, 'resultado'), texto: 'Fecha de resultado', sub: l.objeto });
        // Plazos calculados (o corregidos a mano) de la licitación
        for (const fc of (l.fechasCalculadas || [])) {
            if (!fc.fecha) continue;
            ev.push({ ...base, f: fc.fecha, tipo: 'clave', celda: corto(lugar, fc.nombre.replace(/ hasta$/, '').toLowerCase()), texto: fc.nombre.replace(/ hasta$/, ''), sub: l.objeto + (fc.manual ? ' · fecha corregida a mano' : ''), regla: fc.manual ? '' : fc.regla });
        }
    }

    for (const i of d.inscripciones) {
        if (i.estado !== 'inscripto' || !i.fechaVto || i.sinVto) continue;
        const s = soc(i.sociedadId);
        ev.push({ f: i.fechaVto, tipo: 'alta', celda: corto(MUNI.get(i.municipioId), 'vence alta ' + (s ? sigla(s) : '')), texto: 'Vence el alta de ' + (s ? s.nombre : 'una sociedad'), sub: MUNI.get(i.municipioId) || '', url: '/?municipio=' + i.municipioId, peso: 90, socs: [i.sociedadId] });
    }
    for (const r of d.registros) {
        if (r.estado !== 'vigente' || !r.fechaVto || r.sinVto) continue;
        const s = soc(r.sociedadId);
        ev.push({ f: r.fechaVto, tipo: 'alta', celda: corto(s ? sigla(s) : '', 'vence ' + r.registro.toUpperCase()), texto: 'Vence la inscripción en el ' + d.nombresRegistro[r.registro], sub: s ? s.nombre : '', vista: 'sociedades', peso: 92, socs: [r.sociedadId] });
    }
    for (const s of d.sociedades) if (s.mipymeVto) ev.push({ f: s.mipymeVto, tipo: 'alta', celda: corto(sigla(s), 'vence MiPyME'), texto: 'Vence el certificado MiPyME', sub: s.nombre, vista: 'sociedades', peso: 90, socs: [s.id] });
    for (const c of d.contratos) {
        if (c.estado !== 'en-ejecucion') continue;
        const n = c.objeto || c.organismo || 'Contrato';
        const lugar = c.municipioId ? MUNI.get(c.municipioId) : (c.organismo || '');
        const base = { contrato: c.id, peso: 95, socs: c.sociedadId ? [c.sociedadId] : [], sub: n };
        if (c.fechaInicio && c.estadoReal === 'por-iniciar') ev.push({ ...base, f: c.fechaInicio, tipo: 'contrato', celda: corto(lugar, 'empieza contrato'), texto: 'Empieza el contrato' });
        if (c.fechaFin) ev.push({ ...base, f: c.fechaFin, tipo: 'contrato', celda: corto(lugar, 'termina contrato'), texto: 'Termina el contrato' });
        if (c.polizaVto) ev.push({ ...base, f: c.polizaVto, tipo: 'contrato', celda: corto(lugar, 'vence póliza'), texto: 'Vence la póliza' });
        if (c.prorrogaLimite) ev.push({ ...base, f: c.prorrogaLimite, tipo: 'contrato', celda: corto(lugar, 'pedir prórroga'), texto: 'Último día para pedir la prórroga' });
    }
    const orden = TIPOS_CAL.map(t => t[0]);
    return ev.sort((a, b) => a.f.localeCompare(b.f) || orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || (b.peso || 0) - (a.peso || 0));
}

function vistaCalendario() {
    const hoy = E.datos.hoy;
    const C = E.cal || (E.cal = { mes: hoy.slice(0, 7), dia: hoy, ver: { ...VER_AL_ENTRAR }, soc: '', modo: 'mes' });
    const todos = eventosCalendario();
    const deSoc = todos.filter(e => !C.soc || (e.socs || []).includes(C.soc));
    const ev = deSoc.filter(e => C.ver[e.tipo]);
    const porDia = new Map();
    for (const e of ev) { if (!porDia.has(e.f)) porDia.set(e.f, []); porDia.get(e.f).push(e); }

    const [a, m] = C.mes.split('-').map(Number);
    const iso = (d) => d.toISOString().slice(0, 10);
    const primero = new Date(Date.UTC(a, m - 1, 1));
    const corrido = (primero.getUTCDay() + 6) % 7;                      // la semana empieza el lunes
    const diasMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const filas = Math.ceil((corrido + diasMes) / 7);
    const celdas = Array.from({ length: filas * 7 }, (_, i) => new Date(Date.UTC(a, m - 1, 1 - corrido + i)));
    const nombreMes = primero.toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const delMes = ev.filter(e => e.f.slice(0, 7) === C.mes);
    const delDia = porDia.get(C.dia) || [];
    const diaLargo = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const proximo = ev.find(e => e.f > C.dia);
    // La lista que se está mostrando (para saber a qué evento corresponde cada clic)
    const enLista = [];
    const item = (e) => { enLista.push(e); return `<button class="cal-item" data-i="${enLista.length - 1}" style="--c:${colorCal(e.tipo)}"><i></i><div><b>${esc(e.texto)}</b>${e.sub ? `<small>${esc(e.sub)}</small>` : ''}${e.regla ? `<small class="regla">${esc(e.regla)}</small>` : ''}</div>${e.hora ? `<em>${esc(String(e.hora).slice(0, 5))}</em>` : ''}</button>`; };

    // Próximos 7 o 30 días: una lista corrida, día por día
    const diasVista = C.modo === '7' ? 7 : C.modo === '30' ? 30 : 0;
    const hasta = iso(new Date(Date.UTC(+hoy.slice(0, 4), +hoy.slice(5, 7) - 1, +hoy.slice(8, 10) + diasVista)));
    let cuerpo;
    if (diasVista) {
        const proximos = ev.filter(e => e.f >= hoy && e.f <= hasta);
        const fechas = [...new Set(proximos.map(e => e.f))];
        cuerpo = `<div class="cal-proximos">${fechas.map(f => `<section><h3>${esc(diaLargo(f))} <span>${cuando(dias(f))}</span></h3><div class="cal-lista">${proximos.filter(e => e.f === f).map(item).join('')}</div></section>`).join('')
            || `<div class="vacio"><b>Nada en los próximos ${diasVista} días</b>${C.soc || Object.values(C.ver).some(v => !v) ? 'Con los filtros que hay puestos.' : ''}</div>`}</div>`;
    } else {
        cuerpo = `<div class="cal">
        <div class="cal-mes">
            <div class="cal-semana">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => `<span>${d}</span>`).join('')}</div>
            <div class="cal-grilla" style="--filas:${filas}">${celdas.map(d => {
                const f = iso(d), es = porDia.get(f) || [];
                return `<button class="cal-dia ${d.getUTCMonth() !== m - 1 ? 'fuera' : ''} ${f === hoy ? 'hoy' : ''} ${f === C.dia ? 'elegido' : ''} ${f < hoy ? 'pasado' : ''}" data-f="${f}" aria-label="${d.getUTCDate()}, ${es.length} fechas">
                    <span class="cal-num">${d.getUTCDate()}</span>
                    ${es.slice(0, 3).map(e => `<span class="cal-ev" style="--c:${colorCal(e.tipo)}" title="${esc(e.texto)}">${esc(e.celda || e.texto)}</span>`).join('')}
                    ${es.length > 3 ? `<span class="cal-mas">+${es.length - 3} más</span>` : ''}
                    ${es.length ? `<span class="cal-puntos">${[...new Set(es.map(e => e.tipo))].map(t => `<i style="--c:${colorCal(t)}"></i>`).join('')}</span>` : ''}
                </button>`; }).join('')}</div>
        </div>
        <aside class="cal-agenda">
            <h3>${esc(diaLargo(C.dia))}${C.dia === hoy ? ' · hoy' : ''}</h3>
            <p class="sub">${delDia.length ? delDia.length + (delDia.length === 1 ? ' fecha' : ' fechas') : 'Nada este día'} · ${delMes.length} en el mes</p>
            <div class="cal-lista">${delDia.map(item).join('') || (proximo ? `<div class="cal-vacio">Lo próximo es el <button class="cal-ir" data-f="${proximo.f}">${fechaLinda(proximo.f)}</button></div>` : '<div class="cal-vacio">No hay nada más adelante.</div>')}</div>
        </aside>
    </div>`;
    }

    const enRango = (e) => diasVista ? e.f >= hoy && e.f <= hasta : e.f.slice(0, 7) === C.mes;
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Calendario</h1>
        <p class="sub">La agenda de lo que seguimos: aperturas, plazos de cada licitación, compra de pliegos, vencimientos de altas, contratos y pólizas. Las demás aperturas del radar se prenden con su botón.</p></div>
        <div class="cal-nav"><div class="segmento" id="cal-modo">${[['mes', 'Mes'], ['7', 'Próximos 7 días'], ['30', 'Próximos 30 días']].map(([k, n]) => `<button data-k="${k}" class="${C.modo === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        ${diasVista ? '' : `<button class="btn fantasma chico" data-mes="-1" aria-label="Mes anterior">‹</button><b>${esc(nombreMes)}</b><button class="btn fantasma chico" data-mes="1" aria-label="Mes siguiente">›</button><button class="btn suave chico" data-mes="0">Hoy</button>`}</div>
    </div>
    <div class="filtros" id="cal-tipos">${TIPOS_CAL.map(([k, n, c]) => { const cant = deSoc.filter(e => e.tipo === k && enRango(e)).length; return `<button class="chip ${C.ver[k] ? 'on' : ''}" data-k="${k}" style="--c:${c}"><i></i>${n} <span class="cal-cant">${cant}</span></button>`; }).join('')}</div>
    <div class="filtros" id="cal-socs"><span class="rotulo">Sociedad</span>${E.datos.sociedades.map(s => `<button class="chip ${C.soc === s.id ? 'on' : ''}" data-soc="${s.id}" style="--c:${s.color}"><i></i>${esc(s.nombre)}</button>`).join('')}</div>
    ${cuerpo}`;

    $('#cal-modo').onclick = (e) => { const b = e.target.closest('button'); if (b) { C.modo = b.dataset.k; vistaCalendario(); } };
    $('.cal-nav').onclick = (e) => {
        const b = e.target.closest('[data-mes]'); if (!b) return;
        const paso = Number(b.dataset.mes);
        if (!paso) { C.mes = hoy.slice(0, 7); C.dia = hoy; }
        else { const d = new Date(Date.UTC(a, m - 1 + paso, 1)); C.mes = iso(d).slice(0, 7); C.dia = C.mes === hoy.slice(0, 7) ? hoy : iso(d); }
        vistaCalendario();
    };
    $('#cal-tipos').onclick = (e) => { const b = e.target.closest('.chip'); if (b) { C.ver[b.dataset.k] = !C.ver[b.dataset.k]; vistaCalendario(); } };
    $('#cal-socs').onclick = (e) => { const b = e.target.closest('.chip'); if (b) { C.soc = C.soc === b.dataset.soc ? '' : b.dataset.soc; vistaCalendario(); } };
    const irA = (f) => { C.dia = f; C.mes = f.slice(0, 7); vistaCalendario(); };
    const grilla = $('.cal-grilla'); if (grilla) grilla.onclick = (e) => { const b = e.target.closest('.cal-dia'); if (b) irA(b.dataset.f); };
    $('#vista').querySelectorAll('.cal-lista').forEach(lista => lista.onclick = (e) => {
        const ir = e.target.closest('.cal-ir'); if (ir) return irA(ir.dataset.f);
        const b = e.target.closest('.cal-item'); if (!b) return;
        const x = enLista[Number(b.dataset.i)];
        if (x.op) panelOp(x.op); else if (x.lic) panelLicitacion(x.lic); else if (x.contrato) panelContrato(x.contrato);
        else if (x.vista) location.hash = x.vista; else if (x.url) location.href = x.url;
    });
}

// ============================================================
// SOCIEDADES
// ============================================================
function vistaSociedades() {
    const { sociedades, rubros, inscripciones } = E.datos;
    const celda = (s, r) => {
        const x = s.rubros.find(q => q.rubroId === r.id);
        if (!x || x.respaldo === 'sin-respaldo') return '<span class="etq gris" title="Ni la actividad ni el estatuto lo cubren">—</span>';
        const e = x.respaldo === 'fiscal' ? '<span class="etq ok">Habilitada</span>' : '<span class="etq ojo">Solo estatuto</span>';
        return `<span class="celda" title="${esc(x.nota)}">${e}${x.vendio ? '<span class="etq azul">Ya vendió</span>' : ''}</span>`;
    };
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Sociedades y rubros</h1>
        <p class="sub">Qué puede vender cada sociedad según sus papeles. Esto es lo que usa el radar para decidir con quién presentarse. "Habilitada" = la actividad está inscripta; "Solo estatuto" = el objeto social lo permite, pero falta dar de alta la actividad.</p></div></div>
    <table class="matriz"><thead><tr><th>Rubro</th>${sociedades.map(s => `<th class="c"><span class="punto" style="--c:${s.color}"></span> ${esc(s.nombre)}</th>`).join('')}</tr></thead>
        <tbody>${rubros.map(r => `<tr data-rubro="${r.id}" style="cursor:pointer"><td><span class="punto" style="--c:${r.color}"></span> ${esc(r.nombre)}</td>${sociedades.map(s => `<td class="c">${celda(s, r)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="sub" style="margin:8px 0 26px;font-size:12px">Tocá un rubro para ver y cambiar las palabras que busca el radar.</p>
    <div class="grilla" style="grid-template-columns:repeat(auto-fill,minmax(420px,1fr))">${sociedades.map(s => {
        const todas = inscripciones.filter(i => i.sociedadId === s.id && i.estado === 'inscripto');
        const venc = todas.filter(i => i.fechaVto && !i.sinVto && dias(i.fechaVto) < 0).length;
        // Las vencidas no cuentan como altas: se muestran aparte
        const ins = todas.filter(i => !(i.fechaVto && !i.sinVto && dias(i.fechaVto) < 0));
        const sinFecha = todas.filter(i => !i.fechaVto && !i.sinVto).length;
        return `<div class="tarjeta" style="cursor:default"><h4><span class="punto" style="--c:${s.color}"></span> ${esc(s.razonSocial || s.nombre)}</h4>
            <div class="renglon"><span class="etq gris">CUIT ${esc(s.cuit || '—')}</span><span class="etq gris">${esc(s.condicionIva || 'IVA sin dato')}</span>
                ${s.mipymeVto ? `<span class="etq ${dias(s.mipymeVto) < 60 ? 'ojo' : 'ok'}">MiPyME hasta ${fechaLinda(s.mipymeVto)}</span>` : '<span class="etq ojo">Sin certificado MiPyME</span>'}
                <span class="etq ${ins.length ? 'azul' : 'mal'}">${ins.length} alta${ins.length === 1 ? '' : 's'} municipal${ins.length === 1 ? '' : 'es'} vigente${ins.length === 1 ? '' : 's'}</span>${venc ? `<span class="etq mal">${venc} vencida${venc > 1 ? 's' : ''}</span>` : ''}${sinFecha ? `<span class="etq ojo" title="Sin fecha de vencimiento el sistema no puede avisar">${sinFecha} sin fecha de vencimiento</span>` : ''}</div>
            <div class="registros"><b>Registros de Provincia, Nación y Ciudad</b>
            ${Object.entries(E.datos.nombresRegistro).map(([reg, nombre]) => { const r = E.datos.registros.find(x => x.sociedadId === s.id && x.registro === reg);
                const vencido = r && r.estado === 'vigente' && r.diasVto !== null && r.diasVto < 0;
                const etq = !r || r.estado === 'sin-alta' ? '<span class="etq gris">Sin inscripción</span>' : r.estado === 'en-tramite' ? '<span class="etq ojo">En trámite</span>'
                    : vencido ? '<span class="etq mal">Vencida</span>' : `<span class="etq ok">Vigente${r.sinVto ? '' : r.fechaVto ? ' hasta ' + fechaLinda(r.fechaVto) : ''}</span>`;
                return `<div class="registro"><span>${esc(nombre)}</span>${etq}<button class="btn chico fantasma" data-reg="${reg}" data-soc="${s.id}">${r ? 'Cambiar' : 'Cargar'}</button></div>`; }).join('')}</div>
            <p>${esc(s.domicilio)}</p>
            ${s.notas ? `<div class="aviso">${esc(s.notas)}</div>` : ''}
            <div><b style="font-size:12px;color:var(--tenue);text-transform:uppercase;letter-spacing:.06em">Actividades inscriptas (${s.actividades.length})</b>
            ${s.actividades.map(a => `<div class="act"><code>${esc(a.codigo)}</code><span>${esc(a.descripcion)}${a.principal ? ' <span class="etq azul">Principal</span>' : ''}</span><span class="etq gris">${a.origen === 'iibb' ? 'Ing. Brutos' : 'ARCA'}</span></div>`).join('') || '<p style="margin-top:6px">No hay ninguna constancia fiscal cargada.</p>'}</div>
            <details><summary style="cursor:pointer;font-weight:600;font-size:12.5px;color:var(--primario2)">Objeto social</summary><p style="margin-top:6px">${esc(s.objetoSocial)}</p></details></div>`; }).join('')}</div>`;
    $('.matriz tbody').onclick = (e) => { const tr = e.target.closest('tr'); if (tr) panelRubro(tr.dataset.rubro); };
    $('#vista').querySelectorAll('[data-reg]').forEach(b => b.onclick = () => panelRegistro(b.dataset.soc, b.dataset.reg));
}

// Inscripción de una sociedad en un registro que no es municipal (Provincia, Nación, Ciudad).
// Es lo que mira el radar para las compras de esas jurisdicciones.
function panelRegistro(sociedadId, registro) {
    const s = soc(sociedadId), nombre = E.datos.nombresRegistro[registro];
    const r = E.datos.registros.find(x => x.sociedadId === sociedadId && x.registro === registro) || { estado: 'sin-alta' };
    const f = (k) => esc(r[k] ?? '');
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${esc(nombre)}<br><small style="font-weight:500;color:var(--suave);font-size:12.5px">${esc(s.nombre)}</small></h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo"><div class="form">
        <label class="c">Estado<select class="campo" id="g-estado">${[['sin-alta', 'Sin inscripción'], ['en-tramite', 'Trámite iniciado'], ['vigente', 'Inscripta, con credencial vigente']].map(([k, n]) => `<option value="${k}" ${k === r.estado ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="c">Número de proveedor<input class="campo" id="g-numero" value="${f('numero')}"></label>
        <label class="c">Trámite iniciado el<input class="campo" type="date" id="g-inicio" value="${f('fechaInicio')}"></label>
        <label class="c">Credencial válida hasta<input class="campo" type="date" id="g-vto" value="${f('fechaVto')}" ${r.sinVto ? 'disabled' : ''}></label>
        <label class="opcion todo"><input type="checkbox" id="g-sin" ${r.sinVto ? 'checked' : ''}> No tiene vencimiento</label>
        <label class="c todo">Rubros inscriptos en este registro<textarea class="campo" id="g-rubros" placeholder="Como figuran en la credencial">${f('rubros')}</textarea></label>
        <label class="c todo">Enlace a la credencial<input class="campo" id="g-enlace" value="${f('enlace')}" placeholder="https://"></label>
        <label class="c todo">Notas<textarea class="campo" id="g-notas">${f('notas')}</textarea></label>
    </div><p class="sub" style="font-size:12px;margin-top:8px">Con el trámite iniciado el radar marca "puede ofertar, falta la credencial". Con la credencial vigente, "puede ofertar y adjudicar".</p></div>
    <div class="panel-pie"><button class="btn" id="g-guardar">Guardar</button></div>`);
    $('#g-sin', p).onchange = (e) => { $('#g-vto', p).disabled = e.target.checked; };
    $('#g-guardar', p).onclick = async () => {
        const enlace = $('#g-enlace', p).value.trim();
        if (enlace && !enlaceBueno(enlace)) return avisar('El enlace tiene que empezar con http:// o https://', true);
        const r2 = await hacer(() => api('/gestion/registros', { sociedadId, registro, estado: $('#g-estado', p).value, numero: $('#g-numero', p).value.trim(),
            fechaInicio: $('#g-inicio', p).value, fechaVto: $('#g-vto', p).value, sinVto: $('#g-sin', p).checked, rubros: $('#g-rubros', p).value.trim(), enlace, notas: $('#g-notas', p).value.trim() }), 'Registro guardado');
        if (r2) cerrarPanel();
    };
}

function panelRubro(id) {
    const r = rubro(id);
    const n = E.datos.oportunidades.filter(o => o.rubroId === id).length;
    const p = abrirPanel(`
    <div class="panel-cab"><h2><span class="punto" style="--c:${r.color}"></span> ${esc(r.nombre)}</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        <p class="sub">Hoy hay ${n} aviso${n === 1 ? '' : 's'} en este rubro. Un aviso entra si su texto tiene alguna de las palabras que busca, y queda afuera si tiene alguna de las que excluye.</p>
        <label class="c">Palabras que busca (separadas por coma)<textarea class="campo" id="r-pal" style="min-height:150px">${esc(r.palabras.join(', '))}</textarea></label>
        <label class="c">Palabras que excluye<textarea class="campo" id="r-exc">${esc(r.excluir.join(', '))}</textarea></label>
        <p class="sub" style="font-size:12px">Se escriben en minúscula y sin acentos. El plural se reconoce solo.</p>
    </div>
    <div class="panel-pie"><button class="btn" id="r-guardar">Guardar y volver a clasificar</button></div>`);
    $('#r-guardar', p).onclick = async () => {
        const r2 = await hacer(() => api('/gestion/rubros', { id, nombre: r.nombre, color: r.color, palabras: $('#r-pal', p).value, excluir: $('#r-exc', p).value }), 'Rubro actualizado');
        if (r2) cerrarPanel();
    };
}

// ---------- Arranque ----------
E.vista = ['radar', 'pliegos', 'cotizaciones', 'contratos', 'sociedades', 'calendario'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'radar';
const PARAM = new URLSearchParams(location.search);
if (Number(PARAM.get('municipio'))) { E.filtro.municipio = Number(PARAM.get('municipio')); E.vista = 'radar'; }
if (PARAM.get('op')) E.vista = 'radar';
cargar().then(() => {
    const op = PARAM.get('op');
    if (op && E.datos.oportunidades.some(o => o.id === op)) panelOp(op);
}).catch(e => { $('#vista').innerHTML = `<div class="vacio"><b>No se pudo cargar</b>${esc(e.message)}</div>`; });
window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1);
    if (v !== E.vista && E.datos && ['radar', 'pliegos', 'cotizaciones', 'contratos', 'sociedades', 'calendario'].includes(v)) { cerrarPanel(); E.vista = v; dibujar(); window.scrollTo(0, 0); }
});
