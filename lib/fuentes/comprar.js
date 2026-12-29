// Lector de los procesos de compra publicados en COMPR.AR (compras de Nación).
// Usa el buscador público, sin usuario ni clave. No usa IA: se lee la tabla columna por columna.
// El portal es ASP.NET: para buscar, cambiar de página o abrir un proceso hay que
// "reenviar el formulario" con los campos ocultos de la página anterior.

const SITIO = 'https://comprar.gob.ar/';
const BUSCADOR = SITIO + 'BuscarAvanzado.aspx';
const UA = 'Mozilla/5.0 (compatible; radar-licitaciones)';
const CAMBIO = 'puede haber cambiado el portal';
const TOPE_PAGINAS = 60;    // 10 procesos por página
const PAUSA_MS = 700;
const pausa = (ms) => new Promise(r => setTimeout(r, ms));

// Una sesión guarda sus propias cookies y sigue las redirecciones a mano
function sesion() {
    const cookies = new Map();
    return async function pedir(url, cuerpo) {
        for (let salto = 0; salto < 6; salto++) {
            await pausa(PAUSA_MS);
            const headers = { 'User-Agent': UA, Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') };
            if (cuerpo) headers['Content-Type'] = 'application/x-www-form-urlencoded';
            let r;
            try {
                r = await fetch(url, { method: cuerpo ? 'POST' : 'GET', body: cuerpo, headers, redirect: 'manual', signal: AbortSignal.timeout(45000) });
            } catch (e) {
                throw new Error('No se pudo conectar con COMPR.AR: ' + e.message);
            }
            for (const c of r.headers.getSetCookie()) {
                const par = c.split(';')[0], i = par.indexOf('=');
                cookies.set(par.slice(0, i), par.slice(i + 1));
            }
            if (r.status >= 300 && r.status < 400) {
                url = new URL(r.headers.get('location'), url).href;
                if (/PantallaError/i.test(url)) throw new Error('COMPR.AR mostró su pantalla de error');
                cuerpo = null;
                continue;
            }
            if (!r.ok) throw new Error('COMPR.AR respondió ' + r.status);
            const html = await r.text();
            if (/PantallaError/i.test(url) || /<form[^>]*action="[^"]*PantallaError/i.test(html)) throw new Error('COMPR.AR mostró su pantalla de error');
            return { url, html };
        }
        throw new Error('COMPR.AR redirige sin parar');
    };
}

const ENTIDADES = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ' };
const decodificar = (t) => t.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
    .replace(/&([a-z]+);/g, (todo, n) => ENTIDADES[n] || todo);
const limpio = (h) => decodificar(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/&nbsp;?/g, ' ').replace(/\s+/g, ' ').trim();

// Campos ocultos del formulario (__VIEWSTATE y demás)
function ocultos(html) {
    const campos = {};
    for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
        const n = /name="([^"]*)"/.exec(m[0]), v = /value="([^"]*)"/.exec(m[0]);
        if (n) campos[n[1]] = v ? decodificar(v[1]) : '';
    }
    return campos;
}

// Valores del buscador: estado "Publicado" (todavía no abrió), ordenado por número.
// Ordenar por número importa: por fecha hay empates y las filas cambian de lugar entre un pedido y otro
const P = 'ctl00$CPH1$';
const FILTROS = {
    [P + 'ddlJurisdicion']: '-2', [P + 'ddlTipoProceso']: '-2', [P + 'ddlRubro']: '-2', [P + 'ddlTipoOperacion']: '-2',
    [P + 'ddlEstadoProceso']: '6', [P + 'ddlResultadoOrdenadoPor']: 'PLI.Pliego.NumeroPliego'
};
const GRILLA = P + 'GridListaPliegos';

const enviar = (pedir, pagina, boton, argumento) => pedir(pagina.url, new URLSearchParams({
    ...ocultos(pagina.html), ...FILTROS, __EVENTTARGET: boton, __EVENTARGUMENT: argumento || ''
}));

function fechaHora(t) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?/.exec(t || '');
    return { fecha: m ? `${m[3]}-${m[2]}-${m[1]}` : null, hora: (m && m[4]) || '' };
}

const TIPOS = { 'licitacion publica': 'Licitación Pública', 'licitacion privada': 'Licitación Privada', 'contratacion directa': 'Contratación Directa' };
const sinAcentos = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Columnas: número, expediente, nombre, tipo, apertura, estado, unidad ejecutora, organismo
function leerLista(html) {
    const filas = [];
    for (const tr of html.split(/<tr[\s>]/i)) {
        const boton = /GridListaPliegos\$(ctl\d+)\$lnkNumeroProceso/.exec(tr);
        if (!boton) continue;
        const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x => limpio(x[1]));
        if (c.length < 8) continue;
        const sinCodigo = (t) => t.replace(/^[\d/]+\s*-\s*/, '');
        const organismo = [...new Set([sinCodigo(c[7]), sinCodigo(c[6])])].filter(Boolean).join(' - ');
        const ap = fechaHora(c[4]);
        filas.push({
            boton: `${GRILLA}$${boton[1]}$lnkNumeroProceso`,
            clave: 'comprar|' + c[0],
            organismo,
            jurisdiccion: 'Nación',
            tipo: TIPOS[sinAcentos(c[3])] || c[3],
            numero: c[0],
            objeto: c[2],
            fechaApertura: ap.fecha,
            horaApertura: ap.hora,
            presupuesto: null,
            url: BUSCADOR
        });
    }
    return filas;
}

const PROVINCIAS = ['Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy',
    'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz',
    'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];

// Saca la provincia de una dirección. Si no está clara, devuelve ''
function provinciaDe(direccion) {
    const d = sinAcentos(direccion || '')
        .replace(/\bbs\.? ?as\b\.?/g, 'buenos aires')
        .replace(/[\s,\-–]*\bc\.? ?p\.?\s*:?\s*\d[\d.]{3,}/g, ''); // código postal
    const conPalabra = PROVINCIAS.find(p => new RegExp(`(provincia|pcia\\.?|prov\\.) (de |del )?${sinAcentos(p)}`).test(d));
    if (conPalabra) return conPalabra;
    if (/\bc\.?a\.?b\.?a\b|ciudad autonoma|capital federal|\bc\.a\. de buenos aires/.test(d)) return 'CABA';
    // Sin la palabra "provincia" solo se acepta entre paréntesis o al final, para no confundir con nombres de calles
    return PROVINCIAS.find(p => new RegExp(`\\(\\s*${sinAcentos(p)}\\s*\\)|[,\\-–]\\s*${sinAcentos(p)}\\s*[).]*$`).test(d)) || '';
}

// Lugares que solos alcanzan. Solo nombres que no se usan como nombre de calle
const LUGARES = [
    [/campo de mayo|villa martelli|puerto belgrano|punta alta|el palomar|bahia blanca|mar del plata|(?<!de )\bla plata\b|\bezeiza\b|escuela de suboficiales del ejercito sargento cabral/, 'Buenos Aires'],
    [/hospital militar central|hospital aeronautico central/, 'CABA'],
    [/general acha/, 'La Pampa'], [/\btartagal\b/, 'Salta'], [/san salvador de jujuy/, 'Jujuy'],
    [/san martin de los andes|bariloche/, (m) => m[0].includes('andes') ? 'Neuquén' : 'Río Negro']
];
function lugarConocido(texto) {
    const t = sinAcentos(texto || '');
    for (const [re, prov] of LUGARES) {
        const m = re.exec(t);
        if (m) return typeof prov === 'function' ? prov(m) : prov;
    }
    return '';
}

// "Departamento Contrataciones Córdoba", "Hospital Militar Regional Córdoba"
function provinciaDeOrganismo(organismo) {
    const o = sinAcentos(organismo || '');
    return PROVINCIAS.find(p => new RegExp(`\\b(contrataciones|regional) ${sinAcentos(p)}\\b`).test(o)) || lugarConocido(o);
}

// Último recurso: la característica del teléfono de la unidad que compra.
// Solo números completos (característica + número = 10 dígitos). El 011 no sirve: es CABA y Gran Buenos Aires
const CARACTERISTICAS = {
    3758: 'Misiones', 376: 'Misiones', 221: 'Buenos Aires', 223: 'Buenos Aires', 249: 'Buenos Aires', 291: 'Buenos Aires', 2932: 'Buenos Aires',
    261: 'Mendoza', 264: 'San Juan', 266: 'San Luis', 299: 'Neuquén', 341: 'Santa Fe', 342: 'Santa Fe', 343: 'Entre Ríos', 351: 'Córdoba',
    362: 'Chaco', 370: 'Formosa', 379: 'Corrientes', 381: 'Tucumán', 387: 'Salta', 388: 'Jujuy'
};
function provinciaDeTelefono(telefono) {
    const n = String(telefono || '').split('/')[0].replace(/\D/g, '').replace(/^0/, '');
    if (n.length !== 10) return '';
    return CARACTERISTICAS[n.slice(0, 4)] || CARACTERISTICAS[n.slice(0, 3)] || '';
}

const spans = (html, id) => [...String(html || '').matchAll(new RegExp(`<span[^>]*id="[^"]*${id}"[^>]*>([\\s\\S]*?)</span>`, 'gi'))].map(m => limpio(m[1]));

// Filas de "Detalle Entrega" de un renglón: dónde se entrega la mercadería
function entregas(html) {
    const lugares = spans(html, '_LugarGrid'), obs = spans(html, '_ObsGrid');
    return lugares.map((lugar, i) => ({ lugar, obs: obs[i] || '' }));
}

// Dirección y teléfono de la unidad que compra
function unidad(html) {
    const m = /<th[^>]*>Tel(?:&#233;|é)fono<\/th>\s*<\/tr>\s*<tr[^>]*>([\s\S]*?)<\/tr>/i.exec(html);
    const c = m ? [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x => limpio(x[1])) : [];
    return { direccion: c[2] || '', telefono: c[3] || '' };
}

// Orden de confianza: lugar de entrega, organismo, dirección de la unidad, recepción de papeles, teléfono
function ubicar({ entrega, organismo, direccion, recepcion, telefono }) {
    const halladas = entrega.map(e => provinciaDe(e.lugar) || provinciaDe(e.obs) || lugarConocido(e.lugar + ' ' + e.obs)).filter(Boolean);
    // Si entrega en varios lados, alcanza con que uno sea de nuestra zona
    const deEntrega = halladas.find(p => p === 'Buenos Aires' || p === 'CABA') || halladas[0];
    return deEntrega || provinciaDeOrganismo(organismo)
        || provinciaDe(direccion) || lugarConocido(direccion)
        || provinciaDe(recepcion) || lugarConocido(recepcion)
        || provinciaDeTelefono(telefono) || 'Nación';
}

const numeroDe = (html) => (/N.mero de proceso (\S+) N.mero de expediente/i.exec(limpio(html)) || [])[1];

// La ficha trae el objeto completo y los lugares. htmlRenglon es la ficha con el primer renglón abierto.
// El portal no publica montos (ni en la ficha ni en los renglones): presupuesto queda en null salvo que aparezca
function completar(fila, html, htmlRenglon) {
    const t = limpio(html);
    const objeto = (/Objeto de la contrataci.n\s*(.*?)\s*Procedimiento de selecci.n/.exec(t) || [])[1];
    const recepcion = spans(html, '_lblLugarRecepcionFisica')[0] || '';
    const { direccion, telefono } = unidad(html);
    const entrega = entregas(htmlRenglon);
    const monto = /(?:Monto|Presupuesto) (?:estimado|oficial)(?: total)?\s*:?\s*\$\s*([\d.]+(?:,\d+)?)/i.exec(t);
    if (objeto) fila.objeto = objeto.trim().slice(0, 500);
    fila.jurisdiccion = ubicar({ entrega, organismo: fila.organismo, direccion, recepcion, telefono });
    const texto = entrega[0] ? [...new Set([entrega[0].lugar, entrega[0].obs])].filter(Boolean).join(' — ') : (direccion || recepcion);
    if (texto) fila.lugar = texto.slice(0, 300);
    if (monto) fila.presupuesto = parseFloat(monto[1].replace(/\./g, '').replace(',', '.')) || null;
}

// Pide la ficha con el primer renglón abierto, que es donde está el lugar de entrega
async function abrirRenglon(pedir, ficha) {
    const boton = /__doPostBack\((?:&#39;|')([^&']*\$lnkVerItem)(?:&#39;|')/.exec(ficha.html);
    if (!boton) return '';
    const r = await pedir(ficha.url, new URLSearchParams({ ...ocultos(ficha.html), __EVENTTARGET: boton[1], __EVENTARGUMENT: '' }));
    return r.html;
}

// Total de resultados y filas de la primera página. Si no se puede leer, mejor fallar que decir "no hay nada"
function primeraPagina(html) {
    const hallado = /Se han encontrado\s*\(?\s*(\d+)/i.exec(limpio(html));
    if (!hallado) throw new Error('COMPR.AR no devolvió la lista de resultados: ' + CAMBIO);
    const total = +hallado[1];
    if (total && !leerLista(html).length) throw new Error(`COMPR.AR dice que hay ${total} procesos pero no se pudo leer la tabla: ${CAMBIO}`);
    return total;
}

// interesa(fila): dice si el proceso sirve. Solo de esos se pide la ficha y se devuelven.
// maxFichas: tope de fichas por corrida; los que pasan el tope van con los datos de la lista.
async function leer({ interesa, maxFichas = 150 } = {}) {
    const pedir = sesion();
    await pedir(SITIO);
    const inicio = await pedir(BUSCADOR);
    let pagina = await enviar(pedir, inicio, P + 'btnListarPliegoAvanzado');
    const total = primeraPagina(pagina.html);

    // Fecha de hoy en Argentina, y tope para descartar fechas mal cargadas (año 3015)
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    const limite = (+hoy.slice(0, 4) + 2) + hoy.slice(4);
    const vistos = new Set(), avisos = [];
    let fichas = 0, sinFicha = 0;
    const errores = [];

    for (let n = 1; n <= TOPE_PAGINAS; n++) {
        for (const fila of leerLista(pagina.html)) {
            if (vistos.has(fila.clave)) continue;
            vistos.add(fila.clave);
            if (fila.fechaApertura && (fila.fechaApertura < hoy || fila.fechaApertura > limite)) continue;
            const { boton, ...aviso } = fila;
            if (interesa && !(await interesa(aviso))) continue;
            if (fichas < maxFichas) {
                fichas++;
                try {
                    const ficha = await enviar(pedir, pagina, boton);
                    // Solo se usa la ficha si es del mismo proceso
                    if (!/VistaPreviaPliegoCiudadano/i.test(ficha.url) || numeroDe(ficha.html) !== aviso.numero) throw new Error('otra ficha');
                    aviso.url = ficha.url;
                    let renglon = '';
                    try { renglon = await abrirRenglon(pedir, ficha); } catch (e) { /* sin lugar de entrega: se usa el resto */ }
                    completar(aviso, ficha.html, renglon);
                } catch (e) { sinFicha++; /* queda con los datos de la lista */ }
            }
            avisos.push(aviso);
        }
        if (!pagina.html.includes(`Page$${n + 1}&#39;`)) break;
        // Si falla una página se devuelve lo que ya se juntó, avisando que está incompleto
        try {
            pagina = await enviar(pedir, pagina, GRILLA, `Page$${n + 1}`);
            if (!leerLista(pagina.html).length) throw new Error('vino sin procesos');
        } catch (e) {
            errores.push(`la lista quedó incompleta en la página ${n + 1} (${e.message})`);
            break;
        }
    }
    if (total && !vistos.size) throw new Error('COMPR.AR no dejó leer ningún proceso: ' + CAMBIO);
    if (sinFicha) errores.push(`${sinFicha} fichas no se pudieron abrir`);
    avisos.sort((a, b) => String(a.fechaApertura).localeCompare(String(b.fechaApertura)));
    return { leidos: vistos.size, avisos, errores };
}

module.exports = { leer, leerLista, provinciaDe, completar, primeraPagina };
