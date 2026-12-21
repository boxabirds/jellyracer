fn country(p:vec3f,norm:vec3f,eye:vec3f,coord:vec2f,paint:vec4f,driver:vec4f,others:vec4f,
  wx:vec4f,night:f32,sun:vec3f,probe:texture_cube<f32>,es:sampler,
  grit:texture_2d<f32>,gs:sampler,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,
  snow:texture_2d<f32>,ss:sampler) -> vec4f {
  let n=normalize(norm);
  let view=normalize(eye-p);
  let sunlit=directLight(p,n,sunMatrix,sunMap);
  let direct=max(dot(n,sun),0.)*sunlit*(1.-wx.w*.88);
  let golden=1.-smoothstep(.25,.62,sun.y);
  let sunset=mix(vec3f(1.03,1.,1.11),vec3f(1.56,.789,.412),golden);
  let light=mix(vec3f(.26,.29,.49)+sunset*direct*1.2,vec3f(.041,.046,.16)+vec3f(.1,.22,.41)*direct,night);
  let lane=abs(coord.x);
  let m=coord.y;
  let px=clamp(fwidth(coord.x),.009,.6);
  let py=clamp(fwidth(m),.01,2.);
  let detail=1.-smoothstep(32.,126.,length(eye-p));
  let grain=textureSample(grit,gs,coord*vec2f(.6,.32));
  let dimensions=textureDimensions(snow);
  let sampleUV=vec2f(.5+coord.x/18.,(.5+m*.5)/f32(dimensions.y));
  let depth=textureSampleLevel(snow,ss,sampleUV,0.).r;
  let scuff=textureSample(grit,gs,coord*vec2f(.36,.24));
  let powder=smoothstep(.08,.82,depth+(grain.g-.5)*.31*detail+(scuff.r-.5)*.22);
  let q=vec2f(coord.x,-m);
  let basin=textureSample(grit,gs,q*.0395).b*.74+textureSample(grit,gs,q*.17).b*.26;
  let damp=surfaceWater(vec2f(0.),0.,basin,wx.z).x;
  let wet=smoothstep(.1,.74,damp);
  let gritColor=(grain.r-.5)*detail;
  let ripple=vec3f(gritColor,0.,(grain.g-.5)*detail)*mix(.168,.018,wet);
  let reflected=reflect(-view,normalize(n+ripple));
  let mirror=textureSampleLevel(probe,es,vec3f(-reflected.x,reflected.yz),0.).rgb;
  let fres=fresnel(.038,max(0.,dot(n,view)));
  let shine=pow(max(0.,dot(reflected,sun)),mix(56.,228.,wet))*sunlit*(1.-wx.w*.91);
  let border=smoothstep(6.16-px,6.18+px,lane);
  let roadbed=vec3f(.093,.087,.118)*(1.+.43*gritColor);
  let grooves=smoothstep(.26,.51,abs(abs(lane-3.08)-.86));
  var color=roadbed*(.78+.22*grooves);
  let line=1.-smoothstep(.07,.07+px,abs(lane-5.88));
  let seam=1.-smoothstep(.059,.059+px,abs(lane-.125));
  let dash=1.-smoothstep(1.53-py*.61,1.64+py*.61,abs(fract(m*.112)-.5)*8.93);
  let bridge=1.-smoothstep(610.,674.,abs(p.x)+60.);
  color=mix(color,vec3f(.884,.91,.907),line*.9);
  color=mix(color,vec3f(.984,.724,.198),seam*mix(dash,1.,bridge));
  let paintRed=step(.5,fract(m*.186));
  let curb=mix(vec3f(.936,.82,.724),vec3f(.814,.071,.201),paintRed);
  let verge=mix(vec3f(.209,.383,.09),vec3f(.14,.152,.227),bridge)*(.83+gritColor*.64);
  let lip=mix(curb,verge,smoothstep(6.83-px,6.85+px,lane));
  color=mix(color,lip,border);
  color*=light*(1.-.35*wet)*(.99-.44*smoothstep(7.44,8.48,lane));
  color+=min(vec3f(2.4),mirror)*(.018+fres*(.09+.62*wet)+.128*wet)*(1.-.74*border);
  color+=mix(sunset,vec3f(.098,.167,.37),night)*shine*(.126+wet*1.72);
  let catsEye=1.-smoothstep(.03,.09+py,abs(fract(m/14.+.5)-.5)*14.);
  color+=catsEye*vec3f(1.,.48,.11)*(1.-smoothstep(.042,.09+px,abs(lane-5.55)));
  let packed=mix(vec3f(.38,.57,.84),vec3f(.88,.936,1.1),depth);
  let frost=packed*(light+vec3f(.072,.096,.22))*(1.+gritColor*.45+(scuff.g-.5)*.18);
  color=mix(color,frost+max(0.,grain.b-.88)*detail*direct,powder);
  if(paint.w>.5){
    let trim=vec3f(.064,.157,.162)*light+min(mirror,vec3f(1.))*(.108+.29*fres);
    return vec4f(mist(trim,p,eye,sun,wx,night),1.);
  }
  for(var i=0;i<4;i++){
    let pair=select(driver,others,i>=2);
    let loc=select(pair.xy,pair.zw,i==1 || i==3);
    let across=abs(loc.y-coord.x);
    let ahead=m-loc.x;
    if(loc.x<0. || abs(ahead)>39.){continue;}
    let shadow=length(max(vec2f(across-1.,abs(ahead)-1.76),vec2f(0.)));
    color*=.17+.83*smoothstep(.03,.91,shadow);
    let lamp=smoothstep(1.4,4.2,ahead)*(1.-smoothstep(8.,39.,ahead));
    let cone=exp(-pow(abs(across-.84)/(1.+abs(ahead)*.146),2.));
    color+=lamp*cone*vec3f(.218,.287,.444)*(.17+night*.98+.2*wx.y);
    color+=vec3f(.732,.012,.048)*exp(-abs(across-.742)*3.96-abs(ahead+2.72)*1.35);
  }
  return vec4f(mist(color,p,eye,sun,wx,night),1.);
}
