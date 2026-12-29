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

function clasificar(texto, rubros) {
    const t = normalizar(texto).replace(NOMBRES_ORGANISMO, ' ').replace(/ +/g, ' ').trim();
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

const HOY = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');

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

const esNacion = (op) => normalizar(op.jurisdiccion) === 'nacion';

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
function evaluar(op, ctx) {
    const { sociedades, inscripciones, socRubros } = ctx;
    const zona = zonaDe(op);
    // Solo las compras municipales piden alta en el municipio
    const municipioId = esNacion(op) || zona.tipo === 'fuera' ? null : op.municipio_id;
    const porSociedad = sociedades.map(s => {
        const sr = socRubros.find(x => x.sociedad_id === s.id && x.rubro_id === op.rubro_id);
        // Solo cuenta la actividad inscripta: el estatuto solo no alcanza para presentarse
        const puedeRubro = !!sr && sr.respaldo === 'fiscal';
        const ins = municipioId
            ? inscripciones.find(i => i.sociedad_id === s.id && i.municipio_id === municipioId)
            : null;
        const diasVto = ins && ins.fecha_vto && !ins.sin_vto ? diasHasta(ins.fecha_vto) : null;
        const vencida = diasVto !== null && diasVto < 0;
        let alta = 'sin-alta';
        if (ins && ins.estado === 'inscripto') alta = vencida ? 'vencida' : 'vigente';
        else if (ins && ins.estado === 'por-iniciar') alta = 'en-tramite';
        // Provincia, Nación y CABA no dependen del alta municipal
        if (!municipioId) alta = 'no-aplica';

        let situacion = 'no';
        if (puedeRubro && (alta === 'vigente' || alta === 'no-aplica')) situacion = 'lista';
        else if (puedeRubro) situacion = 'sin-alta';
        else if (alta === 'vigente') situacion = 'sin-rubro';
        if (zona.tipo === 'fuera' && puedeRubro) situacion = 'fuera-zona';

        return {
            sociedadId: s.id, situacion, alta, diasVto,
            respaldo: sr ? sr.respaldo : 'sin-respaldo', vendio: !!(sr && sr.vendio)
        };
    });

    const listas = porSociedad.filter(p => p.situacion === 'lista');
    const sinAlta = porSociedad.filter(p => p.situacion === 'sin-alta');
    const dias = diasHasta(op.fecha_apertura);

    // Puntaje 0-100. Cada parte se explica en `razones`, que es lo que ve la persona.
    let puntaje = 0;
    const razones = [];
    if (op.rubro_id) { puntaje += 30; razones.push({ ok: true, texto: 'Es de un rubro que vendemos' }); }
    else razones.push({ ok: false, texto: 'No reconozco el rubro' });

    if (listas.length) {
        puntaje += 30;
        razones.push({ ok: true, texto: listas.length === 1 ? 'Hay una sociedad lista para presentarse' : `Hay ${listas.length} sociedades listas para presentarse` });
        if (listas.some(l => l.vendio)) { puntaje += 5; razones.push({ ok: true, texto: 'Ya vendimos este rubro' }); }
    } else if (sinAlta.length) {
        puntaje += 10;
        const enTramite = sinAlta.some(s => s.alta === 'en-tramite');
        razones.push({ ok: false, texto: enTramite ? 'El alta en este municipio está en trámite' : 'Falta el alta de proveedor en este municipio' });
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

    return { puntaje: Math.max(0, Math.min(100, puntaje)), razones, porSociedad, dias };
}

module.exports = { normalizar, crearUbicador, clasificar, zonaDe, evaluar, diasHasta, aparece };
