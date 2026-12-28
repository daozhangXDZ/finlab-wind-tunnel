"""Import a FinLab design JSON into a new copy of the reference Blender fixture."""
import bpy
import json
import math
from pathlib import Path
import sys

source, output = (Path(arg).expanduser().resolve() for arg in sys.argv[sys.argv.index('--') + 1:])
if output.suffix.lower() != '.blend' or output.exists():
    raise ValueError('Choose a new .blend output path')
design = json.loads(source.read_text(encoding='utf-8'))
fins = design['fins']
if design['version'] != 'finlab-design/v1' or design['unit'] != 'mm' or not 1 <= len(fins) <= 96:
    raise ValueError('Expected FinLab design v1 in millimetres')
parts = []
for fin in fins:
    x, z, length, width, height = (fin[k] for k in ['x', 'z', 'l', 'w', 'h'])
    if not all(type(v) in (int, float) and math.isfinite(v) and v * 2 == round(v * 2)
               for v in (x, z, length, width, height)):
        raise ValueError('The grid spacing is 0.5 mm')
    if not (x >= 0 and z >= 0 and length > 0 and width > 0 and
            x + length <= 64 and z + width <= 48 and 1 <= height <= 26):
        raise ValueError('Fin outside the test section')
    for ax, az, al, aw, _ in parts:
        if not (x + length < ax or ax + al < x or z + width < az or az + aw < z):
            raise ValueError('Keep at least 0.5 mm between fins')
    parts.append((x, z, length, width, height))

bpy.ops.wm.open_mainfile(filepath=str(Path(__file__).with_name('WindTunnel.blend')))
for obj in bpy.context.scene.objects:
    if obj.parent and obj.parent.name != 'Bench':
        obj.hide_render = True
        obj.hide_set(True)
root = bpy.data.objects.new('Design', None)
bpy.context.scene.collection.objects.link(root)

def box(name, center, dimensions, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.parent = root
    obj.data.materials.append(bpy.data.materials[material])

box('DesignBase', (0, 0, -2), (64, 48, 4), 'Brushed')
for i, (x, z, length, width, height) in enumerate(parts):
    box('Blade-%02d' % (i+1), (x + length/2 - 32, 24 - z - width/2, height/2),
        (length, width, height), 'Aluminum')
bpy.context.view_layer.update()
volume = sum(math.prod(o.dimensions) for o in root.children if o.name.startswith('Blade-'))
assert math.isclose(volume, sum(l*w*h for _, _, l, w, h in parts), rel_tol=1e-6)
print('FinLab design', len(parts), 'fins, volume', volume, 'mm^3')
bpy.ops.wm.save_as_mainfile(filepath=str(output))
