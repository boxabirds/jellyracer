
// Nearest two seeded crystal centres in a skewed projection of model
// space. Keep the white seams attached to the sliding car as it thaws.
fn crystallise(col:vec3f,local:vec3f,n:vec3f,view:vec3f,ice:f32) -> vec3f {
  let q = vec2f(local.x+.53*local.y,local.z+.79*local.y)*4.7;
  let cell=floor(q);
  let f=fract(q);
  var distances=vec2f(4.);
  var facet=0.;
  for (var j=-1; j<=1; j++) {
    for (var i=-1; i<=1; i++) {
      let key=vec2f(f32(i),f32(j));
      let seed=fract(sin(vec2f(dot(cell+key,vec2f(34.21,77.51)),dot(cell+key,vec2f(58.3,21.72))))*3524.32);
      let r=key+.17+.66*seed-f;
      let d=dot(r,r);
      if (d<distances.x) {
        distances=vec2f(d,distances.x);
        facet=seed.x;
      } else { distances.y=min(distances.y,d); }
    }
  }
  let vein=1.-smoothstep(.004,.059,distances.y-distances.x);
  let edge=pow(1.-clamp(abs(dot(n,normalize(view))),0.,1.),2.);
  let glass=vec3f(.026,.34,.71)*(.48+.52*n.y+.57*facet)+vec3f(.48,.86,1.2)*(vein*.64+.91*edge+.16);
  return mix(col,glass+col*vec3f(.13,.34,.48),ice);
}
