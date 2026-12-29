// Barra única del sistema comercial. Se carga igual en el mapa (/) y en Gestión (/gestion):
// el orden de las solapas es el recorrido de una licitación, del aviso al contrato.
(function () {
    const enGestion = /^\/gestion/.test(location.pathname);
    const PASOS = [
        ['radar', 'Radar', '/gestion#radar', 'Avisos de licitaciones encontrados'],
        ['mapa', 'Mapa y altas', '/#mapa', 'Altas de proveedor por municipio'],
        ['pliegos', 'Pliegos', '/gestion#pliegos', ''],
        ['cotizaciones', 'Cotizaciones', '/gestion#cotizaciones', ''],
        ['contratos', 'Contratos', '/gestion#contratos', '']
    ];
    const MAS = [
        ['tabla', 'Tabla de altas', '/#tabla'], ['tablero', 'Tablero', '/#tablero'],
        ['competencia', 'Competencia', '/#competencia'], ['historial', 'Historial', '/#historial'],
        ['sociedades', 'Sociedades y rubros', '/gestion#sociedades']
    ];
    const DE_GESTION = ['radar', 'pliegos', 'cotizaciones', 'contratos', 'sociedades'];
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    const barra = document.createElement('header');
    barra.className = 'bu';
    barra.innerHTML = `
        <a class="bu-marca" href="/gestion#radar"><img src="/img/logo-realcatorce.png" alt="">
            <div><b>Comercial · Real de Catorce</b><small>Del aviso al contrato</small></div></a>
        <nav class="bu-nav" id="nav">
            ${PASOS.map(([id, n, h, t], i) => `${i ? '<span class="bu-flecha">›</span>' : ''}<a data-paso="${id}" href="${h}" title="${t}">${n}${id === 'radar' ? ' <span class="cuenta" id="cuenta-radar"></span>' : id === 'contratos' ? ' <span class="cuenta alerta" id="cuenta-contratos"></span>' : ''}</a>`).join('')}
            <span class="bu-sep"></span>
            <div class="bu-mas" id="bu-mas"><button type="button">Más ▾</button>
                <div class="bu-menu" id="bu-menu-mas">${MAS.map(([id, n, h]) => `<a data-paso="${id}" href="${h}">${n}</a>`).join('')}</div></div>
        </nav>
        <div class="bu-der"><button type="button" class="bu-perfil" id="perfil"></button><div class="bu-menu" id="bu-menu-perfil"></div></div>`;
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
        document.getElementById('bu-mas').classList.toggle('activa', MAS.some(m => m[0] === a));
    }
    window.addEventListener('hashchange', marcar);
    marcar();

    // Menú "Más": se ubica debajo del botón aunque la barra esté desplazada
    const mas = document.getElementById('bu-mas'), menuMas = document.getElementById('bu-menu-mas');
    mas.querySelector('button').onclick = (e) => {
        e.stopPropagation();
        const r = mas.getBoundingClientRect();
        menuMas.style.left = Math.min(r.left, window.innerWidth - 210) + 'px';
        menuMas.classList.toggle('abierto');
        menuPerfil.classList.remove('abierto');
    };

    // Perfil: el mismo en las dos pantallas
    const pill = document.getElementById('perfil'), menuPerfil = document.getElementById('bu-menu-perfil');
    const leer = () => { try { return JSON.parse(localStorage.getItem('mapa_comercial_perfil')) || null; } catch (e) { return null; } };
    function refrescar() {
        const p = leer();
        pill.textContent = p ? p.nombre : 'Elegir quién sos';
        pill.classList.toggle('falta', !p);
    }
    window.barraRefrescar = refrescar;
    refrescar();
    pill.onclick = async (e) => {
        e.stopPropagation();
        menuMas.classList.remove('abierto');
        if (typeof window.abrirSelectorPerfil === 'function') return window.abrirSelectorPerfil();
        if (menuPerfil.classList.toggle('abierto')) {
            menuPerfil.innerHTML = '<button disabled>Cargando…</button>';
            try {
                const d = await fetch('/api/estado').then(r => r.json());
                menuPerfil.innerHTML = (d.perfiles || []).map(p => `<button data-id="${esc(p.id)}" data-n="${esc(p.nombre)}">${esc(p.nombre)}</button>`).join('') || '<button disabled>No hay perfiles cargados</button>';
            } catch (err) { menuPerfil.innerHTML = '<button disabled>No se pudo leer la lista</button>'; }
        }
    };
    menuPerfil.onclick = (e) => {
        const b = e.target.closest('button[data-id]'); if (!b) return;
        localStorage.setItem('mapa_comercial_perfil', JSON.stringify({ id: b.dataset.id, nombre: b.dataset.n }));
        menuPerfil.classList.remove('abierto'); refrescar();
    };
    document.addEventListener('click', () => { menuMas.classList.remove('abierto'); menuPerfil.classList.remove('abierto'); });
})();
