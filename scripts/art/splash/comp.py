import os as _o;WORK=_o.environ.get('SPLASH_WORK','/tmp/ssn-splash')+'/';REPO=_o.path.abspath(_o.path.join(_o.path.dirname(_o.path.abspath(__file__)),'../../..'))+'/'
import os,sys;os.environ['OPENCV_IO_ENABLE_OPENEXR']='1'
import numpy as np,cv2,subprocess
from PIL import Image
from tone import agx
def exr(p):
    import OpenEXR
    with OpenEXR.File(p) as f:
        c=f.channels();return (c['RGBA'].pixels if 'RGBA' in c else np.stack([c[k].pixels for k in 'RGBA'],-1)).astype(np.float32)
def sky(w,h,th,hor,turn,spp=2):
    f=f'{WORK}sky{w}{h}{turn}.bin'
    if not os.path.exists(f):subprocess.run([WORK+'sky',f,str(w),str(h),'flat',str(th),str(hor),'-1.9','0.62',str(spp),'.50','.47','.33',str(turn)],check=True)
    return np.fromfile(f,np.float32).reshape(h,w,3)
if __name__=='__main__':
    src,out,turn,ev=sys.argv[1],sys.argv[2],float(sys.argv[3]),float(sys.argv[4]);a=exr(src);h,w=a.shape[:2];s=sky(w,h,float(sys.argv[5]) if len(sys.argv)>5 else .70,960/1240*h,turn)
    im=a[...,:3]+s*(1-a[...,3:]);Image.fromarray((agx(im,ev)*255+.5).astype(np.uint8)).save(out)
