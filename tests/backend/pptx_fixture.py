"""Builds a small .pptx using each feature the PowerPoint import handles
(tests/backend/test_backend.py; python-pptx writes it, so no binary file
is kept in the repository)."""

import copy
import io

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Emu, Inches, Pt

P = "http://schemas.openxmlformats.org/presentationml/2006/main"
P14 = "http://schemas.microsoft.com/office/powerpoint/2010/main"


def png(colour, size=(200, 100)):
    buf = io.BytesIO()
    Image.new("RGB", size, colour).save(buf, format="PNG")
    buf.seek(0)
    return buf


def build(path):
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)  # 16:9

    # 1. title slide, dark background
    s1 = prs.slides.add_slide(prs.slide_layouts[0])
    s1.shapes.title.text = "Imported Deck"
    s1.placeholders[1].text = "A subtitle"
    s1.background.fill.solid()
    s1.background.fill.fore_color.rgb = RGBColor(0x10, 0x20, 0x30)

    # 2. content: bullets with levels and formatting
    s2 = prs.slides.add_slide(prs.slide_layouts[1])
    s2.shapes.title.text = "Content"
    body = s2.placeholders[1].text_frame
    body.text = "First point"
    p = body.add_paragraph()
    p.level = 1
    r = p.add_run()
    r.text = "bold sub"
    r.font.bold = True
    p = body.add_paragraph()
    r = p.add_run()
    r.text = "red link"
    r.font.color.rgb = RGBColor(0xFF, 0x00, 0x00)
    r.hyperlink.address = "https://example.org"
    p = body.add_paragraph()
    p.text = "Numbered"
    p._p.get_or_add_pPr().append(etree.SubElement(p._p.get_or_add_pPr(), "{http://schemas.openxmlformats.org/drawingml/2006/main}buAutoNum", type="arabicPeriod"))

    pic = s2.shapes.add_picture(png("blue"), Inches(8), Inches(1.5), width=Inches(4))
    box = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1), Inches(5), Inches(3), Inches(1))
    box.fill.solid()
    box.fill.fore_color.rgb = RGBColor(0x22, 0x88, 0x44)
    box.line.color.rgb = RGBColor(0, 0, 0)
    box.line.width = Pt(2)
    box.text_frame.text = "In a box"
    box.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    box.text_frame.paragraphs[0].runs[0].font.size = Pt(20)
    oval = s2.shapes.add_shape(MSO_SHAPE.OVAL, Inches(5), Inches(5), Inches(1), Inches(1))
    oval.fill.solid()
    oval.fill.fore_color.rgb = RGBColor(0xFF, 0xCC, 0x00)
    rounded = s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(6.5), Inches(5), Inches(2), Inches(1))
    rounded.fill.solid()
    rounded.fill.fore_color.rgb = RGBColor(0x88, 0x88, 0xFF)
    line = s2.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(1), Inches(6.8), Inches(4), Inches(6.8))
    line.line.color.rgb = RGBColor(0x33, 0x33, 0x33)
    ln = line.line._get_or_add_ln()
    etree.SubElement(ln, "{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd", type="triangle")
    tbl = s2.shapes.add_table(2, 2, Inches(9), Inches(5), Inches(3), Inches(1)).table
    for (i, j), t in {(0, 0): "h1", (0, 1): "h2", (1, 0): "a", (1, 1): "b"}.items():
        tbl.cell(i, j).text = t
    grp = s2.shapes.add_group_shape()
    g1 = grp.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(10), Inches(0.2), Inches(0.5), Inches(0.5))
    g1.fill.solid()
    g1.fill.fore_color.rgb = RGBColor(0xAA, 0, 0)
    s2.notes_slide.notes_text_frame.text = "Speaker notes here"

    # click animations: the picture on the 1st click, the oval on the 2nd; the picture leaves on the 3rd
    timing = f'''<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
      <p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>
        <p:par><p:cTn id="3" fill="hold"><p:childTnLst><p:par><p:cTn id="4" fill="hold"><p:childTnLst>
          <p:par><p:cTn id="5" presetID="1" presetClass="entr" fill="hold" nodeType="clickEffect"><p:childTnLst>
            <p:set><p:cBhvr><p:cTn id="6"/><p:tgtEl><p:spTgt spid="{pic.shape_id}"/></p:tgtEl></p:cBhvr></p:set>
          </p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>
        <p:par><p:cTn id="7" fill="hold"><p:childTnLst><p:par><p:cTn id="8" fill="hold"><p:childTnLst>
          <p:par><p:cTn id="9" presetID="1" presetClass="entr" fill="hold" nodeType="clickEffect"><p:childTnLst>
            <p:set><p:cBhvr><p:cTn id="10"/><p:tgtEl><p:spTgt spid="{oval.shape_id}"/></p:tgtEl></p:cBhvr></p:set>
          </p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>
        <p:par><p:cTn id="11" fill="hold"><p:childTnLst><p:par><p:cTn id="12" fill="hold"><p:childTnLst>
          <p:par><p:cTn id="13" presetID="1" presetClass="exit" fill="hold" nodeType="clickEffect"><p:childTnLst>
            <p:set><p:cBhvr><p:cTn id="14"/><p:tgtEl><p:spTgt spid="{pic.shape_id}"/></p:tgtEl></p:cBhvr></p:set>
          </p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>
      </p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'''
    s2._element.append(etree.fromstring(timing))

    # a logo on the "Title and Content" layout: goes on that master slide
    logo = copy.deepcopy(g1._element)
    logo.find(".//{http://schemas.openxmlformats.org/presentationml/2006/main}cNvPr").set("id", "999")
    prs.slide_layouts[1].shapes._spTree.append(logo)

    # sections
    ids = [s.slide_id for s in prs.slides]
    ext = f'''<p:ext xmlns:p="{P}" uri="{{521415D9-36F7-43E2-AB2F-B90AF26B5E84}}"><p14:sectionLst xmlns:p14="{P14}">
        <p14:section name="Opening" id="{{11111111-1111-1111-1111-111111111111}}"><p14:sldIdLst><p14:sldId id="{ids[0]}"/></p14:sldIdLst></p14:section>
        <p14:section name="Main" id="{{22222222-2222-2222-2222-222222222222}}"><p14:sldIdLst><p14:sldId id="{ids[1]}"/></p14:sldIdLst></p14:section>
      </p14:sectionLst></p:ext>'''
    root = prs.part._element
    ext_lst = root.find(f"{{{P}}}extLst")
    if ext_lst is None:
        ext_lst = etree.SubElement(root, f"{{{P}}}extLst")
    ext_lst.append(etree.fromstring(ext))

    prs.core_properties.title = "Imported Deck"
    prs.core_properties.author = "Ana"
    prs.save(path)
    return path


def build_drawings(path):
    """One slide with what PowerPoint draws but GluonSlides has no element for
    (a freeform, a curved connector), a cropped picture, mixed text sizes with
    brackets and a dollar, a slide number field and a chart."""
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    s = prs.slides.add_slide(prs.slide_layouts[6])  # blank

    # a picture shown cropped: the middle half of a red | green | blue strip
    buf = io.BytesIO()
    im = Image.new("RGB", (400, 100), "red")
    im.paste(Image.new("RGB", (200, 100), "green"), (100, 0))
    im.paste(Image.new("RGB", (100, 100), "blue"), (300, 0))
    im.save(buf, format="PNG")
    buf.seek(0)
    pic = s.shapes.add_picture(buf, Inches(1), Inches(1), Inches(2), Inches(2))
    pic.crop_left, pic.crop_right = 0.25, 0.25

    # a freeform (a triangle) and a curved connector
    ff = s.shapes.build_freeform(Inches(4), Inches(1))
    ff.add_line_segments([(Inches(6), Inches(3)), (Inches(4), Inches(3))], close=True)
    tri = ff.convert_to_shape()
    tri.fill.solid()
    tri.fill.fore_color.rgb = RGBColor(0xCC, 0xDD, 0xEE)
    s.shapes.add_connector(MSO_CONNECTOR.CURVE, Inches(7), Inches(1), Inches(9), Inches(3))

    # text: two sizes, brackets and a dollar
    tb = s.shapes.add_textbox(Inches(1), Inches(4), Inches(6), Inches(1))
    p = tb.text_frame.paragraphs[0]
    r1 = p.add_run()
    r1.text = "Bibliography [4] costs 5$ "
    r1.font.size = Pt(20)
    r2 = p.add_run()
    r2.text = "small print"
    r2.font.size = Pt(10)
    # a slide number field
    num = s.shapes.add_textbox(Inches(12), Inches(7), Inches(1), Inches(0.4))
    fld = etree.fromstring('<a:fld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:t>&lt;#&gt;</a:t></a:fld>')
    num.text_frame.paragraphs[0]._p.append(fld)

    # two boxes joined by a connector (attached at both ends)
    b1 = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1), Inches(5.5), Inches(1.5), Inches(1))
    b2 = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(4), Inches(6), Inches(1.5), Inches(1))
    link = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(2.5), Inches(6), Inches(4), Inches(6.5))
    link.begin_connect(b1, 3)
    link.end_connect(b2, 1)

    # a chart: not converted (the PDF's picture of it, if given)
    data = CategoryChartData()
    data.categories = ["A", "B"]
    data.add_series("S", (1, 2))
    s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(8), Inches(4), Inches(4), Inches(3), data)
    prs.save(path)
    return path


def build_inherited(path):
    """A deck whose text says nothing of its own look: the layout's title
    placeholder gives its size, alignment, theme font and colour, the master
    makes body text bold, the colour map sends tx2 to lt2, the theme's major
    font is Rubik, the layout puts the title at the bottom; a raised run."""
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    A = "http://schemas.openxmlformats.org/drawingml/2006/main"
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    master = prs.slide_masters[0]
    theme = master.part.part_related_by(RT.THEME)
    root = etree.fromstring(theme.blob)
    root.find(f".//{{{A}}}majorFont/{{{A}}}latin").set("typeface", "Rubik")
    root.find(f".//{{{A}}}clrScheme/{{{A}}}lt2/{{{A}}}srgbClr").set("val", "123456")
    theme._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
    master._element.find(f"{{{P}}}clrMap").set("tx2", "lt2")
    body = master._element.find(f"{{{P}}}txStyles/{{{P}}}bodyStyle/{{{A}}}lvl1pPr/{{{A}}}defRPr")
    body.set("b", "1")
    layout = prs.slide_layouts[1]
    title_ph = layout.placeholders[0]
    tx = title_ph._element.find(f"{{{P}}}txBody")
    tx.find(f"{{{A}}}bodyPr").set("anchor", "b")
    ls = tx.find(f"{{{A}}}lstStyle")
    ls.append(etree.fromstring(
        f'<a:lvl1pPr xmlns:a="{A}" algn="ctr"><a:defRPr sz="5000"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill>'
        f'<a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr>'))
    s = prs.slides.add_slide(layout)
    s.shapes.title.text = "Inherited"
    s.placeholders[1].text = "Plain words"
    box = s.shapes.add_textbox(Inches(1), Inches(6), Inches(4), Inches(1))
    p = box.text_frame.paragraphs[0]
    p.add_run().text = "E = mc"
    r = p.add_run()
    r.text = "2"
    r._r.get_or_add_rPr().set("baseline", "30000")
    lines = s.shapes.add_textbox(Inches(6), Inches(6), Inches(4), Inches(1)).text_frame.paragraphs[0]
    lines.add_run().text = "Line one"
    lines.add_line_break()
    lines.add_run().text = "Line\ttwo"
    prs.save(path)
    return path
