fn district(p:vec3f,eye:vec3f,normal:vec3f,dye:vec4f,uv:vec2f,sun:vec3f,wx:vec4f,night:f32,
  art:texture_2d<f32>,s:sampler,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,car:vec4f,rival:vec4f,heights:vec2f) -> vec4f {
  let n=normalize(normal);
  let v=normalize(eye-p);
  let nv=clamp(dot(n,v),0.,1.);
  let r=reflect(-v,n);
  let diffuse=dot(n,sun);
  let f=fresnel(.042,nv);
  let c=max(dye.rgb,vec3f(0.));
  let k=dye.w;
  let sunlit=directLight(p,n,sunMatrix,sunMap);
  let nl=clamp(diffuse*.6+.4,0.,1.);
  let golden=1.-smoothstep(.25,.62,sun.y);
  let beam=mix(vec3f(1.04,1.006,1.04),vec3f(1.27,.585,.302),golden);
  let sunny=mix(vec3f(.071,.103,.205),beam,nl*nl*sunlit*(1.-wx.w));
  let moon=mix(vec3f(.014,.022,.093),vec3f(.129,.246,.613),nl*nl*sunlit*(1.-wx.w));
  let lit=mix(sunny,moon,night);
  // The marquee and the hanging mascots project past the actual roof.
  // Keep the arcade open at night even when the surrounding quay goes dark.
  let mall=smoothstep(-8.,-5.,mallMargin(p.xz))*(1.-smoothstep(17.,21.,p.y));
  let height=clamp((p.y+1.8)*.034,0.,1.);
  let baseAmbient=mix(vec3f(.17,.123,.352),vec3f(.234,.296,.583),height)*(1.-night*.723);
  let gradientX=dpdx(uv);
  let gradientY=dpdy(uv);
  let pixel=clamp(length(fwidth(p.xz))*.42,.002,.52);
  var rgb=c*(lit+baseAmbient*(.64+.56*n.y));
  let works = all(p.xz>vec2f(720.,1144.)) && all(p.xz<vec2f(1200.,1528.3)) &&
      p.y>17.7 && p.y<56.2 && !(p.x>1056. && p.x<1192. && p.z>1152. && p.z<1224.);
  let q=p.xz-vec2f(720.,1144.);
  if(k< -13.5) {
    // Moving ribbons of highlights on semi-transparent hot syrup.
    let a=atan2(n.x+.0001,n.z+.0001);
    let scroll=p.y*.91+wx.x*6.54;
    let flow=a*13.+.33*cos(scroll)+.46*sin(scroll*.7+a*6.);
    let line=pow(max(0.,.5+.5*cos(flow)),5.);
    let edge=pow(1.-clamp(dot(n,v),.0,1.),3.);
    let air=pow(max(0.,.5+.5*cos(scroll*1.61+a*11.)),18.)*smoothstep(.26,.8,sin(a*21.+scroll*.21));
    rgb=c*(.52+.19*cos(flow*1.9)+.32*cos(scroll+a)) + sqrt(c)*(.32+.53*edge);
    rgb+=vec3f(.92,.79,.64)*(.64*line+air);
  }else if(k< -12.5) {
    // Amber clerestory panes and dusty, ribbed roof glass.
    let pane = floor(p.xz*.37+p.y*.32);
    let grain = hashCell(floor(p.xz*8.+p.y*7.));
    let soot = .24*hashCell(pane)+.15*grain+.27*hashCell(floor(p.xz*1.4+p.y));
    let run=hashCell(floor(p.xz*15.));
    let station=hashCell(floor(q/24.));
    let transmission=select(.18,.83+run*.17,station>.47 || p.y<51.);
    rgb=mix(c,vec3f(1.,.83,.64),.24)*(.65+1.84*(1.-night))*(1.-soot)*transmission;
  }else if(k< -11.5) {
    rgb=c*(2.81*ballast(q,wx.x)+.026);
  }else if(k< -10.5) {
    // Interference between two wakes across a liquid sugar surface.
    let a=p.x*.72+sin(p.z*1.31-wx.x)+wx.x*.82;
    let b=p.z*.89+sin(p.x*1.29+wx.x*1.12)-wx.x*.92;
    let h=.5*(sin(a)+sin(b));
    let ripple=normalize(vec3f(.21*cos(a),1.,.21*sin(b)));
    let glint=reflect(-v,ripple);
    let edge=pow(1.-clamp(dot(v,ripple),.0,1.),3.);
    rgb=c*(1.1+.6*h)+sqrt(c)*edge*.55;
    rgb+=vec3f(1.,.8,.55)*(.8*smoothstep(.83,.99,h)+pow(max(0.,glint.y),22.));
  }else if(k< -9.5){
    let cell=abs(fract(q/3.)-.5);
    let seam=smoothstep(.481-pixel*.16,.498+pixel*.22,max(cell.x,cell.y));
    let tile=hashCell(floor(q/3.));
    let light=abs(fract(q/24.)-.5)*24.;
    let pool=exp(-.021*dot(light,light));
    let reflection=fract((q+r.xz*(28./max(.16,r.y)))/24.-vec2f(0.,.5))-.5;
    let gloss=exp(-dot(reflection*vec2f(4.,14.),reflection*vec2f(4.,14.)));
    rgb=c*(.32+tile*.09+.24*pool)*(1.-seam*.47);
    rgb+=vec3f(.78,.78,1.)*(.07+f)*(.16+gloss*.52);
    if(!works){
      // Stained concrete in the exposed returns yard. Irregular puddles
      // catch the sky between tyre marks, foil and crushed candy.
      let r0=q*.127+vec2f(.043*sin(q.y*2.),.037*sin(q.x*1.3));
      let id=floor(r0);
      let spillDist=length((fract(r0)-.5)*vec2f(1.1,1.6));
      let speck=hashCell(floor(q*5.));
      let stain=1.-smoothstep(.07,.4,spillDist+.14*speck-.18*hashCell(id));
      let gum=mix(vec3f(.13,.048,.06),vec3f(.047,.093,.08),hashCell(id+2.53));
      let track=abs(abs(fract((q.x+.72*sin(q.y*.17))*.096)-.5)-.105);
      let rubber=1.-smoothstep(.013,.021+pixel*.07,track);
      rgb=mix(rgb*.85+c*lit*.67,gum*(.8+speck)+vec3f(.29,.32,.44)*f,stain*.85)*(1.-rubber*.25);
    }
  }else if(k< -8.5){
    // Trace a ray in shop coordinates. The painted counter is 1.44 m
    // behind the door and the back of the room lies 3.72 m behind it.
    let start=vec2f(0.,2432.);
    let stride=vec2f(512.,384.);
    let uvpx=uv*4096.-start;
    let cell=floor(uvpx/stride);
    let xy=(uvpx-cell*stride-3.)/(stride-6.);
    let right=vec3f(n.z,0.,-n.x);
    let ray=vec2f(-dot(v,right),v.y)/(max(nv,.0001)*vec2f(11.52,3.748));
    let xy1=xy+ray*1.44;
    let xy2=xy+ray*3.72;
    let uvBack=(start+cell*stride+3.+clamp(xy2,vec2f(0.),vec2f(1.))*(stride-6.))/4096.;
    let uvNear=(vec2f(0.,3200.)+cell*stride+3.+clamp(xy1,vec2f(0.),vec2f(1.))*(stride-6.))/4096.;
    let wall=textureSampleGrad(art,s,uvBack,gradientX,gradientY).rgb;
    let counter=textureSampleGrad(art,s,uvNear,gradientX,gradientY);
    let hitEnd=all(abs(xy2-.5)<vec2f(.5));
    let hitFront=all(abs(xy1-.5)<vec2f(.5));
    let roomLight=vec3f(.11,.074,.137)+wall*.174;
    let lamp=pow(max(0.,cos(xy.x*24.9)),22.)*(1.-smoothstep(.04,.28,xy.y));
    let sideWall=roomLight*(.311+.546*(1.-smoothstep(.13,.94,xy.y))+1.326*lamp);
    let interior=mix(select(sideWall,wall,hitEnd),counter.rgb,select(0.,counter.a,hitFront));
    let neon=pow(max(0.,cos(dot(r,right)*32.+r.y*12.1)),19.);
    let glass=vec3f(.183,.192,.43)*(.491+neon*.352+.446*r.y);
    let beam=exp(-abs(xy.y-.015)*17.);
    let rail=smoothstep(.0,.042,xy.y)*(1.-smoothstep(.89,.98,xy.y));
    // Backlit counters and a warm row of downlights behind each pane.
    let display=interior*c*(.58+mall*.984);
    let bulbs=vec3f(1.42,.82,.418)*mall*lamp;
    rgb=mix(display+bulbs,glass,.187+.664*f)+vec3f(.084,.076,.15)*beam;
    rgb=rgb*(.501+.499*rail)+vec3f(.008,.004,.029);
  }else if(k< -7.5){
    let pixels=textureSampleGrad(art,s,uv,gradientX,gradientY).rgb;
    let scan=.955+.045*sin(uv.y*10541.);
    rgb=pixels*c*scan+vec3f(.018,.006,.028);
    rgb+=pixels*(1.-nv)*.225;
  }else if(k< -6.5){
    // Sidewalk grid with two sizes of porcelain tile and the curb reveal.
    let floorUV=p.xz*vec2f(.94,1.376);
    let tile=abs(fract(floorUV)-.5);
    let mortar=smoothstep(.476-pixel,.487+pixel,max(tile.x,tile.y))*(1.-smoothstep(.02,.105,pixel));
    let line=abs(p.xz-vec2f(0.,60.)-120.*round((p.xz-vec2f(0.,60.))/120.));
    let street=min(line.x,line.y);
    let along=max(line.x,line.y);
    let outer=step(street,10.99);
    let shadow=1.-smoothstep(12.,15.85,street);
    rgb=vec3f(.105,.103,.194)*(.72+.38*hashCell(floor(floorUV))-.331*mortar)*(.29+shadow*.78);
    // Tactile tiles run along the shops and form a dimpled pad at each
    // crossing. Fade the tiny relief once a pixel spans a whole stud.
    let path=abs(street-11.82);
    let crossing=along<14.92;
    let band=select(path-.156,max(abs(street-11.63)-.51,abs(along-13.65)-1.16),crossing);
    let u=abs(fract(vec2f(street,along)*12.5)-.5);
    let bump=select(max(u.x,.152),length(u),crossing);
    let emboss=(1.-smoothstep(.149,.387,bump))*(1.-smoothstep(.022,.063,pixel));
    let yellow=vec3f(.623,.33,.043)*(.72+.94*emboss-.18*mortar);
    rgb=mix(rgb,yellow,1.-smoothstep(-pixel,pixel,band));
    let dash=fract(along*.232);
    let candy=mix(vec3f(.104,.238,.426),vec3f(.886,.143,.321),step(.5,dash));
    let joints=1.-smoothstep(.477-pixel*.25,.494+pixel*.25,abs(fract(dash*2.)-.5));
    let edge=pow(max(0.,1.-nv),2.);
    let trim=.72+.28*joints+.481*edge;
    rgb=mix(rgb,candy*trim+sqrt(candy)*.346*edge,outer);
    let rim=exp(-abs(street-10.674)*41.);
    rgb+=(.114+wx.z*.643)*vec3f(.367,.451,.733)*(rim+edge*.27);
    // Pool the light below the streetlamps and attenuate it beneath
    // the paired tree planters. Both are set out at the block spacing.
    let lamp=vec2f(street-11.303,abs(abs(along-35.055)-12.245));
    let planter=max(abs(vec2f(street-11.81,abs(along-30.555)-12.245))-vec2f(.549,1.056),vec2f(0.));
    rgb+=vec3f(.156,.266,.329)*exp(-.19*dot(lamp,lamp));
    rgb*=1.-.787*exp(-6.4*dot(planter,planter));
    rgb+=vec3f(.031,.723,.82)*.264*exp(-3.1*length(planter));
    rgb+=vec3f(.13,.079,.184)*exp(-abs(street-15.13)*1.824)*(.58+wx.z*.56);
  }else if(k<-.5){
    let jelly=mix(c*c,c,smoothstep(-.7,.87,diffuse)*.48+.31);
    let rim=pow(1.-nv,2.);
    let skyDay=mix(vec3f(.118,.033,.371),vec3f(.93,.487,.825),smoothstep(.0,.54,r.y));
    let sky=mix(skyDay,mix(vec3f(.063,.018,.215),vec3f(.044,.132,.341),max(0.,r.y)),night);
    let stripe=pow(max(0.,dot(r,sun)),72.);
    let caustic=exp(-abs(r.y-.14)*19.)*.154;
    let back=clamp(dot(v,-sun)+.05,0.,1.)*max(0.,-diffuse);
    rgb=jelly*(lit+baseAmbient*.64)+c*back*.28;
    rgb+=sqrt(c)*rim*.317*(.56+back)+sky*f*.563+caustic*sqrt(c)+stripe*mix(vec3f(2.3,1.3,.68),vec3f(.336,.473,.811),night);
    if(k> -1.5 || k< -2.5) {
      let style=i32(-k+.5);
      let cells=select(vec2f(.49,.317),vec2f(.65,.304),style==3);
      let window=uv*cells;
      let cell=abs(fract(window)-.5);
      let inset=select(.416,.25,style==4);
      let hull=smoothstep(0.,.037,min(inset-cell.x,.313-cell.y));
      let seed=hashCell(floor(window)+floor(c.rg*147.));
      let strip=hashCell(vec2f(floor(window.y),floor(c.b*944.)));
      let tint=mix(vec3f(.394,.683,1.33),vec3f(1.42,.727,.291),step(.682,seed));
      let inner=step(.545,seed+strip*.152)*tint*seed*seed;
      let blind=smoothstep(.18,.23,cell.y)*.51;
      let rail=smoothstep(.45,.48,cell.y);
      let louvers=step(.82,fract(window.y*7.))*seed*.244;
      let offices=inner*(1.-blind-louvers)*(.623+night*.569);
      let glass=mix(c*.057,sky*.233,1.-nv);
      let ripple=pow(max(0.,sin(r.x*127.+p.y*.27)),8.)*.077;
      rgb*=.568+.422*height;
      rgb=mix(rgb,rgb*.428+offices+glass*(.69+ripple),hull*step(abs(n.y),.61));
      rgb+=rail*c*.143+rim*c*.224;
      if(style==3){rgb+=c*step(.88,strip)*rail*1.34;}
      rgb+=c*pow(max(0.,sin(r.y*43.+.71)),48.)*.26;
    } else {
      rgb+=c*.12+rim*sqrt(c)*.303;
      rgb+=vec3f(1.44,.876,1.12)*pow(max(0.,dot(r,normalize(vec3f(-.52,.79,.31)))),48.);
    }
  } else if(k>19.5) {
    let index=round(k)-20.;
    let junction=round((p.xz-vec2f(0.,60.))/120.);
    let time=fract((wx.x+5.*hashCell(junction))/26.+floor(index/3.)*.5);
    let phase=step(.381,time)+step(.471,time);
    let on=abs(phase-(index-3.*floor(index/3.)))<.1;
    rgb=c*select(.079,5.83,on)+vec3f(.115,.121,.28)*f;
  } else if(k>.01) {
    rgb+=c*k;
  }
  if(mall>0. && k> -6.5){
    let fill=mallLamps(p.xz)*(.31+.19*n.y);
    rgb+=mall*c*fill;
  }
  if(works && k> -10.5){
    // Project the same angled shaft and mullions onto the floor, cargo
    // and moving trucks. Only a failed lamp's own pool loses power.
    let proj=q-(56.-p.y)*vec2f(.52,.25);
    let lattice=abs(fract(proj/24.)-.5)*24.;
    let pane=(1.-smoothstep(3.9,5.4,lattice.x))*(1.-smoothstep(8.8,10.6,lattice.y));
    let crossbar=min(lattice.x,abs(fract(lattice.y/3.36+.5)-.5)*3.36);
    let litBay=smoothstep(.38,.55,hashCell(floor(proj/24.)));
    let light=litBay*pane*(.25+.75*smoothstep(.09,.41+pixel,crossbar))*max(.03,n.y*.73+.26);
    let bulb=abs(fract((q+vec2f(0.,12.))/24.)-.5)*24.;
    let pool=exp(-dot(bulb*vec2f(.084,.15),bulb*vec2f(.084,.15)));
    let glow=vec3f(.28,.74,1.18)*(.037+.51*pool*ballast(q,wx.x))+
      vec3f(1.99,.97,.36)*light*(1.-night*.82);
    let weight=select(select(.4,.62,k< -1.),.82,k>0.);
    rgb=rgb*weight+glow*(c+vec3f(.07));
    let depth=length(p-eye);
    rgb=mix(rgb,vec3f(.066,.058,.11),.42*smoothstep(18.,172.,depth));
  }
  let foot=mix(.47+.53*smoothstep(-.22,2.7,p.y),.8+.047*smoothstep(.1,1.5,p.y),mall);
  // Shop windows and streetlamps illuminate the two offshore districts.
  // The unlit stretches of the old quay still depend on the headlamps.
  let retail=smoothstep(540.,560.,abs(p.z))*(1.-smoothstep(453.,589.,abs(p.x)))*
      (1.-smoothstep(9.,34.,p.y));
  let shutdown=night*unlitZone(p)*(1.-mall)*(1.-retail);
  rgb+=retail*c*vec3f(.153,.103,.142)*night;
  // Keep reflected light in the domain of the headlamp response.
  // One bad sample here is picked up by several wet-road filter taps.
  rgb=max(vec3f(0.),rgb*(1.-shutdown*.838));
  if(p.x>720.&&p.x<1200.&&p.z>1144.&&p.z<1529.&&p.y>17.7&&p.y<24.){
    let base=vec3f(0.,18.08,0.);
    rgb+=(headlights(p-base,n,car)+headlights(p-base,n,rival))*(.66+sqrt(rgb));
    rgb*=1.-max(chassisShade(p,car,heights.x),chassisShade(p,rival,heights.y));
  }else{
    rgb+=(headlights(p,n,car)+headlights(p,n,rival))*(.396+sqrt(rgb))*(1.+night*.643+shutdown*.73);
  }
  rgb*=foot*mix(vec3f(.756,.827,.944),vec3f(1.09,1.028,.975),mix(sunlit,.82,mall));
  return vec4f(mist(rgb,p,eye,sun,wx,night),1.);
}

fn chassisShade(p:vec3f,car:vec4f,y:f32)->f32{
  let delta=p.xz-car.xy;
  let yaw=vec2f(sin(car.z),-cos(car.z));
  let coord=vec2f(dot(delta,yaw),dot(delta,vec2f(-yaw.y,yaw.x)));
  let gap=abs(p.y-y);
  let edge=length(max(abs(coord)-vec2f(1.74,.71),vec2f(0.)));
  return .92*exp(-2.74*edge*edge/(1.+gap))/(1.+gap*gap*.46);
}

fn ballast(q:vec2f,time:f32)->f32{
  let seed=hashCell(floor((q+vec2f(0.,12.))/24.));
  let tick=fract(time*.081+seed)*12.35;
  let off=(tick<.078 || (tick>.17 && tick<.27)) && seed<.31;
  return select(1.,.073,off);
}
