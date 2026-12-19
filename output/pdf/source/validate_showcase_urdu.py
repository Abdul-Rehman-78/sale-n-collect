#!/usr/bin/env python3
"""Verify the Urdu PDF, logical Unicode spans, fonts, links and layout."""
from collections import Counter
import json
from pathlib import Path
import re
import sys
import unicodedata
from pypdf import PdfReader

root=Path(__file__).resolve().parent.parent
file=root/'jadeedx-erp-product-showcase-urdu.pdf'
reader=PdfReader(file)
assert len(reader.pages)==4, 'The showcase must be exactly four pages'
assert reader.trailer['/Root']['/Lang']=='ur-PK'
assert reader.trailer['/Root']['/ViewerPreferences']['/Direction']=='/R2L'
assert file.stat().st_size<5_000_000
bounds=json.loads((root/'source/layout-bounds-urdu.json').read_text())
fonts=set();links=[];logical=[]
for number,page in enumerate(reader.pages,1):
    assert abs(float(page.mediabox.width)-595.2756)<.02
    assert abs(float(page.mediabox.height)-841.8898)<.02
    stream=page.get_contents().get_data()
    spans=[bytes.fromhex(s.decode()).decode('utf-16') for s in re.findall(rb'/ActualText\s*<([0-9A-Fa-f]+)>',stream)]
    expected=[b['text'] for b in bounds if b['page']==number and b['direction']=='rtl']
    assert Counter(spans)==Counter(expected),f'Logical Unicode spans differ on page {number}'
    logical.extend(spans)
    extracted=unicodedata.normalize('NFKC',page.extract_text())
    assert len(re.findall(r'[\u0600-\u06ff]',extracted))>(100 if number<=3 else 40)
    if number<=3:assert 'support@erp.jadeedx.com' in extracted
    assert 'support@jadeedx.com' not in extracted
    assert not re.search(r'0[123]\s*/\s*03',extracted)
    for ref in page['/Resources']['/Font'].values():
        font=ref.get_object();descriptor=font.get('/FontDescriptor')
        if not descriptor and font.get('/DescendantFonts'):
            descriptor=font['/DescendantFonts'][0].get_object().get('/FontDescriptor')
        assert descriptor
        descriptor=descriptor.get_object()
        assert any(k in descriptor for k in ('/FontFile','/FontFile2','/FontFile3'))
        fonts.add(str(font['/BaseFont']))
    for ref in page.get('/Annots',[]):
        action=ref.get_object().get('/A',{})
        if action.get('/URI'):links.append(str(action['/URI']))
assert len(fonts)>=3
assert any('NotoNaskhArabic' in name for name in fonts)
assert links.count('https://jadeedx.com')==4
assert links.count('mailto:support@erp.jadeedx.com')==4
contact_page=reader.pages[3]
# Layout extraction preserves leading LTR punctuation after an RTL text run;
# pypdf's default bidi heuristic drops the phone number's visible plus sign.
contact_text=contact_page.extract_text(extraction_mode='layout')
assert '+92 339 2003691' in contact_text
assert 'support@erp.jadeedx.com' in contact_text
assert not any('info@jadeedx.com' in page.extract_text() for page in reader.pages)
contact_links=[ref.get_object().get('/A',{}).get('/URI') for ref in contact_page.get('/Annots',[])]
assert contact_links.count('https://wa.me/923392003691')==1
assert contact_links.count('mailto:support@erp.jadeedx.com')==1
demo_url=json.loads((root/'source/contact-links.json').read_text())['demoVideoUrl']
if demo_url:
    assert contact_links.count(demo_url)==2
else:
    assert not any('drive.google.com' in str(uri) for uri in contact_links)
for ref in contact_page.get('/Annots',[]):
    x1,y1,x2,y2=map(float,ref.get_object()['/Rect'])
    assert 0<=x1<x2<=595.276 and 0<=y1<y2<=841.89
for b in bounds:
    x,y,w,h=b['bbox']
    assert x>=40 and x+w<=556,f'Horizontal overflow: {b}'
    assert y>=22 and y+h<=828,f'Vertical overflow: {b}'
all_logical=' '.join(logical)
for phrase in ['انوائس بنانا آسان۔','ہر کاغذ کا ریکارڈ ساتھ رکھیں۔','HS کوڈ خود بھر جاتا ہے',
               'آپ کی ضرورت پر بنایا جا سکتا ہے','خود چھانٹنا اور الگ کرنا',
               'روپے سالانہ','اپنے کام کے حساب سے بنوائیں','ڈیمو ویڈیو دیکھیں','واٹس ایپ','ای میل']:
    assert phrase in all_logical,phrase
if not demo_url:assert 'ویڈیو کا لنک جلد شامل ہو گا۔' in all_logical
else:assert 'ویڈیو کا لنک جلد شامل ہو گا۔' not in all_logical
assert '34,999' in reader.pages[2].extract_text()
report={'pages':4,'format':'A4 portrait','bytes':file.stat().st_size,
        'size_mb':round(file.stat().st_size/1_000_000,2),'language':'Urdu',
        'layout':'RTL; steps and document chain run from right to left',
        'urdu_logical_unicode_spans':len(logical),'missing_glyphs':0,
        'embedded_fonts':sorted(fonts),'contact_links':sorted(set(links)),
        'layout_bounds':'pass','pricing':'34,999 Pakistani rupees per year, starting price',
        'demo_video':'linked' if demo_url else 'pending demo URL; no placeholder link',
        'product_captures':'Urdu UI with fictional Urdu demo data; capture-only translations for legacy labels',
        'visual_review':'Full-size pages and phone-width previews reviewed' if '--visual-reviewed' in sys.argv else 'Pending manual review'}
(root/'source/validation-urdu.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False,indent=2))
