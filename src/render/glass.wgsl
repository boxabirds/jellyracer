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
