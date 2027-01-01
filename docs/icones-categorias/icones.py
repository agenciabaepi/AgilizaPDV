# Ícones 3D de categoria. Uso: blender -b -P icones.py -- pasta cor[,cor] nome[,nome]|todos
import bpy, sys, math
from mathutils import Vector, Matrix
P, CORES_, QUAIS = sys.argv[sys.argv.index('--')+1:][:3]
CORES = dict(azul='#1f5bff', preto='#20242e', rosa='#ff4f93', verde='#12b76a', laranja='#ff7a1a', roxo='#7c4dff')
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
def mat(n,cor,r=.32,m=0,coat=.5,em=0):
    k=bpy.data.materials.new(n); k.use_nodes=True; b=k.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=lin(cor); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=m
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.12
    if em: b.inputs['Emission Color'].default_value=lin(cor); b.inputs['Emission Strength'].default_value=em
    return k
M={}
def fim(o,m,pai=True,suave=True):
    o.data.materials.append(M[m])
    if suave and o.type=='MESH':
        for f in o.data.polygons: f.use_smooth=True
    return o
def caixa(w,d,h,p=(0,0,0),r=.1,m='cor',rot=(0,0,0)):
    """Caixa com cantos de verdade: contorno arredondado (visto de frente) e quina quebrada."""
    bpy.ops.mesh.primitive_cube_add(size=1,location=p,rotation=[math.radians(a) for a in rot]); o=bpy.context.object
    o.scale=(w,d,h); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('b','BEVEL'); b.width=min(r,min(w,d,h)*.49); b.segments=8; b.limit_method='NONE'
    return fim(o,m)
def placa(w,h,d,p=(0,0,0),r=.2,m='cor',q=.05,rot=(0,0,0)):
    """Placa em pé (frente em -Y) com canto redondo grande."""
    r=min(r,w/2-.001,h/2-.001); pts=[]
    for cx,cz,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(9):
            a=math.radians(a0+i*90/8); pts.append((cx+r*math.cos(a),cz+r*math.sin(a)))
    return poli(pts,d,p,m,q,rot)
def poli(pts,d,p=(0,0,0),m='cor',q=.04,rot=(0,0,0)):
    c=bpy.data.curves.new('p','CURVE'); c.dimensions='2D'; c.fill_mode='BOTH'; s=c.splines.new('POLY'); s.points.add(len(pts)-1)
    for i,(x,y) in enumerate(pts): s.points[i].co=(x,y,0,1)
    s.use_cyclic_u=True; q=min(q,d/2-.001); c.extrude=d/2-q; c.bevel_depth=q; c.bevel_resolution=5; c.offset=-q
    o=bpy.data.objects.new('p',c); bpy.context.collection.objects.link(o)
    o.matrix_world=Matrix.Translation(p)@Matrix.Rotation(math.radians(rot[1]),4,'Y')@Matrix.Rotation(math.radians(rot[0]),4,'X')@Matrix.Rotation(math.radians(rot[2]),4,'Z')@Matrix.Rotation(math.pi/2,4,'X')
    c.materials.append(M[m]); return o
def cil(r,h,p=(0,0,0),m='cor',q=.05,eixo='z',rot=None):
    R={'z':(0,0,0),'y':(90,0,0),'x':(0,90,0)}[eixo] if rot is None else rot
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,vertices=96,location=p,rotation=[math.radians(a) for a in R]); o=bpy.context.object
    b=o.modifiers.new('b','BEVEL'); b.width=min(q,h*.49,r*.49); b.segments=6; b.angle_limit=.7; b.limit_method='ANGLE'
    fim(o,m); o.modifiers.new('n','WEIGHTED_NORMAL'); return o
def bola(s,p=(0,0,0),m='cor',rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=40,location=p,rotation=[math.radians(a) for a in rot]); o=bpy.context.object; o.scale=s if hasattr(s,'__len__') else (s,)*3; return fim(o,m)
def tubo(pts,r,m='cor',fecha=False):
    c=bpy.data.curves.new('t','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=8; c.use_fill_caps=True; c.resolution_u=16; s=c.splines.new('NURBS'); s.points.add(len(pts)-1)
    for i,v in enumerate(pts): s.points[i].co=(*v,1)
    s.order_u=4; s.use_endpoint_u=True; s.use_cyclic_u=fecha; o=bpy.data.objects.new('t',c); bpy.context.collection.objects.link(o); c.materials.append(M[m]); return o
def toro(R,r,p=(0,0,0),m='cor',rot=(90,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=96,minor_segments=24,location=p,rotation=[math.radians(a) for a in rot]); return fim(bpy.context.object,m)
RAIO=[(.1,.5),(-.3,-.06),(-.04,-.06),(-.12,-.5),(.3,.1),(.03,.1)]
raio=lambda e,p,m='branco',rot=(0,0,0): poli([(x*e,y*e) for x,y in RAIO],.07,p,m,.02,rot)
def coracao(e,p,m):
    q=[(e*.055*16*math.sin(t)**3, e*.055*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))) for t in [i*math.tau/72 for i in range(72)]]
    for _ in range(5): q=[((q[i-1][0]+2*q[i][0]+q[(i+1)%72][0])/4,(q[i-1][1]+2*q[i][1]+q[(i+1)%72][1])/4) for i in range(72)]
    return poli(q,.1,p,m,.02)

def carregador():
    caixa(1.5,1.15,1.6,r=.26,m='cor'); placa(1.02,1.1,.06,(0,-.58,0),.2,'branco',.02); raio(.85,(0,-.63,0),'cor')
    for x in (-.28,.28): cil(.1,.62,(x,0,1.02),'metal',.05)
    placa(.34,.13,.05,(.585+.18,0,0),.06,'escuro',.02,(0,0,0)).matrix_world=Matrix.Translation((.755,0,.1))@Matrix.Rotation(math.pi/2,4,'Z')@Matrix.Rotation(math.pi/2,4,'X')
def cabo():
    n=3.4; pts=[(-1.35,-.25,-.35),(-1.0,-.3,-.45)]+[(.72*math.cos(a),.72*math.sin(a)*.95,-.42+.2*a/math.tau) for a in [math.pi+ i*math.tau/16 for i in range(int(n*16))]]
    u=pts[-1]; pts+=[(u[0]+.25,u[1]-.15,u[2]+.25),(.95,-.3,.85),(.95,-.3,1.05)]; tubo(pts,.095,'cor')
    caixa(.27,.19,.46,(.95,-.3,1.25),.08,'branco'); placa(.17,.24,.08,(.95,-.3,1.56),.04,'metal',.02)
    caixa(.46,.19,.27,(-1.5,-.24,-.34),.08,'branco'); placa(.24,.17,.08,(-1.81,-.24,-.34),.04,'metal',.02)
def powerbank():
    placa(1.25,2.0,.5,r=.28,q=.13); placa(.78,.42,.04,(0,-.25,.55),.1,'escuro',.015)
    for i in range(4): cil(.045,.03,(-.21+i*.14,-.28,.55),'luz' if i<3 else 'cinza',.01,'y')
    raio(.8,(0,-.27,-.32)); placa(.3,.1,.1,(-.25,0,1.0),.05,'escuro',.02,(90,0,0)); placa(.24,.1,.1,(.25,0,1.0),.05,'escuro',.02,(90,0,0))
def _capa(m):
    placa(1.2,2.35,.24,r=.27,m=m,q=.09)
def _camera(m):
    placa(.64,.66,.12,(-.22,-.14,.78),.17,m,.05)
    for x,z in ((-.36,.93),(-.36,.63),(-.08,.78)): cil(.125,.1,(x,-.21,z),'escuro',.03,'y'); cil(.075,.03,(x,-.265,z),'lente',.012,'y'); cil(.022,.02,(x+.03,-.285,z+.03),'branco',.005,'y')
def capa(): _capa('cor'); _camera('cor'); toro(.3,.028,(0,-.12,-.25),'claro')
def capa_personalizada():
    _capa('branco'); _camera('branco'); coracao(.58,(.06,-.15,-.3),'cor')
    for x,z,e,m in ((-.38,-.82,.2,'amarelo'),(.4,.2,.2,'claro'),(.36,-.88,.24,'claro')): coracao(e,(x,-.14,z),m)
def celular(): placa(1.25,2.45,.2,r=.27,m='escuro',q=.07); placa(1.11,2.3,.03,(0,-.1,0),.21,'tela',.01); placa(.36,.09,.02,(0,-.125,.98),.045,'escuro',.008); [placa(.24,.24,.04,(x,-.125,z),.07,m,.015) for x,z,m in ((-.33,.5,'branco'),(0,.5,'amarelo'),(.33,.5,'branco'),(-.33,.14,'amarelo'),(0,.14,'branco'),(.33,.14,'branco'))]
def pelicula():
    placa(1.2,2.35,.18,(.12,.3,0),.27,'escuro',.06); placa(1.07,2.2,.03,(.12,.2,0),.21,'tela',.01); placa(1.2,2.35,.05,(-.2,-.42,0),.27,'vidro',.02); raio(.01,(0,.3,0))
def informatica():
    caixa(2.5,1.6,.13,(0,0,-.5),.06,'cinza'); placa(2.5,1.65,.11,(0,.98,.31),.12,'cinza',.04,(-14,0,0)); placa(2.28,1.42,.02,(0,.915,.32),.07,'tela',.008,(-14,0,0))
    for l in range(4):
        for c in range(11): caixa(.165,.16,.05,(-.95+c*.19,.47-l*.2,-.42),.03,'escuro')
    caixa(.7,.4,.02,(0,-.5,-.43),.009,'claro')
def _arco(m,r=.12): tubo([(-1.0,0,-.2)]+[(1.02*math.cos(a),0,.15+1.02*math.sin(a)) for a in [math.pi-i*math.pi/14 for i in range(15)]]+[(1.0,0,-.2)],r,m)
def _conchas(a,b,anel=None):
    for s in (-1,1):
        o=cil(.52,.34,(s*.98,0,-.35),a,.13,'x'); cil(.44,.3,(s*.76,0,-.35),b,.13,'x'); cil(.3,.05,(s*1.17,0,-.35),anel or 'claro',.02,'x')
def fone(): _arco('cor'); tubo([(1.0*math.cos(a),0,.13+.98*math.sin(a)) for a in [2.5-i*1.86/8 for i in range(9)]],.16,'escuro'); _conchas('cor','escuro')
def fone_gamer(): _arco('escuro',.13); tubo([(1.0*math.cos(a),0,.13+.96*math.sin(a)) for a in [2.5-i*1.86/8 for i in range(9)]],.17,'cor'); _conchas('escuro','cor','luz'); tubo([(-1.0,-.35,-.55),(-.95,-.75,-.75),(-.6,-1.0,-.95),(-.25,-1.05,-.98)],.045,'escuro'); bola((.17,.11,.11),(-.18,-1.05,-.98),'cor')
def fone_bluetooth():
    for s,y in ((-1,.25),(1,-.25)):
        x=s*.78; bola((.5,.44,.46),(x,y,.5),'cor'); cil(.2,1.35,(x+s*.16,y,-.2),'cor',.19,rot=(0,-s*4,0)); cil(.19,.1,(x+s*.208,y,-.86),'metal',.04,rot=(0,-s*4,0))
        bola((.27,.3,.27),(x-s*.3,y-.28,.52),'escuro'); placa(.07,.4,.05,(x+s*.16,y-.19,-.2),.035,'branco',.02)
def controle():
    placa(.95,2.7,.3,r=.32,q=.12,m='escuro'); cil(.1,.08,(-.24,-.17,1.05),'vermelho',.03,'y'); toro(.24,.075,(0,-.17,.5),'cor'); cil(.11,.08,(0,-.17,.5),'branco',.03,'y')
    for l in range(3):
        for c in range(3): cil(.085,.08,(-.25+c*.25,-.17,-.05-l*.27),'branco' if l<2 else 'cor',.03,'y')
    placa(.17,.5,.08,(-.2,-.17,-.98),.08,'claro',.03); placa(.17,.5,.08,(.2,-.17,-.98),.08,'claro',.03)
def papelaria():
    placa(1.5,1.95,.3,(-.1,.1,0),.14,'branco',.03); placa(1.58,2.05,.07,(-.1,-.09,0),.16,'cor',.03); placa(1.58,2.05,.07,(-.1,.29,0),.16,'cor',.03); placa(.85,.42,.04,(.02,-.14,.45),.07,'branco',.015)
    for i in range(6): toro(.13,.032,(-.86,.1,-.78+i*.31),'metal',(0,0,0))
    R=(0,24,0); d=Vector((math.sin(math.radians(24)),0,math.cos(math.radians(24)))); c=Vector((.72,-.42,-.1))
    cil(.115,1.45,c,'amarelo',.01,rot=R); cil(.118,.13,c+d*.76,'metal',.01,rot=R); cil(.115,.2,c+d*.9,'rosa',.05,rot=R)
    for r1,r2,h,o,m in ((.115,.04,.26,-.855,'madeira'),(.042,.004,.1,-1.03,'escuro')):
        bpy.ops.mesh.primitive_cone_add(radius1=r2,radius2=r1,depth=h,vertices=64,location=c+d*o,rotation=[math.radians(a) for a in R]); fim(bpy.context.object,m)
def pilha():
    for x,y,m,z in ((-.42,.2,'cor',.1),(.42,-.2,'escuro',-.1)):
        cil(.38,1.3,(x,y,z-.2),m,.05); cil(.382,.5,(x,y,z+.65),'ouro',.06); cil(.15,.14,(x,y,z+.95),'metal',.04); raio(.7,(x,y-.4,z-.2))
def cartao_memoria():
    poli([(-.75,-1),(.75,-1),(.75,.55),(.35,1),(-.75,1)],.22,m='cor',q=.06); placa(1.15,.85,.04,(0,-.11,-.4),.08,'branco',.015); placa(.7,.12,.03,(-.12,-.14,-.2),.05,'escuro',.01); placa(.9,.1,.03,(-.02,-.14,-.5),.05,'cinza',.01)
    for i in range(5): placa(.13,.36,.04,(-.55+i*.2,-.11,.68),.03,'ouro',.012)
def tv():
    placa(2.7,1.65,.16,(0,0,.25),.1,'escuro',.04); placa(2.54,1.48,.03,(0,-.08,.26),.06,'tela',.01); caixa(.3,.14,.3,(0,.05,-.7),.05,'cinza'); caixa(1.2,.6,.08,(0,0,-.86),.039,'cinza'); poli([(-.22,-.28),(.28,0),(-.22,.28)],.05,(0,-.12,.26),'branco',.02)
def mouse():
    o=bola((1,1,1),(0,0,0),'cor')
    for v in o.data.vertices:
        x,y,z=v.co; v.co=(x*.74*(1-.06*y),y*1.15,z*(.6 if z>0 else .16)*(1+.12*y))
    f=lambda x,y: .6*math.sqrt(max(0,1-(x/.74/(1-.06*y/1.15))**2-(y/1.15)**2))*(1+.12*y/1.15)+.004
    tubo([(0,y,f(0,y)) for y in [-1.1+i*.1 for i in range(13)]],.018,'escuro'); tubo([(x,.1+.1*(1-(x/.7)**2),f(x,.1+.1*(1-(x/.7)**2))) for x in [-.7+i*.1 for i in range(15)]],.018,'escuro')
    cil(.17,.15,(0,-.6,.47),'escuro',.06,'x'); toro(.17,.02,(0,-.6,.47),'claro',(0,90,0))
def relogio():
    for s in (-1,1): tubo_f=placa(.78,1.0,.14,(0,.12,s*1.12),.2,'cor',.06,(s*-14,0,0))
    placa(1.25,1.4,.38,r=.36,m='escuro',q=.13); placa(1.06,1.2,.03,(0,-.19,0),.28,'tela',.01); caixa(.1,.16,.3,(.66,0,.15),.045,'metal'); tubo([(0,-.23,.34),(0,-.23,0)],.04,'branco'); tubo([(0,-.23,0),(.26,-.23,-.16)],.04,'branco')
def caixa_de_som():
    placa(1.5,2.2,1.0,r=.26,q=.12); 
    for z,r in ((-.35,.52),(.63,.27)): cil(r,.08,(0,-.5,z),'escuro',.03,'y'); toro(r*.9,.045,(0,-.54,z),'metal'); bola((r*.42,.1,r*.42),(0,-.54,z),'claro')
def sacola():
    caixa(1.6,.8,1.7,(0,0,-.2),.09); 
    for y in (-.3,.3): tubo([(-.38,y-.1*(1 if y<0 else -1),.45),(-.38,y-.1*(1 if y<0 else -1),.7),(-.36,y,1.25),(0,y,1.4),(.36,y,1.25),(.38,y-.1*(1 if y<0 else -1),.7),(.38,y-.1*(1 if y<0 else -1),.45)],.055,'branco')
    coracao(.5,(0,-.43,-.25),'branco')
def presente():
    caixa(1.7,1.5,1.25,(0,0,-.45),.08,'branco'); caixa(1.9,1.7,.38,(0,0,.3),.08); caixa(.34,1.54,1.27,(0,0,-.45),.04); caixa(.34,1.74,.4,(0,0,.3),.05,'branco'); bola(.15,(0,-.1,.62),'branco')
    for s in (-1,1): tubo([(0,-.1,.58),(s*.35,-.1,1.05),(s*.8,-.1,1.05),(s*.75,-.1,.68),(0,-.1,.58)],.1,'branco')
def camiseta():
    poli([(-.45,1),(-.25,.84),(0,.78),(.25,.84),(.45,1),(.8,.88),(1.35,.3),(1.0,-.03),(.72,.22),(.72,-1.05),(-.72,-1.05),(-.72,.22),(-1.0,-.03),(-1.35,.3),(-.8,.88)],.34,q=.13); coracao(.36,(0,-.19,.1),'branco')
def joia():
    toro(.85,.11,(0,0,-.35),'ouro'); bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=.0,radius2=.55,depth=.5,location=(0,0,.72)); fim(bpy.context.object,'gema',suave=False); bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=.55,radius2=.34,depth=.2,location=(0,0,1.07)); fim(bpy.context.object,'gema',suave=False)
    for s in (-1,1): tubo([(s*.12,0,.45),(s*.3,0,.6),(s*.43,0,.85)],.045,'ouro')
def etiqueta():
    poli([(-.75,-1.15),(.75,-1.15),(.75,.55),(.3,1.1),(-.3,1.1),(-.75,.55)],.26,q=.09,rot=(0,-20,0)); D=(-.27,-.13,.74); toro(.15,.05,D,'ouro'); cil(.12,.03,(D[0],-.125,D[2]),'escuro',.01,'y')
    tubo([(-.45,-.16,.3),(.0,-.16,-.3),(.28,-.16,-.68)][0:0] or [(.42,-.17,.12),(-.18,-.17,-.68)][0:0] or [(.36,-.17,.15),(.1,-.17,-.2),(-.16,-.17,-.55)],.055,'branco'); toro(.15,.055,(-.2,-.17,-.02),'branco'); toro(.15,.055,(.4,-.17,-.4),'branco')
VIRA={'mouse':(52,0,-36),'fone_bluetooth':(76,0,20),'informatica':(66,0,24),'cabo':(64,0,16),'presente':(66,0,30),'controle':(74,-16,24),'capa':(76,-10,26),'capa_personalizada':(76,-10,26),'celular':(76,-10,-26),'pelicula':(76,0,-32),'cartao_memoria':(76,-10,26)}
TODOS=['carregador','cabo','powerbank','capa','capa_personalizada','celular','pelicula','informatica','fone','fone_gamer','fone_bluetooth','controle','papelaria','pilha','cartao_memoria','tv','mouse','relogio','caixa_de_som','sacola','presente','camiseta','joia','etiqueta']
def cena(cor):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.9,.94,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.42
    M.clear(); h=CORES[cor]; esc='#20242e' if cor!='preto' else '#0e1016'
    c=[int(h[i:i+2],16) for i in (1,3,5)]; claro='#%02x%02x%02x'%tuple(int(v+(255-v)*.55) for v in c)
    for n,a in dict(cor=(h,.3),branco=('#dfe5f1',.35),claro=(claro,.35),escuro=(esc,.3),cinza=('#c3cad8',.35),amarelo=('#ffc233',.35),rosa=('#ff8fb1',.5),madeira=('#f0c999',.6,0,0),vermelho=('#ff4040',.3),metal=('#d5dae3',.22,1),ouro=('#ffc451',.2,1),lente=('#3a5bd0',.08),luz=('#5dffb0',.3,0,0,2.2),tela=(claro if cor!='preto' else '#7f8aa3',.12,0,.8,.55)).items(): M[n]=mat(n,*a)
    g=mat('gema',claro if cor!='preto' else '#dfe9ff',.03) if cor=='preto' else mat('gema',h,.03); g.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value=.6; M['gema']=g
    v=mat('vidro','#dcebff',.03); v.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.34; M['vidro']=v
    for p,e,t,co in (((-4,-5,6),620,3.5,(1,.97,.93)),((5,-3,2),240,4,(.9,.95,1)),((2,5,5),520,3,(1,1,1)),((-3,-3,-3),60,4,(1,1,1))):
        l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=t; l.color=co; o=bpy.data.objects.new('l',l); s.collection.objects.link(o); o.location=p; o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()
    r=s.render; r.engine='CYCLES'; s.cycles.samples=72; s.cycles.use_denoising=True; r.film_transparent=True; r.resolution_x=r.resolution_y=400; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'; s.view_settings.view_transform='Standard'
    try:
        pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices(); [setattr(d,'use',d.type=='METAL') for d in pr.devices]; s.cycles.device='GPU'
    except Exception as e: print('CPU',e)
    return s
for cor in CORES_.split(','):
    for n in (TODOS if QUAIS=='todos' else QUAIS.split(',')):
        s=cena(cor); globals()[n](); ca=bpy.data.cameras.new('c'); ca.type='ORTHO'; k=bpy.data.objects.new('c',ca); s.collection.objects.link(k); s.camera=k; a=VIRA.get(n,(72,0,26)); 
        k.rotation_euler=[math.radians(x) for x in (a[0],0,a[2])]; R=k.rotation_euler.to_matrix()
        if a[1]: R=R@Matrix.Rotation(math.radians(a[1]),3,'Z'); k.rotation_euler=R.to_euler()
        bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); xs=[];ys=[]
        for o in s.objects:
            if o.type not in('MESH','CURVE') or o.hide_render: continue
            e=o.evaluated_get(dg); me=e.to_mesh()
            for v in me.vertices: q=R.transposed()@(e.matrix_world@v.co); xs.append(q.x); ys.append(q.y)
            e.to_mesh_clear()
        cx,cy=(min(xs)+max(xs))/2,(min(ys)+max(ys))/2; ca.ortho_scale=max(max(xs)-min(xs),max(ys)-min(ys))*1.05; k.location=R@Vector((cx,cy,12))
        s.render.filepath=f'{P}/{n.replace("_","-")}-{cor}.png'; bpy.ops.render.render(write_still=True)
