fn slick(tex:vec2f,p:vec3f,eye:vec3f,n:vec3f,env:texture_cube<f32>,es:sampler,w:vec4f,life:f32,ice:f32) -> vec4f {
  let q=(tex-.5)*2.34;
  let warp=.077*sin(q.x*8.1+q.y*4.4)+.034*cos(q.y*17.4-q.x*13.)+.02*sin(q.x*24.7+q.y*24.);
  let radius=length(q)+warp;
  let mask=1.-smoothstep(.965,1.01,radius);
  let v=normalize(eye-p);
  let reflection=reflect(-v,normalize(n));
  let sky=textureSampleLevel(env,es,vec3f(-reflection.x,reflection.yz),0.).rgb;
  // Thin film interference over the dark centre of the puddle.
  let phase=16.*radius+2.*sin(7.*q.y+4.*q.x)+sin(q.x*11.-q.y*3.)+w.x*.88+dot(n,v)*12.;
  let rainbow=.5+.5*cos(vec3f(phase)+vec3f(0.,2.1,4.2));
  let glint=pow(1.-abs(dot(v,n)),3.);
  let rim=smoothstep(.88,.965,radius);
  let col=vec3f(.012,.005,.037)+sky*(.048+.12*glint)+rainbow*rainbow*(.078+.34*radius*radius)
         +vec3f(1.14,.54,.047)*rim;
  let line = abs(fract(q.x*5.+sin(q.y*8.)*.21+q.y*3.)-.5);
  let crystal = vec3f(.092,.49,.82)+sky*.36+(.73*rim+.51*(1.-smoothstep(.01,.069,line)))*vec3f(.73,1.,1.);
  return vec4f(mix(col,crystal,ice), .96*mask*smoothstep(0.,.58,life));
}
