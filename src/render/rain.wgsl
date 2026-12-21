fn drizzle(p:vec3f,eye:vec3f,time:vec4f,car:vec4f,velocity:vec4f,seed:vec4f,uv:vec2f,snow:f32)->vec3f{
  let seconds=time.x;
  let fall=9.3+seed.x*8.7;
  let span=vec3f(55.,22.,55.);
  let phase=seconds*.83+seed.z*.7;
  let gust=vec3f(1.86,0.,-.97);
  let wind=vec3f(2.67,-fall,1.82);
  let velocityNow=wind+gust*cos(phase)*.83;
  let center=vec3f(eye.x,max(11.,eye.y+5.),eye.z);
  let point=fract((wind*seconds+gust*sin(phase)-center)/span+seed.xyz)*span-span*.5+center;
  let look=normalize(eye-point);
  if(snow>.002 && seed.w<.59){
    let windSnow=vec3f(1.734,-1.4-1.56*seed.x,1.05);
    let sway=vec3f(sin(phase+seed.x*19.),.28*cos(phase*1.17),cos(phase+seed.y*17.));
    let box=vec3f(42.,26.,42.);
    let flake=fract((windSnow*seconds+sway-eye)/box+seed.xyz)*box-box*.5+eye;
    let toward=normalize(eye-flake);
    let right=normalize(cross(toward,vec3f(0.,1.,0.)));
    let size=(.026+.041*seed.z+.002*length(eye-flake))*snow;
    return flake+(right*(uv.x-.5)+cross(right,toward)*(uv.y-.5))*size;
  }
  let apparent=velocityNow-vec3f(velocity.x,0.,velocity.y);
  let tangent=normalize(cross(look,apparent));
  let lengthScale=.014+.011*seed.z;
  let width=.005+.00041*length(eye-point);
  let hide=select(1450.,0.,seed.w<time.y&&length(eye-point)>1.23);
  return point+apparent*(uv.y-.5)*lengthScale+tangent*(uv.x-.5)*width+vec3f(0.,hide,0.);
}
