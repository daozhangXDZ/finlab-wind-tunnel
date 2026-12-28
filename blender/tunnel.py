"""Parametric tunnel fixture and test coupons. Blender Z up, glTF Y up. 1 BU = 1 mm."""
import bpy, math, os
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=.001
def mat(name,color,metal=0.,rough=.35):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=(*color,1)
    bs=m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    return m
al=mat("Aluminum",(.55,.62,.7),.78,.31)
brushed=mat("Brushed",(.38,.46,.55),.82,.28)
steel=mat("Steel",(.14,.18,.22),.87,.28)
rim=mat("Gunmetal",(.055,.081,.12),.73,.27)
body=mat("Anodized",(.017,.03,.049),.66,.38)
rubber=mat("Gasket",(.002,.004,.006),.1,.65)
copper=mat("Copper",(.65,.196,.065),.73,.35)
led=mat("Cyan",(.008,.58,.75),.05,.24)
def group(name):
    obj=bpy.data.objects.new(name,None)
    scene.collection.objects.link(obj)
    return obj
def finish(name,m,b):
    o=bpy.context.object
    o.name=name
    o.parent=parent
    o.data.materials.append(m)
    if b:
        mod=o.modifiers.new('Edge radius','BEVEL')
        mod.width=b
        mod.segments=4
        mod.harden_normals=True
        normal=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
        normal.keep_sharp=True
    return o
def box(name,x,y,z,sx,sy,sz,m,b=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y))
    o=bpy.context.object
    o.dimensions=(sx,sz,sy)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(name,m,b)
def cyl(name,x,y,z,r,d,m,b=0,n=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=d,location=(x,-z,y))
    return finish(name,m,b)
parent=group('Bench')
box('Carriage',0,-6.55,0,79,4,57,body,1.2)
box('Carrier',0,-4.6,0,76,1.05,54,rim,.32)
box('TIM',0,-4.12,0,64.5,.26,48.5,copper,.09)
box('Heater',0,-8.45,0,24,1.2,24,copper,.36)
for x,length in [(-48.02,31.96),(56.02,47.96)]:
    box('Bed',x,-.7,0,length,1.38,48,body,.14)
    box('Bed_support',x,-2.55,0,length,2.15,47,body,.12)
for s in [-1,1]:
    box('Guide',8,-2.62,s*25.18,144,3.84,2.35,rim,.24)
    box('Seal',8,-.28,s*24.1,144,.48,.2,rubber,.06)
    box('Edge',8,-.53,s*25.23,144,.52,1.15,steel,.14)
    for x in [-61,-39,39,77]:
        box('Guide_lug',x,-2.3,s*25.2,3.7,3.7,2.75,body,.18)
        cyl('Torx',x,-.44,s*25.2,.82,.24,steel,.07)
        cyl('Socket',x,-.31,s*25.2,.47,.03,rubber,0,6)
    for x in [-35,35]:
        z=s*21
        for name,y,r,h,m,b,n in [('Washer',-4.05,2.46,.21,rubber,.04,48),('Collar',-3.82,2.15,.39,steel,.09,48),('Bolt',-3.52,1.58,.69,brushed,.18,48),('Indent',-3.165,.81,.034,rubber,.008,6)]:
            cyl(name,x,y,z,r,h,m,b,n)
    for x in [-35.5,35.5]:
        box('Seat',x,-5.44,s*27.6,5.6,2.6,1.8,rim,.36)
        box('Indicator',x,-5.23,s*28.505,2.94,.31,.068,led,.05)
    for i in range(6):
        box('Vent',-13.25+i*5.3,-6.45,s*28.45,3.5,1.28,.38,rubber,.18)
for mode,ps in [('plate',[3,4,6,8]),('offset',[4,6]),('pin',[6])]:
    for p in ps:
        parent=group(mode+str(p))
        box('Base',0,-2,0,64,4,48,brushed,.35)
        if mode=='plate':
            for i in range(48//p):box('Fin',0,12,(i+.5)*p-24,64,24,1,al,.105)
        elif mode=='offset':
            for j in range(4):
                for i in range(48//p+j%2):
                    z=(i+.5*(1-j%2))*p-24
                    lo=max(-24,z-.5)
                    hi=min(24,z+.5)
                    box('Fin',-25+j*16,12,(lo+hi)*.5,14,24,hi-lo,al,.095)
        else:
            for j in range(8):
                for i in range(48//p):box('Pin',-28+j*8,12,(i+.5)*p-24,3,24,3,al,.14)
bpy.ops.export_scene.gltf(filepath=str(root/'public'/'tunnel.glb'),export_format='GLB',export_apply=True,export_yup=True)
for o in scene.objects:
    if o.parent and o.parent.name not in ('Bench','plate4'):
        o.hide_render=True
        o.hide_set(True)
def aim(o):
    o.rotation_euler=(Vector((0,0,7))-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(76,-132,84))
scene.camera=bpy.context.object
scene.camera.data.lens=50
aim(scene.camera)
for pt,en,sz,col in [((-35,-35,90),140000,85,(1,.98,.92)),((50,70,40),160000,70,(.4,.8,1)),((75,-40,10),45000,40,(.48,.68,1))]:
    bpy.ops.object.light_add(type='AREA',location=pt)
    light=bpy.context.object
    light.data.energy=en
    light.data.size=sz
    light.data.color=col
    aim(light)
scene.world=bpy.data.worlds.new("Studio")
scene.world.color=(.035,.045,.069)
scene.render.engine='CYCLES'
scene.cycles.samples=48
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_distance=128
        area.spaces.active.region_3d.view_location=(0,0,5)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'blender'/'WindTunnel.blend'))
