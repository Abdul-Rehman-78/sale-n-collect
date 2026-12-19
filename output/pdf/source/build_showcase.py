#!/usr/bin/env python3
"""Build the four-page showcase using real product captures and editable copy.

Requires reportlab and Pillow. Paths resolve relative to this file; no ERP
server, database or network access is needed to rebuild the final PDF.
"""
from __future__ import annotations

import io
import json
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'
COPY = json.loads((ROOT / 'source/content.json').read_text())
CONTACT = json.loads((ROOT / 'source/contact-links.json').read_text())
W, H = A4
M = 15 * 72 / 25.4
CW = W - 2 * M
C = {k: colors.HexColor(v) for k,v in {
    'canvas':'#F1F0EC', 'white':'#FFFFFF', 'forest':'#274B3F',
    'ink':'#131313', 'muted':'#5E5E5A', 'border':'#E7E5E0',
    'lime':'#D9EDBF', 'lavender':'#DCD2FB', 'soft':'#F6F5F2',
    'onForest':'#F7FAF3', 'softForest':'#D0DFD5',
}.items()}

for name, file in [('Inter','Inter-Regular.ttf'), ('InterMedium','Inter-Medium.ttf'),
                   ('InterSemiBold','Inter-SemiBold.ttf'), ('NotoNaskh','NotoNaskhArabic-Regular.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(ASSETS / 'fonts' / file)))
pdfmetrics.registerFontFamily('Inter',normal='Inter',bold='InterSemiBold',italic='Inter',boldItalic='InterSemiBold')

OUT = ROOT / 'jadeedx-erp-product-showcase.pdf'
c = canvas.Canvas(str(OUT), pagesize=A4, pageCompression=1, initialFontName='Inter')
c.setTitle('JadeedX ERP | Product Showcase')
c.setAuthor('JadeedX')
c.setSubject('Connected invoicing, document intelligence, inventory workflows and FBR integration')
c.setCreator('JadeedX product showcase / ReportLab')
layout = []
page_no = 0

def box(x, top, w, h, fill='white', radius=12, stroke=None):
    c.setFillColor(C.get(fill, fill))
    c.setStrokeColor(C.get(stroke, stroke) if stroke else C.get(fill, fill))
    c.setLineWidth(.65)
    c.roundRect(x, H-top-h, w, h, radius, fill=1, stroke=1 if stroke else 0)

def line(x1, top1, x2, top2, color='border', width=.7):
    c.setStrokeColor(C[color]); c.setLineWidth(width)
    c.line(x1,H-top1,x2,H-top2)

def text(s, x, top, size=10.5, font='Inter', color='ink', tracking=0, align='left', ident=''):
    width = pdfmetrics.stringWidth(s,font,size) + max(0,len(s)-1)*tracking
    if align=='right': x -= width
    if align=='center': x -= width/2
    c.saveState()
    obj=c.beginText(x,H-top-size*.82)
    obj.setFont(font,size);obj.setFillColor(C[color]);obj.setCharSpace(tracking)
    obj.textOut(s);c.drawText(obj)
    c.restoreState()
    layout.append({'page':page_no,'id':ident,'type':'text','text':s,'bbox':[x,top,width,size*1.2]})
    return width

def para(s, x, top, w, size=10.5, leading=None, color='muted', font='Inter', max_h=None, ident=''):
    style=ParagraphStyle('p',fontName=font,fontSize=size,leading=leading or size*1.34,
                         textColor=C[color],splitLongWords=False)
    p=Paragraph(escape(s),style)
    _,height=p.wrap(w,H)
    if max_h is not None and height>max_h+.01:
        raise ValueError(f'Overflow on page {page_no}: {ident} needs {height:.1f}, has {max_h}')
    p.drawOn(c,x,H-top-height)
    layout.append({'page':page_no,'id':ident,'type':'paragraph','text':s,'bbox':[x,top,w,height]})
    return height

def image(file,x,top,w,h=None,radius=0,crop=None):
    im=Image.open(ASSETS/file)
    if crop: im=im.crop(crop)
    h=h or w*im.height/im.width
    c.saveState()
    if radius:
        path=c.beginPath();path.roundRect(x,H-top-h,w,h,radius)
        c.clipPath(path,stroke=0,fill=0)
    c.drawImage(ImageReader(im),x,H-top-h,w,h,mask='auto')
    c.restoreState()
    return h

def phone(file,x,top,w):
    """Vector handset around an untouched responsive product capture."""
    inset=w*.025
    screen_w=w-2*inset
    status_h=w*.10
    screen_h=screen_w*844/390
    h=screen_h+status_h+inset*2+w*.05
    c.saveState()
    c.setFillColor(C['forest']);c.setFillAlpha(.10)
    c.roundRect(x+3,H-top-h-5,w,h,w*.11,stroke=0,fill=1)
    c.restoreState()
    box(x,top,w,h,'ink',w*.11)
    box(x+inset,top+inset,screen_w,h-2*inset,'white',w*.085)
    image(file,x+inset,top+inset+status_h,screen_w,screen_h,radius=w*.012)
    text('9:41',x+w*.095,top+w*.047,w*.041,'InterSemiBold')
    for i in range(3):
        box(x+w*(.772+i*.018),top+w*(.076-i*.009),w*.011,w*(.021+i*.009),'ink',.2)
    c.setStrokeColor(C['ink']);c.setLineWidth(.45)
    c.roundRect(x+w*.846,H-top-w*.086,w*.063,w*.027,w*.006,stroke=1,fill=0)
    box(x+w*.852,top+w*.064,w*.047,w*.016,'ink',.2)
    box(x+w*.37,top+h-w*.036,w*.26,w*.009,'ink',w*.005)
    return h

def arrow(x,top,size=12,color='forest'):
    line(x,top,x+size,top,color,1)
    line(x+size-4,top-4,x+size,top,color,1)
    line(x+size-4,top+4,x+size,top,color,1)

def icon(kind,x,top,size=17,color='forest'):
    c.saveState();c.translate(x,H-top-size);c.scale(size/24,size/24)
    c.setLineWidth(1.5);c.setLineJoin(1);c.setLineCap(1);c.setStrokeColor(C[color])
    if kind=='chart':
        for xx,hh in [(4,8),(10,13),(16,18)]: c.roundRect(xx,3,3,hh,1,stroke=1,fill=0)
    elif kind=='doc':
        c.roundRect(5,2,14,20,2,stroke=1,fill=0)
        for yy in [7,12,17]:c.line(9,yy,15,yy)
    elif kind=='stock':
        p=c.beginPath();p.moveTo(2,17);p.lineTo(12,22);p.lineTo(22,17);p.lineTo(12,12);p.close()
        c.drawPath(p);c.line(2,17,2,7);c.line(2,7,12,2);c.line(12,2,22,7);c.line(22,7,22,17);c.line(12,12,12,2)
    elif kind=='hs':
        c.line(8,21,6,3);c.line(17,21,15,3);c.line(3,15,21,15);c.line(2,9,20,9)
    elif kind=='devices':
        c.roundRect(2,8,15,13,1.5,stroke=1,fill=0)
        c.line(7,5,13,5);c.line(10,5,10,8)
        c.roundRect(15,2,7,14,1.5,stroke=1,fill=0)
        c.line(17,5,20,5)
    c.restoreState()

def begin(n):
    global page_no
    page_no=n
    c.setFillColor(C['canvas']);c.rect(0,0,W,H,stroke=0,fill=1)
    text('JadeedX ERP',M,24,8.5,'InterMedium','forest')
    text('PRODUCT SHOWCASE',W-M,25,6.5,'InterMedium','muted',.8,'right')

def title(lines, top=62, size=31.5, leading=35.5):
    for i,s in enumerate(lines): text(s,M,top+i*leading,size,'InterMedium','ink',-.75)

def contact_label(s, center, top, size, color='ink', ident=''):
    return text(s,center,top,size,'InterMedium',color,align='center',ident=ident)

def ink_centered_text_position(s, font, size, center_x, center_top, baseline_ratio):
    """Center the visible glyphs, rather than the font's nominal line box."""
    from struct import unpack_from
    face=pdfmetrics.getFont(font).face
    glyf=face.get_table('glyf');scale=size/face.unitsPerEm
    cursor=0;bounds=[]
    for ch in s:
        glyph=face.charToGlyph[ord(ch)]
        start,end=face.glyphPos[glyph:glyph+2]
        if end>start:
            _,xmin,ymin,xmax,ymax=unpack_from('>5h',glyf,start)
            bounds.append((cursor+xmin*scale,ymin*scale,cursor+xmax*scale,ymax*scale))
        cursor+=face.charWidths[ord(ch)]*size/1000
    xmin=min(b[0] for b in bounds);ymin=min(b[1] for b in bounds)
    xmax=max(b[2] for b in bounds);ymax=max(b[3] for b in bounds)
    return center_x+cursor/2-(xmin+xmax)/2,center_top+(ymin+ymax)/2-size*baseline_ratio

def contact_button_label(s, center, center_top):
    size=12.2
    x,top=ink_centered_text_position(s,'InterMedium',size,center,center_top,.82)
    return text(s,x,top,size,'InterMedium','onForest',align='center',ident='p4-watch')

def whatsapp_icon(center_x, center_y, size=20):
    """Draw the bundled Simple Icons WhatsApp mark as a sharp vector."""
    from xml.etree import ElementTree
    from reportlab.graphics.shapes import _renderPath
    from reportlab.graphics.svgpath import SvgPath
    svg=ElementTree.parse(ASSETS/'whatsapp.svg')
    path=svg.getroot().find('{http://www.w3.org/2000/svg}path').attrib['d']
    vector=SvgPath(path,vswap=True)
    pdf_path=c.beginPath()
    _renderPath(vector,(pdf_path.moveTo,pdf_path.lineTo,pdf_path.curveTo,pdf_path.close),forceClose=True)
    c.saveState()
    c.translate(center_x-size/2,center_y-size/2);c.scale(size/24,size/24)
    c.setFillColor(C['forest'])
    c.drawPath(pdf_path,stroke=0,fill=1,fillMode=vector.fillMode)
    c.restoreState()

def contact_card(p, dashboard, rtl=False):
    """Shared fourth-page geometry; localized labels are supplied by each builder."""
    cardw=456;cardh=604;x=(W-cardw)/2;top=(H-cardh)/2
    innerx=x+24;innerw=cardw-48
    c.saveState()
    c.setFillColor(C['forest']);c.setFillAlpha(.055)
    c.roundRect(x,H-top-cardh-5,cardw,cardh,22,stroke=0,fill=1)
    c.restoreState()
    box(x,top,cardw,cardh,'white',22)
    contact_label(p['title'],W/2,top+31,24.8,'ink','p4-title')
    contact_label(p['intro'],W/2,top+72,10.4,'muted','p4-intro')

    preview_top=top+107;preview_h=innerw*9/16
    with Image.open(ASSETS/dashboard) as capture:
        crop=(0,0,capture.width,min(capture.height,round(capture.width*9/16)))
    image(dashboard,innerx,preview_top,innerw,preview_h,radius=13,crop=crop)
    c.saveState()
    c.setFillColor(C['forest']);c.setFillAlpha(.30)
    c.roundRect(innerx,H-preview_top-preview_h,innerw,preview_h,13,stroke=0,fill=1)
    c.restoreState()
    cy=H-preview_top-preview_h/2
    c.setFillColor(C['lime']);c.circle(W/2,cy,29,stroke=0,fill=1)
    c.setFillColor(C['forest'])
    play=c.beginPath();play.moveTo(W/2-6,cy+10);play.lineTo(W/2+10,cy)
    play.lineTo(W/2-6,cy-10);play.close();c.drawPath(play,stroke=0,fill=1)

    buttonw=230;buttonx=(W-buttonw)/2;button_top=top+356
    box(buttonx,button_top,buttonw,44,'forest',11)
    contact_button_label(p['watchLabel'],W/2,button_top+22)
    demo_url=CONTACT['demoVideoUrl']
    note=p['browserNote'] if demo_url else p['pendingNote']
    contact_label(note,W/2,top+412,9,'muted','p4-demo-status')
    if demo_url:
        c.linkURL(demo_url,(innerx,H-preview_top-preview_h,innerx+innerw,H-preview_top),relative=0,thickness=0)
        c.linkURL(demo_url,(buttonx,H-button_top-44,buttonx+buttonw,H-button_top),relative=0,thickness=0)

    rows=[(p['whatsappLabel'],CONTACT['whatsappDisplay'],CONTACT['whatsappUrl'],'phone'),
          (p['emailLabel'],CONTACT['email'],'mailto:'+CONTACT['email'],'mail')]
    for i,(label,value,url,kind) in enumerate(rows):
        row_top=top+446+i*74
        box(innerx,row_top,innerw,62,'soft',12)
        iconx=innerx+innerw-52 if rtl else innerx+16
        box(iconx,row_top+13,36,36,'white',10)
        cx=iconx+18;icy=H-row_top-31
        c.saveState();c.setStrokeColor(C['forest']);c.setLineWidth(1.35)
        c.setLineCap(1);c.setLineJoin(1)
        if kind=='mail':
            c.roundRect(cx-9,icy-6,18,12,2,stroke=1,fill=0)
            path=c.beginPath();path.moveTo(cx-8,icy+5);path.lineTo(cx,icy-1);path.lineTo(cx+8,icy+5)
            c.drawPath(path,stroke=1,fill=0)
        else:
            whatsapp_icon(cx,icy)
        c.restoreState()
        contact_label(label,W/2,row_top+10,9.2,'muted',f'p4-contact-label-{i}')
        text(value,W/2,row_top+32,15,'InterMedium','forest',align='center',ident=f'p4-contact-value-{i}')
        arrowx=innerx+20 if rtl else innerx+innerw-28
        line(arrowx,row_top+35,arrowx+8,row_top+27,'forest',1)
        line(arrowx+2,row_top+27,arrowx+8,row_top+27,'forest',1)
        line(arrowx+8,row_top+27,arrowx+8,row_top+33,'forest',1)
        c.linkURL(url,(innerx,H-row_top-62,innerx+innerw,H-row_top),relative=0,thickness=0)

def footer(n, email=True):
    line(M,806,W-M,806)
    text(COPY['page3']['website'],M,816,8.5,'InterMedium','forest')
    c.linkURL('https://jadeedx.com',(M,H-827,M+75,H-814),relative=0,thickness=0)
    if email:
        mail=COPY['page3']['email']
        mailw=text(mail,W-M,816,8.5,'InterMedium','forest',align='right')
        c.linkURL('mailto:'+mail,(W-M-mailw-3,H-827,W-M,H-814),relative=0,thickness=0)
    c.showPage()

# Page 1 - one readable introduction, product proof, then audience benefits.
p=COPY['page1'];begin(1)
title(p['title'])
image('document-intelligence.png',400,50,145)
para(p['intro'],M,150,CW,10.8,14.8,max_h=45,ident='p1-intro')
box(M,215,CW,368,'white',14)
image('dashboard.jpg',M+4,219,CW-8,radius=10)
para(p['caption'],M+1,594,CW,8.5,11.5,max_h=24,ident='p1-screen-caption')
strip_y=619
gap=11;cardw=(CW-gap*2)/3
for i,s in enumerate(p['strip']):
    xx=M+i*(cardw+gap)
    box(xx,strip_y,cardw,31,'white',9)
    icon(['chart','doc','devices'][i],xx+11,strip_y+8,15)
    text(s,xx+34,strip_y+11,9.6,'InterMedium','forest')
for i,b in enumerate(p['benefits']):
    x=M+i*(cardw+gap);box(x,667,cardw,119,['white','lavender','lime'][i],13)
    icon(['chart','doc','stock'][i],x+14,681,18)
    text(b['title'],x+14,711,11.1,'InterMedium')
    para(b['body'],x+14,733,cardw-28,10.5,13.5,max_h=45,ident=f'p1-benefit-{i}')
footer(1)

# Page 2 - extraction and linking lead; small mobile views support the story.
p=COPY['page2'];begin(2)
title(p['title'])
para(p['intro'],M,150,CW,10.8,14.8,max_h=30,ident='p2-intro')
box(M,194,CW,141,'white',14)
text(p['extractTitle'],M+16,208,15,'InterMedium')
para(p['extractBody'],M+16,234,CW-32,10.5,14,max_h=28,ident='p2-extraction')
line(M+16,273,W-M-16,273)
for i,s in enumerate(p['checks']):
    xx=M+16+(i%2)*245;yy=285+(i//2)*23
    c.setStrokeColor(C['forest']);c.setLineWidth(1.2)
    c.line(xx,H-yy-5,xx+3,H-yy-8);c.line(xx+3,H-yy-8,xx+8,H-yy-2)
    text(s,xx+17,yy,10.5,'InterMedium','forest')
text(p['chainTitle'],M,355,14,'InterMedium')
chain_y=382;chain_gap=23;nodew=(CW-2*chain_gap)/3
for i,label in enumerate(p['chain']):
    x=M+i*(nodew+chain_gap);box(x,chain_y,nodew,39,'white',10)
    icon('doc',x+12,chain_y+11,16)
    text(label,x+36,chain_y+14,10,'InterMedium','forest')
    if i<2:arrow(x+nodew+5,chain_y+19.5,13)
para(p['chainNote'],M,431,CW,10.5,14,max_h=14,ident='p2-chain-note')

mobilew=248;right=M+272;rightw=CW-272
box(M,460,mobilew,277,'forest',14)
for i,file in enumerate(['mobile-dashboard.jpg','mobile-sales.jpg']):
    xx=M+17+i*115
    text(['DASHBOARD','SALES + FBR'][i],xx+50,469,7.4,'InterMedium','onForest',.45,'center')
    phone(file,xx,485,100)
text('Actual mobile UI / fictional demo data',M+mobilew/2,721,7.5,'Inter','softForest',align='center')
text(p['assistantTitle'],right,463,13.8,'InterMedium',tracking=-.2)
para(p['assistantBody'],right,490,rightw,10.5,14,max_h=42,ident='p2-assistant')
for i,q in enumerate(p['questions']):
    yy=539+i*37
    box(right,yy,rightw,29,'white',8)
    text(q,right+10,yy+9,10.5,'InterMedium','forest')
box(right,625,rightw,112,'lavender',12)
text(p['languageTitle'],right+14,639,12.5,'InterMedium')
language_gap=6;language_w=(rightw-28-language_gap*2)/3
for i,label in enumerate(['English','Roman Urdu','اردو']):
    xx=right+14+i*(language_w+language_gap)
    box(xx,664,language_w,28,'white',7)
    if i<2:
        text(label,xx+language_w/2,673,10,'InterMedium','forest',align='center')
    else:
        c._code.append('/Span <</ActualText <FEFF06270631062F0648>>> BDC')
        text('ودرا',xx+language_w/2,667,17,'NotoNaskh','forest',align='center')
        c._code.append('EMC')
para(p['languageNote'],right+14,708,rightw-28,9.5,12.5,max_h=13,ident='p2-language')
box(M,752,CW,49,'white',11)
text(p['customLabel'],M+14,763,11,'InterMedium','forest')
para(p['customBody'],M+14,783,CW-28,10.5,14,max_h=14,ident='p2-custom')
footer(2)

# Page 3 - daily workflow, invoice tools, then annual starting price and custom work.
p=COPY['page3'];begin(3)
title(p['title'])
para(p['intro'],M,150,CW,10.8,14.8,max_h=30,ident='p3-intro')
gap=11;cardw=(CW-gap*2)/3
for i,step in enumerate(p['steps']):
    xx=M+i*(cardw+gap)
    box(xx,201,cardw,153,'lime' if i==2 else 'white',13)
    box(xx+14,215,23,23,'forest',8)
    text(str(i+1),xx+25.5,221,11.5,'InterMedium','white',align='center')
    text(step['title'],xx+14,249,13.7,'InterMedium')
    para(step['body'],xx+14,274,cardw-28,10.5,13.7,max_h=70,ident=f'p3-step-{i}')

invoicew=258;right=M+276;rightw=CW-276
box(M,376,invoicew,229,'white',11,stroke='border')
image('invoice-preview.jpg',M+5,392,invoicew-10,crop=(40,43,754,600),radius=4)
box(right,376,rightw,229,'lime',13)
icon('hs',right+14,391,17)
text(p['hsTitle'],right+41,392,12.7,'InterMedium','forest',-.2)
para(p['hsBody'],right+14,423,rightw-28,10.5,14,max_h=70,ident='p3-hs')
line(right+14,497,right+rightw-14,497,'forest',.4)
text(p['auditTitle'],right+14,514,11.5,'InterMedium','forest')
para(p['auditBody'],right+14,539,rightw-28,10.5,14,max_h=56,ident='p3-audit')

colgap=24;colw=(CW-colgap)/2
text(p['detailsTitle'],M,617,13,'InterMedium')
para(p['detailsBody'],M,640,colw,10.5,13.5,max_h=55,ident='p3-print')
text(p['commsTitle'],M+colw+colgap,617,13,'InterMedium')
para(p['commsBody'],M+colw+colgap,640,colw,10.5,13.5,max_h=55,ident='p3-comms')

box(M,706,CW,95,'forest',13)
text(p['pricingLabel'],M+16,720,10.5,'InterMedium','softForest',ident='p3-pricing-label')
price_w=text(p['pricingAmount'],M+16,743,31,'InterSemiBold','onForest',-.6,ident='p3-pricing-amount')
text(p['pricingPeriod'],M+21+price_w,758.58,12,'InterMedium','onForest',ident='p3-pricing-period')
line(M+231,721,M+231,786,'softForest',.5)
text(p['ctaTitle'],M+249,720,13.4,'InterMedium','onForest',-.2)
para(p['ctaBody'],M+249,746,CW-265,10.5,13.5,color='softForest',max_h=42,ident='p3-custom')
footer(3)

# Page 4 - linked video preview and direct contact details.
begin(4)
contact_card(COPY['page4'],'dashboard.jpg')
footer(4,email=False)
c.save()
(ROOT/'source/layout-bounds.json').write_text(json.dumps(layout,indent=2,ensure_ascii=False))
print(f'Created {OUT} ({OUT.stat().st_size:,} bytes)')
