fn citizen(p:vec3f,eye:vec3f,norm:vec3f,vn:vec3f,pigment:vec4f,dye:vec4f,
  sun:vec3f,wx:vec4f,night:f32,screen:vec2f,behind:texture_2d<f32>,s:sampler,env:texture_cube<f32>,es:sampler,car:vec4f,rival:vec4f) -> vec4f {
  let n=normalize(norm);
  let v=normalize(eye-p);
  let r=reflect(-v,n);
  let view=clamp(dot(v,n),0.,1.);
  let rim=pow(1.-view,1.84);
  let bounce=clamp(n.y*.43+.66,0.,1.);
  let lit=.42+.52*bounce+.36*dot(n,sun);
  let mat=i32(pigment.w+.5);
  var base=pigment.rgb;
  if(mat==1 || mat==2 || mat==3){base=dye.rgb*base;}
  let reflection=textureSampleLevel(env,es,vec3f(-r.x,r.yz),0.).rgb;
  var color=base*lit+reflection*.083;
  if(mat>=1 && mat<=4) {
    let dim=vec2f(textureDimensions(behind));
    let offset=normalize(vn).xy*vec2f(-dim.y/dim.x,1.)*(.28/max(1.,distance(eye,p)));
    let behindPixel=textureSampleLevel(behind,s,screen+offset,0.).rgb;
    let light=textureSampleLevel(behind,s,screen+offset*.77,0.).rgb;
    let gloss=pow(max(0.,dot(r,normalize(vec3f(-.483,.83,.52)))),19.);
    let gleam=smoothstep(.933,.992,dot(r,normalize(vec3f(.44,.74,-.48))));
    let cheek=clamp(-n.y*.921,0.,1.);
    color=base*(lit*.677+.52*cheek)+base*base*.22;
    color+=mix(light,behindPixel,.67)*(.12+sqrt(base)*.37)*smoothstep(.13,.85,view);
    color+=reflection*(.058+.482*rim)+sqrt(base)*rim*.72;
    color+=vec3f(1.06,.993,1.12)*(gloss*.81+gleam*.75+rim*.157);
  }
  if(mat==6){color=base*1.8;}
  if(mat==7){color=base+reflection*.013;}
  color*=mix(vec3f(1.),vec3f(.713,.831,1.013),night);
  let indoor=mallFill(p);
  if(indoor>0.) {
    color+=base*mallLamps(p.xz)*indoor*(.19+.16*n.y);
  }
  color+=sqrt(base)*(headlights(p,n,car)+headlights(p,n,rival))*(.91+.64*night);
  color*=mix(.39,1.,smoothstep(.01,.54,p.y));
  let fade=dye.w;
  if(fade<.014){ discard; }
  return vec4f(mist(color,p,eye,sun,wx,night),fade);
}
