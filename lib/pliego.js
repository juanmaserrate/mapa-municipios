// ============================================================
// Lector de pliegos
// ============================================================
// Recibe el texto del pliego página por página (lo extrae el navegador,
// así el PDF nunca sale de la empresa) y arma el sumario: datos clave,
// qué pide, qué no se encontró y la lista de papeles a presentar.
//
// Regla de la casa: cada dato lleva su CITA (archivo, página y el
// renglón del pliego de donde salió). Nada se afirma sin poder mostrarlo.
// Son reglas escritas a mano, no IA: se equivocan de forma predecible y
// se corrigen acá mismo.
//
// Tres cuidados que salieron de probar con pliegos reales:
//   1. El texto que saca el navegador viene partido ("1 8 /202 6",
//      "certi fi cado"): se repara antes de analizar (normalizarTexto).
//   2. El pliego particular manda sobre el general: cada página sabe de
//      qué parte es y, si los valores difieren, se muestran los dos.
//   3. Una mención negada ("no habrá redeterminación") no es un pedido.

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
    septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const NUMEROS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
    nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, dieciocho: 18, veinte: 20, veinticuatro: 24,
    treinta: 30, cuarenta: 40, cuarenta_y_cinco: 45, sesenta: 60, noventa: 90 };

// ---------- Reparar el texto que saca el navegador ----------

const LETRA = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ';
// Palabras que EMPIEZAN con "fi" o "fl": ahí la sílaba suelta no se pega a la palabra anterior
// ("plazo fi jado" es "plazo fijado", pero "certi fi cado" es "certificado").
const EMPIEZA_FI = /^(rm|j[aoeó]|nal|nanc|nes$|n$|el$|eles$|sc|ador|lm|anza|gur|cha|deo|ltr|ambre|sic)/i;
const EMPIEZA_FL = /^(et|ot|ex|uj|or|ui)/i;

// Un importe en pesos con los dígitos separados: "$ 2 0 0.000,00"
function unirImporte(txt) {
    const partes = txt.split(' ');
    for (let k = partes.length; k >= 2; k--) {
        // Solo se pegan pedacitos sueltos de dígitos delante del resto del número
        if (!partes.slice(0, k - 1).every(p => /^\d{1,2}$/.test(p))) continue;
        const junto = partes.slice(0, k).join('');
        if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(junto)) return [junto, ...partes.slice(k)].join(' ');
    }
    return txt;
}

function normalizarTexto(t) {
    let s = String(t || '').replace(/\r/g, ' ').replace(/\u00ad/g, '')
        .replace(/ﬃ/g, 'ffi').replace(/ﬄ/g, 'ffl').replace(/ﬀ/g, 'ff').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl')
        .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n');

    // Ligaduras que quedaron como sílaba suelta: "certi fi cado", "fi rma", "re fl ejen"
    s = s.replace(new RegExp(`(^|[^${LETRA}])([${LETRA}]*) (ffi|ffl|ff|fi|fl) ([a-záéíóúüñ]+)`, 'gm'), (todo, antes, izq, lig, der) => {
        if (!izq) return `${antes} ${lig}${der}`;
        const empieza = lig === 'fi' ? EMPIEZA_FI.test(der) : lig === 'fl' ? EMPIEZA_FL.test(der) : false;
        return empieza ? `${antes}${izq} ${lig}${der}` : `${antes}${izq}${lig}${der}`;
    });

    // Números partidos. Reglas conservadoras: solo se pega lo que en un texto bien
    // escrito nunca lleva espacio (antes de un punto o coma, alrededor de una barra).
    let previo;
    do { previo = s; s = s.replace(/(\d) ([.,]) ?(\d)/g, '$1$2$3'); } while (s !== previo);
    s = s.replace(/(\d) ?\/ ?(?=\d)/g, '$1/')
        .replace(/(\.\d{3},\d) (\d)(?![\d.,])/g, '$1$2')                       // "489.600.000,0 0"
        .replace(/\/(\d{3}) (\d)(?!\d)/g, '/$1$2')                             // "/202 6"
        .replace(/\/(19|20) (\d{2})(?!\d)/g, '/$1$2')                          // "/20 26"
        .replace(/\/([12]) (\d{3})(?!\d)/g, '/$1$2')                           // "/2 026"
        .replace(/\/([0-3]) (\d)(?=\/)/g, '/$1$2')                             // "07/0 7/2026"
        .replace(/(^|[^\d.,\/])(\d) (\d)\/(?=\d)/gm, '$1$2$3/')                // "1 8/2026"
        .replace(/\/0 ([1-9])(?![\d\/])/g, '/0$1')                             // "18/0 6"
        .replace(/(^|[^\d:])([0-2]) (\d) ?: ?(\d{2})(?!\d)/gm, '$1$2$3:$4')    // "1 0 :00 horas"
        .replace(/(\d): ?(\d) ?(\d) ?(?=hs|horas)/gi, '$1:$2$3 ')              // "10: 0 0 hs"
        .replace(/(\$ ?)(\d[\d .,]*\d)/g, (todo, peso, num) => peso + unirImporte(num));
    return s;
}

function limpiar(t) { return normalizarTexto(t); }

function sinAcentos(t) {
    return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// ---------- De qué parte del pliego es cada página ----------
// particular / carátula mandan; después lo que no se sabe; al final el general y los anexos.
const PRIORIDAD = { particular: 3, caratula: 3, tecnico: 2, pliego: 2, general: 1, anexo: 0 };

function origenPorNombre(nombre) {
    const n = sinAcentos(String(nombre || '')).toLowerCase();
    if (/particular|pbcp|\bpcp\b/.test(n)) return 'particular';
    if (/general|pbcg|\bpcg\b/.test(n)) return 'general';
    if (/tecnic|especificacion/.test(n)) return 'tecnico';
    return null;
}

function origenPorTitulo(pagina) {
    // El título va al principio de la página; más adentro es una mención cualquiera
    const ini = sinAcentos(pagina.slice(0, 260)).replace(/\s+/g, ' ').trim();
    if (/^anexo\b/i.test(ini)) return 'anexo';
    const m = ini.match(/^(.{0,60}?)pliego de (bases y )?condiciones (legales )?(particulares|generales)/i);
    if (!m || (m[1].length > 4 && m[0].slice(m[1].length) !== m[0].slice(m[1].length).toUpperCase())) return null;
    return m[4].toLowerCase() === 'particulares' ? 'particular' : 'general';
}

// Una página que el extractor devolvió como símbolos (letra incrustada sin tabla de caracteres)
function ilegible(pagina) {
    const visibles = pagina.replace(/\s/g, '');
    if (visibles.length < 80) return false;
    const letras = (visibles.match(new RegExp(`[${LETRA}0-9]`, 'g')) || []).length;
    return letras / visibles.length < 0.5;
}

// Arma un texto corrido guardando dónde empieza cada página de cada archivo.
// `lineas` es el mismo texto, letra por letra, pero conserva los saltos de renglón.
function unir(archivos) {
    let texto = '', lineas = '';
    const marcas = [], paginasIlegibles = [];
    for (const a of archivos) {
        const porNombre = origenPorNombre(a.nombre);
        const paginas = (a.paginas || []).map(p => limpiar(p).replace(/\n+/g, '\n'));
        const tieneTitulos = paginas.some(p => ['particular', 'general'].includes(origenPorTitulo(p)));
        // Sin nombre que lo diga: lo que está antes del primer título es la carátula
        let actual = porNombre || (tieneTitulos ? 'caratula' : 'pliego');
        paginas.forEach((p, i) => {
            const t = origenPorTitulo(p);
            if (t === 'anexo') actual = 'anexo';
            else if (t && !porNombre) actual = t;
            marcas.push({ desde: texto.length, archivo: a.nombre, pagina: i + 1, origen: actual });
            if (ilegible(p)) paginasIlegibles.push({ archivo: a.nombre, pagina: i + 1 });
            texto += p.replace(/\n/g, ' ') + ' \n';
            lineas += p + ' \n';
        });
    }
    const sin = sinAcentos(texto);
    return { texto, lineas, plano: sin.toLowerCase(), planoMay: sin, marcas, paginasIlegibles };
}

function donde(marcas, pos) {
    let m = marcas[0] || { archivo: '', pagina: 1 };
    for (const x of marcas) { if (x.desde <= pos) m = x; else break; }
    return { archivo: m.archivo, pagina: m.pagina };
}

function origen(doc, pos) {
    let m = doc.marcas[0] || { origen: 'pliego' };
    for (const x of doc.marcas) { if (x.desde <= pos) m = x; else break; }
    return m.origen || 'pliego';
}
const prioridad = (doc, pos) => PRIORIDAD[origen(doc, pos)];
// Lo que se muestra: 'general', 'particular' o '' (no se sabe)
function origenVisible(doc, pos) {
    const o = origen(doc, pos);
    return o === 'general' || o === 'anexo' ? 'general' : o === 'pliego' ? '' : 'particular';
}

// De varias menciones, la que manda. A igual jerarquía, la primera (o la última).
function elegir(doc, lista, empate = 'primera') {
    let mejor = null;
    for (const h of lista) {
        const p = prioridad(doc, h.pos);
        if (!mejor || p > mejor.p || (p === mejor.p && empate === 'ultima')) mejor = { h, p };
    }
    return mejor ? mejor.h : null;
}

// Los otros valores que da el pliego para el mismo dato
function alternativas(doc, lista, elegido) {
    const vistos = new Set([elegido.valor]);
    const otras = [];
    for (const h of lista) {
        if (vistos.has(h.valor)) continue;
        vistos.add(h.valor);
        otras.push({ valor: h.valor, origen: origenVisible(doc, h.pos), cita: cita(doc, h.pos) });
    }
    return otras;
}

function conAlternativas(doc, lista, elegido, extra = {}) {
    const dato = { valor: elegido.valor, ...extra, origen: origenVisible(doc, elegido.pos), cita: cita(doc, elegido.pos) };
    const otras = alternativas(doc, lista, elegido);
    if (otras.length) dato.alternativas = otras;
    return dato;
}

const NOMBRE_ORIGEN = { general: 'el pliego general', particular: 'el pliego particular', '': 'otra parte del pliego' };
function avisoDiferencia(nombre, dato) {
    if (!dato || !dato.alternativas) return null;
    const otras = dato.alternativas.map(a => `${a.valor} en ${NOMBRE_ORIGEN[a.origen]}`).join(' y ');
    return `${nombre}: el pliego da valores distintos (${dato.valor}${dato.origen ? ' en ' + NOMBRE_ORIGEN[dato.origen] : ''}; ${otras}). ${dato.origen === 'particular' ? 'Manda el particular, pero conviene confirmarlo.' : 'Confirmar cuál corresponde.'}`;
}

function cita(doc, pos, largo = 260) {
    const ini = Math.max(0, pos - 60);
    let fin = Math.min(doc.texto.length, pos + largo);
    let t = doc.texto.slice(ini, fin).replace(/\s+/g, ' ').trim();
    if (ini > 0) t = '…' + t.replace(/^\S*\s/, '');
    if (fin < doc.texto.length) t = t.replace(/\s\S*$/, '') + '…';
    return { ...donde(doc.marcas, pos), texto: t };
}

// Busca la primera aparición que NO esté en el índice del pliego
// (los índices repiten los títulos sin contenido y confunden todo).
function buscar(doc, regex, desde = 0, en = 'plano') {
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    re.lastIndex = desde;
    let m;
    while ((m = re.exec(doc[en])) !== null) {
        const alrededor = doc.plano.slice(m.index, m.index + 320);
        // "artículo 31 del PBCG" es una remisión, no un título del índice
        const titulos = (alrededor.match(/art(iculo)?\.? ?\d+(?![\d.])(?! ?(del|de la|de este|inciso|[,;y)]))/g) || []).length;
        if (titulos >= 4) { if (!m[0].length) re.lastIndex++; continue; } // parece índice
        return m;
    }
    return null;
}

function aNumero(txt) {
    if (!txt) return null;
    // Se sacan los puntos y comas colgados: "$ 122.655,73.-"
    let s = txt.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
    if (!s) return null;
    // 180.000.000,00 -> 180000000.00 ; 1,234,567.89 -> 1234567.89
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/\.\d{1,2}$/.test(s) && s.includes(',')) s = s.replace(/,/g, '');
    else s = s.replace(/[.,]/g, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
}

function aFecha(txt) {
    let m = txt.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (m) {
        const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        return iso(a, Number(m[2]), Number(m[1]));
    }
    m = sinAcentos(txt).toLowerCase().match(/(\d{1,2})\s+de\s+([a-z]+)\s+(?:de(?:l)?\s+)?(\d{4})/);
    if (m && MESES[m[2]]) return iso(Number(m[3]), MESES[m[2]], Number(m[1]));
    return null;
}

function iso(a, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function cantidad(txt) {
    const m = sinAcentos(txt).toLowerCase().match(/\(?(\d{1,3})\)?/);
    if (m) return Number(m[1]);
    for (const [pal, n] of Object.entries(NUMEROS)) {
        if (new RegExp('\\b' + pal.replace(/_/g, ' ') + '\\b').test(sinAcentos(txt).toLowerCase())) return n;
    }
    return null;
}

// ---------- Datos clave ----------

// Todas las apariciones (salteando el índice)
function todas(doc, regex, max = 40, en = 'plano') {
    const lista = [];
    let pos = 0, m;
    while (lista.length < max && (m = buscar(doc, regex, pos, en))) {
        lista.push(m);
        pos = m.index + Math.max(1, m[0].length);
    }
    return lista;
}

function datoPresupuesto(doc) {
    for (const m of todas(doc, /presupuesto (oficial|total del pliego|asciende)/)) {
        // "5 % del presupuesto oficial" habla de otra cosa
        if (/(%\)?|por ciento\)?) (del|sobre el|del valor del) $/.test(doc.plano.slice(Math.max(0, m.index - 40), m.index))) continue;
        const tramo = doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 300);
        const p = tramo.match(/^[^$]{0,80}?\$ ?([\d.,]+)/)
            || tramo.match(/^[^$]{0,200}?(?:asciende|suma de|es de)[^$]{0,200}?\$ ?([\d.,]+)/);
        const v = p && aNumero(p[1]);
        if (v && v > 1000) return { valor: v, cita: cita(doc, m.index) };
    }
    return null;
}

function datoApertura(doc) {
    for (const m of todas(doc, /(fecha (y hora )?de )?apertura/)) {
        const tramo = doc.texto.slice(m.index, m.index + 220);
        const fecha = aFecha(tramo);
        if (!fecha) continue;
        const h = tramo.match(/(\d{1,2})[:.](\d{2}) ?(hs|horas|h\b)/i) || tramo.match(/a las (\d{1,2})[:.](\d{2})/i);
        return { valor: fecha, hora: h ? `${h[1].padStart(2, '0')}:${h[2]}` : '', cita: cita(doc, m.index) };
    }
    return null;
}

const TIPOS_PROCESO = [
    [/licitacion p ?ublica|lic\. p ?ublica/, 'Licitación Pública'], [/licitacion p ?rivada|lic\. p ?rivada/, 'Licitación Privada'],
    [/concurso de precios/, 'Concurso de Precios'], [/contratacion directa/, 'Contratación Directa'],
    [/contratacion menor/, 'Contratación Menor'], [/compulsa abreviada/, 'Compulsa Abreviada']
];

function datoProceso(doc) {
    // El extractor a veces parte la palabra: "LICITACION P UBLICA"
    const tipos = '(licitacion (?:p ?ublica|p ?rivada)|lic\\. (?:p ?ublica|p ?rivada)|concurso de precios|contratacion (?:directa|menor)|compulsa abreviada)';
    // "Licitación Pública N° 18/2026", o el cuadro "Tipo Licitación Pública Número 25 Ejercicio 2026"
    const m = buscar(doc, new RegExp(tipos + '(?:[^\\d]{0,25}(\\d{1,5}) ?[\\/\\-] ?(\\d{2,4})| numero (\\d{1,5}) (?:ejercicio|ano) (\\d{4}))'));
    if (!m) return null;
    const tipo = (TIPOS_PROCESO.find(([re]) => re.test(m[1])) || [null, m[1]])[1];
    const numero = `${m[2] || m[4]}/${m[3] || m[5]}`;
    return { valor: `${tipo} ${numero}`, tipo, numero, cita: cita(doc, m.index, 140) };
}

function datoObjeto(doc) {
    let m = buscar(doc, /tiene por objeto (la |el )?/);
    let ini = m ? m.index + m[0].length : -1;
    if (!m) {
        m = buscar(doc, /objeto( de la contratacion| del llamado| de la licitacion)?[.: ]+(contratacion|adquisicion|provision|servicio|compra|suministro)/);
        if (m) ini = m.index + m[0].length - m[2].length;
    }
    if (!m) {
        // Carátula: LICITACION PUBLICA N° 18/2026 "ADQUISICION DE ALIMENTOS".
        // Solo vale si lo entrecomillado dice qué se contrata (si no, es un nombre suelto).
        const re = /[“"«]([^”"»]{8,160})[”"»]/g;
        let c;
        while ((c = re.exec(doc.texto.slice(0, 1500)))) {
            if (/^\s*(adquisicion|contratacion|provision|servicio|compra|suministro|ampliacion|obra|refaccion|alquiler|concesion|ejecucion)/.test(sinAcentos(c[1]).toLowerCase())) {
                return { valor: c[1].trim(), cita: cita(doc, c.index, 160) };
            }
        }
        return null;
    }
    let t = doc.texto.slice(ini, ini + 420).replace(/\s+/g, ' ');
    // Termina en el punto, o donde arranca el renglón o artículo siguiente
    const corte = t.slice(30).search(/\.-? (?=[A-ZÁÉÍÓÚ]|\d{1,2}[-.)] )|\.- ?| (ARTICULO|ARTÍCULO|Artículo) /);
    if (corte >= 0) t = t.slice(0, corte + 31);
    return { valor: t.replace(/-$/, '').trim(), cita: cita(doc, m.index, 200) };
}

function datoValorPliego(doc) {
    const gratis = buscar(doc, /(valor|costo|precio) (del |de )?pliego[^$\d.]{0,30}?(sin (valor|costo|cargo)|gratuit)/);
    if (gratis) return { valor: 0, cita: cita(doc, gratis.index, 160) };
    const m = buscar(doc, /(valor|costo|precio) (del |de |para la adquisicion del )?pliego[^$\d]{0,90}\$ ?([\d.,]+)/);
    if (!m) return null;
    const v = aNumero(m[3]);
    return v !== null ? { valor: v, cita: cita(doc, m.index, 160) } : null;
}

// El plazo del contrato o de la entrega. No cualquier "vigencia" o "plazo":
// los pliegos están llenos de plazos de trámites que no sirven.
const PLAZOS = [
    /(plazo de (la )?contratacion|plazo (del|de) contrato|duracion (del contrato|de la contratacion|del servicio|de la prestacion)|vigencia (del contrato|de la contratacion)|(contratacion|contrato)[^.]{0,200}?vigencia (de|por))/,
    /plazo de (entrega|ejecucion|prestacion)/
];
const DURACION = /(\(?\d{1,3}\)?|\b(un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|dieciocho|veinticuatro|treinta|sesenta|noventa))\s*\)?\s*(\(\w+\)\s*)?(meses|mes|dias|anos|ano)\b/;
const PLAZO_AJENO = /(antelacion|anterioridad|previo|subsan|intim|prorrog|no supere|restante|garantia|mantenimiento de|impugn|notific|consulta|factura|multa)/;

function datoPlazo(doc) {
    for (const titulo of PLAZOS) {
        const hallados = [];
        for (const m of todas(doc, titulo)) {
            const resto = doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 300);
            const d = resto.match(DURACION);
            if (!d) continue;
            const medio = resto.slice(0, d.index);
            // Entre el título y el número puede haber un título repetido, no otro artículo
            if (PLAZO_AJENO.test(medio) || /\bart(iculo|\.) ?\d/.test(medio) || (medio.match(/\. /g) || []).length > 1) continue;
            const n = cantidad(d[1]);
            if (!n) continue;
            const unidad = d[4].startsWith('mes') ? 'meses' : d[4].startsWith('dia') ? 'días' : 'años';
            hallados.push({ valor: `${n} ${unidad}`, meses: unidad === 'meses' ? n : unidad === 'años' ? n * 12 : null, pos: m.index });
        }
        const e = elegir(doc, hallados);
        if (e) return conAlternativas(doc, hallados, e, { meses: e.meses });
    }
    return null;
}

const GARANTIAS = {
    oferta: {
        titulo: /(garantia de (mantenimiento de )?(la |las )?ofertas?|de mantenimiento de (la )?oferta ?:)/,
        ajeno: /(cumplimiento|impugnac|anticipo|multa|redetermin)/
    },
    contrato: {
        titulo: /(garantia de (cumplimiento|adjudicacion|ejecucion)|de cumplimiento (del )?contrato ?:|garantizar el cumplimiento de (todas )?(las|sus) (prestaciones|obligaciones))/,
        ajeno: /(mantenimiento|impugnac|anticipo|multa|redetermin)/
    }
};
const PORCENTAJE = /\b(\d{1,3}(?:[.,]\d{1,2})?) ?(?:\(\w+\) ?)?%|\((\d{1,3})\) ?por ciento|\b(\d{1,3}|uno|dos|tres|cinco|diez|quince|veinte) por ciento/;

// Sobre qué se calcula: el presupuesto oficial o lo que se oferta
function baseDe(tramo) {
    const b = tramo.match(/presupuesto oficial|(monto|valor|importe|total)( total)?( de la| de su| del| de lo)? ?(oferta|ofertado|cotizado|cotizacion|propuesta)/);
    return b ? (b[0].startsWith('presupuesto') ? 'presupuesto oficial' : 'oferta') : null;
}

// Devuelve el dato y, si el pliego da dos porcentajes distintos, un aviso
function datoGarantia(doc, tipo) {
    const { titulo, ajeno } = GARANTIAS[tipo];
    const menciones = todas(doc, titulo);
    if (!menciones.length) return { dato: null };
    const hallados = [];
    let montoFijo = null;
    for (const m of menciones) {
        let resto = doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 450);
        const fin = resto.search(ajeno);
        if (fin >= 0) resto = resto.slice(0, fin);
        const p = resto.match(PORCENTAJE);
        // El número tiene que venir presentado como el monto de la garantía
        if (p && /(sera|equivalente|compond|compuesta|monto|por el|con el|oferta ?:|contrato ?:)/.test(m[0] + resto.slice(0, p.index).slice(-90))) {
            const n = p[1] || p[2] || p[3];
            hallados.push({ valor: `${String(NUMEROS[n] || n).replace('.', ',')} %`, pos: m.index,
                base: baseDe(resto.slice(p.index, p.index + p[0].length + 110).split(/\. /)[0]) });
        }
        const f = resto.match(/^[^.]{0,30}?por (?:un monto de )?\$ ?([\d.,]+)/);
        if (f && !montoFijo && aNumero(f[1]) > 1000) montoFijo = { valor: '$ ' + aNumero(f[1]).toLocaleString('es-AR'), pos: m.index };
    }
    if (!hallados.length) {
        const g = montoFijo || { valor: 'Sí, sin porcentaje claro', pos: menciones[0].index };
        return { dato: { valor: g.valor, cita: cita(doc, g.pos) } };
    }
    // Las condiciones particulares mandan sobre las generales; en un pliego
    // sin partes reconocibles, las particulares suelen ir al final.
    const elegido = elegir(doc, hallados, 'ultima');
    const distintos = [...new Set(hallados.map(h => h.valor))];
    const nombre = tipo === 'oferta' ? 'oferta' : 'contrato';
    const dato = conAlternativas(doc, hallados, elegido);
    return {
        dato,
        base: elegido.base ? { valor: elegido.base, origen: dato.origen, cita: dato.cita } : null,
        aviso: distintos.length > 1 ? `El pliego da porcentajes distintos para la garantía de ${nombre} (${distintos.join(' y ')}): confirmar cuál corresponde.` : null
    };
}

function datoPago(doc) {
    const hallados = todas(doc, /(el pago[^.]{0,90}?se (efectuara|realizara|hara)|forma de pago|condiciones de pago|plazo de pago|sera abonad[ao]|los plazos seran dentro|debera pagar dentro)[^.]{0,200}?(\d{1,3})( a (\d{1,3}))? ?\)? ?\(?\w*\)? ?dias/)
        .map(m => ({ valor: m[5] ? `${m[3]} a ${m[5]} días` : `${m[3]} días`, dias: Number(m[5] || m[3]), pos: m.index }));
    const e = elegir(doc, hallados);
    return e ? conAlternativas(doc, hallados, e, { dias: e.dias }) : null;
}

function datoMulta(doc) {
    const lista = todas(doc, /multas?\b[^.]{0,180}?(\b(\d{1,3}(?:[.,]\d{1,2})?) ?\)? ?%|\b(\d{1,2}|uno|dos|tres|cinco) (?:x|por) mil\b)/)
        .filter(m => !/(superior|supere|reduc|impugnac)/.test(m[0]));
    if (!lista.length) {
        // Multas graduadas: "podrán alcanzar hasta el cien por ciento (100 %)"
        const t = buscar(doc, /multas?\b[^$]{0,260}?hasta [^%$]{0,30}?\b(\d{1,3}) ?\)? ?%/);
        return t ? { valor: `hasta ${t[1]} %`, cita: cita(doc, t.index) } : null;
    }
    // Cuadro de multas con un porcentaje distinto según la falta
    const equivalentes = todas(doc, /multa equivalente al [^.%]{0,60}?(\d{1,2}) ?\)? ?%/);
    if (new Set(equivalentes.map(x => x[1])).size >= 3) return { valor: 'Varias según la falta', cita: cita(doc, lista[0].index) };
    const hallados = lista.map(m => {
        const n = m[2] ? `${m[2].replace('.', ',')} %` : `${NUMEROS[m[3]] || m[3]} por mil`;
        const diaria = /(diari|por (cada )?dia)/.test(m[0] + doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 90).split('. ')[0]);
        const tope = /hasta[^%]{0,40}%$/.test(m[0]) ? 'hasta ' : '';
        return { valor: tope + (diaria ? `${n} por día` : n), pos: m.index };
    });
    const e = elegir(doc, hallados);
    // Solo interesa la diferencia entre el general y el particular, no los incisos de un mismo artículo
    const deOtraParte = hallados.filter(h => origenVisible(doc, h.pos) !== origenVisible(doc, e.pos));
    return conAlternativas(doc, deOtraParte, e);
}

// ---------- Datos nuevos: lo que un licitador mira antes de ofertar ----------

const N_DIAS = '(?:[a-z]+ )?\\(?(\\d{1,3})\\)? ?\\)? ?(?:\\([a-z]+\\) ?)?dias?( habiles| corridos)?';

function datoMantenimiento(doc) {
    const hallados = [];
    for (const m of todas(doc, new RegExp('(mantenimiento de (?:la |las )?ofertas?|mantener (?:sus |las |la |su )?ofertas?)[^.]{0,120}?' + N_DIAS))) {
        // "Garantía de mantenimiento de oferta ... 60 días" habla de la garantía, no del plazo
        if (/garantias? de $/.test(doc.plano.slice(Math.max(0, m.index - 14), m.index))) continue;
        const despues = doc.plano.slice(m.index, m.index + 700);
        const unidad = m[3] ? (m[3].includes('habil') ? 'habiles' : 'corridos') : '';
        const antelacion = despues.match(new RegExp('antelacion (?:minima )?de ' + N_DIAS));
        hallados.push({
            valor: `${m[2]} días${unidad === 'habiles' ? ' hábiles' : unidad === 'corridos' ? ' corridos' : ''}`,
            dias: Number(m[2]), unidad, pos: m.index,
            renovacion: /(renovad|prorrogad|renovara|prorrogara)[a-z]* (automaticamente|tacitamente)|renovacion (automatica|tacita)|se considerara prorrogada|prorroga automatica/.test(despues),
            avisoDias: antelacion ? Number(antelacion[1]) : null
        });
    }
    const e = elegir(doc, hallados);
    if (!e) return null;
    // La carátula da el plazo; la renovación automática la explica el artículo
    const detalle = hallados.find(h => h.dias === e.dias && h.renovacion) || e;
    return conAlternativas(doc, hallados, e, { dias: e.dias, unidad: e.unidad || detalle.unidad, renovacion: detalle.renovacion, avisoDias: e.avisoDias || detalle.avisoDias });
}

function datoConsultas(doc) {
    const hallados = todas(doc, new RegExp('consultas?[^.]{0,200}?hasta ' + N_DIAS + '[^.]{0,12}?(previos|antes|anteriores|de antelacion|de anticipacion)'))
        .map(m => ({ valor: `hasta ${m[1]} días${m[2] && m[2].includes('habil') ? ' hábiles' : ''} antes de la apertura`, dias: Number(m[1]), pos: m.index }));
    const e = elegir(doc, hallados);
    return e ? conAlternativas(doc, hallados, e, { dias: e.dias }) : null;
}

const FORMAS = [
    ['seguro de caución', /seguros? de caucion|polizas? de (seguro de )?caucion/],
    ['fianza o aval bancario', /fianza bancaria|a ?val bancario/],
    ['efectivo o depósito', /en efectivo|deposito (bancario|en (la )?tesoreria|efectuado|en (la )?cuenta)/],
    ['cheque certificado', /cheque certificado/],
    ['pagaré', /pagares?\b/],
    ['títulos públicos', /titulos publicos/],
    ['afectación de créditos', /afectacion de creditos/]
];

// Cómo se puede constituir la garantía. Solo vale la lista del pliego que manda:
// un pagaré donde el pliego no lo admite deja la oferta afuera.
function datoFormas(doc) {
    const hallados = [];
    for (const m of todas(doc, /(siguientes formas|formas de constitucion|constituirse (mediante|en alguna|de las siguientes)|formas? de (la |las )?garantias?)/)) {
        if (!/garantia/.test(doc.plano.slice(Math.max(0, m.index - 600), m.index + 200))) continue;
        // La garantía del anticipo tiene sus propias formas: no son las de la oferta
        if (/anticipo[^.]{0,80}$/.test(doc.plano.slice(Math.max(0, m.index - 90), m.index))) continue;
        let zona = doc.plano.slice(m.index, m.index + 2600);
        const fin = zona.slice(60).search(/ art(iculo)?\.? ?\d+ ?[:.] ?[a-z]/);
        if (fin >= 0) zona = zona.slice(0, fin + 60);
        // "deberán cumplir lo establecido en el artículo 6.3 del PBCG": la lista está en el general
        if (/^[^.]{0,200}(establecid|previst|dispuest|requisitos)[^.]{0,80}(pbcg|condiciones generales|pliego general|articulo \d)/.test(zona)) continue;
        const formas = FORMAS.filter(([nombre, re]) => {
            const x = zona.match(re);
            return x && !/no (se )?(acepta|admit)[a-z]*[^.]{0,40}$/.test(zona.slice(Math.max(0, x.index - 60), x.index));
        }).map(f => f[0]);
        // Si solo nombra una forma al pasar (la del anticipo, por ejemplo) no es la lista
        if (formas.length >= 2 || (formas.length === 1 && /(unicamente|solo|solamente|exclusivamente)/.test(zona.slice(0, 300)))) {
            hallados.push({ valor: formas.join(', '), formas, pos: m.index });
        }
    }
    if (!hallados.length) return null;
    const mayor = Math.max(...hallados.map(h => prioridad(doc, h.pos)));
    const e = hallados.filter(h => prioridad(doc, h.pos) === mayor).sort((a, b) => b.formas.length - a.formas.length)[0];
    return { valor: e.valor, formas: e.formas, origen: origenVisible(doc, e.pos), cita: cita(doc, e.pos) };
}

const GLOBAL = [
    /adjudicacion[^.]{0,140}?(de manera|en forma|sera|es|:) ?(global|total|integral)\b/,
    /adjudica[a-z]*[^.]{0,200}?(un unico|un solo) (proveedor|oferente|adjudicatario)/,
    /totalidad de los renglones se adjudica/,
    /adjudica[a-z]* (por|en) (el |la )?(total|totalidad) de (los |las )?(renglones|items|zonas)/
];
const POR_RENGLON = [
    /adjudica[a-z]* (se (hara|realizara|efectuara) |sera |podra (ser|efectuarse|realizarse) )?(por renglon|por item|renglon por renglon|en forma parcial|parcialmente|por zona)/,
    /adjudicacion(es)? parcial(es)?/
];

function datoAdjudicacion(doc) {
    const hallados = [];
    for (const [lista, valor] of [[GLOBAL, 'global'], [POR_RENGLON, 'por renglón']]) {
        for (const re of lista) for (const m of todas(doc, re, 10)) {
            if (/\bno (se )?[a-z]* ?$/.test(doc.plano.slice(Math.max(0, m.index - 20), m.index))) continue;
            hallados.push({ valor, pos: m.index });
        }
    }
    hallados.sort((a, b) => a.pos - b.pos);
    const e = elegir(doc, hallados);
    return e ? conAlternativas(doc, hallados, e) : null;
}

function datoImpugnaciones(doc) {
    const plazos = [], depositos = [];
    const dias = (m, i) => `${m[i]} días${m[i + 1] && m[i + 1].includes('habil') ? ' hábiles' : ''}`;
    for (const m of todas(doc, new RegExp('(?:durante|dentro de) l[oa]s ' + N_DIAS + '[^.]{0,160}?(?:\\. [^.]{0,120}?)?impugn'))) plazos.push({ valor: dias(m, 1), pos: m.index });
    for (const m of todas(doc, new RegExp('impugn[^.]{0,240}?(?:\\. [^.]{0,120}?)?(?:dentro de|durante) l[oa]s ' + N_DIAS))) plazos.push({ valor: dias(m, 1), pos: m.index });
    const PCT = '(\\d{1,2}(?:[.,]\\d{1,2})?) ?(?:\\([a-z ]+\\) ?)?(?:%|por ciento)';
    const deposito = (m, alFinal) => {
        const desde = alFinal ? m.index + m[0].length - 2 : m.index;
        const base = baseDe(doc.plano.slice(desde, desde + 90).split(/\. /)[0]);
        return { valor: `depósito ${m[1].replace('.', ',')} %${base ? (base === 'oferta' ? ' de la oferta' : ' del presupuesto oficial') : ''}`, pos: m.index };
    };
    for (const m of todas(doc, new RegExp(PCT + '[^.%]{0,160}?(?:deposit|caucion|garantia)[^.%]{0,100}?impugn'))) depositos.push(deposito(m));
    for (const m of todas(doc, new RegExp('impugn[^%]{0,260}?(?:deposit|garantia)[^%]{0,160}?\\b' + PCT))) {
        // "del 0.1 al 5 %" es un rango que define otro pliego, no el valor
        if (/\d ?%? al $/.test(doc.plano.slice(m.index, m.index + m[0].length).replace(new RegExp(PCT + '$'), '')) || / al \d/.test(doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 8))) continue;
        depositos.push(deposito(m, true));
    }
    plazos.sort((a, b) => a.pos - b.pos); depositos.sort((a, b) => a.pos - b.pos);
    const p = elegir(doc, plazos), d = elegir(doc, depositos);
    if (!p && !d) return null;
    const principal = p || d;
    return { valor: [p && p.valor, d && d.valor].filter(Boolean).join(' · '), plazo: p ? p.valor : '', deposito: d ? d.valor : '',
        origen: origenVisible(doc, principal.pos), cita: cita(doc, principal.pos),
        ...(p && d ? { citaDeposito: cita(doc, d.pos) } : {}) };
}

// ---------- Qué pide y qué no ----------
// Cada señal: cómo se llama, qué buscar, y por qué importa si aparece.
// `mayusculas`: se busca respetando mayúsculas (para no confundir "Art." con ART).
const SENALES = [
    { id: 'muestras', nombre: 'Muestras', re: /(presentacion de muestras|presentar[a-z]* (una |las )?\(?\d?\)? ?muestras?|muestras? (de|del|para) (cada|los|las|productos|todos)|muestras? (exigidas|requeridas|solicitadas)|entrega de muestras|se solicitaran muestras)/, importa: 'Hay que prepararlas y entregarlas antes de la apertura.' },
    { id: 'visita', nombre: 'Visita obligatoria', re: /(visita (obligatoria|tecnica|previa|de obra)|constancia de visita|certificado de visita)/, importa: 'Sin la constancia de visita la oferta se rechaza.' },
    { id: 'redeterminacion', nombre: 'Actualización de precios', re: /(redeterminacion(es)?( de precios)?|regimen de revision de precios|readecuacion de precios|actualizacion de precios|renegociacion de precios)/, importa: 'El precio se puede actualizar durante el contrato.' },
    { id: 'precio-fijo', nombre: 'Precio fijo, sin actualización', re: /(precios? (sera[n]?|son) (fijos?|firmes?) e? ?(invariables?|inamovibles?)|no se (admitira|reconocera)[n]? (ajustes?|redeterminacion|actualizacion|variaciones) de precios?)/, importa: 'Cuidado: hay que cubrir la inflación dentro del precio.', alerta: true },
    { id: 'estructura-costos', nombre: 'Estructura de costos', re: /estructura de costos/, importa: 'Hay que presentar el desglose de costos.' },
    { id: 'garantia-oferta', nombre: 'Garantía de oferta', re: /garantia de (mantenimiento de )?(la )?oferta/, importa: 'Hay que constituirla al presentar la oferta; ver formas admitidas.' },
    { id: 'garantia-contrato', nombre: 'Garantía de contrato', re: /garantia de (cumplimiento|adjudicacion|ejecucion)( de(l)? contrato)?/, importa: 'Hay que constituirla al adjudicarse; ver formas admitidas.' },
    { id: 'antecedentes', nombre: 'Antecedentes', re: /(antecedentes (de|en) (servicios|provision|prestaciones|contrataciones|ventas)|haber provisto bienes|(servicios|provisiones|contrataciones) similares|certificados? de (buen )?(servicio|cumplimiento)|listado de (clientes|servicios prestados))/, importa: 'Se acredita con órdenes de compra y certificados de buen servicio.' },
    { id: 'balances', nombre: 'Balances', re: /(balance(s)? (general(es)?|de los ultimos|certificado)|estados contables|ultimos? (dos|tres|2|3)? ?(ejercicios|balances?))/, importa: 'Balances certificados de los últimos ejercicios.' },
    { id: 'nutricionista', nombre: 'Nutricionista', re: /(licenciad[oa] en nutricion|nutricionista|profesional en nutricion)/, importa: 'Título y matrícula de la nutricionista.' },
    { id: 'habilitaciones', nombre: 'Habilitaciones sanitarias', re: /\b(r\.?n\.?e\.?|r\.?n\.?p\.?a\.?|senasa|habilitacion (municipal|bromatologica|del establecimiento)|registro nacional de establecimiento)\b/, importa: 'RNE, RNPA, SENASA o habilitación del establecimiento.' },
    { id: 'libreta', nombre: 'Libreta sanitaria / manipulación', re: /(libretas? sanitarias?|carnet de manipula|manipulacion de alimentos|manipulador(es)? de alimentos)/, importa: 'Carnets del personal al día.' },
    { id: 'vehiculos', nombre: 'Vehículos habilitados', re: /(vehiculos? (habilitados?|propios?|afectados?)|transporte (habilitado|de sustancias alimenticias)|habilitacion (del|de los) vehiculos?)/, importa: 'Títulos, VTV, seguro y habilitación de transporte.' },
    { id: 'seguros', nombre: 'Seguros', mayusculas: true, re: /([Ss]eguros? de [Rr]esponsabilidad [Cc]ivil|SEGUROS? DE RESPONSABILIDAD CIVIL|[Ss]eguros? de ([Vv]ida|[Aa]ccidentes)|SEGUROS? DE (VIDA|ACCIDENTES)|\bA\.R\.T\b|\bART\b(?! ?[.:]? ?[\dN°º])|[Aa]seguradora de [Rr]iesgos|ASEGURADORA DE RIESGOS|[Rr]iesgos del [Tt]rabajo|RIESGOS DEL TRABAJO|[Ll]ey (N[°º] ?)?24\.?557|[Pp][oó]lizas? de seguros?|seguros vigentes)/, importa: 'Responsabilidad civil y ART del personal.' },
    { id: 'registro', nombre: 'Registro de proveedores', re: /(registro de (licitadores.)?proveedores|inscripcion como proveedor|proveedor(es)? municipal(es)?)/, importa: 'Hay que estar inscripto (o con el trámite iniciado) en el registro del organismo.' },
    { id: 'libre-deuda', nombre: 'Libre deuda', re: /(libre deuda|certificado fiscal|deudores alimentarios|constancia de no deuda)/, importa: 'Libre deuda municipal, fiscal o de alimentos.' },
    { id: 'ute', nombre: 'Admite UTE', re: /(union(es)? transitorias?|\bu\.?t\.?e\.?\b|consorcio de cooperacion)/, importa: 'Se pueden presentar dos sociedades juntas.' },
    { id: 'oc-abierta', nombre: 'Orden de compra abierta', re: /orden de compra abierta/, importa: 'Las cantidades son estimadas: pueden pedir menos.', alerta: true },
    { id: 'consultas', nombre: 'Consultas al pliego', re: /(consultas? (y aclaraciones|al pliego|deberan|podran)|circulares? (con|sin) consulta|plazo para realizar consultas)/, importa: 'Hay plazo para preguntar; las respuestas salen por circular.' }
];

// "No habrá redeterminación", "No aplica visita", "REDETERMINACIÓN DE PRECIOS: No aplica"
const NIEGA_ANTES = /\b(no (habra|aplica|corresponde|se (reconocera|admitira|exigira|requerira|solicitara|aplicara|contempla|preve|aceptara)n?|sera (necesari[ao]|exigible)|requiere)|sin)( [a-z]+){0,3} ?$/;
const NIEGA_DESPUES = /^[ .:\-–]*(no aplica|no habra|no corresponde|no se (exig|requier|solicit|admit|reconoc|preve|contempla))/;

function negada(doc, m) {
    const antes = doc.plano.slice(Math.max(0, m.index - 45), m.index);
    const despues = doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 40);
    // La negación tiene que estar en la misma oración
    return NIEGA_ANTES.test(antes.split(/\. /).pop()) || NIEGA_DESPUES.test(despues);
}

// Para cada señal: la mención que la afirma, o la que la niega si viene del pliego que manda
function senal(doc, s) {
    const menciones = todas(doc, s.re, 40, s.mayusculas ? 'planoMay' : 'plano');
    if (!menciones.length) return { estado: 'no-encontrada' };
    const si = [], no = [];
    for (const m of menciones) (negada(doc, m) ? no : si).push({ pos: m.index });
    const mayor = (l) => Math.max(...l.map(x => prioridad(doc, x.pos)));
    if (no.length && (!si.length || mayor(no) > mayor(si))) return { estado: 'negada', pos: elegir(doc, no).pos };
    if (!si.length) return { estado: 'no-encontrada' };
    return { estado: 'pide', pos: si[0].pos, discutida: no.length > 0 };
}

// ---------- La lista de papeles ----------
// Se arma renglón por renglón: una lista numerada (1. 2. 3.), con letras (a) b) c)),
// con numeración de artículo (9.2.1, 9.2.2), con viñetas, o renglones sueltos después de "a saber:".

const DISPARA_FUERTE = /(documentacion (que debera|a presentar|requerida|que deberan|que integra)|contenido de(l| las?| los)? ?(ofertas?|sobres?)|siguiente documentacion|\bdocumentacion ?:)/g;
const DISPARA_DEBIL = /(sobre n[°ºo"]? ?[12ab]\b|deberan? (presentar|acompanar|adjuntar|contener)( la siguiente)?( documentacion)?)/g;
// Listas que parecen papeles y no lo son: factores de la redeterminación, papeles para cobrar
const NO_SON_PAPELES = /redetermin|readecuaci|estructura de costos|para la facturacion|presentacion de (las )?facturas|solicitud de pago/;
const RELLENO = /^(\d{1,3}|IF-\d{4}-.*|P[áa]gina \d+ de \d+.*)$/;
const TITULO_ARTICULO = /^(ART[IÍ]CULO|Art[íi]culo)\.? ?\d+/;

function marcador(linea) {
    let m = linea.match(/^(\d{1,2}(?:\.\d{1,2}){1,3}) ?\.?[-–]? +(.*)$/);
    if (m) { const p = m[1].split('.'); return { tipo: 'jer', prefijo: p.slice(0, -1).join('.'), orden: Number(p[p.length - 1]), resto: m[2] }; }
    m = linea.match(/^(\d{1,2}) ?[.)][-–]? +(.*)$/);
    if (m) return { tipo: 'num', orden: Number(m[1]), resto: m[2] };
    m = linea.match(/^([a-z]) ?\) +(.*)$/);
    if (m) return { tipo: 'let', orden: m[1].charCodeAt(0) - 96, resto: m[2] };
    m = linea.match(/^(?:[•●▪■◦·*➢✓]|x(?= +[A-ZÁÉÍÓÚÑ])|[-–](?= +[A-ZÁÉÍÓÚÑ])) *(.*)$/);
    if (m) return { tipo: 'bul', resto: m[1] };
    return null;
}

function listaDesde(doc, pos) {
    const zona = doc.lineas.slice(pos, pos + 7000);
    const renglones = [];
    let desde = 0;
    for (const l of zona.split('\n')) { renglones.push({ t: l.trim(), pos: pos + desde }); desde += l.length + 1; }
    const items = [];
    let modo = null, prefijo = null, esperado = null, actual = null;
    const abrir = (texto, p) => { actual = { texto, pos: p }; items.push(actual); };
    let anterior = renglones.length ? renglones[0].t : '';
    for (let i = 1; i < renglones.length && items.length < 60; i++) {
        const { t, pos: p } = renglones[i];
        if (!t || RELLENO.test(t)) continue;
        if (TITULO_ARTICULO.test(t)) break;
        const mk = marcador(t);
        const abierto = actual && (actual.texto.match(/\(/g) || []).length > (actual.texto.match(/\)/g) || []).length;
        const parrafoNuevo = !abierto && /[.:;]\)?$/.test(anterior) && /^[A-ZÁÉÍÓÚÑ“"]/.test(t);
        if (modo === null) {
            if (mk && (mk.tipo === 'bul' || mk.orden === 1)) { modo = mk.tipo; prefijo = mk.prefijo; esperado = 2; abrir(mk.resto, p); }
            else if (!mk && /:$/.test(anterior) && /^[A-ZÁÉÍÓÚÑ]/.test(t)) { modo = 'suelto'; abrir(t, p); }
            else if (!mk && items.length === 0 && i > 6) break;   // no hay lista cerca
        } else if (modo === 'suelto') {
            if (mk && mk.tipo === 'bul') abrir(mk.resto, p);
            else if (parrafoNuevo) abrir(t, p);
            else if (actual) actual.texto += ' ' + t;
        } else if (mk && mk.tipo !== modo && items.length === 1 && /:$/.test(items[0].texto.trim()) && (mk.tipo === 'bul' || mk.orden === 1) && mk.tipo !== 'jer') {
            // El primer renglón era un título ("Sobre 1 ... contendrá:"): la lista es la que sigue
            items.length = 0; modo = mk.tipo; prefijo = undefined; esperado = 2; abrir(mk.resto, p);
        } else if (mk && mk.tipo === modo) {
            if (modo === 'bul') abrir(mk.resto, p);
            else if (mk.orden === esperado && mk.prefijo === prefijo) { esperado++; abrir(mk.resto, p); }
            else if (modo === 'jer' && mk.prefijo !== prefijo && mk.prefijo.startsWith(prefijo + '.')) {
                // "9.2 Documentación:" era el título; los papeles son 9.2.1, 9.2.2...
                if (mk.orden !== 1) break;
                items.pop(); prefijo = mk.prefijo; esperado = 2; abrir(mk.resto, p);
            }
            else break;                                          // se cortó la numeración: terminó la lista
        } else if (mk && (mk.tipo === 'jer' || (mk.tipo === 'num' && modo !== 'jer'))) {
            break;                                               // arranca otro punto del pliego
        } else if (modo !== 'jer' && !mk && parrafoNuevo) {
            actual = null;                                       // párrafo aparte: ya no es el renglón de la lista
        } else if (actual) {
            actual.texto += ' ' + t;
        }
        anterior = t;
    }
    return items
        .map(it => ({ ...it, texto: it.texto.replace(/\s+/g, ' ').replace(/[ 㻌]+$/, '').trim() }))
        .filter(it => it.texto.length >= 12 && !/:$/.test(it.texto))
        .map(it => ({ texto: it.texto.length > 260 ? it.texto.slice(0, 257).replace(/\s\S*$/, '') + '…' : it.texto, listo: false,
            ...donde(doc.marcas, it.pos), origen: origenVisible(doc, it.pos), pos: it.pos }));
}

const palabrasDe = (t) => new Set(sinAcentos(t).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 3).slice(0, 14));
function parecidos(a, b) {
    const pa = palabrasDe(a), pb = palabrasDe(b);
    const menor = Math.min(pa.size, pb.size);
    if (menor < 3) return sinAcentos(a).toLowerCase() === sinAcentos(b).toLowerCase();
    let comunes = 0; for (const w of pa) if (pb.has(w)) comunes++;
    return comunes / menor >= 0.8;
}

function requisitos(doc) {
    // Se prueban todos los lugares donde el pliego habla de documentación. De cada parte
    // (general, particular) se toman sus listas, y después se suman sin repetir.
    const porParte = new Map();
    const probar = (re, fuerte) => {
        const r = new RegExp(re.source, 'g');
        let m, intentos = 0;
        while ((m = r.exec(doc.plano)) !== null && intentos < 60) {
            intentos++;
            const o = origen(doc, m.index);
            if (o === 'anexo') continue;
            if (NO_SON_PAPELES.test(doc.plano.slice(Math.max(0, m.index - 700), m.index + 250))) continue;
            const items = listaDesde(doc, m.index);
            // Un solo renglón vale solo si el título dice que es el contenido de un sobre
            const minimo = fuerte && /contenido de/.test(m[0]) ? 1 : 2;
            if (items.length < minimo) continue;
            if (items.filter(it => /^(el precio|el costo|la amortizacion|todo otro elemento)/.test(sinAcentos(it.texto).toLowerCase())).length >= 2) continue;
            const parte = origenVisible(doc, m.index);
            if (!porParte.has(parte)) porParte.set(parte, { fuertes: [], debil: [] });
            const g = porParte.get(parte);
            if (fuerte) g.fuertes.push(items); else if (items.length > g.debil.length) g.debil = items;
        }
    };
    probar(DISPARA_FUERTE, true);
    probar(DISPARA_DEBIL, false);

    const todos = [];
    for (const parte of ['general', '', 'particular']) {
        const g = porParte.get(parte);
        if (!g) continue;
        const listas = g.fuertes.length ? g.fuertes.sort((a, b) => a[0].pos - b[0].pos) : [g.debil];
        for (const lista of listas) for (const it of lista) {
            if (todos.some(x => x.pos === it.pos)) continue;
            // El mismo papel pedido en las dos partes: queda la versión del pliego que manda
            const repetido = todos.findIndex(x => parecidos(x.texto, it.texto));
            if (repetido >= 0) { if (todos[repetido].origen !== it.origen) todos[repetido] = it; continue; }
            todos.push(it);
        }
    }
    const rango = { general: 0, '': 1, particular: 2 };
    todos.sort((a, b) => rango[a.origen] - rango[b.origen] || a.pos - b.pos);
    return todos.slice(0, 60).map(({ pos, ...it }, i) => ({ ...it, id: 'r' + (i + 1) }));
}

function analizar(archivos) {
    const doc = unir(archivos);
    const paginas = archivos.reduce((n, a) => n + (a.paginas || []).length, 0);
    const letras = doc.texto.replace(/\s/g, '').length;

    const oferta = datoGarantia(doc, 'oferta');
    const contrato = datoGarantia(doc, 'contrato');
    const adjudicacion = datoAdjudicacion(doc);

    const datos = {
        proceso: datoProceso(doc),
        objeto: datoObjeto(doc),
        presupuesto: datoPresupuesto(doc),
        apertura: datoApertura(doc),
        valorPliego: datoValorPliego(doc),
        plazo: datoPlazo(doc),
        garantiaOferta: oferta.dato,
        garantiaContrato: contrato.dato,
        pago: datoPago(doc),
        multa: datoMulta(doc),
        mantenimientoOferta: datoMantenimiento(doc),
        consultas: datoConsultas(doc),
        baseGarantiaOferta: oferta.base || null,
        formasGarantia: datoFormas(doc),
        adjudicacion,
        impugnaciones: datoImpugnaciones(doc)
    };

    const pide = [], noEncontrado = [], negadas = [];
    for (const s of SENALES) {
        const r = senal(doc, s);
        if (r.estado === 'pide') pide.push({ id: s.id, nombre: s.nombre, importa: s.importa, alerta: !!s.alerta, cita: cita(doc, r.pos) });
        else if (r.estado === 'negada') negadas.push({ id: s.id, nombre: s.nombre, cita: cita(doc, r.pos) });
        else if (!s.alerta) noEncontrado.push({ id: s.id, nombre: s.nombre });
    }
    // "No habrá redeterminación" es lo mismo que precio fijo
    const sinActualizacion = negadas.find(n => n.id === 'redeterminacion');
    if (sinActualizacion && !pide.some(p => p.id === 'precio-fijo')) {
        const s = SENALES.find(x => x.id === 'precio-fijo');
        pide.push({ id: s.id, nombre: s.nombre, importa: s.importa, alerta: true, cita: sinActualizacion.cita });
    }
    if (adjudicacion && adjudicacion.valor === 'por renglón') {
        pide.push({ id: 'por-renglon', nombre: 'Adjudicación por renglón', importa: 'Se puede ganar una parte sin ganar todo.', alerta: false, cita: adjudicacion.cita });
    } else if (adjudicacion) {
        pide.push({ id: 'adjudicacion-global', nombre: 'Adjudicación global', importa: 'Hay que cotizar todo: se adjudica a un solo proveedor.', alerta: true, cita: adjudicacion.cita });
    } else {
        noEncontrado.push({ id: 'adjudicacion', nombre: 'Forma de adjudicación (global o por renglón)' });
    }

    const avisos = [];
    if (paginas && letras / paginas < 200) {
        avisos.push('El pliego parece escaneado: casi no tiene texto que se pueda leer. Hay que revisarlo a mano.');
    }
    if (doc.paginasIlegibles.length) {
        const varios = new Set(doc.paginasIlegibles.map(p => p.archivo)).size > 1 || archivos.length > 1;
        const lista = doc.paginasIlegibles.map(p => varios ? `${p.pagina} (${p.archivo})` : p.pagina).join(', ');
        avisos.push(`No se pudo leer el texto de ${doc.paginasIlegibles.length === 1 ? 'la página' : 'las páginas'} ${lista}: ${doc.paginasIlegibles.length === 1 ? 'revisarla' : 'revisarlas'} a mano.`);
    }
    if (!datos.apertura) {
        avisos.push(/(dia y hora|fecha)[^.]{0,60}(fijad|establecid|indicad)[^.]{0,30}(decreto|llamado|caratula)/.test(doc.plano)
            ? 'La fecha de apertura no está escrita en el pliego: dice que la fija el decreto de llamado o la carátula.'
            : 'No encontré la fecha de apertura en el pliego. Suele estar en el decreto de llamado o en la carátula.');
    }
    if (!datos.presupuesto) avisos.push('No encontré el presupuesto oficial.');
    for (const g of [oferta, contrato]) if (g.aviso) avisos.push(g.aviso);
    for (const [nombre, k] of [['Multa', 'multa'], ['Plazo de pago', 'pago'], ['Plazo', 'plazo'], ['Forma de adjudicación', 'adjudicacion'],
        ['Mantenimiento de oferta', 'mantenimientoOferta'], ['Plazo de consultas', 'consultas']]) {
        const a = avisoDiferencia(nombre, datos[k]);
        if (a) avisos.push(a);
    }
    if (!datos.multa && /(multas|penalidades)[^.]{0,120}decreto/.test(doc.plano)) {
        avisos.push('El pliego no pone porcentaje de multa: remite al decreto de contrataciones.');
    }
    if (pide.some(p => p.id === 'redeterminacion') && pide.some(p => p.id === 'precio-fijo')) {
        avisos.push('El pliego habla de precio fijo y también de actualización: leer bien los dos artículos.');
    }

    return {
        version: 2,
        paginas, letras,
        datos, pide, noEncontrado, negadas,
        noPide: [],   // quedó por compatibilidad: "no encontrado" no quiere decir "no pide"
        avisos,
        paginasIlegibles: doc.paginasIlegibles,
        requisitos: requisitos(doc)
    };
}

module.exports = { analizar, aNumero, aFecha, normalizarTexto };
