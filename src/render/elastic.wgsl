fn elastic(pos:vec3f,cage:texture_2d<f32>,time:vec4f) -> vec3f {
  let coord=clamp(pos.xz*vec2f(1.,.887)+vec2f(1.,2.),vec2f(0.),vec2f(1.999,3.999));
  let cell=vec2i(coord);
  let f=fract(coord);
  let a=textureLoad(cage,cell,0);
  let b=textureLoad(cage,cell+vec2i(1,0),0);
  let c=textureLoad(cage,cell+vec2i(0,1),0);
  let d=textureLoad(cage,cell+vec2i(1,1),0);
  let disp=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  let height=clamp(pos.y,0.,1.42);
  let breath=sin(time.x*2.63+pos.z*.873)*.006+sin(time.x*24.3)*.0013;
  return pos+disp.xyz*(.71+.463*height)+vec3f(-.49*pos.x*breath,(disp.w+breath)*height,-.3*pos.z*breath);
}
