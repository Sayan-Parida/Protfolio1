import { clamp, noise, program, uniforms } from '../gl.js';

const guardVertex = `#version 300 es
in vec3 aPosition,aNormal;
in vec2 aCloth;
uniform vec3 uRoot,uCenter,uRight,uUp,uForward;
uniform vec2 uSize,uHead,uTorso,uFraming;
uniform float uBody,uBreath,uLean,uZoom,uLens,uShadow,uMaskShift;
out vec3 vPoint,vNormal;
out vec2 vMask;
out float vCrease;
flat out float vMaterial;
vec2 rotate(vec2 p,float a) {
  float c=cos(a),s=sin(a);
  return vec2(c*p.x+s*p.y,c*p.y-s*p.x);
}
vec3 shadowSpace(vec3 p) {
  return vec3(dot(p,vec3(.866,0.,.5))/11.,
    dot(p,vec3(.313,.78,-.541))/17.+.12,
    dot(p,vec3(.39,-.625,-.675))/22.);
}
void main() {
  vec3 p=aPosition,n=aNormal;
  vMaterial=mod(aCloth.x,10.);
  vCrease=aCloth.y;
  float maskY=(aPosition.y-1.651)/.116;
  vMask=vec2((aPosition.x-uMaskShift)/max(.075,.111+.016*maskY),maskY);
  if (aCloth.x>=10.) {
    p-=vec3(0.,1.545,0.);
    p.xz=rotate(p.xz,uHead.x); n.xz=rotate(n.xz,uHead.x);
    p.zy=rotate(p.zy,uHead.y); n.zy=rotate(n.zy,uHead.y);
    p+=vec3(0.,1.545,0.);
  }
  float rig=smoothstep(.95,1.48,p.y);
  p.y-=1.12;
  p.xz=rotate(p.xz,uTorso.x*rig); n.xz=rotate(n.xz,uTorso.x*rig);
  p.zy=rotate(p.zy,uTorso.y*rig); n.zy=rotate(n.zy,uTorso.y*rig);
  p.y+=1.12;
  p.z+=uBreath*smoothstep(.94,1.5,p.y);
  p.x+=uLean*smoothstep(.35,1.5,p.y);
  p.xz=rotate(p.xz,uBody);
  n.xz=rotate(n.xz,uBody);
  vPoint=p+uRoot;
  vNormal=n;
  vec3 view=vPoint-uCenter;
  float depth=dot(view,uForward);
  float lens=clamp(1.+depth*uLens,.73,1.32);
  vec3 target=vec3(vec2(dot(view,uRight)*uSize.y/uSize.x,dot(view,uUp))*uZoom/lens+uFraming,depth*.024);
  gl_Position=vec4(mix(target,shadowSpace(vPoint),uShadow),1.);
}`;

const guardFragment = lighting => `#version 300 es
precision highp float;
in vec3 vPoint,vNormal;
in vec2 vMask;
in float vCrease;
flat in float vMaterial;
uniform highp sampler2DShadow uDepth;
uniform highp sampler2D uLayerDepth;
uniform vec3 uRoot,uRoomLight,uSpotLight;
uniform vec2 uSize;
uniform float uShadow,uMobile,uSpot,uPresence,uLow,uMark,uLayered;
out vec4 color;
${noise}
${lighting}
float lineDistance(vec2 p,vec2 a,vec2 b) {
  vec2 edge=b-a;
  return length(p-a-edge*clamp(dot(p-a,edge)/dot(edge,edge),0.,1.));
}
void main() {
  if (uShadow>.5) { color=vec4(1.); return; }
  if (uLayered>.5 && gl_FragCoord.z>texelFetch(uLayerDepth,ivec2(gl_FragCoord.xy),0).r) discard;
  vec3 n=normalize(vNormal);
  vec3 key=mix(stairKey,normalize(uSpotLight-vPoint),uSpot*.72);
  float direct=max(0.,dot(n,key));
  float lit=(direct>0. && vMaterial<4.5) ? stairVisibility(uDepth,vPoint,n) : 1.;
  float height=vPoint.y-uRoot.y;
  vec2 textileUV=vPoint.xy*96.+vPoint.zz*57.;
  float weave=grain(floor(textileUV))*(1.-smoothstep(.26,.91,max(fwidth(textileUV.x),fwidth(textileUV.y))));
  float bounce=max(0.,dot(n,normalize(vec3(.71,.42,-.56))));
  float loftFill=bounce*smoothstep(.83,1.55,height)*.135;
  float light=.22+.68*direct*mix(lit,1.,uSpot*.4)+loftFill+max(n.y,0.)*.09;
  light*=mix(1.,smoothstep(.62,1.62,height)*.82+.17,uSpot);
  vec3 pigment=vec3(.6196,.098,.2431);
  vec3 base=pigment*light*max(.20,vCrease+weave*.125);
  if(vMaterial>.5 && vMaterial<1.5) base=vec3(.112)*light*vCrease;
  if(vMaterial>1.5 && vMaterial<2.5) {
    float distanceToMark=abs(length(vMask)-.53);
    if(uMark>.5 && uMark<1.5){
      vec2 top=vec2(0.,.60), left=vec2(-.52,-.30), right=vec2(.52,-.30);
      distanceToMark=min(lineDistance(vMask,left,right),
        min(lineDistance(vMask,top,left),lineDistance(vMask,top,right)));
    }
    if(uMark>1.5) distanceToMark=abs(max(abs(vMask.x),abs(vMask.y))-.41);
    float filterWidth=max(fwidth(distanceToMark)*.67,.013);
    float coverage=1.-smoothstep(.043-filterWidth,.043+filterWidth,distanceToMark);
    base=mix(vec3(.023+.040*direct*lit+loftFill*.105),vec3(.91,.902,.88)*(.78+.20*direct),coverage);
  }
  if(vMaterial>3.5 && vMaterial<4.5) base=pigment*light*vCrease*.51;
  if(vMaterial>4.5){
    vec3 toLight=uRoomLight-vPoint;
    float keyLight=max(0.,dot(n,normalize(toLight)));
    float reflected=max(0.,dot(n,normalize(vec3(-.62,.28,.73))));
    float edgeLight=max(0.,dot(n,normalize(vec3(.72,.58,-.38))))*smoothstep(.13,.92,height);
    float falloff=1./(1.+dot(toLight,toLight)*.24);
    float fabric=(.032+.139*keyLight*falloff+.071*reflected+.049*edgeLight)*vCrease;
    if(vMaterial<5.5) base=vec3(fabric*(1.+weave*.13));
    else if(vMaterial<6.5) base=vec3(fabric*.80+.015);
    else if(vMaterial<7.5) base=vec3((.026+.34*keyLight*falloff+.076*reflected+.035*edgeLight)*vCrease);
    else if(vMaterial<8.5) base=vec3(.009+fabric*.67);
    else base=vec3(.011+.027*keyLight);
  }
  vec2 frame=gl_FragCoord.xy/uSize;
  float mobileMask=smoothstep(.02,.15,frame.y)*(1.-smoothstep(.89,.99,frame.y));
  float desktopMask=smoothstep(.29,.44,frame.x)*smoothstep(.045,.18,frame.y);
  color=vec4(base,mix(desktopMask,mobileMask,uMobile)*uPresence);
}`;

const add3 = (a,b) => a.map((v,i) => v+b[i]);
const sub3 = (a,b) => a.map((v,i) => v-b[i]);
const cross3 = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
const dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit3 = p => {
  const length=Math.hypot(...p) || 1;
  return p.map(value => value/length);
};
const tau = Math.PI*2;
const centeredFold = (x, width) => Math.exp(-(x*x)/(width*width));

function makeGuard(pose) {
  const mesh=[];
  const indices=[];
  const coat=pose===3;
  const feet=[];
  function surface(sample, rows, sides, material, reverse=false) {
    const start=mesh.length/8;
    for (let y=0;y<=rows;y++) for (let x=0;x<=sides;x++) {
      const u=x/sides,v=y/rows;
      const [p,tone] = sample(u,v);
      const dv=sub3(sample(u,Math.min(1,v+.001))[0],sample(u,Math.max(0,v-.001))[0]);
      const du=sub3(sample(u+.001,v)[0],sample(u-.001,v)[0]);
      const n=unit3(reverse ? cross3(du,dv) : cross3(dv,du));
      mesh.push(...p,...n,material,tone);
    }
    for (let y=0;y<rows;y++) for(let x=0;x<sides;x++){
      const a=start+y*(sides+1)+x,b=a+sides+1;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  function rings(values,v) {
    const idx=Math.min(values.length-2,Math.floor(v*(values.length-1)));
    const t=v*(values.length-1)-idx;
    return values[idx].map((b,i) => {
      const a=values[Math.max(0,idx-1)][i],c=values[idx+1][i],d=values[Math.min(idx+2,values.length-1)][i];
      return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
    });
  }
  function loft(values, material, {rows=26,sides=30,fold=0,phase=0,openHem=0}={}) {
    surface((u,v) => {
      const [x,y,z,sx,sz]=rings(values,v);
      const gap=openHem*(1-v)**3;
      const a=tau*u+(openHem ? Math.PI*.5+gap*(1-2*u) : 0);
      const bent=Math.sin(a*5+phase+v*.7)*.31+Math.sin(a*7-v*5+phase)*.13;
      const wrinkle=Math.sin(v*31+a*2.5+phase)*centeredFold(v-.20,.16)
        +Math.sin(v*29-a*2+phase)*centeredFold(v-.64,.12)*.48;
      const delta=fold*(bent+wrinkle*.40);
      return [[x+Math.cos(a)*(sx+delta),y,z+Math.sin(a)*(sz+delta)],1+bent*.13+wrinkle*.064];
    },rows,sides,material);
  }
  function tube(values, material, {rows=22,sides=16,fold=0,phase=0}={}) {
    surface((u,v) => {
      const [x,y,z,a,b]=rings(values,v);
      const axis=unit3(sub3(rings(values,Math.min(1,v+.002)).slice(0,3),rings(values,Math.max(0,v-.002)).slice(0,3)));
      const side=unit3(cross3(axis,[1,0,0]));
      const up=cross3(side,axis);
      const theta=tau*u;
      const wrinkle=Math.sin(theta*3+v*8+phase)*.24+Math.sin(v*28+theta*2+phase)*centeredFold(v-.56,.25)*.72;
      const delta=fold*wrinkle;
      return [add3([x,y,z],side.map((value,i)=>value*Math.cos(theta)*(a+delta)+up[i]*Math.sin(theta)*(b+delta))),1+wrinkle*.17];
    },rows,sides,material);
  }
  function cord(points, radius, material) {
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(Math.hypot(...sub3(a,b))<.0001) continue;
      const axis=unit3(sub3(b,a));
      const e=unit3(cross3(axis,Math.abs(axis[0])>.92?[0,1,0]:[1,0,0]));
      const f=cross3(axis,e);
      surface((u,v) => {
        const s=Math.sin(u*tau),c=Math.cos(u*tau);
        return [a.map((x,j)=>x+(b[j]-x)*v+radius*(c*e[j]+s*f[j])),.95];
      },1,7,material,true);
    }
  }
  const hipShift=pose===1 ? .055:0;
  const legSpread=[.101,.125,.130,.113][pose];
  const stances=[[-.019,.031],[-.069,.115],[-.024,.034],[-.030,.038]][pose];
  for(const side of [-1,1]){
    const x=legSpread*side,stance=stances[side===1 ? 1 : 0];
    feet.push([x,stance+.043]);
    loft([[x,0,stance+.043,.071,.118],[x,.011,stance+.044,.075,.124],
      [x,.024,stance+.047,.073,.121]],coat ? 9 : 1,{rows:5,sides:26});
    loft([[x,.021,stance+.046,.072,.120],[x,.044,stance+.057,.073,.117],
      [x,.079,stance+.038,.071,.105],[x,.111,stance-.003,.066,.089],
      [x,.184,stance-.023,.055,.065]],coat ? 8 : 1,{rows:15,sides:26,fold:.003});
    loft([[x,.122,stance-.019,.064,.078],[x,.177,stance-.013,.077,.086],
      [x,.248,stance-.010,.076,.080],[x-side*.007,.407,stance-.014,.085,.083],
      [x-side*.006,.530,stance+.003,.086,.095],
      [x+hipShift*.50,.685,-.019,.106,.107],[side*.091+hipShift,.864,-.026,.121,.111],
      [side*.074+hipShift,.971,-.027,.115,.105]],coat ? 5 : 0,{fold:.015,phase:side*1.7});
  }
  const body=[[hipShift,.81,-.023,.172,.110],[hipShift,.91,-.019,.193,.130],
    [hipShift,1.017,-.032,.178,.112],[hipShift,1.13,-.027,.170,.111],
    [hipShift,1.27,-.019,.186,.131],[hipShift,1.382,-.025,.211,.132],
      [hipShift,1.455,-.033,.193,.108],[hipShift,1.500,-.029,.113,.081],
      [hipShift,1.527,-.024,.084,.072]];
  if(coat){
    loft([[0,.235,-.050,.244,.154],[0,.29,-.043,.251,.161],[0,.48,-.046,.230,.147],
      [0,.69,-.039,.206,.138],[0,.84,-.032,.198,.132],...body.slice(1)],5,{rows:58,sides:46,fold:.014,phase:1.3,openHem:.37});
    for(const side of [-1,1]){
      cord([[side*.065,1.497,.065],[side*.094,1.446,.083],[side*.086,1.392,.112],
        [side*.052,1.287,.124],[side*.023,1.14,.088]],.006,6);
      cord([[side*.027,1.13,.090],[side*.026,.916,.120],[side*.03,.72,.110],
        [side*.04,.51,.104],[side*.052,.32,.118]],.0035,6);
    }
  } else {
    loft(body,0,{rows:38,sides:38,fold:.015,phase:.7+pose});
    loft([[hipShift,.977,-.025,.187,.122],[hipShift,.993,-.027,.188,.122],
      [hipShift,1.013,-.029,.183,.118]],1,{rows:6,sides:40,fold:.002});
  }
  const chestZip=[[hipShift,1.496,.054],[hipShift,1.44,.085],[hipShift,1.36,.114],
    [hipShift,1.26,.113],[hipShift,1.16,.090],[hipShift,1.06,.082],[hipShift,.985,.095]];
  if(!coat) {
    cord(chestZip,.0039,4);
    cord([[hipShift,1.491,.059],[hipShift,1.461,.086]],.004,1);
  }
  for(const side of [-1,1]){
    const shoulder=[hipShift+side*.131,1.435+(pose===1 ? .014*side : 0),-.032,.065,.074];
    const arm=pose===0
      ? [shoulder,[side*.229,1.350,-.024,.078,.084],[side*.244,1.205,-.061,.073,.073],
        [side*.232,1.079,-.127,.063,.066],[side*.179,1.045,-.161,.054,.052],[side*.097,1.028,-.149,.041,.042]]
      : pose===1&&side===-1
      ? [shoulder,[-.207,1.355,-.007,.083,.089],[-.247,1.221,.036,.074,.073],
        [-.285,1.094,.056,.063,.064],[-.287,1.029,.066,.052,.051],[-.254,1.015,.109,.041,.043]]
      : coat
      ? [shoulder,[side*.216,1.360,-.022,.073,.078],[side*.240,1.228,-.019,.066,.068],
        [side*.237,1.080,-.004,.059,.059],[side*.226,.954,.018,.046,.048],[side*.220,.901,.026,.039,.040]]
      : [shoulder,[hipShift+side*.230,1.357,-.023,.083,.085],[hipShift+side*.263,1.224,-.024,.072,.076],
        [hipShift+side*.259,1.088,.005,.063,.067],[hipShift+side*.235,.959,.025,.050,.054],[hipShift+side*.222,.918,.031,.040,.043]];
    tube(arm,coat ? 5 : 0,{fold:coat ? .009 : .010,phase:side});
    const grip=arm.at(-1),before=arm.at(-2);
    const axis=unit3(sub3(grip.slice(0,3),before.slice(0,3)));
    const palm = (d,width,depth) => [...grip.slice(0,3).map((value,i)=>value+axis[i]*d),width,depth];
    tube([palm(-.009,.043,.039),palm(.015,.043,.037),palm(.052,.042,.028),
      palm(.079,.036,.024),palm(.095,.021,.018),palm(.103,.003,.004)],coat ? 8 : 1,{rows:13,sides:18});
    const thumb=unit3(cross3(axis,[0,0,1])).map(value=>value*side);
    const thumbRoot=palm(.027,0,0).slice(0,3);
    tube([[...thumbRoot,.020,.019],[...thumbRoot.map((value,i)=>value+thumb[i]*.034+axis[i]*.009),.017,.015],
      [...thumbRoot.map((value,i)=>value+thumb[i]*.043+axis[i]*.027),.004,.005]],
    coat ? 8 : 1,{rows:8,sides:12});
    if(!coat) cord([[hipShift+side*.172,1.315,.061],[hipShift+side*.145,1.230,.077],[hipShift+side*.126,1.211,.095]],.003,4);
  }
  const cx=hipShift;
  loft([[cx,1.466,-.026,.082,.077],[cx,1.51,-.028,.109,.087],[cx,1.553,-.024,.131,.104],
    [cx,1.655,-.027,.138,.134],[cx,1.730,-.029,.128,.121],[cx,1.785,-.034,.101,.095],
    [cx,1.829,-.041,.048,.057],[cx,coat ? 1.865 : 1.843,-.046,.002,.002]],coat ? 15 : 10,{rows:38,sides:46,fold:.007,phase:.41});
  if(coat){
    function facet(a,b,c,material=17,tone=1){
      let normal=unit3(cross3(sub3(b,a),sub3(c,a)));
      if(normal[2]<0) normal=normal.map(v=>-v);
      for(const point of [a,b,c]){
        indices.push(mesh.length/8);
        mesh.push(...point,...normal,material,tone);
      }
    }
    for(const side of [-1,1]){
      const top=[side*.055,1.760,.103],temple=[side*.115,1.704,.088];
      const cheek=[side*.105,1.636,.090],jaw=[side*.065,1.570,.106];
      const forehead=[0,1.752,.148],bridge=[0,1.683,.177],nose=[0,1.626,.178],chin=[0,1.548,.124];
      const brow=[side*.072,1.702,.143],socket=[side*.065,1.676,.138];
      const cheekbone=[side*.069,1.639,.149],mouth=[side*.038,1.600,.153];
      facet(top,temple,brow); facet(top,brow,forehead,17,1.14);
      facet(forehead,brow,bridge,17,1.05); facet(temple,cheek,brow,17,.72);
      facet(brow,socket,bridge,19); facet(cheek,socket,brow,17,.77);
      facet(cheek,cheekbone,socket,17,.93); facet(socket,cheekbone,bridge,17,.71);
      facet(bridge,cheekbone,nose,17,1.20); facet(cheek,jaw,cheekbone,17,.70);
      facet(nose,cheekbone,mouth,17,.88); facet(cheekbone,jaw,mouth,17,.95);
      facet(nose,mouth,chin,17,.74); facet(mouth,jaw,chin,17,.83);
      cord([forehead,top,temple,cheek,jaw,chin],.0045,16);
    }
  } else {
    // The shell is a shaped mask in front of the hood, with a stitched fabric binding.
    function face(u,r,bias=0){
      const a=u*tau;
      const y=Math.sin(a)*r;
      return [cx+Math.cos(a)*r*(.111+.016*y),1.651+.116*y,.096+.056*(1-r*r)+.002*y+bias];
    }
    surface((u,v)=>[face(u,.0003+v*.9997),1],20,52,12);
    const binding=Array.from({length:53},(_,i)=>face(i/52,1.012,-.0009));
    cord(binding,.0082,14);
    cord([[cx,1.833,-.073],[cx,1.799,-.118],[cx,1.738,-.143],
      [cx,1.653,-.160],[cx,1.560,-.129]],.0024,14);
  }
  return { vertices:new Float32Array(mesh), indices:new Uint16Array(indices), feet };
}

const guardPresence = (level, floor) => {
  const range=clamp((.98-Math.abs(level-floor))/.49,0,1);
  return range*range*(3-2*range);
};

function guardFraming(camera, root) {
  const {uCenter,uForward,uRight,uUp,uSize,uZoom,uLens,uFraming}=camera;
  const view=sub3(root,uCenter);
  const head=[view[0],view[1]+1.73,view[2]];
  const headLens=clamp(1.+dot3(head,uForward)*uLens,.73,1.32);
  const footLens=clamp(1.+dot3(view,uForward)*uLens,.73,1.32);
  const headY=dot3(head,uUp)*uZoom/headLens+uFraming[1];
  const headX=dot3(head,uRight)*uSize[1]/uSize[0]*uZoom/headLens+uFraming[0];
  const footY=dot3(view,uUp)*uZoom/footLens+uFraming[1];
  const edge=clamp(Math.min((.97-headY)/.19,(footY+.99)/.14,(1.-Math.abs(headX))/.14),0,1);
  return edge*edge*(3-2*edge);
}

export function createGuards(gl, placements, lighting) {
  const shader=program(gl,guardVertex,guardFragment(lighting));
  gl.useProgram(shader);
  gl.uniform1i(gl.getUniformLocation(shader,'uLayerDepth'),2);
  const models=placements.map((place,index) => {
    const {vertices,indices,feet}=makeGuard(index);
    const array=gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for(const [name,size,offset] of [['aPosition',3,0],['aNormal',3,12],['aCloth',2,24]]) {
      const location=gl.getAttribLocation(shader,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,size,gl.FLOAT,false,32,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    const sin=Math.sin(place.yaw),cos=Math.cos(place.yaw);
    const contacts=feet.map(([x,z])=>[place.root[0]+x*cos+z*sin,place.root[2]+z*cos-x*sin]);
    return { ...place, array, count:indices.length, contacts, head:[0,0], torso:[0,0], attention:0 };
  });
  let phase=0;
  let cursor=null;
  function aim(model,camera){
    const {uCenter,uForward,uRight,uUp,uSize,uZoom,uLens,uFraming}=camera;
    const sin=Math.sin(model.yaw),cos=Math.cos(model.yaw);
    let direction=[-uForward[0],.08,-uForward[2]];
    if(cursor){
      const shift=model.floor===1 ? .055 : 0;
      const eye=sub3(add3(model.root,[shift*cos,1.66,-shift*sin]),uCenter);
      const aspect=uSize[0]/uSize[1];
      const reach=.78*Math.max(1,aspect)/uZoom;
      const lens=clamp(1.+(dot3(eye,uForward)-reach)*uLens,.73,1.32);
      const x=(cursor[0]*2-1-uFraming[0])*aspect*lens/uZoom-dot3(eye,uRight);
      const y=(1-cursor[1]*2-uFraming[1])*lens/uZoom-dot3(eye,uUp);
      direction=uRight.map((v,i)=>v*x+uUp[i]*y-uForward[i]*reach);
      // Keep pitch legible from the elevated camera: the virtual gaze plane sits closer to eye height.
      direction[1]+=uForward[1]*reach*.67;
    }
    const localX=direction[0]*cos-direction[2]*sin;
    const localZ=direction[0]*sin+direction[2]*cos;
    const length=Math.hypot(...direction);
    const yaw=Math.atan2(localX,Math.max(localZ,length*.22));
    const pitch=-Math.atan2(direction[1],Math.hypot(localX,localZ));
    return [1.02*Math.tanh(yaw/.91),.63*Math.tanh(pitch/.53)];
  }
  return {
    point(x,y){ cursor=x===null ? null : [x,y]; },
    groundContact(level){
      const model=models[Math.round(level)];
      if(!model) return {uFootMix:0};
      return {uFootMix:guardPresence(level,model.floor),uFootLevel:model.root[1],
        uFootAxis:[Math.sin(model.yaw),Math.cos(model.yaw)],uFootLeft:model.contacts[0],uFootRight:model.contacts[1]};
    },
    update({dt,motion,camera}){
      phase+=motion ? dt : 0;
      const headFollow=1-Math.exp(-dt*27);
      const torsoFollow=1-Math.exp(-dt*10);
      for (const model of models) {
        const target=motion ? aim(model,camera) : [0,0];
        for(let axis=0;axis<2;axis++){
          model.head[axis]=motion ? model.head[axis]+(target[axis]-model.head[axis])*headFollow : 0;
          const weight=axis===0 ? (model.floor===1 ? .075 : .14) : .12;
          model.torso[axis]=motion ? model.torso[axis]+(target[axis]*weight-model.torso[axis])*torsoFollow : 0;
        }
        const attention=model.floor===1 ? Math.max(0,1-Math.abs(camera.uLevel-model.floor)*1.35) : 0;
        model.attention=motion ? model.attention+(attention-model.attention)*Math.min(dt*2,1) : 0;
      }
    },
    drawShadows(){
      gl.useProgram(shader);
      uniforms(gl,shader,{uShadow:1,uSize:[1,1]});
      for(const model of models){
        gl.bindVertexArray(model.array);
        uniforms(gl,shader,{uRoot:model.root,uBody:model.yaw,uLean:model.floor===1 ? -.022 : 0});
        gl.drawElements(gl.TRIANGLES,model.count,gl.UNSIGNED_SHORT,0);
      }
    },
    draw(camera,motion,layered){
      gl.useProgram(shader);
      uniforms(gl,shader,{...camera,uShadow:0,uLayered:Number(layered)});
      for(const [i,model] of models.entries()){
        const presence=guardPresence(camera.uLevel,model.floor)*guardFraming(camera,model.root);
        if(presence<.004) continue;
        gl.bindVertexArray(model.array);
        const breathing=motion ? Math.sin(phase*1.60+i*2.7) : 0;
        uniforms(gl,shader,{uRoot:model.root,uBody:model.yaw,uSpot:Number(i===2),uPresence:presence,
          uBreath:breathing*(i===3 ? .008 : .005),uLean:(i===1?-.044+model.attention*.022:0)+breathing*.003,
          uMark:i,uMaskShift:i===1 ? .055 : 0,
          uTorso:model.torso,uHead:[model.head[0]-model.torso[0],model.head[1]-model.torso[1]]});
        gl.drawElements(gl.TRIANGLES,model.count,gl.UNSIGNED_SHORT,0);
      }
    }
  };
}
