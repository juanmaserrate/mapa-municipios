// ============================================================
// Vista de Competencia
// ============================================================
// Contra quién se pelea cada licitación, a qué precio, y cómo nos fue.
// Los datos salen de las actas de apertura cargadas en cada licitación.

// Todo lo que pasó en un municipio: qué ofertamos y quién más se presentó.
// Los nombres se agrupan igual que en el servidor: sin mayúsculas, acentos,
// puntos ni espacios ("TUX S.A" = "TUX SA"), mostrando el nombre como fue cargado.
function claveEmpresa(nombre) {
    return String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
}
function historiaDeMunicipio(lista, municipioId) {
    const fechaDe = (l) => l.fechaApertura || '';
    const ofertas = lista
        .filter(l => l.municipioId === municipioId)
        .sort((a, b) => fechaDe(b).localeCompare(fechaDe(a)));

    const porNombre = {};
    ofertas.forEach(l => (l.competidores || []).forEach(c => {
        const clave = claveEmpresa(c.nombre);
        if (!clave) return;
        // Las ofertas vienen de la más nueva a la más vieja: la primera es la última
        const p = porNombre[clave] || (porNombre[clave] = {
            nombre: String(c.nombre).trim(), veces: 0, gano: 0, ultimaVez: fechaDe(l),
            ultimoObjeto: l.objeto, ultimoMonto: null, menores: 0, comparadas: 0
        });
        p.veces++;
        if (c.resultado === 'gano') p.gano++;
        if (c.montoOfertado !== null && c.montoOfertado !== undefined) {
            if (p.ultimoMonto === null) p.ultimoMonto = Number(c.montoOfertado);
            // Quien cotizó solo algunas zonas o renglones no es comparable
            const completa = ['', 'todas', 'todos'].includes(String(c.zonas || '').trim().toLowerCase());
            if (completa && l.montoOfertado > 0) {
                p.comparadas++;
                if (Number(c.montoOfertado) < l.montoOfertado) p.menores++;
            }
        }
    }));

    const proveedores = Object.values(porNombre)
        .sort((a, b) => b.veces - a.veces || b.gano - a.gano || a.nombre.localeCompare(b.nombre, 'es'));
    return { ofertas, proveedores };
}

const competencia = {
    datos: null,
    cargando: false,
    municipioId: null,
    orden: { campo: 'veces', dir: 'desc' },

    async cargar() {
        if (!modoServidor) { this.render(); return; }
        this.cargando = true;
        this.render();
        try {
            [this.datos] = await Promise.all([api.competencia(), licitaciones.cargar()]);
        } catch (e) {
            this.datos = null;
            toast('No se pudo cargar la competencia: ' + e.message, 'error');
        } finally {
            this.cargando = false;
            this.render();
        }
    },

    ordenar(filas) {
        const { campo, dir } = this.orden;
        const signo = dir === 'asc' ? 1 : -1;
        return filas.slice().sort((a, b) => {
            let va = a[campo], vb = b[campo];
            const aVacio = va === null || va === undefined || va === '';
            const bVacio = vb === null || vb === undefined || vb === '';
            if (aVacio && bVacio) return 0;
            if (aVacio) return 1;
            if (bVacio) return -1;
            if (typeof va === 'number') return (va - vb) * signo;
            return String(va).localeCompare(String(vb), 'es') * signo;
        });
    },

    render() {
        const cont = document.getElementById('competenciaContenido');
        if (!cont) return;

        if (!modoServidor) {
            cont.innerHTML = '<div class="empty-state">La competencia necesita el servidor.</div>';
            return;
        }
        if (this.cargando) {
            cont.innerHTML = '<div class="empty-state">Cargando...</div>';
            return;
        }
        if (!this.datos) {
            cont.innerHTML = '<div class="empty-state">No se pudo cargar.</div>';
            return;
        }

        const d = this.datos;
        const historia = this.bloqueHistoria();
        if (!d.competidores.length) {
            cont.innerHTML = historia + `
                <div class="empty-state">
                    Todavía no hay competidores cargados.<br><br>
                    Se cargan dentro de cada licitación, en el bloque <strong>Competidores</strong>:
                    quién se presentó y cuánto ofertó. Esos datos están en las actas de apertura.
                </div>`;
            document.getElementById('competenciaResumen').textContent = '—';
            this.conectarMunicipio(cont);
            return;
        }

        document.getElementById('competenciaResumen').textContent =
            `${d.resumen.distintos} ${d.resumen.distintos === 1 ? 'competidor' : 'competidores'} distintos`;

        const faltan = d.resumen.licitacionesTotales - d.resumen.licitacionesConDatos;

        cont.innerHTML = [
            historia,
            faltan > 0 ? `
                <div class="tb-nota" style="margin-bottom:18px">
                    Los números salen de <strong>${d.resumen.licitacionesConDatos}</strong>
                    ${d.resumen.licitacionesConDatos === 1 ? 'licitación' : 'licitaciones'} con el acta cargada.
                    Faltan <strong>${faltan}</strong> sin competidores: mientras no se carguen, el panorama queda incompleto.
                </div>` : '',
            this.bloqueCompetidores(d),
            this.bloqueCaraACara(d),
            this.bloqueMunicipios(d)
        ].join('');

        this.conectarMunicipio(cont);
        cont.querySelectorAll('th[data-col]').forEach(th => {
            th.addEventListener('click', () => {
                const col = th.dataset.col;
                if (this.orden.campo === col) this.orden.dir = this.orden.dir === 'asc' ? 'desc' : 'asc';
                else this.orden = { campo: col, dir: col === 'nombre' ? 'asc' : 'desc' };
                this.render();
            });
        });
    },

    // ---------- Un municipio: proveedores y ofertas históricas ----------

    municipiosConHistoria() {
        const cuantas = {};
        licitaciones.lista.forEach(l => { cuantas[l.municipioId] = (cuantas[l.municipioId] || 0) + 1; });
        return Object.keys(cuantas)
            .map(id => ({ id: Number(id), nombre: (MUNICIPIOS_POR_ID[id] || {}).nombre || '?', cantidad: cuantas[id] }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    },

    conectarMunicipio(cont) {
        const sel = cont.querySelector('#compMunicipio');
        if (sel) sel.addEventListener('change', () => {
            this.municipioId = Number(sel.value);
            this.render();
        });
    },

    // Se llama desde el panel del mapa
    verMunicipio(id) {
        this.municipioId = id;
        mostrarVista('competencia');
    },

    bloqueHistoria() {
        const munis = this.municipiosConHistoria();
        if (this.municipioId && !munis.some(m => m.id === this.municipioId)) {
            const m = MUNICIPIOS_POR_ID[this.municipioId];
            if (m) munis.unshift({ id: m.id, nombre: m.nombre, cantidad: 0 });
        }
        if (!munis.length) return '';
        if (!this.municipioId) {
            this.municipioId = munis.reduce((a, b) => b.cantidad > a.cantidad ? b : a).id;
        }

        const { ofertas, proveedores } = historiaDeMunicipio(licitaciones.lista, this.municipioId);
        const monto = (n) => n === null || n === undefined ? '—' : formatMonto(Number(n));
        const empresas = (l) => l.sociedades
            .map(sid => (state.clientes.find(c => c.id === sid) || {}).nombre)
            .filter(Boolean).join(' + ') || '—';

        return `
            <section class="tb-seccion">
                <div class="comp-elegir">
                    <h3 class="tb-titulo">Proveedores y ofertas de un municipio</h3>
                    <select id="compMunicipio" aria-label="Municipio">
                        ${munis.map(m => `<option value="${m.id}" ${m.id === this.municipioId ? 'selected' : ''}>${escapeHtml(m.nombre)} (${m.cantidad})</option>`).join('')}
                    </select>
                </div>

                <h4 class="comp-subtitulo">Quiénes se presentan</h4>
                ${proveedores.length ? `
                <div class="tabla-scroll">
                <table class="tabla-datos comp-tabla">
                    <thead><tr>
                        <th>Empresa</th><th>Se presentó</th><th>Ganó</th><th>Más barata que nosotros</th>
                        <th>Última oferta</th><th>Última vez</th><th>En qué</th>
                    </tr></thead>
                    <tbody>
                        ${proveedores.map(p => `
                            <tr>
                                <td class="col-municipio">${escapeHtml(p.nombre)}</td>
                                <td class="col-dias">${p.veces}</td>
                                <td class="col-dias">${p.gano || '—'}</td>
                                <td class="col-dias">${p.comparadas ? `${p.menores} de ${p.comparadas}` : '—'}</td>
                                <td class="col-monto">${monto(p.ultimoMonto)}</td>
                                <td class="col-fecha">${p.ultimaVez ? fechaLegible(p.ultimaVez) : '—'}</td>
                                <td class="comp-texto">${escapeHtml(p.ultimoObjeto)}</td>
                            </tr>`).join('')}
                    </tbody>
                </table>
                </div>` : '<div class="comp-vacio">Todavía no hay competidores cargados en este municipio.</div>'}

                <h4 class="comp-subtitulo">Ofertas históricas</h4>
                ${ofertas.length ? `
                <div class="tabla-scroll">
                <table class="tabla-datos comp-tabla">
                    <thead><tr>
                        <th>Apertura</th><th>Número</th><th>Objeto</th><th>Empresa</th><th>Presupuesto oficial</th>
                        <th>Ofertamos</th><th>Nos adjudicaron</th><th>Resultado</th><th>Competidores</th>
                    </tr></thead>
                    <tbody>
                        ${ofertas.map(l => `
                            <tr title="${escapeHtml(l.notas)}">
                                <td class="col-fecha">${l.fechaApertura ? fechaLegible(l.fechaApertura) : '—'}</td>
                                <td>${escapeHtml(l.expediente) || '—'}</td>
                                <td class="col-municipio comp-texto">${escapeHtml(l.objeto)}</td>
                                <td>${escapeHtml(empresas(l))}</td>
                                <td class="col-monto">${monto(l.montoPresupuesto)}</td>
                                <td class="col-monto">${monto(l.montoOfertado)}</td>
                                <td class="col-monto">${monto(l.montoAdjudicado)}</td>
                                <td><span class="lic-estado ${l.estadoProceso}">${escapeHtml(textoEstadoLic(l.estadoProceso))}</span></td>
                                <td class="col-dias">${l.competidores.length || '—'}</td>
                            </tr>`).join('')}
                    </tbody>
                </table>
                </div>` : '<div class="comp-vacio">Sin licitaciones cargadas en este municipio.</div>'}
            </section>`;
    },

    // ---------- Quiénes son ----------
    bloqueCompetidores(d) {
        const filas = this.ordenar(d.competidores);
        const flecha = (c) => this.orden.campo === c ? (this.orden.dir === 'asc' ? ' ▲' : ' ▼') : '';

        return `
            <section class="tb-seccion">
                <h3 class="tb-titulo">Quiénes se presentan</h3>
                <div class="tabla-scroll">
                <table class="tabla-datos comp-tabla">
                    <thead><tr>
                        <th data-col="nombre">Empresa${flecha('nombre')}</th>
                        <th data-col="veces">Se presentó${flecha('veces')}</th>
                        <th data-col="gano">Ganó${flecha('gano')}</th>
                        <th data-col="municipios">Municipios${flecha('municipios')}</th>
                        <th data-col="promedio">Oferta promedio${flecha('promedio')}</th>
                        <th data-col="desvio">Contra nosotros${flecha('desvio')}</th>
                        <th data-col="garantias">Garantía que presenta${flecha('garantias')}</th>
                        <th data-col="zonas">Zonas o renglones${flecha('zonas')}</th>
                        <th data-col="ultimaVez">Última vez${flecha('ultimaVez')}</th>
                    </tr></thead>
                    <tbody>
                        ${filas.map(c => `
                            <tr>
                                <td class="col-municipio" title="${escapeHtml(c.donde)}">${escapeHtml(c.nombre)}</td>
                                <td class="col-dias">${c.veces}</td>
                                <td class="col-dias">${c.gano ? `<span class="tb-tasa floja">${c.gano}</span>` : '—'}</td>
                                <td class="col-dias">${c.municipios}</td>
                                <td class="col-monto">${c.promedio ? formatMonto(c.promedio) : '—'}</td>
                                <td class="col-dias">${this.celdaDesvio(c.desvio)}</td>
                                <td>${c.garantias ? escapeHtml(c.garantias) : '—'}${c.garantiaPromedio ? `<br><small>${formatMonto(c.garantiaPromedio)} en promedio</small>` : ''}</td>
                                <td>${c.zonas ? escapeHtml(c.zonas) : '—'}</td>
                                <td class="col-fecha">${c.ultimaVez ? fechaLegible(c.ultimaVez) : '—'}</td>
                            </tr>`).join('')}
                    </tbody>
                </table>
                </div>
                <div class="comp-ayuda">
                    <strong>Contra nosotros</strong>: cuánto más caro o más barato ofertó esa empresa
                    comparado con lo que ofertamos en la misma licitación. No cuenta a quien
                    cotizó solo algunas zonas o renglones.
                    En verde los que ofertan por encima nuestro, en rojo los que entran por debajo.
                    Pasá el mouse sobre el nombre para ver en qué municipios aparece.
                </div>
            </section>`;
    },

    celdaDesvio(d) {
        if (d === null || d === undefined) return '—';
        const signo = d > 0 ? '+' : '';
        // Si oferta por encima nuestro nos conviene (verde); por debajo, nos aprieta (rojo)
        const clase = d > 0 ? 'buena' : 'floja';
        return `<span class="tb-tasa ${clase}">${signo}${d}%</span>`;
    },

    // ---------- Cómo nos fue contra cada uno ----------
    bloqueCaraACara(d) {
        const filas = d.caraACara.filter(c => c.ganamos || c.perdimos || c.compartidas);
        if (!filas.length) return '';

        return `
            <section class="tb-seccion">
                <h3 class="tb-titulo">Cómo nos fue contra cada uno</h3>
                <div class="comp-duelos">
                    ${filas.map(c => {
                        const resueltas = c.ganamos + c.perdimos;
                        const pct = resueltas ? Math.round((c.ganamos / resueltas) * 100) : 0;
                        return `
                            <div class="comp-duelo">
                                <div class="comp-duelo-top">
                                    <strong>${escapeHtml(c.nombre)}</strong>
                                    <span class="comp-marcador">
                                        <span class="comp-gane">${c.ganamos}</span> —
                                        <span class="comp-perdi">${c.perdimos}</span>
                                    </span>
                                </div>
                                <div class="comp-barra">
                                    <div class="comp-barra-gane" style="width:${pct}%"></div>
                                </div>
                                <div class="comp-duelo-pie">
                                    ganamos ${c.ganamos} de ${resueltas}
                                    ${c.compartidas ? ` · ${c.compartidas} compartida${c.compartidas > 1 ? 's' : ''} (ganamos los dos, por zonas o renglones)` : ''}
                                    ${c.sinResolver ? ` · ${c.sinResolver} sin resolver` : ''}
                                </div>
                            </div>`;
                    }).join('')}
                </div>
            </section>`;
    },

    // ---------- Dónde se pelea más ----------
    bloqueMunicipios(d) {
        if (!d.porMunicipio.length) return '';
        return `
            <section class="tb-seccion">
                <h3 class="tb-titulo">Dónde hay más competencia</h3>
                <div class="tabla-scroll">
                <table class="tabla-datos comp-tabla">
                    <thead><tr>
                        <th>Municipio</th><th>Licitaciones</th><th>Empresas distintas</th><th>Promedio por licitación</th>
                    </tr></thead>
                    <tbody>
                        ${d.porMunicipio.map(m => `
                            <tr>
                                <td class="col-municipio">${escapeHtml(m.municipio)}</td>
                                <td class="col-dias">${m.licitaciones}</td>
                                <td class="col-dias">${m.competidores}</td>
                                <td class="col-dias">${m.promedioPorLicitacion ?? '—'}</td>
                            </tr>`).join('')}
                    </tbody>
                </table>
                </div>
            </section>`;
    },

    // ---------- Excel ----------
    exportarExcel() {
        if (!this.datos || (!this.datos.competidores.length && !licitaciones.lista.length)) {
            toast('Todavía no hay nada cargado', 'warning');
            return;
        }
        const d = this.datos;
        const campo = (v) => {
            if (v === null || v === undefined) return '';
            const s = String(v);
            return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const num = (n) => (n === null || n === undefined) ? '' : String(n).replace('.', ',');

        const L = [];
        L.push('COMPETIDORES;Se presento;Gano;Municipios;Oferta promedio;Minima;Maxima;% contra nosotros;Ultima vez;Donde;Garantia;Garantia promedio;Zonas o renglones');
        this.ordenar(d.competidores).forEach(c => {
            L.push([campo(c.nombre), c.veces, c.gano, c.municipios, num(c.promedio),
                    num(c.minimo), num(c.maximo), num(c.desvio),
                    campo(c.ultimaVez ? fechaLegible(c.ultimaVez) : ''), campo(c.donde),
                    campo(c.garantias), num(c.garantiaPromedio), campo(c.zonas)].join(';'));
        });
        L.push('');

        if (d.caraACara.length) {
            L.push('CARA A CARA;Ganamos;Perdimos;Compartidas;Sin resolver');
            d.caraACara.forEach(c => L.push([campo(c.nombre), c.ganamos, c.perdimos, c.compartidas || 0, c.sinResolver].join(';')));
            L.push('');
        }

        L.push('POR MUNICIPIO;Licitaciones;Empresas distintas;Promedio por licitacion');
        d.porMunicipio.forEach(m => L.push([campo(m.municipio), m.licitaciones, m.competidores, num(m.promedioPorLicitacion)].join(';')));

        // Todos los municipios, para poder filtrarlos en Excel
        const munis = this.municipiosConHistoria();
        L.push('');
        L.push('PROVEEDORES POR MUNICIPIO;Empresa;Se presento;Gano;Ultima oferta;Ultima vez;En que');
        munis.forEach(m => historiaDeMunicipio(licitaciones.lista, m.id).proveedores.forEach(p =>
            L.push([campo(m.nombre), campo(p.nombre), p.veces, p.gano, num(p.ultimoMonto),
                    campo(p.ultimaVez ? fechaLegible(p.ultimaVez) : ''), campo(p.ultimoObjeto)].join(';'))));
        L.push('');
        L.push('OFERTAS HISTORICAS;Apertura;Numero;Objeto;Presupuesto oficial;Ofertamos;Nos adjudicaron;Resultado;Competidores');
        munis.forEach(m => historiaDeMunicipio(licitaciones.lista, m.id).ofertas.forEach(l =>
            L.push([campo(m.nombre), campo(l.fechaApertura ? fechaLegible(l.fechaApertura) : ''), campo(l.expediente),
                    campo(l.objeto), num(l.montoPresupuesto), num(l.montoOfertado), num(l.montoAdjudicado),
                    campo(textoEstadoLic(l.estadoProceso)), l.competidores.length].join(';'))));

        const blob = new Blob(['﻿' + L.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `competencia-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast('Competencia descargada', 'success');
    }
};
