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
    if (n >= 1e9) return '$ ' + (n / 1e9).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' mil M';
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
    if (!r.ok) throw new Error(j.error || 'No se pudo completar');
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
    const urg = E.datos.contratos.filter(c => c.estado === 'en-ejecucion' && ((c.diasFin !== null && c.diasFin <= 60) || (c.diasPoliza !== null && c.diasPoliza <= 30)));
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

function socsDe(o) {
    return o.porSociedad.filter(p => p.situacion !== 'no').map(p => {
        const s = soc(p.sociedadId);
        const cls = p.situacion === 'lista' ? 'lista-ya' : p.situacion === 'sin-alta' ? 'sin-alta' : 'no';
        const tit = p.situacion === 'lista' ? 'Lista para presentarse' : p.situacion === 'sin-alta' ? 'Tiene el rubro, falta el alta en el municipio' : p.situacion === 'fuera-zona' ? 'Fuera de nuestra zona' : p.situacion === 'sin-rubro' ? 'Inscripta, pero no tiene este rubro' : 'No tiene este rubro';
        return `<span class="soc ${cls}" style="--c:${s.color}" title="${esc(s.nombre)}: ${tit}">${sigla(s)}</span>`;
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
            const t = (o.objeto + ' ' + o.jurisdiccion + ' ' + o.organismo + ' ' + o.numero).toLowerCase();
            if (!f.texto.toLowerCase().split(/\s+/).every(p => t.includes(p))) return false;
        }
        return true;
    });
    lista.sort((a, b) => f.cuando === 'pasadas' ? (b.fechaApertura || '').localeCompare(a.fechaApertura || '') : (b.puntaje - a.puntaje) || ((a.dias ?? 999) - (b.dias ?? 999)));

    const semana = vigentes.filter(o => o.dias !== null && o.dias <= 7);
    const listas = vigentes.filter(o => o.porSociedad.some(p => p.situacion === 'lista'));
    const faltaAlta = vigentes.filter(o => !o.porSociedad.some(p => p.situacion === 'lista') && o.porSociedad.some(p => p.situacion === 'sin-alta'));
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
        <div class="kpi" style="--c:#dc2626"><b>${semana.length}</b><span>Abren en 7 días o menos</span><small>${semana.length ? esc(semana.sort((a, b) => a.dias - b.dias)[0].jurisdiccion) + ' · ' + cuando(semana[0].dias).toLowerCase() : 'Nada urgente'}</small></div>
        <div class="kpi" style="--c:#059669"><b>${listas.length}</b><span>Con una sociedad lista</span><small>Rubro habilitado y alta vigente</small></div>
        <div class="kpi" style="--c:#d97706"><b>${faltaAlta.length}</b><span>Se pierden por falta de alta</span><small>Hay rubro, falta inscribirse</small></div>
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
        <div class="filtros"><span class="rotulo" title="Sociedades con rubro habilitado y alta vigente">Lista para</span>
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

function tarjetaOp(o) {
    const r = rubro(o.rubroId);
    const urg = o.dias !== null && o.dias >= 0 && o.dias <= 3;
    return `<article class="op ${o.dias !== null && o.dias < 0 ? 'pasada' : ''}" data-id="${o.id}">
        <div class="aro" style="--p:${o.puntaje};--c:${colorPuntaje(o.puntaje)}"><b>${o.puntaje}</b></div>
        <div>
            <div class="op-titulo">${esc(o.objeto)}</div>
            <div class="op-meta">
                <span>${esc(o.municipioId ? MUNI.get(o.municipioId) : (o.jurisdiccion || o.organismo))}</span>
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
    const texto = { vigente: 'Alta vigente', vencida: 'Alta vencida', 'en-tramite': 'Alta en trámite', 'sin-alta': 'Sin alta en este municipio', 'no-aplica': 'No depende de un alta municipal' };
    const resp = { fiscal: 'actividad inscripta', objeto: 'solo por estatuto', 'sin-respaldo': 'sin el rubro' };
    const p = abrirPanel(`
    <div class="panel-cab">
        <div class="aro" style="--p:${o.puntaje};--c:${colorPuntaje(o.puntaje)}"><b>${o.puntaje}</b></div>
        <h2>${esc(o.objeto)}</h2><button class="cerrar">✕</button>
    </div>
    <div class="panel-cuerpo">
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
        </div></div>
        ${o.municipioId ? `<div class="bloque"><a class="btn suave" href="/?municipio=${o.municipioId}">Ver ${esc(MUNI.get(o.municipioId) || 'el municipio')} en el mapa${o.porSociedad.some(x => x.situacion === 'sin-alta') ? ' y cargar el alta' : ''} →</a></div>` : ''}
        ${!o.municipioId ? `<div class="bloque"><h3>¿De qué municipio es?</h3><label class="c">Si es de la Provincia o de la Nación, dejalo vacío
            <select class="campo" id="op-muni"><option value="">— Provincia / Nación / otro —</option>${MUNICIPIOS.map(m => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></label></div>` : ''}
        <div class="bloque"><h3>Con qué sociedad nos presentamos</h3>
            ${o.porSociedad.map(ps => { const s = soc(ps.sociedadId); const ok = ps.situacion === 'lista';
                return `<label class="fila-soc"><input type="checkbox" value="${s.id}" ${ok ? 'checked' : ''}>
                    <div><b><span class="punto" style="--c:${s.color}"></span> ${esc(s.nombre)}</b>
                    <small>${texto[ps.alta]}${ps.diasVto !== null && ps.diasVto >= 0 && ps.diasVto <= 45 ? ` (vence en ${ps.diasVto} días)` : ''} · rubro: ${resp[ps.respaldo]}${ps.vendio ? ' · ya lo vendió' : ''}</small></div>
                    ${ps.situacion === 'sin-alta' && o.municipioId ? (ps.alta === 'en-tramite'
                        ? `<button class="btn chico suave" data-alta="inscripta" data-soc="${s.id}" title="El municipio ya nos dio el alta">Ya está inscripta</button>`
                        : `<button class="btn chico" data-alta="iniciar" data-soc="${s.id}" title="Queda anotada en el mapa como alta en trámite">${ps.alta === 'vencida' ? 'Renovar alta' : 'Iniciar alta'}</button>`) : ''}
                    <span class="etq ${ok ? 'ok' : ps.situacion === 'sin-alta' ? 'ojo' : 'gris'}">${ok ? 'Lista' : ps.situacion === 'sin-alta' ? (ps.alta === 'en-tramite' ? 'Alta en trámite' : 'Falta alta') : ps.situacion === 'sin-rubro' ? 'Sin rubro' : ps.situacion === 'fuera-zona' ? 'Fuera de zona' : 'No aplica'}</span></label>`; }).join('')}
        </div>
        ${o.estado === 'descartada' && o.motivo ? `<div class="aviso">Descartada: ${esc(o.motivo)}</div>` : ''}
    </div>
    <div class="panel-pie">
        ${o.estado === 'descartada' ? `<button class="btn fantasma" data-a="nueva">Volver a mirar</button>` : `<button class="btn peligro" data-a="descartar">Descartar</button>`}
        ${o.estado === 'nueva' ? `<button class="btn suave" data-a="interesa">Me interesa</button>` : ''}
        ${o.licitacionId ? `<span class="etq ok">Ya está en licitaciones</span>` : `<button class="btn" data-a="vamos">Vamos por esta →</button>`}
    </div>`);
    p.querySelectorAll('[data-alta]').forEach(b => b.onclick = async (e) => {
        e.preventDefault();
        const r = await hacer(() => api(`/gestion/oportunidades/${id}/alta`, { sociedadId: b.dataset.soc, paso: b.dataset.alta }),
            b.dataset.alta === 'iniciar' ? 'Alta iniciada: ya figura en el mapa' : 'Alta registrada: la sociedad quedó lista');
        if (r) panelOp(id);
    });
    const m = $('#op-muni', p);
    if (m) m.onchange = () => hacer(() => api(`/gestion/oportunidades/${id}/municipio`, { municipioId: m.value || null }), 'Municipio guardado').then(() => panelOp(id));
    $('.panel-pie', p).onclick = async (e) => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'descartar') {
            const motivo = prompt('¿Por qué la descartamos? (queda anotado para la próxima)', 'No es de nuestro rubro'); if (motivo === null) return;
            await hacer(() => api(`/gestion/oportunidades/${id}/estado`, { estado: 'descartada', motivo }), 'Descartada'); cerrarPanel();
        } else if (a === 'interesa' || a === 'nueva') {
            await hacer(() => api(`/gestion/oportunidades/${id}/estado`, { estado: a }), 'Listo'); cerrarPanel();
        } else if (a === 'vamos') {
            const sociedades = [...p.querySelectorAll('.fila-soc input:checked')].map(i => i.value);
            const r = await hacer(() => api(`/gestion/oportunidades/${id}/a-licitacion`, { sociedades }), 'Pasó a licitaciones en preparación');
            if (r) cerrarPanel();
        }
    };
}

function panelNuevoAviso() {
    const p = abrirPanel(`
    <div class="panel-cab"><h2>Cargar un aviso</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo"><div class="form">
        <label class="c todo">Objeto de la licitación<textarea class="campo" id="a-objeto" placeholder="Ej.: Adquisición de alimentos secos para Desarrollo Social"></textarea></label>
        <label class="c">Quién licita<input class="campo" id="a-jur" placeholder="Municipalidad de…"></label>
        <label class="c">Organismo<input class="campo" id="a-org" placeholder="Desarrollo Social, Consejo Escolar…"></label>
        <label class="c">Tipo<select class="campo" id="a-tipo"><option>Licitación Pública</option><option>Licitación Privada</option><option>Concurso de Precios</option><option>Contratación Directa</option></select></label>
        <label class="c">Número<input class="campo" id="a-num" placeholder="25/2027"></label>
        <label class="c">Presupuesto oficial<input class="campo" id="a-ppto" inputmode="numeric" placeholder="180000000"></label>
        <label class="c">Valor del pliego<input class="campo" id="a-vp" inputmode="numeric"></label>
        <label class="c">Fecha de apertura<input class="campo" id="a-ap" type="date"></label>
        <label class="c">Hora<input class="campo" id="a-hora" type="time"></label>
        <label class="c todo">Enlace al aviso<input class="campo" id="a-url" placeholder="https://"></label>
    </div><p class="sub">El municipio y el rubro se reconocen solos por el texto.</p></div>
    <div class="panel-pie"><button class="btn" id="a-guardar">Guardar aviso</button></div>`);
    const v = (id) => $('#' + id, p).value.trim();
    $('#a-guardar', p).onclick = async () => {
        const r = await hacer(() => api('/gestion/oportunidades', { objeto: v('a-objeto'), jurisdiccion: v('a-jur'), organismo: v('a-org'), tipo: v('a-tipo'), numero: v('a-num'),
            presupuesto: v('a-ppto').replace(/\D/g, '') || null, valorPliego: v('a-vp').replace(/\D/g, '') || null, fechaApertura: v('a-ap'), horaApertura: v('a-hora'), url: v('a-url') }), 'Aviso cargado');
        if (r) cerrarPanel();
    };
}

// ============================================================
// PLIEGOS
// ============================================================
function vistaPliegos() {
    const ps = E.datos.pliegos;
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Pliegos</h1>
        <p class="sub">Soltá el pliego y en segundos tenés qué pide, qué no pide y la lista de papeles. Cada dato muestra la página de donde salió. El PDF no sale de tu computadora: solo viaja el texto.</p></div></div>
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
                <span class="etq gris">${pl.sumario.paginas || 0} páginas</span></div>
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

const ETIQUETAS = { proceso: 'Proceso', objeto: 'Objeto', presupuesto: 'Presupuesto oficial', apertura: 'Apertura', valorPliego: 'Valor del pliego', plazo: 'Plazo', garantiaOferta: 'Garantía de oferta', garantiaContrato: 'Garantía de contrato', pago: 'Plazo de pago', multa: 'Multa por atraso' };

function panelPliego(id) {
    const pl = E.datos.pliegos.find(x => x.id === id); if (!pl) return;
    const s = pl.sumario, d = s.datos || {}; const req = pl.requisitos || [];
    const valor = (k, x) => k === 'presupuesto' || k === 'valorPliego' ? plata(x.valor) : k === 'apertura' ? fechaLinda(x.valor) + (x.hora ? ' · ' + x.hora : '') : x.valor;
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${esc(pl.titulo)}<br><small style="font-weight:500;color:var(--suave);font-size:12.5px">${pl.archivos.map(a => esc(a.nombre) + ' (' + a.paginas + ' pág.)').join(' · ')}</small></h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        ${(s.avisos || []).map(a => `<div class="aviso">⚠ ${esc(a)}</div>`).join('')}
        <div class="bloque"><h3>Datos clave · tocá un dato para ver de dónde salió</h3><div class="datos" id="datos">
            ${Object.keys(ETIQUETAS).map(k => d[k] ? `<div class="dato cita ${k === 'objeto' ? 'largo' : ''}" data-k="${k}"><small>${ETIQUETAS[k]}</small><b>${esc(valor(k, d[k]))}</b><em>pág. ${d[k].cita.pagina}</em></div>`
                : `<div class="dato falta"><small>${ETIQUETAS[k]}</small><b>No lo encontré</b></div>`).join('')}
        </div></div>
        <div class="dos">
            <div class="bloque"><h3>Qué pide (${(s.pide || []).length})</h3><div class="pide" id="pide">
                ${(s.pide || []).map((x, i) => `<div class="pide-item ${x.alerta ? 'alerta' : ''}" data-i="${i}"><b>${x.alerta ? '⚠' : '•'} ${esc(x.nombre)} <span class="etq gris" style="margin-left:auto">pág. ${x.cita.pagina}</span></b><small>${esc(x.importa)}</small></div>`).join('') || '<p class="sub">Nada reconocido.</p>'}
            </div></div>
            <div class="bloque"><h3>Qué no pide</h3><div class="nopide">${(s.noPide || []).map(x => `<span class="etq ok">✓ Sin ${esc(x.nombre.toLowerCase())}</span>`).join('')}</div>
                <p class="sub" style="margin-top:10px;font-size:12px">"No pide" quiere decir que la palabra no aparece en el texto. Si el pliego remite a otro documento, revisalo.</p></div>
        </div>
        <div class="bloque"><h3>Papeles a presentar (${req.filter(q => q.listo).length} de ${req.length} listos)</h3>
            <div id="checks">${req.map((q, i) => `<label class="check ${q.listo ? 'listo' : ''}"><input type="checkbox" data-i="${i}" ${q.listo ? 'checked' : ''}><span>${esc(q.texto)}</span><small>pág. ${q.pagina}</small></label>`).join('')
                || '<p class="sub">No encontré una lista numerada de documentación en este pliego.</p>'}</div></div>
    </div>
    <div class="panel-pie"><button class="btn peligro" id="pl-borrar">Borrar</button><button class="btn" id="pl-cot">Armar cotización →</button></div>`, true);
    const mostrarCita = (cont, antes, c) => { cont.querySelectorAll('.cita-texto').forEach(x => x.remove()); const el = document.createElement('div'); el.className = 'cita-texto'; el.innerHTML = `<small>${esc(c.archivo)} · página ${c.pagina}</small>${esc(c.texto)}`; antes.after(el); };
    $('#datos', p).onclick = (e) => { const t = e.target.closest('.cita'); if (t) mostrarCita($('#datos', p), t, d[t.dataset.k].cita); };
    $('#pide', p).onclick = (e) => { const t = e.target.closest('.pide-item'); if (t) mostrarCita($('#pide', p), t, s.pide[t.dataset.i].cita); };
    $('#checks', p).onchange = async (e) => {
        req[e.target.dataset.i].listo = e.target.checked; e.target.closest('.check').classList.toggle('listo', e.target.checked);
        try { await api('/gestion/pliegos/' + id, { requisitos: req }); } catch (err) { avisar(err.message, true); }
    };
    $('#pl-borrar', p).onclick = async () => { if (confirm('¿Borrar la lectura de este pliego?')) { await hacer(() => api('/gestion/pliegos/' + id, null, 'DELETE'), 'Borrado'); cerrarPanel(); } };
    $('#pl-cot', p).onclick = () => panelCotizacion(null, pl);
}

// ============================================================
// COTIZACIONES
// ============================================================
const PARAMS = { gastos: 10, utilidad: 8, impuestos: 6, tasaMensual: 4, diasCobro: 45 };

function calcular(renglones, pr) {
    const tasa = (+pr.tasaMensual || 0) / 100, cargas = ((+pr.gastos || 0) + (+pr.utilidad || 0) + (+pr.impuestos || 0)) / 100, cobro = +pr.diasCobro || 0;
    let total = 0, costo = 0;
    const filas = renglones.map(r => {
        const cant = +r.cantidad || 0, contado = (+r.costo || 0) / (1 + tasa * (+r.diasPago || 0) / 30);
        const sugerido = cargas < .95 ? (contado / (1 - cargas)) * (1 + tasa * cobro / 30) : 0;
        const precio = r.precio !== '' && r.precio != null ? +r.precio : Math.round(sugerido);
        total += precio * cant; costo += contado * cant;
        return { contado, sugerido, precio, sub: precio * cant };
    });
    return { filas, total, costo };
}

function vistaCotizaciones() {
    const cs = E.datos.cotizaciones;
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Cotizaciones</h1>
        <p class="sub">Renglón por renglón: costo, plazo de pago del proveedor y plazo de cobro. El precio sugerido ya incluye gastos, utilidad, impuestos y el costo de esperar el cobro.</p></div>
        <button class="btn" id="nueva-cot">+ Nueva cotización</button></div>
    <div class="grilla">${cs.map(c => { const s = soc(c.sociedadId); const margen = c.total ? (c.total - c.costo) / c.total * 100 : 0;
        return `<div class="tarjeta" data-id="${c.id}"><h4>${esc(c.titulo || 'Sin título')}</h4>
            <p>${esc(c.municipioId ? MUNI.get(c.municipioId) : '')} ${s ? '· ' + esc(s.nombre) : ''}</p>
            <div class="renglon"><span class="etq azul">${plataCorta(c.total)}</span><span class="etq ${margen >= 15 ? 'ok' : margen >= 8 ? 'ojo' : 'mal'}">Margen ${margen.toFixed(1)} %</span>
            <span class="etq gris">${esc(c.estado)}</span><span class="etq gris">${c.renglones.length} renglones</span></div></div>`; }).join('')
        || '<div class="vacio" style="grid-column:1/-1"><b>Todavía no hay cotizaciones</b>Empezá una desde un pliego leído o con el botón de arriba.</div>'}</div>`;
    $('#nueva-cot').onclick = () => panelCotizacion(null, null);
    $('.grilla').onclick = (e) => { const t = e.target.closest('.tarjeta'); if (t) panelCotizacion(t.dataset.id); };
}

function panelCotizacion(id, pliego) {
    const base = id ? E.datos.cotizaciones.find(c => c.id === id) : null;
    const dp = pliego ? (pliego.sumario.datos || {}) : {};
    const c = base ? JSON.parse(JSON.stringify(base)) : {
        titulo: pliego ? pliego.titulo : '', pliegoId: pliego ? pliego.id : null, licitacionId: pliego ? pliego.licitacionId : null, sociedadId: 'r14', municipioId: null,
        estado: 'borrador', parametros: { ...PARAMS, ...(dp.pago ? { diasCobro: dp.pago.dias } : {}), presupuestoOficial: dp.presupuesto ? dp.presupuesto.valor : '' },
        renglones: [{ descripcion: '', unidad: '', cantidad: '', costo: '', diasPago: 30, precio: '' }], notas: ''
    };
    c.parametros = { ...PARAMS, ...c.parametros };
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${id ? 'Cotización' : 'Nueva cotización'}</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo">
        <div class="form">
            <label class="c todo">Título<input class="campo" id="c-titulo" value="${esc(c.titulo)}" placeholder="Ej.: Viandas San Isidro — Lic. Pública 25/2026"></label>
            <label class="c">Sociedad que cotiza<select class="campo" id="c-soc">${E.datos.sociedades.map(s => `<option value="${s.id}" ${s.id === c.sociedadId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
            <label class="c">Municipio<select class="campo" id="c-muni"><option value="">—</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === c.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
        </div>
        <div class="bloque"><h3>Cómo se arma el precio</h3><div class="params">
            ${[['gastos', 'Gastos generales %'], ['utilidad', 'Utilidad %'], ['impuestos', 'Impuestos %'], ['tasaMensual', 'Costo del dinero % mes'], ['diasCobro', 'Días hasta cobrar']].map(([k, n]) => `<label class="c">${n}<input class="campo n" data-p="${k}" value="${esc(c.parametros[k])}" inputmode="decimal"></label>`).join('')}
        </div><p class="sub" style="font-size:12px;margin-top:6px">Los porcentajes se calculan sobre el precio de venta, como en las planillas de Comercial.</p></div>
        <div class="bloque"><h3>Renglones</h3>
            <table class="tabla"><thead><tr><th style="width:30%">Descripción</th><th>Unidad</th><th class="n">Cantidad</th><th class="n">Costo unit.</th><th class="n">Pago prov. (días)</th><th class="n">Sugerido</th><th class="n">Precio</th><th class="n">Subtotal</th><th></th></tr></thead><tbody id="rengs"></tbody></table>
            <button class="btn suave chico" id="mas" style="margin-top:8px">+ Agregar renglón</button></div>
        <div class="totales" id="tots"></div>
        <label class="c">Presupuesto oficial (para comparar)<input class="campo" id="c-ppto" value="${esc(c.parametros.presupuestoOficial || '')}" inputmode="numeric"></label>
        <label class="c">Notas<textarea class="campo" id="c-notas">${esc(c.notas)}</textarea></label>
    </div>
    <div class="panel-pie">${id ? '<button class="btn peligro" id="c-borrar">Borrar</button>' : ''}
        <select class="campo" id="c-estado" style="width:auto">${['borrador', 'presentada', 'ganada', 'perdida'].map(e => `<option ${e === c.estado ? 'selected' : ''}>${e}</option>`).join('')}</select>
        <button class="btn" id="c-guardar">Guardar</button></div>`, true);

    const pintarFilas = () => {
        $('#rengs', p).innerHTML = c.renglones.map((r, i) => `<tr data-i="${i}">
            <td><input data-f="descripcion" value="${esc(r.descripcion)}" placeholder="Producto o servicio"></td><td><input data-f="unidad" value="${esc(r.unidad)}" placeholder="kg, un…"></td>
            <td><input class="n" data-f="cantidad" value="${esc(r.cantidad)}" inputmode="decimal"></td><td><input class="n" data-f="costo" value="${esc(r.costo)}" inputmode="decimal"></td>
            <td><input class="n" data-f="diasPago" value="${esc(r.diasPago)}" inputmode="numeric"></td><td class="calc" data-c="sug"></td>
            <td><input class="n" data-f="precio" value="${esc(r.precio)}" placeholder="auto" inputmode="decimal"></td><td class="calc" data-c="sub"></td>
            <td><button class="cerrar" data-q="${i}" title="Quitar">✕</button></td></tr>`).join('');
        pintarTotales();
    };
    const pintarTotales = () => {
        const k = calcular(c.renglones, c.parametros);
        p.querySelectorAll('#rengs tr').forEach((tr, i) => { $('[data-c=sug]', tr).textContent = plata(k.filas[i].sugerido); $('[data-c=sub]', tr).textContent = plata(k.filas[i].sub); });
        const margen = k.total ? (k.total - k.costo) / k.total * 100 : 0;
        const of = +String($('#c-ppto', p).value).replace(/\D/g, '') || 0;
        const dif = of ? (k.total / of - 1) * 100 : null;
        $('#tots', p).innerHTML = `<div class="total fuerte"><small>Total de la oferta</small><b>${plata(k.total)}</b></div>
            <div class="total"><small>Costo al contado</small><b>${plata(k.costo)}</b></div>
            <div class="total"><small>Margen bruto (antes de gastos e impuestos)</small><b style="color:${margen >= 15 ? 'var(--ok)' : margen >= 8 ? 'var(--ojo)' : 'var(--mal)'}">${margen.toFixed(1)} %</b></div>
            <div class="total"><small>Contra el presupuesto oficial</small><b style="color:${dif === null ? 'var(--tenue)' : dif > 0 ? 'var(--mal)' : 'var(--ok)'}">${dif === null ? '—' : (dif > 0 ? '+' : '') + dif.toFixed(1) + ' %'}</b></div>`;
    };
    pintarFilas();
    $('#rengs', p).oninput = (e) => { const tr = e.target.closest('tr'); if (!tr) return; c.renglones[tr.dataset.i][e.target.dataset.f] = e.target.value.replace(',', '.'); if (e.target.dataset.f !== 'descripcion' && e.target.dataset.f !== 'unidad') pintarTotales(); else c.renglones[tr.dataset.i][e.target.dataset.f] = e.target.value; };
    $('#rengs', p).onclick = (e) => { const q = e.target.dataset.q; if (q !== undefined && c.renglones.length > 1) { c.renglones.splice(q, 1); pintarFilas(); } };
    $('#mas', p).onclick = () => { c.renglones.push({ descripcion: '', unidad: '', cantidad: '', costo: '', diasPago: 30, precio: '' }); pintarFilas(); p.querySelector('#rengs tr:last-child input').focus(); };
    p.querySelectorAll('[data-p]').forEach(i => i.oninput = () => { c.parametros[i.dataset.p] = i.value.replace(',', '.'); pintarTotales(); });
    $('#c-ppto', p).oninput = pintarTotales;
    $('#c-guardar', p).onclick = async () => {
        c.parametros.presupuestoOficial = String($('#c-ppto', p).value).replace(/\D/g, '');
        const r = await hacer(() => api('/gestion/cotizaciones', { ...c, id: id || undefined, titulo: $('#c-titulo', p).value, sociedadId: $('#c-soc', p).value,
            municipioId: $('#c-muni', p).value || null, estado: $('#c-estado', p).value, notas: $('#c-notas', p).value, renglones: c.renglones.filter(r => r.descripcion || r.costo) }), 'Cotización guardada');
        if (r) { cerrarPanel(); E.vista = 'cotizaciones'; dibujar(); }
    };
    const b = $('#c-borrar', p); if (b) b.onclick = async () => { if (confirm('¿Borrar esta cotización?')) { await hacer(() => api('/gestion/cotizaciones/' + id, null, 'DELETE'), 'Borrada'); cerrarPanel(); } };
}

// ============================================================
// CONTRATOS
// ============================================================
function vistaContratos() {
    const cs = E.datos.contratos;
    const activos = cs.filter(c => c.estado === 'en-ejecucion');
    const mensual = activos.reduce((n, c) => n + (c.montoMensual || 0), 0);
    const porVencer = activos.filter(c => c.diasFin !== null && c.diasFin <= 60);
    const polizas = activos.filter(c => c.diasPoliza !== null && c.diasPoliza <= 30);
    const ganadas = E.lics.filter(l => l.estadoProceso === 'ganada' && !cs.some(c => c.licitacionId === l.id));
    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Contratos y órdenes de compra</h1>
        <p class="sub">Lo que ya se ganó: hasta cuándo dura, cuánto factura por mes, cuándo vence la póliza y si toca pedir la actualización de precios.</p></div>
        <button class="btn" id="nuevo-ct">+ Nuevo contrato</button></div>
    <div class="kpis">
        <div class="kpi" style="--c:#6366f1"><b>${activos.length}</b><span>Contratos en ejecución</span></div>
        <div class="kpi" style="--c:#059669"><b>${plataCorta(mensual)}</b><span>Facturación mensual contratada</span></div>
        <div class="kpi" style="--c:#dc2626"><b>${porVencer.length}</b><span>Terminan en 60 días o menos</span><small>Hay que buscar la renovación</small></div>
        <div class="kpi" style="--c:#d97706"><b>${polizas.length}</b><span>Pólizas por vencer</span></div>
    </div>
    ${ganadas.length ? `<div class="aviso" style="margin-bottom:16px">Hay ${ganadas.length} licitación${ganadas.length > 1 ? 'es ganadas' : ' ganada'} sin contrato cargado: ${ganadas.map(l => `<button class="btn chico suave" data-lic="${l.id}" style="margin:2px">${esc((MUNI.get(l.municipioId) || '') + ' · ' + l.objeto.slice(0, 40))}</button>`).join('')}</div>` : ''}
    <div class="grilla" id="cts">${cs.map(c => { const s = soc(c.sociedadId); const r = rubro(c.rubroId);
        const tot = c.fechaInicio && c.fechaFin ? (new Date(c.fechaFin) - new Date(c.fechaInicio)) / 864e5 : 0;
        const av = tot && c.diasFin !== null ? Math.max(0, Math.min(100, (1 - c.diasFin / tot) * 100)) : 0;
        const col = c.diasFin !== null && c.diasFin <= 30 ? '#dc2626' : c.diasFin !== null && c.diasFin <= 60 ? '#d97706' : '#6366f1';
        return `<div class="tarjeta contrato" data-id="${c.id}"><h4>${esc(c.objeto)}</h4>
            <p>${esc(c.municipioId ? MUNI.get(c.municipioId) : c.organismo)} ${s ? '· ' + esc(s.nombre) : ''} ${c.ocNumero ? '· OC ' + esc(c.ocNumero) : ''}</p>
            <div class="renglon">${r ? `<span class="etq" style="--c:${r.color}">${esc(r.nombre)}</span>` : ''}<span class="etq azul">${plataCorta(c.montoTotal)}</span>
                ${c.redeterminacion ? '<span class="etq ok">Con actualización de precios</span>' : '<span class="etq ojo">Precio fijo</span>'}
                ${c.diasPoliza !== null && c.diasPoliza <= 30 ? `<span class="etq mal">Póliza ${c.diasPoliza < 0 ? 'vencida' : 'vence en ' + c.diasPoliza + ' d'}</span>` : ''}</div>
            <div class="barrita" style="--c:${col}"><i style="width:${av}%;background:${col}"></i></div>
            <div class="linea"><span>${fechaLinda(c.fechaInicio)}</span><b style="color:${col}">${c.diasFin === null ? '' : c.diasFin < 0 ? 'Terminó' : 'Quedan ' + c.diasFin + ' días'}</b><span>${fechaLinda(c.fechaFin)}</span></div></div>`; }).join('')
        || '<div class="vacio" style="grid-column:1/-1"><b>Todavía no hay contratos cargados</b>Cuando una licitación se gana, cargala acá para seguir sus vencimientos.</div>'}</div>`;
    $('#nuevo-ct').onclick = () => panelContrato(null);
    $('#cts').onclick = (e) => { const t = e.target.closest('.tarjeta'); if (t) panelContrato(t.dataset.id); };
    $('#vista').querySelectorAll('[data-lic]').forEach(b => b.onclick = () => panelContrato(null, E.lics.find(l => l.id === b.dataset.lic)));
}

function panelContrato(id, lic) {
    const c = id ? E.datos.contratos.find(x => x.id === id) : {
        objeto: lic ? lic.objeto : '', municipioId: lic ? lic.municipioId : null, sociedadId: lic && lic.sociedades && lic.sociedades[0] || 'r14', licitacionId: lic ? lic.id : null,
        expediente: lic ? lic.expediente : '', montoTotal: lic ? (lic.montoAdjudicado || lic.montoOfertado || '') : '', estado: 'en-ejecucion', redeterminacion: false };
    const f = (k) => esc(c[k] ?? '');
    const p = abrirPanel(`
    <div class="panel-cab"><h2>${id ? 'Contrato' : 'Nuevo contrato'}</h2><button class="cerrar">✕</button></div>
    <div class="panel-cuerpo"><div class="form">
        <label class="c todo">Objeto<input class="campo" id="k-objeto" value="${f('objeto')}"></label>
        <label class="c">Sociedad<select class="campo" id="k-sociedadId">${E.datos.sociedades.map(s => `<option value="${s.id}" ${s.id === c.sociedadId ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
        <label class="c">Municipio<select class="campo" id="k-municipioId"><option value="">— Provincia / Nación —</option>${MUNICIPIOS.map(m => `<option value="${m.id}" ${m.id === c.municipioId ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
        <label class="c">Organismo<input class="campo" id="k-organismo" value="${f('organismo')}"></label>
        <label class="c">Rubro<select class="campo" id="k-rubroId"><option value="">—</option>${E.datos.rubros.map(r => `<option value="${r.id}" ${r.id === c.rubroId ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></label>
        <label class="c">Orden de compra Nº<input class="campo" id="k-ocNumero" value="${f('ocNumero')}"></label>
        <label class="c">Expediente / licitación<input class="campo" id="k-expediente" value="${f('expediente')}"></label>
        <label class="c">Empieza<input class="campo" type="date" id="k-fechaInicio" value="${f('fechaInicio')}"></label>
        <label class="c">Termina<input class="campo" type="date" id="k-fechaFin" value="${f('fechaFin')}"></label>
        <label class="c">Monto total<input class="campo" id="k-montoTotal" value="${f('montoTotal')}" inputmode="numeric"></label>
        <label class="c">Monto por mes<input class="campo" id="k-montoMensual" value="${f('montoMensual')}" inputmode="numeric"></label>
        <label class="c">Póliza: vence<input class="campo" type="date" id="k-polizaVto" value="${f('polizaVto')}"></label>
        <label class="c">Póliza: detalle<input class="campo" id="k-polizaDetalle" value="${f('polizaDetalle')}" placeholder="Aseguradora y Nº"></label>
        <label class="c todo" style="display:flex;gap:8px;align-items:center;font-size:13.5px;color:var(--texto)"><input type="checkbox" id="k-redeterminacion" ${c.redeterminacion ? 'checked' : ''} style="width:17px;height:17px"> Permite pedir actualización de precios</label>
        <label class="c">Cómo se actualiza<input class="campo" id="k-redetDetalle" value="${f('redetDetalle')}" placeholder="Ej.: Ley 13.981, variación mayor al 5 %"></label>
        <label class="c">Último pedido<input class="campo" type="date" id="k-redetUltima" value="${f('redetUltima')}"></label>
        <label class="c">Prórroga<input class="campo" id="k-prorroga" value="${f('prorroga')}" placeholder="Ej.: hasta 100 % por única vez"></label>
        <label class="c">Estado<select class="campo" id="k-estado">${[['en-ejecucion', 'En ejecución'], ['terminado', 'Terminado'], ['rescindido', 'Rescindido']].map(([k, n]) => `<option value="${k}" ${k === c.estado ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="c todo">Notas<textarea class="campo" id="k-notas">${f('notas')}</textarea></label>
    </div></div>
    <div class="panel-pie">${id ? '<button class="btn peligro" id="k-borrar">Borrar</button>' : ''}<button class="btn" id="k-guardar">Guardar</button></div>`);
    $('#k-guardar', p).onclick = async () => {
        const b = { id: id || undefined, licitacionId: c.licitacionId || null };
        p.querySelectorAll('[id^="k-"]').forEach(el => { const k = el.id.slice(2); if (k === 'guardar' || k === 'borrar') return; b[k] = el.type === 'checkbox' ? el.checked : el.value; });
        for (const k of ['montoTotal', 'montoMensual']) b[k] = String(b[k]).replace(/[^\d]/g, '') || null;
        const r = await hacer(() => api('/gestion/contratos', b), 'Contrato guardado'); if (r) cerrarPanel();
    };
    const br = $('#k-borrar', p); if (br) br.onclick = async () => { if (confirm('¿Borrar este contrato?')) { await hacer(() => api('/gestion/contratos/' + id, null, 'DELETE'), 'Borrado'); cerrarPanel(); } };
}

// ============================================================
// CALENDARIO: todo lo que tiene fecha, en un mes
// ============================================================
const TIPOS_CAL = [
    ['seguimos', 'Aperturas que seguimos', '#059669'],
    ['apertura', 'Otras aperturas del radar', '#6366f1'],
    ['pliego', 'Compra de pliego', '#d97706'],
    ['alta', 'Vencen altas y certificados', '#dc2626'],
    ['contrato', 'Contratos y pólizas', '#1d4ed8']
];
const colorCal = (t) => TIPOS_CAL.find(x => x[0] === t)[2];

function eventosCalendario() {
    const d = E.datos, ev = [];
    const lugar = (o) => o.municipioId ? MUNI.get(o.municipioId) : (o.jurisdiccion || o.organismo || '');
    for (const o of d.oportunidades) {
        if (o.estado === 'descartada') continue;
        const sigue = o.estado === 'interesa' || o.estado === 'en-carrera';
        if (o.fechaApertura) ev.push({ f: o.fechaApertura, tipo: sigue ? 'seguimos' : 'apertura', hora: o.horaApertura, texto: o.objeto, sub: [lugar(o), o.presupuesto ? plataCorta(o.presupuesto) : ''].filter(Boolean).join(' · '), op: o.id, peso: o.puntaje });
        if (o.fechaPliego && sigue) ev.push({ f: o.fechaPliego, tipo: 'pliego', texto: 'Último día para comprar el pliego', sub: o.objeto, op: o.id, peso: 100 });
    }
    for (const l of E.lics) {
        if (!l.fechaApertura || d.oportunidades.some(o => o.licitacionId === l.id)) continue;
        ev.push({ f: String(l.fechaApertura).slice(0, 10), tipo: 'seguimos', texto: l.objeto || l.titulo || l.nombre || 'Licitación cargada en el mapa', sub: MUNI.get(l.municipioId) || '', url: l.municipioId ? '/?municipio=' + l.municipioId : '/#tabla', peso: 100 });
    }
    for (const i of d.inscripciones) {
        if (i.estado !== 'inscripto' || !i.fechaVto || i.sinVto) continue;
        const s = soc(i.sociedadId);
        ev.push({ f: i.fechaVto, tipo: 'alta', texto: 'Vence el alta de ' + (s ? s.nombre : 'una sociedad'), sub: MUNI.get(i.municipioId) || '', url: '/?municipio=' + i.municipioId, peso: 90 });
    }
    for (const s of d.sociedades) if (s.mipymeVto) ev.push({ f: s.mipymeVto, tipo: 'alta', texto: 'Vence el certificado MiPyME', sub: s.nombre, vista: 'sociedades', peso: 90 });
    for (const c of d.contratos) {
        const n = c.titulo || c.objeto || c.organismo || 'Contrato';
        if (c.fechaFin) ev.push({ f: c.fechaFin, tipo: 'contrato', texto: 'Termina el contrato', sub: n, contrato: c.id, peso: 95 });
        if (c.polizaVto) ev.push({ f: c.polizaVto, tipo: 'contrato', texto: 'Vence la póliza', sub: n, contrato: c.id, peso: 95 });
    }
    const orden = TIPOS_CAL.map(t => t[0]);
    return ev.sort((a, b) => a.f.localeCompare(b.f) || orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || (b.peso || 0) - (a.peso || 0));
}

function vistaCalendario() {
    const hoy = E.datos.hoy;
    const C = E.cal || (E.cal = { mes: hoy.slice(0, 7), dia: hoy, ver: Object.fromEntries(TIPOS_CAL.map(t => [t[0], true])) });
    const todos = eventosCalendario();
    const ev = todos.filter(e => C.ver[e.tipo]);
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
    const diaLargo = new Date(C.dia + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const proximo = ev.find(e => e.f > C.dia);
    const item = (e, i) => `<button class="cal-item" data-i="${i}" style="--c:${colorCal(e.tipo)}"><i></i><div><b>${esc(e.texto)}</b>${e.sub ? `<small>${esc(e.sub)}</small>` : ''}</div>${e.hora ? `<em>${esc(String(e.hora).slice(0, 5))}</em>` : ''}</button>`;

    $('#vista').innerHTML = `
    <div class="cabecera"><div><h1>Calendario</h1>
        <p class="sub">Todo lo que tiene fecha en un solo lugar: aperturas, compra de pliegos, vencimientos de altas, contratos y pólizas.</p></div>
        <div class="cal-nav"><button class="btn fantasma chico" data-mes="-1" aria-label="Mes anterior">‹</button><b>${esc(nombreMes)}</b><button class="btn fantasma chico" data-mes="1" aria-label="Mes siguiente">›</button><button class="btn suave chico" data-mes="0">Hoy</button></div>
    </div>
    <div class="filtros" id="cal-tipos">${TIPOS_CAL.map(([k, n, c]) => { const cant = todos.filter(e => e.tipo === k && e.f.slice(0, 7) === C.mes).length; return `<button class="chip ${C.ver[k] ? 'on' : ''}" data-k="${k}" style="--c:${c}"><i></i>${n} <span class="cal-cant">${cant}</span></button>`; }).join('')}</div>
    <div class="cal">
        <div class="cal-mes">
            <div class="cal-semana">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => `<span>${d}</span>`).join('')}</div>
            <div class="cal-grilla" style="--filas:${filas}">${celdas.map(d => {
                const f = iso(d), es = porDia.get(f) || [];
                return `<button class="cal-dia ${d.getUTCMonth() !== m - 1 ? 'fuera' : ''} ${f === hoy ? 'hoy' : ''} ${f === C.dia ? 'elegido' : ''} ${f < hoy ? 'pasado' : ''}" data-f="${f}" aria-label="${d.getUTCDate()}, ${es.length} fechas">
                    <span class="cal-num">${d.getUTCDate()}</span>
                    ${es.slice(0, 3).map(e => `<span class="cal-ev" style="--c:${colorCal(e.tipo)}">${esc(e.texto)}</span>`).join('')}
                    ${es.length > 3 ? `<span class="cal-mas">+${es.length - 3} más</span>` : ''}
                    ${es.length ? `<span class="cal-puntos">${[...new Set(es.map(e => e.tipo))].map(t => `<i style="--c:${colorCal(t)}"></i>`).join('')}</span>` : ''}
                </button>`; }).join('')}</div>
        </div>
        <aside class="cal-agenda">
            <h3>${esc(diaLargo)}${C.dia === hoy ? ' · hoy' : ''}</h3>
            <p class="sub">${delDia.length ? delDia.length + (delDia.length === 1 ? ' fecha' : ' fechas') : 'Nada este día'} · ${delMes.length} en el mes</p>
            <div class="cal-lista">${delDia.map(item).join('') || (proximo ? `<div class="cal-vacio">Lo próximo es el <button class="cal-ir" data-f="${proximo.f}">${fechaLinda(proximo.f)}</button></div>` : '<div class="cal-vacio">No hay nada más adelante.</div>')}</div>
        </aside>
    </div>`;

    $('.cal-nav').onclick = (e) => {
        const b = e.target.closest('[data-mes]'); if (!b) return;
        const paso = Number(b.dataset.mes);
        if (!paso) { C.mes = hoy.slice(0, 7); C.dia = hoy; }
        else { const d = new Date(Date.UTC(a, m - 1 + paso, 1)); C.mes = iso(d).slice(0, 7); C.dia = C.mes === hoy.slice(0, 7) ? hoy : iso(d); }
        vistaCalendario();
    };
    $('#cal-tipos').onclick = (e) => { const b = e.target.closest('.chip'); if (b) { C.ver[b.dataset.k] = !C.ver[b.dataset.k]; vistaCalendario(); } };
    const irA = (f) => { C.dia = f; C.mes = f.slice(0, 7); vistaCalendario(); };
    $('.cal-grilla').onclick = (e) => { const b = e.target.closest('.cal-dia'); if (b) irA(b.dataset.f); };
    $('.cal-lista').onclick = (e) => {
        const ir = e.target.closest('.cal-ir'); if (ir) return irA(ir.dataset.f);
        const b = e.target.closest('.cal-item'); if (!b) return;
        const x = delDia[Number(b.dataset.i)];
        if (x.op) panelOp(x.op); else if (x.contrato) panelContrato(x.contrato);
        else if (x.vista) location.hash = x.vista; else if (x.url) location.href = x.url;
    };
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
        const ins = inscripciones.filter(i => i.sociedadId === s.id && i.estado === 'inscripto');
        const venc = ins.filter(i => i.fechaVto && !i.sinVto && dias(i.fechaVto) < 0).length;
        return `<div class="tarjeta" style="cursor:default"><h4><span class="punto" style="--c:${s.color}"></span> ${esc(s.razonSocial || s.nombre)}</h4>
            <div class="renglon"><span class="etq gris">CUIT ${esc(s.cuit || '—')}</span><span class="etq gris">${esc(s.condicionIva || 'IVA sin dato')}</span>
                ${s.mipymeVto ? `<span class="etq ${dias(s.mipymeVto) < 60 ? 'ojo' : 'ok'}">MiPyME hasta ${fechaLinda(s.mipymeVto)}</span>` : '<span class="etq ojo">Sin certificado MiPyME</span>'}
                <span class="etq ${ins.length ? 'azul' : 'mal'}">${ins.length} alta${ins.length === 1 ? '' : 's'} de proveedor</span>${venc ? `<span class="etq mal">${venc} vencida${venc > 1 ? 's' : ''}</span>` : ''}</div>
            <p>${esc(s.domicilio)}</p>
            ${s.notas ? `<div class="aviso">${esc(s.notas)}</div>` : ''}
            <div><b style="font-size:12px;color:var(--tenue);text-transform:uppercase;letter-spacing:.06em">Actividades inscriptas (${s.actividades.length})</b>
            ${s.actividades.map(a => `<div class="act"><code>${esc(a.codigo)}</code><span>${esc(a.descripcion)}${a.principal ? ' <span class="etq azul">Principal</span>' : ''}</span><span class="etq gris">${a.origen === 'iibb' ? 'Ing. Brutos' : 'ARCA'}</span></div>`).join('') || '<p style="margin-top:6px">No hay ninguna constancia fiscal cargada.</p>'}</div>
            <details><summary style="cursor:pointer;font-weight:600;font-size:12.5px;color:var(--primario2)">Objeto social</summary><p style="margin-top:6px">${esc(s.objetoSocial)}</p></details></div>`; }).join('')}</div>`;
    $('.matriz tbody').onclick = (e) => { const tr = e.target.closest('tr'); if (tr) panelRubro(tr.dataset.rubro); };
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
