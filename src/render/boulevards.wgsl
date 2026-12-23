fn avenues(p:vec3f,eye:vec3f,screen:vec2f,wx:vec4f,sun:vec3f,night:f32,
    grid:vec4f,pitch:vec2f,pit:vec4f,planar:f32,mirror:texture_2d<f32>,ms:sampler,
    noise:texture_2d<f32>,ns:sampler,env:texture_cube<f32>,es:sampler,
    sunMatrix:mat4x4f,sunMap:texture_2d<f32>) -> vec4f {
  // Surveyed block centres and kerb width also drive the instanced shops
  // and taxi lanes. Paint is fixed in the pavement, including in a mirror.
  let local=p.xz*grid.z;
  let q=local-grid.xy;
  let road=(fract(q/pitch)-.5)*pitch;
  let d=abs(road);
  let lateral=min(d.x,d.y);
  let along=max(d.x,d.y);
  let halfRoad=grid.w*.5;
  let aa=clamp(length(fwidth(q))*.38,.025,1.1);
  let coarse=textureSample(noise,ns,q*.042);
  let fine=textureSample(noise,ns,q*.334);
  let grain=coarse.b*.42+fine.r*.58;
  let longitudinal=smoothstep(halfRoad+4.,halfRoad+4.4,along);
  let dash=1.-smoothstep(1.48-aa,1.48+aa,abs(fract(along/6.)-.5)*6.);
  let median=line(lateral,.114,aa)*dash*longitudinal;
  let edging=line(lateral-halfRoad+.51,.108,aa)*longitudinal;
  let stop=line(along-halfRoad-4.,.154,aa)*(1.-smoothstep(.0,aa,lateral-halfRoad+.62));
  let bars=line((fract(lateral/1.17)-.5)*1.17,.324,aa);
  let crossing=bars*line(along-halfRoad-1.83,1.29,aa)*(1.-smoothstep(-aa,aa,lateral-halfRoad+1.15));
  let shoulder=smoothstep(-aa,aa,lateral-halfRoad);
  let seams=max(abs(fract(q.x/2.)-.5),abs(fract(q.y/2.)-.5));
  let tile=smoothstep(.446-aa*.16,.494+aa*.22,seams);
  let paving=vec3f(.234,.194,.286)*(.79+grain*.36-.24*tile);
  let tyre=line(abs(lateral-halfRoad*.5)-.83,.23,.32);
  let tarmac=vec3f(.084,.088,.149)*(.65+.74*grain-.167*tyre);
  let paint=vec3f(.945,.912,.83)*max(max(crossing,edging),stop)+vec3f(1.,.62,.16)*median;
  var base=mix(tarmac+paint*(.43+.48*grain),paving,shoulder);

  // Pearl Plaza is a pedestrian space. Porcelain fans, inlaid brass and
  // the floodlit lip of the shaft replace the streets through its centre.
  let offset=local-vec2f(0.,pit.x);
  let plaza=select(0.,1.-smoothstep(-.26,.26,max(abs(offset.x)-55.,abs(offset.y)-pit.y)),grid.z>0.);
  let lamp=d-vec2f(8.77,8.77);
  let pools=exp(-.041*dot(lamp,lamp));
  let window=exp(-.23*abs(lateral-halfRoad-1.9))*smoothstep(7.,13.,along);
  var light=vec3f(.86,.58,.263)*pools+vec3f(.228,.162,.324)*window;
  if(plaza>0.){
    let dist=length(offset*vec2f(1.,.51));
    let sector=atan2(offset.x,offset.y*.51);
    let petals=cos(16.*sector);
    let band=dist+2.3*petals;
    let inlay=line((fract(band/11.)-.5)*11.,.22,aa);
    let rays=line(sin(sector*16.)*dist*.06,.115,aa);
    let china=mix(vec3f(.063,.16,.298),vec3f(.326,.16,.356),.5+.5*cos(sector*8.+.078*dist));
    let brass=vec3f(1.,.592,.193)*(.71*inlay+.173*rays);
    let glaze=china*(.97-.16*tile+.25*grain+.091*petals)+brass;
    base=mix(base,glaze,plaza);
    let lip=length(offset/pit.zw);
    let uplight=vec3f(.985,.42,.18)*exp(-abs(lip-1.09)*5.);
    light=mix(light,uplight+brass*.27,plaza);
  }
  light*=.32+.83*night;

  let n=normalize(vec3f((fine.r-.5)*.064,1.,(fine.g-.5)*.064));
  let view=normalize(eye-p);
  let r=reflect(-view,n);
  let shadow=directLight(p,n,sunMatrix,sunMap);
  let daylight=vec3f(.264,.312,.582)+vec3f(1.05,.84,.623)*max(.0,dot(n,sun))*shadow*(1.-.74*wx.w);
  let irradiance=mix(daylight,vec3f(.264,.297,.565),night);
  let water=wx.z*(.14+.81*smoothstep(.445,.74,coarse.b+.16*grain));
  var sky=textureSampleLevel(env,es,vec3f(-r.x,r.yz),0.).rgb;
  if(planar>.5){
    let uv=vec2f(screen.x,1.-screen.y)+(fine.rg-.5)*.008;
    sky=textureSampleLevel(mirror,ms,uv,0.).rgb*.6+
        textureSampleLevel(mirror,ms,uv+vec2f(0.,.005),0.).rgb*.2+
        textureSampleLevel(mirror,ms,uv-vec2f(0.,.005),0.).rgb*.2;
  }
  let f=fresnel(.063,dot(n,view));
  let surface=base*irradiance*(1.-.32*water)+light*(base+.23);
  let rgb=mix(surface,sky,water*(.109+.69*f));
  return vec4f(mist(rgb,p,eye,sun,wx,night),1.);
}

fn line(x:f32,width:f32,pixel:f32)->f32 {
  return (1.-smoothstep(max(0.,width-pixel),width+pixel,abs(x)))*min(1.,width/pixel);
}
