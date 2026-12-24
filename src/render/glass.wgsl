// The Blockcities weather editor's clinging beads, wandering columns and
// swept trails, in windscreen space. XY is optical slope and Z is coverage.
// A growing cap forms at each site. New impacts replace drying drops.
fn rainRandom(cell:vec2f)->vec3f{
  var h=fract(cell.xyx*vec3f(.1031,.103,.0973));
  h+=dot(h,h.yxz+33.33);
  return fract((h.xxy+h.yzz)*h.zyx);
}
fn clingDrop(q:vec2f,amount:f32,age:f32,t:f32)->vec3f{
  let cell=floor(q);
  let rnd=rainRandom(cell);
  let birth=fract(t*(.118+.22*rnd.z)+rnd.y*3.52);
  let wet=min(age*.84,birth*5.)*amount;
  let size=(.107+.151*rnd.x*rnd.y)*smoothstep(.0,.147,wet-rnd.z*.914);
  if(size<.001){return vec3f(0.);}
  let off=fract(q)-.5-(rnd.xy-.5)*.491;
  let lean=off*vec2f(1.09,.95)/size;
  let r2=dot(lean,lean);
  let inside=(1.-smoothstep(.71,1.2,r2))*(1.-smoothstep(.931,1.,birth));
  return vec3f(lean*inside,inside);
}
fn glassWater(q:vec2f,t:f32,film:f32,age:f32,speed:f32)->vec3f{
  let wind=clamp(speed*.017,-.4,1.);
  let col=(q.x-.212*q.y*q.x*wind)*29.;
  let seed=rainRandom(vec2f(floor(col),1.83));
  let v=.125+seed.z*.227;
  let lane=(t*v-q.y)/.488+seed.y;
  let headway=(fract(lane)-.12)*.488;
  let phase=sin(q.y*27.+seed.z*12.)*.089+sin(q.y*49.+seed.z*6.)*.034;
  let across=(fract(col)-.5-phase-(seed.x-.5)*.308)/29.;
  let activeDrop=step(seed.y,film*.88)*step(rainRandom(vec2f(floor(col),floor(lane))).x,.72)*smoothstep(.18,1.12,age);
  let radius=.0046+seed.x*.0048;
  let trail=clamp(1.-headway/.149,0.,1.)*step(0.,headway);
  let head=vec2f(across,-headway)/vec2f(radius,radius*1.46);
  let bead=(1.-smoothstep(.79,1.,length(head)))*activeDrop;
  let streak=(1.-smoothstep(.49,1.,abs(across)/(radius*.52)))*trail*activeDrop;
  let wiped=(1.-smoothstep(.72,1.71,abs(across)/radius))*trail*activeDrop;
  let heavy=clingDrop(q*33.+1.3,film*.872,age,t);
  let fine=clingDrop(q*75.,film,age*1.39,t);
  let tiny=clingDrop(q*149.+7.115,film*.76,age*1.84,t)*.672;
  var staticWater=select(fine,heavy,heavy.z>fine.z);
  staticWater=select(staticWater,tiny,tiny.z>staticWater.z);
  let drops=vec3f(head*bead+vec2f(across/radius*.84,0.)*streak,max(bead,streak));
  return drops+staticWater*(1.-wiped)*(1.-drops.z);
}

// Invert the crank equation for the two times that a given point passed
// under a blade. Restrict removal to the rubber edge, including on the first
// sweep. Parking freezes the crank, then rain starts filling in the glass.
fn sweptAge(p:vec2f,sc:f32,arm:vec4f)->f32 {
  let r=length(p)/sc;
  if(r<.127 || r>.761 || p.y<0.){return 20.;}
  let a=atan2(p.y,p.x)-.0032/max(.12,r);
  if(a<.035 || a>1.922){return 20.;}
  let out=acos(clamp(1.-(a-.042)/.936,-1.,1.))*.15915494;
  let back=1.-out;
  let dt=min(fract(arm.y-out),fract(arm.y-back));
  if(dt>arm.y+.0001){return 20.;}
  return arm.z+dt/arm.w;
}

fn windscreen(base:vec3f,pic:texture_2d<f32>,s:sampler,uv:vec2f,arm:vec4f,config:vec4f,time:f32,night:f32)->vec3f{
  let p=(uv-.5)*vec2f(config.z,-1.);
  let age=min(sweptAge(p-vec2f(config.x,-.291),1.,arm),sweptAge(p-vec2f(config.y,-.318),.91,arm));
  let amount=arm.x;
  let haze=amount*smoothstep(.05,1.72,age);
  let q=p*vec2f(1.,-1.);
  var water=glassWater(q,time,amount,age,config.w);
  let edge=length(water.xy);
  let facet=water.xy*vec2f(1./config.z,1.);
  var light=base;
  let mist=smoothstep(.34,.91,haze);
  if(mist>.001){
    let step=vec2f(.0034/config.z,.0034)*(1.+mist);
    let hazeColor=(textureSampleLevel(pic,s,uv+step,0.).rgb+textureSampleLevel(pic,s,uv-step,0.).rgb+
      textureSampleLevel(pic,s,uv+vec2f(-step.x,step.y),0.).rgb+textureSampleLevel(pic,s,uv+vec2f(step.x,-step.y),0.).rgb)*.25;
    light=mix(base,hazeColor,.41*mist);
  }
  light+=vec3f(.017,.019,.032)*haze;
  if(water.z>.005){
    let bend=facet*(.022+.021*edge);
    let behind=textureSampleLevel(pic,s,uv-bend,0.).rgb;
    let sky=textureSampleLevel(pic,s,uv+facet*.15,0.).rgb;
    let sharp=pow(max(0.,1.-length(water.xy-vec2f(-.26,-.57))),8.);
    let sparkle=pow(max(0.,1.-length(water.xy-vec2f(.16,.66))),7.);
    let gleam=vec3f(.73,.893,1.12)*(sharp*.83+sparkle*.57)*(.6+.43*min(1.,sky.b)-night*.27);
    let rim=smoothstep(.31,.85,edge);
    let bead=behind*(.65-.27*rim)+sky*(.15+.32*rim)+gleam;
    light=mix(light,bead,clamp(water.z,0.,1.));
  }
  return light;
}

// Syrup first splats out from the point of impact. It then drains in
// uneven ropes. Refraction and highlights follow the moving meniscus.
fn sugarFilm(uv:vec2f,aspect:f32,t:f32)->f32{
  let q=vec2f((uv.x-.48)*aspect,uv.y-.39);
  let rise=smoothstep(0.,.091,t);
  let x=q.x+.006*sin(22.*uv.y+q.x*13.);
  let edge=.071*sin(x*15.+1.)+.051*cos(x*33.)+.026*sin(x*68.);
  let pinch=(.5+.5*sin(x*53.+3.))*(.051+.049*sin(x*7.));
  let fall=smoothstep(.24,1.,t);
  let head=-.51+fall*1.65+edge-pinch*(1.+fall*2.5);
  let width=(.22+aspect*.376)*rise;
  let burst=width-length(q*vec2f(.91,1.42))+.1*sin(q.x*18.)*cos(q.y*23.)+.08*cos(q.x*13.+q.y*17.);
  let centre=min(burst,q.y-head);
  let cell=vec2f(q.x*8.,(q.y-.43*fall)*6.);
  let rand=rainRandom(floor(cell));
  let p=(fract(cell)-.5-(rand.xy-.5)*.42)*vec2f(1.2,.86);
  let bead=(.12+.21*rand.z-length(p))*.14;
  return max(centre,min(bead,burst+.15-.33*smoothstep(.7,1.,t)));
}

// Air trapped in viscous jelly. The smaller bubbles drift up through
// the syrup while the film itself runs down the glass.
fn sugarBubbles(p:vec2f)->vec2f{
  let tile=floor(p);
  let rand=rainRandom(tile);
  let delta=(fract(p)-.5+(rand.xy-.5)*.39)*vec2f(1.19,.94);
  let r=.032+.22*rand.z*rand.z;
  let d=length(delta)/r;
  let shell=1.-smoothstep(.0,.21,abs(d-.9));
  let glint=1.-smoothstep(.05,.26,length(delta/r+vec2f(.31,.52)));
  let edge=1.-smoothstep(.64,1.,d);
  return vec2f(glint*.83+shell*max(0.,delta.y/r)*.28,edge*.36+shell*.29);
}

fn caramel(base:vec3f,pic:texture_2d<f32>,s:sampler,uv:vec2f,aspect:f32,dye:vec4f)->vec3f{
  let age=1.-dye.w;
  let h=sugarFilm(uv,aspect,age);
  if(h<-.006){return base;}
  let dx=sugarFilm(uv+vec2f(.002/aspect,0.),aspect,age)-h;
  let dy=sugarFilm(uv+vec2f(0.,.002),aspect,age)-h;
  let edge=1.-smoothstep(0.,.058,h);
  let slope=normalize(vec3f(dx,dy,.0012))*vec3f(edge,edge,1.);
  let scene=textureSampleLevel(pic,s,uv-slope.xy*.089,0.).rgb;
  let p=vec2f((uv.x-.5)*aspect,uv.y-.29*age*age);
  let q=p+vec2f(.013*sin(p.y*8.+p.x*9.),.082*cos(p.x*13.+age*.39));
  let bubbles=sugarBubbles(q*5.+vec2f(2.,age*.35))+sugarBubbles(q*14.)*.66;
  let ridges=sin(22.*q.x+sin(q.y*9.)+sin(16.*q.y+q.x*23.));
  let wave=.12*ridges+.19*cos(13.*q.y+q.x*8.)+.081*sin(33.*q.y-21.*q.x);
  let light=pow(max(0.,ridges),19.)*(.08+.09*sin(p.y*9.+3.));
  let body=dye.rgb*(.27+.53*smoothstep(.0,.33,h)+wave)+sqrt(dye.rgb)*(.049+edge*.59);
  let shine=pow(max(0.,dot(normalize(slope),normalize(vec3f(.17,.59,.62)))),19.);
  let gel=body*(1.-bubbles.y)+vec3f(1.26,1.15,.99)*(shine+light+bubbles.x)+min(scene,vec3f(1.5))*(.047+.24*edge+bubbles.y*.34);
  return mix(base,gel,.984*smoothstep(-.003,.007,h)*smoothstep(0.,.16,dye.w));
}
