// ============================================================
// Fechas clave de una licitación, según la jurisdicción
// ============================================================
// Mismo archivo para el servidor y el navegador. Cada fecha sale con la
// regla que se usó, para que se pueda controlar contra el pliego, y se
// puede pisar a mano (la corrección manual siempre gana).
//
// Reglas cargadas (ver conocimiento del área, verificado 29-dic-2026):
//   Provincia de Buenos Aires · Ley 13.981, Decreto 2147/2026 (rige desde enero 2027)
//   Nación · Decretos 1023/2001 y 1030/2016
//   Municipios: no se calcula nada; mandan el pliego y las ordenanzas locales.
//   Provincia con Decreto 59/19 (llamados anteriores a enero 2027): tampoco se
//   calcula, porque esos plazos no están verificados: se cargan a mano.
//
// Días hábiles = lunes a viernes, sin los feriados nacionales de la lista.
// No incluye feriados locales, puentes ni asuetos: por eso todo es corregible.
(function (raiz) {
    // Feriados nacionales (Ley 27.399, con los traslados de la ley). Sin puentes turísticos.
    const FERIADOS = [
        '2026-01-01', '2026-02-16', '2026-02-17', '2026-03-24', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-25',
        '2026-06-15', '2026-06-20', '2026-07-09', '2026-08-17', '2026-10-12', '2026-11-23', '2026-12-08', '2026-12-25',
        '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-24', '2027-03-26', '2027-04-02', '2027-05-01', '2027-05-25',
        '2027-06-20', '2027-06-21', '2027-07-09', '2027-08-16', '2027-10-11', '2027-11-20', '2027-12-08', '2027-12-25',
        '2028-01-01', '2028-02-28', '2028-02-29', '2028-03-24', '2028-04-02', '2028-04-14', '2028-05-01', '2028-05-25',
        '2028-06-17', '2028-06-20', '2028-07-09', '2028-08-21', '2028-10-16', '2028-11-20', '2028-12-08', '2028-12-25'
    ];
    const ES_FERIADO = new Set(FERIADOS);

    const aFecha = (iso) => new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
    const aIso = (d) => d.toISOString().slice(0, 10);
    const valida = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '').slice(0, 10)) && !isNaN(aFecha(iso));

    function esHabil(iso) {
        const d = aFecha(iso).getUTCDay();
        return d !== 0 && d !== 6 && !ES_FERIADO.has(String(iso).slice(0, 10));
    }
    function sumarCorridos(iso, n) {
        const d = aFecha(iso); d.setUTCDate(d.getUTCDate() + n); return aIso(d);
    }
    // Cuenta n días hábiles hacia adelante (n > 0) o hacia atrás (n < 0). El día de partida no se cuenta.
    function sumarHabiles(iso, n) {
        let f = String(iso).slice(0, 10), faltan = Math.abs(n);
        const paso = n < 0 ? -1 : 1;
        while (faltan > 0) { f = sumarCorridos(f, paso); if (esHabil(f)) faltan--; }
        return f;
    }

    const JURISDICCIONES = [
        ['municipio', 'Municipio'], ['provincia', 'Provincia de Buenos Aires'], ['nacion', 'Nación'], ['caba', 'Ciudad de Buenos Aires']
    ];
    const REGIMENES = [
        ['', 'Sin definir'],
        ['pba-2147', 'Provincia · Decreto 2147/2026'],
        ['pba-59', 'Provincia · Decreto 59/19 (anterior)'],
        ['nacion-1030', 'Nación · Decreto 1030/2016'],
        ['municipal', 'Municipal · manda el pliego']
    ];
    const PRIMER_DIA_2147 = '2027-01-04'; // primer día hábil de enero de 2027

    // Qué régimen proponer si nadie lo eligió. En Provincia depende de cuándo se hizo el llamado:
    // con fecha de publicación se usa esa; si no, la de apertura (y hay que confirmarlo en el pliego).
    function regimenSugerido(jurisdiccion, fechaPublicacion, fechaApertura) {
        if (jurisdiccion === 'nacion') return 'nacion-1030';
        if (jurisdiccion === 'municipio') return 'municipal';
        if (jurisdiccion === 'provincia') {
            const ref = valida(fechaPublicacion) ? fechaPublicacion : fechaApertura;
            if (!valida(ref)) return '';
            return String(ref).slice(0, 10) >= PRIMER_DIA_2147 ? 'pba-2147' : 'pba-59';
        }
        return '';
    }

    // La lista fija de fechas que se siguen en cada licitación
    const DEFINICION = [
        ['consultas', 'Consultas al pliego hasta'],
        ['impugnacionPliego', 'Impugnar el pliego hasta'],
        ['avisoNoRenovar', 'Avisar que no se renueva la oferta hasta'],
        ['vencimientoOferta', 'Vence el mantenimiento de la oferta'],
        ['impugnacionPreadjudicacion', 'Impugnar la preadjudicación hasta'],
        ['garantiaCumplimiento', 'Presentar la garantía de cumplimiento hasta'],
        ['topeOrdenCompra', 'Tope para recibir la orden de compra'],
        ['cobroEstimado', 'Cobro estimado']
    ];
    // Fechas que siempre se cargan a mano y que disparan las calculadas
    const HITOS = [
        ['notificacionPreadjudicacion', 'Nos notificaron la preadjudicación el'],
        ['notificacionAdjudicacion', 'Nos notificaron la adjudicación el'],
        ['ordenCompra', 'Recibimos la orden de compra el'],
        ['factura', 'Presentamos la factura el']
    ];

    // l = { jurisdiccion, regimen, fechaApertura, fechaPublicacion, fechasClave: { manual: {id: iso}, hitos: {id: iso} } }
    // Devuelve [{ id, nombre, fecha, regla, manual, falta }]
    function calcularFechasClave(l) {
        const fc = l.fechasClave || {};
        const manual = fc.manual || {}, hitos = fc.hitos || {};
        const ap = valida(l.fechaApertura) ? String(l.fechaApertura).slice(0, 10) : null;
        const regimen = l.regimen || regimenSugerido(l.jurisdiccion, l.fechaPublicacion, l.fechaApertura);
        const h = (k) => (valida(hitos[k]) ? hitos[k] : null);
        const calc = {};
        const SIN_LOCALES = ' Días hábiles sin feriados locales.';

        if (regimen === 'pba-2147') {
            calc.consultas = { falta: 'Según el pliego: cargala a mano.' };
            if (ap) {
                calc.impugnacionPliego = { fecha: sumarHabiles(ap, -1), regla: 'Provincia: hasta el día hábil anterior a la apertura (arts. 49 y 150).' + SIN_LOCALES };
                const vto = sumarHabiles(ap, 30);
                calc.vencimientoOferta = { fecha: vto, regla: 'Provincia: 30 días hábiles desde la apertura; se renueva sola por igual plazo (art. 135).' + SIN_LOCALES };
                // Si el vencimiento se corrigió a mano, el aviso se cuenta desde esa fecha
                calc.avisoNoRenovar = { fecha: sumarHabiles(valida(manual.vencimientoOferta) ? manual.vencimientoOferta : vto, -10), regla: 'Provincia: avisar 10 días hábiles antes del vencimiento de la oferta (art. 135).' + SIN_LOCALES };
            }
            calc.impugnacionPreadjudicacion = h('notificacionPreadjudicacion')
                ? { fecha: sumarHabiles(h('notificacionPreadjudicacion'), 3), regla: 'Provincia: 3 días hábiles desde la notificación por PBAC, sin garantía de impugnación (arts. 143 y 165).' + SIN_LOCALES }
                : { falta: 'Cargá cuándo notificaron la preadjudicación.' };
            if (h('notificacionAdjudicacion')) {
                calc.garantiaCumplimiento = { fecha: sumarHabiles(h('notificacionAdjudicacion'), 7), regla: 'Provincia: mínimo 10 %, dentro de los 7 días hábiles de notificada la adjudicación; si no, la revocan (arts. 143 y 144).' + SIN_LOCALES };
                calc.topeOrdenCompra = { fecha: sumarCorridos(h('notificacionAdjudicacion'), 60), regla: 'Provincia: hasta 60 días corridos desde la adjudicación (máximo 90) (art. 176).' };
            } else {
                calc.garantiaCumplimiento = { falta: 'Cargá cuándo notificaron la adjudicación.' };
                calc.topeOrdenCompra = { falta: 'Cargá cuándo notificaron la adjudicación.' };
            }
            calc.cobroEstimado = h('factura')
                ? { fecha: sumarHabiles(h('factura'), 30), regla: 'Provincia: 30 días desde la factura (art. 186), contados como hábiles porque el decreto cuenta así salvo que diga "corridos".' + SIN_LOCALES }
                : { falta: 'Cargá la fecha de la factura.' };
        } else if (regimen === 'nacion-1030') {
            if (ap) {
                calc.consultas = { fecha: sumarHabiles(ap, -3), regla: 'Nación: hasta 3 días antes de la apertura (contados como hábiles: confirmar en el pliego).' + SIN_LOCALES };
                const vto = sumarCorridos(ap, 60);
                calc.vencimientoOferta = { fecha: vto, regla: 'Nación: 60 días corridos desde la apertura; se renueva sola.' };
                calc.avisoNoRenovar = { fecha: sumarCorridos(valida(manual.vencimientoOferta) ? manual.vencimientoOferta : vto, -10), regla: 'Nación: avisar 10 días corridos antes del vencimiento de la oferta.' };
            }
            calc.impugnacionPliego = { falta: 'Confirmar en el pliego y cargar a mano.' };
            calc.impugnacionPreadjudicacion = h('notificacionPreadjudicacion')
                ? { fecha: sumarHabiles(h('notificacionPreadjudicacion'), 3), regla: 'Nación: 3 días desde que comunican el dictamen, con garantía de impugnación del 3 % (contados como hábiles: confirmar en el pliego).' + SIN_LOCALES }
                : { falta: 'Cargá cuándo comunicaron el dictamen de evaluación.' };
            calc.topeOrdenCompra = h('notificacionAdjudicacion')
                ? { fecha: sumarHabiles(h('notificacionAdjudicacion'), 10), regla: 'Nación: orden de compra dentro de los 10 días de notificada la adjudicación (contados como hábiles: confirmar en el pliego).' + SIN_LOCALES }
                : { falta: 'Cargá cuándo notificaron la adjudicación.' };
            calc.garantiaCumplimiento = h('ordenCompra')
                ? { fecha: sumarHabiles(h('ordenCompra'), 5), regla: 'Nación: 10 %, dentro de los 5 días de recibida la orden de compra (contados como hábiles: confirmar en el pliego).' + SIN_LOCALES }
                : { falta: 'Cargá cuándo llegó la orden de compra.' };
            calc.cobroEstimado = h('factura')
                ? { fecha: sumarCorridos(h('factura'), 30), regla: 'Nación: 30 días corridos desde la factura.' }
                : { falta: 'Cargá la fecha de la factura.' };
        }

        const porque = regimen === 'municipal' ? 'En municipios manda el pliego: leela ahí y cargala a mano.'
            : regimen === 'pba-59' ? 'Llamado con el Decreto 59/19: los plazos no se calculan, cargalos según el pliego.'
            : !regimen ? 'Falta definir la jurisdicción y el régimen.'
            : !ap ? 'Falta la fecha de apertura.' : 'Cargala a mano.';

        return DEFINICION.map(([id, nombre]) => {
            if (valida(manual[id])) {
                const c = calc[id] && calc[id].fecha;
                return { id, nombre, fecha: String(manual[id]).slice(0, 10), manual: true,
                    regla: 'Cargada a mano.' + (c && c !== manual[id] ? ' El cálculo daba el ' + c.split('-').reverse().join('/') + '.' : '') };
            }
            const c = calc[id] || {};
            return c.fecha ? { id, nombre, fecha: c.fecha, regla: c.regla, manual: false }
                : { id, nombre, fecha: null, regla: '', manual: false, falta: c.falta || porque };
        });
    }

    const api = { calcularFechasClave, regimenSugerido, sumarHabiles, sumarCorridos, esHabil, FERIADOS, JURISDICCIONES, REGIMENES, DEFINICION, HITOS };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.FechasClave = api;
})(typeof window !== 'undefined' ? window : globalThis);
