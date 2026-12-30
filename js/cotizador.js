// ============================================================
// La cuenta de la cotización: una sola para el navegador y el servidor
// ============================================================
// Es la misma que usa Comercial en sus planillas:
//   costo al contado = costo con IVA / (1 + tasa mensual × plazo de pago del proveedor / 30)
//   precio sugerido  = costo al contado / (1 − gastos − utilidad − impuestos) llevado al plazo de cobro
// Los porcentajes se calculan sobre el precio de venta.
//
// Impuestos: Ingresos Brutos, impuesto al cheque y "otros" van por separado y los carga
// la persona (las alícuotas las define la contadora). Ninguno tiene un valor "verdadero" acá.
// El IVA es aparte: si se carga, se estima cuánto hay que ingresar suponiendo la misma
// alícuota en las compras y en la venta.
(function (raiz) {
    const leer = (typeof module !== 'undefined' && module.exports)
        ? require('./numeros').leerNumero
        : raiz.leerNumero;

    // Vacío vale 0; lo que no se entiende queda como error (nunca se convierte en 0 en silencio)
    function n(v, errores, nombre) {
        const x = leer(v);
        if (x === null) return 0;
        if (Number.isNaN(x)) { errores.push(`${nombre}: no entiendo "${String(v).trim()}"`); return 0; }
        if (x < 0) { errores.push(`${nombre} no puede ser negativo`); return 0; }
        return x;
    }

    function calcularCotizacion(renglones, p) {
        p = p || {};
        const errores = [];
        const tasa = n(p.tasaMensual, errores, 'Costo del dinero') / 100;
        const gastos = n(p.gastos, errores, 'Gastos generales');
        const utilidad = n(p.utilidad, errores, 'Utilidad');
        const iibb = n(p.iibb, errores, 'Ingresos Brutos');
        const cheque = n(p.cheque, errores, 'Impuesto al cheque');
        const otros = n(p.impuestos, errores, 'Otros impuestos');
        const iva = n(p.iva, errores, 'IVA');
        const cobro = n(p.diasCobro, errores, 'Días hasta cobrar');
        const impuestos = iibb + cheque + otros;
        const cargas = (gastos + utilidad + impuestos) / 100;
        if (cargas >= 0.95) errores.push('Gastos, utilidad e impuestos suman 95 % o más: no queda precio posible');
        const espera = 1 + tasa * cobro / 30;

        let total = 0, costo = 0;
        const filas = (renglones || []).map((r, i) => {
            const fila = 'Renglón ' + (i + 1);
            const cant = n(r.cantidad, errores, fila + ', cantidad');
            const cu = n(r.costo, errores, fila + ', costo');
            const diasPago = n(r.diasPago, errores, fila + ', días de pago');
            const contado = cu / (1 + tasa * diasPago / 30);
            const sugerido = cargas < 0.95 ? (contado / (1 - cargas)) * espera : 0;
            const escrito = leer(r.precio);
            let precio = Math.round(sugerido);
            if (escrito !== null) precio = n(r.precio, errores, fila + ', precio');
            total += precio * cant; costo += contado * cant;
            return { contado, sugerido, precio, precioFinal: precio, sub: precio * cant, manual: escrito !== null };
        });

        // Qué queda de verdad: al total se le sacan el costo, los gastos, los impuestos y lo que cuesta esperar el cobro
        const montoGastos = total * gastos / 100;
        const montoIibb = total * iibb / 100, montoCheque = total * cheque / 100, montoOtros = total * otros / 100;
        const financiero = total - total / espera;
        const ivaAIngresar = iva ? Math.max(0, total - costo) * (iva / 100) / (1 + iva / 100) : 0;
        const utilidadNeta = total - costo - montoGastos - montoIibb - montoCheque - montoOtros - financiero - ivaAIngresar;

        // Garantía de mantenimiento de oferta
        const oficial = n(p.presupuestoOficial, errores, 'Presupuesto oficial');
        const gPct = n(p.garantiaPct, errores, 'Garantía de oferta');
        const gBase = p.garantiaBase === 'presupuesto' ? 'presupuesto' : 'oferta';
        const gSobre = gBase === 'presupuesto' ? oficial : total;
        const garantia = { pct: gPct, base: gBase, sobre: gSobre, monto: gPct && gSobre ? gSobre * gPct / 100 : 0,
            forma: String(p.garantiaForma || ''), faltaBase: !!gPct && gBase === 'presupuesto' && !oficial };

        return {
            filas, total, costo, errores,
            margenBruto: total - costo, margenPct: total ? (total - costo) / total * 100 : 0,
            montoGastos, montoIibb, montoCheque, montoOtros, financiero, ivaAIngresar, iva,
            impuestosPct: impuestos, sinImpuestos: !impuestos,
            utilidadNeta, utilidadNetaPct: total ? utilidadNeta / total * 100 : 0,
            oficial, sobreOficialPct: oficial && total ? (total / oficial - 1) * 100 : null,
            garantia
        };
    }

    const api = { calcularCotizacion };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.calcularCotizacion = calcularCotizacion;
})(typeof window !== 'undefined' ? window : globalThis);
