#!/usr/bin/env python3
"""Render the PDF and produce full-size, phone-width and contact-sheet previews."""
import os
import sys
from pathlib import Path
import shutil
import subprocess
import tempfile
from xml.sax.saxutils import escape
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader

root=Path(__file__).resolve().parent.parent
urdu='--urdu' in sys.argv
preview=root/('preview-urdu' if urdu else 'preview')
pdf_name='jadeedx-erp-product-showcase-urdu.pdf' if urdu else 'jadeedx-erp-product-showcase.pdf'
page_count=len(PdfReader(root/pdf_name).pages)
preview.mkdir(exist_ok=True)
bundled=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/override/pdftoppm'
binary=shutil.which('pdftoppm') or str(bundled)
with tempfile.TemporaryDirectory(prefix='jadeedx-pdf-') as scratch:
    config=Path(scratch)/'fonts.conf'
    config.write_text(f'<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd"><fontconfig><dir>{escape(str(root/"assets/fonts"))}</dir><cachedir>{escape(scratch)}</cachedir></fontconfig>')
    env={**os.environ,'FONTCONFIG_FILE':str(config)}
    subprocess.run([binary,'-r','130','-png',str(root/pdf_name),str(preview/'page')],env=env,check=True,capture_output=True)

thumbs=[]
for n in range(1,page_count+1):
    image=Image.open(preview/f'page-{n}.png').convert('RGB')
    phone=image.resize((390,round(image.height*390/image.width)),Image.Resampling.LANCZOS)
    phone.save(preview/f'phone-page-{n}.png')
    thumb=image.resize((420,round(image.height*420/image.width)),Image.Resampling.LANCZOS)
    thumbs.append(thumb)
sheet=Image.new('RGB',(page_count*420+(page_count+1)*20,thumbs[0].height+70),'#deddd8')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype(str(root/'assets/fonts/Inter-Medium.ttf'),13)
for i,thumb in enumerate(thumbs):
    x=20+i*440
    draw.text((x,13),f'{i+1:02d}  /  JADEEDX ERP',fill='#274b3f',font=font)
    sheet.paste(thumb,(x,38))
sheet.save(preview/'contact-sheet.jpg',quality=94,subsampling=0)
page2=Image.open(preview/'page-2.png')
scale=page2.width/595.2755905511812
language_bounds=(37.519685,620,285.755906,742) if urdu else (309.519685,620,557.755906,742)
page2.crop(tuple(round(v*scale) for v in language_bounds)).save(preview/'language-card.png')
print(f'Rendered all {page_count} pages, phone previews and contact sheet')
