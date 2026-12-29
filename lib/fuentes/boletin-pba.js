// Lector del Boletín Oficial de la Provincia de Buenos Aires (sección Oficial).
// Ahí se publican las licitaciones públicas de los municipios. Es público y sin usuario.
// No usa IA: cada aviso tiene siempre la misma forma y termina con las fechas
// de publicación ("dic. 28 v. dic. 29"), así que se corta y se lee por reglas.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const SITIO = 'https://boletinoficial.gba.gob.ar';
const UA = 'Mozilla/5.0 (compatible; radar-licitaciones)';
const TOPE_MB = 90;
const pausa = (ms) => new Promise(r => setTimeout(r, ms));

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const MES_LARGO = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const dos = (n) => String(n).padStart(2, '0');
const ddmmaaaa = (d) => `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;

// Ediciones publicadas en los últimos días que nombran licitaciones
async function ediciones(dias) {
    const hasta = new Date(), desde = new Date(Date.now() - dias * 864e5);
    const ids = new Set();
    for (let pag = 1; pag <= 6; pag++) {
        const p = new URLSearchParams({
            'search[date_gteq]': ddmmaaaa(desde), 'search[date_lteq]': ddmmaaaa(hasta),
            'search[section]': 'OFICIAL', 'search[words]': 'Licitación', 'search[sort]': 'by_date_desc', page: pag
        });
        const r = await fetch(`${SITIO}/buscar?${p}`, { headers: { 'User-Agent': UA } });
        if (!r.ok) throw new Error('El Boletín Oficial respondió ' + r.status);
        const h = await r.text();
        const cuerpo = h.slice(Math.max(0, h.lastIndexOf('Resultados')));
        const antes = ids.size;
        for (const m of cuerpo.matchAll(/\/secciones\/(\d+)\/ver/g)) ids.add(m[1]);
        if (ids.size === antes) break;
        await pausa(500);
    }
    return [...ids].sort((a, b) => b - a);
}

// La edición pesa hasta 60 MB y el sitio no acepta pedidos por partes. Para que entre
// en un servidor chico: se baja a un archivo temporal y pdf.js pide solo los pedazos
// que necesita para el texto (unos 2 MB; las imágenes no se tocan). Todo en un hilo
// aparte con poca memoria, que al terminar la devuelve.
async function textoPorPagina(id) {
    const r = await fetch(`${SITIO}/secciones/${id}/ver`, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(`La edición ${id} respondió ${r.status}`);
    const carpeta = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'boletin-'));
    try {
        const ruta = path.join(carpeta, 'edicion.pdf');
        let bajado = 0;
        await pipeline(Readable.fromWeb(r.body), async function* (partes) {
            for await (const parte of partes) {
                bajado += parte.length;
                if (bajado > TOPE_MB * 1048576) throw new Error(`La edición ${id} pesa más de ${TOPE_MB} MB`);
                yield parte;
            }
        }, fs.createWriteStream(ruta));
        return await enHiloAparte(ruta);
    } finally {
        await fs.promises.rm(carpeta, { recursive: true, force: true });
    }
}

function enHiloAparte(ruta) {
    return new Promise((ok, mal) => {
        const hilo = new Worker(__filename, {
            workerData: { boletinPdf: ruta },
            resourceLimits: { maxYoungGenerationSizeMb: 6, maxOldGenerationSizeMb: 192 }
        });
        hilo.once('message', ok);
        hilo.once('error', mal);
        hilo.once('exit', (c) => mal(new Error('No se pudo leer el PDF (código ' + c + ')')));
    });
}

async function textoDeArchivo(ruta) {
    const pdfjs = cargarPdfjs();
    const fd = fs.openSync(ruta, 'r');
    try {
        const transporte = new pdfjs.PDFDataRangeTransport(fs.fstatSync(fd).size, null);
        transporte.requestDataRange = (desde, hasta) => {
            const parte = new Uint8Array(hasta - desde);
            fs.readSync(fd, parte, 0, parte.length, desde);
            setImmediate(() => transporte.onDataRange(desde, parte));
        };
        const doc = await pdfjs.getDocument({
            range: transporte, disableAutoFetch: true, disableStream: true,
            disableFontFace: true, useSystemFonts: false, isEvalSupported: false, maxImageSize: 0, verbosity: 0
        }).promise;
        const paginas = [];
        for (let i = 1; i <= doc.numPages; i++) {
            const pag = await doc.getPage(i);
            const c = await pag.getTextContent();
            paginas.push(limpiarPagina(c.items.map(x => x.str).join(' ')));
            pag.cleanup();
            if (i % 20 === 0) await doc.cleanup();   // suelta las fuentes ya usadas
        }
        await doc.destroy();
        return paginas;
    } finally {
        fs.closeSync(fd);
    }
}

// pdf.js avisa por consola que no puede dibujar; acá solo se lee texto
let _pdfjs = null;
function cargarPdfjs() {
    if (_pdfjs) return _pdfjs;
    const log = console.log, warn = console.warn;
    console.log = console.warn = () => {};
    try { _pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); } finally { console.log = log; console.warn = warn; }
    return _pdfjs;
}

// Saca el encabezado que se repite en cada página
const limpiarPagina = (t) => t.replace(/\s+/g, ' ')
    .replace(/BOLET[IÍ]N OFICIAL DE LA PROVINCIA DE BUENOS AIRES La Plata > [^>]{0,60}> p[aá]gina \d+/gi, ' ');

const plata = (t) => {
    let s = String(t).replace(/[.,]+$/, '');
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '');        // 87,882,730.00
    else if (/^\d{1,3}(\.\d{3})+\.\d{2}$/.test(s)) s = s.replace(/\.(?=\d{3})/g, '');  // 201.997.80
    else s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return n > 0 ? n : null;
};

// "Licitación Privada", "Procedimiento Abreviado"… con o sin número al lado
const TIPO = /(Licitaci[oó]n P[uú]blica(?: Nacional| Internacional)?|Licitaci[oó]n Privada|Concurso de Precios|Contrataci[oó]n Directa|Procedimiento Abreviado|Solicitud de Ofertas)/i;
const FIN = /\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\. ?\d{1,2} v\. (?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\. ?\d{1,2}\b/gi;
// Cada aviso tiene un solo "POR n DÍAS -". Los de un solo día no traen la marca de fin.
const POR = /POR \d+ D[IÍ]AS?\b\s*[-–.]*\s*/g;

// Número detrás del tipo: "N° 47/2026", "65/2026", "Nº 437R-7400-2026", "Nro. 3/27", "N°: 54-2027"
const NUMERO = /^(?:\s*[-–]?\s*(?:Procedimiento Abreviado|Proceso de Compra(?: PBAC)?))?\s*(?:\((?:Procedimiento abreviado)\)\s*)?(\d+(?: ?\/ ?\d+|-[0-9A-Z]+)+)/i;
// Con "N°" puede haber algo en el medio: "CMC N° 3/2026", "de Etapa Única Nacional Nº F-140/26"
const NUMERO_N = /^(?:(?!Decreto|Ley|Exp|Res|Dispo|Art)[^.\d$]){0,60}?(?<![A-Za-zÁ-ú])(?:N(?:ro|[uú]mero)?(?![a-zá-ú])\s*[°ºª.:]*)\s*((?:[A-Z]{1,3}-)?\d[0-9A-Z]*(?: ?\/ ?\d+|-[0-9A-Z]+)*)/i;

function numeroDe(resto) {
    const m = NUMERO.exec(resto) || NUMERO_N.exec(resto);
    return m ? m[1].replace(/\s+/g, '') : '';
}

// El nombre del organismo va en mayúsculas justo antes del título del aviso
function organismoDe(cabeza) {
    const may = /[A-ZÁÉÍÓÚÑÜ0-9][A-ZÁÉÍÓÚÑÜ0-9 .,\-°º"“”/()]{4,300}$/.exec(cabeza.replace(/\s+$/, ''));
    if (!may) return { organismo: '', largo: 0 };
    const organismo = may[0]
        .replace(/^.*(?:GDEBA|SALGP)[A-Z0-9\-]*/, '')            // cola del expediente anterior
        .replace(/^.*\S*\d[\d\-\/.]*[\-\/.]\S*(?=\s)/, '')       // otros números sueltos
        .replace(/^.*\bLICITACIONES\s+/, '')
        .replace(/^.*\bA PEDIDO DE PARTE\s+/, '')
        .replace(/^[\s.,\-–()"“”/°º]+/, '')
        .replace(/\s+/g, ' ').trim();
    if (!/[A-ZÁÉÍÓÚÑÜ]{4}/.test(organismo) || organismo.length < 7) return { organismo: '', largo: 0 };
    return { organismo, largo: may[0].length };
}

function apertura(t) {
    // Se prueban todas las menciones de la apertura hasta dar con la que trae la fecha
    const zonas = [];
    for (const re of [/apertura/gi, /fecha de (?:la )?licitaci[oó]n|hasta el(?: d[ií]a)?|(?:recepci[oó]n|presentaci[oó]n) de (?:las )?(?:ofertas|propuestas|sobres)/gi]) {
        let z;
        while ((z = re.exec(t))) zonas.push(t.slice(z.index, z.index + 220).split(/Valor del pliego|Venta de|Consultas?\b|(?:Adquisici[oó]n|Entrega) de(?: los)? pliegos?/i)[0]);
    }
    let fecha = null, donde = '';
    for (const zona of zonas) {
        const larga = /(\d{1,2})\s*(?:°|º)?\s*(?:\([a-záéíóú ]+\)\s*)?de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|se[pt]tiembre|octubre|noviembre|diciembre)(?: (?:del? )?(?:año )?(\d{4}))?/i.exec(zona);
        const corta = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(zona);
        if (larga && (!corta || larga.index < corta.index)) {
            const mes = MES_LARGO[larga[2].toLowerCase()];
            let anio = larga[3] ? +larga[3] : new Date().getFullYear();
            if (!larga[3] && mes < new Date().getMonth() + 1 - 2) anio++;
            fecha = `${anio}-${dos(mes)}-${dos(larga[1])}`;
        } else if (corta) {
            fecha = `${corta[3]}-${dos(corta[2])}-${dos(corta[1])}`;
        }
        if (fecha) { donde = zona; break; }
    }
    let hora = '';
    for (const zona of [donde, ...zonas]) {
        const h = /(\d{1,2})[:.](\d{2})\s*(?:\([a-záéíóú ]+\)\s*)?(?:horas|hs|h\b)/i.exec(zona) || /a las (\d{1,2})[:.](\d{2})/i.exec(zona)
            || /hora:?\s*(\d{1,2})[:.](\d{2})/i.exec(zona) || /a las (\d{1,2})()\s*(?:\([a-záéíóú ]+\)\s*)?(?:horas|hs\b)/i.exec(zona);
        if (h && +h[1] < 24) { hora = `${dos(h[1])}:${h[2] || '00'}`; break; }
    }
    return { fecha, hora };
}

// Primer importe que sigue a la etiqueta, sin pasarse al dato de al lado
function importe(cuerpo, etiqueta, fin) {
    let m;
    while ((m = etiqueta.exec(cuerpo))) {
        if (/(?:%|por ciento) (?:\([^)]*\) )?del $/i.test(cuerpo.slice(0, m.index))) continue;   // "1 % del presupuesto"
        const zona = cuerpo.slice(m.index + m[0].length, m.index + m[0].length + 260).split(fin)[0];
        const n = /\$\s*(\d[\d.,]*)/.exec(zona) || /^[^0-9$]{0,30}?(\d{1,3}(?:\.\d{3})+(?:,\d+)?)/.exec(zona);
        if (n) return plata(n[1]);
    }
    return null;
}
const presupuestoDe = (c) => importe(c, /(?:Presupuesto(?: oficial| estimado| total| del servicio|(?=\s*(?:\([^)]{0,30}\))?\s*:))|Monto oficial)/gi, /valor (?:del|de los) pliego|costo del pliego|garant[ií]a|apertura de/i);
const valorPliegoDe = (c) => importe(c, /(?:Valor|Costo|Precio) (?:del |de los |de )?pliegos?|pliegos? tendr[aá]n? un (?:valor|costo) de|Pliego de Bases y Condiciones\s*:(?=\s*\$)/gi, /presupuesto|monto|garant|expediente|fecha|consulta|sin (?:cargo|costo|valor)|gratuit/i);

const COSA = '(?:Adquisici[oó]n|Adq\\.|Compra|Contrataci[oó]n(?! Directa)|Provisi[oó]n|Servicio|Ejecuci[oó]n|Alquiler|Venta|Concesi[oó]n|Obra|Locaci[oó]n|Mantenimiento|Refacci[oó]n|Puesta|Renovaci[oó]n|Suscripci[oó]n|Serv\\.|Pavimentaci[oó]n|Construcci[oó]n|Remodelaci[oó]n|Trabajos|Suministro|Reparaci[oó]n)';
const ENLACE = new RegExp('(?<!Proceso )(?:\\b(?:para|por|a|de|licitar|contratar|solicita|objeto|lograr|pretende)\\b:?|:|\\bN[°º]\\.? ?\\d+(?:[\\/\\-]\\d+)*\\s*[,.\\-–]?)\\s+(?:(?:la|el|los|las) )?(?=' + COSA + '(?![a-záéíóú]))', 'i');
const ETIQUETA = /\b(?:Objeto|Motivo|Referencia|Obra|Nombre de la obra|T[ií]tulo de solicitud de oferta)\s*\.?\s*:\s*|\btiene por objeto:?\s+(?!(?:la|el) )/i;
const ROTULO = /^(?:(?:[Oo]bjeto|OBJETO|[Mm]otivo|MOTIVO|[Rr]eferencia|[Oo]bra|OBRA|Nombre de la obra|Por la obra)\s*[.:]+\s*|Objeto Obra,?\s*|obra )/;

function objetoDe(cuerpo) {
    let o = cuerpo.replace(/^.*?POR \d+ D[IÍ]AS?\b\s*[-–.]*\s*/i, '').replace(/\s+/g, ' ');
    o = o.replace(ROTULO, '');
    // Si arranca con la fórmula del llamado ("Llámese a licitación… para la"), se salta
    if (!new RegExp('^' + COSA, 'i').test(o) && /ll[aá]m|convoca|licitaci[oó]n|concurso|el presente|se informa|anuncio/i.test(o.slice(0, 300))) {
        // Lo que se compra viene después del "llama"; antes puede haber una presentación larga
        const k = Math.max(0, o.slice(0, 400).search(/\b(?:ll[aá]m|convoca)/i));
        const zona = o.slice(k, k + 600);
        const e = ENLACE.exec(zona), r = ETIQUETA.exec(zona);
        const desde = Math.min(e ? e.index + e[0].length : Infinity, r ? r.index + r[0].length : Infinity);
        if (desde < Infinity) o = o.slice(k + desde);
        else o = o.replace(/^Ll[aá]m[ae]se a Licitaci[oó]n[^:]{0,60}:\s*/i, '');
    }
    o = o.replace(new RegExp('^Compra Abierta.{0,200}?tendiente a (?:lograr )?(?:la )?(?=' + COSA + ')', 'i'), '');
    const luego = /\.\s+Objeto\s*:\s*/.exec(o.slice(0, 250));
    if (luego) o = o.slice(luego.index + luego[0].length);
    for (let antes = ''; antes !== o;) { antes = o; o = o.replace(ROTULO, ''); }
    const corte = o.search(/\b(?:Presupuesto|PRESUPUESTO|Fecha(?: y (?:hora|lugar))?(?: de (?:la )?(?:apertura|licitaci[oó]n))?\b\s*(?::|$)|Fecha de (?:la )?(?:apertura|licitaci[oó]n)|Valor del pliego|Valor:|Fecha y hora|Apertura(?: de (?:propuestas|sobres|ofertas))?:|Lugar(?: de apertura)?:|Consultas?(?: de pliegos)?:|Venta de pliegos?|(?:Adquisici[oó]n|Entrega) de pliegos?:|Monto oficial|Expediente|Expte|Fecha apertura|Tipolog[ií]a:|Aquellos interesados|Descarga del pliego)|, solicitad[oa]s? (?:por|a)\b|\b(?:EX|DISPO)-\d{4}-|\bLocalidad:|,? (?:[Cc]on un|[Cc]uyo) [Pp]resupuesto/);
    if (corte > 15) o = o.slice(0, corte);
    o = o.replace(/^(Adquisici[oó]n) de \1/i, '$1').replace(/[ .,;:\-–(]+$/, '').trim();
    return (o.charAt(0).toUpperCase() + o.slice(1)).slice(0, 500);
}

// Separa el texto en avisos: cada uno va desde su título hasta el título del siguiente
function cortar(todo) {
    const fines = [...todo.matchAll(FIN)].map(m => ({ desde: m.index, hasta: m.index + m[0].length }));
    const bloques = [];
    let f = 0, piso = 0;
    for (const p of todo.matchAll(POR)) {
        while (f < fines.length && fines[f].hasta <= p.index) piso = Math.max(piso, fines[f++].hasta);
        const previo = todo.slice(Math.max(piso, p.index - 400), p.index);
        const base = p.index - previo.length;
        let titulo = null;
        for (const m of previo.matchAll(new RegExp(TIPO.source, 'gi'))) {
            if (/^[A-ZÁÉÍÓÚ]/.test(m[0]) && previo.length - m.index - m[0].length <= 80) titulo = titulo && m.index < titulo.index + titulo[0].length + 5 ? titulo : m;
        }
        const org = organismoDe(previo.slice(0, titulo ? titulo.index : previo.length));
        const inicioTitulo = titulo ? base + titulo.index : p.index;
        const inicio = org.organismo ? base + previo.slice(0, titulo ? titulo.index : previo.length).replace(/\s+$/, '').length - org.largo : inicioTitulo;
        bloques.push({ inicio, inicioTitulo, por: p.index, despues: p.index + p[0].length, organismo: org.organismo, titulo: titulo ? previo.slice(titulo.index) : '', fin: fines[f] ? fines[f].desde : todo.length });
        piso = p.index + p[0].length;
    }
    bloques.forEach((b, i) => {
        if (bloques[i + 1]) b.fin = Math.min(b.fin, bloques[i + 1].inicio);
        const seccion = todo.indexOf('◢', b.despues);
        if (seccion > 0) b.fin = Math.min(b.fin, seccion);
        b.fin = Math.min(b.fin, b.inicioTitulo + 8000);
    });
    return bloques;
}

// Recibe el texto de cada página y devuelve los avisos de licitación que encuentra
function avisosDe(paginas, idEdicion) {
    let todo = '', marcas = [];
    paginas.forEach((t, i) => { marcas.push([todo.length, i + 1]); todo += t + ' '; });
    const paginaDe = (pos) => { let p = 1; for (const [d, n] of marcas) { if (d <= pos) p = n; else break; } return p; };

    const dia = /La Plata, [a-záé]+ (\d{1,2}) de ([a-z]+) de (\d{4})/i.exec(paginas[0] || '');
    const publicado = dia ? `${dia[3]}-${dos(MES_LARGO[dia[2].toLowerCase()])}-${dos(dia[1])}` : '';
    const avisos = [];
    let organismo = '', jurisdiccion = '';
    for (const b of cortar(todo)) {
        const cuerpo = todo.slice(b.inicioTitulo, b.fin).trim();
        const texto = todo.slice(b.despues, b.fin);
        const enTitulo = TIPO.exec(b.titulo);
        const enCuerpo = TIPO.exec(texto.slice(0, 300));
        const t = enTitulo || (enCuerpo && /ll[aá]m|apertura|presupuesto|pliego/i.test(texto) ? enCuerpo : null);
        if (!t) { organismo = ''; jurisdiccion = ''; continue; }
        if (b.organismo) {
            organismo = b.organismo;
            // "SECRETARÍA DE SALUD" debajo de un municipio sigue siendo de ese municipio
            const muni = /MUNICIPALIDAD (?:DEL |DE )(.+?)(?= SECRETAR| SUBSECRETAR| DIRECCI|$)/.exec(organismo);
            if (muni) jurisdiccion = muni[1].trim();
            else if (!(jurisdiccion && /^(SECRETAR|SUBSECRETAR|DIRECCI[OÓ]N(?! GENERAL DE CULTURA))/.test(organismo))) jurisdiccion = organismo;
        }
        if (/an[uú]lese|an[uú]lase|d[eé]jese sin efecto|dejar sin efecto|se deja sin efecto/i.test(texto.slice(0, 200))) continue;   // anulaciones
        const ap = apertura(cuerpo);
        if (ap.fecha && ap.fecha < publicado) ap.fecha = null;   // una apertura anterior a la publicación es un error del aviso
        const exp = /\bExp(?:ediente|te)\b\.?\s*(?:Electr[oó]nico)?\s*(?:N[°ºª.]*|:)?\s*((?=[A-Z\-]{0,12} ?\d)[A-Z0-9][\w.\-\/]*(?: ?\d[\w.\-\/]*)?)/i.exec(cuerpo)
            || /\b(EX-\d{4}-\d+-[\w\-]+)/.exec(cuerpo);
        let numero = '';
        for (const fuente of [b.titulo, texto.slice(0, 500)]) {
            for (const m of fuente.matchAll(new RegExp(TIPO.source, 'gi'))) if ((numero = numeroDe(fuente.slice(m.index + m[0].length)))) break;
            if (numero) break;
        }
        avisos.push({
            organismo,
            jurisdiccion,
            tipo: t[1].replace(/\s+/g, ' '),
            numero,
            objeto: objetoDe(todo.slice(b.por, b.fin)),
            fechaApertura: ap.fecha, horaApertura: ap.hora,
            presupuesto: presupuestoDe(cuerpo),
            valorPliego: valorPliegoDe(cuerpo),
            expediente: exp ? exp[1].replace(/[.\-\/]+$/, '') : '',
            texto: cuerpo.slice(0, 1500),
            url: `${SITIO}/secciones/${idEdicion}/ver#page=${paginaDe(b.inicioTitulo)}`
        });
    }
    return avisos;
}

// yaLeida(id): para no volver a bajar una edición; progreso(texto): para mostrar el avance
async function leer({ dias = 7, yaLeida, progreso } = {}) {
    const ids = await ediciones(dias);
    const pendientes = [];
    for (const id of ids) if (!yaLeida || !(await yaLeida(id))) pendientes.push(id);
    const avisos = [], leidas = [], errores = [];
    for (let i = 0; i < pendientes.length; i++) {
        const id = pendientes[i];
        if (progreso) await progreso(`Leyendo edición ${i + 1} de ${pendientes.length}…`);
        try {
            const paginas = await textoPorPagina(id);
            avisos.push(...avisosDe(paginas, id));
            leidas.push(id);
        } catch (e) { errores.push(e.message); }
        await pausa(800);
    }
    return { leidos: avisos.length, avisos, ediciones: leidas, errores };
}

module.exports = { leer, avisosDe, ediciones, textoPorPagina };

// Cuando este archivo corre como hilo aparte, solo saca el texto del PDF
if (!isMainThread && workerData && workerData.boletinPdf) {
    textoDeArchivo(workerData.boletinPdf).then(p => parentPort.postMessage(p));
}
