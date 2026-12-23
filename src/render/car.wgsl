fn fittings(p:vec3f,eye:vec3f,local:vec3f,normal:vec3f,dye:vec4f,
  sun:vec3f,wx:vec4f,night:f32,drive:vec4f,ice:f32,tagGlow:f32,env:texture_cube<f32>,es:sampler,
  sticker:texture_2d<f32>,ss:sampler) -> vec4f {
  let n=normalize(normal);
  let v=normalize(eye-p);
  let ndv=clamp(dot(n,v),.0,1.);
  let r=reflect(-v,n);
  let mat=i32(dye.a+.5);
  let reflection=textureSampleLevel(env,es,vec3f(-r.x,r.y,r.z),0.).rgb;
  let lit=(.811+.419*n.y+.32*dot(n,sun))*(1.-night*.346);
  let f=fresnel(.027,ndv);
  let coat=reflection*(f*.742+.095)+pow(max(0.,dot(r,sun)),64.)*.78;
  let rim=pow(1.-ndv,2.);
  let base=dye.rgb;
  var color=base*lit+coat+sqrt(base)*rim*.72;
  if(mat==5) {
    let angle=atan2(local.y,local.z);
    let radius=length(local.yz);
    let groove=1.-smoothstep(.006,.011,abs(abs(local.x)-.057));
    let cuts=smoothstep(.63,.88,sin(angle*50.+abs(local.x)*38.));
    let tread=step(.348,radius)*(1.-groove)*(1.-cuts);
    color=base*(lit+rim*.51)+coat*(.088+.21*tread);
    color+=vec3f(.032,.024,.092)*tread;
  }else if(mat==6) {
    color=vec3f(4.32,.056,.148)*(1.+drive.x*2.2);
  }else if(mat==7) {
    color=vec3f(9.5,1.04,.73)*(1.+drive.x*1.67);
  }else if(mat==8) {
    color=vec3f(5.1,7.2,10.);
  }else if(mat==9) {
    let uv=vec2f(clamp(.5+local.x*1.834,0.,1.),clamp(.5+(local.y-drive.y)*5.86,0.,1.));
    color=textureSampleLevel(sticker,ss,vec2f(uv.x,.797+uv.y*.202),0.).rgb;
  }else if(mat==10) {
    color=base*.48+base*drive.z*6.+coat*.63;
  }else if(mat==11) {
    color=base*(lit+.44)+coat;
  }
  color*=.29+.71*smoothstep(-.05,.39,p.y);
  if (tagGlow>0.) { color+=vec3f(2.9,1.06,.07)*tagGlow*(.045+.6*(1.-ndv)*(1.-ndv)); }
  if (ice > 0.) { color=crystallise(color,local,n,eye-p,ice); }
  return vec4f(mist(color,p,eye,sun,wx,night),1.);
}
