// Compatibilidad de MI VESTIDOR (Espejo Mágico).
//
// Prototipo de la etapa 1 (CONSTITUTION 1.1, «una prenda»): solo las
// camisetas muestran la opción «Probar en MI VESTIDOR».
//
// El valor "camisetas" no es inventado: es el categoryId que produce
// useCatalogo.js (categoría de la API sin tildes y en minúsculas,
// traducida con ID_CATEGORIA). Ampliar la compatibilidad en fases
// posteriores consistirá en cambiar esta función, sin tocar el detalle.

export const CATEGORIA_COMPATIBLE = "camisetas";

export const esCompatibleVestidor = (product) =>
  product?.categoryId === CATEGORIA_COMPATIBLE;
