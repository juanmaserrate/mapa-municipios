// Lector de las páginas públicas de compras de municipios bonaerenses. Sin usuario ni clave.
// No usa IA: cada municipio tiene su forma de publicar y se lee por reglas.
// Respeta el robots.txt de cada sitio y espera entre pedidos al mismo sitio.

const https = require('https');
const tls = require('tls');

const UA = 'Mozilla/5.0 (compatible; radar-licitaciones)';
const PAUSA_MS = 700;
const TOPE_FICHAS = 40;         // máximo de avisos a revisar por lista
const CORTE_VENCIDOS = 6;       // tantos viejos seguidos = lo que sigue es viejo
const DIAS_VIEJO = 14;          // abrió hace más de esto: cuenta para el corte
const pausa = (ms) => new Promise(r => setTimeout(r, ms));
const dos = (n) => String(n).padStart(2, '0');

// El servidor de Avellaneda no manda el certificado intermedio y Node no lo busca solo.
// Se lo agrega acá (es el público de Sectigo, vence en 2036); la conexión se sigue verificando.
const INTERMEDIOS = {
    'www.mda.gob.ar': `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQOXpmzCdWNi4NqofKbqvjsTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgRFYgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEAljZf2HIz7+SPUPQCQObZYcrxLTHYdf1ZtMRe7Yeq
RPSwygz16qJ9cAWtWNTcuICc++p8Dct7zNGxCpqmEtqifO7NvuB5dEVexXn9RFFH
12Hm+NtPRQgXIFjx6MSJcNWuVO3XGE57L1mHlcQYj+g4hny90aFh2SCZCDEVkAja
EMMfYPKuCjHuuF+bzHFb/9gV8P9+ekcHENF2nR1efGWSKwnfG5RawlkaQDpRtZTm
M64TIsv/r7cyFO4nSjs1jLdXYdz5q3a4L0NoabZfbdxVb+CUEHfB0bpulZQtH1Rv
38e/lIdP7OTTIlZh6OYL6NhxP8So0/sht/4J9mqIGxRFc0/pC8suja+wcIUna0HB
pXKfXTKpzgis+zmXDL06ASJf5E4A2/m+Hp6b84sfPAwQ766rI65mh50S0Di9E3Pn
2WcaJc+PILsBmYpgtmgWTR9eV9otfKRUBfzHUHcVgarub/XluEpRlTtZudU5xbFN
xx/DgMrXLUAPaI60fZ6wA+PTAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQUaMASFhgOr872h6YyV6NGUV3LBycw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgEw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
YtOC9Fy+TqECFw40IospI92kLGgoSZGPOSQXMBqmsGWZUQ7rux7cj1du6d9rD6C8
ze1B2eQjkrGkIL/OF1s7vSmgYVafsRoZd/IHUrkoQvX8FZwUsmPu7amgBfaY3g+d
q1x0jNGKb6I6Bzdl6LgMD9qxp+3i7GQOnd9J8LFSietY6Z4jUBzVoOoz8iAU84OF
h2HhAuiPw1ai0VnY38RTI+8kepGWVfGxfBWzwH9uIjeooIeaosVFvE8cmYUB4TSH
5dUyD0jHct2+8ceKEtIoFU/FfHq/mDaVnvcDCZXtIgitdMFQdMZaVehmObyhRdDD
4NQCs0gaI9AAgFj4L9QtkARzhQLNyRf87Kln+YU0lgCGr9HLg3rGO8q+Y4ppLsOd
unQZ6ZxPNGIfOApbPVf5hCe58EZwiWdHIMn9lPP6+F404y8NNugbQixBber+x536
WrZhFZLjEkhp7fFXf9r32rNPfb74X/U90Bdy4lzp3+X1ukh1BuMxA/EEhDoTOS3l
7ABvc7BYSQubQ2490OcdkIzUh3ZwDrakMVrbaTxUM2p24N6dB+ns2zptWCva6jzW
r8IWKIMxzxLPv5Kt3ePKcUdvkBU/smqujSczTzzSjIoR5QqQA6lN1ZRSnuHIWCvh
JEltkYnTAH41QJ6SAWO66GrrUESwN/cgZzL4JLEqz1Y=
-----END CERTIFICATE-----`
};

// ---------- Pedidos ----------

// Pedido con https de Node, solo para los sitios que necesitan el certificado intermedio
function conIntermedio(url, ca) {
    return new Promise((ok, mal) => {
        const req = https.get(url, { headers: { 'User-Agent': UA }, ca: [...tls.rootCertificates, ca], timeout: 45000 }, (r) => {
            const partes = [];
            r.on('data', d => partes.push(d));
            r.on('end', () => ok({ estado: r.statusCode, tipo: r.headers['content-type'] || '', datos: Buffer.concat(partes) }));
            r.on('error', mal);
        });
        req.on('timeout', () => req.destroy(new Error('el sitio no respondió a tiempo')));
        req.on('error', (e) => mal(errorCertificado(e)));
    });
}

// Si cambia de certificadora, el intermedio fijo ya no sirve: se avisa en castellano
const ERRORES_CERTIFICADO = ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'SELF_SIGNED_CERT_IN_CHAIN'];
const errorCertificado = (e) => ERRORES_CERTIFICADO.includes(e.code) ? new Error('cambió el certificado del sitio, hay que actualizar el lector') : e;

const turnos = new Map(), robots = new Map(), esperas = new Map();

// Hace fila por sitio: nunca dos pedidos juntos y siempre con pausa entre uno y otro
function enFila(sitio, tarea) {
    const antes = turnos.get(sitio) || Promise.resolve();
    const esta = antes.then(tarea);
    turnos.set(sitio, esta.catch(() => {}).then(() => pausa(esperas.get(sitio) || PAUSA_MS)));
    return esta;
}

async function crudo(url, opciones = {}) {
    const u = new URL(url);
    if (INTERMEDIOS[u.host]) return conIntermedio(url, INTERMEDIOS[u.host]);
    const r = await fetch(url, { ...opciones, headers: { 'User-Agent': UA, ...opciones.headers }, signal: AbortSignal.timeout(45000) });
    return { estado: r.status, tipo: r.headers.get('content-type') || '', datos: Buffer.from(await r.arrayBuffer()) };
}

// Reglas Disallow/Allow del bloque "User-agent: *"
function reglasRobots(texto) {
    const reglas = [];
    let grupo = [], enReglas = false, demora = 0;
    for (const linea of texto.split(/\r?\n/)) {
        const m = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(linea);
        if (!m) continue;
        const clave = m[1].toLowerCase(), valor = m[2].trim();
        if (clave === 'user-agent') {
            if (enReglas) { grupo = []; enReglas = false; }
            grupo.push(valor);
            continue;
        }
        enReglas = true;
        if (!grupo.includes('*')) continue;
        if ((clave === 'disallow' || clave === 'allow') && valor) {
            const patron = valor.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$(?!)').replace('$(?!)', '$');
            reglas.push({ permite: clave === 'allow', largo: valor.length, re: new RegExp('^' + patron) });
        }
        if (clave === 'crawl-delay') demora = +valor * 1000 || 0;
    }
    return { reglas, demora };
}

async function permitido(url) {
    const u = new URL(url);
    if (!robots.has(u.host)) {
        const lectura = enFila(u.host, () => crudo(u.origin + '/robots.txt')).then(r => {
            if (r.estado >= 500) throw new Error('no se pudo leer el robots.txt (' + r.estado + ')');
            const hay = r.estado === 200 && /text\/plain/i.test(r.tipo);
            const x = reglasRobots(hay ? r.datos.toString('utf8') : '');
            if (x.demora > PAUSA_MS) esperas.set(u.host, x.demora);
            return x.reglas;
        });
        lectura.catch(() => robots.delete(u.host));
        robots.set(u.host, lectura);
    }
    const ruta = u.pathname + u.search;
    const gana = (await robots.get(u.host)).filter(r => r.re.test(ruta)).sort((a, b) => b.largo - a.largo || b.permite - a.permite)[0];
    return !gana || gana.permite;
}

async function bajar(url, opciones) {
    if (!(await permitido(url))) throw new Error('el robots.txt del sitio no permite leer ' + new URL(url).pathname);
    const pedir = () => enFila(new URL(url).host, () => crudo(url, opciones));
    // Un corte de red suelto se reintenta una vez (con la misma pausa entre pedidos)
    const r = await pedir().catch(e => { if (/certificado/.test(e.message)) throw e; return pedir(); });
    if (r.estado !== 200) throw new Error(`la página respondió ${r.estado} (${new URL(url).pathname})`);
    return r.datos;
}
const texto = async (url, opciones, codigo = 'utf-8') => new TextDecoder(codigo).decode(await bajar(url, opciones));

// ---------- PDF ----------

let _pdfjs = null;
function cargarPdfjs() {
    if (_pdfjs) return _pdfjs;
    const log = console.log, warn = console.warn;
    console.log = console.warn = () => {};
    try { _pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); } finally { console.log = log; console.warn = warn; }
    return _pdfjs;
}

// Texto de las primeras páginas, que es donde están la fecha y los montos
async function textoPdf(url, paginas = 2) {
    const datos = new Uint8Array(await bajar(url));
    const doc = await cargarPdfjs().getDocument({ data: datos, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
    let t = '';
    for (let i = 1; i <= Math.min(paginas, doc.numPages); i++) {
        const c = await (await doc.getPage(i)).getTextContent();
        t += c.items.map(x => x.str + (x.hasEOL ? ' ' : '')).join('') + ' ';
    }
    await doc.destroy();
    return t.replace(/\s+/g, ' ');
}

// ---------- Ayudas de texto ----------

const ENTIDADES = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ordm: 'º', deg: '°', ldquo: '“', rdquo: '”', ndash: '–' };
const limpio = (h) => String(h || '').replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&(\w+);/g, (x, n) => n in ENTIDADES ? ENTIDADES[n] : x)
    .replace(/\s+/g, ' ').trim();
const sinComillas = (t) => t.replace(/^[\s"“”'«»\-–:]+|[\s"“”'«»\-–:.]+$/g, '');

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function iso(d, m, a) {
    a = +a < 100 ? 2000 + +a : +a;
    d = +d; m = +m;
    const f = new Date(Date.UTC(a, m - 1, d));
    return f.getUTCDate() === d && f.getUTCMonth() === m - 1 ? `${a}-${dos(m)}-${dos(d)}` : null;
}
// Acepta "11-01-2027", "21 / 12 /26" o "9 de octubre de 2026"
function fechaDe(t) {
    const n = /(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})(?!\d)/.exec(t || '');
    const l = /(\d{1,2})\s*(?:°|º)?\s*de\s+([a-zá]+)\s+(?:de[l]?\s+)?(\d{4})/i.exec(t || '');
    if (l && (!n || l.index < n.index)) {
        const mes = MESES.indexOf(l[2].toLowerCase().replace('setiembre', 'septiembre')) + 1;
        if (mes) return iso(l[1], mes, l[3]);
    }
    return n ? iso(n[1], n[2], n[3]) : null;
}
function horaDe(t) {
    const m = /(\d{1,2})\s*[:.]\s*(\d{2})(?!\d)\s*(?:hs|horas|h\b|AM|PM)/i.exec(t || '') || /(?:HORA(?:RIO)?[^0-9]{0,25}|a las )(\d{1,2})\s*[:.]\s*(\d{2})/i.exec(t || '')
        || /HORA\s*:?\s*(\d{1,2})()\s*(?:hs|horas)/i.exec(t || '');          // "HORA: 11hs"
    return m && +m[1] < 24 ? `${dos(m[1])}:${m[2] || '00'}` : '';
}
// "2.232.751.480,74" o "423800" -> número
function plata(t) {
    const m = /\d[\d.]*(?:,\d+)?/.exec(t || '');
    const n = m ? parseFloat(m[0].replace(/\./g, '').replace(',', '.')) : 0;
    return n > 0 ? n : null;
}
const montoTras = (t, etiqueta) => { const m = new RegExp(etiqueta + '(?:\\s*:\\s*|[^$\\d]{0,60}\\$\\s*)(\\d[\\d.]*(?:,\\d+)?)', 'i').exec(t); return m ? plata(m[1]) : null; };

// Fecha de hoy en Argentina, corrida tantos días
const diaAr = (dias = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(Date.now() + dias * 864e5));
// Solo sirven las que abren hoy o después
const vencido = (fecha, hoy = diaAr()) => !!fecha && fecha < hoy;

function aviso(muni, d) {
    return {
        clave: `muni|${muni.id}|${d.id || `${d.tipo} ${d.numero}`}`,
        organismo: 'Municipalidad de ' + muni.nombre,
        jurisdiccion: muni.nombre,
        tipo: d.tipo, numero: d.numero, objeto: d.objeto || '',
        fechaApertura: d.fechaApertura || null, horaApertura: d.horaApertura || '',
        presupuesto: d.presupuesto || null, valorPliego: d.valorPliego || null,
        url: d.url || muni.url
    };
}

// Para los sitios donde los datos están en la ficha: recorre de lo más nuevo a lo más viejo,
// pide la ficha solo de lo que interesa y corta cuando aparecen varios vencidos seguidos
async function porFichas(ctx, filas, completar, corte = CORTE_VENCIDOS) {
    let vencidos = 0, fallas = 0, ultimo = null;
    for (const fila of filas.slice(0, TOPE_FICHAS)) {
        ctx.leidos++;
        if (!(await ctx.interesa(fila))) continue;
        try {
            if (await completar(fila) === false) continue;
        } catch (e) {
            ultimo = e;
            if (++fallas >= 3) break;
            continue;
        }
        if (vencido(fila.fechaApertura)) {
            if (!vencido(fila.fechaApertura, diaAr(-DIAS_VIEJO))) vencidos = 0;
            else if (++vencidos >= corte) break;
            continue;
        }
        vencidos = 0;
        ctx.avisos.push(fila);
    }
    if (ultimo) ctx.errores.push(`${ctx.muni.nombre}: ${fallas} ficha(s) sin leer (${ultimo.message})`);
}

// Para los sitios donde la lista ya trae todo
// completar (opcional) suma datos de la ficha o del pliego; si falla, el aviso sale igual
async function porLista(ctx, filas, completar) {
    let fallas = 0, ultimo = null;
    for (const fila of filas) {
        if (vencido(fila.fechaApertura)) continue;
        ctx.leidos++;
        if (!(await ctx.interesa(fila))) continue;
        if (completar && fallas < 3) {
            try { await completar(fila); }
            catch (e) { ultimo = e; fallas++; }
        }
        ctx.avisos.push(fila);
    }
    if (ultimo) ctx.errores.push(`${ctx.muni.nombre}: ${fallas} ficha(s) o pliego(s) sin leer (${ultimo.message})`);
}

const capital = (t) => limpio(t).toLowerCase().replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase()).replace(/ De /g, ' de ').replace(/ Por /g, ' por ');

// ---------- Municipios ----------

async function vicenteLopez(ctx) {
    const html = await texto('https://www.vicentelopez.gov.ar/compras/getPliego.php', { method: 'POST' });
    const filas = new Map();
    let total = 0;
    for (const r of html.split(/<tr\s/).slice(1)) {
        const c = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => limpio(x[1]));
        if (c.length < 6) continue;
        total++;
        const estado = (/data-estado="([^"]*)"/.exec(r) || [])[1] || '';
        if (/anulad|fracasad|desiert|suspendid|adjudicad/i.test(estado)) continue;
        const a = aviso(ctx.muni, {
            tipo: capital(c[0]).replace('Licitacion', 'Licitación').replace('Publica', 'Pública'), numero: `${c[1]}/${c[2]}`, objeto: c[3],
            presupuesto: plata(c[4]), valorPliego: plata((/data-valorpliego="([^"]*)"/.exec(r) || [])[1]),
            fechaApertura: (/\d{4}-\d{2}-\d{2}/.exec(c[5]) || [])[0], horaApertura: (/ (\d{2}:\d{2})/.exec(c[5]) || [])[1],
            url: 'https://www.vicentelopez.gov.ar/compras/ventadepliegos.php'
        });
        if (a.fechaApertura) filas.set(a.clave, a);
    }
    if (!total) throw new Error('no se encontró la tabla de pliegos (¿cambió la página?)');
    await porLista(ctx, [...filas.values()]);
}

function filasBahia(muni, html) {
    const filas = [];
    for (const t of html.split(/class=['"]cen sum1['"]/).slice(1)) {
        const sum = /data\/sum\/(\d{4})\/(\d+)\//.exec(t);
        const ap = /APERTURA\s*<br>\s*<h3>([\s\S]*?)<\/h3>/i.exec(t);
        if (!sum || !ap) continue;
        const desc = limpio((/descripci[^:<]*:\s*<br>([\s\S]*?)<\/td>/i.exec(t) || [])[1]);
        const rubro = limpio((/rubro:\s*([^<]*)/i.exec(t) || [])[1]);
        const a = aviso(muni, {
            id: `suministro ${sum[1]}/${sum[2]}`,
            tipo: capital((/<strong>([^<]*)<\/strong>/.exec(t) || [])[1] || 'Compra').replace('Licitacion', 'Licitación').replace('Publica', 'Pública'),
            numero: `${sum[2]}/${sum[1]}`,
            objeto: [rubro, desc].filter(Boolean).join(': '),
            presupuesto: plata((/monto:\s*<strong>\s*\$\s*([\d.,]+)/i.exec(t) || [])[1]),
            fechaApertura: fechaDe(limpio(ap[1])), horaApertura: horaDe(limpio(ap[1])),
            url: `https://www.bahia.gob.ar/compras/data/sum/${sum[1]}/${sum[2]}/`
        });
        const pliego = /href=['"](\/docs\/[^'"]+-0\.pdf)['"]/i.exec(t);
        filas.push({ a, rubro, cortado: /(\.\.\.|…)$/.test(desc), pliego: pliego && 'https://www.bahia.gob.ar' + pliego[1] });
    }
    return filas;
}

// La ficha trae cada renglón entero (la lista corta el texto)
function itemsBahia(html) {
    const items = [];
    for (const r of html.split(/<tr[\s>]/)) {
        const c = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => limpio(x[1]));
        if (c.length === 4 && c[2]) items.push(c[2]);
    }
    return [...new Set(items)].join('; ');
}

async function bahiaBlanca(ctx) {
    for (const opc of ['L', 'C']) {
        const url = 'https://www.bahia.gob.ar/compras1/a_realizar.php?opc=' + opc;
        const html = await texto(url);
        if (!/class=['"]listado/.test(html)) throw new Error('no se encontró la lista (¿cambió la página?)');
        const filas = filasBahia(ctx.muni, html);
        // El texto completo se pide antes de filtrar: el rubro que interesa puede estar en la parte cortada
        let fallas = 0, ultimo = null;
        for (const { a, rubro, cortado } of filas) {
            if (!cortado || vencido(a.fechaApertura) || fallas >= 3) continue;
            try {
                const items = itemsBahia(await texto(a.url));
                if (items) a.objeto = [rubro, items].filter(Boolean).join(': ');
            } catch (e) { ultimo = e; fallas++; }
        }
        if (ultimo) ctx.errores.push(`${ctx.muni.nombre}: ${fallas} ficha(s) sin leer (${ultimo.message})`);
        const pliegos = new Map(filas.map(x => [x.a, x.pliego]));
        await porLista(ctx, filas.map(x => x.a), async (a) => {
            const pliego = pliegos.get(a);
            if (pliego) a.valorPliego = montoTras(await textoPdf(pliego), 'VALOR\\s+DEL\\s+PLIEGO');
        });
    }
}

// El calendario de Mar del Plata muestra un mes: el día de la celda es la fecha de apertura
const MDP = 'https://licitaciones.mardelplata.gob.ar/';

function calendarioMdp(muni, html, anio, mes) {
    const filas = [];
    for (const celda of html.split(/<td\s/)) {
        const dia = />\s*(\d{2})\s*<br>/.exec(celda);
        if (!dia) continue;
        for (const e of celda.matchAll(/href="GetLic\.php\?Evnt=(\d+)"[^>]*>\s*<b>([\d:.]+)<\/b>([\s\S]*?)<\/a>/g)) {
            const t = limpio(e[3]);
            const tipo = /(Concurso de Precios|(?:Licitaci[oó]n|Lic\.)\s*(?:P[uú]blica|Privada))\s*(?:N(?:ro)?[°º.]*\s*)?(\d+\s*[\/\-]\s*\d{2,4})?/i.exec(t);
            const num = (tipo && tipo[2]) || (/\b(\d{1,4}\s*\/\s*\d{2})\b/.exec(t) || [])[1] || '';
            const ente = (/\b(EMVIAL|ENVIAL|EMSUR|EMDER|OSSE|EMTURyC)\b/i.exec(t) || [])[1];
            let objeto = tipo ? t.slice(tipo.index + tipo[0].length) : t.replace(num, ' ').replace(ente || /$^/, ' ');
            objeto = sinComillas(objeto.replace(/^[\s\-–:]*(?:(?:Seg|Segundo|Tercer|Cuarto|\d(?:do|er|to)\.?)[^:"“]{0,8}Llam(?:ado)?\.?\s*:?)?/i, ''));
            filas.push(aviso(muni, {
                id: 'evento ' + e[1],
                tipo: tipo ? capital(tipo[1].replace(/^Lic\.\s*/i, 'Licitación ')).replace('Licitacion', 'Licitación').replace('Publica', 'Pública') : 'Licitación' + (ente ? ' ' + ente.toUpperCase() : ''),
                numero: num.replace(/\s+/g, '').replace('-', '/'), objeto,
                fechaApertura: iso(dia[1], mes, anio), horaApertura: horaDe(e[2] + ' hs'),
                url: MDP + 'GetLic.php?Evnt=' + e[1]
            }));
        }
    }
    return filas;
}

// De los archivos de la ficha, el que dice el presupuesto: cláusulas particulares o pliego del llamado
function pliegoMdp(html) {
    const pdfs = [...html.matchAll(/href="(https:\/\/appsb\.mardelplata\.gob\.ar\/[^"]+\.pdf)"/gi)].map(x => x[1]);
    const nombre = (u) => u.slice(u.lastIndexOf('/') + 1).replace(/%20/g, ' ');
    const sirven = pdfs.filter(u => !/generales/i.test(nombre(u)));
    return sirven.find(u => /\bCLP\b|particulares/i.test(nombre(u))) || sirven.find(u => /PBC|pliego/i.test(nombre(u))) || null;
}

// "PRESUPUESTO OFICIAL: ... la suma de PESOS ... ($324.000.000,00)". Exige los dos puntos para no tomar "5% del presupuesto oficial"
const presupuestoMdp = (t) => plata((/PRESUPUESTO\s+OFICIAL\s*:[^$]{0,300}\$\s*(\d[\d.]*(?:,\d+)?)/i.exec(t) || [])[1]);

// El calendario de Mar del Plata muestra un mes: el día de la celda es la fecha de apertura
async function mardelPlata(ctx) {
    const [a, m] = diaAr().split('-').map(Number);
    const meses = [0, 1, 2].map(i => ({ anio: a + Math.floor((m - 1 + i) / 12), mes: (m - 1 + i) % 12 + 1 }));
    const filas = new Map();
    for (const { anio, mes } of meses) {
        const html = await texto(`${MDP}Calendario.php?nMonth=${mes}&nYear=${anio}`);
        if (!/Calendario de Licitaciones/i.test(html)) throw new Error('no se encontró el calendario (¿cambió la página?)');
        for (const f of calendarioMdp(ctx.muni, html, anio, mes)) filas.set(f.clave, f);
    }
    await porLista(ctx, [...filas.values()], async (f) => {
        const pliego = pliegoMdp(await texto(f.url));
        if (!pliego) return;
        const t = await textoPdf(pliego, 30);
        f.presupuesto = presupuestoMdp(t);
        f.valorPliego = montoTras(t, 'VALOR\\s+DEL\\s+PLIEGO');
    });
}

async function moron(ctx) {
    const base = 'https://apps.moron.gob.ar/ext/rafam_portal/licitaciones/licitaciones.php';
    const anio = +diaAr().slice(0, 4);
    for (const [clase, tipo] of [['publica', 'Licitación Pública'], ['privada', 'Licitación Privada'], ['concurso', 'Concurso de Precios']]) {
        const html = await texto(`${base}?tipo=${clase}`, undefined, 'latin1');
        if (!/Ver detalles/.test(html)) throw new Error(`no se encontró la lista de ${clase} (¿cambió la página?)`);
        const filas = new Map();
        for (const r of html.split(/<tr\s/)) {
            const link = /href='licitaciones\.php\?(tipo=\w+&anio=(\d{4})&nro=(\d+)&clase=\d+)'/.exec(r);
            if (!link || +link[2] < anio - 1) continue;
            const c = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => limpio(x[1]));
            if (c.length < 6) continue;
            const a = aviso(ctx.muni, { tipo, numero: `${link[3]}/${link[2]}`, objeto: c[2], presupuesto: plata(c[4].replace(/\.(\d{2})$/, ',$1')), url: `${base}?${link[1]}` });
            a.orden = +link[2] * 1e5 + +link[3];
            filas.set(a.clave, a);
        }
        const lista = [...filas.values()].sort((a, b) => b.orden - a.orden);
        lista.forEach(a => delete a.orden);
        await porFichas(ctx, lista, async (a) => {
            const t = limpio(await texto(a.url, undefined, 'latin1'));
            const ap = /APERTURA DE OFERTAS:?([\s\S]{0,220})/i.exec(t);
            a.fechaApertura = ap ? fechaDe(ap[1]) : null;
            a.horaApertura = ap ? horaDe(ap[1]) : '';
            return !!a.fechaApertura;
        });
    }
}

// Una apertura anterior al mes en que se subieron los pliegos es un error del sitio
function fechaImposible(fecha, html) {
    const meses = [...html.matchAll(/\/documentos\/(\d{4})\/(\d{2})\//g)].map(x => `${x[1]}-${x[2]}`).sort();
    return !!fecha && !!meses.length && fecha.slice(0, 7) < meses[0];
}

async function sanIsidro(ctx) {
    const sitio = 'https://www.sanisidro.gob.ar';
    const html = await texto(sitio + '/gobierno/gestion-municipal/compras');
    const filas = new Map();
    for (const l of html.matchAll(/<a\s[^>]*href="(?:https:\/\/www\.sanisidro\.gob\.ar)?(\/gobierno\/gestion-municipal\/compras\/licitacion-[\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
        const t = limpio(l[2]);
        const num = /N\s*[°º]?\s*(\d+)\s*\/\s*(\d{4})/i.exec(t);
        if (!num) continue;
        const segundo = /segundo llamado/i.test(t);
        filas.set(l[1], aviso(ctx.muni, {
            id: `licitacion publica ${num[1]}/${num[2]}${segundo ? ' 2do llamado' : ''}`,
            tipo: /privada/i.test(l[1]) ? 'Licitación Privada' : 'Licitación Pública', numero: `${num[1]}/${num[2]}`,
            objeto: sinComillas(t.slice(num.index + num[0].length).replace(/^\s*SEGUNDO LLAMADO/i, '').replace(/^\s*Contrataci[oó]n de(?=\s*[“"])/i, '')),
            url: sitio + l[1]
        }));
    }
    if (!filas.size) throw new Error('no se encontró la lista (¿cambió la página?)');
    await porFichas(ctx, [...filas.values()], async (a) => {
        const html = await texto(a.url);
        const t = limpio(html);
        a.fechaApertura = fechaDe((/Fecha de apertura\s*:([\s\S]{0,40})/i.exec(t) || [])[1]);
        a.horaApertura = horaDe((/Horario de apertura\s*:[\s\S]{0,30}/i.exec(t) || [])[0]);
        a.presupuesto = montoTras(t, 'Presupuesto');
        // Muchas fichas dicen "SIN VALOR": solo se toma si el número está pegado a la etiqueta
        a.valorPliego = plata((/(?:Costo|Valor) del Pliego\s*:?\s*\$\s*([\d.,]+)/i.exec(t) || [])[1]);
        if (fechaImposible(a.fechaApertura, html)) ctx.errores.push(`${ctx.muni.nombre}: la ficha de la ${a.tipo} ${a.numero} da apertura ${a.fechaApertura}, anterior a su publicación (¿error de año?); revisar a mano en ${a.url}`);
    }, Infinity);          // la lista no viene ordenada por fecha: se revisan todas
}

async function sanMiguel(ctx) {
    const pagina = 'https://www.msm.gov.ar/pliegos/';
    const html = await texto(pagina);
    const titulos = [...html.matchAll(/Licitaci(?:ó|&oacute;)n\s+(p(?:ú|&uacute;)blica|privada)\s+(\d+)\s*(?:’|&#8217;|')\s*(\d{2})/gi)];
    if (!titulos.length) throw new Error('no se encontró la lista (¿cambió la página?)');
    const filas = new Map();
    titulos.forEach((m, i) => {
        const bloque = html.slice(m.index, i + 1 < titulos.length ? titulos[i + 1].index : m.index + 6000);
        const links = [...bloque.matchAll(/<a\s[^>]*href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)]
            .map(x => ({ url: new URL(x[1], pagina).href, nombre: limpio(x[2]) }));
        // El documento "-1" es el pliego: trae fecha, presupuesto y valor, y su nombre dice qué se compra
        const pliego = links.find(l => /[’']\d{2}\s*-\s*1\b/.test(l.nombre) || /-1-/.test(l.url)) || links[0];
        if (!pliego) return;
        const tipo = /privada/i.test(m[1]) ? 'Licitación Privada' : 'Licitación Pública';
        const numero = `${m[2]}/20${m[3]}`;
        const a = aviso(ctx.muni, { tipo, numero, objeto: sinComillas(pliego.nombre.replace(/^.*?[’']\d{2}\s*[-–]\s*\d\s*/, '')), url: pliego.url });
        if (!filas.has(a.clave)) filas.set(a.clave, a);
    });
    const lista = [...filas.values()].sort((a, b) => ordenNumero(b) - ordenNumero(a));
    await porFichas(ctx, lista, async (a) => {
        const t = await textoPdf(a.url, 1);
        const ap = /APERTURA\s*:?([\s\S]{0,80})/i.exec(t);
        a.fechaApertura = ap ? fechaDe(ap[1]) : null;
        a.horaApertura = ap ? horaDe(ap[1].replace(/H\s*O\s*R\s*A/i, 'HORA')) : '';
        a.presupuesto = montoTras(t, 'PRESUPUESTO\\s+OFICIAL');
        a.valorPliego = montoTras(t, 'VALOR\\s+DEL\\s+PLIEGO');
        const motivo = /MOTIVO\s*:\s*([\s\S]{10,400}?)\s*APERTURA/i.exec(t);
        if (motivo) a.objeto = sinComillas(motivo[1]);
        return !!a.fechaApertura;
    });
}
const ordenNumero = (a) => { const [n, anio] = a.numero.split('/'); return +anio * 1e5 + +n; };

async function avellaneda(ctx) {
    const pagina = 'https://www.mda.gob.ar/tramites/licitaciones/';
    const html = await texto(pagina);
    const filas = new Map();
    for (const b of html.split(/class="caja-sombra"/).slice(1)) {
        const m = /LICITACI(?:Ó|&Oacute;)N\s+(P(?:Ú|&Uacute;)BLICA|PRIVADA)\s+(\d+)\s*\/\s*(\d{4})[\s\S]*?<strong>([\s\S]*?)<\/strong>/i.exec(b.split('</li>')[0]);
        if (!m) continue;
        const links = [...b.split('</li>')[0].matchAll(/href="([^"]+\.pdf)"/gi)].map(x => encodeURI(decodeURI(x[1])));
        if (!links.length) continue;
        const a = aviso(ctx.muni, {
            tipo: /PRIVADA/i.test(m[1]) ? 'Licitación Privada' : 'Licitación Pública', numero: `${m[2]}/${m[3]}`,
            objeto: sinComillas(limpio(m[4]).replace(/\s*DECRETO\s+N[\s\S]*$/i, '')), url: pagina
        });
        a.pdfs = links;
        if (!filas.has(a.clave)) filas.set(a.clave, a);
    }
    if (!filas.size) throw new Error('no se encontró la lista (¿cambió la página?)');
    const lista = [...filas.values()].sort((a, b) => ordenNumero(b) - ordenNumero(a));
    const pdfs = new Map(lista.map(a => { const l = a.pdfs; delete a.pdfs; return [a, l]; }));
    await porFichas(ctx, lista, async (a) => {
        // Primero la nota de publicación (corta); si no trae la fecha, el pliego
        for (const url of pdfs.get(a).slice(0, 2)) {
            const t = await textoPdf(url);
            const ap = /FECHA\s+DE\s+APERTURA\s*:?([\s\S]{0,60})/i.exec(t);
            a.fechaApertura = ap ? fechaDe(ap[1]) : null;
            if (!a.fechaApertura) continue;
            a.horaApertura = horaDe((/HORA\s*:?[\s\S]{0,20}/i.exec(t.slice(ap.index)) || [])[0]);
            a.presupuesto = montoTras(t, 'PRESUPUESTO\\s+OFICIAL');
            a.valorPliego = montoTras(t, 'VALOR\\s+DEL\\s+PLIEGO');
            a.url = url;
            return true;
        }
        return false;
    });
}

// El enlace al PDF viene completo o relativo ("/descargas/...")
function pdfBerazategui(contenido) {
    const m = /href="([^"]+\.pdf)"/i.exec(contenido);
    if (!m) return null;
    const u = new URL(m[1], 'https://berazategui.gob.ar/');
    return u.host === 'berazategui.gob.ar' ? u.href : null;
}

function datosBerazategui(t, titulo) {
    const obj = /para el objeto\s*:?\s*([\s\S]{5,1500}?)\s*(?:Presupuesto|Expediente|Venta)/i.exec(t)
        || /Licitaci[oó]n\s+P[uú]blica\s+(?:para|por)\s+([\s\S]{5,1500}?)\s*(?:Presupuesto|Venta)/i.exec(t);
    const ap = /Apertura de (?:las )?(?:ofertas|sobres|propuestas)\s*:([\s\S]{0,160})/i.exec(t) || /Apertura([\s\S]{0,160})/i.exec(t);
    return {
        objeto: obj ? sinComillas(obj[1]) : titulo,
        fechaApertura: ap ? fechaDe(ap[1]) : null,
        horaApertura: ap ? horaDe(ap[1].replace(/a las\s+(\d{1,2})[.:](\d{2})/i, ' $1:$2 hs ')) : '',
        presupuesto: montoTras(t, 'Presupuesto Oficial'),
        valorPliego: montoTras(t, 'Valor del pliego')
    };
}

// Berazategui publica cada licitación como una noticia con un PDF adentro
async function berazategui(ctx) {
    const api = 'https://berazategui.gob.ar/wp-json/wp/v2/posts?categories=150&per_page=40&_fields=date,link,title,content';
    const posts = JSON.parse(await texto(api));
    if (!Array.isArray(posts) || !posts.length) throw new Error('la lista vino vacía (¿cambió la página?)');
    const desde = diaAr(-75);
    let vencidos = 0, fallas = 0, ultimo = null;
    for (const p of posts) {
        if (p.date.slice(0, 10) < desde || vencidos >= CORTE_VENCIDOS || fallas >= 3) break;
        const titulo = limpio(p.title.rendered);
        const m = /(Licitaci[oó]n P[uú]blica|Licitaci[oó]n Privada|Concurso de Precios)\s*(?:N[°ºª.ro]*\s*)?(\d+)\s*\/\s*(\d{4})/i.exec(titulo);
        const pdf = pdfBerazategui(p.content.rendered);
        if (!m || !pdf) continue;
        ctx.leidos++;
        const a = aviso(ctx.muni, { tipo: capital(m[1]), numero: `${m[2]}/${m[3]}`, url: p.link });
        // Si la clave ya se conoce y no interesa, igual hay que abrir el PDF para saber qué se compra
        try {
            const t = await textoPdf(pdf);
            Object.assign(a, datosBerazategui(t, titulo));
        } catch (e) { ultimo = e; fallas++; continue; }
        if (vencido(a.fechaApertura)) {
            vencidos = vencido(a.fechaApertura, diaAr(-DIAS_VIEJO)) ? vencidos + 1 : 0;
            continue;
        }
        vencidos = 0;
        if (await ctx.interesa(a)) ctx.avisos.push(a);
    }
    if (ultimo) ctx.errores.push(`${ctx.muni.nombre}: ${fallas} PDF sin leer (${ultimo.message})`);
}

// Tres de Febrero: una página por año con todo escrito, lo más nuevo arriba
function filasTresDeFebrero(muni, html, url) {
    const filas = new Map();
    for (const b of html.split(/(?=<h3[\s>])/)) {
        const m = /^<h3[^>]*>([\s\S]*?)<\/h3>\s*(?:<p[^>]*>([\s\S]*?)<\/p>)?/.exec(b);
        const num = m && /Licitaci[oó]n\s+(Privada\s+|P[uú]blica\s+)?(?:N\S{0,2}\s*)?(\d+)\s*\/\s*(\d{2,4})/i.exec(limpio(m[1]));
        if (!num) continue;
        const t = limpio(b);
        const ap = /Nueva fecha de apertura\s*:?([\s\S]{0,60})/i.exec(t) || /Fecha de apertura\s*:?([\s\S]{0,60})/i.exec(t);
        const hora = ap && /a las (\d{1,2})(?:[:.](\d{2}))?\s*(?:hs|horas)/i.exec(ap[1]);
        const a = aviso(muni, {
            tipo: /privada/i.test(num[1] || '') ? 'Licitación Privada' : 'Licitación Pública',
            numero: `${+num[2]}/${num[3].length === 2 ? '20' + num[3] : num[3]}`,
            objeto: sinComillas(limpio(m[2])),
            fechaApertura: ap ? fechaDe(ap[1]) : null,
            horaApertura: hora ? `${dos(hora[1])}:${hora[2] || '00'}` : '',
            presupuesto: montoTras(t, 'Presupuesto oficial'), valorPliego: montoTras(t, 'Valor del Pliego'),
            url
        });
        if (a.fechaApertura && !filas.has(a.clave)) filas.set(a.clave, a);
    }
    return [...filas.values()];
}

async function tresDeFebrero(ctx) {
    const sitio = 'https://www.tresdefebrero.gov.ar';
    const anios = [...(await texto(sitio + '/')).matchAll(/href=["']https:\/\/www\.tresdefebrero\.gov\.ar\/licitacionespublicaciones(\d{4})\//g)].map(x => +x[1]);
    if (!anios.length) throw new Error('no se encontró el enlace a las licitaciones (¿cambió la página?)');
    const anio = Math.max(...anios), filas = [];
    // La del año anterior puede tener aperturas de enero
    for (const a of [anio, anio - 1]) {
        const url = `${sitio}/licitacionespublicaciones${a}/`;
        try {
            const nuevas = filasTresDeFebrero(ctx.muni, await texto(url), url);
            if (a === anio && !nuevas.length) ctx.errores.push(`${ctx.muni.nombre}: la página ${a} vino sin licitaciones (¿cambió la página?)`);
            filas.push(...nuevas);
        } catch (e) { if (a === anio) throw e; }
    }
    await porLista(ctx, filas);
}

const MUNICIPIOS = [
    { id: 'vicente-lopez', nombre: 'Vicente López', url: 'https://www.vicentelopez.gov.ar/compras-y-licitaciones/', lector: vicenteLopez },
    { id: 'bahia-blanca', nombre: 'Bahía Blanca', url: 'https://www.bahia.gob.ar/compra/', lector: bahiaBlanca },
    { id: 'general-pueyrredon', nombre: 'General Pueyrredón', url: 'https://licitaciones.mardelplata.gob.ar/Calendario.php', lector: mardelPlata },
    { id: 'moron', nombre: 'Morón', url: 'https://apps.moron.gob.ar/ext/rafam_portal/licitaciones/licitaciones.php?tipo=publica', lector: moron },
    { id: 'san-isidro', nombre: 'San Isidro', url: 'https://www.sanisidro.gob.ar/gobierno/gestion-municipal/compras', lector: sanIsidro },
    { id: 'san-miguel', nombre: 'San Miguel', url: 'https://www.msm.gov.ar/pliegos/', lector: sanMiguel },
    { id: 'avellaneda', nombre: 'Avellaneda', url: 'https://www.mda.gob.ar/tramites/licitaciones/', lector: avellaneda },
    { id: 'berazategui', nombre: 'Berazategui', url: 'https://berazategui.gob.ar/', lector: berazategui },
    { id: 'tres-de-febrero', nombre: 'Tres de Febrero', url: 'https://www.tresdefebrero.gov.ar/', lector: tresDeFebrero }
];

// interesa(aviso): dice si vale la pena (rubro propio y todavía no cargado)
async function leer({ interesa } = {}) {
    const resultados = await Promise.all(MUNICIPIOS.map(async (muni) => {
        const ctx = { muni, leidos: 0, avisos: [], errores: [], interesa: async (f) => !interesa || await interesa(f) };
        try { await muni.lector(ctx); }
        catch (e) {
            const causa = e.cause && (e.cause.code || e.cause.message);
            ctx.errores.push(`${muni.nombre}: ${e.message}${causa ? ` (${causa})` : ''}`);
        }
        return ctx;
    }));
    return {
        leidos: resultados.reduce((s, r) => s + r.leidos, 0),
        avisos: resultados.flatMap(r => r.avisos),
        errores: resultados.flatMap(r => r.errores)
    };
}

module.exports = {
    leer, MUNICIPIOS: MUNICIPIOS.map(({ id, nombre, url }) => ({ id, nombre, url })),
    // Solo para las pruebas
    partes: { filasBahia, itemsBahia, calendarioMdp, pliegoMdp, presupuestoMdp, pdfBerazategui, datosBerazategui, fechaImposible, filasTresDeFebrero, fechaDe, horaDe, montoTras, vencido, errorCertificado, porFichas, diaAr }
};
