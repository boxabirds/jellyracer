fn mist(color:vec3f,p:vec3f,eye:vec3f,sun:vec3f,wx:vec4f,night:f32) -> vec3f {
  let delta=p-eye;
  let d=length(delta);
  let facing=max(0.,dot(delta/max(.01,d),sun));
  let sunset=pow(facing,28.)*(1.-wx.w);
  let day=mix(vec3f(.154,.128,.381),vec3f(.101,.145,.331),wx.w)+sunset*vec3f(.709,.221,.102);
  let midnight=mix(vec3f(.026,.02,.097),vec3f(.019,.061,.133),wx.w)+sunset*vec3f(.088,.138,.272);
  // Thin, clear air above the inversion. The valley stays in a band
  // of warm haze while the higher ridges remain readable behind it.
  let alpine=smoothstep(77.,207.,eye.y)*smoothstep(0.,155.,max(-eye.z-1380.,abs(eye.x-120.)-496.));
  let light=mix(vec3f(.583,.51,.93)+sunset*vec3f(.608,.171,.08),vec3f(.038,.061,.196),night);
  let haze=mix(mix(day,midnight,night),light,alpine);
  let k=d*mix(.00207+wx.w*.002+wx.y*.00107,.000216+.00011*wx.w+.00015*wx.y,alpine);
  let trans=exp(-k*(.387+k*.64));
  return mix(haze,color,trans);
}
fn fresnel(f0:f32,cosine:f32) -> f32 {
  let x=1.-clamp(cosine,0.,1.);
  return f0+(1.-f0)*x*x*x*x*x;
}
// Closed shops, quayside stretches and widely spaced streetlights give
// the headlamps room to work. Leave the tops of towers lit as landmarks.
fn unlitZone(p:vec3f) -> f32 {
  let quay=smoothstep(262.,341.,max(abs(p.x),abs(p.z)-54.));
  let market=1.-smoothstep(43.,89.,length(p.xz-vec2f(110.,-167.)));
  let rail=1.-smoothstep(19.,59.,length((p.xz-vec2f(0.,-118.))*vec2f(.93,.68)));
  return max(max(quay,market),rail*.87)*(1.-smoothstep(7.,31.,p.y));
}
fn hashCell(p:vec2f) -> f32 {
  var h=fract(p.xyx*vec3f(.1031,.103,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}

// A dipped pair of overlapping headlamps and two much shorter tail lamps.
// Front illumination falls off both with the slant range and the incidence
// angle on a nearby facade. The tail lamps follow the analogue brake pedal.
fn headlights(p:vec3f,n:vec3f,pose:vec4f)->vec3f {
  let delta=p.xz-pose.xy;
  if(p.y>5.3 || dot(delta,delta)>784.) { return vec3f(0.); }
  let front=vec2f(sin(pose.z),-cos(pose.z));
  let right=vec2f(-front.y,front.x);
  let z=dot(front,delta);
  let x=dot(right,delta);
  let forward=z>0.;
  let d=abs(z)-1.876;
  let h=p.y-.672;
  let width=select(.98+d*.46,.49+d*.327,forward);
  let beam=pow(abs(abs(x)-.736)/max(.32,width),2.)+pow(abs(h+.028*d)/max(.28,.49+.109*d),2.);
  let lamp=pose.xy+front*sign(z)*1.876+right*sign(x)*.736;
  let toLight=vec3f(lamp.x-p.x,-h,lamp.y-p.z);
  let incidence=clamp(.218+.794*dot(n,normalize(toLight)),0.,1.);
  let light=select(vec3f(.436,.015,.061)*(.51+pose.w*1.42),vec3f(.339,.575,.91),forward);
  let range=select(.573,.022,forward);
  return light*incidence*exp(-beam)*smoothstep(-.13,.82,d)/(1.+range*d*d);
}

// Bilinear depth comparison in light space, evaluated on the finished
// geometry so archways, rounded roofs and gaps all cast the right footprint.
fn directLight(p:vec3f,n:vec3f,lightMatrix:mat4x4f,depthAtlas:texture_2d<f32>) -> f32 {
  let q=lightMatrix*vec4f(p+n*.238,1.);
  let dims=textureDimensions(depthAtlas);
  let uv=(q.xy*vec2f(.5,-.5)+.5)*vec2f(dims)-.5;
  let pixel=vec2i(floor(uv));
  let f=fract(uv);
  let z=q.z-.000434;
  let a=step(z,textureLoad(depthAtlas,pixel,0).x);
  let b=step(z,textureLoad(depthAtlas,pixel+vec2i(1,0),0).x);
  let c=step(z,textureLoad(depthAtlas,pixel+vec2i(0,1),0).x);
  let d=step(z,textureLoad(depthAtlas,pixel+vec2i(1,1),0).x);
  let inside=all(uv>vec2f(.5))&&all(uv<vec2f(dims)-1.5);
  return select(1.,mix(mix(a,b,f.x),mix(c,d,f.x),f.y),inside);
}
