fn fields(p:vec3f,normal:vec3f,eye:vec3f,wx:vec4f,night:f32,sun:vec3f,
  atlas:mat4x4f,depthMap:texture_2d<f32>,grain:texture_2d<f32>,s:sampler)->vec4f{
  let n=normalize(normal);
  let v=normalize(eye-p);
  let d=length(eye-p);
  let a=textureSample(grain,s,p.xz*.005);
  let b=textureSample(grain,s,p.xz*.078);
  let c=textureSample(grain,s,p.xz*.515);
  let tint=smoothstep(.26,.69,a.b);
  let fieldUv=p.xz*vec2f(.87,1.)+vec2f(.53,-.48)*p.zx+vec2f(6.2,4.6)*(a.g-.5);
  let crops=floor(fieldUv/vec2f(64.,92.));
  let plot=hashCell(crops);
  let rows=.48+.5*sin(fieldUv.x*2.25);
  let near=1.-smoothstep(20.,123.,d);
  let clover=mix(vec3f(.058,.37,.128),vec3f(.47,.759,.115),tint);
  let lavender=mix(vec3f(.268,.079,.5),vec3f(.984,.3,.55),tint);
  let orchard=mix(clover,vec3f(.888,.416,.07),smoothstep(.81,.95,plot)*.79);
  let petals=select(orchard,lavender,plot<.157);
  let edge=abs(fract(fieldUv/vec2f(64.,92.))-.5);
  let boundary=smoothstep(.425,.496,max(edge.x,edge.y));
  var dye=mix(petals,clover,boundary*.884)*(.72+.36*b.r+.16*(c.g-.5)+.077*rows*near);
  let beach=1.-smoothstep(1.05,4.42,p.y+.7*a.r);
  dye=mix(dye,vec3f(.928,.607,.303)*(.74+.52*b.g),beach);
  let shade=directLight(p,n,atlas,depthMap);
  let facing=max(0.,dot(n,sun))*shade*(1.-wx.w*.82);
  let golden=1.-smoothstep(.25,.62,sun.y);
  let sunshine=mix(vec3f(1.01,1.,.94),vec3f(1.71,.817,.43),golden);
  let daylight=vec3f(.284,.342,.456)+sunshine*facing;
  let moon=vec3f(.036,.073,.179)+vec3f(.088,.171,.323)*facing;
  var color=dye*mix(daylight,moon,night)*(.87+.13*n.y);
  let rim=fresnel(.04,max(0.,dot(n,v)));
  color+=vec3f(.072,.076,.096)*rim*(.44+wx.z*.71)*(1.-.82*night);
  let glint=pow(max(0.,dot(reflect(-v,n),sun)),24.)*facing*.28;
  color+=mix(sunshine,moon,night)*glint*(.18+wx.z);
  return vec4f(mist(color,p,eye,sun,wx,night),1.);
}
