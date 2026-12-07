"""Regenerate Tripwire's vector lockups and favicon from a local Archivo TTF.
Usage: python3 scripts/generate-brand.py /path/to/Archivo.ttf
The font is an authoring input, never required to display the exported paths.
"""
from pathlib import Path
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'brand'
OUT.mkdir(parents=True, exist_ok=True)
BLUE = '#285ce5'
INK = '#18212d'
MARK = 'M3 6H25L18 14H3Z M30 6H37V14H26L23 18V36H15V22Z'
font = instantiateVariableFont(TTFont(sys.argv[1]), {'wght': 750, 'wdth': 100})
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
scale = .032
cursor = 50
paths = []
for c in 'tripwire':
    name = cmap[ord(c)]
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, cursor, 29)))
    paths.append(pen.getCommands())
    cursor += (font['hmtx'].metrics[name][0] - 22) * scale
width = round(cursor + 2, 2)
for name, color, markcolor in [('tripwire-logo', INK, BLUE), ('tripwire-logo-white', '#fff', '#fff')]:
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 40" fill="none"><title>Tripwire</title><path fill="{markcolor}" d="{MARK}"/><g fill="{color}">' + ''.join(f'<path d="{p}"/>' for p in paths) + '</g></svg>\n'
    (OUT / f'{name}.svg').write_text(svg)
(OUT / 'tripwire-mark.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="{BLUE}"><title>Tripwire</title><path d="{MARK}"/></svg>\n')
icon = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="{BLUE}"/><path transform="translate(6 5) scale(1.3)" fill="white" d="{MARK}"/></svg>\n'
(ROOT / 'app' / 'icon.svg').write_text(icon)
# Polygon geometry matches the vector mark. Render large before downsampling.
canvas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
draw = ImageDraw.Draw(canvas)
draw.rounded_rectangle((0, 0, 511, 511), radius=120, fill=BLUE)
for poly in [[(3,6),(25,6),(18,14),(3,14)], [(30,6),(37,6),(37,14),(26,14),(23,18),(23,36),(15,36),(15,22)]]:
    draw.polygon([((x*1.3+6)*8,(y*1.3+5)*8) for x,y in poly],fill='white')
canvas.save(ROOT / 'app' / 'favicon.ico', sizes=[(16,16),(32,32),(48,48),(64,64)])
canvas.resize((180,180),Image.Resampling.LANCZOS).save(ROOT / 'app' / 'apple-icon.png')
print(f'Exported vector wordmarks ({width} × 40), symbol, SVG icon, favicon, and Apple icon.')
