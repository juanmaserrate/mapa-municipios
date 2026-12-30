// ============================================================
// Lector de números argentino: uno solo para todo el sistema
// ============================================================
// Lo usan el mapa, Gestión y el servidor (mismo archivo), así "45.000"
// vale lo mismo en la cotización, el contrato, el aviso y la licitación.
//
//   45.000          -> 45000        (punto de miles)
//   7.800,50        -> 7800.5       (coma decimal)
//   615.405.729,25  -> 615405729.25
//   7800.5          -> 7800.5       (un punto que no arma miles es decimal)
//   1,234,567.89    -> 1234567.89   (formato de planilla en inglés)
//
// leerNumero(txt) devuelve:
//   null  si está vacío
//   NaN   si no se entiende (nunca se convierte en 0 ni se adivina)
//   el número en cualquier otro caso (puede ser negativo)
(function (raiz) {
    function leerNumero(txt) {
        if (txt === null || txt === undefined) return null;
        if (typeof txt === 'number') return Number.isFinite(txt) ? txt : NaN;
        let s = String(txt).trim().replace(/\u00a0/g, ' ');
        if (s === '') return null;
        // Se aceptan el signo pesos, espacios y el "-" o ".-" con que se cierran los importes
        s = s.replace(/\$/g, '').replace(/\s+/g, '').replace(/\.?-$/, '');
        let signo = 1;
        if (s.startsWith('-')) { signo = -1; s = s.slice(1); }
        if (s === '' || !/^[\d.,]+$/.test(s) || !/\d/.test(s)) return NaN;

        const puntos = (s.match(/\./g) || []).length;
        const comas = (s.match(/,/g) || []).length;
        const MILES_PUNTO = /^\d{1,3}(\.\d{3})+$/;
        const MILES_COMA = /^\d{1,3}(,\d{3})+$/;
        let limpio;

        if (puntos && comas) {
            // El separador que aparece último es el decimal
            if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
                const [ent, dec, ...resto] = s.split(',');
                if (resto.length || !(MILES_PUNTO.test(ent) || /^\d+$/.test(ent)) || !/^\d*$/.test(dec)) return NaN;
                limpio = ent.replace(/\./g, '') + '.' + dec;
            } else {
                const [ent, dec, ...resto] = s.split('.');
                if (resto.length || !MILES_COMA.test(ent) || !/^\d*$/.test(dec)) return NaN;
                limpio = ent.replace(/,/g, '') + '.' + dec;
            }
        } else if (comas) {
            if (comas === 1) limpio = s.replace(',', '.');            // 7800,5
            else if (MILES_COMA.test(s)) limpio = s.replace(/,/g, ''); // 1,234,567
            else return NaN;
        } else if (puntos) {
            if (MILES_PUNTO.test(s) && !/^0\./.test(s)) limpio = s.replace(/\./g, ''); // 45.000
            else if (puntos === 1) limpio = s;                                         // 7800.5 · 0.25
            else return NaN;
        } else {
            limpio = s;
        }
        if (limpio.endsWith('.')) limpio = limpio.slice(0, -1);
        if (limpio.startsWith('.')) limpio = '0' + limpio;
        const n = Number(limpio);
        return Number.isFinite(n) ? signo * n : NaN;
    }

    // Para importes y cantidades: no pueden ser negativos.
    // Devuelve { valor, error }: valor null si está vacío; error con texto para mostrar.
    function leerImporte(txt, nombre) {
        const n = leerNumero(txt);
        const que = nombre || 'El importe';
        if (n === null) return { valor: null, error: null };
        if (Number.isNaN(n)) return { valor: null, error: `${que}: no entiendo "${String(txt).trim()}". Escribilo como 45.000 o 7.800,50.` };
        if (n < 0) return { valor: null, error: `${que} no puede ser negativo.` };
        return { valor: n, error: null };
    }

    // Cómo se muestra un número ya leído dentro de un campo
    function escribirNumero(n, decimales) {
        if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '';
        return Number(n).toLocaleString('es-AR', { maximumFractionDigits: decimales === undefined ? 2 : decimales });
    }

    const api = { leerNumero, leerImporte, escribirNumero };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else { raiz.leerNumero = leerNumero; raiz.leerImporte = leerImporte; raiz.escribirNumero = escribirNumero; }
})(typeof window !== 'undefined' ? window : globalThis);
