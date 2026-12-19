#!/usr/bin/env python3
"""Render, verify structure, check final-page preservation and make review images."""
from __future__ import annotations

from collections import Counter
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont
from pypdf import PdfReader

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[1]
M = 44
SCRATCH = ROOT.parents[1] / 'tmp/pdfs/overview'
ORIGINAL_SHA = {
    'en': '65c81afe8939cc7006edf84f4c172ab533f90dcfa78d966f2b9f6635b83ca55e',
    'urdu': 'd37d55ece37535cd8a8d930279c9d6851131956bf160f33dcc45723853dd9e60',
}


def links(page):
    return [(str(a.get_object().get('/A',{}).get('/URI','')),
             list(map(float,a.get_object()['/Rect'])))
            for a in page.get('/Annots',[])]


def word_count(value):
    if isinstance(value,dict):
        return sum(map(word_count,value.values()))
    if isinstance(value,list):
        return sum(map(word_count,value))
    return len(value.split())


def render(pdf, prefix, last_only=False):
    cmd = [shutil.which('pdftoppm') or 'pdftoppm','-r','130','-png']
    if last_only:
        cmd += ['-f','4','-l','4','-singlefile']
    subprocess.run(cmd+[str(pdf),str(prefix)],check=True,capture_output=True)


def review(edition):
    suffix = '-urdu' if edition == 'urdu' else ''
    file = ROOT / f'jadeedx-erp-product-overview{suffix}.pdf'
    original_file = ROOT / f'jadeedx-erp-product-showcase{suffix}.pdf'
    assert hashlib.sha256(original_file.read_bytes()).hexdigest() == ORIGINAL_SHA[edition], 'Original showcase changed'
    reader = PdfReader(file)
    original = PdfReader(original_file)
    assert len(reader.pages) == 4
    assert file.stat().st_size < 5_000_000
    assert reader.trailer['/Root']['/Lang'] == ('ur-PK' if edition == 'urdu' else 'en-PK')
    if edition == 'urdu':
        assert reader.trailer['/Root']['/ViewerPreferences']['/Direction'] == '/R2L'
    bounds = json.loads((SOURCE/f'layout-{edition}.json').read_text())
    copy = json.loads((SOURCE/f'content-{edition}.json').read_text())
    count = word_count(copy)
    assert count <= (460 if edition == 'urdu' else 450), 'Overview is too wordy'
    fonts = set()
    for number,page in enumerate(reader.pages,1):
        assert abs(float(page.mediabox.width)-595.2756)<.02
        assert abs(float(page.mediabox.height)-841.8898)<.02
        assert len(page.extract_text()) > 100
        assert 'support@erp.jadeedx.com' in page.extract_text()
        for fontref in page['/Resources']['/Font'].values():
            font = fontref.get_object()
            desc = font.get('/FontDescriptor')
            if not desc and font.get('/DescendantFonts'):
                desc = font['/DescendantFonts'][0].get_object().get('/FontDescriptor')
            assert desc and any(k in desc.get_object() for k in ('/FontFile','/FontFile2','/FontFile3'))
            fonts.add(str(font['/BaseFont']))
        if number <= 3:
            if edition == 'urdu':
                spans = [bytes.fromhex(s.decode()).decode('utf-16')
                         for s in re.findall(rb'/ActualText\s*<([0-9A-Fa-f]+)>',page.get_contents().get_data())]
                expected = [b['text'] for b in bounds if b['page']==number and b['rtl']]
                assert Counter(spans)==Counter(expected), f'Urdu logical text mismatch p{number}'
            else:
                expected = [b['text'] for b in bounds if b['page']==number]
                extracted = ' '.join(page.extract_text().split())
                for s in expected:
                    assert ' '.join(s.split()) in extracted, f'Missing selectable text: {s}'
    for b in bounds:
        x,y,w,h = b['bbox']
        assert M-1 <= x and x+w <= 595.2756-M+1, f'Horizontal overflow: {b}'
        assert 24 <= y and y+h <= 833, f'Vertical overflow: {b}'
    # Text boxes must not overlap each other (including footers and neighboring columns).
    for index,a in enumerate(bounds):
        ax,ay,aw,ah = a['bbox']
        for b in bounds[index+1:]:
            if a['page'] != b['page']:
                continue
            bx,by,bw,bh = b['bbox']
            overlap_x = min(ax+aw,bx+bw)-max(ax,bx)
            overlap_y = min(ay+ah,by+bh)-max(ay,by)
            assert not (overlap_x>.1 and overlap_y>.1), f'Text overlap: {a["id"]} / {b["id"]}'
    page2 = {b['id']: b for b in bounds if b['page']==2}
    for start in (0,2,4):
        for prefix in ('capability-title','capability'):
            left = page2[f'{prefix}/{start}/0']['baseline']
            right = page2[f'{prefix}/{start+1}/0']['baseline']
            assert abs(left-right)<.01, f'Feature row has misaligned {prefix}'
    for prefix in ('workflow-title','workflow-body'):
        baselines = [page2[f'{prefix}/{i}'+('/0' if prefix=='workflow-body' else '')]['baseline'] for i in range(3)]
        assert max(baselines)-min(baselines)<.01, f'Misaligned {prefix}'
    assert reader.pages[-1].get_contents().get_data() == original.pages[-1].get_contents().get_data()
    assert links(reader.pages[-1]) == links(original.pages[-1]), 'Last-page link or hit area changed'
    assert reader.pages[-1].extract_text(extraction_mode='layout') == original.pages[-1].extract_text(extraction_mode='layout')
    preview = ROOT / ('preview-urdu' if edition == 'urdu' else 'preview') / 'overview'
    preview.mkdir(parents=True,exist_ok=True)
    render(file,preview/'page')
    SCRATCH.mkdir(parents=True,exist_ok=True)
    original_prefix = SCRATCH/f'original-last-{edition}'
    render(original_file,original_prefix,last_only=True)
    old = Image.open(original_prefix.with_suffix('.png')).convert('RGB')
    new = Image.open(preview/'page-4.png').convert('RGB')
    assert old.size == new.size and ImageChops.difference(old,new).getbbox() is None, 'Final page is not pixel-identical'
    thumbs = []
    for n in range(1,5):
        im = Image.open(preview/f'page-{n}.png').convert('RGB')
        im.resize((390,round(im.height*390/im.width)),Image.Resampling.LANCZOS).save(preview/f'phone-page-{n}.png')
        thumbs.append(im.resize((420,round(im.height*420/im.width)),Image.Resampling.LANCZOS))
    sheet = Image.new('RGB',(1780,thumbs[0].height+62),'#DEDDD8')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(str(ROOT/'assets/fonts/Inter-Medium.ttf'),13)
    for i,thumb in enumerate(thumbs):
        x = 20+i*440
        draw.text((x,11),f'{i+1:02d} / JADEEDX ERP',font=font,fill='#274B3F')
        sheet.paste(thumb,(x,34))
    sheet.save(preview/'contact-sheet.jpg',quality=94,subsampling=0)
    return {'edition':edition,'pages':4,'content_words':count,
            'size_kb':round(file.stat().st_size/1000),
            'fonts_embedded':sorted(fonts),'text_bounds':'pass','text_overlap':'none',
            'feature_grid_and_workflow_alignment':'pass',
            'original_showcase_unchanged':True,'last_page_pixel_identical':True,
            'last_page_sha256':hashlib.sha256(new.tobytes()).hexdigest(),
            'last_page_links_and_hit_areas_unchanged':True,
            'last_page_content_stream_unchanged':True,
            'visual_review':'reviewed' if '--visual-reviewed' in sys.argv else 'pending'}


if __name__=='__main__':
    report = [review(edition) for edition in ('en','urdu')]
    (SOURCE/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False,indent=2))
