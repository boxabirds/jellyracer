// Shared bead sites for rain and syrup on the glass and bodywork.
fn rainRandom(cell:vec2f)->vec3f{
  var h=fract(cell.xyx*vec3f(.1031,.103,.0973));
  h+=dot(h,h.yxz+33.33);
  return fract((h.xxy+h.yzz)*h.zyx);
}
fn clingSite(q:vec2f,rnd:vec3f)->vec2f{
  return fract(q)-.5-(rnd.xy-.5)*.491;
}

// Like the rain, each site either holds a bead or feeds a wandering
// column. A splash sets them all off once. Thick caps break free sooner,
// stretch under gravity and draw the smaller beads into their wakes.
// Return height and the fraction of stationary beads collected.
fn syrupRun(q:vec2f,t:f32,pitch:f32,seed:f32)->vec2f{
  let u=q.x/pitch+fract(seed*.613);
  let rnd=rainRandom(vec2f(floor(u),seed));
  let top=(rnd.y-.5)*.37-.085;
  let radius=pitch*(.14+.216*rnd.z);
  let release=.08+(.49+max(0.,.047-radius)*18.)*rnd.x;
  let elapsed=max(0.,t-release);
  let speed=.118+radius*2.75+.086*rnd.y;
  let travel=elapsed*speed*(1.-exp(-elapsed*3.));
  let headway=top+travel-q.y;
  let phase=sin(q.y*(8.+8.*rnd.x)+seed*rnd.z)*.049+cos(33.*q.y+rnd.z*13.)*.024;
  let across=(fract(u)-.5-phase-(rnd.x-.5)*(.826-2.*radius/pitch))*pitch;
  let head=vec2f(across,headway/(1.16+min(.68,elapsed)))/radius;
  let cap=max(0.,1.-dot(head,head));
  let neck=clamp(headway/max(.0001,travel),0.,1.);
  let width=mix(.9,.18+.32*rnd.x,smoothstep(0.,1.6,elapsed))*(1.-.48*neck);
  let strand=max(0.,1.-abs(across)/(radius*width));
  let tail=smoothstep(0.,radius,headway)*smoothstep(-radius,.0,q.y-top);
  let dry=1.-smoothstep(.37+rnd.y*.51,2.8+.91*rnd.z,elapsed+neck*.64);
  let pinch=smoothstep(.72,1.73,elapsed)*smoothstep(.16,.76,neck);
  let line=tail*dry*strand*(2.-strand)*(1.-pinch);
  let gathered=tail*(1.-smoothstep(.74,1.31,abs(across)/radius));
  return vec2f(radius*(cap+.53*line),max(gathered,cap));
}

// Smaller beads remain pinned by surface tension. They creep and
// shrink independently as the glass dries, without respawning like rain.
fn syrupBead(p:vec2f,t:f32,film:f32,rate:f32,seed:f32)->f32{
  let q=p*rate+vec2f(seed,seed*.31);
  let rnd=rainRandom(floor(q));
  let size=(.069+.168*rnd.z)*smoothstep(.0,.143,film-.25*rnd.y*rnd.y);
  let off=clingSite(q,rnd)*vec2f(1.04,.93-.12*rnd.x*smoothstep(.4,2.,t));
  let r2=dot(off,off)/max(.00001,size*size);
  return size/rate*max(0.,1.-r2);
}

fn syrupThickness(p:vec2f,t:f32,film:f32,seed:f32)->f32{
  let source=(rainRandom(vec2f(seed,5.39)).xy-.5)*vec2f(.25,.11);
  let hit=p-source;
  let spread=.042+.96*(1.-exp(-t*21.));
  let q=hit/spread;
  let wet=1.-smoothstep(.43,1.,length(q*vec2f(1.21,1.96)));
  let main=syrupRun(q,t,.364,seed+1.41);
  let mid=syrupRun(q+vec2f(.17,-.12),t,.248,seed+2.34);
  let fine=syrupRun(q-vec2f(.091,.045),t,.153,seed+4.52);
  // The last drips have different pinning times and run down less
  // travelled paths in the gaps between the faster ones.
  let turn=q.x+.075*sin(7.*q.x+seed)+.021*cos(12.*q.x-seed);
  let slow=syrupRun(vec2f(turn,q.y+.097),t*.52,.146,seed+6.42);
  // A cluster of overlapping caps spreads out at impact. The lobes
  // stretch into the individual runs as the centre thins and parts.
  let centre=(q-vec2f(0.,.145*t*t))*vec2f(2.25,3.69);
  let bend=sin(centre.yx*6.4+seed+centre.xy*3.1)*.096+cos(centre.yx*12.3-seed)*.038;
  let r=centre+bend;
  let pool=max(0.,1.-dot(r,r));
  let burst=.112*pool*(1.-smoothstep(.38,1.26,t));
  let flow=burst+(main.x+mid.x+fine.x+slow.x)*mix(wet,1.-smoothstep(.35,.96,abs(q.x)),smoothstep(.14,1.,t));
  let caught=max(main.y,max(mid.y,fine.y));
  let spritz=hit/(.045+1.08*(1.-exp(-t*15.)));
  let beads=syrupBead(spritz-vec2f(0.,.023*t),t,film,8.5,seed+16.)+
            syrupBead(spritz-vec2f(0.,.009*t),t,film,19.4,seed+4.)+
            syrupBead(spritz,t,film,44.,seed+3.)*.68;
  return spread*(flow+beads*(1.-caught)*(1.-smoothstep(.56,1.,length(spritz*vec2f(1.,1.66)))));
}
