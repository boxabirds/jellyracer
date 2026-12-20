// Same fill function as the contact patches in game/puddles.ts. A low
// spot floods first. The irregular rim always stays inside its own tile.
fn surfaceWater(delta:vec2f, size:f32, hollow:f32, wet:f32) -> vec2f {
  let radius=size*clamp((wet-.35)*1.65,0.,1.);
  let rim=1.+.44*clamp(.6+(.46-hollow)*3.8,0.,1.);
  let lake=smoothstep(0.,.54,1.-rim*dot(delta,delta)/max(radius*radius,.00001))*step(.001,radius);
  let shallow=smoothstep(.75,.844,hollow+.258*wet)*.84*step(.35,wet);
  return vec2f(wet*(.035+.965*max(lake,shallow)),lake);
}
