// Barra única del sistema comercial. Se carga igual en el mapa (/) y en Gestión (/gestion):
// el orden de las solapas es el recorrido de una licitación, del aviso al contrato.
(function () {
    const enGestion = /^\/gestion/.test(location.pathname);
    // El orden es el de una licitación: qué podemos vender, el aviso, el alta, el pliego, el precio, la apertura y el contrato.
    const PASOS = [
        ['sociedades', 'Sociedades', '/gestion#sociedades', 'Qué puede vender cada sociedad'],
        ['radar', 'Radar', '/gestion#radar', 'Avisos de licitaciones encontrados'],
        ['mapa', 'Mapa', '/#mapa', 'Altas de proveedor por municipio, en el mapa'],
        ['tabla', 'Altas', '/#tabla', 'Tabla de altas de proveedor'],
        ['pliegos', 'Pliegos', '/gestion#pliegos', 'Qué pide cada pliego'],
        ['cotizaciones', 'Cotizaciones', '/gestion#cotizaciones', 'Armado del precio'],
        ['competencia', 'Competencia', '/#competencia', 'Quién se presentó y a qué precio'],
        ['contratos', 'Contratos', '/gestion#contratos', 'Lo ganado y sus vencimientos']
    ];
    // Miradas generales, sirven en cualquier etapa
    const VISTAS = [
        ['calendario', 'Calendario', '/gestion#calendario', 'Aperturas y vencimientos por fecha'],
        ['tablero', 'Tablero', '/#tablero', 'Números generales'],
        ['historial', 'Historial', '/#historial', 'Quién cambió qué']
    ];
    const DE_GESTION = ['sociedades', 'radar', 'pliegos', 'cotizaciones', 'contratos', 'calendario'];
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const enlace = ([id, n, h, t]) => `<a data-paso="${id}" href="${h}" title="${t}">${n}${id === 'radar' ? ' <span class="cuenta" id="cuenta-radar"></span>' : id === 'contratos' ? ' <span class="cuenta alerta" id="cuenta-contratos"></span>' : ''}</a>`;

    const barra = document.createElement('header');
    barra.className = 'bu';
    barra.innerHTML = `
        <a class="bu-marca" href="/gestion#radar"><img src="/img/logo-realcatorce.png" alt="">
            <div><b>Comercial · Real de Catorce</b><small>Del aviso al contrato</small></div></a>
        <nav class="bu-nav" id="nav">
            ${PASOS.map((p, i) => (i ? '<span class="bu-flecha">›</span>' : '') + enlace(p)).join('')}
            <span class="bu-sep"></span>
            ${VISTAS.map(enlace).join('')}
        </nav>
        <div class="bu-der"><button type="button" class="bu-perfil" id="perfil" aria-haspopup="true" title="Cambiar de persona"></button><div class="bu-menu" id="bu-menu-perfil"></div></div>`;
    document.body.insertBefore(barra, document.body.firstChild);
    document.body.classList.add('con-barra');

    function actual() {
        const h = location.hash.slice(1);
        if (enGestion) return DE_GESTION.includes(h) ? h : 'radar';
        return ['tabla', 'tablero', 'competencia', 'historial'].includes(h) ? h : 'mapa';
    }
    function marcar() {
        const a = actual();
        barra.querySelectorAll('[data-paso]').forEach(e => e.classList.toggle('activa', e.dataset.paso === a));
        // Si la barra no entra entera se desliza: que la solapa actual quede a la vista
        const act = barra.querySelector('.bu-nav > a.activa');
        const nav = barra.querySelector('.bu-nav');
        if (act && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = act.offsetLeft - nav.offsetLeft - 40;
    }
    window.addEventListener('hashchange', marcar);
    marcar();

    function cerrarMenus() { if (menuPerfil) menuPerfil.classList.remove('abierto'); }

    // Perfil: el mismo en las dos pantallas
    const pill = document.getElementById('perfil'), menuPerfil = document.getElementById('bu-menu-perfil');
    const leer = () => { try { return JSON.parse(localStorage.getItem('mapa_comercial_perfil')) || null; } catch (e) { return null; } };
    function refrescar() {
        const p = leer();
        pill.innerHTML = p ? `<i>${esc(p.nombre.trim().charAt(0).toUpperCase())}</i><span>${esc(p.nombre)}</span>` : 'Elegir quién sos';
        pill.classList.toggle('falta', !p);
    }
    window.barraRefrescar = refrescar;
    refrescar();
    pill.onclick = async (e) => {
        e.stopPropagation();
        const abrir = !menuPerfil.classList.contains('abierto');
        cerrarMenus();
        if (typeof window.abrirSelectorPerfil === 'function') return window.abrirSelectorPerfil();
        if (abrir) {
            menuPerfil.classList.add('abierto');
            const yo = leer();
            const titulo = '<div class="bu-menu-titulo">¿Quién sos?</div>';
            menuPerfil.innerHTML = titulo + '<button disabled>Cargando…</button>';
            try {
                const d = await fetch('/api/estado').then(r => r.json());
                menuPerfil.innerHTML = titulo + ((d.perfiles || []).map(p => `<button data-id="${esc(p.id)}" data-n="${esc(p.nombre)}" class="${yo && String(yo.id) === String(p.id) ? 'activa' : ''}">${esc(p.nombre)}</button>`).join('') || '<button disabled>No hay perfiles cargados</button>');
            } catch (err) { menuPerfil.innerHTML = titulo + '<button disabled>No se pudo leer la lista</button>'; }
        }
    };
    menuPerfil.onclick = (e) => {
        const b = e.target.closest('button[data-id]'); if (!b) return;
        localStorage.setItem('mapa_comercial_perfil', JSON.stringify({ id: b.dataset.id, nombre: b.dataset.n }));
        cerrarMenus(); refrescar();
    };
    document.addEventListener('click', cerrarMenus);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarMenus(); });
    window.addEventListener('hashchange', cerrarMenus);
})();
