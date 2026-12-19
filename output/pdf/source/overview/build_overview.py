#!/usr/bin/env python3
"""Build concise English/Urdu overviews and copy the existing final pages intact."""
from __future__ import annotations

import hashlib
import io
import json
import sys
from functools import lru_cache
from pathlib import Path
from struct import unpack_from

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).resolve().parent
# Reuse locally installed shaping dependencies when available; no download needed.
LOCAL_DEPS = ROOT.parents[1] / 'tmp/pdfs/jadeedx-urdu-deps'
if LOCAL_DEPS.exists():
    sys.path.insert(0, str(LOCAL_DEPS))

from arabic_reshaper import ArabicReshaper
from bidi.algorithm import get_display
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, TextStringObject
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.graphics.shapes import _renderPath
from reportlab.graphics.svgpath import SvgPath

W, H = A4
M = 44
CW = W - M * 2
PALETTE = {k: colors.HexColor(v) for k, v in {
    'canvas': '#F1F0EC', 'white': '#FFFFFF', 'forest': '#274B3F',
    'ink': '#131313', 'muted': '#555650', 'line': '#DADBD3',
    'lime': '#D9EDBF', 'lavender': '#DCD2FB', 'soft': '#F8F8F4',
    'onForest': '#F7FAF3', 'softForest': '#D0DFD5',
}.items()}

for name, filename in [('Inter', 'Inter-Regular.ttf'),
                       ('InterMedium', 'Inter-Medium.ttf'),
                       ('InterSemiBold', 'Inter-SemiBold.ttf'),
                       ('Urdu', 'NotoNaskhArabic-Regular.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(ROOT / 'assets/fonts' / filename)))

RESHAPER = ArabicReshaper(configuration={'delete_harakat': False, 'shift_harakat_position': True})
LUCIDE_ICONS = json.loads((SOURCE/'icons/lucide-icons.json').read_text())['icons']


@lru_cache(maxsize=4096)
def shape(s):
    return get_display(RESHAPER.reshape(s), base_dir='R')


class Overview:
    def __init__(self, edition):
        self.edition = edition
        self.rtl = edition == 'urdu'
        self.copy = json.loads((SOURCE / f'content-{edition}.json').read_text())
        self.bounds = []
        self.page = 0
        self.buffer = io.BytesIO()
        self.c = canvas.Canvas(self.buffer, pagesize=A4, pageCompression=1,
                               initialFontName='Inter')

    def fill(self, color):
        self.c.setFillColor(PALETTE[color])

    def box(self, x, top, width, height, color='white', radius=12):
        self.fill(color)
        self.c.roundRect(x, H - top - height, width, height, radius, fill=1, stroke=0)

    def rule(self, x1, y1, x2, y2, color='line', width=.6):
        self.c.setStrokeColor(PALETTE[color])
        self.c.setLineWidth(width)
        self.c.line(x1, H-y1, x2, H-y2)

    def line(self, s, x, top, size, color='ink', bold=False, align=None,
             width=0, latin=False, ident=''):
        rtl = self.rtl and not latin
        font = 'Urdu' if rtl else ('InterSemiBold' if bold else 'Inter')
        visual = shape(s) if rtl else s
        glyphs = pdfmetrics.getFont(font).face.charToGlyph
        missing = [ch for ch in visual if not ch.isspace() and ord(ch) not in glyphs]
        if missing:
            raise ValueError(f'Missing glyphs {missing!r}: {s}')
        measured = pdfmetrics.stringWidth(visual, font, size)
        align = align or ('right' if rtl else 'left')
        actual_x = x + (width-measured if align == 'right' else
                        (width-measured)/2 if align == 'center' else 0)
        if rtl:
            actual = 'FEFF' + s.encode('utf-16-be').hex().upper()
            self.c._code.append('/Span <</ActualText <' + actual + '>>> BDC')
        self.fill(color)
        self.c.setFont(font, size)
        self.c.drawString(actual_x, H-top-size*.87, visual)
        if rtl:
            self.c._code.append('EMC')
        face = pdfmetrics.getFont(font).face
        glyf = face.get_table('glyf')
        scale = size / face.unitsPerEm
        cursor = 0
        ink = []
        for ch in visual:
            glyph = face.charToGlyph[ord(ch)]
            start, end = face.glyphPos[glyph:glyph+2]
            if end > start:
                _, xmin, ymin, xmax, ymax = unpack_from('>5h',glyf,start)
                ink.append((cursor+xmin*scale,ymin*scale,cursor+xmax*scale,ymax*scale))
            cursor += face.charWidths[ord(ch)] * size/1000
        xmin = min(b[0] for b in ink)
        ymin = min(b[1] for b in ink)
        xmax = max(b[2] for b in ink)
        ymax = max(b[3] for b in ink)
        self.bounds.append({'page': self.page, 'id': ident, 'text': s,
                            'bbox': [actual_x+xmin, top+size*.87-ymax, xmax-xmin, ymax-ymin],
                            'baseline': top+size*.87,
                            'rtl': rtl, 'font_size': size})

    def wrap(self, s, width, size, bold=False, balance_last=False):
        font = 'Urdu' if self.rtl else ('InterSemiBold' if bold else 'Inter')
        lines = []
        current = ''
        for word in s.split():
            candidate = (current + ' ' + word).strip()
            visual = shape(candidate) if self.rtl else candidate
            if current and pdfmetrics.stringWidth(visual, font, size) > width:
                lines.append(current)
                current = word
            else:
                current = candidate
        if current:
            lines.append(current)
        if balance_last and len(lines)>1:
            def measured(value):
                return pdfmetrics.stringWidth(shape(value) if self.rtl else value,font,size)
            while measured(lines[-1]) < width*.35:
                previous = lines[-2].split()
                if len(previous)<2:
                    break
                candidate = previous[-1]+' '+lines[-1]
                remainder = ' '.join(previous[:-1])
                if measured(candidate)>width or measured(remainder)<width*.4:
                    break
                lines[-2],lines[-1] = remainder,candidate
        return lines

    def para(self, s, x, top, width, size=None, leading=None, color='muted',
             max_height=None, bold=False, ident='', balance_last=False):
        size = size or (15.2 if self.rtl else 13.1)
        leading = leading or (22 if self.rtl else 19)
        lines = self.wrap(s, width, size, bold, balance_last)
        height = (len(lines)-1)*leading + size*1.25
        if max_height and height > max_height + .01:
            raise ValueError(f'{self.edition} page {self.page} {ident}: {height:.1f}pt > {max_height}pt; {lines}')
        for index, sline in enumerate(lines):
            self.line(sline, x, top + index*leading, size, color, bold,
                      width=width, ident=f'{ident}/{index}')
        return height

    def icon(self, kind, x, top, color='forest', size=21):
        c = self.c
        c.saveState()
        c.translate(x, H-top-size)
        c.scale(size/24, size/24)
        c.setStrokeColor(PALETTE[color])
        c.setLineWidth(1.5)
        c.setLineCap(1)
        c.setLineJoin(1)
        if kind in ('doc', 'invoice'):
            c.roundRect(5, 2, 14, 20, 2, stroke=1, fill=0)
            for y in (7, 12, 17):
                c.line(9, y, 15, y)
            if kind == 'invoice':
                c.line(16, 6, 18, 4)
                c.line(18, 4, 22, 9)
        elif kind == 'chart':
            for x0, hh in ((4, 8), (10, 13), (16, 18)):
                c.roundRect(x0, 3, 3, hh, .8, stroke=1, fill=0)
        elif kind == 'scan':
            for xx, yy, dx, dy in ((3,3,1,1),(21,3,-1,1),(3,21,1,-1),(21,21,-1,-1)):
                c.line(xx,yy,xx+5*dx,yy)
                c.line(xx,yy,xx,yy+5*dy)
            c.line(7,12,17,12)
            c.line(8,8,16,8)
        elif kind == 'link':
            c.roundRect(2,9,12,8,3,stroke=1,fill=0)
            c.roundRect(10,5,12,8,3,stroke=1,fill=0)
            c.line(8,12,16,12)
        elif kind == 'people':
            c.circle(9,16,3,stroke=1,fill=0)
            c.circle(18,15,2.5,stroke=1,fill=0)
            c.roundRect(3,3,12,8,3,stroke=1,fill=0)
            c.line(17,10,21,8)
            c.line(21,8,21,4)
        elif kind == 'spark':
            p = c.beginPath()
            for i,(xx,yy) in enumerate(((12,22),(15,15),(22,12),(15,9),(12,2),(9,9),(2,12),(9,15))):
                (p.moveTo if i == 0 else p.lineTo)(xx,yy)
            p.close()
            c.drawPath(p,stroke=1,fill=0)
        c.restoreState()

    def lucide_icon(self, name, x, top, size=22):
        """Render the bundled Lucide paths directly as sharp PDF vectors."""
        c = self.c
        c.saveState()
        c.translate(x,H-top)
        c.scale(size/24,-size/24)
        c.setStrokeColor(PALETTE['forest'])
        c.setLineWidth(1.8)
        c.setLineCap(1)
        c.setLineJoin(1)
        for tag,attrs in LUCIDE_ICONS[name]['node']:
            if tag=='path':
                vector = SvgPath(attrs['d'])
                path = c.beginPath()
                _renderPath(vector,(path.moveTo,path.lineTo,path.curveTo,path.close),forceClose=False)
                c.drawPath(path,stroke=1,fill=0)
            elif tag=='rect':
                c.roundRect(float(attrs.get('x',0)),float(attrs.get('y',0)),
                            float(attrs['width']),float(attrs['height']),
                            float(attrs.get('rx',0)),stroke=1,fill=0)
            elif tag=='line':
                c.line(*(float(attrs[key]) for key in ('x1','y1','x2','y2')))
            elif tag=='circle':
                c.circle(float(attrs['cx']),float(attrs['cy']),float(attrs['r']),stroke=1,fill=0)
            elif tag in ('polyline','polygon'):
                values = list(map(float,attrs['points'].replace(',',' ').split()))
                path = c.beginPath()
                path.moveTo(values[0],values[1])
                for index in range(2,len(values),2):
                    path.lineTo(values[index],values[index+1])
                if tag=='polygon':
                    path.close()
                c.drawPath(path,stroke=1,fill=0)
            else:
                raise ValueError(f'Unsupported Lucide shape: {tag}')
        c.restoreState()

    def begin(self, number):
        self.page = number
        self.fill('canvas')
        self.c.rect(0, 0, W, H, stroke=0, fill=1)
        self.line('JadeedX ERP', M, 27, 9.2, 'forest', bold=True, latin=True)
        self.line(self.copy['label'], M, 27, 9.5 if self.rtl else 7.8,
                  'muted', width=CW, align='right', ident='running-header')
        p = self.copy[f'page{number}']
        self.line(p['eyebrow'], M, 68, 20 if self.rtl else 16,
                  'forest', bold=True, width=CW, ident='eyebrow')
        for i,s in enumerate(p['title']):
            self.line(s, M, 99+i*39, 34 if self.rtl else 31.5,
                      bold=not self.rtl, width=CW, ident=f'title/{i}')

    def footer(self):
        self.rule(M, 808, W-M, 808)
        self.line('jadeedx.com', M, 819, 8.3, 'forest', latin=True)
        self.line('support@erp.jadeedx.com', M, 819, 8.3, 'forest',
                  width=CW, align='right', latin=True)
        self.c.linkURL('https://jadeedx.com', (M,H-832,M+76,H-816), thickness=0)
        self.c.linkURL('mailto:support@erp.jadeedx.com',
                       (W-M-157,H-832,W-M,H-816), thickness=0)
        self.c.showPage()

    def page1(self):
        self.begin(1)
        p = self.copy['page1']
        self.para(p['definition'], M, 199, CW-12, size=17 if self.rtl else 15,
                  leading=25 if self.rtl else 23, max_height=77, color='ink', ident='definition')
        self.line(p['section'], M, 282, 30 if self.rtl else 24,
                  bold=True, width=CW, ident='audiences-heading')
        for i,item in enumerate(p['audiences']):
            y = 338+i*89
            self.box(M,y,CW,77,'white',12)
            badge_x = W-M-50 if self.rtl else M+14
            self.box(badge_x,y+20.5,36,36,['soft','lavender','lime'][i],10)
            self.lucide_icon(['briefcase-business','calculator','package'][i],
                               badge_x+7,y+27.5,size=22)
            tx = M+17 if self.rtl else M+64
            tw = CW-81
            self.line(item['title'],tx,y+20,19 if self.rtl else 14.2,
                      'ink',True,width=tw,ident=f'audience-title/{i}')
            self.para(item['body'],tx,y+44 if self.rtl else y+40,tw,
                      size=15 if self.rtl else 12.8,leading=21 if self.rtl else 18,
                      max_height=32,ident=f'audience/{i}')
        self.box(M,637,CW,112,'lime',14)
        self.line(p['benefitTitle'],M+18,653,20 if self.rtl else 16,
                  'forest',True,width=CW-36,ident='benefit-title')
        self.para(p['benefitBody'],M+18,688,CW-36,
                  max_height=52,color='forest',ident='benefit-body')
        strip = '    |    '.join(p['strip'])
        self.line(strip,M,777,13 if self.rtl else 10.2,
                  'muted',width=CW,align='center',ident='access-strip')
        self.footer()

    def page2(self):
        self.begin(2)
        p = self.copy['page2']
        icons = ['files','file-check-corner','shopping-cart','scan-text','contact-round','chart-no-axes-combined']
        gap = 14
        cardw = (CW-gap)/2
        for i,item in enumerate(p['capabilities']):
            column = i%2
            x = W-M-cardw-column*(cardw+gap) if self.rtl else M+column*(cardw+gap)
            y = 195+(i//2)*146
            self.box(x,y,cardw,132,'white',12)
            iconx = x+cardw-37 if self.rtl else x+15
            self.lucide_icon(icons[i],iconx,y+16,size=22)
            tx = x+16 if self.rtl else x+48
            self.para(item['title'],tx,y+17,cardw-64,
                      size=17 if self.rtl else 13,leading=22 if self.rtl else 19,
                      max_height=27,color='forest',bold=True,ident=f'capability-title/{i}')
            self.rule(x+16,y+47,x+cardw-16,y+47)
            self.para(item['body'],x+16,y+59,cardw-32,
                      size=15 if self.rtl else 12.2,
                      leading=20.5 if self.rtl else 17.5,
                      max_height=62,ident=f'capability/{i}',balance_last=True)
        self.line(p['workflowTitle'],M,650,18.5 if self.rtl else 14.6,
                  'ink',True,width=CW,ident='workflow-heading')
        self.box(M,688,CW,92,'white',12)
        workflow_inset = 10
        colw = (CW-2*workflow_inset)/3
        for i,step in enumerate(p['steps']):
            x = W-M-workflow_inset-(i+1)*colw if self.rtl else M+workflow_inset+i*colw
            if i == 2:
                self.box(x,698,colw,72,'lime',9)
            numberx = x+colw-30 if self.rtl else x+10
            self.box(numberx,703,20,20,'forest',6)
            self.line(str(i+1),numberx,708,9.5,'onForest',True,
                      width=20,align='center',latin=True,ident=f'workflow-number/{i}')
            tx = x+10 if self.rtl else x+38
            self.line(step['title'],tx,705,15 if self.rtl else 12,
                      'forest',True,width=colw-48,ident=f'workflow-title/{i}')
            self.para(step['body'],x+10,735,colw-20,
                      size=13 if self.rtl else 11.5,
                      leading=17 if self.rtl else 15,max_height=34,ident=f'workflow-body/{i}')
            if i == 0:
                divider = x if self.rtl else x+colw
                self.rule(divider,705,divider,762)
        self.line(p['setupNote'],M,790,10.2 if self.rtl else 8.3,
                  'muted',width=CW,ident='setup-note')
        self.footer()

    def page3(self):
        self.begin(3)
        p = self.copy['page3']
        for i,item in enumerate(p['reasons']):
            y = 208+i*91
            numberx = W-M-29 if self.rtl else M
            self.box(numberx,y+1,29,29,['lime','lavender','white'][i],9)
            self.line(str(i+1),numberx,y+8,12,'forest',True,width=29,
                      align='center',latin=True,ident=f'reason-number/{i}')
            tx = M if self.rtl else M+45
            tw = CW-45
            self.line(item['title'],tx,y,19 if self.rtl else 15,
                      'ink',True,width=tw,ident=f'reason-title/{i}')
            self.para(item['body'],tx,y+34 if self.rtl else y+30,tw,
                      max_height=45,ident=f'reason/{i}')
            if i < 2:
                self.rule(tx,y+78,tx+tw,y+78)
        self.box(M,497,CW,105,'lavender',14)
        ix = W-M-40 if self.rtl else M+18
        self.icon('spark',ix,514)
        hx = M+18 if self.rtl else M+51
        self.line(p['assistantTitle'],hx,513,20 if self.rtl else 16,
                  'forest',True,width=CW-69,ident='assistant-title')
        self.para(p['assistantBody'],M+18,549,CW-36,
                  max_height=45,color='ink',ident='assistant-body')
        self.line(p['customTitle'],M,628,19 if self.rtl else 15,
                  'ink',True,width=CW,ident='custom-title')
        self.para(p['customBody'],M,660,CW,max_height=45,ident='custom-body')
        self.box(M,719,CW,78,'forest',13)
        if self.rtl:
            px = W-M-213
            self.line(p['priceLabel'],px,731,12,'softForest',width=195,ident='price-label')
            self.line(p['priceAmount'],px,752,27,'onForest',True,width=195,align='right',latin=True,ident='price')
            self.line(p['pricePeriod'],px,780,11.5,'softForest',width=195,ident='price-period')
            self.rule(W-M-232,733,W-M-232,783,'softForest')
            self.para(p['next'],M+18,744,CW-273,size=14.5,leading=21,
                      color='onForest',max_height=44,ident='next-page')
        else:
            self.line(p['priceLabel'],M+18,732,9.6,'softForest',ident='price-label')
            self.line(p['priceAmount'],M+18,754,27,'onForest',True,ident='price')
            self.line(p['pricePeriod'],M+175,767,10.8,'onForest',ident='price-period')
            self.rule(M+231,733,M+231,783,'softForest')
            self.para(p['next'],M+249,744,CW-267,size=12.2,leading=18,
                      color='onForest',max_height=44,ident='next-page')
        self.footer()

    def build(self):
        self.page1()
        self.page2()
        self.page3()
        self.c.save()
        content = PdfReader(self.buffer)
        suffix = '-urdu' if self.rtl else ''
        original = ROOT / f'jadeedx-erp-product-showcase{suffix}.pdf'
        source = PdfReader(original)
        writer = PdfWriter()
        for page in content.pages:
            writer.add_page(page)
        writer.add_page(source.pages[-1])
        writer.add_metadata({'/Title': 'JadeedX ERP | Product Overview' + (' | Urdu' if self.rtl else ''),
                             '/Author': 'JadeedX',
                             '/Subject': 'What JadeedX ERP does, who it serves and why choose it',
                             '/Creator': 'JadeedX / ReportLab and pypdf'})
        writer.root_object[NameObject('/Lang')] = TextStringObject('ur-PK' if self.rtl else 'en-PK')
        if self.rtl:
            writer.create_viewer_preferences().direction = '/R2L'
        target = ROOT / f'jadeedx-erp-product-overview{suffix}.pdf'
        with target.open('wb') as stream:
            writer.write(stream)
        (SOURCE/f'layout-{self.edition}.json').write_text(
            json.dumps(self.bounds,ensure_ascii=False,indent=2))
        print(json.dumps({'edition':self.edition,'file':str(target),
                          'pages':4,'bytes':target.stat().st_size,
                          'original_sha256':hashlib.sha256(original.read_bytes()).hexdigest()}))


if __name__ == '__main__':
    for edition in ('en', 'urdu'):
        Overview(edition).build()
