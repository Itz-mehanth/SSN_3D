// Volumetric cumulus over the Coromandel coast. Renders a flat view (for the plate) or a panorama (for lighting).
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <omp.h>
#define N 128
#define M 48
typedef struct{float x,y,z;}V;
static float *base,*det;
static V v(float x,float y,float z){V r={x,y,z};return r;} static V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static V mul(V a,float k){return v(a.x*k,a.y*k,a.z*k);} static float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static V norm(V a){return mul(a,1/sqrtf(dot(a,a)));}
static float cl(float x,float a,float b){return x<a?a:x>b?b:x;} static float ss(float a,float b,float x){float t=cl((x-a)/(b-a),0,1);return t*t*(3-2*t);} static float mix(float a,float b,float t){return a+(b-a)*t;}
static unsigned h3(int x,int y,int z){unsigned h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;return h^(h>>16);} static float r3(int x,int y,int z){return (h3(x,y,z)&0xffffff)/16777216.f;}
static float grad(int x,int y,int z,float fx,float fy,float fz){unsigned h=h3(x,y,z)&15;float u=h<8?fx:fy,w=h<4?fy:(h==12||h==14?fx:fz);return ((h&1)?-u:u)+((h&2)?-w:w);}
static float perlin(float x,float y,float z,int p){int X=floorf(x),Y=floorf(y),Z=floorf(z);float a=x-X,b=y-Y,c=z-Z;float u=a*a*a*(a*(a*6-15)+10),w=b*b*b*(b*(b*6-15)+10),t=c*c*c*(c*(c*6-15)+10);
#define G(i,j,k) grad(((X+i)%p+p)%p,((Y+j)%p+p)%p,((Z+k)%p+p)%p,a-i,b-j,c-k)
 return mix(mix(mix(G(0,0,0),G(1,0,0),u),mix(G(0,1,0),G(1,1,0),u),w),mix(mix(G(0,0,1),G(1,0,1),u),mix(G(0,1,1),G(1,1,1),u),w),t);}
static float worley(float x,float y,float z,int p){int X=floorf(x),Y=floorf(y),Z=floorf(z);float m=9;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){int a=((X+i)%p+p)%p,b=((Y+j)%p+p)%p,c=((Z+k)%p+p)%p;float dx=X+i+r3(a,b,c)-x,dy=Y+j+r3(a+71,b,c)-y,dz=Z+k+r3(a,b+37,c)-z,d=dx*dx+dy*dy+dz*dz;if(d<m)m=d;}return 1-sqrtf(m);}
static float samp(float*t,int n,float x,float y,float z){x=(x-floorf(x))*n;y=(y-floorf(y))*n;z=(z-floorf(z))*n;int X=x,Y=y,Z=z;float a=x-X,b=y-Y,c=z-Z;X%=n;Y%=n;Z%=n;int X1=(X+1)%n,Y1=(Y+1)%n,Z1=(Z+1)%n;
#define T(i,j,k) t[((k)*n+(j))*n+(i)]
 return mix(mix(mix(T(X,Y,Z),T(X1,Y,Z),a),mix(T(X,Y1,Z),T(X1,Y1,Z),a),b),mix(mix(T(X,Y,Z1),T(X1,Y,Z1),a),mix(T(X,Y1,Z1),T(X1,Y1,Z1),a),b),c);}
static const float B=1000,TOP=2500; static V sun; static float seedx=0.31f,seedz=0.77f,cov=.5f;
static float dens(V p,int fine){float h=(p.y-B)/(TOP-B);if(h<=0||h>=1)return 0;
 float field=samp(base,N,p.x/15000+seedx,.35f,p.z/15000+seedz)*.68f+samp(base,N,p.x/5200+seedz,.7f,p.z/5200+seedx)*.32f;
 float c=ss(cov,cov+.2f,field);if(c<=.001f)return 0;
 float tall=.16f+.84f*powf(c,1.5f), prof=ss(0,.045f,h)*(1-ss(tall*.25f,tall,h));
 float s=samp(base,N,p.x/3300,p.y/2100,p.z/3300);float d=s*prof;d=(d-(1-c*.86f))/(c*.86f);if(d<=0)return 0;
 if(fine){float e=samp(det,M,p.x/520,p.y/520,p.z/520)*.65f+samp(det,M,p.x/170,p.y/170,p.z/170)*.35f;e=mix(1-e,e,cl(h*6,0,1));d=(d-e*.38f*(1-d*.6f))/(1-e*.38f*(1-d*.6f));}
 return d<=0?0:d;}
static float shadow(V p){float t=0,s=36;for(int i=0;i<7;i++){t+=dens(add(p,mul(sun,s)),i<3)*(i<3?55:i<5?130:330)*(1);s+=i<3?55:i<5?130:330;}return t;}
static float hg(float c,float g){return (1-g*g)/powf(1+g*g-2*g*c,1.5f)/(4*3.14159f);}
static void skycol(V d,float*o){float h=cl(d.y,0,1),s=cl(dot(d,sun),0,1);
 // Deep clean blue overhead, pale sea haze low down.
 float z[3]={.030f,.150f,.46f},m[3]={.13f,.40f,.80f},ho[3]={.60f,.81f,.95f};float a=1-powf(1-h,3.2f),b=expf(-h*9.f);
 for(int i=0;i<3;i++){float c=mix(m[i],z[i],a);c=mix(c,ho[i],b*.92f);o[i]=c+(powf(s,8)*.10f+powf(s,60)*.35f)*(i==0?1.f:i==1?.93f:.8f);}}
static void trace(V o,V d,float jit,float*out){float sc[3];skycol(d,sc);if(d.y<.004f){memcpy(out,sc,12);return;}
 float t0=(B-o.y)/d.y,t1=(TOP-o.y)/d.y;if(t0>42000){memcpy(out,sc,12);return;}if(t1>t0+14000)t1=t0+14000;
 int n=150;float dt=(t1-t0)/n,T=1,L[3]={0,0,0},mu=dot(d,sun),ph=hg(mu,.72f)*.55f+hg(mu,-.18f)*.5f+hg(mu,.2f)*.35f,first=-1;float t=t0+dt*jit;
 for(int i=0;i<n&&T>.006f;i++,t+=dt){V p=add(o,mul(d,t));float q=dens(p,1);if(q<=0)continue;if(first<0)first=t;float ext=q*.016f*dt,od=shadow(p)*.019f;
  // Three scattering octaves stand in for light that bounces around inside the cloud.
  float li=0,a=1,b=1;for(int k=0;k<3;k++){li+=a*expf(-od*b);a*=.52f;b*=.34f;}li*=ph*(1-.6f*expf(-q*5));float h=(p.y-B)/(TOP-B),am=.10f+.42f*h;float tr=expf(-ext);
  float S[3]={li*17.5f+am*.40f,li*15.6f+am*.56f,li*13.2f+am*.80f};for(int c=0;c<3;c++)L[c]+=T*(1-tr)*S[c];T*=tr;}
 float fade=first<0?0:expf(-first/30000.f);for(int c=0;c<3;c++)out[c]=sc[c]*(1-fade*(1-T))+L[c]*fade;}
int main(int ac,char**av){ // out w h mode(flat|pano) hfovTanHalf horizonRow sunAz sunEl spp cov seedx seedz
 int W=atoi(av[2]),H=atoi(av[3]),pano=av[4][0]=='p';float th=atof(av[5]),hor=atof(av[6]),az=atof(av[7]),el=atof(av[8]);int spp=atoi(av[9]);cov=atof(av[10]);seedx=atof(av[11]);seedz=atof(av[12]);float turn=ac>13?atof(av[13]):0;
 sun=v(sinf(az)*cosf(el),sinf(el),-cosf(az)*cosf(el)); // view looks along -z
 {float t=ac>13?atof(av[13]):0,q=cosf(t),r=sinf(t),X=sun.x*q-sun.z*r,Z=sun.x*r+sun.z*q;sun.x=X;sun.z=Z;}
 base=malloc(4*N*N*N);det=malloc(4*M*M*M);
#pragma omp parallel for
 for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){float x=i/(float)N,y=j/(float)N,z=k/(float)N;float p=0,a=.55f;for(int o=0,f=4;o<4;o++,f*=2){p+=perlin(x*f,y*f,z*f,f)*a;a*=.5f;}p=cl(p*.75f+.5f,0,1);float w=worley(x*5,y*5,z*5,5)*.6f+worley(x*10,y*10,z*10,10)*.28f+worley(x*20,y*20,z*20,20)*.12f;w=cl(w,0,1);base[(k*N+j)*N+i]=cl((p-(1-w)*.55f)/(1-(1-w)*.55f)*.55f+w*.5f+.06f,0,1);}
#pragma omp parallel for
 for(int k=0;k<M;k++)for(int j=0;j<M;j++)for(int i=0;i<M;i++){float x=i/(float)M,y=j/(float)M,z=k/(float)M;det[(k*M+j)*M+i]=cl(worley(x*4,y*4,z*4,4)*.6f+worley(x*8,y*8,z*8,8)*.28f+worley(x*16,y*16,z*16,16)*.12f,0,1);}
 float*im=malloc(12*(size_t)W*H);V o=v(0,2,0);
#pragma omp parallel for schedule(dynamic,2)
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){float s[3]={0,0,0};for(int k=0;k<spp;k++){float jx=r3(x,y,k*3+1),jy=r3(x,y,k*3+2),jt=r3(x,y,k*3+3);V d;if(pano){float a=((x+jx)/W-.5f)*6.2831853f,e=(.5f-(y+jy)/H)*3.14159265f;d=v(sinf(a)*cosf(e),sinf(e),-cosf(a)*cosf(e));}else d=norm(v(((x+jx)/W*2-1)*th,(hor-(y+jy))/W*2*th,-1));float c[3];if(d.y<0)d.y=-d.y*.3f;{float q=cosf(turn),r=sinf(turn),X=d.x*q-d.z*r,Z=d.x*r+d.z*q;d.x=X;d.z=Z;}trace(o,d,jt,c);for(int i=0;i<3;i++)s[i]+=c[i];}for(int i=0;i<3;i++)im[(y*(size_t)W+x)*3+i]=s[i]/spp;}
 FILE*f=fopen(av[1],"wb");fwrite(im,12,(size_t)W*H,f);fclose(f);return 0;}
