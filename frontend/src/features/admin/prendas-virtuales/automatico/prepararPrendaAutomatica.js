// Preparación AUTOMÁTICA de una prenda para MI VESTIDOR (etapa 3).
// Lógica pura: recibe los píxeles RGBA de la foto de producto y la
// categoría del producto, y devuelve una decisión con sus motivos.
//
//   foto ─► tipo de la categoría ─► silueta (E2) ─► prenda cortada
//        ─► puntos (E2) ─► tipo por geometría ─► política de puntos
//        ─► collage ─► puntos sobre el contorno ─► coherencia (editor E3)
//        ─► anclajes v1 (12 o 13 puntos) ─► geometría sobre cuerpos de
//           referencia ─► textura RGBA
//   ⇒ APROBADA (anclajes + textura) | RECHAZADA (motivos)
//
// Garantías (D2):
// - No hay «revisión»: cualquier motivo rechaza la prenda.
// - Nunca se inventan puntos: los anclajes contienen exactamente las
//   coordenadas medidas por E2; un punto no medido o copiado en espejo
//   rechaza la prenda.
// - Solo una prenda APROBADA trae anclajes y textura.
//
// No usa red, almacenamiento ni APIs del navegador: se ejecuta en un Web
// Worker (trabajadorPreparacion.js) y en las pruebas de Node.

import { obtenerTipoPorCategoria } from "../../../mi-vestidor/tipos/registroTipos.js";
import { extraerSilueta, GRAVEDAD } from "../../../mi-vestidor/procesado/silueta.js";
import { proponerPuntosPrenda, tiposConDeteccion } from "../../../mi-vestidor/procesado/proponerPuntos.js";
import { crearEstadoEditor, validarEditor } from "../logica/estadoEditor.js";
import {
  diagnosticarFondo, evaluarContacto, contactoBordes, evaluarPuntos, evaluarPuntosEnContorno, evaluarTipoGeometrico,
  motivosCoherencia, PUNTOS_INFORMATIVOS, senalesCollage, TIPO_CAMISETA_OBLIGATORIOS,
} from "./reglasAutomaticas.js";
import { validarGeometria } from "./validacionGeometria.js";
import { crearTexturaRGBA, dimensionesTextura } from "./recorte.js";

export const VERSION_PREPARACION = "e3-auto-1";

export const DECISION = Object.freeze({ APROBADA: "aprobada", RECHAZADA: "rechazada" });

const motivo = (codigo, mensaje) => Object.freeze({ codigo, mensaje });

// Problemas de E2 que, en modo automático, también rechazan (no solo los
// que E2 marca como «bloquea»).
const AVISOS_E2_QUE_RECHAZAN = Object.freeze({
  "varias-piezas": "Hay más de un objeto grande en la foto. Sube una foto con una sola prenda.",
  "foto-inclinada": "Los hombros no están a la misma altura: la foto o la prenda están inclinadas. Sube una foto con la prenda recta.",
});

// E2 calcula su propia validación de 13 puntos: aquí se valida con 12
// obligatorios + cuello informativo, así que ese problema no se usa.
const PROBLEMAS_E2_IGNORADOS = Object.freeze(["puntos-incoherentes"]);

// Puntos con solo x e y (sin confianza ni origen) para el editor: así el
// editor no añade el aviso «puntos sin revisar», que aquí ya rechaza
// evaluarPuntos.
const soloCoordenadas = (puntos, tipo) =>
  Object.fromEntries(tipo.puntos.map((d) => [d.id, puntos?.[d.id] ? { x: puntos[d.id].x, y: puntos[d.id].y } : null]));

/**
 * @param entrada {
 *   imagen:    { width, height, data } RGBA de la foto (la escala que se
 *              analiza; la textura sale de estos mismos píxeles),
 *   categoria: categoryId del catálogo ("camisetas"),
 * }
 * @param opciones { generarTextura = true, anchoTextura = 1024, validarGeometria (pruebas) }
 * @returns {{
 *   version, decision: "aprobada" | "rechazada",
 *   motivos: [{ codigo, mensaje }], avisos: [{ codigo, mensaje }],
 *   tipo: string | null,
 *   anclajes: object | null,   (solo si aprobada)
 *   textura: { width, height, data } | null,   (solo si aprobada)
 *   informe: object            (mediciones de cada paso, para trazabilidad)
 * }}
 */
export function prepararPrendaAutomatica(entrada, opciones = {}) {
  const { generarTextura = true, anchoTextura = 1024, validarGeometria: validar = validarGeometria } = opciones;
  const { imagen, categoria } = entrada ?? {};
  const motivos = [];
  const avisos = [];
  const informe = { version: VERSION_PREPARACION, categoria: categoria ?? null, pasos: {} };
  const inicio = typeof performance !== "undefined" ? performance.now() : Date.now();
  const marcarTiempo = () => {
    informe.ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - inicio);
  };

  const terminar = ({ tipo = null, anclajes = null, textura = null } = {}) => {
    marcarTiempo();
    const aprobada = motivos.length === 0 && anclajes !== null;
    if (!aprobada && !motivos.length) motivos.push(motivo("sin-anclajes", "No se pudo preparar la prenda."));
    return {
      version: VERSION_PREPARACION,
      decision: aprobada ? DECISION.APROBADA : DECISION.RECHAZADA,
      motivos,
      avisos,
      tipo,
      anclajes: aprobada ? anclajes : null,
      textura: aprobada ? textura : null,
      informe,
    };
  };

  // 1. Tipo de prenda: lo declara la categoría del producto.
  const tipo = typeof categoria === "string" ? obtenerTipoPorCategoria(categoria) : null;
  if (!tipo) {
    motivos.push(motivo("categoria-no-compatible", "Esta categoría todavía no es compatible con MI VESTIDOR (solo camisetas de manga corta)."));
    return terminar();
  }
  if (!tiposConDeteccion().includes(tipo.id)) {
    motivos.push(motivo("tipo-sin-deteccion", `El tipo «${tipo.nombre}» no tiene preparación automática.`));
    return terminar({ tipo: tipo.id });
  }

  // 2. Silueta (E2) y prenda cortada.
  let silueta;
  try {
    silueta = extraerSilueta(imagen);
  } catch (error) {
    motivos.push(motivo("imagen-invalida", `No se pudo leer la fotografía: ${error.message}`));
    return terminar({ tipo: tipo.id });
  }
  informe.imagen = { ancho: silueta.ancho, alto: silueta.alto };
  informe.pasos.silueta = { modo: silueta.modo, area: silueta.area, caja: silueta.caja, problemas: silueta.problemas.map((p) => p.codigo) };

  if (silueta.mascara) {
    const contacto = contactoBordes(silueta.mascara, silueta.ancho, silueta.alto);
    informe.pasos.contacto = Object.fromEntries(Object.entries(contacto).map(([k, c]) => [k, Math.round(c.porcentaje * 1000) / 1000]));
    const r = evaluarContacto(contacto, silueta.mascara, silueta.ancho, silueta.alto);
    motivos.push(...r.motivos);
    avisos.push(...r.avisos);
  }
  const yaCortada = motivos.some((m) => m.codigo === "prenda-cortada" || m.codigo === "prenda-tocando-borde");
  for (const p of silueta.problemas) {
    // El mensaje de E2 «prenda cortada» es genérico: si el contacto ya
    // nombró la parte afectada, no se repite.
    if (p.codigo === "prenda-cortada" && yaCortada) continue;
    if (p.codigo === "fondo-no-uniforme") {
      const diagnostico = diagnosticarFondo(imagen);
      informe.pasos.fondo = { fraccionFondo: diagnostico.fraccionFondo, lados: diagnostico.lados };
      motivos.push(motivo(p.codigo, diagnostico.mensaje));
      continue;
    }
    if (p.gravedad === GRAVEDAD.BLOQUEA) motivos.push(motivo(p.codigo, p.mensaje));
    else if (AVISOS_E2_QUE_RECHAZAN[p.codigo]) motivos.push(motivo(p.codigo, AVISOS_E2_QUE_RECHAZAN[p.codigo]));
    else avisos.push(motivo(p.codigo, p.mensaje));
  }
  // Sin máscara o con la prenda claramente cortada no tiene sentido medir puntos.
  if (!silueta.mascara || motivos.some((m) => m.codigo === "prenda-cortada")) return terminar({ tipo: tipo.id });

  // 3. Puntos (E2).
  const propuesta = proponerPuntosPrenda(tipo.id, imagen);
  const codigosSilueta = new Set(silueta.problemas.map((p) => p.codigo));
  for (const p of propuesta.calidad.problemas) {
    if (codigosSilueta.has(p.codigo) || PROBLEMAS_E2_IGNORADOS.includes(p.codigo)) continue;
    if (p.gravedad === GRAVEDAD.BLOQUEA) motivos.push(motivo(p.codigo, p.mensaje));
    else if (AVISOS_E2_QUE_RECHAZAN[p.codigo]) motivos.push(motivo(p.codigo, AVISOS_E2_QUE_RECHAZAN[p.codigo]));
    else avisos.push(motivo(p.codigo, p.mensaje));
  }
  informe.pasos.puntos = {
    coordenadas: propuesta.puntos,
    noDetectados: propuesta.noDetectados,
    calidad: propuesta.calidad.nivel,
  };

  // 4. Tipo por geometría (manga corta frente a manga larga).
  const tipoGeo = evaluarTipoGeometrico(propuesta.puntos);
  informe.pasos.tipo = { categoria: tipo.id, largoMangaRelativo: tipoGeo.largoManga === null ? null : Math.round(tipoGeo.largoManga * 1000) / 1000 };
  motivos.push(...tipoGeo.motivos);

  // 5. Política de puntos.
  const politica = evaluarPuntos(propuesta, tipo);
  motivos.push(...politica.motivos);
  avisos.push(...politica.avisos);

  // 6. Una sola prenda (collage).
  const inclinada = propuesta.calidad.problemas.some((p) => p.codigo === "foto-inclinada");
  const collage = senalesCollage(imagen, silueta.mascara, propuesta.puntos, { inclinada });
  informe.pasos.collage = collage.detalle;
  motivos.push(...collage.motivos);
  avisos.push(...collage.avisos);

  // 7. Puntos sobre el contorno de la silueta.
  const contorno = evaluarPuntosEnContorno(silueta.mascara, silueta.ancho, silueta.alto, propuesta.puntos);
  informe.pasos.contorno = contorno.distancias;
  motivos.push(...contorno.motivos);

  // 8. Coherencia con las reglas del editor E3 (12 obligatorios) y anclajes.
  if (politica.faltan.length) return terminar({ tipo: tipo.id });
  const dims = dimensionesTextura(silueta.ancho, silueta.alto, anchoTextura);
  const imagenAnclajes = { ancho: dims.ancho, alto: dims.alto };
  const base = {
    version: tipo.versionAnclajes,
    coordenadas: "UV 0..1 sobre la imagen; origen arriba-izquierda",
    lados: "imagen",
    tipo: "preparada automáticamente (MI VESTIDOR, etapa 3)",
  };
  const obligatoria = validarEditor(
    crearEstadoEditor({ tipo: TIPO_CAMISETA_OBLIGATORIOS, imagen: imagenAnclajes, puntos: soloCoordenadas(propuesta.puntos, TIPO_CAMISETA_OBLIGATORIOS), base: { ...base, imagen: imagenAnclajes } }),
  );
  motivos.push(...motivosCoherencia(obligatoria, tipo));
  // Con un centro del cuello fiable y coherente se guardan los 13 puntos;
  // si no, los 12 obligatorios (el render no usa el cuello).
  const cuello = propuesta.puntos.cuelloCentro;
  let anclajes = obligatoria.anclajes;
  let incluyeCuello = false;
  if (obligatoria.valido && cuello && cuello.confianza !== "baja" && cuello.origen !== "simetria") {
    const completa = validarEditor(
      crearEstadoEditor({ tipo, imagen: imagenAnclajes, puntos: soloCoordenadas(propuesta.puntos, tipo), base: { ...base, imagen: imagenAnclajes } }),
    );
    if (completa.valido && !completa.avisos.length) {
      anclajes = completa.anclajes;
      incluyeCuello = true;
    } else {
      avisos.push(motivo("cuello-incoherente", "El centro del cuello no es coherente con los demás puntos: no se guarda (es informativo)."));
    }
  }
  informe.pasos.coherencia = { valido: obligatoria.valido, incluyeCuello, informativos: PUNTOS_INFORMATIVOS };
  if (motivos.length || !anclajes) return terminar({ tipo: tipo.id });
  anclajes = {
    ...anclajes,
    preparacion: { version: VERSION_PREPARACION, puntos: incluyeCuello ? 13 : 12, origen: "E2 (sin correcciones manuales)" },
  };

  // 9. Geometría sobre cuerpos y poses de referencia.
  const geometria = validar(anclajes);
  informe.pasos.geometria = { valida: geometria.valida, peor: geometria.peor, poses: geometria.resultados?.length ?? 0 };
  motivos.push(...geometria.motivos);
  if (!geometria.valida && !geometria.motivos.length) motivos.push(motivo("malla-no-dibujable", "La prenda no supera la prueba de deformación."));
  if (motivos.length) return terminar({ tipo: tipo.id });

  // 10. Textura RGBA (solo para una prenda aprobada).
  const textura = generarTextura ? crearTexturaRGBA(imagen, silueta.mascara, { anchoMax: anchoTextura }) : null;
  return terminar({ tipo: tipo.id, anclajes, textura });
}
