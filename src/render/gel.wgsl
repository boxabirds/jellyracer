fn confection(p:vec3f,eye:vec3f,local:vec3f,normal:vec3f,vn:vec3f,dye:vec4f,
  sun:vec3f,wx:vec4f,night:f32,drive:vec4f,ice:f32,tagGlow:f32,env:texture_cube<f32>,es:sampler,
  sticker:texture_2d<f32>,ss:sampler,uv:vec2f,behind:texture_2d<f32>,bs:sampler,exitMap:texture_2d<f32>,xs:sampler,
  viewMatrix:mat4x4f,modelMatrix:mat4x4f,sunMatrix:mat4x4f,sunMap:texture_2d<f32>,water:vec4f,syrup:vec4f) -> vec4f {
  // Transport the smooth Sculta normal with the deformed triangle. This
  // moves highlights with compression instead of sliding over a rigid shape.
  let rest=normalize((modelMatrix*vec4f(cross(dpdx(local),dpdy(local)),0.)).xyz);
  let current=normalize(cross(dpdx(p),dpdy(p)));
  let axis=cross(rest,current);
  let smoothNormal=normalize(normal+cross(axis,normal)+cross(axis,cross(axis,normal))/max(.29,1.+dot(rest,current)));
  var n=smoothNormal;
  var sparkle=0.;
  let size=length(fwidth(local));
  if(water.x>.015 && size<.058 && n.y>-.51){
    let facing=(transpose(modelMatrix)*vec4f(n,0.)).xyz;
    let side=abs(facing.x)>abs(facing.z);
    let top=facing.y>.58;
    let flow=select(-wx.x*.064,water.z*.005,top);
    let coord=select(select(local.xy,local.zy,side),local.xz,top);
    let drop=rainBead(coord,wx.x,flow,water.y);
    let surface=select(select(vec3f(drop.xy,0.),vec3f(0.,drop.yx),side),vec3f(drop.x,0.,drop.y),top);
    let height=water.x*(1.-smoothstep(.018,.058,size));
    let gradient=(modelMatrix*vec4f(surface,0.)).xyz;
    n=normalize(n+height*.437*(gradient-dot(gradient,n)*n));
    sparkle=height*drop.z;
  }
  // Map the same clinging caps and trails to the curved Sculta shell.
  // The top drains towards the sills and stays attached when the body
  // squashes. Remote drivers already send their remaining coating.
  var jam=0.;
  if(syrup.w>0.){
    let down=length(local.xz*vec2f(.207,.118))+.239-.351*local.y;
    let q=vec2f(.3*local.x+.122*local.z,down);
    let h=syrupThickness(q,water.w,syrup.w,dot(syrup.rgb,vec3f(3.92,16.3,34.1)));
    let u=dpdx(p);
    let w=dpdy(p);
    let gradient=u*dpdx(h)/max(.000001,dot(u,u))+w*dpdy(h)/max(.000001,dot(w,w));
    let visible=smoothstep(0.,.13,syrup.w)*smoothstep(-.38,.16,smoothNormal.y);
    n=normalize(n-1.36*visible*(gradient-n*dot(n,gradient)));
    jam=visible*smoothstep(.0003,.017,h);
  }
  let v=normalize(eye-p);
  let cosI=clamp(dot(n,v),0.,1.);
  let r=reflect(-v,n);
  let k=i32(dye.w+.5);
  let l=local;
  let center=select(.72,.4,k==2);
  let estimate=mix(.13,1.,cosI)*select(center,.29,k>=12);
  let ior=1.362;
  let f=fresnel(.024,cosI);
  let base=dye.rgb;
  let hue=sqrt(base);
  let refracted=refract(-v,n,1./ior);
  let dim=vec2f(textureDimensions(behind));
  let proj=vec2f(-dim.y/dim.x,1.);
  let dist=max(1.,length(p-eye));
  let exit=textureSampleLevel(exitMap,xs,uv,0.);
  let span=exit.w-dist;
  // The planar reflection camera shares the refractive material but sees
  // the belly. Only the main camera has captured exit depth.
  let measured=span>.009 && span<5.5 && eye.y>0. && length(exit.xyz)>.82;
  let path=span/max(.52,dot(refracted,-v));
  let thickness=select(estimate,mix(estimate,clamp(path,.039,2.81),.773),measured);
  let internal=(viewMatrix*vec4f(refracted,0.)).xyz;
  let normalVS=normalize(vn+(viewMatrix*vec4f(n-normal,0.)).xyz);
  let bend=normalVS.xy*proj*(1.-1./ior)*(1.78*thickness/(dist+thickness));
  let next=textureSampleLevel(exitMap,xs,uv+bend,0.);
  let paired=measured && next.w>dist && abs(next.w-exit.w)<.41 && length(next.xyz)>.75;
  let outNormal=normalize(next.xyz+vec3f(.0001));
  let face=select(outNormal,-outNormal,dot(outNormal,internal)>0.);
  let outRay=refract(internal,face,ior);
  let internalReflection=paired && dot(outRay,outRay)<.01;
  let turn=(outRay.xy-internal.xy)*proj;
  let spread=select(0.,.093*min(thickness*1.88,1.),paired && !internalReflection);
  let ray=uv+bend-turn*spread;
  let middle=textureSampleLevel(behind,bs,ray,0.).rgb;
  let red=textureSampleLevel(behind,bs,ray+bend*.053,0.).r;
  let blue=textureSampleLevel(behind,bs,ray-bend*.053,0.).b;
  let trans=min(vec3f(3.),vec3f(red,middle.g,blue));
  let low=textureSampleLevel(env,es,vec3f(-refracted.x,refracted.yz),0.).rgb;
  let reflection=textureSampleLevel(env,es,vec3f(-r.x,r.yz),0.).rgb;
  let rim=pow(1.-cosI,1.85);
  // Beer-Lambert transmission, with a second traversal for internal reflection.
  let density=-log(mix(base,vec3f(1.),.047))*.864;
  let attenuation=exp(-density*(.324+thickness*select(1.162,1.644,internalReflection)));
  let sunlit=directLight(p,n,sunMatrix,sunMap);
  let incident=max(0.,dot(n,sun))*sunlit;
  let back=clamp(dot(v,-sun),0.,1.)*(1.-wx.w*.76)*(.27+.73*sunlit);
  let sunspot=pow(max(0.,dot(r,sun)),190.);
  let stray=pow(max(0.,dot(r,sun)),21.);
  let key=mix(vec3f(.925,.812,1.),vec3f(.473,.757,1.31),night);
  var light=key*(.235+.19*n.y+incident*.665)+mix(vec3f(.52,.177,.14),vec3f(.217,.479,.94),night)*back;
  let indoor=mallFill(p);
  if(indoor>0.) {
    light+=indoor*mallLamps(p.xz)*(.36+.28*n.y);
  }
  let concave=smoothstep(.43,.98,-n.y);
  let edge=exp(-abs(cosI-.27)*9.);
  let film=exp(-pow(abs(r.y-.51)*32.,2.))*smoothstep(.14,.79,abs(r.x));
  let lamp=exp(-pow(abs(r.y-.161)*21.,2.))*smoothstep(.46,.93,abs(r.x));
  let spot=smoothstep(.946,.992,dot(r,normalize(vec3f(-.52,.91,.46))));
  let card=film*.52+lamp*.327+spot*.84+sunspot*3.;
  let medium=mix(low,trans,.887);
  let through=attenuation*medium;
  // Light collected by the bottom lip, scattered back through the gel.
  let gather=base*(concave*.96+edge*.674+back*(.07+.61*(1.-cosI)));
  let side=sin(7.5*l.y+3.2*n.y+.32*sin(l.z*8.));
  let scatter=1.-exp(-thickness*2.);
  let body=base*light*(.138+.441*scatter)+gather+base*base*(.091+.051*side);
  var result=through*.955+body+sqrt(attenuation)*(.234*rim+.022*back);
  let candyLine=exp(-pow(11.*abs(n.y+.46),2.));
  result+=candyLine*base*.21;
  if(k==2) {
    result=through*.717+body*.14+vec3f(.02,.007,.08);
  }
  if(k==13){result*=.38;}
  let cs=cos(drive.w);
  let sn=sin(drive.w);
  let localRay=vec3f(refracted.x*cs+refracted.z*sn,refracted.y,-refracted.x*sn+refracted.z*cs);
  let foam=air(l,localRay,min(select(.416,.157,k>=12),thickness));
  result=result*(1.-foam.y*.54)+foam.x*(.38+.65*hue);
  if(k==1) {
    let label=vec2f(.5-l.z*sign(l.x)*.225,.53+(l.y-.542)*.648);
    let vinyl=textureSampleLevel(sticker,ss,clamp(label,vec2f(0.),vec2f(1.)),0.);
    let door=smoothstep(.864,.984,abs(l.x))*(1.-smoothstep(.815,.936,l.y));
    result=mix(result,vinyl.rgb*(.63+.37*n.y),vinyl.a*door*.82);
  }
  let glaze=syrup.rgb*(.46+.61*light+.19*n.y)+sqrt(syrup.rgb)*(.11+.67*rim);
  result=mix(result,glaze,.92*jam);
  let coat=reflection*(.053+f*.848)+mix(vec3f(1.19,1.061,1.184),vec3f(.668,1.196,1.927),night)*card;
  result+=coat+vec3f(1.,.77,.72)*stray*.123+rim*vec3f(.158,.096,.149);
  result+=vec3f(.839,1.07,1.56)*sparkle;
  result*=mix(.51,1.,smoothstep(.0,.39,p.y));
  // Backlight the translucent edges without flattening the jelly highlights.
  if (tagGlow>0.) {
    let edge=1.-abs(dot(normalize(eye-p),n));
    result+=vec3f(3.9,1.32,.045)*tagGlow*(.063+.94*edge*edge);
  }
  if (ice > 0.) { result=crystallise(result,local,n,eye-p,ice); }
  return vec4f(mist(result,p,eye,sun,wx,night),1.);
}

// Droplets held by surface tension grow, slide, and clear. Gravity drives
// the side streaks. Airflow advection on the roof uses integrated travel.
fn rainBead(coord:vec2f,t:f32,flow:f32,speed:f32)->vec3f {
  let grid=coord*vec2f(13.52,11.36);
  let lane=hashCell(vec2f(floor(grid.x),.397));
  let q=grid-vec2f(0.,flow*(.167+lane*lane*6.7)+lane*1.21);
  let id=floor(q);
  let k=hashCell(id);
  let age=fract(k*5.2+t*(.229+.47*lane));
  let life=smoothstep(.0,.09,age)*(1.-smoothstep(.75,.99,age));
  let radius=.087+.136*k*k;
  let uv=(fract(q)-.5+(vec2f(hashCell(id+.37),hashCell(id+2.1))-.5)*.503)/radius;
  let slope=uv*vec2f(1.,1./(1.+.011*min(51.,abs(speed))*lane));
  let round=dot(slope,slope);
  let profile=(1.-smoothstep(.53,1.,round))*life;
  let glint=1.-smoothstep(.14,.613,length(slope-vec2f(-.232,.3)));
  return vec3f(slope*profile,(.138+.633*glint)*profile);
}

// Intersect the refracted ray with sparse, seeded spheres. Their curved
// menisci focus a crescent opposite each tiny internal highlight.
fn air(origin:vec3f,direction:vec3f,depth:f32) -> vec2f {
  var shine=0.;
  var shade=0.;
  let hor=normalize(cross(direction,vec3f(0.,1.,.001)));
  let up=cross(hor,direction);
  let spacing=.148;
  for(var i=0;i<7;i++) {
    let cell=floor((origin+direction*(depth*(f32(i)+.45)/7.))/spacing);
    let key=cell.xy+cell.z*vec2f(53.,71.);
    let h=hashCell(key+.161);
    let r=.005+.026*h*h*h;
    let center=spacing*(cell+.17+.66*vec3f(hashCell(key+3.73),hashCell(key+.7),hashCell(key+5.01)));
    let d=center-origin;
    let t=dot(d,direction);
    let normal=vec2f(dot(d,hor),-dot(d,up))/r;
    let d2=dot(normal,normal);
    if(t>.001 && t<depth && d2<1.) {
      let bubbleEdge=1.-smoothstep(.76,1.,d2);
      let highlight=1.-smoothstep(.07,.365,length(normal-vec2f(-.311,.44)));
      let lip=smoothstep(.34,.86,d2);
      let spec=lip*.51+.68*highlight+.4*max(0.,-normal.y);
      shine=max(shine,spec*bubbleEdge*(1.-t/depth*.72));
      shade=max(shade,bubbleEdge);
    }
  }
  return vec2f(shine,shade);
}
