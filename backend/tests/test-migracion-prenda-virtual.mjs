// Prueba ESTÁTICA de la migración de MI VESTIDOR (I6):
//   backend/sql/2026-12-07_prenda_virtual.sql
//
// Ejecutar desde backend/:  node tests/test-migracion-prenda-virtual.mjs
//
// LIMITACIÓN: no ejecuta SQL ni se conecta a ninguna base de datos (en este
// equipo no hay PostgreSQL y está prohibido usar Neon). Analiza el texto del
// archivo: estructura de la transacción, ausencia de órdenes destructivas,
// orden «comprobar → crear → verificar», los tres caminos de la comprobación
// previa (no existe / compatible / incompatible) y que la lista de lo que se
// comprueba coincide EXACTAMENTE con el CREATE TABLE (columnas, tipos,
// NOT NULL, valores por defecto, claves, CHECK) y con las columnas que usa el
// backend. Que PostgreSQL acepte el PL/pgSQL y se comporte así solo se
// confirma ejecutándolo en una COPIA de la base de datos (pasos en el informe
// de I6).

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const sql = readFileSync(ruta('../sql/2026-12-07_prenda_virtual.sql'), 'utf8')
const rutaAdmin = readFileSync(ruta('../src/routes/prendasVirtualesAdmin.js'), 'utf8')
const servicio = readFileSync(ruta('../src/services/prendasVirtuales.js'), 'utf8')

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  if (condicion) console.log(`OK    - ${nombre}`)
  else {
    fallos += 1
    console.log(`FALLO - ${nombre}${detalle ? ` :: ${detalle}` : ''}`)
  }
}

// ---------------------------------------------------------------------------
// Analizador mínimo: quita comentarios «--» y separa sentencias por «;» fuera
// de cadenas '…' y de bloques $etiqueta$…$etiqueta$.
// ---------------------------------------------------------------------------
function analizar(texto) {
  const sentencias = []
  let actual = ''
  let i = 0
  let comillasAbiertas = false
  let dolarAbierto = null
  while (i < texto.length) {
    const c = texto[i]
    if (dolarAbierto) {
      if (texto.startsWith(dolarAbierto, i)) {
        actual += dolarAbierto
        i += dolarAbierto.length
        dolarAbierto = null
      } else {
        actual += c
        i += 1
      }
      continue
    }
    if (comillasAbiertas) {
      actual += c
      if (c === "'" && texto[i + 1] === "'") { actual += "'"; i += 2; continue }
      if (c === "'") comillasAbiertas = false
      i += 1
      continue
    }
    if (c === '-' && texto[i + 1] === '-') {
      while (i < texto.length && texto[i] !== '\n') i += 1
      continue
    }
    if (c === "'") { comillasAbiertas = true; actual += c; i += 1; continue }
    if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(texto.slice(i))
      if (m) { dolarAbierto = m[0]; actual += m[0]; i += m[0].length; continue }
    }
    if (c === ';') {
      if (actual.trim()) sentencias.push(actual.trim())
      actual = ''
      i += 1
      continue
    }
    actual += c
    i += 1
  }
  return { sentencias, resto: actual.trim(), comillasAbiertas, dolarAbierto }
}

// Texto sin cadenas '…' (para buscar palabras clave sin falsos positivos).
const sinCadenas = (s) => s.replace(/'(?:[^']|'')*'/g, "''")
// Cuerpo de un bloque $etiqueta$…$etiqueta$.
const cuerpoDolar = (s, etiqueta) => {
  const m = new RegExp(`\\$${etiqueta}\\$([\\s\\S]*?)\\$${etiqueta}\\$`).exec(s)
  return m ? m[1] : null
}
// Parte de un texto entre dos marcas.
const entre = (s, desde, hasta) => {
  const i = s.indexOf(desde)
  const j = s.indexOf(hasta, i + desde.length)
  return i < 0 || j < 0 ? '' : s.slice(i + desde.length, j)
}
// Divide por comas de primer nivel (fuera de paréntesis y cadenas).
const dividirComas = (s) => {
  const partes = []
  let nivel = 0
  let actual = ''
  let cadena = false
  for (const c of s) {
    if (c === "'") cadena = !cadena
    if (!cadena) {
      if (c === '(') nivel += 1
      if (c === ')') nivel -= 1
      if (c === ',' && nivel === 0) { partes.push(actual.trim()); actual = ''; continue }
    }
    actual += c
  }
  if (actual.trim()) partes.push(actual.trim())
  return partes
}
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const { sentencias, resto, comillasAbiertas, dolarAbierto } = analizar(sql)

console.log('\n--- Estructura de la transacción ---')
comprobar('cadenas y bloques $…$ bien cerrados', !comillasAbiertas && !dolarAbierto && resto === '', `resto=${resto.slice(0, 60)}`)
const tipoSentencia = (s) => {
  const t = s.replace(/\s+/g, ' ').toUpperCase()
  if (t === 'BEGIN') return 'BEGIN'
  if (t === 'COMMIT') return 'COMMIT'
  if (t.startsWith('CREATE FUNCTION PG_TEMP.PRENDA_VIRTUAL_INCOMPATIBILIDADES(')) return 'FUNCION_TEMPORAL'
  if (t.startsWith('DO $PREVIA$')) return 'DO_PREVIA'
  if (t.startsWith('CREATE TABLE IF NOT EXISTS PRENDA_VIRTUAL (')) return 'CREATE_TABLE'
  if (t.startsWith('DO $POSTERIOR$')) return 'DO_POSTERIOR'
  if (t === 'DROP FUNCTION PG_TEMP.PRENDA_VIRTUAL_INCOMPATIBILIDADES(REGCLASS)') return 'DROP_FUNCION_TEMPORAL'
  return `OTRA: ${t.slice(0, 60)}`
}
const orden = sentencias.map(tipoSentencia)
const esperadoOrden = ['BEGIN', 'FUNCION_TEMPORAL', 'DO_PREVIA', 'CREATE_TABLE', 'DO_POSTERIOR', 'DROP_FUNCION_TEMPORAL', 'COMMIT']
comprobar('sentencias en orden: BEGIN → función temporal → comprobación previa → CREATE → verificación → DROP de la temporal → COMMIT',
  iguales(orden, esperadoOrden), JSON.stringify(orden))
comprobar('una sola transacción (un BEGIN y un COMMIT, sin ROLLBACK/SAVEPOINT/COMMIT intermedios)',
  orden.filter((o) => o === 'BEGIN').length === 1 && orden.filter((o) => o === 'COMMIT').length === 1 &&
  !/\b(ROLLBACK|SAVEPOINT|END TRANSACTION)\b/i.test(sinCadenas(sentencias.join('\n'))))
comprobar('sin metacomandos de psql (\\set, \\i…): sirve también en el editor de Neon', !/^\s*\\/m.test(sentencias.join('\n')))

console.log('\n--- Nada destructivo ---')
// Sin cadenas y sin los comentarios «--» que quedan dentro de los bloques $…$.
const codigo = sinCadenas(sentencias.join(';\n')).replace(/--.*$/gm, '')
const destructivas = [...codigo.matchAll(/\b(DROP|ALTER|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|RENAME)\b[^;\n]*/gi)]
  .map((m) => m[0].trim())
  .filter((t) => !/^DELETE (CASCADE|SET NULL)/i.test(t) && !/^UPDATE (CASCADE|SET NULL)/i.test(t)) // «ON DELETE CASCADE»
  .filter((t) => t !== 'DROP FUNCTION pg_temp.prenda_virtual_incompatibilidades(regclass)')
comprobar('ninguna orden DROP/ALTER/TRUNCATE/DELETE/UPDATE/INSERT/GRANT/REVOKE/RENAME (salvo borrar la función TEMPORAL)',
  destructivas.length === 0, JSON.stringify(destructivas))
comprobar('el único DROP es de la función de pg_temp, y va después de la verificación',
  orden.indexOf('DROP_FUNCION_TEMPORAL') > orden.indexOf('DO_POSTERIOR'))
const funcion = cuerpoDolar(sql, 'funcion') ?? ''
const previa = cuerpoDolar(sql, 'previa') ?? ''
const posterior = cuerpoDolar(sql, 'posterior') ?? ''
comprobar('la función de comprobación solo lee el catálogo del sistema (sin CREATE/COMMENT/EXECUTE)',
  funcion.length > 0 && !/\b(CREATE|COMMENT|EXECUTE|DROP|ALTER)\b/i.test(sinCadenas(funcion)))
comprobar('la comprobación previa no crea ni modifica nada (sin CREATE/COMMENT/EXECUTE/DROP/ALTER)',
  previa.length > 0 && !/\b(CREATE|COMMENT|EXECUTE|DROP|ALTER)\b/i.test(sinCadenas(previa)))
comprobar('la función es temporal (pg_temp) y está calificada en cada uso',
  [...sql.matchAll(/prenda_virtual_incompatibilidades/g)].length === [...sql.matchAll(/pg_temp\.prenda_virtual_incompatibilidades/g)].length)

console.log('\n--- Caminos de la comprobación previa ---')
const previaSin = sinCadenas(previa)
comprobar('toma un bloqueo de transacción (dos ejecuciones simultáneas no se pisan)', /pg_advisory_xact_lock\(/.test(previa))
comprobar('busca prenda_virtual en el esquema actual (current_schema)', /current_schema\(\)/.test(previa) && /n\.nspname = esquema AND c\.relname = 'prenda_virtual'/.test(previa))
comprobar('sin esquema actual → aborta', /IF esquema IS NULL THEN\s+RAISE EXCEPTION/.test(previa))
const caminoNoExiste = entre(previa, 'IF existente IS NULL THEN', 'RETURN;')
comprobar('NO EXISTE: marca «no», avisa «se creará» y sale sin tocar nada',
  /set_config\('storemansion\.prenda_virtual_existia', 'no', true\)/.test(caminoNoExiste) && /se creará/.test(caminoNoExiste))
comprobar('NO EXISTE en el esquema actual pero sí en otro del search_path → aborta',
  /to_regclass\('prenda_virtual'\)/.test(caminoNoExiste) && /IF visible IS NOT NULL THEN\s+RAISE EXCEPTION/.test(caminoNoExiste))
comprobar('EXISTE y no es una tabla normal → aborta', /IF clase <> 'r' THEN\s+RAISE EXCEPTION/.test(previa))
comprobar('EXISTE: se compara con la función de compatibilidad', /problemas := pg_temp\.prenda_virtual_incompatibilidades\(existente::regclass\)/.test(previa))
const abortoIncompatible = entre(previa, 'IF cardinality(problemas) > 0 THEN', 'END IF;')
comprobar('INCOMPATIBLE → RAISE EXCEPTION 42P07 con mensaje claro, lista de diferencias y sugerencia',
  /RAISE EXCEPTION/.test(abortoIncompatible) && /ERRCODE = '42P07'/.test(abortoIncompatible) &&
  /NO es compatible/.test(abortoIncompatible) && /No se ha modificado nada/.test(abortoIncompatible) &&
  /DETAIL\s+= '- ' \|\| array_to_string\(problemas/.test(abortoIncompatible) && /nunca borra ni modifica/.test(abortoIncompatible))
const trasAborto = previa.slice(previa.indexOf(abortoIncompatible) + abortoIncompatible.length)
comprobar('COMPATIBLE: marca «si» y solo avisa (NOTICE), sin modificar',
  /set_config\('storemansion\.prenda_virtual_existia', 'si', true\)/.test(trasAborto) && /RAISE NOTICE '[^']*no se modifica nada\.'/.test(trasAborto))
comprobar('todos los abortos de la previa dicen «No se ha modificado nada»',
  [...previa.matchAll(/RAISE EXCEPTION USING[\s\S]*?;/g)].every((m) => /No se ha modificado nada/.test(m[0])) &&
  [...previa.matchAll(/RAISE EXCEPTION/g)].length === 4)
comprobar('la marca es local a la transacción (set_config(…, true))', ![...previaSin.matchAll(/set_config\([^)]*\)/g)].some((m) => !/, true\)$/.test(m[0])))
comprobar('CREATE TABLE conserva IF NOT EXISTS (con tabla compatible no hace nada)', orden.includes('CREATE_TABLE'))

console.log('\n--- Verificación posterior y comentarios ---')
comprobar('tras crear, se vuelve a comprobar la tabla resultante y se aborta si no la supera',
  /pg_temp\.prenda_virtual_incompatibilidades\(\s*to_regclass\(format\('%I\.%I', current_schema\(\), 'prenda_virtual'\)\)\)/.test(posterior) &&
  /IF cardinality\(problemas\) > 0 THEN\s+RAISE EXCEPTION/.test(posterior))
const bloqueComentarios = entre(posterior, "IF current_setting('storemansion.prenda_virtual_existia', true) = 'no' THEN", 'END IF;')
comprobar('los COMMENT solo se aplican si la tabla se creó en esta ejecución',
  /COMMENT ON TABLE prenda_virtual/.test(bloqueComentarios) && /COMMENT ON COLUMN prenda_virtual\.version/.test(bloqueComentarios) &&
  [...sinCadenas(sql.replace(/--.*$/gm, '')).matchAll(/COMMENT ON/g)].length === 2)

console.log('\n--- La comprobación coincide con el CREATE TABLE ---')
const crear = sentencias.find((s) => tipoSentencia(s) === 'CREATE_TABLE')
const cuerpo = crear.slice(crear.indexOf('(') + 1, crear.lastIndexOf(')'))
const definiciones = dividirComas(cuerpo)
const TIPOS = [
  [/^SERIAL\b/i, 'integer'], [/^INTEGER\b/i, 'integer'], [/^VARCHAR\((\d+)\)/i, 'character varying($1)'],
  [/^TEXT\b/i, 'text'], [/^JSONB\b/i, 'jsonb'], [/^BOOLEAN\b/i, 'boolean'], [/^CHAR\((\d+)\)/i, 'character($1)'],
  [/^TIMESTAMPTZ\b/i, 'timestamp with time zone'],
]
const columnasCreate = []
const fkCreate = []
const checksCreate = []
let unicoCreate = null
for (const d of definiciones) {
  const plano = d.replace(/\s+/g, ' ')
  const mUnico = /^CONSTRAINT (\w+) UNIQUE \(([^)]+)\)$/i.exec(plano)
  if (mUnico) { unicoCreate = mUnico[2].split(',').map((x) => x.trim()).sort(); continue }
  const [nombre, ...resto] = plano.split(' ')
  const def = resto.join(' ')
  const tipo = TIPOS.find(([re]) => re.test(def))
  const tipoPg = tipo ? def.match(tipo[0])[0].replace(tipo[0], tipo[1]) : `¿${def}?`
  columnasCreate.push({
    columna: nombre,
    tipo: tipoPg,
    no_nulo: /\bNOT NULL\b|\bPRIMARY KEY\b/i.test(def),
    con_defecto: /\bDEFAULT\b|^SERIAL\b/i.test(def),
    clavePrimaria: /\bPRIMARY KEY\b/i.test(def),
  })
  const mFk = /REFERENCES (\w+)\((\w+)\) ON DELETE (CASCADE|SET NULL)/i.exec(def)
  if (mFk) fkCreate.push({ columna: nombre, tabla_ref: mFk[1], columna_ref: mFk[2], al_borrar: mFk[3].toUpperCase() === 'CASCADE' ? 'c' : 'n' })
  for (const m of def.matchAll(/CONSTRAINT (\w+) CHECK/gi)) checksCreate.push({ nombre: m[1], columna: nombre })
}
const columnasFuncion = [...entre(funcion, '-- a)', 'LOOP').matchAll(/\('(\w+)',\s*'([^']+)',\s*(true|false),\s*(true|false)\)/g)]
  .map((m) => ({ columna: m[1], tipo: m[2], no_nulo: m[3] === 'true', con_defecto: m[4] === 'true' }))
comprobar('mismas columnas, en el mismo orden (15)', iguales(columnasFuncion.map((c) => c.columna), columnasCreate.map((c) => c.columna)) && columnasCreate.length === 15,
  `${columnasFuncion.map((c) => c.columna)} | ${columnasCreate.map((c) => c.columna)}`)
for (const c of columnasCreate) {
  const f = columnasFuncion.find((x) => x.columna === c.columna)
  comprobar(`columna ${c.columna}: tipo «${c.tipo}», NOT NULL=${c.no_nulo}, por defecto=${c.con_defecto}`,
    f && f.tipo === c.tipo && f.no_nulo === c.no_nulo && f.con_defecto === c.con_defecto, JSON.stringify(f))
}
const pk = columnasCreate.filter((c) => c.clavePrimaria).map((c) => c.columna)
comprobar('clave primaria comprobada = la del CREATE', iguales(pk, ['id_prenda_virtual']) && /= ARRAY\['id_prenda_virtual'\]/.test(funcion))
comprobar('índice único comprobado = UNIQUE (id_producto, id_color) del CREATE (exacto, sin condición)',
  iguales(unicoCreate, ['id_color', 'id_producto']) && /= ARRAY\['id_color', 'id_producto'\]/.test(funcion) &&
  /i\.indpred IS NULL AND i\.indexprs IS NULL AND i\.indnatts = 2/.test(funcion))
const fkFuncion = [...entre(funcion, '-- e)', 'LOOP').matchAll(/\('(\w+)',\s*'(\w+)',\s*'(\w+)',\s*'(\w)'\)/g)]
  .map((m) => ({ columna: m[1], tabla_ref: m[2], columna_ref: m[3], al_borrar: m[4] }))
comprobar('claves foráneas comprobadas = las del CREATE (tabla, columna y ON DELETE)', iguales(fkFuncion, fkCreate) && fkCreate.length === 4,
  `${JSON.stringify(fkFuncion)} | ${JSON.stringify(fkCreate)}`)
const checksFuncion = [...entre(funcion, '-- f)', 'LOOP').matchAll(/\('(prenda_virtual_\w+)',\s*'(\w+)'\)/g)].map((m) => ({ nombre: m[1], columna: m[2] }))
comprobar('restricciones CHECK comprobadas = las del CREATE (nombre y columna)', iguales(checksFuncion, checksCreate) && checksCreate.length === 5,
  `${JSON.stringify(checksFuncion)} | ${JSON.stringify(checksCreate)}`)
comprobar('columnas adicionales: solo se rechazan las obligatorias sin valor por defecto',
  /a\.attnotnull AND NOT a\.atthasdef AND a\.attidentity = '' AND a\.attgenerated = ''/.test(funcion) && /<> ALL \(esperadas\)/.test(funcion))
comprobar("las diferencias se acumulan con array_append (no «text[] || 'literal'»)", !/problemas := problemas \|\|/.test(funcion))

console.log('\n--- Coherencia con el backend ---')
const insert = /INSERT INTO prenda_virtual\s*\(([^)]+)\)/.exec(rutaAdmin)
const columnasInsert = insert ? insert[1].split(',').map((x) => x.trim()) : []
const nombres = new Set(columnasCreate.map((c) => c.columna))
comprobar('el INSERT del panel solo usa columnas que existen', columnasInsert.length === 9 && columnasInsert.every((c) => nombres.has(c)), columnasInsert.join(','))
const omitidas = columnasCreate.filter((c) => !columnasInsert.includes(c.columna) && c.no_nulo)
comprobar('toda columna obligatoria que el INSERT omite tiene valor por defecto (y la comprobación lo exige)',
  omitidas.every((c) => c.con_defecto && columnasFuncion.find((f) => f.columna === c.columna)?.con_defecto), omitidas.map((c) => c.columna).join(','))
const usadasLectura = ['id_prenda_virtual', 'id_producto', 'id_color', 'tipo', 'textura_url', 'version', 'version_preparacion', 'sha256_foto', 'informe', 'activa', 'fecha_actualizacion', 'anclajes']
comprobar('las columnas que leen el panel, el catálogo y la ruta pública están en la tabla', usadasLectura.every((c) => nombres.has(c) && (rutaAdmin + servicio).includes(c)))
comprobar('ON CONFLICT del backend usa exactamente el índice único comprobado', /ON CONFLICT \(id_producto, id_color\)/.test(rutaAdmin))

console.log('\n--- I4: auditoría de creación y reemplazo ---')
const colActualizado = columnasCreate.find((c) => c.columna === 'actualizado_por')
comprobar('actualizado_por: INTEGER opcional (NULL al crear) → usuario(id_usuario) ON DELETE SET NULL',
  colActualizado?.tipo === 'integer' && !colActualizado.no_nulo && !colActualizado.con_defecto &&
  fkCreate.some((f) => f.columna === 'actualizado_por' && f.tabla_ref === 'usuario' && f.columna_ref === 'id_usuario' && f.al_borrar === 'n'))
// Se evalúa la función tal como está escrita en la ruta, sin importar el
// módulo (que cargaría la configuración de la base de datos).
const fuenteSql = /export const sqlRegistrarPrenda = (\(puedeReemplazar\) => `[\s\S]*?`)\n\n/.exec(rutaAdmin)
comprobar('la ruta define sqlRegistrarPrenda', Boolean(fuenteSql))
const sqlRegistrarPrenda = new Function(`return ${fuenteSql?.[1] ?? '() => ""'}`)()
const conActualizar = sqlRegistrarPrenda(true)
const soloCrear = sqlRegistrarPrenda(false)
const setUpdate = entre(conActualizar, 'DO UPDATE SET', 'RETURNING')
comprobar('reemplazo: DO UPDATE registra actualizado_por con el usuario de la sesión', /actualizado_por = EXCLUDED\.creado_por/.test(setUpdate))
comprobar('reemplazo: DO UPDATE NO toca creado_por', !/(^|[\s,])creado_por\s*=/.test(setUpdate))
comprobar('crear: el INSERT no da valor a actualizado_por (queda NULL)', !/actualizado_por/.test(entre(conActualizar, 'INSERT INTO prenda_virtual', 'ON CONFLICT')))
comprobar('sin Productos:Actualizar: ON CONFLICT DO NOTHING (nunca puede reemplazar) y sin DO UPDATE',
  /ON CONFLICT \(id_producto, id_color\) DO NOTHING/.test(soloCrear) && !/DO UPDATE/.test(soloCrear))
comprobar('ambas variantes devuelven creado_por y actualizado_por', [conActualizar, soloCrear].every((q) => /RETURNING[\s\S]*creado_por, actualizado_por/.test(q)))

if (fallos === 0) {
  console.log('\n=== RESULTADO MIGRACIÓN prenda_virtual (análisis estático, SIN base de datos): TODO OK ===')
} else {
  console.log(`\n=== RESULTADO MIGRACIÓN prenda_virtual (análisis estático): ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
