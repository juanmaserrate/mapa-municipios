// ============================================================
// Radar: entender un aviso de licitación
// ============================================================
// Cuatro preguntas por cada aviso:
//   1. ¿De qué municipio es?   -> ubicarMunicipio()
//   2. ¿De qué rubro es?       -> clasificar()
//   3. ¿Es de nuestra zona?    -> zonaDe()
//   4. ¿Con qué sociedad vamos y qué tan buena es la oportunidad? -> evaluar()
// No hay IA acá: son reglas que se pueden leer y corregir.

function normalizar(texto) {
    return String(texto || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Cómo escribe Comercial los municipios vs. cómo se llaman de verdad
const ALIAS = {
    'alte brown': 'almirante brown', 'brown': 'almirante brown', 'adrogue': 'almirante brown',
    'lomas': 'lomas de zamora', 'varela': 'florencio varela', 'fcio varela': 'florencio varela',
    'gral pueyrredon': 'general pueyrredon', 'mar del plata': 'general pueyrredon', 'mgp': 'general pueyrredon',
    'gral rodriguez': 'general rodriguez', 'gral san martin': 'general san martin', 'san martin': 'general san martin',
    'e echeverria': 'esteban echeverria', 'echeverria': 'esteban echeverria',
    'ciudad de buenos aires': 'caba', 'ciudad autonoma de buenos aires': 'caba', 'gcba': 'caba', 'bac': 'caba',
    'vte lopez': 'vicente lopez', 'pte peron': 'presidente peron', 'tres de febrero': '3 de febrero',
    'jose c paz': 'jose c paz', 'matanza': 'la matanza',
    'gonzales chaves': 'adolfo gonzales chaves', 'gonzalez chaves': 'adolfo gonzales chaves', 'a gonzales chaves': 'adolfo gonzales chaves'
};

// Frases que tienen nombre de municipio adentro pero no hablan de ese municipio
// ("Artillería de Campaña" no es Campana, "Brigada de Monte" no es Monte)
const NO_ES_MUNICIPIO = /campaña|\b(brigada|br|bde) (de )?(monte|mte)\b|\bl[ií]nea (general|gral\.?) (belgrano|san mart[ií]n|urquiza|roca|mitre|sarmiento)\b/gi;

const RUIDO = /\b(municipalidad|municipio|mun|partido|de la|del|de|consejo escolar|ce|gob|gobierno|pcia|provincia|bs as|buenos aires)\b/g;

function crearUbicador(municipios) {
    const porNombre = new Map();
    for (const m of municipios) porNombre.set(normalizar(m.nombre), m.id);
    // Los nombres más largos primero: "General Rodriguez" antes que "Rodriguez"
    const nombres = [...porNombre.keys()].sort((a, b) => b.length - a.length);

    return function ubicarMunicipio(...textos) {
        for (const crudo of textos) {
            const t = normalizar(String(crudo || '').normalize('NFC').replace(NO_ES_MUNICIPIO, ' '));
            if (!t) continue;
            if (porNombre.has(t)) return porNombre.get(t);
            const limpio = t.replace(RUIDO, ' ').replace(/\s+/g, ' ').trim();
            if (porNombre.has(limpio)) return porNombre.get(limpio);
            if (ALIAS[limpio] && porNombre.has(ALIAS[limpio])) return porNombre.get(ALIAS[limpio]);
            for (const [alias, real] of Object.entries(ALIAS)) {
                if (new RegExp('\\b' + alias + '\\b').test(t) && porNombre.has(real)) return porNombre.get(real);
            }
            // Palabra completa, nunca "includes": Pila no es Pilar
            for (const n of nombres) {
                if (n.length >= 5 && new RegExp('\\b' + n.replace(/ /g, '\\s+') + '\\b').test(t)) return porNombre.get(n);
            }
        }
        return null;
    };
}

// Una palabra del rubro coincide si aparece como palabra (o frase) entera.
// "pan" no tiene que entrar por "pantalla".
function aparece(textoNorm, palabra) {
    const p = normalizar(palabra);
    if (!p) return false;
    // Permite plural simple: vianda/viandas, alimento/alimentos
    return new RegExp('(^| )' + p.replace(/ /g, ' +') + '(s|es)?( |$)').test(textoNorm);
}

// Devuelve el rubro que mejor explica el aviso, y con qué palabras entró.
// Nombres de organismos que tienen palabras de rubro pero no dicen qué se compra
const NOMBRES_ORGANISMO = /administracion nacional de medicamentos alimentos y tecnologia medica|suministros logistica y arquitectura/g;

// Los correos y las páginas web no dicen qué se compra: "compras@aguas.com.ar" no es un comedor
function sinCorreosNiEnlaces(texto) {
    return String(texto || '')
        .replace(/\b[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ')
        .replace(/\b(https?:\/\/|www\.)\S+/gi, ' ')
        .replace(/\b[\w-]+(\.[\w-]+)*\.(com|gob|gov|org|net|edu|mil)(\.[a-z]{2})?\b(\/\S*)?/gi, ' ');
}

function clasificar(texto, rubros) {
    const t = normalizar(sinCorreosNiEnlaces(texto)).replace(NOMBRES_ORGANISMO, ' ').replace(/ +/g, ' ').trim();
    let mejor = null;
    for (const r of rubros) {
        if (r.activo === false) continue;
        if ((r.excluir || []).some(p => aparece(t, p))) continue;
        const coincide = (r.palabras || []).filter(p => aparece(t, p));
        if (!coincide.length) continue;
        // Gana el que más palabras acierta; a igualdad, la frase más larga
        const peso = coincide.length * 10 + Math.max(...coincide.map(c => c.length)) / 10;
        if (!mejor || peso > mejor.peso) mejor = { rubroId: r.id, coincide, peso };
    }
    return mejor ? { rubroId: mejor.rubroId, coincide: mejor.coincide } : { rubroId: null, coincide: [] };
}

// "Hoy" es el día en la Argentina: en hora universal, después de las 21 ya sería mañana
const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const HOY = () => new Date(hoyIso() + 'T00:00:00Z');

function diasHasta(fecha) {
    if (!fecha) return null;
    const txt = fecha instanceof Date ? fecha.toISOString() : String(fecha);
    const d = new Date(txt.slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d)) return null;
    return Math.round((d - HOY()) / 86400000);
}

// ---------- Zona ----------
// Vendemos en la Provincia de Buenos Aires y CABA.
const PROVINCIAS = ['Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy',
    'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis',
    'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];

// Lugares que solos alcanzan para saber la provincia (solo se miran en el nombre del organismo)
const CIUDADES = [
    ['ushuaia', 'Tierra del Fuego'], ['esquel', 'Chubut'], ['comodoro rivadavia', 'Chubut'],
    ['bariloche', 'Río Negro'], ['curuzu cuatia', 'Corrientes'], ['rio gallegos', 'Santa Cruz']
];
// Unidades del Ejército con asiento fijo
const UNIDADES = [
    [/\b(brigada|br) (de )?(monte|mte) iii\b/, 'Chaco'], [/\b(brigada|br) (de )?(monte|mte) xii\b/, 'Misiones'],
    [/\b(brigada|br) (mecanizada|mec) xi\b/, 'Santa Cruz'], [/\b(brigada|br) (blindada|bl) ii\b/, 'Entre Ríos']
];

// Una provincia nombrada en medio de un texto puede ser una calle ("Santa Fe 1234"):
// solo vale si viene con algo que indique que es la provincia.
function provinciaEnTexto(crudo) {
    const conParentesis = String(crudo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const t = normalizar(crudo);
    for (const p of PROVINCIAS) {
        const n = normalizar(p);
        const contexto = new RegExp('\\b(provincia|pcia|gobierno|gob)( de| del)?( la)?( provincia de)? ' + n + '\\b'
            + '|\\b(regional|contrataciones) ' + n + '\\b|\\bescuadron( reforzado)? [0-9]+ ' + n + '\\b');
        if (contexto.test(t) || new RegExp('\\(\\s*' + n + '\\s*\\)').test(conParentesis)) return p;
    }
    const unidad = UNIDADES.find(([re]) => re.test(t));
    return unidad ? unidad[1] : null;
}

const AMBITOS = ['municipio', 'provincia', 'nacion', 'caba'];
const REGISTRO_DE = { provincia: 'pba', nacion: 'sicopro', caba: 'bac' };
const NOMBRE_REGISTRO = { pba: 'Registro de Proveedores PBA', sicopro: 'SICOPRO (Nación)', bac: 'BAC (Ciudad de Buenos Aires)' };

const esNacion = (op) => op.ambito === 'nacion'
    || (!AMBITOS.includes(op.ambito) && (normalizar(op.jurisdiccion) === 'nacion' || op.fuente_id === 'comprar'));

// Organismos que compran con las reglas de la Provincia aunque estén en un municipio:
// hospitales provinciales, Consejos Escolares (dependen de la DGCyE), ministerios, empresas provinciales.
const PROVINCIAL = /\b(consejo escolar|consejos escolares|dgce|dgcye|direccion general de cultura y educacion|direccion gral de cultura y educ\w*|higa|higa|hiac|hie|hiea|hzga|hzge|hsze|hospital (interzonal|zonal|subzonal|provincial)|ministerio|provincia de buenos aires|pcia de buenos aires|pcia de bs as|gobierno de la provincia|pbac|opc|organismo provincial|ioma|aguas bonaerenses|absa|servicio penitenciario bonaerense|policia de la provincia)\b/;

// ¿Con qué reglas se compra? -> 'municipio' | 'provincia' | 'nacion' | 'caba' | null (no se sabe)
// Si una persona lo corrigió en el aviso (op.ambito), eso manda.
function ambitoDe(op) {
    if (AMBITOS.includes(op.ambito)) return op.ambito;
    if (op.fuente_id === 'comprar' || normalizar(op.jurisdiccion) === 'nacion') return 'nacion';
    // Las siglas con puntos ("H.I.G.A.", "D.G.C. y E.") quedan en letras sueltas: se vuelven a juntar
    const t = normalizar((op.jurisdiccion || '') + ' ' + (op.organismo || '')).replace(/\b(\w) (?=\w\b)/g, '$1');
    if (/\b(caba|gcba|ciudad (autonoma )?de buenos aires)\b/.test(t)) return 'caba';
    if (PROVINCIAL.test(t) || op.fuente_id === 'pba-contrataciones') return 'provincia';
    if (op.municipio_id) return 'municipio';
    if (op.fuente_id === 'boletin-pba' || /\b(buenos aires|bs as)\b/.test(t)) return 'provincia';
    return null;
}

// El mismo proceso aunque lo traigan dos fuentes: jurisdicción + número + año.
// Devuelve null si el aviso no tiene número (ahí no se puede asegurar que sea el mismo).
function claseTipo(tipo) {
    const t = normalizar(tipo);
    if (!t) return '';
    if (/priv/.test(t)) return 'priv';
    if (/pub/.test(t)) return 'pub';
    if (/conc/.test(t)) return 'conc';
    if (/direct|cont /.test(t)) return 'dir';
    return 'otro';
}
function numeroProceso(numero, fechaApertura) {
    const s = String(numero || '').trim();
    if (!s) return null;
    const m = s.match(/^\D*0*(\d{1,5})\s*[\/\-]\s*(\d{2}|\d{4})\s*\.?$/);
    if (m) return m[1] + '/' + (m[2].length === 2 ? '20' + m[2] : m[2]);
    const solo = s.match(/^\D*0*(\d{1,5})\s*$/);
    const anio = String(fechaApertura instanceof Date ? fechaApertura.toISOString() : (fechaApertura || '')).slice(0, 4);
    if (solo && /^\d{4}$/.test(anio)) return solo[1] + '/' + anio;
    return normalizar(s).replace(/ /g, '');
}
function claveUnion(a) {
    const n = numeroProceso(a.numero, a.fecha_apertura || a.fechaApertura);
    if (!n) return null;
    const muni = a.municipio_id || a.municipioId;
    const donde = muni ? 'm' + muni
        : normalizar(a.jurisdiccion || a.organismo).replace(RUIDO, ' ').replace(/\s+/g, ' ').trim();
    if (!donde) return null;
    return donde + '|' + n;
}
// Dos avisos con la misma clave son el mismo proceso salvo que digan tipos distintos (pública 5/2026 y privada 5/2026)
function mismoProceso(a, b) {
    const ka = claveUnion(a), kb = claveUnion(b);
    if (!ka || ka !== kb) return false;
    const ta = claseTipo(a.tipo), tb = claseTipo(b.tipo);
    return !ta || !tb || ta === tb;
}

// ¿Dónde es la compra? -> { tipo: 'zona' | 'fuera' | 'incierta', provincia }
function zonaDe(op) {
    const j = normalizar(op.jurisdiccion);
    const fuera = (provincia) => ({ tipo: 'fuera', provincia });
    const zona = (provincia) => ({ tipo: 'zona', provincia });

    // 1. La jurisdicción es directamente otra provincia ("Córdoba", "Gob. Corrientes")
    const solo = j.replace(/^(gobierno|gob|municipalidad|municipio|mun)( de| del)?( la)? /, '').replace(/^(provincia|pcia)( de| del)?( la)? /, '');
    const prov = PROVINCIAS.find(p => normalizar(p) === solo) || provinciaEnTexto(op.jurisdiccion);
    if (prov) return fuera(prov);

    // 2. Dice CABA o Provincia de Buenos Aires, o es de un municipio nuestro
    if (/\b(caba|ciudad (autonoma )?de buenos aires)\b/.test(j)) return zona('CABA');
    if (/\b(buenos aires|bs as|pbac)\b/.test(j)) return zona('Buenos Aires');
    // En las compras de Nación el municipio se deduce del nombre del organismo y no es confiable
    if (op.municipio_id && !esNacion(op)) return zona('Buenos Aires');

    // 3. Pistas en el organismo y en el objeto
    for (const texto of [op.organismo, op.objeto]) {
        const p = provinciaEnTexto(texto);
        if (p) return fuera(p);
    }
    const org = normalizar(op.organismo);
    const objeto = normalizar(op.objeto);
    const ciudad = CIUDADES.find(([c]) => new RegExp('\\b' + c + '\\b').test(org)
        || new RegExp('\\b(intendencia naval|base naval|hospital militar|asiento en) ' + c + '\\b').test(objeto));
    if (ciudad) return fuera(ciudad[1]);

    if (['pba-contrataciones', 'boletin-pba'].includes(op.fuente_id)
        || /\b(pbac|opc|organismo provincial|provincia de buenos aires|pcia de bs as)\b/.test(j + ' ' + org)) return zona('Buenos Aires');
    return { tipo: 'incierta', provincia: null };
}

// Para una oportunidad, qué puede hacer cada sociedad.
//   listas     = inscripta y vigente en ese municipio, y el rubro le corresponde
//   sinAlta    = el rubro le corresponde pero no está inscripta ahí (o venció)
//   sinRubro   = inscripta pero el rubro no figura entre sus actividades
//   fuera-zona = tiene el rubro, pero la compra es en otra provincia
//
// Tres niveles (campo `situacion`):
//   lista            = puede ofertar y adjudicar: rubro + alta vigente que llega a la apertura
//   falta-credencial = puede ofertar, falta la credencial: el trámite está iniciado
//   renovar          = el alta está vigente hoy pero vence antes de la apertura
//   sin-alta / sin-definir / sin-rubro / fuera-zona / no = no puede
function evaluar(op, ctx) {
    const { sociedades, inscripciones, socRubros } = ctx;
    const zona = zonaDe(op);
    const ambito = ambitoDe(op);
    // Sin la lista de registros de Provincia/Nación no se puede juzgar: queda como antes (no aplica)
    const hayRegistros = Array.isArray(ctx.registros);
    const registro = REGISTRO_DE[ambito] || null;
    // Solo las compras municipales piden alta en el municipio
    const municipioId = ambito === 'municipio' && zona.tipo !== 'fuera' ? op.municipio_id : null;
    const diasApertura = diasHasta(op.fecha_apertura);

    const porSociedad = sociedades.map(s => {
        const sr = socRubros.find(x => x.sociedad_id === s.id && x.rubro_id === op.rubro_id);
        // Solo cuenta la actividad inscripta: el estatuto solo no alcanza para presentarse
        const puedeRubro = !!sr && sr.respaldo === 'fiscal';
        let alta = 'sin-alta', diasVto = null, antesDeApertura = null;
        const conVencimiento = (fechaVto, sinVto) => {
            diasVto = fechaVto && !sinVto ? diasHasta(fechaVto) : null;
            if (diasVto !== null && diasVto < 0) return 'vencida';
            // Vigente hoy, pero ¿llega a la apertura?
            if (diasVto !== null && diasApertura !== null && diasApertura >= 0 && diasVto < diasApertura) {
                antesDeApertura = diasApertura - diasVto;
                return 'vence-antes';
            }
            return 'vigente';
        };
        if (zona.tipo === 'fuera') alta = 'no-aplica';
        else if (municipioId) {
            const ins = inscripciones.find(i => i.sociedad_id === s.id && i.municipio_id === municipioId);
            if (ins && ins.estado === 'inscripto') alta = conVencimiento(ins.fecha_vto, ins.sin_vto);
            else if (ins && ins.estado === 'por-iniciar') alta = 'en-tramite';
        } else if (registro && hayRegistros) {
            const reg = ctx.registros.find(r => r.sociedad_id === s.id && r.registro === registro);
            if (reg && reg.estado === 'vigente') alta = conVencimiento(reg.fecha_vto, reg.sin_vto);
            else if (reg && reg.estado === 'en-tramite') alta = 'en-tramite';
        } else if (!hayRegistros && ambito !== 'municipio') alta = 'no-aplica';
        else alta = 'sin-definir';   // no se sabe quién compra, o es municipal sin municipio

        let situacion = 'no';
        if (puedeRubro) {
            situacion = alta === 'vigente' || alta === 'no-aplica' ? 'lista'
                : alta === 'en-tramite' ? 'falta-credencial'
                : alta === 'vence-antes' ? 'renovar'
                : alta === 'sin-definir' ? 'sin-definir' : 'sin-alta';
        } else if (alta === 'vigente') situacion = 'sin-rubro';
        if (zona.tipo === 'fuera' && puedeRubro) situacion = 'fuera-zona';

        return {
            sociedadId: s.id, situacion, alta, diasVto, antesDeApertura,
            respaldo: sr ? sr.respaldo : 'sin-respaldo', vendio: !!(sr && sr.vendio)
        };
    });

    const listas = porSociedad.filter(p => p.situacion === 'lista');
    const conTramite = porSociedad.filter(p => p.situacion === 'falta-credencial');
    const aRenovar = porSociedad.filter(p => p.situacion === 'renovar');
    const sinAlta = porSociedad.filter(p => p.situacion === 'sin-alta' || p.situacion === 'sin-definir');
    const dias = diasApertura;
    const donde = registro ? 'en el ' + NOMBRE_REGISTRO[registro] : 'en este municipio';

    // Puntaje 0-100. Cada parte se explica en `razones`, que es lo que ve la persona.
    let puntaje = 0;
    const razones = [];
    if (op.rubro_id) { puntaje += 30; razones.push({ ok: true, texto: 'Es de un rubro que vendemos' }); }
    else razones.push({ ok: false, texto: 'No reconozco el rubro' });

    if (listas.length) {
        puntaje += 30;
        razones.push({ ok: true, texto: listas.length === 1 ? 'Hay una sociedad lista para presentarse' : `Hay ${listas.length} sociedades listas para presentarse` });
        if (listas.some(l => l.vendio)) { puntaje += 5; razones.push({ ok: true, texto: 'Ya vendimos este rubro' }); }
    } else if (conTramite.length) {
        puntaje += 20;
        razones.push({ ok: false, texto: `Puede ofertar, falta la credencial: el alta ${donde} está en trámite` });
    } else if (aRenovar.length) {
        puntaje += 10;
        const d = Math.min(...aRenovar.map(a => a.antesDeApertura));
        razones.push({ ok: false, texto: `El alta ${donde} vence ${d} día${d === 1 ? '' : 's'} antes de la apertura: hay que renovarla` });
    } else if (sinAlta.length) {
        puntaje += 10;
        razones.push({ ok: false, texto: !ambito ? 'Falta definir la jurisdicción para saber qué alta hace falta'
            : ambito === 'municipio' && !municipioId ? 'Falta indicar de qué municipio es'
            : `Falta el alta de proveedor ${donde}` });
    } else if (op.rubro_id && zona.tipo !== 'fuera') {
        razones.push({ ok: false, texto: 'Ninguna sociedad tiene este rubro habilitado' });
    }

    if (dias !== null) {
        if (dias < 0) { puntaje = Math.min(puntaje, 15); razones.push({ ok: false, texto: 'La apertura ya pasó' }); }
        else if (dias <= 2) { puntaje += 5; razones.push({ ok: false, texto: dias === 0 ? 'Abre hoy' : `Abre en ${dias} día${dias === 1 ? '' : 's'}: muy justo` }); }
        else if (dias <= 7) { puntaje += 15; razones.push({ ok: true, texto: `Abre en ${dias} días` }); }
        else { puntaje += 20; razones.push({ ok: true, texto: `Abre en ${dias} días: hay tiempo` }); }
    } else razones.push({ ok: false, texto: 'Sin fecha de apertura' });

    const p = Number(op.presupuesto) || 0;
    if (p >= 500e6) { puntaje += 15; razones.push({ ok: true, texto: 'Presupuesto muy grande' }); }
    else if (p >= 100e6) { puntaje += 10; razones.push({ ok: true, texto: 'Presupuesto importante' }); }
    else if (p > 0) puntaje += 5;

    if (zona.tipo === 'fuera') {
        puntaje = Math.min(puntaje, 25);
        razones.unshift({ ok: false, texto: `Es en ${zona.provincia}, fuera de nuestra zona` });
    } else if (zona.tipo === 'incierta') {
        razones.push({ ok: false, texto: esNacion(op) ? 'Es de Nación: confirmar el lugar de entrega' : 'Confirmar el lugar de entrega' });
    }

    return { puntaje: Math.max(0, Math.min(100, puntaje)), razones, porSociedad, dias, ambito, registro, zona: zona.tipo };
}

module.exports = { normalizar, crearUbicador, clasificar, zonaDe, evaluar, diasHasta, aparece, hoyIso,
    ambitoDe, claveUnion, mismoProceso, numeroProceso, sinCorreosNiEnlaces, AMBITOS, REGISTRO_DE, NOMBRE_REGISTRO };
