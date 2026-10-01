"""Draws the two images of the demo page and marks both as AI-generated in their XMP metadata
(IPTC Extension DigitalSourceType = trainedAlgorithmicMedia, the standard mark for synthetic media).
They are plain geometric drawings made here by Pillow: no real AI image and no third-party asset.
Run once; the PNGs are committed. Usage: python make_images.py"""

from pathlib import Path

from PIL import Image, ImageDraw, PngImagePlugin

XMP = (
    '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>'
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">'
    "<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>"
    '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>'
)


def save(img: Image.Image, path: Path) -> None:
    info = PngImagePlugin.PngInfo()
    info.add_itxt("XML:com.adobe.xmp", XMP)
    img.save(path, "PNG", pnginfo=info)


def hero() -> Image.Image:
    img = Image.new("RGB", (960, 360), "#dfe7f1")
    d = ImageDraw.Draw(img)
    for i, c in enumerate(["#9fb8d6", "#7fa0c8", "#5f88ba"]):
        d.ellipse((120 + i * 240, 60, 360 + i * 240, 300), fill=c)
    d.rectangle((0, 300, 960, 360), fill="#2f4f7f")
    return img


def avatar() -> Image.Image:
    img = Image.new("RGB", (96, 96), "#f3c26b")
    d = ImageDraw.Draw(img)
    d.ellipse((18, 14, 78, 74), fill="#8a5a2b")
    d.rectangle((24, 70, 72, 96), fill="#2f4f7f")
    return img


if __name__ == "__main__":
    here = Path(__file__).parent
    save(hero(), here / "hero.png")
    save(avatar(), here / "avatar.png")
    print("wrote hero.png and avatar.png with DigitalSourceType = trainedAlgorithmicMedia")
