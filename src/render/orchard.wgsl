fn orchard(p:vec3f,eye:vec3f,norm:vec3f,vn:vec3f,pigment:vec4f,dye:vec4f,
  sun:vec3f,wx:vec4f,night:f32,screen:vec2f,behind:texture_2d<f32>,s:sampler,env:texture_cube<f32>,es:sampler) -> vec4f {
// The crowns are overlapping spheres and ellipsoids. Estimate the path
// through each lobe from its chord, then tint the refracted shop fronts
// by the absorption of the fruit syrup. Pigment.w distinguishes the cast
// trunk, regular and light clusters, and the small pendants.
  let n=normalize(norm);
  let v=normalize(eye-p);
  let e=distance(eye,p);
  let r=reflect(-v,n);
  let incidence=clamp(dot(v,n),.001,1.);
  let rim=pow(1.-incidence,2.);
  let mat=i32(pigment.w+.5);
  let reflection=textureSampleLevel(env,es,vec3f(-r.x,r.yz),0.).rgb;
  var base=pigment.rgb;
  let back=max(0.,dot(sun,-v))*(1.-wx.w);
  let sky=clamp(.52+.46*n.y+.31*dot(n,sun),.1,1.);
  var color=base*(.71+.56*sky)+reflection*(.064+.233*rim);
  if(mat==1 || mat==2) {
    base=mix(dye.rgb,vec3f(1.,.755,.876),select(.0,.224,mat==2));
    let dim=vec2f(textureDimensions(behind));
    let path=2.12*incidence;
    let offset=normalize(vn).xy*vec2f(-dim.y/dim.x,1.)*(.362*path/max(1.,e+path));
    let view=textureSampleLevel(behind,s,screen+offset,0.).rgb;
    let light=textureSampleLevel(behind,s,screen+offset*.711,0.).rgb;
    let attenuation=exp(log(.18+.82*base)*(.46+.61*path));
    let through=mix(light,view,.72)*attenuation;
    let edge=exp(-abs(incidence-.29)*9.);
    let spill=pow(max(0.,-n.y),3.);
    let c=base*(.212+.315*sky+.46*spill+.31*back+.78*edge);
    color=c+through*.814+reflection*(.067+.653*fresnel(.028,incidence));
    let spot=pow(max(0.,dot(r,normalize(vec3f(-.537,.83,.36)))),38.);
    let second=pow(max(0.,dot(r,normalize(vec3f(.41,.52,-.68)))),62.);
    let glow=pow(max(0.,dot(r,sun)),84.)*(1.-wx.w);
    color+=sqrt(base)*rim*.613+vec3f(1.29,1.16,1.36)*(spot+.82*second+.963*glow);
  }
  color*=mix(vec3f(1.),vec3f(.687,.753,.962),night);
  if(mat>=3){color+=base*(.64+1.2*rim);}
  let fade=dye.w;
  if(fade<.016){discard;}
  return vec4f(mist(color,p,eye,sun,wx,night),fade);
}
