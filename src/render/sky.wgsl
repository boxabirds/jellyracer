fn atmosphere(world:vec3f,eye:vec3f,sun:vec3f,wx:vec4f,night:f32,volume:texture_3d<f32>,s:sampler) -> vec4f {
  let v=normalize(world-eye);
  let up=max(v.y,0.);
  let over=wx.w;
  let mu=clamp(dot(v,sun),0.,1.);
  let haze=pow(mu,6.);
  let noon=smoothstep(.274,.75,sun.y);
  let horizon=mix(mix(vec3f(.512,.385,.904),vec3f(1.92,.553,.255),haze),vec3f(.652,.78,1.34),noon);
  let high=mix(mix(vec3f(.076,.169,.641),vec3f(.019,.037,.276),smoothstep(.18,.83,up)),vec3f(.075,.36,.876),noon);
  var sky=mix(horizon,high,1.-exp(-up*5.12));
  sky+=mix(vec3f(1.03,.241,.086),vec3f(.885,.752,.6),noon)*pow(mu,28.);
  sky=mix(sky,vec3f(.052,.086,.27)+vec3f(.28,.201,.315)*exp(-3.8*up),over);
  let solar=vec3f(3.66,1.558,.48)*pow(mu,262.)+vec3f(14.,9.,4.)*smoothstep(.99915,.99938,mu);
  var glow=solar;
  let pixel=length(fwidth(v));
  if(night>.001){
    let hazeBand=exp(-up*7.3);
    let zenith=mix(vec3f(.002,.004,.042),vec3f(.028,.015,.132),exp(-up*2.));
    let cityGlow=mix(vec3f(.218,.041,.18),vec3f(.048,.142,.358),.5+.5*sin(v.x*7.+v.z*4.));
    var midnight=zenith+cityGlow*hazeBand+vec3f(.033,.063,.199)*pow(mu,23.);
    // Scatter points on the celestial sphere, with angular pixel coverage
    // so they remain stable in the moving car and its six probe views.
    let uv=vec2f(atan2(v.x,v.z),asin(clamp(v.y,-1.,1.)))*47.75;
    let random=fract(sin(dot(floor(uv),vec2f(31.47,17.83)))*1752.417);
    let delta=fract(uv)-.5+.38*(fract(random*vec2f(7.74,31.66))-.5);
    let star=1.-smoothstep(0.,max(.056,pixel*39.),length(delta));
    let scatter=star*smoothstep(.831,.976,random)*smoothstep(.031,.321,up);
    midnight+=vec3f(.744,.972,1.38)*scatter*(1.-over)*min(1.,.002/max(.0001,pixel));
    sky=mix(sky,midnight,night);
    let radius=.036;
    let lunar=length(v-sun)/radius;
    let disc=1.-smoothstep(.963,1.01,lunar);
    let n=(v-sun)/radius-sun*sqrt(max(0.,1.-lunar*lunar));
    let pits=textureSampleLevel(volume,s,n*.159,0.).r+textureSampleLevel(volume,s,n*.514,0.).r*.41;
    let rock=(.487+.67*smoothstep(.436,.819,pits))*(.65+.35*clamp(-dot(n,sun),0.,1.));
    let halo=vec3f(.336,.514,1.17)*pow(mu,374.);
    glow=mix(solar,halo+vec3f(1.634,2.031,2.436)*disc*rock,night);
  }
  sky+=glow*(1.-over);
  if(v.y<-.01 && eye.y<79.){
    return vec4f(mix(vec3f(.12,.076,.175),vec3f(.025,.029,.051),smoothstep(0.,.33,-v.y)),1.);
  }
  if(v.y<0.){
    let air=mix(vec3f(.583,.51,.93),vec3f(.038,.061,.196),night);
    let theta=atan2(v.x,v.z);
    let island=.017*sin(theta*9.)+.008*sin(theta*36.)+.004*cos(theta*107.);
    let ridge=smoothstep(.028,.036,-v.y+island);
    let coast=smoothstep(.077,.083,-v.y-.61*island);
    let tint=mix(sky,air,smoothstep(0.,.081,-v.y));
    return vec4f(tint*(1.-.139*ridge-.118*coast),1.);
  }
  // Integrate the view ray through a wind-advected, sunlit cumulus layer.
  var light=vec3f(0.);
  var trans=1.;
  let stepSize=.024/(up+.075);
  let origin=vec3f(eye.x*.000032-wx.x*.0012,0.,eye.z*.000032+wx.x*.00037);
  var p=origin+v*(.164/(up+.041));
  for(var i=0;i<13;i++){
    let a=f32(i)/13.;
    let q=p*vec3f(.32,.66,.37);
    let f=textureSampleLevel(volume,s,q,0.).r;
    let detail=textureSampleLevel(volume,s,q*2.83,0.).r;
    let shape=sin(a*3.14159);
    let density=max(0.,f*.68+detail*.32-.693+shape*.142+over*.168);
    if(density>.001) {
      let lit=textureSampleLevel(volume,s,q+sun*.021,0.).r;
      let energy=clamp(.39+(f-lit)*2.4+(a-.35)*.69,0.,1.);
      let shade=mix(vec3f(.228,.134,.369),vec3f(.032,.031,.098),over);
      let silver=mix(mix(vec3f(1.26,.515,.615)+haze*vec3f(1.71,.861,.37),vec3f(1.287,1.37,1.54),noon),vec3f(.41,.373,.552),over);
      let dusk=mix(vec3f(.008,.006,.044),vec3f(.066,.079,.273)+haze*vec3f(.091,.137,.277),energy);
      let cloud=mix(mix(shade,silver,energy),dusk*(1.-.62*over),night)+glow*.07*(1.-over);
      let absorb=exp(-density*stepSize*34.);
      light+=cloud*trans*(1.-absorb);
      trans*=absorb;
    }
    p+=v*stepSize;
  }
  sky=mix(sky,sky*trans+light,smoothstep(.028,.193,up));
  return vec4f(sky,1.);
}
