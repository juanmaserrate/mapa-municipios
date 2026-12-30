// ============================================================
// Historial de cambios
// ============================================================
// Quién cargó o cambió qué, y cuándo. Lo ve cualquier perfil: no hay
// nada escondido. También se puede bajar a Excel como la tabla.

const historial = {
    filas: [],
    cargando: false,
    filtroQuien: '',
    filtroAccion: '',
    filtroTipo: '',
    error: null,

    async cargar() {
        if (!modoServidor) {
            this.filas = [];
            this.render();
            return;
        }
        this.cargando = true;
        this.render();
        this.error = null;
        try {
            this.filas = await api.historial(500);
        } catch (e) {
            // Un error no es "no hay cambios": se muestra como error, con el motivo
            this.filas = [];
            this.error = e.message;
            toast('No se pudo leer el historial: ' + e.message, 'error');
        } finally {
            this.cargando = false;
            this.render();
        }
    },

    filtradas() {
        return this.filas.filter(f => {
            if (this.filtroQuien && f.quien !== this.filtroQuien) return false;
            if (this.filtroAccion && this.grupoAccion(f.accion) !== this.filtroAccion) return false;
            if (this.filtroTipo && f.entidad !== this.filtroTipo) return false;
            return true;
        });
    },

    // Todas las acciones, en castellano
    textoAccion(a) {
        return ({ guardar: 'Guardó', crear: 'Cargó', editar: 'Cambió', borrar: 'Eliminó', importar: 'Subió datos',
            unir: 'Unió', vaciar: 'Vació' })[a] || 'Cambió';
    },
    grupoAccion(a) {
        return a === 'borrar' || a === 'vaciar' ? 'borrar' : a === 'importar' ? 'importar' : 'guardar';
    },

    TIPOS: { inscripcion: 'alta de proveedor', licitacion: 'licitación', contrato: 'contrato', cotizacion: 'cotización',
        pliego: 'pliego', oportunidad: 'aviso del radar', sociedad: 'sociedad', registro: 'registro de proveedores', mapa: 'mapa' },
    // "la inscripción", "el contrato"…
    conArticulo(entidad) {
        const n = this.TIPOS[entidad] || 'registro';
        return (['inscripcion', 'licitacion', 'cotizacion', 'sociedad'].includes(entidad) ? 'la ' : 'el ') + n;
    },
    ESTADOS: { 'en-ejecucion': 'En ejecución', 'por-iniciar': 'Por iniciar', terminado: 'Terminado', rescindido: 'Rescindido',
        borrador: 'Borrador', presentada: 'Presentada', ganada: 'Ganada', perdida: 'Perdida', oportunidad: 'Oportunidad',
        'en-preparacion': 'En preparación', 'en-evaluacion': 'En evaluación', desierta: 'Desierta', desistida: 'Desistida',
        'a-clasificar': 'A clasificar', nueva: 'Nueva', interesa: 'Interesa', descartada: 'Descartada', 'en-carrera': 'En carrera',
        vigente: 'Vigente', 'en-tramite': 'En trámite', 'sin-alta': 'Sin alta' },
    estadoEnCastellano(e) {
        if (['inscripto', 'no-inscripto'].includes(e)) return textoEstado(e);
        return this.ESTADOS[e] || textoEstado(e);
    },

    // Qué cambió en concreto, en castellano
    resumenCambio(f) {
        if (f.accion === 'importar') {
            const n = f.despues && f.despues.subidas;
            return n ? `${n} inscripciones subidas desde un navegador` : 'Datos subidos desde un navegador';
        }
        const corto = (t) => { t = String(t || ''); return t.slice(0, 70) + (t.length > 70 ? '…' : ''); };
        if (f.accion === 'borrar') {
            const a = f.antes || {};
            const que = a.objeto || a.titulo || '';
            const art = this.conArticulo(f.entidad);
            return `Se eliminó ${art}` + (que ? ': ' + corto(que) : '');
        }
        if (f.accion === 'vaciar') return 'Se vaciaron los datos de prueba';
        if (f.accion === 'unir') {
            return 'Aviso repetido unido a otro del mismo proceso' + (f.antes && f.antes.objeto ? ': ' + corto(f.antes.objeto) : '');
        }
        if (!f.despues) return '';

        const partes = [];
        const d = f.despues;
        if (f.entidad !== 'inscripcion') {
            const que = d.objeto || d.titulo || d.razonSocial || '';
            partes.push(this.conArticulo(f.entidad).replace(/^./, c => c.toUpperCase()) + (que ? ': ' + corto(que) : ''));
            if (d.registro) partes.push(({ pba: 'Registro de Proveedores PBA', sicopro: 'SICOPRO (Nación)', bac: 'BAC (CABA)' })[d.registro] || d.registro);
        }
        const estado = d.estadoProceso || d.estadoReal || d.estado;
        const estadoAntes = f.antes && (f.antes.estadoProceso || f.antes.estado_proceso || f.antes.estadoReal || f.antes.estado);
        if (estado && estadoAntes && estadoAntes !== estado) partes.push(this.estadoEnCastellano(estadoAntes) + ' → ' + this.estadoEnCastellano(estado));
        else if (estado) partes.push(this.estadoEnCastellano(estado));
        if (d.desde === 'radar') partes.push('desde el radar');
        if (d.desde === 'cotizacion') partes.push('por la cotización');
        if (d.total) partes.push(formatMonto(Number(d.total)));
        if (d.montoTotal) partes.push(formatMonto(Number(d.montoTotal)));
        if (d.fechaVto) partes.push('vence ' + fechaLegible(d.fechaVto));
        else if (d.sinVto) partes.push('sin vencimiento');
        if (d.monto !== null && d.monto !== undefined && d.monto !== '') partes.push(formatMonto(Number(d.monto)));
        if (d.notas && f.entidad === 'inscripcion') partes.push('«' + String(d.notas).slice(0, 60) + (String(d.notas).length > 60 ? '…' : '') + '»');
        return partes.join(' · ');
    },

    fechaHora(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${d.getFullYear()} ${hh}:${mi}`;
    },

    render() {
        const cont = document.getElementById('historialContenido');
        if (!cont) return;

        if (!modoServidor) {
            cont.innerHTML = '<div class="empty-state">El historial necesita el servidor. Estás trabajando solo en este navegador.</div>';
            document.getElementById('historialResumen').textContent = '—';
            return;
        }

        if (this.cargando) {
            cont.innerHTML = '<div class="empty-state">Cargando el historial...</div>';
            return;
        }

        if (this.error) {
            document.getElementById('historialResumen').textContent = 'No se pudo leer';
            cont.innerHTML = `<div class="empty-state hist-error"><strong>No se pudo leer el historial.</strong><br>${escapeHtml(this.error)}<br><button class="btn-secondary" id="histReintentar">Volver a intentar</button></div>`;
            document.getElementById('histReintentar').addEventListener('click', () => this.cargar());
            return;
        }

        this.renderFiltros();

        const filas = this.filtradas();
        document.getElementById('historialResumen').textContent =
            `${filas.length} ${filas.length === 1 ? 'cambio' : 'cambios'}`;

        if (!filas.length) {
            cont.innerHTML = this.filas.length
                ? '<div class="empty-state">Ningún cambio coincide con esos filtros.</div>'
                : '<div class="empty-state">Todavía no hay cambios registrados.</div>';
            return;
        }

        // Agrupadas por día, que es como se lee de verdad
        const porDia = {};
        filas.forEach(f => {
            const dia = String(f.fecha).slice(0, 10);
            (porDia[dia] = porDia[dia] || []).push(f);
        });

        cont.innerHTML = Object.keys(porDia).sort().reverse().map(dia => `
            <div class="hist-dia">
                <div class="hist-dia-titulo">${fechaLegible(dia)}</div>
                ${porDia[dia].map(f => `
                    <div class="hist-item ${this.grupoAccion(f.accion)}">
                        <span class="hist-inicial">${escapeHtml((f.quien || '?').trim().charAt(0).toUpperCase())}</span>
                        <div class="hist-cuerpo">
                            <div class="hist-linea">
                                <strong>${escapeHtml(f.quien)}</strong>
                                <span class="hist-accion">${escapeHtml(this.textoAccion(f.accion))}</span>
                                ${f.municipio ? `<span class="hist-donde">${escapeHtml(f.municipio)}${f.sociedad ? ' · ' + escapeHtml(f.sociedad) : ''}</span>` : ''}
                            </div>
                            ${this.resumenCambio(f) ? `<div class="hist-detalle">${escapeHtml(this.resumenCambio(f))}</div>` : ''}
                        </div>
                        <span class="hist-hora">${this.fechaHora(f.fecha).slice(-5)}</span>
                    </div>
                `).join('')}
            </div>
        `).join('');
    },

    renderFiltros() {
        const cont = document.getElementById('historialFiltros');
        if (!cont || cont.dataset.armado === String(this.filas.length)) return;
        cont.dataset.armado = String(this.filas.length);

        const quienes = [...new Set(this.filas.map(f => f.quien))].sort();
        cont.innerHTML = `
            <select id="histQuien">
                <option value="">Todos los perfiles</option>
                ${quienes.map(q => `<option value="${escapeHtml(q)}" ${this.filtroQuien === q ? 'selected' : ''}>${escapeHtml(q)}</option>`).join('')}
            </select>
            <select id="histAccion">
                <option value="">Todo tipo de cambio</option>
                <option value="guardar" ${this.filtroAccion === 'guardar' ? 'selected' : ''}>Solo cargas y cambios</option>
                <option value="borrar" ${this.filtroAccion === 'borrar' ? 'selected' : ''}>Solo eliminados</option>
                <option value="importar" ${this.filtroAccion === 'importar' ? 'selected' : ''}>Solo subidas de datos</option>
            </select>
            <select id="histTipo">
                <option value="">Todo</option>
                ${[...new Set(this.filas.map(f => f.entidad))].filter(Boolean).sort().map(t => `<option value="${escapeHtml(t)}" ${this.filtroTipo === t ? 'selected' : ''}>${escapeHtml((this.TIPOS[t] || t).replace(/^./, c => c.toUpperCase()))}</option>`).join('')}
            </select>
        `;
        document.getElementById('histTipo').addEventListener('change', (e) => {
            this.filtroTipo = e.target.value;
            this.render();
        });
        document.getElementById('histQuien').addEventListener('change', (e) => {
            this.filtroQuien = e.target.value;
            this.render();
        });
        document.getElementById('histAccion').addEventListener('change', (e) => {
            this.filtroAccion = e.target.value;
            this.render();
        });
    },

    exportarExcel() {
        const filas = this.filtradas();
        if (!filas.length) { toast('No hay movimientos para exportar', 'warning'); return; }

        const campo = (v) => {
            if (v === null || v === undefined) return '';
            const s = String(v);
            return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };

        const lineas = ['Fecha y hora;Quién;Qué hizo;Tipo;Municipio;Sociedad;Detalle'];
        filas.forEach(f => {
            lineas.push([
                campo(this.fechaHora(f.fecha)),
                campo(f.quien),
                campo(this.textoAccion(f.accion)),
                campo(this.TIPOS[f.entidad] || f.entidad || ''),
                campo(f.municipio || ''),
                campo(f.sociedad || ''),
                campo(this.resumenCambio(f))
            ].join(';'));
        });

        const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `historial-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast(`${filas.length} movimientos descargados`, 'success');
    }
};
