// The Blockcities weather editor's clinging beads, wandering columns and
// swept trails, in windscreen space. XY is optical slope and Z is coverage.
// A growing cap forms at each site. New impacts replace drying drops.
fn clingDrop(q:vec2f,amount:f32,age:f32,t:f32)->vec3f{
  let cell=floor(q);
  let rnd=rainRandom(cell);
  let birth=fract(t*(.118+.22*rnd.z)+rnd.y*3.52);
  let wet=min(age*.84,birth*5.)*amount;
  let size=(.107+.151*rnd.x*rnd.y)*smoothstep(.0,.147,wet-rnd.z*.914);
  if(size<.001){return vec3f(0.);}
  let off=clingSite(q,rnd);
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
fn bladePasses(p:vec2f,sc:f32,phase:f32)->vec2f {
  let r=length(p)/sc;
  if(r<.127 || r>.761 || p.y<0.){return vec2f(20.);}
  let a=atan2(p.y,p.x)-.0032/max(.12,r);
  if(a<.035 || a>1.922){return vec2f(20.);}
  let out=acos(clamp(1.-(a-.042)/.936,-1.,1.))*.15915494;
  return fract(vec2f(phase-out,phase+out));
}
fn sweptAge(p:vec2f,sc:f32,arm:vec4f)->f32 {
  let crossed=bladePasses(p,sc,arm.y);
  let dt=min(crossed.x,crossed.y);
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

// Count actual edge crossings since this batch hit the glass, including
// impacts mid-sweep and blades which finished parking several seconds ago.
fn wipedFilm(p:vec2f,sc:f32,phase:f32,turns:f32)->f32{
  let dt=bladePasses(p,sc,phase);
  let n=max(vec2f(0.),ceil(vec2f(turns)-dt));
  return n.x+n.y;
}

// Syrup piles up against the sweeping rubber and leaves fine curved
// streaks. Only the moving blade pushes a ridge ahead of itself.
fn bladeRidge(p:vec2f,sc:f32,axis:vec2f,direction:f32)->f32{
  let along=dot(p,axis)/sc;
  let d=direction*(p.y*axis.x-p.x*axis.y-.0032);
  let width=.009+.004*sin(along*89.)+.002*sin(along*179.);
  let rib=1.-smoothstep(0.,width,abs(d-.011));
  return rib*smoothstep(.12,.14,along)*(1.-smoothstep(.745,.763,along));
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

// Sum the bead heights before differentiating: wherever two drops
// meet there is one continuous refracting surface and a single glint.
fn caramel(base:vec3f,pic:texture_2d<f32>,s:sampler,uv:vec2f,
           arm:vec4f,config:vec4f,dye:vec4f,spill:vec3f)->vec4f{
  let pane=(uv-.5)*vec2f(config.z,-1.);
  let p=vec2f(pane.x,.083-pane.y);
  let h=syrupThickness(p,spill.x,dye.w,spill.z);
  let left=pane-vec2f(config.x,-.291);
  let right=pane-vec2f(config.y,-.318);
  let a=wipedFilm(left,1.,arm.y,spill.y);
  let b=wipedFilm(right,.91,arm.y,spill.y);
  let passes=a+b;
  let crank=6.283185*arm.y;
  let angle=.042+.936*(1.-cos(crank));
  let axis=vec2f(cos(angle),sin(angle));
  let direction=sign(sin(crank));
  let driven=abs(sin(crank))*smoothstep(0.,.08,spill.y);
  let ridge=driven*(bladeRidge(left,1.,axis,direction)+bladeRidge(right,.91,axis,direction));
  let streaks=.5+.5*sin(select(length(left),length(right),b>a)*330.);
  let residue=select(1.,(.055+.032*streaks)*pow(.26,max(0.,passes-1.)),passes>0.);
  let thick=(h+ridge*min(.013,h*1.8))*residue*smoothstep(0.,.154,dye.w);
  let size=vec2f(textureDimensions(pic));
  let slope=vec2f(dpdx(thick),dpdy(thick))*size/vec2f(config.z,1.);
  if(thick<.00001){return vec4f(base,0.);}
  let n=normalize(vec3f(-slope,.98));
  let edge=1.-n.z;
  let bend=n.xy*vec2f(1./config.z,1.);
  let scene=textureSampleLevel(pic,s,uv-bend*(.036+.074*edge),0.).rgb;
  let sky=textureSampleLevel(pic,s,uv+bend*.31,0.).rgb;
  let depth=1.-exp(-64.*thick);
  let q=p+vec2f(spill.z+.01*sin(p.y*17.),-spill.x*.126);
  let bubbles=(sugarBubbles(q*8.)+.56*sugarBubbles(q*21.))*depth;
  let strip=pow(max(0.,dot(normalize(vec3f(n.xy*vec2f(.53,1.),n.z)),normalize(vec3f(-.17,-.63,.8)))),51.);
  let pearl=pow(max(0.,dot(n,normalize(vec3f(.37,.75,.31)))),23.);
  let pigment=dye.rgb*(.18+.44*depth+.22*n.y)+sqrt(dye.rgb)*(.039+.45*edge);
  let body=mix(scene*(.74+.36*dye.rgb),pigment,depth);
  let spec=vec3f(1.19,1.17,1.28)*(strip*.97+pearl*.44+bubbles.x*.76);
  let gel=mix(body,scene,bubbles.y*.57)+spec+min(vec3f(2.),sky)*(.024+.18*edge);
  let opacity=smoothstep(0.,.003,thick)*mix(.985,.42,step(1.,passes));
  return vec4f(mix(base,gel,opacity),opacity*depth);
}
