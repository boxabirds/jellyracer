fn nitroJet(local:vec3f,eye:vec3f,world:mat4x4f,wx:vec4f,flow:f32) -> vec4f {
  // Integrate a short, turbulent jet behind each pipe. The local +Z axis
  // points out of the exhaust, including when racing inverted. Use the same
  // volume for the chase camera, reflected view and nearby opponents.
  let worldRay = (world*vec4f(local,1.)).xyz-eye;
  let ray = normalize(vec3f(dot(worldRay,world[0].xyz),dot(worldRay,world[1].xyz),dot(worldRay,world[2].xyz)));
  let bounds = vec3f(.32,.32,1.12);
  let farFace = select(-bounds,bounds,ray>vec3f(0.));
  let lengths = (farFace+vec3f(0.,0.,bounds.z)-local) / select(ray,vec3f(.00001),abs(ray)<vec3f(.00001));
  let stride = max(0.,min(min(lengths.x,lengths.y),lengths.z)) / 16.;
  var light = vec3f(0.);
  let time = wx.x;
  let reach = .58 + flow*1.24 + .093*sin(time*32.) + .061*sin(time*78.);
  for(var i=0; i<16; i++) {
    let p = local + ray*((f32(i)+.5)*stride);
    let z = p.z/reach;
    let wave = 18.*p.z - 52.*time;
    let center = .034*z*vec2f(sin(wave),cos(wave*.74));
    let d = length(p.xy-center);
    let ripple = .90+.10*sin(25.*p.z-33.*time+2.4*sin(p.x*26.+p.y*17.));
    let radius = (.061+.046*smoothstep(0.,.21,z)) * (1.-.66*smoothstep(.24,1.,z))*ripple;
    let q = d/max(.013,radius);
    let core = exp(-q*q*2.8)*(1.-smoothstep(.16,.74,z));
    let glow = exp(-q*q*.56)*(1.-smoothstep(.32,1.,z));
    let tint = mix(vec3f(.05,2.12,4.7),vec3f(.84,.21,4.5),smoothstep(.02,.85,z));
    light += tint*glow + vec3f(8.,9.,10.)*core;
  }
  return vec4f(light*flow*stride*2.55,1.);
}
