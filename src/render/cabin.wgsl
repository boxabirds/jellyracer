fn cockpitFinish(p:vec3f,local:vec3f,nw:vec3f,eye:vec3f,pigment:vec4f,paint:vec3f,
  sun:vec3f,night:f32,weather:vec4f,env:texture_cube<f32>,es:sampler)->vec4f{
  let eyeRay=normalize(p-eye);
  let n=normalize(nw);
  let r=reflect(eyeRay,n);
  let kind=i32(pigment.w+.5);
  let bright=max(dot(n,sun),0.)*(1.-weather.w*.83)*(1.-night);
  let rim=pow(1.-clamp(dot(-eyeRay,n),0.,1.),3.);
  let envRGB=min(vec3f(1.),textureSampleLevel(env,es,vec3f(-r.x,r.yz),0.).rgb);
  let sunSpot=pow(max(dot(r,sun),0.),86.)*bright;
  let gloss=envRGB+vec3f(1.,.731,.426)*sunSpot;
  let fabric=pigment.rgb;
  let ink=vec3f(.004,.003,.012);
  let upper=clamp((n.y+.17)*.85,0.,1.);
  let reflected=gloss*(.09+.27*rim)+vec3f(.01,.012,.033)*upper;
  let fill=vec3f(.51,.58,.82)*(.326+.5*upper)+vec3f(1.,.566,.29)*bright;
  let led=paint*(.015+.11*upper);
  var col=fabric*fill+ink+led*.118+reflected*.114;
  if(kind==0){
    // Soft-touch upper dash and hand grips with a fine pebbled grain.
    let a=fract(sin(dot(floor(local.xy*1547.),vec2f(17.17,63.32)))*139.52);
    col*=.83+.31*a;
  }else if(kind==1){
    col=paint*(.431+.27*upper+.52*rim)+gloss*(.16+.55*rim)+vec3f(.076,.043,.12)*upper;
  }else if(kind==2){
    col+=reflected*.83+led*.25;
  }else if(kind==3){
    col=fabric*(.34+bright*.63)+gloss*(.28+.4*rim)+led*.634;
  }else if(kind==4){
    col=fabric*1.77;
  }else if(kind==5){
    col=fabric*(.57+.8*upper)+gloss*(.18+.8*rim)+vec3f(.445,.168,.38)*rim;
  }
  return vec4f(col,1.);
}
