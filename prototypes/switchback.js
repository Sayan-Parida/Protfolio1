import { clamp, noise, program, screen, spring, uniforms } from './gl.js';

const sky = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 color;
uniform float uEdition;
${noise}
void main() {
  float light = pow(vUV.x,1.3)*.68 + vUV.y*.22;
  vec3 background=mix(vec3(.061,.071,.085),vec3(.22,.248,.265),light);
  color=vec4((background+grain(gl_FragCoord.xy)*.024)*(1.-uEdition),1.);
}`;

const stairLayer = `#version 300 es
precision highp float;
uniform sampler2D uColor;
out vec4 color;
void main() { color=texelFetch(uColor,ivec2(gl_FragCoord.xy),0); }
`;

const vertex = `#version 300 es
in vec3 aPosition,aNormal;
in float aMaterial;
uniform vec3 uCenter,uRight,uUp,uForward;
uniform vec2 uSize,uFraming;
uniform float uZoom,uLens,uShadow;
out vec3 vPoint,vNormal;
flat out float vMaterial;
vec3 shadowSpace(vec3 p) {
  return vec3(dot(p,vec3(.866,0.,.5))/11.,
    dot(p,vec3(.313,.78,-.541))/17.+.12,
    dot(p,vec3(.39,-.625,-.675))/22.);
}
void main() {
  vPoint=aPosition;
  vNormal=aNormal;
  vMaterial=aMaterial;
  vec3 p=aPosition-uCenter;
  float depth=dot(p,uForward);
  float lens=clamp(1.+depth*uLens,.73,1.32);
  vec3 view=vec3(vec2(dot(p,uRight)*uSize.y/uSize.x,dot(p,uUp))*uZoom/lens+uFraming,depth*.024);
  gl_Position=vec4(mix(view,shadowSpace(aPosition),uShadow),1.);
}`;

const switchbackLighting = `
const vec3 stairKey = vec3(-.39,.625,.675);
vec3 shadowSpace(vec3 p) {
  return vec3(dot(p,vec3(.866,0.,.5))/11.,
    dot(p,vec3(.313,.78,-.541))/17.+.12,
    dot(p,vec3(.39,-.625,-.675))/22.);
}
float stairVisibility(highp sampler2DShadow map,vec3 p,vec3 normal) {
  float cosine=dot(normal,stairKey);
  float slope=1.-clamp(cosine,0.,1.);
  vec3 sampleAt=shadowSpace(p+normal*(.014+slope*.013))*.5+.5;
  // Account for the receiver's plane when filtering across light-space texels.
  vec2 depthSlope=vec2(dot(normal,vec3(.866,0.,.5))*.5,
    dot(normal,vec3(.313,.78,-.541))*(17./22.))/max(.22,cosine);
  sampleAt.z-=.00022+min(.0017,(abs(depthSlope.x)+abs(depthSlope.y))*(1.03/1152.));
  if(uLow>.5) return texture(map,sampleAt);
  vec2 tap=vec2(.88/1152.);
  vec2 skew=vec2(tap.x,-tap.y);
  vec3 corner=vec3(tap,dot(depthSlope,tap));
  vec3 opposing=vec3(skew,dot(depthSlope,skew));
  return .25*(texture(map,sampleAt+corner)+texture(map,sampleAt-corner)
    +texture(map,sampleAt+opposing)+texture(map,sampleAt-opposing));
}
`;

const fragment = `#version 300 es
precision highp float;
in vec3 vPoint,vNormal;
flat in float vMaterial;
uniform highp sampler2DShadow uDepth,uCastDepth;
uniform sampler2D uStone;
uniform float uShadow,uLevel,uMobile,uEdition,uTarget,uLow,uFootLevel,uFootMix;
uniform vec3 uRoomLight,uSpotLight;
uniform vec2 uSize,uFootLeft,uFootRight,uFootAxis;
out vec4 color;
${noise}
${switchbackLighting}
float footShadow(vec2 p,vec2 center) {
  vec2 offset=p-center;
  vec2 along=vec2(dot(offset,uFootAxis),dot(offset,vec2(-uFootAxis.y,uFootAxis.x)));
  vec2 shape=along*vec2(7.,11.);
  return exp(-dot(shape,shape));
}
float frameMask() {
  vec2 frame=gl_FragCoord.xy/uSize;
  float mobileMask=mix(smoothstep(.13,.205,frame.y)*(1.-smoothstep(.58,.655,frame.y)),
    smoothstep(.02,.15,frame.y)*(1.-smoothstep(.89,.99,frame.y)),uEdition);
  float desktopMask=smoothstep(.29,.44,frame.x)*mix(1.,smoothstep(.045,.18,frame.y),uEdition);
  return mix(desktopMask,mobileMask,uMobile);
}
void main() {
  if (uShadow>.5) { color=vec4(1.); return; }
  // Each box face has a constant unit normal.
  vec3 n=vNormal;
  float direct=max(dot(n,stairKey),0.);
  if (vMaterial>=10.5) { color=vec4(vec3(.87),frameMask()); return; }
  if (vMaterial>=3. && vMaterial<9.) {
    float markerOn=1.-step(.1,abs((vMaterial-3.)-uTarget));
    float localLight=clamp(.42+n.y*.18+direct*.31,.18,.76);
    color=vec4(vec3(mix(.53*localLight,.94,markerOn)),frameMask());
    return;
  }
  float lit=1.;
  if(direct>0. && (vMaterial<9. || (vMaterial<9.5 && n.y>.5))) {
    float height=vPoint.y-uFootLevel;
    if(uFootMix>.0 && height>-.8 && height<2.2){
      lit=stairVisibility(uCastDepth,vPoint,n);
      if(uFootMix<.99) lit=mix(stairVisibility(uDepth,vPoint,n),lit,uFootMix);
    } else lit=stairVisibility(uDepth,vPoint,n);
  }
  float ambient=.39+.22*max(0.,n.y)-.13*max(0.,-n.y);
  float distanceToLevel=abs(vPoint.y+uLevel*3.12-.05);
  float falloff=mix(1.-smoothstep(2.,17.,distanceToLevel)*.39,
    1.-smoothstep(1.6,7.,distanceToLevel)*.27,uEdition);
  vec3 cement=mix(vec3(.81,.834,.812),vec3(.80),uEdition);
  vec3 dark=vec3(.25,.29,.31);
  vec3 tint= vMaterial>1.5 ? vec3(.79,.94,.36) : (vMaterial>.5 ? dark : cement);
  vec2 stoneUV=(abs(n.x)>.6 ? vPoint.zy : (abs(n.y)>.6 ? vPoint.xz : vPoint.xy));
  float motes=texture(uStone,stoneUV*.36).r-.5;
  float band=abs(fract(vPoint.y*1.6+.5)-.5);
  float seams=smoothstep(.004,.018+fwidth(band),band);
  vec3 base=tint*(ambient+mix(.63,.53,uEdition)*lit*direct)*falloff;
  base *= .976+.024*seams + motes*.048;
  base += vec3(.014,.019,.026)+grain(gl_FragCoord.xy)*.008;
  float gray=dot(base,vec3(.2126,.7152,.0722));
  base=mix(base,vec3(pow(max(0.,gray),1.23)),uEdition);
  if (vMaterial>=9.) {
    vec3 ray=uRoomLight-vPoint;
    vec3 toLight=normalize(ray);
    float cone=smoothstep(.65,.94,toLight.y);
    float bounce=max(dot(toLight,n),0.);
    float wash=cone*bounce*1.18/(1.+dot(ray,ray)*.30);
    float value=(vMaterial>9.5?.026:.057)+wash+motes*.014;
    if(vMaterial<9.5 && n.y>.5) value*=1.-(1.-lit)*.15;
    base=vec3(value);
  }
  vec3 spot=uSpotLight-vPoint;
  if(vMaterial<.5 && uEdition>.5 && spot.y>0. && spot.y<2.7){
    float pool=exp(-dot(spot.xz,spot.xz)*3.25)*max(n.y,0.)*.115;
    base+=vec3(pool*lit);
  }
  if(n.y>.7 && uFootMix>0. && abs(vPoint.y-uFootLevel)<.033 && (vMaterial<.5 || abs(vMaterial-9.)<.1)){
    float contact=footShadow(vPoint.xz,uFootLeft)+footShadow(vPoint.xz,uFootRight);
    base*=1.-min(.66,contact*.60*uFootMix);
  }
  color=vec4(base,frameMask());
}`;

function geometry(edition,projectCount,endingRoom,hasGuards) {
  const data=[];
  const faces=[
    [[1,0,0],[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]]],
    [[-1,0,0],[[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]]],
    [[0,1,0],[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],
    [[0,-1,0],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]],
    [[0,0,1],[[1,-1,1],[1,1,1],[-1,1,1],[-1,-1,1]]],
    [[0,0,-1],[[-1,-1,-1],[-1,1,-1],[1,1,-1],[1,-1,-1]]]
  ];
  function box(x,y,z,w,h,d,rotation,material=0,pitch=0) {
    const c=Math.cos(rotation),s=Math.sin(rotation);
    const cp=Math.cos(pitch),sp=Math.sin(pitch);
    for (const [[nx,ny,nz],corners] of faces) {
      for (const corner of [0,1,2,0,2,3]) {
        const [ax,ay,az]=corners[corner];
        const px=x+ax*w*.5,py=ay*h*.5,pz=az*d*.5;
        const vertical=y+py*cp-pz*sp;
        const depth=z+py*sp+pz*cp;
        const nDepth=ny*sp+nz*cp;
        data.push(px*c+depth*s,vertical,depth*c-px*s,
          nx*c+nDepth*s,ny*cp-nz*sp,nDepth*c-nx*s,material);
      }
    }
  }
  const digits=['abcdef','bc','abdeg','abcdg','bcfg'];
  const strokes={
    a:[0,.23,.235,.027], b:[.12,.12,.027,.22], c:[.12,-.12,.027,.22],
    d:[0,-.23,.235,.027], e:[-.12,-.12,.027,.22], f:[-.12,.12,.027,.22], g:[0,0,.235,.027]
  };
  function sign(level,y,angle) {
    for (const [index,digit] of [digits[0],digits[level]].entries()) {
      for (const stroke of digit) {
        const [x,dy,w,h]=strokes[stroke];
        box(2.10+(index-.5)*.35+x,y-.38+dy,3.352,w,h,.016,angle,level+3);
      }
    }
  }
  const lastLevel=edition ? projectCount : 5;
  for (let level=-1;level<=lastLevel;level++) {
    const y=-level*3.12;
    const angle=level*Math.PI/2;
    if(endingRoom && level===lastLevel){
      box(2.12,y-.19,2.06,3.32,.38,2.72,angle,9);
      box(.49,y+.94,.88,.15,1.88,.30,angle,10);
      box(.49,y+.94,3.20,.15,1.88,.37,angle,10);
      box(2.08,y+.97,.73,3.31,1.94,.15,angle,10);
      box(3.70,y+.35,1.63,.14,.70,1.70,angle,10);
      box(1.47,y+2.22,1.07,2.07,.22,.38,angle,10);
      box(2.41,y+2.118,1.22,.53,.074,.225,angle,1);
      box(2.41,y+2.078,1.22,.456,.014,.158,angle,11);
      box(2.41,y+2.100,1.334,.434,.015,.006,angle,11);
      box(2.12,y-.63,3.31,3.31,.55,.075,angle,1);
      sign(level,y-.28,angle);
      continue;
    }
    box(2.10,y-.25,2.10,2.48,.50,2.48,angle);
    const parapet=hasGuards && level===1 ? .72 : 1;
    box(2.10,y+parapet*.5-.04,3.28,2.48,parapet,.12,angle);
    if(parapet<1){
      box(2.10,y+.958,3.28,2.48,.035,.039,angle,1);
      box(1.01,y+.817,3.28,.029,.29,.029,angle,1);
      box(3.17,y+.817,3.28,.029,.29,.029,angle,1);
    }
    box(3.29,y+.46,2.11,.10,1.0,2.47,angle);
    box(3.35,y-.94,2.12,.12,1.92,2.54,angle,1);
    box(.91,y+.12,2.57,.024,.028,.70,angle,2);
    if (!edition || level<lastLevel) {
      const count=13;
      for (let step=0;step<count;step++) {
        const z=.86-(step+.5)*1.72/count;
        const height=y-(step+1)*3.12/(count+1);
        box(2.1,height-.24,z,2.20,.48,1.72/count+.018,angle);
        box(3.245,height+.34,z,.088,1.05,1.72/count+.01,angle);
        if (step%3===0) box(.99,height+.24,z,.034,.59,.034,angle,1);
      }
      const railRise=3.12*(count-1)/(count+1);
      const railRun=1.72*(count-1)/count;
      box(.99,y-1.56+.535,0,.065,.051,Math.hypot(railRise,railRun),angle,1,-Math.atan2(railRise,railRun));
    } else {
      box(2.1,y+.46,.92,2.48,1.0,.12,angle);
    }
    box(3.29,y-1.51,3.28,.24,2.68,.24,angle,1);
    if (edition && level>=0) {
      box(2.10,y-.49,3.31,2.46,1.12,.065,angle,1);
      sign(level,y,angle);
      box(3.19,y+.984,2.10,.022,.025,1.68,angle,level+3);
    }
    if(hasGuards && level===1) box(3.29,y+.30,2.11,.14,.70,2.47,angle);
    if(hasGuards && level===2){
      box(3.23,y+1.53,1.94,.14,3.06,.17,angle,1);
      box(2.43,y+2.60,1.94,1.70,.17,.39,angle,1);
      box(1.68,y+2.505,1.94,.48,.025,.30,angle,11);
    }
  }
  return new Float32Array(data);
}

const norm = (v) => { const m=Math.hypot(...v); return v.map(x=>x/m); };
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
const floorAngle = floor => .76+floor*Math.PI*.5+Math.sin(floor*1.77)*.17;
const smooth = x => { const t=clamp(x,0,1); return t*t*(3-2*t); };
const nearestTurn = (current, target, travel) => {
  const offset=target-current;
  const turn=Math.atan2(Math.sin(offset),Math.cos(offset));
  return current+(Math.abs(Math.abs(turn)-Math.PI)<1e-6 ? Math.PI*Math.sign(travel || turn) : turn);
};

function createStairLayer(gl) {
  const copy=screen(gl,stairLayer);
  const framebuffer=gl.createFramebuffer();
  const color=gl.createTexture();
  const depth=gl.createTexture();
  const antialiased=gl.createFramebuffer();
  const colorSamples=gl.createRenderbuffer();
  const depthSamples=gl.createRenderbuffer();
  const colorCounts=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA8,gl.SAMPLES);
  const depthCounts=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES);
  const samples=colorCounts.find(count=>count>1 && count<=4 && depthCounts.includes(count));
  let width=0, height=0, ready=false;
  let multisampled=false;
  function allocate(texture, format, channels, type) {
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,format,width,height,0,channels,type,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  }
  function allocateSamples(buffer,format,attachment){
    gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER,samples,format,width,height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,buffer);
  }
  return {
    begin(nextWidth,nextHeight) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      if(width!==nextWidth || height!==nextHeight){
        width=nextWidth;
        height=nextHeight;
        gl.activeTexture(gl.TEXTURE2);
        allocate(color,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
        allocate(depth,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
        gl.bindTexture(gl.TEXTURE_2D,null);
        ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
        multisampled=false;
        if(ready && samples && width*height<=900000){
          gl.bindFramebuffer(gl.FRAMEBUFFER,antialiased);
          allocateSamples(colorSamples,gl.RGBA8,gl.COLOR_ATTACHMENT0);
          allocateSamples(depthSamples,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT);
          multisampled=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,ready ? (multisampled ? antialiased : framebuffer) : null);
      return ready;
    },
    finish(){
      if(multisampled){
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,framebuffer);
        gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
        gl.enable(gl.SCISSOR_TEST);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    },
    draw() {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,color);
      copy.draw({});
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D,depth);
    }
  };
}

export function createSwitchback(gl,{portfolio=false,projectCount=4,guardFactory,guardCount=1,endingRoom=false}={}) {
  const background=portfolio ? null : screen(gl,sky);
  const layer=portfolio && guardFactory ? createStairLayer(gl) : null;
  let layerView=null;
  const p=program(gl,vertex,fragment);
  const vertices=geometry(portfolio,projectCount,endingRoom,guardCount>=3);
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  for (const [name,count,offset] of [['aPosition',3,0],['aNormal',3,12],['aMaterial',1,24]]) {
    const address=gl.getAttribLocation(p,name);
    gl.enableVertexAttribArray(address);
    gl.vertexAttribPointer(address,count,gl.FLOAT,false,28,offset);
  }
  const stone=gl.createTexture();
  const aggregate=new Uint8Array(64*64);
  let seed=1597334677;
  for(let i=0;i<aggregate.length;i++){
    seed^=seed<<13;
    seed^=seed>>>17;
    seed^=seed<<5;
    aggregate[i]=seed>>>24;
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,stone);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,64,64,0,gl.RED,gl.UNSIGNED_BYTE,aggregate);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  const guards=guardFactory?.(gl,[
    {floor:0,root:[1.70,0,1.79],yaw:.57},
    {floor:1,root:[3.01,-3.12,-1.92],yaw:2.17},
    {floor:2,root:[-1.68,-6.24,-1.94],yaw:3.69},
    {floor:3,root:[-1.22,-9.36,2.41],yaw:-.96}
  ].slice(0,guardCount),switchbackLighting);

  function shadowMap(){
    const framebuffer=gl.createFramebuffer();
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,1152,1152,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,texture,0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindTexture(gl.TEXTURE_2D,null);
    return {framebuffer,texture};
  }
  const depth=shadowMap();
  const castDepth=guards ? shadowMap() : depth;
  // The lamps and the actors' feet never move. Bake their full silhouettes into
  // the same world-space map as the stairwell, independent of the camera and gaze.
  gl.bindFramebuffer(gl.FRAMEBUFFER,depth.framebuffer);
  gl.viewport(0,0,1152,1152);
  gl.enable(gl.DEPTH_TEST);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(p);
  gl.uniform1i(gl.getUniformLocation(p,'uStone'),1);
  gl.uniform1i(gl.getUniformLocation(p,'uCastDepth'),3);
  uniforms(gl,p,{uShadow:1,uSize:[1,1]});
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES,0,vertices.length/7);
  if(guards){
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,castDepth.framebuffer);
    gl.blitFramebuffer(0,0,1152,1152,0,0,1152,1152,gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    guards.drawShadows();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);

  const camera=spring();
  const azimuth=spring(floorAngle(0));
  const pan=spring();
  let anchor=null;
  let wheelTime=0;
  let chosen=-1;
  return {
    point(x,y) { guards?.point(x,y); },
    down(x,y) { anchor=[x,y]; return true; },
    move(x,y) { if (anchor) pan.target=clamp((x-anchor[0])*1.3,-.5,.5); },
    up(x,y,cancelled=false) {
      if (!cancelled && anchor && Math.abs(anchor[1]-y)>.085) this.advance(y<anchor[1] ? 1 : -1);
      anchor=null;
      pan.target=0;
    },
    wheel(delta) {
      if (Math.abs(delta)<4 || performance.now()-wheelTime<580) return;
      wheelTime=performance.now();
      this.advance(Math.sign(delta));
    },
    gesture() { this.advance(1); },
    advance(direction) {
      let next=chosen+direction;
      const lastProject=projectCount-1;
      if (portfolio && (next<-1 || next>lastProject)) return;
      if (next>lastProject) next=-1;
      if (next<-1) next=lastProject;
      this.choose(next);
    },
    select(index,immediate=false) {
      const destination=index+1;
      const travel=destination-camera.target;
      chosen=index;
      camera.target=destination;
      azimuth.target=nearestTurn(azimuth.value,floorAngle(destination),travel);
      if (immediate) {
        camera.value=camera.target;
        camera.speed=0;
        azimuth.value=azimuth.target;
        azimuth.speed=0;
      }
    },
    draw({width,height,mobile,dt,motion,lowQuality=false}) {
      const steps=Math.ceil(dt/.024);
      if(motion) {
        for(let step=0;step<steps;step++) {
          camera.step(dt/steps,mobile ? 43 : 39,mobile ? 14.2 : 13.3);
          azimuth.step(dt/steps,mobile ? 36 : 32,mobile ? 13.6 : 12.5);
          pan.step(dt/steps,58,14);
        }
        for(const axis of [camera,azimuth,pan]){
          if(Math.abs(axis.value-axis.target)<.0008 && Math.abs(axis.speed)<.004){
            axis.value=axis.target;
            axis.speed=0;
          }
        }
      } else {
        camera.value=camera.target;
        camera.speed=0;
        azimuth.value=azimuth.target;
        azimuth.speed=0;
        pan.value=0;
        pan.speed=0;
      }
      const level=camera.value;
      const angle=(portfolio ? azimuth.value : .76+level*Math.PI*.5)+pan.value;
      const lastApproach=endingRoom ? smooth(level-projectCount+1) : 0;
      const climb=.57-.12*smooth(level)+lastApproach*.16-(portfolio && mobile ? .045 : 0);
      const forward=norm([-Math.sin(angle),-climb,-Math.cos(angle)]);
      let right=norm(cross(forward,[0,1,0]));
      let up=cross(right,forward);
      if (portfolio && motion) {
        const maxBank=mobile ? .04 : .09;
        const bank=clamp(azimuth.speed*(mobile ? .014 : .024),-maxBank,maxBank);
        right=right.map((x,index)=>x*Math.cos(bank)+up[index]*Math.sin(bank));
        up=cross(right,forward);
      }
      const zoom=mobile ? (portfolio ? .267-lastApproach*.035 : .134) : .237;
      const approach=portfolio && motion ? Math.min(Math.abs(camera.speed)*.0035,mobile ? .010 : .018) : 0;
      const framing=mobile ? (portfolio ? [.27,-.065-lastApproach*.045] : [.46,-.20]) : [.53,.015];
      const sceneUniforms={uZoom:zoom+approach,uMobile:mobile,uLevel:level,
        uLens:portfolio ? (mobile ? .035 : .024) : 0,uFraming:framing,
        uTarget:chosen+1,uEdition:Number(portfolio),uLow:Number(lowQuality),
        uRoomLight:[-1.22,-7.27,2.41],uSpotLight:[-1.68,-3.735,-1.94],
        ...(guards ? guards.groundContact(level) : {uFootMix:0}),
        uSize:[width,height],uCenter:[0,-level*3.12-.65,0],uRight:right,uUp:up,uForward:forward};
      guards?.update({dt,motion,camera:sceneUniforms});
      const still=layer && camera.speed===0 && azimuth.speed===0 && pan.speed===0 &&
        camera.value===camera.target && azimuth.value===azimuth.target && pan.value===pan.target;
      const view=still ? `${level}/${angle}/${width}/${height}/${mobile}/${lowQuality}` : null;
      let cached=view!==null && view===layerView;
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0,0,0,1);
      gl.clear((portfolio ? gl.COLOR_BUFFER_BIT : 0)|gl.DEPTH_BUFFER_BIT);
      if(background){
        gl.disable(gl.DEPTH_TEST);
        background.draw({uEdition:0});
      }
      if(portfolio){
        const x=mobile ? 0 : Math.floor(width*.29);
        const y=Math.floor(height*(mobile ? .02 : .045));
        const top=mobile ? Math.ceil(height*.99) : height;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x,y,width-x,top-y);
      }
      if(!cached){
        cached=view!==null && layer.begin(width,height);
        if(cached){
          gl.disable(gl.SCISSOR_TEST);
          gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.SCISSOR_TEST);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(p);
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,stone);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D,castDepth.texture);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,depth.texture);
        uniforms(gl,p,{...sceneUniforms,uShadow:0});
        gl.enable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES,0,vertices.length/7);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        if(cached){
          layerView=view;
          layer.finish();
        }
      }
      if(cached){
        gl.disable(gl.DEPTH_TEST);
        layer.draw();
      }
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,castDepth.texture);
      guards?.draw(sceneUniforms,motion,cached);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
    }
  };
}
