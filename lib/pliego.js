// ============================================================
// Lector de pliegos
// ============================================================
// Recibe el texto del pliego página por página (lo extrae el navegador,
// así el PDF nunca sale de la empresa) y arma el sumario: datos clave,
// qué pide, qué NO pide y la lista de papeles a presentar.
//
// Regla de la casa: cada dato lleva su CITA (archivo, página y el
// renglón del pliego de donde salió). Nada se afirma sin poder mostrarlo.
// Son reglas escritas a mano, no IA: se equivocan de forma predecible y
// se corrigen acá mismo.

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
    septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const NUMEROS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
    nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, dieciocho: 18, veinte: 20, veinticuatro: 24,
    treinta: 30, cuarenta: 40, cuarenta_y_cinco: 45, sesenta: 60, noventa: 90 };

function limpiar(t) {
    return String(t || '').replace(/\r/g, ' ').replace(/\u00ad/g, '').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl')
        .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n')
        // El PDF a veces parte las horas: "10: 0 0 hs"
        .replace(/(\d): ?(\d) ?(\d) ?(?=hs|horas)/gi, '$1:$2$3 ');
}

function sinAcentos(t) {
    return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Arma un texto corrido guardando dónde empieza cada página de cada archivo
function unir(archivos) {
    let texto = '';
    const marcas = [];
    for (const a of archivos) {
        (a.paginas || []).forEach((p, i) => {
            marcas.push({ desde: texto.length, archivo: a.nombre, pagina: i + 1 });
            texto += limpiar(p).replace(/\n+/g, ' ') + ' \n';
        });
    }
    return { texto, plano: sinAcentos(texto).toLowerCase(), marcas };
}

function donde(marcas, pos) {
    let m = marcas[0] || { archivo: '', pagina: 1 };
    for (const x of marcas) { if (x.desde <= pos) m = x; else break; }
    return { archivo: m.archivo, pagina: m.pagina };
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
function buscar(doc, regex, desde = 0) {
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    re.lastIndex = desde;
    let m;
    while ((m = re.exec(doc.plano)) !== null) {
        const alrededor = doc.plano.slice(m.index, m.index + 320);
        const titulos = (alrededor.match(/art(iculo)?\.? ?\d+/g) || []).length;
        if (titulos >= 3) continue; // parece índice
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
function todas(doc, regex, max = 40) {
    const lista = [];
    let pos = 0, m;
    while (lista.length < max && (m = buscar(doc, regex, pos))) {
        lista.push(m);
        pos = m.index + Math.max(1, m[0].length);
    }
    return lista;
}

function datoPresupuesto(doc) {
    for (const m of todas(doc, /presupuesto (oficial|total del pliego|asciende)/)) {
        // "5 % del presupuesto oficial" habla de otra cosa
        if (/(%\)?|por ciento\)?) (del|sobre el) $/.test(doc.plano.slice(Math.max(0, m.index - 30), m.index))) continue;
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

function datoProceso(doc) {
    const tipos = '(licitacion (?:publica|privada)|lic\\. (?:publica|privada)|concurso de precios|contratacion (?:directa|menor)|compulsa abreviada)';
    // "Licitación Pública N° 18/2026", o el cuadro "Tipo Licitación Pública Número 25 Ejercicio 2026"
    const m = buscar(doc, new RegExp(tipos + '(?:[^\\d]{0,25}(\\d{1,5}) ?[\\/\\-] ?(\\d{2,4})| numero (\\d{1,5}) (?:ejercicio|ano) (\\d{4}))'));
    if (!m) return null;
    let tipo = doc.texto.slice(m.index, m.index + m[1].length).replace(/\s+/g, ' ');
    tipo = tipo.replace(/^lic\./i, 'Licitación');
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
            return { valor: `${n} ${unidad}`, meses: unidad === 'meses' ? n : unidad === 'años' ? n * 12 : null, cita: cita(doc, m.index) };
        }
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
            hallados.push({ valor: `${String(NUMEROS[n] || n).replace('.', ',')} %`, pos: m.index });
        }
        const f = resto.match(/^[^.]{0,30}?por (?:un monto de )?\$ ?([\d.,]+)/);
        if (f && !montoFijo && aNumero(f[1]) > 1000) montoFijo = { valor: '$ ' + aNumero(f[1]).toLocaleString('es-AR'), pos: m.index };
    }
    if (!hallados.length) {
        const g = montoFijo || { valor: 'Sí, sin porcentaje claro', pos: menciones[0].index };
        return { dato: { valor: g.valor, cita: cita(doc, g.pos) } };
    }
    // Las condiciones particulares mandan sobre las generales: primero el archivo
    // que se llame "particulares"; en un pliego unificado van al final.
    const particular = hallados.find(h => /particular/i.test(donde(doc.marcas, h.pos).archivo));
    const elegido = particular || hallados[hallados.length - 1];
    const distintos = [...new Set(hallados.map(h => h.valor))];
    const nombre = tipo === 'oferta' ? 'oferta' : 'contrato';
    return {
        dato: { valor: elegido.valor, cita: cita(doc, elegido.pos) },
        aviso: distintos.length > 1 ? `El pliego da porcentajes distintos para la garantía de ${nombre} (${distintos.join(' y ')}): confirmar cuál corresponde.` : null
    };
}

function datoPago(doc) {
    const m = buscar(doc, /(el pago[^.]{0,90}?se (efectuara|realizara|hara)|forma de pago|condiciones de pago|plazo de pago|sera abonad[ao]|los plazos seran dentro|debera pagar dentro)[^.]{0,200}?(\d{1,3})( a (\d{1,3}))? ?\)? ?\(?\w*\)? ?dias/);
    if (!m) return null;
    return { valor: m[5] ? `${m[3]} a ${m[5]} días` : `${m[3]} días`, dias: Number(m[5] || m[3]), cita: cita(doc, m.index) };
}

function datoMulta(doc) {
    const lista = todas(doc, /multas?\b[^.]{0,180}?(\b(\d{1,3}(?:[.,]\d{1,2})?) ?\)? ?%|\b(\d{1,2}|uno|dos|tres|cinco) (?:x|por) mil\b)/)
        .filter(m => !/(superior|supere|reduc|impugnac)/.test(m[0]));
    if (!lista.length) {
        // Multas graduadas: "podrán alcanzar hasta el cien por ciento (100 %)"
        const t = buscar(doc, /multas?\b[^$]{0,260}?hasta [^%$]{0,30}?\b(\d{1,3}) ?\)? ?%/);
        return t ? { valor: `hasta ${t[1]} %`, cita: cita(doc, t.index) } : null;
    }
    const m = lista[0];
    // Cuadro de multas con un porcentaje distinto según la falta
    const equivalentes = todas(doc, /multa equivalente al [^.%]{0,60}?(\d{1,2}) ?\)? ?%/);
    if (new Set(equivalentes.map(x => x[1])).size >= 3) return { valor: 'Varias según la falta', cita: cita(doc, m.index) };
    const n = m[2] ? `${m[2].replace('.', ',')} %` : `${NUMEROS[m[3]] || m[3]} por mil`;
    const diaria = /(diari|por (cada )?dia)/.test(m[0] + doc.plano.slice(m.index + m[0].length, m.index + m[0].length + 90).split('. ')[0]);
    const tope = /hasta[^%]{0,40}%$/.test(m[0]) ? 'hasta ' : '';
    return { valor: tope + (diaria ? `${n} por día` : n), cita: cita(doc, m.index) };
}

// ---------- Qué pide y qué no ----------
// Cada señal: cómo se llama, qué buscar, y por qué importa si aparece.
const SENALES = [
    { id: 'muestras', nombre: 'Muestras', re: /(presentacion de muestras|presentar[a-z]* (una |las )?\(?\d?\)? ?muestras?|muestras? (de|del) (cada|los|las|productos)|muestras? (exigidas|requeridas|solicitadas)|entrega de muestras)/, importa: 'Hay que prepararlas y entregarlas antes de la apertura.' },
    { id: 'visita', nombre: 'Visita obligatoria', re: /(visita (obligatoria|tecnica|previa|de obra)|constancia de visita|certificado de visita)/, importa: 'Sin la constancia de visita la oferta se rechaza.' },
    { id: 'redeterminacion', nombre: 'Actualización de precios', re: /(redeterminacion(es)?( de precios)?|regimen de revision de precios|readecuacion de precios|actualizacion de precios|renegociacion de precios)/, importa: 'El precio se puede actualizar durante el contrato.' },
    { id: 'precio-fijo', nombre: 'Precio fijo, sin actualización', re: /(precios? (sera[n]?|son) (fijos?|firmes?) e? ?(invariables?|inamovibles?)|no se (admitira|reconocera)[n]? (ajustes?|redeterminacion|actualizacion|variaciones) de precios?)/, importa: 'Cuidado: hay que cubrir la inflación dentro del precio.', alerta: true },
    { id: 'estructura-costos', nombre: 'Estructura de costos', re: /estructura de costos/, importa: 'Hay que presentar el desglose de costos.' },
    { id: 'garantia-oferta', nombre: 'Garantía de oferta', re: /garantia de (mantenimiento de )?(la )?oferta/, importa: 'Póliza o pagaré al presentar la oferta.' },
    { id: 'garantia-contrato', nombre: 'Garantía de contrato', re: /garantia de (cumplimiento|adjudicacion|ejecucion)( de(l)? contrato)?/, importa: 'Póliza al adjudicarse.' },
    { id: 'antecedentes', nombre: 'Antecedentes', re: /(antecedentes (de|en) (servicios|provision|prestaciones|contrataciones|ventas)|haber provisto bienes|(servicios|provisiones|contrataciones) similares|certificados? de (buen )?(servicio|cumplimiento)|listado de (clientes|servicios prestados))/, importa: 'Se acredita con órdenes de compra y certificados de buen servicio.' },
    { id: 'balances', nombre: 'Balances', re: /(balance(s)? (general(es)?|de los ultimos|certificado)|estados contables|ultimos (dos|tres|2|3) (ejercicios|balances))/, importa: 'Balances certificados de los últimos ejercicios.' },
    { id: 'nutricionista', nombre: 'Nutricionista', re: /(licenciad[oa] en nutricion|nutricionista|profesional en nutricion)/, importa: 'Título y matrícula de la nutricionista.' },
    { id: 'habilitaciones', nombre: 'Habilitaciones sanitarias', re: /\b(r\.?n\.?e\.?|r\.?n\.?p\.?a\.?|senasa|habilitacion (municipal|bromatologica|del establecimiento)|registro nacional de establecimiento)\b/, importa: 'RNE, RNPA, SENASA o habilitación del establecimiento.' },
    { id: 'libreta', nombre: 'Libreta sanitaria / manipulación', re: /(libretas? sanitarias?|carnet de manipula|manipulacion de alimentos|manipulador(es)? de alimentos)/, importa: 'Carnets del personal al día.' },
    { id: 'vehiculos', nombre: 'Vehículos habilitados', re: /(vehiculos? (habilitados?|propios?|afectados?)|transporte (habilitado|de sustancias alimenticias)|habilitacion (del|de los) vehiculos?)/, importa: 'Títulos, VTV, seguro y habilitación de transporte.' },
    { id: 'seguros', nombre: 'Seguros', re: /(seguro de responsabilidad civil|seguro de (vida|accidentes)|a\.?r\.?t\.?\b|aseguradora de riesgos)/, importa: 'Responsabilidad civil y ART del personal.' },
    { id: 'registro', nombre: 'Registro de proveedores', re: /(registro de proveedores|inscripcion como proveedor|proveedor(es)? municipal(es)?)/, importa: 'Hay que estar inscripto (o con el trámite iniciado) en el municipio.' },
    { id: 'libre-deuda', nombre: 'Libre deuda', re: /(libre deuda|certificado fiscal|deudores alimentarios|constancia de no deuda)/, importa: 'Libre deuda municipal, fiscal o de alimentos.' },
    { id: 'ute', nombre: 'Admite UTE', re: /(union transitoria|u\.?t\.?e\.?\b|consorcio de cooperacion)/, importa: 'Se pueden presentar dos sociedades juntas.' },
    { id: 'por-renglon', nombre: 'Adjudicación por renglón', re: /(adjudica[rc][a-z]* por renglon|por renglon(es)?|adjudicacion parcial)/, importa: 'Se puede ganar una parte sin ganar todo.' },
    { id: 'oc-abierta', nombre: 'Orden de compra abierta', re: /orden de compra abierta/, importa: 'Las cantidades son estimadas: pueden pedir menos.', alerta: true },
    { id: 'consultas', nombre: 'Consultas al pliego', re: /(consultas? (y aclaraciones|al pliego|deberan|podran)|circulares? (con|sin) consulta)/, importa: 'Hay plazo para preguntar; las respuestas salen por circular.' }
];

// La lista de papeles: los renglones numerados del artículo de documentación
function requisitos(doc) {
    // Se prueban todos los lugares donde el pliego habla de documentación
    // y se queda con el que arma la lista más larga.
    const re = /(documentacion (que debera|a presentar|requerida|que deberan|que integra)|contenido de(l)? (la )?(oferta|sobre)|sobre n[°ºo]? ?[12ab]\b|deberan? (presentar|acompanar|adjuntar)( la siguiente)?( documentacion)?)/g;
    let mejor = [];
    let m, intentos = 0;
    while ((m = re.exec(doc.plano)) !== null && intentos < 40) {
        intentos++;
        const items = listaDesde(doc, m.index);
        if (items.length > mejor.length) mejor = items;
    }
    return mejor.map((it, i) => ({ ...it, id: 'r' + (i + 1) }));
}

function listaDesde(doc, pos) {
    const tramo = doc.texto.slice(pos, pos + 7000);
    const corte = tramo.slice(200).search(/\bArt[íi]culo\.? ?\d+|ART[ÍI]CULO\.? ?\d+/);
    const zona = corte > 0 ? tramo.slice(0, corte + 200) : tramo;
    const items = [];
    const re = /(?:^|\s)(\d{1,2}[.)]|[a-z]\))\s+([A-ZÁÉÍÓÚÑ][^]*?)(?=\s(?:\d{1,2}[.)]|[a-z]\))\s+[A-ZÁÉÍÓÚÑ]|$)/g;
    let x, esperado = null;
    while ((x = re.exec(zona)) !== null && items.length < 40) {
        // Tiene que ser una lista de verdad: 1, 2, 3... o a, b, c...
        const marca = x[1].replace(/[.)]/g, '');
        const orden = /\d/.test(marca) ? Number(marca) : marca.charCodeAt(0) - 96;
        if (esperado === null) { if (orden !== 1) continue; }
        else if (orden !== esperado) break;
        esperado = orden + 1;
        const t = x[2].replace(/\s+/g, ' ').trim();
        if (t.length < 12) continue;
        items.push({ texto: t.length > 260 ? t.slice(0, 257).replace(/\s\S*$/, '') + '…' : t, listo: false,
            ...donde(doc.marcas, pos + x.index) });
    }
    return items.length >= 2 ? items : [];
}

function analizar(archivos) {
    const doc = unir(archivos);
    const paginas = archivos.reduce((n, a) => n + (a.paginas || []).length, 0);
    const letras = doc.texto.replace(/\s/g, '').length;

    const oferta = datoGarantia(doc, 'oferta');
    const contrato = datoGarantia(doc, 'contrato');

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
        multa: datoMulta(doc)
    };

    const pide = [];
    const noPide = [];
    for (const s of SENALES) {
        const m = buscar(doc, s.re);
        if (m) pide.push({ id: s.id, nombre: s.nombre, importa: s.importa, alerta: !!s.alerta, cita: cita(doc, m.index) });
        else if (!s.alerta) noPide.push({ id: s.id, nombre: s.nombre });
    }

    const avisos = [];
    if (paginas && letras / paginas < 200) {
        avisos.push('El pliego parece escaneado: casi no tiene texto que se pueda leer. Hay que revisarlo a mano.');
    }
    if (!datos.apertura) {
        avisos.push(/(dia y hora|fecha)[^.]{0,60}(fijad|establecid|indicad)[^.]{0,30}(decreto|llamado|caratula)/.test(doc.plano)
            ? 'La fecha de apertura no está escrita en el pliego: dice que la fija el decreto de llamado o la carátula.'
            : 'No encontré la fecha de apertura en el pliego. Suele estar en el decreto de llamado o en la carátula.');
    }
    if (!datos.presupuesto) avisos.push('No encontré el presupuesto oficial.');
    for (const g of [oferta, contrato]) if (g.aviso) avisos.push(g.aviso);
    if (!datos.multa && /(multas|penalidades)[^.]{0,120}decreto/.test(doc.plano)) {
        avisos.push('El pliego no pone porcentaje de multa: remite al decreto de contrataciones.');
    }
    if (pide.some(p => p.id === 'redeterminacion') && pide.some(p => p.id === 'precio-fijo')) {
        avisos.push('El pliego habla de precio fijo y también de actualización: leer bien los dos artículos.');
    }

    return {
        version: 1,
        paginas, letras,
        datos, pide, noPide, avisos,
        requisitos: requisitos(doc)
    };
}

module.exports = { analizar, aNumero, aFecha };
