#!/usr/bin/env python3
"""Optional: regenerate the bundled static Inter instances with FontTools."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root=Path(__file__).resolve().parent.parent/'assets/fonts'
for style,weight in [('Regular',400),('Medium',500),('SemiBold',600)]:
    font=instantiateVariableFont(TTFont(root/'Inter.ttf'),{'wght':weight,'opsz':14},inplace=True,updateFontNames=True)
    # Distinct PostScript names keep ReportLab from deduplicating the three
    # optical-size instances as a single regular face.
    for record in font['name'].names:
        if record.nameID==6:
            record.string=f'Inter-{style}'.encode(record.getEncoding())
    font.save(root/f'Inter-{style}.ttf')
print('Prepared Inter Regular, Medium and SemiBold')
