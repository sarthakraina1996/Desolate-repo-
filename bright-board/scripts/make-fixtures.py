"""Writes the slide, drawing and model test files with independent libraries (python-pptx, ezdxf,
trimesh, ifcopenshell), so the readers are never tested against files written by their own code.
Run: python3 scripts/make-fixtures.py   (pip install python-pptx ezdxf trimesh ifcopenshell numpy)"""
import os, sys, math
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tests', 'fixtures', 'files')
SAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'samples')
os.makedirs(OUT, exist_ok=True)

def deck():
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE
    p = Presentation(); p.slide_width, p.slide_height = Inches(13.333), Inches(7.5)
    s = p.slides.add_slide(p.slide_layouts[0])
    s.shapes.title.text = 'Refraction of light'; s.placeholders[1].text = 'Class 10 physics <b>&'
    s.notes_slide.notes_text_frame.text = 'Ask who has seen a bent straw in water.'
    s = p.slides.add_slide(p.slide_layouts[1])
    s.shapes.title.text = 'What happens at the surface'
    tf = s.placeholders[1].text_frame; tf.text = 'Light slows down in glass'
    q = tf.add_paragraph(); q.text = 'It bends towards the normal'; q.level = 1
    q = tf.add_paragraph(); q.text = 'प्रकाश का अपवर्तन'
    r = q.add_run(); r.text = ' (Hindi)'; r.font.bold = True; r.font.color.rgb = RGBColor(0xC9, 0x20, 0x26); r.font.size = Pt(20)
    s = p.slides.add_slide(p.slide_layouts[5]); s.shapes.title.text = 'Shapes and a picture'
    a = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1), Inches(2), Inches(3), Inches(1.2)); a.text = 'Air'; a.fill.solid(); a.fill.fore_color.rgb = RGBColor(0x22, 0x3F, 0x86)
    b = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(8), Inches(2), Inches(3), Inches(1.2)); b.text = 'Glass'; b.rotation = 15
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(4), Inches(2.6), Inches(8), Inches(2.6)); c.line.width = Pt(3)
    s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(5), Inches(4), Inches(2), Inches(1))
    pic = s.shapes.add_picture(os.path.join(SAMPLES, 'Prism.png'), Inches(1), Inches(4), height=Inches(2.5)); pic.crop_left = 0.1
    g = s.shapes.add_group_shape(); g.shapes.add_shape(MSO_SHAPE.DIAMOND, Inches(9), Inches(4.5), Inches(1), Inches(1)); g.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE, Inches(10.5), Inches(4.5), Inches(1), Inches(1))
    s = p.slides.add_slide(p.slide_layouts[5]); s.shapes.title.text = 'Table and chart'
    t = s.shapes.add_table(3, 3, Inches(0.7), Inches(2), Inches(5), Inches(1.8)).table
    for i, row in enumerate([['Medium', 'Index', 'Speed'], ['Water', '1.33', '225 000 km/s'], ['Glass', '1.52', '197 000 km/s']]):
        for j, v in enumerate(row): t.cell(i, j).text = v
    d = CategoryChartData(); d.categories = ['Air', 'Water', 'Glass']; d.add_series('Index', (1.0, 1.33, 1.52)); d.add_series('Speed', (3.0, 2.25, 1.97))
    s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(6.5), Inches(1.8), Inches(6), Inches(4.5), d)
    p.save(os.path.join(SAMPLES, 'Refraction slides.pptx'))

def drawing():
    import ezdxf
    from ezdxf.enums import TextEntityAlignment
    d = ezdxf.new('R2010', setup=True); d.units = ezdxf.units.MM; m = d.modelspace()
    for n, c in [('WALLS', 7), ('DOORS', 1), ('TEXT', 5), ('FURNITURE', 3), ('HIDDEN', 6)]: d.layers.add(n, color=c)
    d.layers.get('HIDDEN').off()
    m.add_lwpolyline([(0, 0), (8000, 0), (8000, 5000), (0, 5000)], close=True, dxfattribs={'layer': 'WALLS'})
    m.add_lwpolyline([(200, 200), (7800, 200), (7800, 4800), (200, 4800)], close=True, dxfattribs={'layer': 'WALLS'})
    m.add_line((5000, 200), (5000, 4800), dxfattribs={'layer': 'WALLS'})
    m.add_arc((5000, 1000), 900, 0, 90, dxfattribs={'layer': 'DOORS'}); m.add_line((5000, 1000), (5900, 1000), dxfattribs={'layer': 'DOORS'})
    b = d.blocks.new('CHAIR'); b.add_circle((0, 0), 250); b.add_lwpolyline([(-250, 0, 0, 0, -1), (250, 0, 0, 0, 0)], format='xyseb')
    for i in range(3): m.add_blockref('CHAIR', (1200 + i * 1100, 3800), dxfattribs={'layer': 'FURNITURE', 'rotation': i * 30, 'xscale': 1 + i * .2, 'yscale': 1 + i * .2})
    m.add_text('Showroom', height=300, dxfattribs={'layer': 'TEXT'}).set_placement((2600, 2500), align=TextEntityAlignment.MIDDLE_CENTER)
    m.add_mtext('Store\\Pback %%c 40', dxfattribs={'layer': 'TEXT', 'char_height': 220, 'insert': (5600, 3600)})
    m.add_spline([(600, 800), (1500, 1500), (2600, 700), (3900, 1300)], dxfattribs={'layer': 'FURNITURE'})
    m.add_ellipse((6500, 1800), major_axis=(700, 0), ratio=0.5, dxfattribs={'layer': 'FURNITURE'})
    m.add_circle((1000, 1000), 100, dxfattribs={'layer': 'HIDDEN'})
    m.add_linear_dim(base=(0, -600), p1=(0, 0), p2=(8000, 0), dimstyle='Standard', override={'dimtxt': 220, 'dimasz': 150, 'dimexe': 80, 'dimexo': 60, 'dimdec': 0, 'dimlfac': 1}).render()
    h = m.add_hatch(color=2); h.paths.add_polyline_path([(5200, 4000), (5600, 4000), (5600, 4600)])
    d.saveas(os.path.join(SAMPLES, 'Shop floor.dxf'))

def models():
    import trimesh, numpy as np
    box = trimesh.creation.box((4, 2, 1)); box.apply_translation((2, 1, .5))
    box.export(os.path.join(OUT, 'box.stl'))
    trimesh.creation.cylinder(radius=1, height=3, sections=48).export(os.path.join(OUT, 'cylinder.obj'), include_normals=False)
    s = trimesh.Scene()
    b1 = trimesh.creation.box((2, 2, .3)); b1.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(name='Oak', baseColorFactor=[170, 110, 60, 255]))
    s.add_geometry(b1, node_name='Table top', geom_name='Table top', transform=trimesh.transformations.translation_matrix((0, 0, 1)))
    leg = trimesh.creation.cylinder(radius=.1, height=1)
    for i, (x, y) in enumerate([(-.8, -.8), (.8, -.8), (.8, .8), (-.8, .8)]): s.add_geometry(leg, node_name=f'Leg {i + 1}', geom_name='Leg', transform=trimesh.transformations.translation_matrix((x, y, .5)))
    s.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, (1, 0, 0)))  # glTF is y-up
    s.export(os.path.join(OUT, 'table.glb'))

def building():
    import ifcopenshell, ifcopenshell.api as api
    run = api.run
    f = run('project.create_file', version='IFC4')
    project = run('root.create_entity', f, ifc_class='IfcProject', name='Pavilion')
    run('unit.assign_unit', f, length={'is_metric': True, 'raw': 'METERS'})
    ctx = run('context.add_context', f, context_type='Model')
    body = run('context.add_context', f, context_type='Model', context_identifier='Body', target_view='MODEL_VIEW', parent=ctx)
    site = run('root.create_entity', f, ifc_class='IfcSite', name='Site'); bld = run('root.create_entity', f, ifc_class='IfcBuilding', name='Pavilion'); st = run('root.create_entity', f, ifc_class='IfcBuildingStorey', name='Ground floor')
    run('aggregate.assign_object', f, relating_object=project, products=[site]); run('aggregate.assign_object', f, relating_object=site, products=[bld]); run('aggregate.assign_object', f, relating_object=bld, products=[st])
    import numpy as np
    def wall(name, x, y, ang, length, cls='IfcWall', height=3.0, thick=.2, z=0.0):
        w = run('root.create_entity', f, ifc_class=cls, name=name)
        rep = run('geometry.add_wall_representation', f, context=body, length=length, height=height, thickness=thick)
        run('geometry.assign_representation', f, product=w, representation=rep)
        m = np.eye(4); c, s = math.cos(ang), math.sin(ang); m[:2, :2] = [[c, -s], [s, c]]; m[0, 3], m[1, 3], m[2, 3] = x, y, z
        run('geometry.edit_object_placement', f, product=w, matrix=m); run('spatial.assign_container', f, relating_structure=st, products=[w])
        ps = run('pset.add_pset', f, product=w, name='Pset_Common'); run('pset.edit_pset', f, pset=ps, properties={'FireRating': 'REI 60', 'IsExternal': True})
    wall('South wall', 0, 0, 0, 6); wall('North wall', 0, 3.8, 0, 6); wall('West wall', .2, 0, math.pi / 2, 4); wall('East wall', 6, 0, math.pi / 2, 4)
    wall('Floor slab', 0, 0, 0, 6, cls='IfcSlab', height=.2, thick=4, z=-.2)
    f.write(os.path.join(OUT, 'pavilion.ifc'))

for fn in (deck, drawing, models, building):
    fn(); print(fn.__name__, 'written')
