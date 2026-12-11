#!/usr/bin/env python3
"""Gera os ícones PNG do urso do DownHub (192x192 e 512x512) a partir do
mesmo desenho do public/icons/bear.svg, usando só a Pillow (sem dependência
de conversor externo).

Por que existe este script: o upload de arquivos pelo conector do GitHub só
aceita conteúdo UTF-8, então os PNGs (binários) não entram no PR direto.
Quem for gerar o APK (ou o deploy) roda:

    python3 scripts/generate-bear-png.py

e os arquivos public/icons/bear-192.png e bear-512.png são criados.
O workflow .github/workflows/build-apk.yml já roda este script antes do
build do Android, então o APK sai com o ícone do urso de verdade.
O PWA no navegador usa o bear.svg (também listado no manifest).
"""
import os
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, "public", "icons")

PELO = (185, 130, 89, 255)
FOCINHO = (243, 217, 189, 255)
ESCURO = (58, 34, 24, 255)
MEL = (255, 189, 89, 255)
MEL_ESCURO = (232, 145, 58, 255)
FUNDO = (16, 32, 27, 255)
CIRCULO = (26, 46, 39, 255)
BOCHECHA = (255, 125, 110, 153)
BRANCO = (255, 255, 255, 255)


def desenhar_urso(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 512.0

    def xy(x, y):
        return (x * s, y * s)

    def box(x0, y0, x1, y1):
        return [x0 * s, y0 * s, x1 * s, y1 * s]

    # fundo arredondado
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(112 * s), fill=FUNDO)
    d.ellipse(box(60, 60, 452, 452), fill=CIRCULO)
    # orelhas
    for cx in (148, 364):
        d.ellipse(box(cx - 62, 88, cx + 62, 212), fill=PELO)
        d.ellipse(box(cx - 30, 120, cx + 30, 180), fill=FOCINHO)
    # cabeça
    d.ellipse(box(108, 136, 404, 400), fill=PELO)
    # bochechas
    d.ellipse(box(104, 316, 152, 344), fill=BOCHECHA)
    d.ellipse(box(360, 316, 408, 344), fill=BOCHECHA)
    # olhos com brilho
    for cx in (196, 316):
        d.ellipse(box(cx - 26, 212, cx + 26, 264), fill=BRANCO)
        d.ellipse(box(cx - 14, 226, cx + 14, 254), fill=ESCURO)
        d.ellipse(box(cx - 9, 221, cx + 1, 231), fill=BRANCO)
    # focinho
    d.ellipse(box(188, 274, 324, 370), fill=FOCINHO)
    d.ellipse(box(230, 289, 282, 323), fill=ESCURO)
    # boca (sorriso)
    d.arc(box(214, 322, 298, 372), start=20, end=160, fill=ESCURO, width=max(2, int(7 * s)))
    d.line([xy(256, 322), xy(256, 340)], fill=ESCURO, width=max(2, int(7 * s)))
    # cachecol de mel
    d.polygon([xy(108, 402), xy(404, 402), xy(404, 438), xy(108, 438)], fill=MEL)
    d.rounded_rectangle(box(236, 420, 276, 472), radius=int(12 * s), fill=MEL_ESCURO)
    return img


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    for size in (192, 512):
        path = os.path.join(OUT, f"bear-{size}.png")
        desenhar_urso(size).save(path, "PNG")
        print(f"OK {path}")


if __name__ == "__main__":
    main()
