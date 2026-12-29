// Lector de "Contrataciones vigentes" de la Provincia de Buenos Aires
// (Consejos Escolares, hospitales y otros organismos). Página pública, sin usuario.
// No usa IA: la página es una tabla y se lee columna por columna.

const BASE = 'https://sistemas.gba.gob.ar/consulta/contrataciones/contrataciones.php';
const UA = 'Mozilla/5.0 (compatible; radar-licitaciones)';
const pausa = (ms) => new Promise(r => setTimeout(r, ms));

async function bajar(url, opciones) {
    const r = await fetch(url, { ...opciones, headers: { 'User-Agent': UA, ...(opciones && opciones.headers) } });
    if (!r.ok) throw new Error('La página de la Provincia respondió ' + r.status);
    return new TextDecoder('latin1').decode(await r.arrayBuffer());
}

const limpio = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
    .replace(/\s+/g, ' ').trim();

const TIPOS = { directa: 'Contratación Directa', privada: 'Licitación Privada', publica: 'Licitación Pública', 'pública': 'Licitación Pública' };

function fechaIso(t) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t || '');
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// Devuelve una fila por contratación vigente, con lo que trae la lista
function leerLista(html) {
    const filas = [];
    const re = /<tr class="(?:Impares|Pares)Link" onClick="javascript:editar\(([^)]*)\);">([\s\S]*?)<\/tr>/g;
    let m;
    while ((m = re.exec(html))) {
        const args = [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]);
        const c = [...m[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => limpio(x[1]));
        if (args.length < 7 || c.length < 12) continue;
        // La página arrastra registros viejos con la fecha mal cargada (año 2103): se saltean
        const anio = +((fechaIso(c[11]) || '').slice(0, 4));
        if (anio && anio > new Date().getFullYear() + 2) continue;
        const organismo = c[0];
        const ce = /Consejo Escolar\s+(.+)$/i.exec(organismo);
        filas.push({
            args,
            organismo,
            jurisdiccion: ce ? ce[1] : organismo,
            numero: `${c[6]}/${c[7]}`,
            tipo: TIPOS[c[8].toLowerCase()] || c[8],
            objeto: c[9].replace(/\.\.\.$/, '').trim(),
            fechaApertura: fechaIso(c[11]),
            horaApertura: (/(\d{2}:\d{2})/.exec(c[11]) || [])[1] || '',
            clave: 'pba|' + args.join('-')
        });
    }
    return filas;
}

// La ficha trae el objeto completo, el presupuesto oficial y el valor del pliego
async function completar(fila) {
    const [mrio_id, tcompra, caract, nroexp, anioexp, alcance, nrocuerpo] = fila.args;
    const cuerpo = new URLSearchParams({ accion: 'editar', mrio_id, tcompra, caract, nroexp, anioexp, alcance, nrocuerpo });
    const html = await bajar(BASE, { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const t = limpio(html);
    const entre = (a, b) => { const m = new RegExp(a + '\\s*(.*?)\\s*' + b).exec(t); return m ? m[1].trim() : ''; };
    const objeto = entre('Objeto', 'Presupuesto Oficial');
    const presupuesto = parseFloat(entre('Presupuesto Oficial', 'Lugar de Consulta'));
    const valor = parseFloat(entre('Valor Pliego', 'Lugar de Presentaci'));
    const region = entre('Regi.n de cumplimiento de contrato', 'Lugar de Presentaci');
    if (objeto) fila.objeto = objeto;
    if (presupuesto > 0) fila.presupuesto = presupuesto;
    if (valor > 0) fila.valorPliego = valor;
    if (region) fila.jurisdiccion = region.replace(/^Municipalidad de\s+/i, '');
    return fila;
}

// interesa(fila): dice si vale la pena pedir la ficha (rubro propio y aviso todavía no cargado)
async function leer({ interesa } = {}) {
    const html = await bajar(BASE + '?accion=requerir&estado_vigencia=S');
    const filas = leerLista(html);
    const avisos = [];
    for (const f of filas) {
        if (interesa && !(await interesa(f))) continue;
        try { await completar(f); } catch (e) { /* queda con los datos de la lista */ }
        avisos.push({ ...f, url: BASE + '?accion=requerir&estado_vigencia=S' });
        await pausa(400);
    }
    return { leidos: filas.length, avisos };
}

module.exports = { leer, leerLista, fechaIso };
