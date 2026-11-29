// Control de "una vez por sesión de navegador" del splash de la tienda.
// Si sessionStorage falla (modo privado estricto, cookies bloqueadas), el
// respaldo en memoria hace que se muestre una sola vez por carga.

const CLAVE_SESION = "storemansion:splash-visto";

let vistoEnEstaCarga = false;

export function debeMostrarSplash() {
  if (vistoEnEstaCarga) return false;
  try {
    if (window.sessionStorage.getItem(CLAVE_SESION)) return false;
  } catch {
    // Storage bloqueado: decide solo el respaldo en memoria.
  }
  return true;
}

export function marcarSplashVisto() {
  vistoEnEstaCarga = true;
  try {
    window.sessionStorage.setItem(CLAVE_SESION, "1");
  } catch {
    // Sin storage: basta con el respaldo en memoria.
  }
}
