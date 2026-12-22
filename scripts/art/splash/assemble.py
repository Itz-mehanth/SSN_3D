import os as _o;WORK=_o.environ.get('SPLASH_WORK','/tmp/ssn-splash')+'/';REPO=_o.path.abspath(_o.path.join(_o.path.dirname(_o.path.abspath(__file__)),'../../..'))+'/'
import os,re,sys;os.chdir(WORK)
import numpy as np,cv2
from PIL import Image
from comp import exr,sky
from tone import agx
P=sys.argv[1] if len(sys.argv)>1 else 'F_';OUT=REPO+'apps/web/public/splash/';os.makedirs(OUT,exist_ok=True)
def save(im,name,aq=52,wq=78):
    im.save(OUT+name+'.avif',quality=aq,speed=3);im.save(OUT+name+'.webp',quality=wq,method=6);print(name,im.size,os.path.getsize(OUT+name+'.avif')//1024,'KB avif',os.path.getsize(OUT+name+'.webp')//1024,'KB webp')
def grade(x,sat=1.07,con=1.05):
    l=(x*[.2126,.7152,.0722]).sum(-1,keepdims=True);x=l+(x-l)*sat;return np.clip((x-.5)*con+.5,0,1)
to8=lambda x:(np.clip(x,0,1)*255+.5).astype(np.uint8)
def plate():
    a=exr(P+'plate.exr');h,w=a.shape[:2];s=sky(w,h,.70,960/1240*h,.75,3);im=grade(agx(a[...,:3]+s*(1-a[...,3:]),.55));k=h/1240;cut=int(1175*k);im=Image.fromarray(to8(im[:cut]))
    wide=im.resize((2560,round(cut*2560/w)),Image.LANCZOS);save(wide,'sky-wide',50,76);cx=w//2+int(70*k);t=int(640*k);tall=im.crop((cx-t,int(60*k),cx+t,cut));tall=tall.resize((1180,round(tall.height*1180/tall.width)),Image.LANCZOS);save(tall,'sky-tall',50,76)
def cut(name,wl,rows,cols=None,tint=(.02,.20,.42),size=1200):
    a=exr(P+name+'.exr');h,w=a.shape[:2];al=a[...,3:];rgb=a[...,:3]/np.maximum(al,1e-4);y=np.arange(h)[:,None,None]/h*rows;d=np.clip((y-wl)/330,0,1)
    under=y>wl;blue=np.array(tint,np.float32);sub=rgb*np.array([.30,.72,.98])*np.exp(-d*1.1);sub=sub*(1-d**.7*.9)+blue*(d**.7*.9)*.55;rgb=np.where(under,sub,rgb);fade=np.where(under,1-np.clip((y-wl-(300 if name=='boat' else 90))/330,0,1),1)
    out=np.concatenate([grade(agx(rgb,.5)),al*fade],-1)
    if cols:out=out[:,int(cols[0]*w):int(cols[1]*w)]
    im=Image.fromarray(to8(out));return im,h/rows,wl
def trim(im,wlpx,name,size):
    b=im.getchannel('A').point(lambda v:255 if v>8 else 0).getbbox();im=im.crop(b);f=(wlpx-b[1])/im.height;im=im.resize((size,round(im.height*size/im.width)),Image.LANCZOS);save(im,name,58,80);print(name,'waterline at',round(f*100,2),'% aspect',round(im.width/im.height,3));return f
im,k,wl=cut('boat',806,1200);fb=trim(im,wl*k,'boat',1100)
im,k,wl=cut('lotus',782,1500)
h=im.height;L=im.crop((0,0,int(im.width*.47),h));R=im.crop((int(im.width*.53),0,im.width,h));fl=trim(L,wl*k,'lotus-left',820);fr=trim(R,wl*k,'lotus-right',820)
d=exr(P+'under.exr')[...,:3];im=grade(agx(d*np.array([.8,.95,1.05]),.25),1.1,1.02);y0=int(im.shape[0]*.045);im=Image.fromarray(to8(im[y0:]));save(im.resize((1600,round(im.height*1600/im.width)),Image.LANCZOS),'deep',45,70)
p=REPO+'apps/web/index.html';s=open(p).read()
s=re.sub(r'@keyframes sp-bob \{.*\}\n',f'@keyframes sp-bob {{ from {{ transform: translate(-50%, {(1-fb)*100-.9:.1f}%) rotate(-1.3deg); }} to {{ transform: translate(-50.6%, {(1-fb)*100+.9:.1f}%) rotate(1.5deg); }} }}\n',s)
s=re.sub(r'@keyframes sp-sway \{.*\}\n','@keyframes sp-sway { from { transform: translateY(calc(var(--up) - .5%)) rotate(-.35deg); } to { transform: translateY(calc(var(--up) + .5%)) rotate(.4deg); } }\n',s)
s=re.sub(r'(left:max\([^"]*?);(?:top:-10vh|top:0;--up:[-\d.]+%)',rf'\1;top:0;--up:-{fl*100:.1f}%',s);s=re.sub(r'(right:max\([^"]*?);(?:top:-10vh|top:0;--up:[-\d.]+%)',rf'\1;top:0;--up:-{fr*100:.1f}%',s);open(p,'w').write(s)
if os.path.exists(P+'plate.exr'):plate()
