// Traducción de errores de cámara y del detector a mensajes claros en
// español (CONSTITUTION 6.3: si se deniega el permiso o no hay cámara,
// se debe mostrar un mensaje claro). Funciones puras: se prueban con Node.

// Comprueba, antes de pedir la cámara, que el navegador puede usarla.
// Devuelve null si todo está bien, o un error traducido.
export const comprobarSoporteCamara = (entorno = globalThis) => {
  if (!entorno?.isSecureContext) {
    return {
      codigo: "contexto-inseguro",
      mensaje:
        "La cámara solo funciona en una conexión segura (HTTPS) o en localhost. Abre la tienda desde una dirección segura.",
      reintentable: false,
    };
  }
  if (typeof entorno?.navigator?.mediaDevices?.getUserMedia !== "function") {
    return {
      codigo: "no-soportado",
      mensaje: "Este navegador no permite usar la cámara. Prueba con una versión reciente de Chrome, Edge, Firefox o Safari.",
      reintentable: false,
    };
  }
  return null;
};

// Errores de getUserMedia / video.play() (DOMException.name).
export const traducirErrorCamara = (error) => {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return {
        codigo: "permiso-denegado",
        mensaje:
          "No diste permiso para usar la cámara. Para usar MI VESTIDOR, permite la cámara desde el icono junto a la dirección del navegador y vuelve a intentarlo.",
        reintentable: true,
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return {
        codigo: "sin-camara",
        mensaje: "No encontramos una cámara disponible en este dispositivo.",
        reintentable: false,
      };
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return {
        codigo: "camara-ocupada",
        mensaje: "La cámara está siendo usada por otra aplicación o no respondió. Ciérrala y vuelve a intentarlo.",
        reintentable: true,
      };
    default:
      return {
        codigo: "error-camara",
        mensaje: "No se pudo activar la cámara. Vuelve a intentarlo.",
        reintentable: true,
      };
  }
};

// La pista de video terminó sola (cámara desconectada o permiso revocado).
export const ERROR_CAMARA_DESCONECTADA = {
  codigo: "camara-desconectada",
  mensaje: "La cámara se desconectó o se retiró el permiso. Puedes volver a activarla.",
  reintentable: true,
};

// Fallos al cargar o ejecutar MediaPipe.
export const traducirErrorDetector = () => ({
  codigo: "error-detector",
  mensaje:
    "No se pudo iniciar la detección corporal. La cámara se detuvo por seguridad. Puedes volver a intentarlo o seguir comprando normalmente.",
  reintentable: true,
});
