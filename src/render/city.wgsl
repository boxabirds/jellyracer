fn district(p:vec3f,eye:vec3f,normal:vec3f,dye:vec4f,uv:vec2f,sun:vec3f,wx:vec4f,night:f32,
  art:texture_2d<f32>,s:sampler,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,car:vec4f,rival:vec4f) -> vec4f {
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
  if(k< -9.5){
    // Glazed tiles on the factory floor. Expansion joints and task
    // lights align with the 24 metre roof bays, well below the racers.
    let q=p.xz-vec2f(720.,1144.);
    let cell=abs(fract(q/3.)-.5);
    let seam=smoothstep(.455-pixel*.21,.484+pixel*.24,max(cell.x,cell.y));
    let light=abs(fract(q/24.)-.5)*24.;
    let row=min(light.x,light.y);
    let pool=exp(-.017*dot(light,light));
    let tile=hashCell(floor(q/3.));
    let strip=1.-smoothstep(.16,.32+pixel,row);
    rgb=c*(.26+tile*.33+.98*pool)*(1.-seam*.54);
    rgb+=vec3f(.78,.32,.11)*strip*.45+vec3f(.126,.166,.391)*pow(1.-nv,3.);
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
  rgb+=(headlights(p,n,car)+headlights(p,n,rival))*(.396+sqrt(rgb))*(1.+night*.643+shutdown*.73);
  rgb*=foot*mix(vec3f(.756,.827,.944),vec3f(1.09,1.028,.975),mix(sunlit,.82,mall));
  return vec4f(mist(rgb,p,eye,sun,wx,night),1.);
}
