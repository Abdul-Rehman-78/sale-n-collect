#!/usr/bin/env python3
"""Urdu counterpart of the English brochure; RTL layout and selectable text.

Install requirements-urdu.txt, then run this file. Product captures use the Urdu interface with fictional demo data.
"""
from __future__ import annotations
import ast
from functools import lru_cache
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
from arabic_reshaper import ArabicReshaper
from bidi.algorithm import get_display
from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfdoc import PDFString
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ASSETS=ROOT/'assets'
COPY=json.loads((ROOT/'source/content-urdu.json').read_text())
CONTACT=json.loads((ROOT/'source/contact-links.json').read_text())
W,H=A4;M=15*72/25.4;CW=W-2*M;R=W-M
C={k:colors.HexColor(v) for k,v in {
 'canvas':'#F1F0EC','white':'#FFFFFF','forest':'#274B3F','ink':'#131313',
 'muted':'#5E5E5A','border':'#E7E5E0','lime':'#D9EDBF','lavender':'#DCD2FB',
 'soft':'#F6F5F2','onForest':'#F7FAF3','softForest':'#D0DFD5'}.items()}
for name,file in [('Inter','Inter-Regular.ttf'),('InterMedium','Inter-Medium.ttf'),
                  ('InterSemiBold','Inter-SemiBold.ttf'),('Urdu','NotoNaskhArabic-Regular.ttf')]:
 pdfmetrics.registerFont(TTFont(name,str(ASSETS/'fonts'/file)))
OUT=ROOT/'jadeedx-erp-product-showcase-urdu.pdf'
c=canvas.Canvas(str(OUT),pagesize=A4,pageCompression=1,initialFontName='Inter')
c.setTitle('JadeedX ERP | Urdu Product Showcase')
c.setAuthor('JadeedX')
c._doc.Catalog.Lang=PDFString('ur-PK')
c.setViewerPreference('Direction','R2L')
c.setSubject('Urdu showcase: invoicing, AI documents, FBR and annual starting price')
layout=[];page_no=0
reshaper=ArabicReshaper(configuration={'delete_harakat':False,'shift_harakat_position':True})

@lru_cache(maxsize=4096)
def shaped(s):
 return get_display(reshaper.reshape(s),base_dir='R')

def text(s,x,top,size=10.5,font='Inter',color='ink',tracking=0,align='left',ident=''):
 width=pdfmetrics.stringWidth(s,font,size)+max(0,len(s)-1)*tracking
 if align=='right':x-=width
 elif align=='center':x-=width/2
 c.saveState();obj=c.beginText(x,H-top-size*.82)
 obj.setFont(font,size);obj.setFillColor(C[color]);obj.setCharSpace(tracking)
 obj.textOut(s);c.drawText(obj);c.restoreState()
 layout.append({'page':page_no,'id':ident,'text':s,'bbox':[x,top,width,size*1.2],'direction':'ltr'})
 return width

# Reuse only the established geometric helper definitions. Loading the full
# English module would execute its authoring code and overwrite that PDF.
helper_names={'box','line','image','icon','phone','contact_card','ink_centered_text_position','whatsapp_icon'}
source=ast.parse((ROOT/'source/build_showcase.py').read_text())
helpers=ast.Module(body=[n for n in source.body if isinstance(n,ast.FunctionDef) and n.name in helper_names],type_ignores=[])
exec(compile(helpers,'shared_showcase_primitives','exec'),globals())

def u(s,right,top,size=12.5,color='ink',align='right',ident=''):
 visual=shaped(s);width=pdfmetrics.stringWidth(visual,'Urdu',size)
 x=right-width if align=='right' else right-width/2 if align=='center' else right
 missing=[ch for ch in visual if not ch.isspace() and ord(ch) not in pdfmetrics.getFont('Urdu').face.charToGlyph]
 if missing:raise ValueError(f'Missing Urdu glyphs: {missing}')
 actual='FEFF'+s.encode('utf-16-be').hex().upper()
 c._code.append('/Span <</ActualText <'+actual+'>>> BDC')
 c.saveState();c.setFont('Urdu',size);c.setFillColor(C[color])
 c.drawString(x,H-top-size*.85,visual);c.restoreState();c._code.append('EMC')
 layout.append({'page':page_no,'id':ident,'text':s,'visual':visual,'bbox':[x,top,width,size*1.4],'direction':'rtl'})
 return width

def para(s,x,top,w,size=12.5,leading=17,max_h=None,color='muted',ident=''):
 lines=[];current=''
 for word in s.split():
  candidate=(current+' '+word).strip()
  if current and pdfmetrics.stringWidth(shaped(candidate),'Urdu',size)>w:
   lines.append(current);current=word
  else:current=candidate
 if current:lines.append(current)
 height=len(lines)*leading
 if max_h is not None and height>max_h+.01:raise ValueError(f'Overflow p{page_no} {ident}: {height} > {max_h}; {lines}')
 for i,line_text in enumerate(lines):u(line_text,x+w,top+i*leading,size,color,ident=f'{ident}-line-{i}')
 return height

def contact_label(s,center,top,size,color='ink',ident=''):
 return u(s,center,top-2,size*1.22,color,align='center',ident=ident)

def contact_button_label(s,center,center_top):
 size=12.2*1.22
 x,top=ink_centered_text_position(shaped(s),'Urdu',size,center,center_top,.85)
 return u(s,x,top,size,'onForest',align='center',ident='p4-watch')

def heading(lines):
 for i,s in enumerate(lines):u(s,R,61+i*39,30.5,ident=f'page-{page_no}-heading-{i}')

def begin(n):
 global page_no
 page_no=n;c.setFillColor(C['canvas']);c.rect(0,0,W,H,stroke=0,fill=1)
 text('JadeedX ERP',R,24,8.5,'InterMedium','forest',align='right')
 u('JadeedX ERP کا تعارف',M,24,9.2,'muted',align='left')

def footer(email=True):
 line(M,806,R,806)
 text('jadeedx.com',M,816,8.5,'InterMedium','forest')
 c.linkURL('https://jadeedx.com',(M,H-827,M+75,H-814),relative=0,thickness=0)
 if email:
  mail=COPY['page3']['email'];width=text(mail,R,816,8.5,'InterMedium','forest',align='right')
  c.linkURL('mailto:'+mail,(R-width-3,H-827,R,H-814),relative=0,thickness=0)
 c.showPage()

def left_arrow(x,y,size=13):
 line(x,y,x-size,y,'forest',1)
 line(x-size+4,y-4,x-size,y,'forest',1)
 line(x-size+4,y+4,x-size,y,'forest',1)

p=COPY['page1'];begin(1);heading(p['title'])
image('document-intelligence.png',M,50,145)
para(p['intro'],M,150,CW,13,18,max_h=54,ident='p1-intro')
box(M,215,CW,368,'white',14);image('dashboard-urdu.jpg',M+4,219,CW-8,radius=10)
para(p['caption'],M,594,CW,10.5,15,max_h=16,ident='p1-caption')
gap=11;cardw=(CW-2*gap)/3
for i,s in enumerate(p['strip']):
 x=R-cardw-i*(cardw+gap);box(x,619,cardw,31,'white',9)
 icon(['chart','doc','devices'][i],x+cardw-26,627,15)
 u(s,x+cardw-34,628,12.2,'forest',ident=f'p1-strip-{i}')
for i,b in enumerate(p['benefits']):
 x=R-cardw-i*(cardw+gap);box(x,667,cardw,119,['white','lavender','lime'][i],13)
 icon(['chart','doc','stock'][i],x+cardw-32,681,18)
 u(b['title'],x+cardw-14,709,14,ident=f'p1-benefit-title-{i}')
 para(b['body'],x+14,736,cardw-28,12.2,16,max_h=48,ident=f'p1-benefit-{i}')
footer()

p=COPY['page2'];begin(2);heading(p['title'])
para(p['intro'],M,150,CW,12.5,17,max_h=34,ident='p2-intro')
box(M,194,CW,141,'white',14)
u(p['extractTitle'],R-16,208,17,ident='p2-extraction-title')
para(p['extractBody'],M+16,235,CW-32,12.3,17,max_h=34,ident='p2-extraction')
line(M+16,273,R-16,273)
for i,s in enumerate(p['checks']):
 xr=R-16-(i%2)*245;yy=285+(i//2)*23
 c.setStrokeColor(C['forest']);c.setLineWidth(1.2)
 c.line(xr-8,H-yy-5,xr-5,H-yy-8);c.line(xr-5,H-yy-8,xr,H-yy-2)
 u(s,xr-17,yy,13,'forest',ident=f'p2-check-{i}')
u(p['chainTitle'],R,354,16,ident='p2-chain-title')
nodew=(CW-46)/3
for i,label in enumerate(p['chain']):
 x=R-nodew-i*(nodew+23);box(x,382,nodew,39,'white',10)
 icon('doc',x+nodew-28,393,16);u(label,x+nodew-37,393,13,'forest',ident=f'p2-chain-{i}')
 if i<2:left_arrow(x-5,401.5)
para(p['chainNote'],M,431,CW,12,17,max_h=18,ident='p2-chain-note')

mobilew=248;mobilex=R-mobilew;assistx=M;assistw=CW-272;ar=assistx+assistw
box(mobilex,460,mobilew,277,'forest',14)
for i,file in enumerate(['mobile-dashboard-urdu.jpg','mobile-sales-urdu.jpg']):
 xx=mobilex+131-i*115
 u(['ڈیش بورڈ','فروخت + FBR'][i],xx+50,467,9.5,'onForest',align='center')
 phone(file,xx,485,100)
u('موبائل سکرینیں، نمونے کے ڈیٹا کے ساتھ',mobilex+mobilew/2,718,9.6,'softForest',align='center')
u(p['assistantTitle'],ar,462,15.5,ident='p2-assistant-title')
para(p['assistantBody'],assistx,490,assistw,12.4,17,max_h=42,ident='p2-assistant')
for i,q in enumerate(p['questions']):
 yy=539+i*37;box(assistx,yy,assistw,29,'white',8)
 u(q,ar-10,yy+6.5,12.2,'forest',ident=f'p2-question-{i}')
box(assistx,625,assistw,112,'lavender',12)
u(p['languageTitle'],ar-14,638,15,ident='p2-language-title')
lw=(assistw-40)/3
for i,label in enumerate(['English','Roman Urdu','اردو']):
 xx=ar-14-lw-i*(lw+6);box(xx,664,lw,28,'white',7)
 if i<2:text(label,xx+lw/2,673,10,'InterMedium','forest',align='center')
 else:u(label,xx+lw/2,667,17,'forest',align='center')
u(p['languageNote'],ar-14,708,11.5,'muted',ident='p2-language-note')
box(M,752,CW,49,'white',11)
u(p['customLabel'],R-14,759,14,'forest',ident='p2-custom-label')
u(p['customBody'],R-14,782,12.2,'muted',ident='p2-custom')
footer()

p=COPY['page3'];begin(3);heading(p['title'])
para(p['intro'],M,150,CW,12.5,17,max_h=34,ident='p3-intro')
for i,step in enumerate(p['steps']):
 xx=R-cardw-i*(cardw+gap);box(xx,201,cardw,153,'lime' if i==2 else 'white',13)
 box(xx+cardw-37,215,23,23,'forest',8)
 text(str(i+1),xx+cardw-25.5,221,11.5,'InterMedium','white',align='center')
 u(step['title'],xx+cardw-14,248,15,ident=f'p3-step-title-{i}')
 para(step['body'],xx+14,274,cardw-28,12.2,16.5,max_h=70,ident=f'p3-step-{i}')
invoicew=258;hsw=CW-276
box(R-invoicew,376,invoicew,229,'white',11,stroke='border')
image('invoice-preview-urdu.jpg',R-invoicew+5,392,invoicew-10,crop=(40,43,754,600),radius=4)
box(M,376,hsw,229,'lime',13)
icon('hs',M+hsw-31,391,17)
u(p['hsTitle'],M+hsw-41,390,14.3,'forest',ident='p3-hs-title')
para(p['hsBody'],M+14,423,hsw-28,12.3,17,max_h=70,ident='p3-hs')
line(M+14,497,M+hsw-14,497,'forest',.4)
u(p['auditTitle'],M+hsw-14,512,13.4,'forest',ident='p3-audit-title')
para(p['auditBody'],M+14,539,hsw-28,12.2,17,max_h=56,ident='p3-audit')
colw=(CW-24)/2
u(p['detailsTitle'],R,615,15,ident='p3-print-title')
para(p['detailsBody'],R-colw,640,colw,12.1,17,max_h=55,ident='p3-print')
u(p['commsTitle'],M+colw,615,15,ident='p3-comms-title')
para(p['commsBody'],M,640,colw,12.1,17,max_h=55,ident='p3-comms')
box(M,706,CW,95,'forest',13)
u(p['pricingLabel'],R-16,718,13,'softForest',ident='p3-price-label')
numw=text(p['pricingAmount'],R-16,743,31,'InterSemiBold','onForest',-.6,align='right',ident='p3-price')
u(p['pricingPeriod'],R-24-numw,757.4,13,'onForest',ident='p3-price-period')
line(R-231,721,R-231,786,'softForest',.5)
u(p['ctaTitle'],M+CW-249,718,15.5,'onForest',ident='p3-cta')
para(p['ctaBody'],M+16,746,CW-265,12.3,17,max_h=51,color='softForest',ident='p3-custom')
footer()

begin(4)
contact_card(COPY['page4'],'dashboard-urdu.jpg',rtl=True)
footer(email=False)
c.save()
(ROOT/'source/layout-bounds-urdu.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2))
print(f'Created {OUT} ({OUT.stat().st_size:,} bytes)')
