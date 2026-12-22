fn boulevard(p:vec3f,eye:vec3f,screen:vec2f,wx:vec4f,sun:vec3f,night:f32,car:vec4f,other:vec4f,
  paint:vec3f,rivalPaint:vec3f,
  third:vec4f,thirdPaint:vec3f,fourth:vec4f,fourthPaint:vec3f,
  mirror:texture_2d<f32>,ms:sampler,noise:texture_2d<f32>,ns:sampler,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,poolMap:texture_2d<f32>) -> vec4f {
  let sunlit=directLight(p,vec3f(0.,1.,0.),sunMatrix,sunMap);
  let view=normalize(eye-p);
  let q=p.xz;
  let d=length(p-eye);
  let block=q-vec2f(0.,60.)-120.*round((q-vec2f(0.,60.))/120.);
  let grid=abs(block);
  let lane=min(grid.x,grid.y);
  let along=max(grid.x,grid.y);
  let dist=select(q.x,q.y,grid.x<grid.y);
  let roadUV=select(block.yx,block,grid.x<grid.y);
  let stripeAA=clamp(fwidth(lane)*.67,.01,.24);
  let paintWidth=clamp(length(fwidth(q))*.391,.017,.76);
  let width=clamp(fwidth(roadUV)*.55,vec2f(.002),vec2f(.52));
  let track=textureSample(noise,ns,q*.17);
  let aggregate=textureSample(noise,ns,q*.487);
  let patches=textureSample(noise,ns,q*.0395);
  let wear=textureSample(noise,ns,roadUV*vec2f(.62,.005));
  // Wave slopes displace the same planar radiance as the wet boulevard.
  // The near field ripples travel diagonally against the harbour swell.
  let margin=mallMargin(q);
  let indoor=margin>0.;
  if(!indoor && any(abs(q)>waterfront())){
    let w=textureSampleLevel(noise,ns,q*.051+wx.x*vec2f(.011,-.005),2.).b;
    let shift=textureSampleLevel(noise,ns,q*.172+wx.x*vec2f(-.015,.022),1.).rg-.5;
    let wave=vec2f(sin(dot(q,vec2f(.83,.18))+wx.x*.731+w*4.), cos(dot(q,vec2f(.39,.752))-wx.x*.962+w*3.));
    let slope=wave*.046+shift*.347;
    let n=normalize(vec3f(slope.x,1.,slope.y));
    let uvw=vec2f(screen.x,1.-screen.y)+slope*vec2f(.073,.241);
    let scene=textureSampleLevel(mirror,ms,uvw,0.).rgb*.52+
      textureSampleLevel(mirror,ms,uvw+vec2f(0.,.013),0.).rgb*.24+
      textureSampleLevel(mirror,ms,uvw-vec2f(0.,.013),0.).rgb*.24;
    let base=vec3f(.014,.051,.148)*(.47+w)+vec3f(.02,.83,.9)*pow(max(0.,w),12.);
    let glint=pow(max(dot(n,normalize(view+sun)),0.),427.)*mix(vec3f(12.,4.73,1.91),vec3f(.64,1.22,2.31),night)*(1.-wx.w);
    let waterColor=mix(base,scene,.294+.64*fresnel(.021,dot(n,view)))+glint;
    return vec4f(mist(waterColor,p,eye,sun,wx,night),1.);
  }
  let coarseness=aggregate.a+track.a-1.;
  let pool=textureLoad(poolMap,clamp(vec2i(floor(q*.125))+vec2i(64),vec2i(0),vec2i(127)),0);
  let delta=q-pool.xy;
  let hollow=patches.b*.74+track.b*.26;
  let fill=surfaceWater(delta,pool.z,hollow,wx.z);
  let water=fill.x;
  let lake=fill.y;
  let glass=smoothstep(.1,.71,water);
  let groove=abs(fract(lane/3.32+.5)-.5);
  let trails=smoothstep(.145,.233,groove)*(1.-smoothstep(.23,.32,groove));
  var asphalt=mix(vec3f(.044,.045,.082),vec3f(.007,.009,.021),.51*wx.z+.49*glass);
  asphalt*=1.+coarseness*.62+(patches.b-.5)*.66+(wear.b-.5)*.21-.14*trails;
  let curb=(1.-smoothstep(.045,.06+stripeAA,abs(lane-10.01)));
  let mid=(1.-smoothstep(.036,.055+stripeAA,abs(lane-.148)));
  let period=abs(fract(dist*.12-.754)-.5);
  let dash=(1.-smoothstep(.052,.065+stripeAA,abs(abs(lane-4.998)-1.67)))*smoothstep(.254-width.y*.12,.254+width.y*.12,period);
  let stop=1.-smoothstep(.139,.154+stripeAA,abs(along-16.9));
  let zebra=smoothstep(.23-width.x,.23+width.x,abs(fract(lane*.987-.23)-.5));
  let cross=zebra*smoothstep(11.89-width.y,11.89+width.y,along)*(1.-smoothstep(15.62-width.y,15.62+width.y,along))*step(lane,9.2);
  let line=max(max(max(curb,dash)*smoothstep(16.9,17.16,along),stop),cross)*step(lane,10.3);
  let flecks=clamp(.84+coarseness*.64-.21*trails,0.,1.);
  var diffuse=asphalt+line*vec3f(.34,.395,.483)*flecks+vec3f(.68,.34,.048)*mid*step(17.,along)*flecks;
  diffuse*=.58+.42*smoothstep(0.,1.9,10.61-lane);
  diffuse*=mix(vec3f(.56,.617,.84),vec3f(1.12,.936,.87),sunlit);
  diffuse*=mix(vec3f(1.),vec3f(.46,.61,.78),night);
  let lamp=vec2f(lane-9.31,abs(abs(along-29.96)-12.27));
  diffuse+=vec3f(.089,.12,.163)*exp(-.059*dot(lamp,lamp))*(1.+coarseness*.51);
  // Keep the utility ironwork in metres, tied to the street grid even on
  // the harbour roads. Only shade the detail inside its projected footprint.
  var iron=0.;
  var stud=vec3f(0.);
  if(d<64. && along>17. && lane<10.6){
    let near=1.-smoothstep(30.,64.,d);
    let aa=clamp(paintWidth*.83,.007,.09);
    let hardware=streetIron(roadUV,aa);
    iron=hardware.y*near;
    diffuse=mix(diffuse,vec3f(.079,.089,.147)*hardware.x*(1.+.42*coarseness)*(.76+sunlit*.41),iron);
    let bead=vec2f(min(lane,abs(lane-9.765)),8.333*abs(fract(dist*.12-.257+.5)-.5));
    let cap=1.-smoothstep(-aa,aa,max(bead.x-.059,bead.y-.083));
    let beam=select(vec3f(.204,.627,.98),vec3f(1.33,.643,.069),lane<1.);
    stud=beam*near*(.765*cap+.23*exp(-7.3*length(bead)));
  }
  let area=pad(q);
  if(area.w>0.){
    // Painted drift circles, tyre wear and opposing lead-in hashes.
    let r=length(area.xy);
    let t=atan2(area.x,area.y)*.159154943;
    let zone=smoothstep(area.z,area.z+2.,r);
    let guide=1.-smoothstep(.12,.132+paintWidth,abs(r-26.6));
    let arcs=step(.363,fract(t*36.))*guide;
    let rims=min(abs(r-17.6),abs(r-35.6));
    let border=1.-smoothstep(.073,.084+paintWidth,rims);
    let dash=step(.417,fract(t*73.))*step(area.z+.35,r)*step(r,area.z+1.22);
    let tyre=abs(fract((r+sin(t*12.57)*1.48)*.277)-.5);
    let slide=step(19.,r)*step(r,34.)*(1.-smoothstep(.06,.105,tyre));
    let c=select(vec3f(.833,.094,.252),vec3f(.857,.316,.052),area.w>1.5);
    let hue=select(c,vec3f(.036,.774,.798),area.w>3.5);
    diffuse=asphalt*(.73+zone*.631)*(1.-.347*slide);
    diffuse+=(border*hue+arcs*vec3f(.477,.51,.625)+dash*vec3f(.922,.747,.29))*flecks;
    diffuse+=hue*.146*exp(-abs(r-area.z));
  }
  let micro=(track.rg-.5)*.69+(aggregate.rg-.5)*.59;
  var ripple=vec2f(0.);
  if(wx.y>.01){
    let tile=floor(q*2.4);
    let seed=hashCell(tile);
    let age=fract(wx.x*2.3+seed*15.23);
    let ring=fract(q*2.4)-.5+(vec2f(seed,fract(seed*15.))-.5)*.38;
    ripple=ring*sin(106.*(length(ring)-age*.42))*max(0.,1.-abs(length(ring)-age*.42)*15.)*(1.-age)*wx.y*(.03+glass*2.11);
  }
  if(pool.w>.001 && water>.08) {
    let centre=select(fract(q*.125)*8.-4.,delta,lake>.02);
    let r=length(centre);
    let phase=r*18.7-wx.x*26.;
    ripple+=centre/max(.1,r)*(sin(phase)+.48*cos(1.73*phase+.34*wx.x))*pool.w*water*.113;
  }
  let variation=(micro*.131+(.5-patches.rg)*.073)*(1.-glass*.974)+.091*ripple;
  let offset=variation*min(1.,6./max(1.,d));
  let uv=vec2f(screen.x,1.-screen.y)+offset;
  let blur=vec2f(.0029,.018)*(.091+1.-glass)*clamp(20./d,.14,1.);
  var reflected=textureSampleLevel(mirror,ms,uv,0.).rgb*.36;
  reflected+=textureSampleLevel(mirror,ms,uv+blur,0.).rgb*.22;
  reflected+=textureSampleLevel(mirror,ms,uv-blur,0.).rgb*.22;
  reflected+=textureSampleLevel(mirror,ms,uv+blur*2.51,0.).rgb*.1;
  reflected+=textureSampleLevel(mirror,ms,uv-blur*2.51,0.).rgb*.1;
  let normal=normalize(vec3f(variation.x,1.,variation.y));
  let fres=fresnel(.028,dot(normal,view));
  let dampness=mix(.026+wx.z*(.047+.12*hollow),.992,glass);
  let specular=min(.976,(fres*dampness+glass*(.079+.067*water))*(1.-line*.36)*select(1.,.83,area.w>0.)*(1.-.75*iron));
  var color=mix(diffuse,reflected,specular)+stud;
  let dim=night*unlitZone(p);
  color*=1.-dim*.804;
  color+=vec3f(.154,.09,.047)*dim*exp(-.044*dot(lamp,lamp))*smoothstep(24.,35.,along);
  let h=normalize(view+sun);
  color+=mix(vec3f(2.9,1.036,.25),vec3f(.28,.566,1.48),night)*pow(max(0.,dot(normal,h)),133.+166.*glass)*dampness*(1.-wx.w)*sunlit;
  // Polished indoor terrazzo. Keep the car shadows, paint spill and actual
  // reflection pass, but replace the road markings, water and asphalt.
  if(indoor && lane<15.){
    let tile=q*.68;
    let seam=abs(fract(tile)-.5);
    let mortar=smoothstep(.477-paintWidth*.44,.495,max(seam.x,seam.y));
    let checker=fract((floor(tile.x)+floor(tile.y))*.5)*2.;
    let pattern=mix(checker,.5,smoothstep(.12,.6,paintWidth));
    let inlay=abs(lane-8.43);
    let edge=1.-smoothstep(.44,.46+stripeAA,inlay);
    let gold=1.-smoothstep(.044,.06+stripeAA,abs(inlay-.61));
    let stone=mix(vec3f(.142,.1,.214),vec3f(.399,.334,.449),pattern);
    let base=mix(stone,vec3f(.087,.02,.148),edge)*(1.-.45*mortar)*(.97+coarseness*.16);
    let uvTile=vec2f(screen.x,1.-screen.y)+micro*.0027;
    let tiles=textureSampleLevel(mirror,ms,uvTile,0.).rgb*.6+
          .2*(textureSampleLevel(mirror,ms,uvTile+vec2f(0.,.0038),0.).rgb+
              textureSampleLevel(mirror,ms,uvTile-vec2f(0.,.0038),0.).rgb);
    let poolLight=mallLamps(q);
    color=mix(base*poolLight,tiles,.128+.407*fresnel(.046,view.y))+gold*vec3f(1.16,.613,.228);
  }
  // Shade every contact footprint, including during a side-by-side bump.
  // Under the lights the dry polished floor reflects a softer headlamp
  // beam. Keep paint spill and brake lights distinct at the threshold.
  let sheltered=smoothstep(-3.,4.,margin);
  let beam=1.-.72*sheltered;
  let a=carPool(q,car,paint,night,beam);
  let b=carPool(q,other,rivalPaint,night,beam);
  let intensity=.63+.28*glass*(1.-sheltered)+.19*night+.22*coarseness;
  color=color*(a.a*b.a)+(a.rgb*b.a+b.rgb*a.a)*intensity;
  if(third.x<9000.){
    let c=carPool(q,third,thirdPaint,night,beam);
    color=color*c.a+c.rgb*a.a*b.a*intensity;
    if(fourth.x<9000.){
      let d=carPool(q,fourth,fourthPaint,night,beam);
      color=color*d.a+d.rgb*a.a*b.a*c.a*intensity;
    }
  }
  return vec4f(mist(color,p,eye,sun,wx,night),1.);
}

// Return relief and coverage for slotted kerb drains and cast lids. The
// little pudding face is embossed between the two rings of the casting.
fn streetIron(uv:vec2f,aa:f32)->vec2f {
  let lane=abs(uv.x);
  if(lane>9.91){
    let grate=vec2f(abs(lane-10.292),abs(fract((uv.y+1.5)/14.+.5)-.5)*14.);
    let lip=max(grate.x-.201,grate.y-.464);
    if(lip<aa){
      let vent=max(grate.x-.149,grate.y-.387);
      let slot=abs(fract(grate.y*10.5+.5)-.5)/10.5;
      let opening=1.-smoothstep(-aa,aa,max(slot-.028,vent));
      let rim=1.-smoothstep(.005,.017+aa,abs(lip+.029));
      return vec2f(.661+.97*rim-.62*opening,1.-smoothstep(-aa,aa,lip));
    }
  }
  if(abs(lane-4.77)<.63){
    let local=vec2f(uv.x-sign(uv.x)*4.77,uv.y-select(28.,-34.,uv.x<0.));
    let r=length(local);
    if(r<.57){
      let ring=1.-smoothstep(.004,.015+aa,min(abs(r-.412),abs(r-.296)));
      let groove=1.-smoothstep(.009,.024+aa,abs(r-.459));
      let oct=abs(local);
      let socket=length(vec2f(max(oct.x,oct.y)-.359,min(oct.x,oct.y)));
      let bolt=1.-smoothstep(.019,.032+aa,socket);
      let knurl=abs(fract(12.*(oct.x+oct.y))-.5);
      let tread=smoothstep(.126,.36,knurl)*smoothstep(.274,.34,r);
      let jelly=length(vec2f(max(0.,oct.x-.047),max(0.,abs(local.y-.054)-.048)))-.157;
      let base=length(vec2f(max(0.,oct.x-.162),local.y-.12))-.062;
      let eyes=length(vec2f(oct.x-.082,.73*local.y));
      let face=(1.-smoothstep(-aa,aa,min(jelly,base)))*smoothstep(.017,.032+aa,eyes);
      return vec2f(.54+.954*ring-.53*groove-.37*bolt+.43*tread+.994*face,1.-smoothstep(.482-aa,.482+aa,r));
    }
  }
  return vec2f(0.);
}
fn carPool(point:vec2f,pose:vec4f,hue:vec3f,night:f32,beam:f32) -> vec4f {
  let c=cos(pose.z);
  let s=sin(pose.z);
  let u=point-pose.xy;
  let l=vec2f(abs(dot(u,vec2f(c,s))),dot(u,vec2f(-s,c)));
  let d=length(max(abs(l)-vec2f(.89,1.925),vec2f(0.)));
  let contact=length(max(vec2f(0.),abs(abs(l)-vec2f(.946,1.339))-vec2f(.116,.086)));
  let footprint=smoothstep(.02,.314,contact);
  let ao=(.059+.941*smoothstep(.005,.368,d))*(.764+.236*smoothstep(0.,1.45,d))*(.119+.881*footprint);
  let led=hue*exp(-abs(l.x-.875)*3.4)*smoothstep(2.19,1.45,abs(l.y));
  let rear=vec3f(.97,.008,.061)*exp(-abs(l.x-.702)*3.95)*exp(-abs(l.y-2.639)*2.17)*smoothstep(1.57,2.49,l.y);
  let reach=16.+night*24.;
  let span=max(0.,-l.y-1.91);
  let lampRange=smoothstep(1.9,3.88,-l.y)*smoothstep(-reach,-4.,l.y);
  let head=vec3f(.212,.359,.51)*lampRange
    *exp(-pow(abs(l.x-.747)/(1.12+abs(l.y)*.173),2.))*(1.+night*.463)/(1.+night*.0019*span*span);
  return vec4f(rear*(.31+pose.w*.62)+led*.163*footprint+head*beam,ao);
}
