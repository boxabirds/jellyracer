fn film(image:texture_2d<f32>,s:sampler,depth:f32,bloomColor:vec4f,uv:vec2f,tone:vec3f,
  inverse:mat4x4f,previous:mat4x4f,lens:vec4f,car:vec4f,rival:vec4f,
  sun:vec3f,wx:vec4f,night:f32,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,
  wipe:vec4f,blades:vec4f,syrup:vec4f,spill:vec3f,disc:vec3f,heights:vec2f) -> vec4f {
  let d=length((uv-.5)*vec2f(1.05,.95));
  let clip=vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),depth,1.);
  let p=inverse*clip;
  let world=p.xyz/max(.0001,p.w);
  let toPoint=world-lens.xyz;
  let dist=length(toPoint);
  let dir=toPoint/max(dist,.001);
  let dims=vec2f(textureDimensions(image));
  var exposed=textureSampleLevel(image,s,uv,0.).rgb;
  // Reproject the visible surface into the previous camera. Integrate over
  // a short shutter with a triangular response, outside the two car bodies.
  let inCabin=wipe.x>=0. && p.w>1.36;
  if(lens.w>.001 && d>.063 && !inCabin) {
    let old=previous*clip;
    let stationary=max(bodyMask(world-vec3f(0.,heights.x,0.),car),bodyMask(world-vec3f(0.,heights.y,0.),rival));
    let travel=(old.xy/max(old.w,.1)-clip.xy)*vec2f(.5,-.5);
    let sweep=travel*lens.w*(1.-stationary)*smoothstep(.063,.34,d);
    let reach=length(sweep*dims);
    if(reach>.67 && reach<92.){
      let delta=sweep*min(1.,18./reach)/6.;
      var total=exposed*4.;
      for(var j=1;j<=3;j++){
        let stride=f32(j)*delta;
        let pair=textureSampleLevel(image,s,uv+stride,0.).rgb+textureSampleLevel(image,s,uv-stride,0.).rgb;
        total+=pair*(4.-f32(j));
      }
      exposed=total*.0625;
    }
  }
  // Integrate single-scattered, shadowed sunlight along the view segment.
  // The depth of the visible surface terminates the ray inside the city.
  let mu=clamp(dot(sun,dir),0.,1.);
  let inHall=all(lens.xz>vec2f(720.,1144.))&&all(lens.xz<vec2f(1200.,1528.3))&&lens.y<56.&&lens.y>17. &&
    !(lens.x>1056.&&lens.x<1192.&&lens.z>1152.&&lens.z<1224.);
  let scatter=select(1.,0.,inHall)*(.014+.21*pow(mu,12.))*(1.-wx.w)*(1.-wx.y);
  if(scatter>.012 && dist>5.){
    let span=min(143.,dist-.21);
    let start=(sunMatrix*vec4f(lens.xyz,1.)).xyz;
    let up=(sunMatrix*vec4f(dir*span,0.)).xyz;
    let size=vec2f(textureDimensions(sunMap));
    let offset=fract(52.982*fract(dot(floor(uv*dims),vec2f(.06711056,.00583715))));
    var light=0.;
    for(var i=0;i<9;i++){
      let t=(f32(i)+offset)/9.;
      let q=start+up*t;
      let at=vec2i((q.xy*vec2f(.5,-.5)+.5)*size);
      let z=textureLoad(sunMap,at,0).x;
      light+=step(q.z-.00012,z);
    }
    let beam=mix(vec3f(1.29,.728,.445),vec3f(.217,.401,.872),night);
    exposed+=beam*(light/9.)*scatter*(1.-exp(-span*.012));
  }
  let spray=night*(.086+wx.y*.819);
  if(spray>.02 && dist>1.){
    let cones=lightCone(lens.xyz,dir,dist,car)+lightCone(lens.xyz,dir,dist,rival);
    exposed+=vec3f(.513,.812,1.09)*cones*spray;
  }
  let flare=disc.z*(1.-night)*(1.-wx.w)*(1.-smoothstep(.34,.71,sun.y));
  if(flare>.015){
    // HDR radiance at the projected disc occludes the flare as the sun
    // passes behind a tower, a moving train or the edge of the windshield.
    let ratio=vec2f(dims.x/dims.y,1.);
    let span=vec2f(.009,0.)/ratio;
    let lamp=textureSampleLevel(image,s,disc.xy,0.).rgb*.4+
      .15*(textureSampleLevel(image,s,disc.xy+span,0.).rgb+
           textureSampleLevel(image,s,disc.xy-span,0.).rgb+
           textureSampleLevel(image,s,disc.xy+vec2f(0.,.009),0.).rgb+
           textureSampleLevel(image,s,disc.xy-vec2f(0.,.009),0.).rgb);
    let clear=smoothstep(1.13,3.65,lamp.r)*smoothstep(.65,2.17,lamp.g);
    if(clear>.001){
      let q=(uv-disc.xy)*ratio;
      let axis=(vec2f(.5)-disc.xy)*ratio;
      let r=length(q);
      let ray=exp(-abs(q.y)*131.-abs(q.x)*4.5);
      // Warm veiling glare spreads further than the small bright core.
      let glare=1.-smoothstep(.17,.31,sun.y);
      let glow=vec3f(1.14,.58,.21)*((.58+.59*glare)*exp(-r*7.5)+ray*.83)
              +vec3f(.3,.168,.064)*glare*exp(-r*3.65);
      let a=length(q-axis*1.342);
      let b=length(q-axis*.706);
      let c=length(q-axis*2.23);
      let ghosts=vec3f(.255,.611,.644)*(.073*(1.-smoothstep(.018,.022,a))+.06*exp(-abs(a-.021)*401.))+
                 vec3f(.998,.357,.169)*.064*(1.-smoothstep(.048,.059,b))+
                 vec3f(.317,.647,.48)*.056*(1.-smoothstep(.067,.087,c))+
                 vec3f(.746,.31,.083)*.044*exp(-abs(c-.077)*224.);
      exposed+=(glow+ghosts*1.95)*clear*flare;
    }
  }
  if(wx.y>.42 && !inCabin) {
    let downpour=smoothstep(.42,1.,wx.y);
    let depthMist=max(0.,dist-6.)*.0114*downpour;
    let haze=1.-exp(-depthMist*(.67+.38*depthMist));
    let veil=mix(vec3f(.178,.212,.316),vec3f(.028,.042,.095),night);
    exposed=mix(exposed,veil,haze*.94);
  }
  if(inHall && !inCabin && dist>1.){
    // Integrate the clerestory light in world space. Each shaft ends at
    // the depth of the actual surface, including trucks and the bonnet.
    let span=min(76.,dist);
    let noise=fract(52.982*fract(dot(floor(uv*dims),vec2f(.06711056,.00583715))));
    var rays=0.;
    for(var i=0;i<15;i++){
      let t=(f32(i)+noise)*span/15.;
      let q=lens.xyz+dir*t;
      let roof=q.xz-vec2f(720.,1144.)-(56.-q.y)*vec2f(.52,.25);
      let pane=abs(fract(roof/24.)-.5)*24.;
      let mullion=min(pane.x,abs(fract(pane.y/3.36+.5)-.5)*3.36);
      let open=(1.-smoothstep(3.55,5.1,pane.x))*(1.-smoothstep(8.9,10.3,pane.y));
      let seed=hashCell(floor(roof/24.));
      let beam=open*smoothstep(.38,.55,seed)*(.47+.53*smoothstep(.08,.5,mullion));
      let window=abs(fract((q.z-1144.-q.x*.29)/13.32)-.5);
      let distance=min(q.x-720.,q.z-1144.);
      let wall=smoothstep(37.,40.,q.y+distance*.51)*(1.-smoothstep(47.,51.,q.y+distance*.51));
      let side=wall*(1.-smoothstep(.32,.45,window));
      rays+=(side*1.4+beam)*smoothstep(17.8,23.,q.y)*(1.-smoothstep(53.,57.,q.y))*(1.-t*.009);
    }
    let volume=rays*span/15.;
    let hue=mix(vec3f(1.,.55,.18),vec3f(.14,.35,.92),night);
    let shine=pow(max(0.,dot(dir,normalize(vec3f(-.52,1.,-.25)))),4.);
    exposed=exposed*exp(-.0053*volume)+hue*(.0082+shine*.043)*volume;
  }
  if(!inCabin && wipe.x>.004){
    exposed=windscreen(exposed,image,s,uv,wipe,blades,wx.x,night);
  }
  var glowThrough=1.;
  if(syrup.w>0.){
    let coating=caramel(exposed,image,s,uv,wipe,blades,syrup,spill);
    if(!inCabin){
      exposed=coating.rgb;
      glowThrough=1.-.91*coating.a;
    }
  }
  let vignette=1.-smoothstep(.19,.74,d)*.27;
  let hdr=max(vec3f(0.),(exposed+bloomColor.rgb*glowThrough)*vignette*tone);
  let x=hdr*.81;
  let y=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
  let l=dot(y,vec3f(.21,.72,.07));
  let graded=mix(vec3f(l),y,1.045);
  return vec4f(clamp(graded+.0015,vec3f(0.),vec3f(1.)),1.);
}

// Integrate two dipped headlamp beams through the rain. Clip each ray
// to the lit volume and the first opaque surface from the depth buffer.
fn lightCone(eye:vec3f,dir:vec3f,dist:f32,car:vec4f)->f32 {
  let forward=vec2f(sin(car.z),-cos(car.z));
  let right=vec2f(-forward.y,forward.x);
  let delta=eye.xz-car.xy;
  let offset=vec3f(dot(right,delta),eye.y-.659,dot(forward,delta)-2.);
  let ray=vec3f(dot(right,dir.xz),dir.y,dot(forward,dir.xz));
  if(abs(ray.z)<.026){return 0.;}
  let begin=-offset.z/ray.z;
  let end=(21.-offset.z)/ray.z;
  let a=max(0.,min(begin,end));
  let b=min(dist,max(begin,end));
  if(b<=a || min(offset.y+a*ray.y,offset.y+b*ray.y)>2.4){return 0.;}
  let stepSize=(b-a)*.2;
  var sum=0.;
  for(var i=0;i<5;i++){
    let pos=offset+ray*(a+(f32(i)+.5)*stepSize);
    let slope=vec2f(abs(pos.x)-.73,pos.y+.028*pos.z)/(vec2f(.19,.12)+pos.z*vec2f(.216,.053));
    let r=dot(slope,slope);
    sum+=exp(-r)/(1.+.093*pos.z*pos.z);
  }
  let phase=.025+.193*pow(max(0.,-ray.z),7.);
  return sum*stepSize*phase;
}

fn bodyMask(p:vec3f,pose:vec4f)->f32 {
  let delta=p.xz-pose.xy;
  let cs=cos(pose.z);
  let sn=sin(pose.z);
  let local=abs(vec2f(dot(delta,vec2f(cs,sn)),dot(delta,vec2f(-sn,cs))));
  let dist=length(max(local-vec2f(1.27,2.58),vec2f(0.)));
  return (1.-smoothstep(.1,.69,dist))*(1.-smoothstep(2.32,2.93,abs(p.y)));
}
