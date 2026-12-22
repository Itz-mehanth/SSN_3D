import os as _o;WORK=_o.environ.get('SPLASH_WORK','/tmp/ssn-splash')+'/';REPO=_o.path.abspath(_o.path.join(_o.path.dirname(_o.path.abspath(__file__)),'../../..'))+'/'
import bpy,sys,json,math,random,numpy as np
from mathutils import Matrix,Vector
what,out,scale,spp=sys.argv[1],sys.argv[2],float(sys.argv[3]),int(sys.argv[4])
D=WORK+'data/';bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;random.seed(4)
def mat(name,build):
    m=bpy.data.materials.new(name);m.use_nodes=True;t=m.node_tree;build(t.nodes,t.links,t.nodes['Principled BSDF']);return m
def mesh(name,P,F,m=None,smooth=False,uv=None):
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(map(float,p)) for p in P],[],[tuple(map(int,f)) for f in F]);me.update();me.polygons.foreach_set('use_smooth',[smooth]*len(me.polygons));o=bpy.data.objects.new(name,me);S.collection.objects.link(o)
    if m:me.materials.append(m)
    if uv is not None:
        l=me.uv_layers.new(name='uv');li=np.zeros(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',li);l.data.foreach_set('uv',np.asarray(uv,np.float32)[li].ravel())
    return o
def thick(o,t,off=0):m=o.modifiers.new('s','SOLIDIFY');m.thickness=t;m.offset=off;return o
def translucent(n,l,p,color,k):
    tr=n.new('ShaderNodeBsdfTranslucent');ms=n.new('ShaderNodeMixShader');ms.inputs[0].default_value=k;l.new(p.outputs[0],ms.inputs[1]);l.new(tr.outputs[0],ms.inputs[2]);l.new(ms.outputs[0],n['Material Output'].inputs[0])
    if color:l.new(color,tr.inputs['Color'])
    return tr
# ---------------------------------------------------------------- paper boat, made of a ruled notebook page
def paper(n,l,p):
    uv=n.new('ShaderNodeUVMap');uv.uv_map='uv';s=n.new('ShaderNodeSeparateXYZ');l.new(uv.outputs[0],s.inputs[0])
    def line(sock,freq,width,col,prev):
        a=n.new('ShaderNodeMath');a.operation='MULTIPLY';a.inputs[1].default_value=freq;l.new(sock,a.inputs[0]);b=n.new('ShaderNodeMath');b.operation='FRACT';l.new(a.outputs[0],b.inputs[0]);c=n.new('ShaderNodeMath');c.operation='LESS_THAN';c.inputs[1].default_value=width;l.new(b.outputs[0],c.inputs[0]);d=n.new('ShaderNodeMix');d.data_type='RGBA';l.new(c.outputs[0],d.inputs[0]);d.inputs[7].default_value=col
        if prev is None:d.inputs[6].default_value=(.86,.845,.79,1)
        else:l.new(prev,d.inputs[6])
        return d.outputs[2]
    c=line(s.outputs[1],9.5,.055,(.22,.42,.68,1),None);c=line(s.outputs[0],.36,.0075,(.72,.16,.16,1),c)
    nz=n.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=3;nz.inputs['Detail'].default_value=8;bm=n.new('ShaderNodeBump');bm.inputs['Distance'].default_value=.02;bm.inputs['Strength'].default_value=.35;l.new(nz.outputs[0],bm.inputs['Height']);l.new(bm.outputs[0],p.inputs['Normal'])
    l.new(c,p.inputs['Base Color']);p.inputs['Roughness'].default_value=.8;translucent(n,l,p,c,.32)
def boat(parent):
    m=mat('paper',paper);L,Wd=1.72,.62;tip=.60;rim=.40;keel=-.16
    def panel(pts,sub=10):
        # bilinear patch from 3 or 4 corners with a slight natural curve
        P=[];U=[];a,b,c,d=[Vector(q) for q in (pts if len(pts)==4 else (pts[0],pts[1],pts[2],pts[2]))];n=(b-a).cross(d-a).normalized() if len(pts)==4 else (b-a).cross(c-a).normalized();ex=(b-a).normalized();ey=n.cross(ex)
        for j in range(sub+1):
            for i in range(sub+1):
                u,v=i/sub,j/sub;q=(a*(1-u)+b*u)*(1-v)+(d*(1-u)+c*u)*v;w=math.sin(u*math.pi)*math.sin(v*math.pi)*.025;q=q+n*w;P.append(q);r=q-a;U.append((r.dot(ex)+.13,r.dot(ey)))
        F=[(j*(sub+1)+i,j*(sub+1)+i+1,(j+1)*(sub+1)+i+1,(j+1)*(sub+1)+i) for j in range(sub) for i in range(sub)]
        o=thick(mesh('p',P,F,m,True,U),.012);o.parent=parent;return o
    for s in(1,-1):
        A=(-L,0,tip);B=(L,0,tip);M=(0,s*Wd,rim);k0=(-.92,s*.10,keel);k1=(.92,s*.10,keel)
        panel([k0,k1,(.55,s*(Wd*.86),rim+.03),(-.55,s*(Wd*.86),rim+.03)]);panel([k1,B,(.55,s*(Wd*.86),rim+.03)]);panel([A,k0,(-.55,s*(Wd*.86),rim+.03)])
        # the folded cuff that runs along the outside of the hull
        panel([(-1.05,s*.42,.10),(1.05,s*.42,.10),(.55,s*(Wd*.86+.028),rim+.035),(-.55,s*(Wd*.86+.028),rim+.035)],8)
    panel([(-.92,-.10,keel),(.92,-.10,keel),(.92,.10,keel),(-.92,.10,keel)],4)
    ap=(-.62,0,1.16)
    for s in(1,-1):panel([(-1.32,s*.02,.42),(.10,s*.02,.10),ap]) if False else panel([(-1.34,s*.05,.30),(.06,s*.16,.06),ap])
def student(parent):
    d=json.load(open(D+'student.json'));P=np.array(d['P']).reshape(-1,3);U=np.array(d['U']).reshape(-1,2)
    im=bpy.data.images.load(D+'student.png')
    def b(n,l,p):t=n.new('ShaderNodeTexImage');t.image=im;l.new(t.outputs[0],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.6;p.inputs['Subsurface Weight'].default_value=.06;p.inputs['Subsurface Radius'].default_value=(.05,.02,.01)
    U2=np.stack([U[:,0],1-U[:,1]],1);o=mesh('student',np.stack([P[:,2],P[:,0],P[:,1]],1),np.arange(len(P)).reshape(-1,3),mat('skin',b),True,U2)  # faces +X
    w=o.modifiers.new('w','WELD');w.merge_threshold=.0004;sd=o.modifiers.new('u','SUBSURF');sd.levels=2;sd.render_levels=2;o.parent=parent;o.location=(.16,-.04,.13);return o
# ---------------------------------------------------------------- lotus
def petalmat(n,l,p):
    uv=n.new('ShaderNodeUVMap');uv.uv_map='uv';s=n.new('ShaderNodeSeparateXYZ');l.new(uv.outputs[0],s.inputs[0]);r=n.new('ShaderNodeValToRGB');e=r.color_ramp.elements;e[0].color=(.93,.80,.74,1);e[1].color=(.80,.10,.30,1);x=e.new(.45);x.color=(.90,.42,.55,1);l.new(s.outputs[1],r.inputs[0])
    w=n.new('ShaderNodeTexWave');w.inputs['Scale'].default_value=9;w.inputs['Distortion'].default_value=.6;l.new(uv.outputs[0],w.inputs[0]);b=n.new('ShaderNodeBump');b.inputs['Distance'].default_value=.003;b.inputs['Strength'].default_value=.35;l.new(w.outputs[1],b.inputs['Height']);l.new(b.outputs[0],p.inputs['Normal']);l.new(r.outputs[0],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.45;translucent(n,l,p,r.outputs[0],.45)
def leafmat(n,l,p):
    uv=n.new('ShaderNodeUVMap');uv.uv_map='uv';s=n.new('ShaderNodeSeparateXYZ');l.new(uv.outputs[0],s.inputs[0]);a=n.new('ShaderNodeMath');a.operation='MULTIPLY';a.inputs[1].default_value=22;l.new(s.outputs[0],a.inputs[0]);f=n.new('ShaderNodeMath');f.operation='PINGPONG';f.inputs[1].default_value=.5;l.new(a.outputs[0],f.inputs[0]);r=n.new('ShaderNodeValToRGB');r.color_ramp.elements[0].color=(.22,.36,.10,1);r.color_ramp.elements[1].color=(.045,.17,.05,1);r.color_ramp.elements[1].position=.12;l.new(f.outputs[0],r.inputs[0]);nz=n.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=4;mx=n.new('ShaderNodeMix');mx.data_type='RGBA';mx.blend_type='OVERLAY';mx.inputs[0].default_value=.5;l.new(r.outputs[0],mx.inputs[6]);l.new(nz.outputs[1],mx.inputs[7]);l.new(mx.outputs[2],p.inputs['Base Color']);p.inputs['Roughness'].default_value=.35;p.inputs['Coat Weight'].default_value=.25;translucent(n,l,p,mx.outputs[2],.3)
def stemmat(n,l,p):p.inputs['Base Color'].default_value=(.10,.20,.06,1);p.inputs['Roughness'].default_value=.5
def goldmat(n,l,p):p.inputs['Base Color'].default_value=(.85,.52,.05,1);p.inputs['Roughness'].default_value=.6
mats={}
def M_(k,b):
    if k not in mats:mats[k]=mat(k,b)
    return mats[k]
def petal(length,width,cup,open_,az,base,parent):
    P=[];U=[];nu,nv=9,14
    for j in range(nv+1):
        v=j/nv;w=width*(math.sin(math.pi*min(1,v**.72*.985))**.8)*(1-.35*v**6);lift=open_+(cup)*v*v
        # walk along a curve that starts at `open_` from vertical and bends inwards
        if j==0:x=y=0;ang=open_
        else:ang=open_-cup*v;x+=math.sin(ang)*length/nv;y+=math.cos(ang)*length/nv
        for i in range(nu+1):
            u=i/nu*2-1;P.append(Vector((x-abs(u)**2*w*.45*math.cos(ang),u*w,y+abs(u)**2*w*.45*math.sin(ang)+(.02*math.sin(u*3+az) if v>.8 else 0))));U.append((i/nu,v))
    F=[(j*(nu+1)+i,j*(nu+1)+i+1,(j+1)*(nu+1)+i+1,(j+1)*(nu+1)+i) for j in range(nv) for i in range(nu)]
    o=thick(mesh('petal',P,F,M_('petal',petalmat),True,U),.004);o.parent=parent;o.matrix_local=Matrix.Translation(base)@Matrix.Rotation(az,4,'Z');return o
def flower(x,y,z,size,openness,parent=None):
    e=bpy.data.objects.new('flower',None);S.collection.objects.link(e);e.location=(x,y,z);e.scale=(size,)*3;e.rotation_euler=(random.uniform(-.12,.12),random.uniform(-.12,.12),random.random()*6);e.parent=parent
    for ring,(n,l,w,op,cup) in enumerate(((9,.47,.165,1.26*openness,.66),(8,.45,.158,.92*openness,.62),(8,.39,.14,.58*openness,.52),(6,.31,.105,.32*openness,.40))):
        for i in range(n):petal(l*random.uniform(.94,1.05),w,cup*random.uniform(.85,1.15),op*random.uniform(.92,1.08),(i+ring*.5)/n*2*math.pi+random.uniform(-.06,.06),(0,0,.01*ring),e)
    bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=.045,radius2=.075,depth=.09,location=(0,0,.09));c=bpy.context.object;c.data.materials.append(M_('gold',goldmat));c.parent=e
    for i in range(46):
        a=i*2.4;bpy.ops.mesh.primitive_cylinder_add(vertices=5,radius=.0035,depth=.10,location=(math.cos(a)*.085,math.sin(a)*.085,.09),rotation=(math.sin(a)*-.45,math.cos(a)*.45,0));c=bpy.context.object;c.data.materials.append(M_('gold',goldmat));c.parent=e
def pad(x,y,z,r,tiltx=0,tilty=0,notch=0,wave=.03):
    P=[(0,0,-.03*r)];U=[(0,0)];n,k=72,8
    for j in range(1,k+1):
        q=j/k
        for i in range(n+1):
            a=.10+i/n*(2*math.pi-.20);rr=q*r*(1-.18*math.exp(-((i/n-.0)*30)**2)-.18*math.exp(-((1-i/n)*30)**2));P.append((math.cos(a+notch)*rr,math.sin(a+notch)*rr,r*(.10*q**4+wave*q*q*math.sin(a*5+x*7)-.03*(1-q))));U.append((i/n,q))
    F=[(0,i+1,i+2) for i in range(n)]+[((j-1)*(n+1)+i+1,j*(n+1)+i+1,j*(n+1)+i+2,(j-1)*(n+1)+i+2) for j in range(1,k) for i in range(n)]
    o=thick(mesh('pad',P,F,M_('pad',leafmat),True,U),.006);o.location=(x,y,z);o.rotation_euler=(tiltx,tilty,0);return o
def stem(x,y,z0,z1,r=.016,bend=.25):
    c=bpy.data.curves.new('stem','CURVE');c.dimensions='3D';c.bevel_depth=r;s=c.splines.new('NURBS');pts=8;s.points.add(pts-1);b=random.uniform(-1,1)*bend;b2=random.uniform(-1,1)*bend
    for i in range(pts):t=i/(pts-1);s.points[i].co=(x+b*math.sin(t*2.6),y+b2*math.sin(t*2.2),z1+(z0-z1)*t,1)
    s.use_endpoint_u=True;o=bpy.data.objects.new('stem',c);c.materials.append(M_('stem',stemmat));S.collection.objects.link(o)
def fish(x,y,z,size,turn,col=(.75,.30,.08)):
    P=[];n,k=18,12
    for j in range(n+1):
        t=j/n;h=.17*math.sin(math.pi*min(1,t**.62))**.9*(1-.25*t)+.006;w=h*.52;sw=.05*math.sin(t*4+turn*5)*t
        for i in range(k):a=i/k*2*math.pi;P.append((.5-t,math.cos(a)*w+sw,math.sin(a)*h))
    F=[(j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i) for j in range(n) for i in range(k)]
    def fm(n_,l,p):p.inputs['Base Color'].default_value=(*col,1);p.inputs['Roughness'].default_value=.3;p.inputs['Metallic'].default_value=.25
    fm_=mat('fish',fm);e=bpy.data.objects.new('f',None);S.collection.objects.link(e);b=mesh('fish',P,F,fm_,True);b.parent=e
    for pts in([(-.46,.02,0),(-.74,.05,.17),(-.66,.05,0),(-.74,.05,-.17)],[(.12,0,.16),(-.18,.01,.24),(-.22,.01,.11)],[(.05,.02,-.15),(-.1,.02,-.23),(-.12,.01,-.13)]):f=thick(mesh('fin',pts,[tuple(range(len(pts)))],fm_),.006);f.parent=e
    e.location=(x,y,z);e.scale=(size,)*3;e.rotation_euler=(0,random.uniform(-.1,.1),turn)
# ---------------------------------------------------------------- light and camera
def world(color=None,strength=1):
    W=bpy.data.worlds.new('w');S.world=W;W.use_nodes=True;n,l=W.node_tree.nodes,W.node_tree.links
    if color:n['Background'].inputs[0].default_value=(*color,1)
    else:
        env=n.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(WORK+'pano.exr');mp=n.new('ShaderNodeMapping');co=n.new('ShaderNodeTexCoord');mp.inputs['Rotation'].default_value=(0,0,-math.pi/2);l.new(co.outputs['Generated'],mp.inputs[0]);l.new(mp.outputs[0],env.inputs[0]);l.new(env.outputs[0],n['Background'].inputs[0])
    n['Background'].inputs[1].default_value=strength
def sun(az,el,energy,color,angle=.9):
    sd=Vector((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el)));L=bpy.data.lights.new('sun','SUN');L.energy=energy;L.angle=math.radians(angle);L.color=color;o=bpy.data.objects.new('sun',L);o.rotation_euler=sd.to_track_quat('Z','Y').to_euler();S.collection.objects.link(o);return sd
def camera(loc,th,W,H,hor,sx=0):
    c=bpy.data.cameras.new('c');c.sensor_width=36;c.lens=18/th;c.clip_end=500;o=bpy.data.objects.new('c',c);S.collection.objects.link(o);S.camera=o;o.location=loc;o.rotation_euler=(math.pi/2,0,0);c.shift_y=(hor-H/2)/max(W,H);c.shift_x=sx;S.render.resolution_x=W;S.render.resolution_y=H;S.render.resolution_percentage=int(scale*100)
def render():
    S.render.engine='CYCLES';C=S.cycles;C.device='CPU';C.samples=spp;C.use_denoising=True;C.use_adaptive_sampling=True;C.adaptive_threshold=.02;C.max_bounces=8;C.transparent_max_bounces=16;C.sample_clamp_indirect=5;C.volume_bounces=1;C.caustics_reflective=C.caustics_refractive=False
    S.render.film_transparent=what!='under';S.view_settings.view_transform='Raw';S.render.image_settings.file_format='OPEN_EXR';S.render.image_settings.color_depth='16';S.render.image_settings.color_mode='RGBA';S.render.filepath=out;S.render.threads_mode='FIXED';S.render.threads=2;bpy.ops.render.render(write_still=True)
if what=='boat':
    e=bpy.data.objects.new('boat',None);S.collection.objects.link(e);boat(e);student(e);e.rotation_euler=(.05,-.045,.20)
    world();sun(-1.9,.62,5.0,(1,.9,.74));camera((0,-6.2,.22),.42,1500,1200,770);render()
if what=='lotus':
    world();sun(-1.9,.62,5.0,(1,.9,.74))
    random.seed(8)
    for x,y,s,o,h in((-2.05,.3,.95,1.0,.34),(-1.42,1.1,.62,.72,.22),(2.15,.5,.85,.95,.40),(2.75,1.2,.6,.5,.30)):flower(x,y,h,s,o);stem(x,y,-3.2,h,.014*s+.004)
    for x,y,r,a,b,n in((-2.5,.2,.62,.05,.10,1),(-1.6,.65,.48,.02,-.05,3.4),(-1.95,1.7,.6,0,0,5),(-3.2,1.0,.7,.06,0,2),(2.6,.35,.66,.04,-.08,4.6),(1.75,1.0,.45,.0,.04,1.7),(3.3,1.3,.7,0,0,.4),(2.3,1.9,.6,0,0,2.8)):pad(x,y,.012,r,a,b,n);stem(x,y,-3.2,.0,.013,.35)
    camera((0,-6.2,.22),.62,2880,1500,700);render()
if what=='under':
    world((.006,.040,.115),.5);sd=sun(-.55,1.02,30,(.95,1,.96),.35)
    # The rippled surface focuses sunlight into moving nets; here it is a patterned filter over the scene.
    def gobo(n,l,p):
        g=n.new('ShaderNodeNewGeometry');nz=n.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=.5;ad=n.new('ShaderNodeMixRGB') if False else n.new('ShaderNodeVectorMath');ad.operation='MULTIPLY_ADD';ad.inputs[1].default_value=(1.1,)*3;l.new(g.outputs['Position'],nz.inputs[0]);l.new(nz.outputs[1],ad.inputs[0]);l.new(g.outputs['Position'],ad.inputs[2]);v=n.new('ShaderNodeTexVoronoi');v.feature='F1';v.inputs['Scale'].default_value=.62;l.new(ad.outputs[0],v.inputs[0]);r=n.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.46;r.color_ramp.elements[0].color=(.015,.015,.015,1);r.color_ramp.elements[1].position=.80;r.color_ramp.elements[1].color=(1,1,1,1);l.new(v.outputs[0],r.inputs[0]);t=n.new('ShaderNodeBsdfTransparent');l.new(r.outputs[0],t.inputs[0]);l.new(t.outputs[0],n['Material Output'].inputs[0])
    g=mesh('gobo',[(-60,-40,.02),(60,-40,.02),(60,80,.02),(-60,80,.02)],[(0,1,2,3)],mat('gobo',gobo));g.visible_camera=False;g.visible_diffuse=False;g.visible_glossy=False
    def vol(n,l,p):
        n.remove(p);s=n.new('ShaderNodeVolumeScatter');s.inputs['Color'].default_value=(.16,.50,.92,1);s.inputs['Density'].default_value=.075;s.inputs['Anisotropy'].default_value=.35;a=n.new('ShaderNodeVolumeAbsorption');a.inputs['Color'].default_value=(.05,.36,.74,1);a.inputs['Density'].default_value=.105;q=n.new('ShaderNodeAddShader');l.new(s.outputs[0],q.inputs[0]);l.new(a.outputs[0],q.inputs[1]);l.new(q.outputs[0],n['Material Output'].inputs['Volume'])
    def volm(name):
        m=bpy.data.materials.new(name);m.use_nodes=True;t=m.node_tree;vol(t.nodes,t.links,t.nodes['Principled BSDF']);return m
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,18,-15));q=bpy.context.object;q.scale=(90,60,30);q.data.materials.append(volm('water'))
    random.seed(21)
    for x,y in((-3.2,1),(-2.5,.2),(-1.95,1.7),(2.6,.35),(2.3,1.9),(3.3,1.3),(-5.5,3),(-7,5),(5.8,3.4),(7.5,5.5),(-4.4,6),(4.6,7),(9.5,8),(-10,8)):
        r=random.uniform(.5,.75);pad(x,y+.6,-.02,r,0,0,random.random()*6);stem(x,y+.6,-9,-.03,.014,.8)
    for a in((-3.6,3.4,-1.25,.42,.25),(-4.5,4.1,-1.75,.36,.1),(-2.9,4.8,-2.1,.33,.3),(3.9,3.8,-1.6,.44,2.95),(4.9,4.8,-1.15,.34,3.1),(5.4,4.3,-2.25,.36,2.8),(-6.8,6,-1.2,.4,.2),(7.6,6.6,-2,.4,3.2)):fish(*a,col=(.78,.33,.10) if a[0]<0 else (.55,.60,.62))
    camera((0,-6.2,-.10),.62,2880,1500,60);render()
