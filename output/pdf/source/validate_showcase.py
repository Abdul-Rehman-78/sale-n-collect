#!/usr/bin/env python3
"""Validate the brochure's format, content, fonts and link annotations."""
import json
import re
import sys
from pathlib import Path
from pypdf import PdfReader

root=Path(__file__).resolve().parent.parent
pdf=root/'jadeedx-erp-product-showcase.pdf'
reader=PdfReader(pdf)
assert len(reader.pages)==4, 'The showcase must be exactly four pages'
assert pdf.stat().st_size<5_000_000, 'The sharing PDF must be below 5 MB'
for page in reader.pages:
    assert abs(float(page.mediabox.width)-595.2756)<.02
    assert abs(float(page.mediabox.height)-841.8898)<.02

alltext='\n'.join(page.extract_text() for page in reader.pages)
required=['Smarter invoicing.','Connected operations.','digital PDFs','scans and images',
          'catalog matching','duplicate handling','Purchase Order','Goods Receipt','Purchase Invoice',
          'AI smart assistant','Which invoices are pending FBR?',
          'Which purchase orders are still open?','Available through custom development',
          'Automatic mixed-document sorting and splitting.','Create','Review','Post & submit',
          'Automatic HS-code detection','manually adjust','English','Roman Urdu','Urdu uses an RTL layout',
          'WhatsApp','AI-assisted drafting','FBR invoice number and QR code',
          'Discuss a custom solution','support@erp.jadeedx.com',
          'Starting from just','Rs 34,999','/year']
flat=' '.join(alltext.split())
for phrase in required:
    assert phrase.lower() in flat.lower(), f'Missing selectable text: {phrase}'
for removed_label in ['BUILT FOR PAKISTANI BUSINESSES','DOCUMENT INTELLIGENCE','DIGITAL INVOICING + FBR',
                      'Your invoice, ready to check.','Actual print layout. Fictional data; not submitted to FBR.']:
    assert removed_label not in alltext, f'Removed eyebrow label is still present: {removed_label}'
assert 'support@jadeedx.com' not in alltext
assert reader.pages[2].extract_text().count('Rs 34,999')==1
for page in reader.pages[:3]:
    page_text=page.extract_text()
    assert page_text.count('support@erp.jadeedx.com')==1
    assert page_text.count('jadeedx.com')==2, 'Only the footer website and email domain should appear'
    assert not re.search(r'0[123]\s*/\s*03',page_text), 'Page numbering must be absent'

fonts={}
for page in reader.pages:
    for _,ref in page['/Resources']['/Font'].items():
        font=ref.get_object()
        desc=font.get('/FontDescriptor')
        if not desc and font.get('/DescendantFonts'):
            desc=font['/DescendantFonts'][0].get_object().get('/FontDescriptor')
        assert desc, f'No font descriptor: {font.get("/BaseFont")}'
        desc=desc.get_object()
        assert any(key in desc for key in ('/FontFile','/FontFile2','/FontFile3')), f'Font is not embedded: {font.get("/BaseFont")}'
        fonts[str(font.get('/BaseFont'))]=True
assert len(fonts)>=4, f'Expected distinct Regular, Medium, SemiBold and Arabic fonts, found {fonts}'

links=[]
for page in reader.pages:
    for ref in page.get('/Annots',[]):
        action=ref.get_object().get('/A',{})
        uri=action.get('/URI')
        if uri:links.append(str(uri))
assert 'https://jadeedx.com' in links
assert links.count('mailto:support@erp.jadeedx.com')==4
assert links.count('https://jadeedx.com')==4
contact_page=reader.pages[3]
contact_text=contact_page.extract_text()
assert 'Watch demo video' in contact_text
assert '+92 339 2003691' in contact_text
assert 'support@erp.jadeedx.com' in contact_text
assert 'info@jadeedx.com' not in alltext
contact_links=[ref.get_object().get('/A',{}).get('/URI') for ref in contact_page.get('/Annots',[])]
assert contact_links.count('https://wa.me/923392003691')==1
assert contact_links.count('mailto:support@erp.jadeedx.com')==1
demo_url=json.loads((root/'source/contact-links.json').read_text())['demoVideoUrl']
if demo_url:
    assert contact_links.count(demo_url)==2
    assert 'Video link coming soon' not in contact_text
else:
    assert not any('drive.google.com' in str(uri) for uri in contact_links)
    assert 'Video link coming soon' in contact_text
for ref in contact_page.get('/Annots',[]):
    x1,y1,x2,y2=map(float,ref.get_object()['/Rect'])
    assert 0<=x1<x2<=595.276 and 0<=y1<y2<=841.89

bounds=json.loads((root/'source/layout-bounds.json').read_text())
for item in bounds:
    x,y,w,h=item['bbox']
    assert x>=40 and x+w<=556, f'Horizontal overflow: {item}'
    assert y>=22 and y+h<=828, f'Vertical overflow: {item}'

purchase_subtotal=100*350+50*300
assert purchase_subtotal==50000 and purchase_subtotal*1.18==59000
assert 2*100*500*1.18==118000
assert 2480000/128==19375 and round(125/128*100,1)==97.7
assert 35400+59000+118000+35600+124*18000==2480000

report={'pages':4,'format':'A4 portrait','bytes':pdf.stat().st_size,
        'size_mb':round(pdf.stat().st_size/1_000_000,2),
        'selectable_word_count':len(alltext.split()),
        'embedded_fonts':list(fonts),'required_text_checks':len(required),
        'contact_links':sorted(set(links)),'layout_bounds':'pass',
        'demo_video':'linked' if demo_url else 'pending demo URL; no placeholder link',
        'fictional_sample_arithmetic':'pass','production_data_or_actions':'none',
        'visual_review':'All final page PNGs and phone-width previews reviewed' if '--visual-reviewed' in sys.argv else 'Pending manual review'}
(root/'source/validation.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
