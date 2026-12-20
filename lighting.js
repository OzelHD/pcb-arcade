// All rays are traced in millimetres in the unrotated assembly's coordinate system.
export const vertex=`
in vec3 position;
void main(){gl_Position=vec4(position.xy,0.,1.);}
`

export const traceFragment=`
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D tree,faces,materials,mask,selection;
uniform int nodeCount,pass;
uniform vec2 resolution,boardSize,offset;
uniform mat3 cameraBasis;
uniform vec3 eye;
uniform float pixel;
uniform bool showGhost;
out vec4 outColor;

vec4 readAt(sampler2D data,int i){
  return texelFetch(data,ivec2(i&2047,i>>11),0);
}
struct Hit{int index; float t; vec2 uv;};
Hit shoot(vec3 o,vec3 d,float limit,bool anyHit,bool ghosts){
  vec3 inv=1./mix(d,vec3(1.e-9),lessThan(abs(d),vec3(1.e-9)));
  Hit best=Hit(-1,limit,vec2(0.));
  int node=0;
  while(node<nodeCount){
    vec4 lo=readAt(tree,2*node);
    vec4 hi=readAt(tree,2*node+1);
    vec3 nearT=(lo.xyz-o)*inv,farT=(hi.xyz-o)*inv;
    vec3 a=min(nearT,farT),b=max(nearT,farT);
    float near=max(max(a.x,a.y),max(a.z,0.));
    float far=min(min(b.x,b.y),min(b.z,best.t));
    int count=int(hi.w);
    if(near>far){
      node=count==0?int(lo.w):node+1;
      continue;
    }
    node++;
    for(int j=0;j<count;j++){
      int at=6*(int(lo.w)+j);
      vec4 edge2=readAt(faces,at+2);
      if(!ghosts&&edge2.w>0.)continue;
      vec3 e1=readAt(faces,at+1).xyz;
      vec3 p=cross(d,edge2.xyz);
      float det=dot(e1,p);
      if(abs(det)<1.e-10)continue;
      vec3 s=o-readAt(faces,at).xyz;
      float u=dot(s,p)/det;
      if(u<0.||u>1.)continue;
      vec3 q=cross(s,e1);
      float v=dot(d,q)/det;
      if(v<0.||u+v>1.)continue;
      float t=dot(edge2.xyz,q)/det;
      if(t<.0002||t>=best.t)continue;
      best=Hit(at,t,vec2(u,v));
      if(anyHit)return best;
    }
  }
  return best;
}

struct Surface{vec3 albedo; vec3 n; float metal; float roughness; float kind; float opacity;};
Surface surface(Hit hit,vec3 p,vec3 dir){
  int i=hit.index;
  int id=2*int(readAt(faces,i).w);
  vec4 color=readAt(materials,id);
  vec4 params=readAt(materials,id+1);
  vec3 n=readAt(faces,i+3).xyz*(1.-hit.uv.x-hit.uv.y)
        +readAt(faces,i+4).xyz*hit.uv.x+readAt(faces,i+5).xyz*hit.uv.y;
  if(dot(n,n)<1.e-10)n=cross(readAt(faces,i+1).xyz,readAt(faces,i+2).xyz);
  n=normalize(n);
  if(dot(n,dir)>0.)n=-n;
  if(params.y==1.){
    vec2 uv=p.xz/boardSize+.5;
    uv.y=1.-(uv.y+step(p.y,0.))*.5;
    float level=max(0.,log2(pixel*float(textureSize(mask,0).x)/boardSize.x)-.8);
    color.rgb=abs(n.y)>.6?textureLod(mask,uv,level).rgb:vec3(.018,.087,.038);
  }
  return Surface(color.rgb,n,color.a,params.x,params.y,params.z);
}

uint seed;
float rnd(){
  seed=seed*747796405u+2891336453u;
  uint x=((seed>>((seed>>28u)+4u))^seed)*277803737u;
  return float((x>>22u)^x)/4294967296.;
}
vec3 unitSphere(){
  // Scramble a low-discrepancy sequence per pixel and per light sample.
  vec2 xi=fract(vec2(.754877666,.569840296)*float(pass)+vec2(rnd(),rnd()));
  float phi=6.2831853*xi.x,z=xi.y*2.-1.;
  return vec3(sqrt(max(0.,1.-z*z))*vec2(cos(phi),sin(phi)),z);
}

// A warm rectangular key, cool side strip and a long white overhead reflector.
float panel(vec3 d,vec2 halfWidth,float feather){
  vec2 c=abs(d.xy/max(.001,d.z));
  vec2 f=1.-smoothstep(halfWidth-feather,halfWidth+feather,c);
  return f.x*f.y;
}
vec3 studio(vec3 d,float rough){
  d=transpose(cameraBasis)*d;
  vec3 env=mix(vec3(.045,.062,.095),vec3(.52,.67,.85),smoothstep(-.62,.93,d.y));
  float f=.035+rough*rough*.65;
  env+=vec3(3.8,3.55,3.1)*panel(vec3(d.z,d.y,-d.x),vec2(.28,1.7),f);
  env+=vec3(2.5,3.2,4.3)*panel(vec3(d.z-.18,d.y,d.x),vec2(.13,1.1),f);
  env+=vec3(1.8,1.95,2.2)*panel(vec3(d.x,d.z+.35,d.y),vec2(2.,.22),f);
  env+=vec3(.74,.89,1.2)*panel(vec3(d.x,d.z,-d.y),vec2(2.,.13),f);
  env+=vec3(1.1,1.04,.96)*panel(vec3(d.x,d.y-.26,d.z),vec2(.84,.17),f);
  return env;
}

vec3 shade(vec3 p,vec3 d,Surface s){
  vec3 n=s.n;
  vec3 o=p+n*.002;
  vec3 key=cameraBasis*normalize(vec3(-.58,.86,.66)+unitSphere()*.29);
  vec3 rim=cameraBasis*normalize(vec3(.85,.48,-.32));
  float nl=max(dot(key,n),0.);
  if(nl>0.&&shoot(o,key,200.,true,false).index>=0)nl=0.;
  vec3 ambient=normalize(n+unitSphere());
  Hit occluder=shoot(o,ambient,7.,false,false);
  float ao=.23+.77*smoothstep(0.,6.,occluder.t);
  vec3 diffuse=vec3(.38,.46,.55)*ao+nl*vec3(1.03,.98,.87)
              +max(0.,dot(n,rim))*vec3(.24,.36,.52)*ao;
  vec3 specDir=reflect(d,n);
  vec3 glossy=normalize(specDir+unitSphere()*(s.roughness*s.roughness*.58));
  if(dot(glossy,n)<=0.)glossy=specDir;
  // Project the reflected ray against a studio dome for varying highlights
  // even on flat, parallel contacts seen through the orthographic camera.
  float pd=dot(p,glossy);
  float t=sqrt(max(pd*pd+140.*140.-dot(p,p),0.))-pd;
  vec3 reflection=studio(normalize(p+t*glossy),s.roughness);
  Hit bounce=shoot(o,glossy,185.,false,false);
  if(bounce.index>=0){
    Surface other=surface(bounce,o+glossy*bounce.t,glossy);
    reflection=other.albedo*(.25+.75*max(dot(key,other.n),0.));
  }
  float fresnel=pow(1.-clamp(-dot(n,d),0.,1.),5.);
  vec3 f0=mix(vec3(.042),s.albedo,s.metal);
  vec3 spec=mix(f0,vec3(1.-s.roughness*.75),fresnel);
  float shine=pow(max(dot(specDir,key),0.),mix(175.,8.,s.roughness*s.roughness));
  vec3 reflected=reflection*mix(.95,.38,s.roughness)+nl*shine*3.;
  return s.albedo*diffuse*(1.-s.metal*.77)+spec*reflected*mix(.58,1.,ao);
}
void main(){
  seed=uint(gl_FragCoord.x)*73856093u^uint(gl_FragCoord.y)*19349663u;
  vec2 uv=gl_FragCoord.xy+offset-.5*resolution;
  vec3 o=eye+cameraBasis*vec3(uv*pixel,0.);
  vec3 d=-cameraBasis[2];
  Hit hit=shoot(o,d,600.,false,showGhost);
  if(hit.index<0){outColor=vec4(0.);return;}
  vec3 p=o+hit.t*d;
  Surface s=surface(hit,p,d);
  vec3 rgb=shade(p,d,s);
  if(s.kind==4.){
    Hit behind=shoot(o,d,600.,false,false);
    vec3 base=vec3(.035,.09,.14);
    if(behind.index>=0){
      Surface bg=surface(behind,o+d*behind.t,d);
      base=bg.albedo*.65;
    }
    rgb=mix(base,rgb+vec3(.06,.24,.36),s.opacity);
  }
  int id=int(readAt(faces,hit.index+1).w);
  if(id>0&&readAt(selection,id).r>.5)rgb+=s.kind==4.?vec3(.025,.55,.83):vec3(.86,.18,.0);
  outColor=vec4(clamp(rgb,0.,6.),1.);
}
`

export const displayFragment=`
precision highp float;
precision highp sampler2D;
uniform sampler2D accumulation;
uniform vec2 size;
uniform float samples;
out vec4 outColor;
void main(){
  vec4 sum=texture(accumulation,gl_FragCoord.xy/size);
  if(sum.a<=0.){outColor=vec4(0.);return;}
  vec3 color=sum.rgb/sum.a;
  // Preserve the mask's saturated green and roll off bright metal highlights.
  color*=1.06;
  color=min(color,vec3(.52))+.48*(1.-exp(-max(color-.52,vec3(0.))/.48));
  color=max(1.055*pow(color,vec3(1./2.4))-.055,vec3(0.));
  float alpha=min(sum.a/samples,1.);
  outColor=vec4(color*alpha,alpha);
}
`

