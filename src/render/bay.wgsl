fn swell(p:vec3f,eye:vec3f,state:vec4f,uv:vec2f,sun:vec3f,wx:vec4f,night:f32,
  noise:texture_2d<f32>,ns:sampler,mirror:texture_2d<f32>,ms:sampler,
  sky:texture_cube<f32>,ss:sampler)->vec4f {
  let small=textureSample(noise,ns,p.xz*.48+wx.x*.047);
  let detail=textureSample(noise,ns,p.xz*1.83+vec2f(.11,-.05)*wx.x);
  let disturbance=state.xy;
  let n=normalize(vec3f(disturbance.x,1.,disturbance.y)+.37*vec3f(small.r-.5,0.,small.g-.5));
  let v=normalize(eye-p);
  let ray=reflect(-v,n);
  let env=textureSampleLevel(sky,ss,vec3f(-ray.x,ray.yz),0.).rgb;
  let scene=textureSampleLevel(mirror,ms,vec2f(uv.x,1.-uv.y)+n.xz*vec2f(.056,.124),0.).rgb;
  let f=pow(1.-clamp(dot(n,v),0.,1.),3.);
  let glint=pow(clamp(dot(ray,sun),0.,1.),87.)*(1.-wx.w);
  let shine=.66*pow(clamp(ray.y,0.,1.),6.)+f;
  let dye=mix(vec3f(.016,.132,.289),vec3f(.018,.73,.84),smoothstep(.04,.59,p.y));
  let glass=dye*(.46+.55*shine)+min(vec3f(3.),mix(scene,env,.39))*(.37+.55*f)+vec3f(2.7,2.42,1.86)*glint;
  let churn=state.z;
  let bubbles=small.b*.57+detail.r*.43;
  // Keep open pockets of clear, refracting water under the froth.
  let slope=length(disturbance);
  let threads=smoothstep(.39,.67,bubbles+.23*(detail.g-.5));
  let foam=smoothstep(.54,.93,churn*.55+threads*.37+bubbles*.31+slope*.25);
  let lip=smoothstep(.043,.239,slope)*smoothstep(.036,.18,p.y);
  let cap=vec3f(.69,1.18,1.33)*(.44+.69*bubbles)*(1.-night*.26);
  let coverage=clamp(churn*1.22+slope*3.6+p.y*1.32-.044,0.,1.);
  return vec4f(mix(glass,cap,foam)*(.88+.17*small.r)+lip*vec3f(.025,.166,.22),state.w*coverage*.95);
}
