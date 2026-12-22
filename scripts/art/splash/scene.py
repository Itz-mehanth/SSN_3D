import os as _o;WORK=_o.environ.get('SPLASH_WORK','/tmp/ssn-splash')+'/';REPO=_o.path.abspath(_o.path.join(_o.path.dirname(_o.path.abspath(__file__)),'../../..'))+'/'
import bpy, sys, json, math, numpy as np
from mathutils import Matrix, Vector
argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
what,out,scale,spp=argv[0],argv[1],float(argv[2]),int(argv[3])
D=WORK+'data/'
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
def mat(name,build):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; build(t.nodes,t.links,t.nodes['Principled BSDF']); return m
def mesh(name,P,F,material=None,smooth=False):
    me=bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co',np.asarray(P,np.float32).ravel()); F=np.asarray(F,np.int32); me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,F.shape[1])); me.polygons.foreach_set('loop_total',np.full(len(F),F.shape[1])); me.update(calc_edges=True); me.polygons.foreach_set('use_smooth',np.full(len(F),smooth)); o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    if material: me.materials.append(material)
    return o
TX,TZ=33.68,-59.91            # clock tower, three.js metres
AZ=math.radians(float(argv[4]) if len(argv)>4 else 90) # direction from tower to camera (90 = east)
dist=float(argv[5]) if len(argv)>5 else 108.
shore=float(argv[6]) if len(argv)>6 else 48.
fx,fz=math.sin(AZ),-math.cos(AZ)  # unit vector tower->camera in three xz (0 = north)
def toB(p): p=np.asarray(p,np.float32).reshape(-1,3); return np.stack([p[:,0],-p[:,2],p[:,1]],1)
# lake edge is an irregular line `shore` metres in front of the tower
rx,rz=-fz,fx
def ahead(x,z): return (x-TX)*fx+(z-TZ)*fz
def across(x,z): return (x-TX)*rx+(z-TZ)*rz
def bank(a): return shore+5*np.sin(a*.045+1)+2.2*np.sin(a*.13)+1.1*np.sin(a*.31+2)-0.0009*a*a*0
sun_az,sun_el=-1.75,.50
# ---- campus
if what in('plate','test'):
    P=np.fromfile(D+'P.bin',np.float32).reshape(-1,3);C=np.fromfile(D+'C.bin',np.float32).reshape(-1,3);I=np.fromfile(D+'I.bin',np.uint32).reshape(-1,3);K=np.fromfile(D+'K.bin',np.uint8)
    cen=P[I].mean(1);a=ahead(cen[:,0],cen[:,2]);b=across(cen[:,0],cen[:,2]);keep=(a<bank(b)-3)&(a>-420)&(np.abs(b)<420)
    def wall(n,l,p):
        c=n.new('ShaderNodeVertexColor');c.layer_name='c';noise=n.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=.6;noise.inputs['Detail'].default_value=6;mixn=n.new('ShaderNodeMix');mixn.data_type='RGBA';mixn.blend_type='MULTIPLY';mixn.inputs[0].default_value=.22;l.new(c.outputs['Color'],mixn.inputs[6]);l.new(noise.outputs['Color'],mixn.inputs[7]);l.new(mixn.outputs[2],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.75
    def glass(n,l,p): p.inputs['Base Color'].default_value=(.02,.045,.07,1);p.inputs['Roughness'].default_value=.06;p.inputs['Metallic'].default_value=.0;p.inputs['Specular IOR Level'].default_value=.9
    for name,sel,b_ in(('solid',keep&(K!=200),wall),('glass',keep&(K==200),glass)):
        f=I[sel];u,inv=np.unique(f,return_inverse=True);o=mesh(name,toB(P[u]),inv.reshape(-1,3),mat(name,b_));ca=o.data.color_attributes.new('c','FLOAT_COLOR','POINT');ca.data.foreach_set('color',np.concatenate([C[u],np.ones((len(u),1),np.float32)],1).ravel())
    # ---- trees
    im=bpy.data.images.load(WORK+'data/foliage.png')
    def leaf(n,l,p):
        t=n.new('ShaderNodeTexImage');t.image=im;t.interpolation='Linear';info=n.new('ShaderNodeObjectInfo');hs=n.new('ShaderNodeHueSaturation');rm=n.new('ShaderNodeMapRange');rm.inputs['To Min'].default_value=1.15;rm.inputs['To Max'].default_value=2.1;l.new(info.outputs['Random'],rm.inputs['Value']);l.new(rm.outputs[0],hs.inputs['Value']);hs.inputs['Saturation'].default_value=1.05;l.new(t.outputs['Color'],hs.inputs['Color'])
        ao=n.new('ShaderNodeVertexColor');ao.layer_name='t';mx=n.new('ShaderNodeMix');mx.data_type='RGBA';mx.blend_type='MULTIPLY';mx.inputs[0].default_value=.5;l.new(hs.outputs[0],mx.inputs[6]);l.new(ao.outputs['Color'],mx.inputs[7])
        l.new(mx.outputs[2],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.62;p.inputs['Specular IOR Level'].default_value=.25
        tr=n.new('ShaderNodeBsdfTranslucent');l.new(mx.outputs[2],tr.inputs['Color']);ms=n.new('ShaderNodeMixShader');ms.inputs[0].default_value=.46;l.new(p.outputs[0],ms.inputs[1]);l.new(tr.outputs[0],ms.inputs[2]);tp=n.new('ShaderNodeBsdfTransparent');al=n.new('ShaderNodeMixShader');gt=n.new('ShaderNodeMath');gt.operation='GREATER_THAN';gt.inputs[1].default_value=.42;l.new(t.outputs['Alpha'],gt.inputs[0]);l.new(gt.outputs[0],al.inputs[0]);l.new(tp.outputs[0],al.inputs[1]);l.new(ms.outputs[0],al.inputs[2]);l.new(al.outputs[0],n['Material Output'].inputs[0])
    leafm=mat('leaf',leaf);T=json.load(open(D+'trees.json'));names=list(T);protos=[]
    for n in names:
        t=T[n];p=np.array(t['p'],np.float32).reshape(-1,3);nn=np.array(t['n'],np.float32).reshape(-1,3);o=mesh('tree_'+n,toB(p),np.array(t['i']).reshape(-1,3),leafm,True);uv=o.data.uv_layers.new(name='uv');li=np.zeros(len(o.data.loops),np.int32);o.data.loops.foreach_get('vertex_index',li);uv.data.foreach_set('uv',np.array(t['uv'],np.float32).reshape(-1,2)[li].ravel());tt=np.array(t['t'],np.float32).reshape(-1,2)[:,0];ca=o.data.color_attributes.new('t','FLOAT_COLOR','POINT');ca.data.foreach_set('color',np.stack([tt,tt,tt,np.ones_like(tt)],1).ravel());o.data.normals_split_custom_set_from_vertices(toB(nn).tolist());S.collection.objects.unlink(o);protos.append(o.data)
    f=np.fromfile(D+'forest.bin',np.float32).reshape(-1,6);a=ahead(f[:,0],f[:,1]);b=across(f[:,0],f[:,1]);k=(a<bank(b)-1.5)&(a>-330)&(np.abs(b)<np.maximum(60,(dist-a)*.95))
    col=bpy.data.collections.new('forest');S.collection.children.link(col);order=json.load(open(REPO+'apps/web/public/world/phase-1/world.json'))['species']
    for x,z,h,c,yaw,s in f[k]:
        o=bpy.data.objects.new('t',protos[names.index(order[int(s)])]);o.matrix_world=Matrix.Translation((x,-z,.15))@Matrix.Rotation(yaw,4,'Z')@Matrix.Diagonal((c,c,h,1));col.objects.link(o)
    # A few palms and flowering shrubs along the new bank frame the tower without hiding it.
    import random;random.seed(5)
    for bb in np.arange(-150,150,2.6):
        if random.random()<.25: continue
        aa=bank(bb)-1.2-random.random()*2.5;x=TX+fx*aa+rx*bb;z=TZ+fz*aa+rz*bb;kind=random.choices(['scrub','bougainvillea','areca','hedge','flower'],[4,2.2,1,3,2])[0];hh={'scrub':1.6,'bougainvillea':1.7,'areca':3.6,'hedge':.9,'flower':.7}[kind]*(.7+.6*random.random());o=bpy.data.objects.new('t',protos[names.index(kind)]);w=hh*1.25;o.matrix_world=Matrix.Translation((x,-z,.05))@Matrix.Rotation(random.random()*6,4,'Z')@Matrix.Diagonal((w,w,hh,1));col.objects.link(o)
    for bb,h in((-62,11),(-55,9),(-48,12.5),(40,12),(47,9.5),(58,11.5),(-98,12),(92,12.5),(101,10)):
        aa=bank(bb)-3.5;x=TX+fx*aa+rx*bb;z=TZ+fz*aa+rz*bb;o=bpy.data.objects.new('t',protos[names.index('coconut')]);o.matrix_world=Matrix.Translation((x,-z,.05))@Matrix.Rotation(bb,4,'Z')@Matrix.Diagonal((h*.62,h*.62,h,1));col.objects.link(o)
    # ---- ground with a grassy bank sloping into the water
    def grass(n,l,p):
        nz=n.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=.35;nz.inputs['Detail'].default_value=12;r=n.new('ShaderNodeValToRGB');r.color_ramp.elements[0].color=(.045,.085,.016,1);r.color_ramp.elements[1].color=(.17,.23,.05,1);r.color_ramp.elements[0].position=.35;r.color_ramp.elements[1].position=.68;co=n.new('ShaderNodeNewGeometry');l.new(co.outputs['Position'],nz.inputs['Vector']);l.new(nz.outputs[0],r.inputs[0]);sep=n.new('ShaderNodeSeparateXYZ');l.new(co.outputs['Position'],sep.inputs[0]);mr=n.new('ShaderNodeMapRange');mr.inputs['From Min'].default_value=-.05;mr.inputs['From Max'].default_value=.14;l.new(sep.outputs[2],mr.inputs[0]);mx=n.new('ShaderNodeMix');mx.data_type='RGBA';mx.inputs[6].default_value=(.13,.085,.045,1);l.new(mr.outputs[0],mx.inputs[0]);l.new(r.outputs[0],mx.inputs[7]);l.new(mx.outputs[2],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.95
    na,nb=170,260;A=np.concatenate([np.linspace(-430,0,60),np.linspace(1,shore+14,110)]);Bv=np.linspace(-420,420,nb);AA,BB=np.meshgrid(A,Bv,indexing='ij');hgt=.15-np.clip((AA-(bank(BB)-3.5))/3.5,0,4)**1.4*.32;X=TX+fx*AA+rx*BB;Z=TZ+fz*AA+rz*BB;pts=np.stack([X,-Z,hgt],-1).reshape(-1,3);i,j=np.meshgrid(np.arange(na-1),np.arange(nb-1),indexing='ij');q=(i*nb+j).ravel();mesh('ground',pts,np.stack([q,q+1,q+nb+1,q+nb],1),mat('grass',grass),True)
    # ---- lake
    def water(n,l,p):
        p.inputs['Base Color'].default_value=(.005,.085,.13,1);p.inputs['Roughness'].default_value=.035;p.inputs['IOR'].default_value=1.333;p.inputs['Specular IOR Level'].default_value=.55
        g=n.new('ShaderNodeNewGeometry');mp=n.new('ShaderNodeMapping');mp.inputs['Rotation'].default_value=(0,0,-AZ);mp.inputs['Scale'].default_value=(1,.42,1);l.new(g.outputs['Position'],mp.inputs[0]);last=None
        for sc,st,dt in((.55,.09,5),(2.3,.028,6)):
            t=n.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=sc;t.inputs['Detail'].default_value=dt;t.inputs['Roughness'].default_value=.55;l.new(mp.outputs[0],t.inputs['Vector']);b=n.new('ShaderNodeBump');b.inputs['Strength'].default_value=1;b.inputs['Distance'].default_value=st*2;l.new(t.outputs[0],b.inputs['Height']);
            if last:l.new(last.outputs[0],b.inputs['Normal'])
            last=b
        l.new(last.outputs[0],p.inputs['Normal'])
    R=900;cx,cz=TX+fx*(shore+R-14),TZ+fz*(shore+R-14);mesh('lake',[(TX+fx*(shore-12)+rx*s*R-0*fx+fx*e*2*R,-(TZ+fz*(shore-12)+rz*s*R+fz*e*2*R),0) for e,s in((0,-1),(1,-1),(1,1),(0,1))],[[0,1,2,3]],mat('water',water))
# ---- light: the cloudscape itself, plus a sun
W=bpy.data.worlds.new('w');S.world=W;W.use_nodes=True;n,l=W.node_tree.nodes,W.node_tree.links;env=n.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(WORK+'pano.exr');mp=n.new('ShaderNodeMapping');co=n.new('ShaderNodeTexCoord');l.new(co.outputs['Generated'],mp.inputs[0]);l.new(mp.outputs[0],env.inputs[0]);l.new(env.outputs[0],n['Background'].inputs[0]);n['Background'].inputs[1].default_value=1.0
view=math.atan2(-fx,fz)  # camera looks from lake to tower; blender yaw so that -Y... solved below
look=Vector((-fx,fz,0)).normalized();heading=math.atan2(look.y,look.x)
mp.inputs['Rotation'].default_value=(0,0,-(heading)+math.pi*0)
right=Vector((look.y,-look.x,0));sd=(look*(math.cos(sun_az))+right*math.sin(sun_az))*math.cos(sun_el)+Vector((0,0,math.sin(sun_el)))
L=bpy.data.lights.new('sun','SUN');L.energy=6.0;L.angle=math.radians(.9);L.color=(1,.86,.66);lo=bpy.data.objects.new('sun',L);lo.rotation_euler=sd.to_track_quat('Z','Y').to_euler();S.collection.objects.link(lo)
cam=bpy.data.cameras.new('c');co_=bpy.data.objects.new('c',cam);S.collection.objects.link(co_);S.camera=co_
WW,HH=2880,1240;th=.70;hor=960
cam.sensor_width=36;cam.lens=18/th;cam.clip_end=4000
co_.location=(TX+fx*dist,-(TZ+fz*dist),2.3);co_.rotation_euler=(math.pi/2,0,heading-math.pi/2)
offx=float(argv[7]) if len(argv)>7 else .055
cam.shift_x=-offx;cam.shift_y=(hor-HH/2)/WW*1
S.render.resolution_x=WW;S.render.resolution_y=HH;S.render.resolution_percentage=int(scale*100)
S.render.engine='CYCLES';C_=S.cycles;C_.device='CPU';C_.samples=spp;C_.use_denoising=True
try:C_.denoiser='OPENIMAGEDENOISE'
except Exception as e:print(e)
C_.use_adaptive_sampling=True;C_.adaptive_threshold=.02;C_.max_bounces=7;C_.transparent_max_bounces=24;C_.diffuse_bounces=3;C_.glossy_bounces=3;C_.caustics_reflective=False;C_.caustics_refractive=False;C_.sample_clamp_indirect=6
S.render.film_transparent=True;S.view_settings.view_transform='Raw';S.render.image_settings.file_format='OPEN_EXR';S.render.image_settings.color_depth='16';S.render.image_settings.color_mode='RGBA';S.render.filepath=out
S.render.threads_mode='FIXED';S.render.threads=2
bpy.ops.render.render(write_still=True)
