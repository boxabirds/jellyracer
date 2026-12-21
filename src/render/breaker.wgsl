fn breaker(p:vec3f,eye:vec3f,state:vec4f,sun:vec3f,wx:vec4f,night:f32,
  noise:texture_2d<f32>,ns:sampler,sky:texture_cube<f32>,ss:sampler)->vec4f{
  let uv=state.xy;
  let rough=textureSample(noise,ns,uv*vec2f(2.46,1.01)-vec2f(0.,state.z*.17));
  let fine=textureSample(noise,ns,uv*vec2f(6.41,4.38)+rough.rg*.117);
  let slope=cross(dpdx(p),dpdy(p));
  let v=normalize(eye-p);
  let n=normalize(slope/max(length(slope),.000001)+vec3f(rough.rg-.5,fine.b-.5)*.62+vec3f(0.,.0001,0.));
  let ray=reflect(-v,n);
  let env=min(vec3f(2.4),textureSampleLevel(sky,ss,vec3f(-ray.x,ray.yz),0.).rgb);
  let f=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.);
  let sparkle=pow(clamp(dot(ray,sun),0.,1.),73.)*(1.-wx.w);
  let grain=rough.b*.67+fine.r*.33;
  let crest=smoothstep(.64,1.,uv.y);
  let edge=1.-smoothstep(.04,.32,uv.y);
  let strand=smoothstep(.43,.69,rough.r*.35+grain*.65);
  let foam=clamp(.19*edge+.66*crest+.87*strand+.31*f,0.,1.);
  let dye=mix(vec3f(.018,.31,.58),vec3f(.18,.89,1.12),.46+.54*f);
  let gel=dye*(.69+.27*grain)+env*(.31+.35*f)+vec3f(2.2,2.1,1.87)*sparkle;
  let white=vec3f(.83,1.26,1.48)*(.74+.57*fine.b)*(1.-night*.2);
  // The thinning sheet tears first at the rim, then breaks into beads.
  let density=grain+.22*(1.-uv.y)+strand*.18-crest*.126-state.z*.35;
  let alpha=smoothstep(.249,.514,density)*(.41+.46*foam+.07*edge)*state.w*smoothstep(0.,.21,uv.y+.077*grain);
  return vec4f(mix(gel,white,foam),alpha);
}
