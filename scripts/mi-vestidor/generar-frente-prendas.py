"""Genera la imagen FRONTAL de cada prenda de MI VESTIDOR (etapa A).

Las fotos de producto ("maniquí invisible") muestran, además del frente,
tela TRASERA: el interior del cuello trasero (dentro del cuello alto) y el
bajo trasero (debajo del bajo delantero). Sobre el cuerpo esa tela quedaría
encima de la garganta y del abdomen. Este script crea, a partir de la foto
ORIGINAL (que nunca se modifica), un WebP real con transparencia en el que
esas zonas traseras quedan transparentes:

  <recurso original>  +  bloque "frente" del JSON de anclajes
      →  frente.recurso  (mismas dimensiones; solo cambia el canal alfa)

El bloque "frente" del JSON describe, en UV de la imagen (0..1, origen
arriba-izquierda), dos polilíneas medidas sobre la foto:
  - cuello: borde delantero del cuello, de izquierda a derecha. Se vuelve
    transparente lo que queda POR ENCIMA de la curva entre sus extremos.
  - bajo:   borde del bajo delantero, de izquierda a derecha. Se vuelve
    transparente lo que queda POR DEBAJO de la curva entre sus extremos.
Los extremos de cada polilínea quedan ligeramente fuera de la silueta para
que no sobreviva ninguna esquina de tela trasera.

Uso (desde la raíz del repositorio; requiere Python 3 y Pillow con WebP):
  python scripts/mi-vestidor/generar-frente-prendas.py
      Genera el frente de todas las prendas con bloque "frente".
  python scripts/mi-vestidor/generar-frente-prendas.py --trazar <imagen>
      Solo mide: propone las polilíneas "cuello" y "bajo" para una foto
      nueva (detección del borde por luminancia). Revisa SIEMPRE el
      resultado sobre la imagen antes de copiarlo al JSON.
  --verificar  Regenera en memoria y comprueba que los archivos
               publicados coinciden con el JSON (no escribe nada).
  --solo TEXTO Procesa solo los anclajes-*.json cuyo nombre contiene TEXTO
               (p. ej. --solo rosada): no reescribe las demás prendas.

El «recurso» del JSON es la imagen sobre la que se midieron los anclajes:
la foto de producto o, si se dispone de ella, una foto frontal de la
prenda (caso de la camiseta rosada). Nunca se sobrescribe.
"""

import argparse
import json
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, features

RAIZ = Path(__file__).resolve().parents[2]
CARPETA = RAIZ / "frontend" / "public" / "mi-vestidor" / "prendas"

SUPERMUESTREO = 4  # bordes de la máscara suavizados (antialias)
CALIDAD_WEBP = 90  # color con pérdidas, casi imperceptible
CALIDAD_ALFA = 100  # el contorno (alfa) sin pérdidas visibles


def mascara_trasera(ancho, alto, cuello, bajo):
    """Cobertura (L, 0..255) de la tela trasera a eliminar."""
    s = SUPERMUESTREO
    grande = Image.new("L", (ancho * s, alto * s), 0)
    dibujo = ImageDraw.Draw(grande)
    px = lambda pts: [(p["x"] * ancho * s, p["y"] * alto * s) for p in pts]
    c = px(cuello)
    dibujo.polygon(c + [(c[-1][0], 0), (c[0][0], 0)], fill=255)
    b = px(bajo)
    dibujo.polygon(b + [(b[-1][0], alto * s), (b[0][0], alto * s)], fill=255)
    return grande.resize((ancho, alto), Image.Resampling.BOX)


def generar_frente(ruta_json):
    """Devuelve (datos, info) del frente de una prenda, o None si no tiene."""
    anclajes = json.loads(ruta_json.read_text(encoding="utf-8"))
    frente = anclajes.get("frente")
    if not frente:
        return None
    original = CARPETA / anclajes["recurso"]
    destino = CARPETA / frente["recurso"]
    if destino.resolve() == original.resolve():
        raise SystemExit(f"{ruta_json.name}: frente.recurso no puede ser la imagen original.")

    imagen = Image.open(original)
    imagen.load()
    esperado = (anclajes["imagen"]["ancho"], anclajes["imagen"]["alto"])
    if imagen.size != esperado:
        raise SystemExit(f"{original.name}: mide {imagen.size}, el JSON espera {esperado}.")
    rgba = imagen.convert("RGBA")
    ancho, alto = rgba.size

    trasera = mascara_trasera(ancho, alto, frente["cuello"], frente["bajo"])
    alfa = rgba.getchannel("A")
    # alfa_nuevo = alfa × (1 − trasera)
    conservar = trasera.point(lambda v: 255 - v)
    alfa_nuevo = ImageChops.multiply(alfa, conservar)
    rgba.putalpha(alfa_nuevo)

    salida = BytesIO()
    # exact=True conserva el color bajo el alfa: con filtrado lineal en la
    # GPU, los bordes no se tiñen con colores ajenos a la prenda.
    rgba.save(salida, "WEBP", quality=CALIDAD_WEBP, alpha_quality=CALIDAD_ALFA, method=6, exact=True)
    datos = salida.getvalue()

    opacos = lambda a: sum(1 for v in a.tobytes() if v >= 128)
    info = {
        "original": original.name,
        "destino": destino.name,
        "dimensiones": f"{ancho}×{alto}",
        "opacos_original": opacos(alfa),
        "opacos_frente": opacos(alfa_nuevo),
        "bytes_original": original.stat().st_size,
        "bytes_frente": len(datos),
    }
    return datos, destino, info


def trazar(ruta_imagen):
    """Propone las polilíneas del frente detectando los bordes por luminancia."""
    imagen = Image.open(ruta_imagen).convert("RGBA")
    ancho, alto = imagen.size
    A = imagen.getchannel("A").tobytes()
    L = imagen.convert("L").tobytes()
    a = lambda x, y: A[y * ancho + x]
    lum = lambda x, y: L[y * ancho + x]

    def borde(x, ya, yb, signo):
        mejor = (0, None)
        for y in range(max(ya, 4), min(yb, alto - 4)):
            if a(x, y - 4) < 128 or a(x, y + 4) < 128:
                continue
            arriba = sum(lum(x + d, y - k) for k in (1, 2, 3) for d in (-1, 0, 1)) / 9
            abajo = sum(lum(x + d, y + k) for k in (1, 2, 3) for d in (-1, 0, 1)) / 9
            valor = (abajo - arriba) * signo
            if valor > mejor[0]:
                mejor = (valor, y)
        return mejor

    def seguir(signo, ya, yb):
        cx = ancho // 2
        _, y = max((borde(cx + d, ya, yb, signo) for d in (-8, -4, 4, 8)), key=lambda t: t[0])
        puntos = {}
        for paso in (4, -4):
            previo, x = y, (cx if paso > 0 else cx - 4)
            while 0 < x < ancho:
                contraste, yy = borde(x, previo - 14, previo + 14, signo)
                if yy is None or contraste < 10 or a(x, yy) < 128:
                    break
                puntos[x] = yy
                previo, x = yy, x + paso
        xs = sorted(puntos)
        pts = [(x, puntos[x]) for x in xs]
        # suavizado (media móvil de 7) y 17 puntos repartidos
        suaves = []
        for i in range(len(pts)):
            v = [pts[j][1] for j in range(max(0, i - 3), min(len(pts), i + 4))]
            suaves.append((pts[i][0], sum(v) / len(v)))
        idx = sorted({round(i * (len(suaves) - 1) / 16) for i in range(17)})
        return [suaves[i] for i in idx]

    def prolongar(pts, extra=6):
        (x0, y0), (x1, y1) = pts[1], pts[0]
        dx, dy = x1 - x0, y1 - y0
        n = (dx * dx + dy * dy) ** 0.5
        dx, dy = dx / n, dy / n
        x, y = x1, y1
        for _ in range(400):
            x, y = x + dx, y + dy
            if not (0 <= int(x) < ancho and 0 <= int(y) < alto) or a(int(x), int(y)) < 20:
                break
        return (min(ancho - 1, max(0, x + dx * extra)), min(alto - 1, max(0, y + dy * extra)))

    resultado = {}
    for nombre, signo, ya, yb in (("cuello", 1, 0.10, 0.22), ("bajo", -1, 0.84, 0.98)):
        pts = seguir(signo, int(ya * alto), int(yb * alto))
        pts = [prolongar(pts)] + pts + [prolongar(pts[::-1])]
        resultado[nombre] = [{"x": round(x / ancho, 4), "y": round(y / alto, 4)} for x, y in pts]
    return resultado


def main():
    sys.stdout.reconfigure(encoding="utf-8")  # consola de Windows (cp1252)
    if not features.check("webp"):
        raise SystemExit("Pillow no tiene soporte WebP.")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--trazar", metavar="IMAGEN")
    parser.add_argument("--verificar", action="store_true")
    parser.add_argument(
        "--solo",
        metavar="TEXTO",
        help="procesa solo los anclajes-*.json cuyo nombre contenga TEXTO (p. ej. rosada); las demás prendas no se tocan",
    )
    args = parser.parse_args()

    if args.trazar:
        print(json.dumps(trazar(args.trazar), ensure_ascii=False))
        return

    errores = 0
    for ruta_json in sorted(CARPETA.glob("anclajes-*.json")):
        if args.solo and args.solo not in ruta_json.name:
            continue
        resultado = generar_frente(ruta_json)
        if resultado is None:
            print(f"{ruta_json.name}: sin bloque «frente», se omite.")
            continue
        datos, destino, info = resultado
        if args.verificar:
            publicado = Image.open(destino).convert("RGBA") if destino.exists() else None
            nuevo = Image.open(BytesIO(datos)).convert("RGBA")
            iguales = publicado is not None and publicado.getchannel("A").tobytes() == nuevo.getchannel("A").tobytes()
            print(f"{destino.name}: {'coincide con el JSON' if iguales else 'DESACTUALIZADO o ausente'}")
            errores += 0 if iguales else 1
            continue
        destino.write_bytes(datos)
        quitados = info["opacos_original"] - info["opacos_frente"]
        print(
            f"{info['original']} → {info['destino']} ({info['dimensiones']}): "
            f"{info['bytes_original'] / 1024:.0f} KB → {info['bytes_frente'] / 1024:.0f} KB; "
            f"tela trasera eliminada {quitados} px ({100 * quitados / info['opacos_original']:.1f} % de lo opaco)"
        )
    sys.exit(1 if errores else 0)


if __name__ == "__main__":
    main()
