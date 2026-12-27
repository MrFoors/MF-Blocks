// Шум и действия плотности для WebAssembly: те же действия и округления, что в density.ts, по четыре числа сразу. Без сборки игры не нужен:
// готовый модуль лежит в noise.wasm.ts. Поменял — собери заново (clang 18, lld): bash tools/noise-wasm.sh
#include <wasm_simd128.h>
#include <stdint.h>
typedef float f; typedef double d;
#define E(n) __attribute__((export_name(#n)))
extern unsigned char __heap_base; // слои по высоте лежат сразу за программой, а не в ней: иначе модуль тащил бы 24 КБ нулей
#define FY ((int*)&__heap_base)
#define KY ((f*)(&__heap_base+8192))
#define UY ((f*)(&__heap_base+16384))
E(base) int base(){return (int)&__heap_base+24576;}
static const f GX[16]={1,-1,1,-1,1,-1,1,-1,0,0,0,0,1,0,-1,0},GY[16]={1,1,-1,-1,0,0,0,0,1,-1,1,-1,1,-1,1,-1},GZ[16]={0,0,0,0,1,1,-1,-1,1,1,-1,-1,0,1,0,-1};
typedef struct{d x,y,z,freq,fudge;f amp;int smear;uint8_t p[256];}L;
static inline d fl(d v){return __builtin_floor(v);}
static inline d wrap(d v){return v>=-16777216.0&&v<16777216.0?v:v-fl(v/33554432.0+.5)*33554432.0;}
static inline f sm(f x){return ((x*x)*x)*((x*((x*6.0f)-15.0f))+10.0f);}
E(add) void add(const L*o,f*out,int nx,int ny,int nz,d vx,d vy,d vz,d sx,d sy,d sz,d xz,d yy,const uint8_t*need){
  xz*=o->freq;yy*=o->freq;const uint8_t*p=o->p;int i=0;
  for(int h=0;h<ny;h++){d Y=(vy+h*sy)*yy,y=wrap(Y)+o->y,fy=fl(y),dy=y-fy;FY[h]=(int)(int64_t)fy;KY[h]=sm((f)dy);UY[h]=(f)(o->smear?dy-fl((Y>=0&&Y<dy?Y:dy)/o->fudge+1.0000000116860974e-7)*o->fudge:dy);}
  const v128_t amp=wasm_f32x4_splat(o->amp);
  for(int c=0;c<nz;c++){d z=wrap((vz+c*sz)*xz)+o->z,fzd=fl(z);int fz=(int)(int64_t)fzd;f rz=(f)(z-fzd),rz1=rz-1,kz=sm(rz);
    for(int b=0;b<nx;b++){d x=wrap((vx+b*sx)*xz)+o->x,fxd=fl(x);int fx=(int)(int64_t)fxd;f rx=(f)(x-fxd),rx1=rx-1,kx=sm(rx);int x0=p[fx&255],x1=p[(fx+1)&255];v128_t KX=wasm_f32x4_splat(kx);
      for(int h=0;h<ny;){if(need&&!need[i]){h++;i++;continue;}
        int fy=FY[h],q0=p[(x0+fy)&255]+fz,q1=p[(x0+fy+1)&255]+fz,q2=p[(x1+fy)&255]+fz,q3=p[(x1+fy+1)&255]+fz;
        int g0=p[q0&255]&15,g1=p[q1&255]&15,g2=p[(q0+1)&255]&15,g3=p[(q1+1)&255]&15,j0=p[q2&255]&15,j1=p[q3&255]&15,j2=p[(q2+1)&255]&15,j3=p[(q3+1)&255]&15;
        v128_t RZ=wasm_f32x4_make(rz,rz,rz1,rz1);
#define T(A,a,b,c,e) wasm_f32x4_make(A[a],A[b],A[c],A[e])
        v128_t A=wasm_f32x4_add(wasm_f32x4_mul(T(GX,g0,g1,g2,g3),wasm_f32x4_splat(rx)),wasm_f32x4_mul(T(GZ,g0,g1,g2,g3),RZ)),GA=T(GY,g0,g1,g2,g3);
        v128_t B=wasm_f32x4_add(wasm_f32x4_mul(T(GX,j0,j1,j2,j3),wasm_f32x4_splat(rx1)),wasm_f32x4_mul(T(GZ,j0,j1,j2,j3),RZ)),GB=T(GY,j0,j1,j2,j3);
        do{f u=UY[h],w=u-1,ky=KY[h];v128_t U=wasm_f32x4_make(u,w,u,w),P=wasm_f32x4_add(A,wasm_f32x4_mul(GA,U)),Q=wasm_f32x4_add(B,wasm_f32x4_mul(GB,U)),C=wasm_f32x4_add(P,wasm_f32x4_mul(KX,wasm_f32x4_sub(Q,P)));
          f c0=wasm_f32x4_extract_lane(C,0),c1=wasm_f32x4_extract_lane(C,1),c2=wasm_f32x4_extract_lane(C,2),c3=wasm_f32x4_extract_lane(C,3),d0=c0+ky*(c1-c0),d1=c2+ky*(c3-c2);
          out[i]=out[i]+o->amp*(d0+kz*(d1-d0));i++;h++;}while(h<ny&&FY[h]==fy&&(!need||need[i]));}}}}
// сердцевина blend(): p — узлы, L — место под стенку
E(blend) void blend(const f*p,f*LL,f*out,int nx,int ny,int nz,int Y,int cx,int cy,int cz,int w,int hh,int VX,int VY,int VZ,int vnx,int vny,int vnz){
  f kw=(f)(1.0/w),kh=(f)(1.0/hh);int n=nx*ny;
  for(int z=0;z<vnz;z++){int wz=VZ+z,t=wz-cz*w,qz=t/w;f kz=(f)((d)(t-qz*w)*(d)kw);const f*r0=p+(qz<nz-1?qz:nz-1)*n,*r1=p+(qz+1<nz-1?qz+1:nz-1)*n;
    for(int i=0;i<n;i++)LL[i]=r0[i]+kz*(r1[i]-r0[i]);
    for(int x=0;x<vnx;x++){int s=VX+x-cx*w,qx=s/w;f kx=(f)((d)(s-qx*w)*(d)kw);const f*c0=LL+(qx<nx-1?qx:nx-1)*ny,*c1=LL+(qx+1<nx-1?qx+1:nx-1)*ny;f*o=out+(x+z*vnx)*vny;f a=c0[0]+kx*(c1[0]-c0[0]);
      for(int q=0;q<Y;q++){int e=q+1<ny-1?q+1:ny-1;f b=c0[e]+kx*(c1[e]-c0[e]),st=(b-a)*kh;int at=(cy+q)*hh-VY,from=at<0?-at:0,to=vny-at<hh?vny-at:hh;f v=a+st*(f)from;for(int y=from;y<to;y++){o[at+y]=v;v=v+st;}a=b;}}}}
#define V(p) wasm_v128_load(p)
#define UN(name,vec,sc) E(name) void name(const f*p,f*o,int n){int i=0;for(;i+4<=n;i+=4){v128_t a=V(p+i);wasm_v128_store(o+i,vec);}for(;i<n;i++){f a=p[i];o[i]=sc;}}
#define BI(name,vec,sc) E(name) void name(const f*p,const f*q,f*o,int n){int i=0;for(;i+4<=n;i+=4){v128_t a=V(p+i),b=V(q+i);wasm_v128_store(o+i,vec);}for(;i<n;i++){f a=p[i],b=q[i];o[i]=sc;}}
#define S(x) wasm_f32x4_splat(x)
static inline v128_t sel(v128_t m,v128_t a,v128_t b){return wasm_v128_bitselect(a,b,m);}
UN(u_abs,wasm_f32x4_abs(a),__builtin_fabsf(a)) UN(u_square,wasm_f32x4_mul(a,a),a*a) UN(u_cube,wasm_f32x4_mul(wasm_f32x4_mul(a,a),a),(a*a)*a)
UN(u_half_negative,sel(wasm_f32x4_gt(a,S(0)),a,wasm_f32x4_mul(a,S(.5f))),a>0?a:a*.5f) UN(u_quarter_negative,sel(wasm_f32x4_gt(a,S(0)),a,wasm_f32x4_mul(a,S(.25f))),a>0?a:a*.25f)
static inline v128_t clampv(v128_t a){return sel(wasm_f32x4_lt(a,S(-1)),S(-1),sel(wasm_f32x4_gt(a,S(1)),S(1),a));}
static inline v128_t sqv(v128_t a){v128_t v=clampv(a);return wasm_f32x4_sub(wasm_f32x4_div(v,S(2)),wasm_f32x4_div(wasm_f32x4_mul(wasm_f32x4_mul(v,v),v),S(24)));}
static inline f sqs(f q){f v=q<-1?-1:q>1?1:q;return v/2-((v*v)*v)/24;}
UN(u_squeeze,sqv(a),sqs(a))
BI(b_add,wasm_f32x4_add(a,b),a+b) BI(b_sub,wasm_f32x4_sub(a,b),a-b) BI(b_mul,wasm_f32x4_mul(a,b),a*b) BI(b_min,wasm_f32x4_pmin(a,b),b<a?b:a) BI(b_max,wasm_f32x4_pmax(a,b),a<b?b:a)
E(k_add) void k_add(const f*p,f k,f*o,int n){int i=0;for(;i+4<=n;i+=4)wasm_v128_store(o+i,wasm_f32x4_add(V(p+i),S(k)));for(;i<n;i++)o[i]=p[i]+k;}
E(k_mul) void k_mul(const f*p,f k,f*o,int n){int i=0;for(;i+4<=n;i+=4)wasm_v128_store(o+i,wasm_f32x4_mul(V(p+i),S(k)));for(;i<n;i++)o[i]=p[i]*k;}
