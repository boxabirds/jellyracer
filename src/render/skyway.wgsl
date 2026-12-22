fn skyway(p:vec3f,norm:vec3f,eye:vec3f,coord:vec2f,paint:vec4f,driver:vec4f,others:vec4f,
  wx:vec4f,night:f32,sun:vec3f,probe:texture_cube<f32>,es:sampler,
  grit:texture_2d<f32>,gs:sampler,belts:vec3f,speeds:vec2f,
  station:f32,aim0:vec4f,aim1:vec4f)->vec4f{
  let t=wx.x;
  let x=coord.x;
  let lane=abs(x);
  let m=coord.y;
  let dx=clamp(length(fwidth(coord)),.012,1.66);
  let along=clamp(fwidth(m),.021,2.);
  let n=normalize(norm);
  let eyeRay=normalize(eye-p);
  let ndv=clamp(dot(n,eyeRay),0.,1.);
  let reflected=reflect(-eyeRay,n);
  let distance=length(p-eye);
  let mirror=textureSampleLevel(probe,es,vec3f(-reflected.x,reflected.y,reflected.z),0.).rgb;
  // The station's two routes have different odometers at the same seam.
  let surface=select(coord,p.xz,station>.5);
  let random=textureSample(grit,gs,surface*vec2f(.551,.267));
  let q=vec2f(surface.x,-surface.y);
  let basin=textureSample(grit,gs,q*.0395).b*.74+textureSample(grit,gs,q*.17).b*.26;
  let grain=random.r-.5;
  let shine=max(0.,dot(reflected,sun))*(1.-wx.w*.24);
  let warm=clamp(dot(n,sun)*.74+.26,.0,1.)*(1.-wx.w*.79);
  let a=vec3f(.084,1.344,1.571);
  let b=vec3f(1.874,.045,.451);
  let amber=vec3f(2.116,.564,.061);
  let blend=.5+.5*cos(m*.0141);
  let cool=mix(a,b,smoothstep(.21,.84,blend));
  let pulse=exp(-fract(m*.021-t*1.21)*7.);
  let frame=abs(fract(m*.12+.5)-.5);
  let rib=1.-smoothstep(.006,.03+along*.02,frame);
  let fres=fresnel(.037,ndv);
  if(paint.w>1.5){
    // Glazed panels and illuminated service channels around the tube.
    let r=abs(coord.x);
    let seam=1.-smoothstep(.021,.047+dx,abs(fract(r*.48+.5)-.5));
    let led=1.-smoothstep(.103,.19+dx*.3,abs(r-8.3));
    let led2=1.-smoothstep(.046,.098+dx*.27,abs(r-13.55));
    let lit=smoothstep(.042,.09,frame);
    let below=1.-smoothstep(14.,19.,r);
    let crest=1.-smoothstep(.82,1.09,r);
    var col=vec3f(.028,.024,.074)+paint.rgb*(.106+.061*grain+.077*below);
    col*=1.-.72*max(rib,seam*.54);
    col+=cool*(.072+.13*pulse)*pow(frame*2.,2.);
    col+=mix(cool,vec3f(.98,1.245,1.964),.487)*led*lit*1.21;
    col+=amber*(led2*(.282+2.1*pulse)+.031*max(0.,r-13.5));
    col+=rib*cool*.33+crest*lit*vec3f(.347,.371,.513);
    let vent=max(abs(r-4.8)-.73,abs(frame-.25)*7.-1.13);
    let duct=(1.-smoothstep(-.01,.033+dx,vent))*below;
    let slat=1.-smoothstep(.12,.2+along,abs(fract(m*3.42)-.5));
    col=mix(col,col*.35*slat+vec3f(.012,.017,.036),duct);
    let band=abs(fract(m*.03125)-.5);
    let panel=1.-smoothstep(.068,.078+.11*along,band);
    let strip=(1.-smoothstep(.65,.8+dx,abs(r-11.15)));
    let chevron=1.-smoothstep(.167,.208+dx,abs(fract((m+abs(r-11.15))*.641)-.5));
    col+=strip*panel*chevron*amber*1.43;
    col+=min(mirror,vec3f(1.))*fres*.086;
    return vec4f(mix(col,vec3f(.088,.077,.18),1.-exp(-distance*.0042)),1.);
  }
  // The road stores two lane flags. Only the separate tube mesh above
  // carries RGB. Signed speed and distance must never enter the gel colour.
  let outside=paint.b>.5;
  let yard=max(paint.g,paint.b)>1.5;
  let conveyor=(paint.g>.5 || outside) && !yard;
  let dye=select(vec3f(1.97,.041,.34),vec3f(.007,1.31,.872),outside);
  if(paint.w>.5){
    let ribGlow=1.-smoothstep(.013,.041,frame);
    let trim=select(vec3f(1.,0.,0.),dye*.51,conveyor);
    let base=trim*(.29+.62*warm+.132*n.y);
    let gel=base+sqrt(trim)*(.228+.63*fres)+mirror*(.19+.43*fres);
    let rails=smoothstep(6.25,6.52,lane);
    let ribs=(1.-smoothstep(.04,.077+dx*.028,frame));
    let core=mix(vec3f(.053,.053,.185),gel,.169)+cool*(.039+.312*ribs)+a*.874*exp(-abs(lane-5.464)*5.8);
    let color=mix(core,gel,rails)+vec3f(.91,.292,.145)*pow(shine,47.)+cool*(.021+ribGlow*.428+pulse*.083);
    return vec4f(mist(color,p,eye,sun,wx,night),1.);
  }
  let tunnel=clamp(paint.r,0.,1.);
  let rainLevel=wx.z*(1.-tunnel*.94)*smoothstep(.68,.99,n.y);
  let wet=smoothstep(.1,.71,surfaceWater(vec2f(0.),0.,basin,rainLevel).x);
  let groove=abs(fract((x+.08)/3.6+.5)-.5);
  let dash=1.-smoothstep(.036,.082+dx*.19,abs(lane-3.76));
  let stripe=(1.-smoothstep(.029,.053+along*.012,abs(lane-6.16)))*.91;
  let guard=smoothstep(6.36,6.48,lane);
  let outer=smoothstep(7.91,8.17,lane);
  let bead=1.-smoothstep(.036,.092+dx*.24,abs(lane-7.86));
  let arrowD=abs(fract((m+abs(x)*.77)/14.+.5)-.5)*14.;
  let arrow=(1.-smoothstep(.224,.284+along*.48,arrowD))*(1.-smoothstep(1.18,1.49,lane));
  let panel=1.-smoothstep(.011,.025+along*.03,frame);
  let slots=1.-smoothstep(.05,.124+along*.28,abs(fract((m-lane*.44)*.31)-.53));
  let detail=1.-smoothstep(25.,69.,distance);
  let down=1.-smoothstep(0.,1.,n.y);
  let fade=mix(1.,.234,tunnel)*(1.-night*.517);
  let centre=vec3f(.063,.04,.132)*(.81+.32*warm)*fade+vec3f(.009,.012,.03);
  var col=centre*(1.+(grain*.38-.13*panel-.213*smoothstep(.11,.389,groove))*detail);
  let pool=reflect(-eyeRay,normalize(n+vec3f(.066*grain,0.,.066*(random.g-.5))*(1.-.95*wet)));
  let wetSky=textureSampleLevel(probe,es,vec3f(-pool.x,pool.yz),0.).rgb;
  col=col*(1.-.4*wet)+min(vec3f(2.),wetSky)*(.039+fres*(.17+.6*wet)+wet*.139)*mix(1.,.08,tunnel);
  col+=vec3f(1.17,.542,.23)*pow(shine,158.)*(1.-night)*wet;
  let asphalt=col;
  col+=cool*exp(-abs(lane-5.6)*.946)*(.068+wet*.14)*(.54+grain*.6);
  col+=cool*(.038+pulse*.18)*tunnel+vec3f(.213,.143,.197)*tunnel*pow(frame*2.,4.);
  // Glare from the two longitudinal tunnel strips in the wet road.
  let glint=exp(-abs(lane-3.57+.19*grain)*1.56)+.26*exp(-lane*.52);
  col+=glint*mix(cool,vec3f(1.,1.11,2.),.63)*tunnel*(.143+.19*grain)*(.72+.28*cos(m*.76));
  let wall=mix(vec3f(1.255,.217,.049),vec3f(1.246,.038,.166),blend);
  let edgeLight=exp(-abs(lane-7.44)*2.26);
  let inset=exp(-abs(lane-6.762)*9.);
  let cap=wall*(.449+.239*warm+.203*fres+.307*edgeLight)+mirror*.161+amber*slots*.57;
  col=mix(col,cap,guard);
  col+=amber*inset*(.51+.62*pulse)+mix(b,amber,.482)*exp(-abs(lane-6.37)*1.711)*wet*.183;
  col+=outer*(.144+1.12*pulse)*amber+bead*vec3f(1.9,1.767,1.107);
  col+=vec3f(.83,.852,.966)*(stripe+dash*.64*smoothstep(.108,.188,frame))*(1.-down*.31);
  col+=arrow*(.405+pulse*1.88)*mix(a,vec3f(.817,1.271,.17),.36);
  if(yard) {
    let accent=select(vec3f(1.49,.35,.03),vec3f(.017,1.02,.83),outside);
    let warning=step(.5,fract((m+x*.73)*.32));
    col=mix(col,accent*(.23+.87*warning)+mirror*.085,guard*.84);
    col+=accent*(.084*arrow+.38*stripe+.54*edgeLight)*(.6+wet);
  }
  col=mix(col,asphalt,clamp(-paint.r,0.,1.));
  if(conveyor){
    // The UV follows physical metres along each belt, including the
    // longer outer arc. Both share the same starting station.
    let u=m-belts.x;
    let span=select(belts.y,belts.z,outside);
    let speed=select(speeds.x,speeds.y,outside);
    let direction=sign(speed);
    let onBelt=smoothstep(-1.4,0.,u)*(1.-smoothstep(span,span+1.4,u));
    let flow=u-speed*t;
    let tooth=abs(fract((flow+lane*.712*direction)/7.+.5)-.5)*7.;
    let arrows=(1.-smoothstep(.26,.364+along*.8,tooth))*(1.-smoothstep(2.56,2.8,lane));
    let teeth=1.-smoothstep(.056,.129+along*.73,abs(fract(flow/1.25+.5)-.5));
    let glaze=dye*(.151+.039*teeth+.69*arrows)+wetSky*(.127+fres*.44)+mirror*.072;
    let belt=mix(glaze,dye*.81+mirror*.122,guard)+vec3f(.72,.921,1.)*(.55*arrows+stripe+bead);
    col=mix(col,belt,onBelt);
    col+=dye*(.064+.581*guard+.14*arrow)*(1.-onBelt);
  }
  for(var i=0;i<4;i++){
    let pair=select(driver,others,i>=2);
    let loc=select(pair.xy,pair.zw,i==1 || i==3);
    var ahead=m-loc.x+select(0.,10000.,outside);
    var across=abs(loc.y-x);
    if(station>.5){
      let dirs=select(aim0,aim1,i>=2);
      let dir=select(dirs.xy,dirs.zw,i==1 || i==3);
      let delta=p.xz-loc;
      if(dot(delta,delta)>1250. || dot(dir,dir)<.5){ continue; }
      ahead=dot(delta,dir);
      across=abs(dot(delta,vec2f(-dir.y,dir.x)));
    }else if(loc.x<0.){ continue; }
    if(abs(ahead)>34.){ continue; }
    let shadow=length(max(vec2f(across-1.02,abs(ahead)-1.83),vec2f(0.)));
    col*=.12+.88*smoothstep(.04,.746,shadow);
    let lamp=smoothstep(1.6,3.8,ahead)*(1.-smoothstep(4.,32.,ahead));
    let cone=exp(-pow(abs(across-.82)/(1.+abs(ahead)*.149),2.));
    col+=lamp*cone*vec3f(.155,.229,.364)*(.45+.66*night+.784*tunnel);
    col+=vec3f(.762,.015,.043)*exp(-abs(across-.746)*3.81-abs(ahead+2.68)*1.31);
  }
  return vec4f(mist(col,p,eye,sun,wx,night),1.);
}
