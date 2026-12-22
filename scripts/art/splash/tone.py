import numpy as np,sys
from PIL import Image
def agx(x,ev=0.):  # simple filmic curve with gentle shoulder, keeps hue
    x=np.maximum(x,0)*2**ev; a=x*(x+.0245786)-.000090537; b=x*(.983729*x+.4329510)+.238081
    m1=np.array([[.59719,.35458,.04823],[.07600,.90834,.01566],[.02840,.13383,.83777]],np.float32);m2=np.array([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]],np.float32)
    y=x@m1.T; y=(y*(y+.0245786)-.000090537)/(y*(.983729*y+.4329510)+.238081); y=np.clip(y@m2.T,0,1); return np.where(y<=.0031308,12.92*y,1.055*y**(1/2.4)-.055)
if __name__=='__main__':
    f,w,h,out,ev=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4],float(sys.argv[5]);im=np.fromfile(f,np.float32).reshape(h,w,3);Image.fromarray((agx(im,ev)*255+.5).astype(np.uint8)).save(out)
