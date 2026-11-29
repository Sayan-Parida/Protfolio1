import { createSwitchback } from '../switchback.js';
import { createGuards } from './guards.js';

const canvas = document.querySelector('#stairwell');
const links = [...document.querySelectorAll('.index a')];
const sections = [...document.querySelectorAll('.story')];
const nextLink = document.querySelector('#next');
const nextLabel = nextLink.querySelector('span');
const announcement = document.querySelector('#announcement');
const note = document.querySelector('#webgl-note');
const dialogs = [...document.querySelectorAll('dialog')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let scene;
let context;
let selected = -1;
let pointer = null;
let gaze = null;
let previousTime = 0;
let wheelTime = 0;
let wheelDistance = 0;
let wheelUsed = false;
let frameAverage=16.7;
let pixelScale=1;
let sampleFrames=0;
let needsSceneFrame=true;
const refreshScene = () => { needsSceneFrame=true; };
new ResizeObserver(refreshScene).observe(canvas);
reduceMotion.addEventListener('change',refreshScene);

function renderFloor(address, immediate) {
  const floor = Math.max(0, sections.findIndex(section => '#' + section.id === address));
  if (floor === selected && !immediate) return;
  selected = floor;
  needsSceneFrame=true;
  scene?.select(floor - 1, immediate);
  for (const [index, section] of sections.entries()) {
    section.hidden = index !== floor;
    if (index === floor) links[index].setAttribute('aria-current', 'location');
    else links[index].removeAttribute('aria-current');
  }
  nextLink.href = links[(floor + 1) % sections.length].hash;
  nextLabel.textContent = floor === sections.length - 1 ? 'Back up' : 'Descend';
  if (!immediate) {
    const name = floor === 0 ? 'Entrance' : sections[floor].querySelector('h1').textContent;
    announcement.textContent = 'Floor ' + floor + ', ' + name;
  }
}

function renderAddress(immediate = false) {
  const detail = dialogs.find(dialog => '#' + dialog.id === location.hash);
  renderFloor(detail?.dataset.floor ?? location.hash, immediate);
  for(const dialog of dialogs) {
    if(dialog === detail && !dialog.open) dialog.showModal();
    else if(dialog !== detail && dialog.open) dialog.close();
  }
}

function go(floor) {
  if (floor === selected || floor < 0 || floor >= sections.length) return;
  history.pushState(null, '', links[floor].hash);
  renderAddress();
}

function unavailable() {
  note.hidden = false;
  canvas.hidden = true;
  scene = null;
}

function connectRenderer() {
  try {
    context = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!context) {
      unavailable();
      return;
    }
    scene = createSwitchback(context, {
      portfolio: true, projectCount: sections.length - 1, guardFactory: createGuards, guardCount: 4, endingRoom: true
    });
    scene.choose = index => go(index + 1);
    note.hidden = true;
    canvas.hidden = false;
  } catch (error) {
    console.error(error);
    unavailable();
  }
}

connectRenderer();
renderAddress(true);
window.addEventListener('hashchange', () => renderAddress());
window.addEventListener('popstate', () => renderAddress());
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  unavailable();
});
canvas.addEventListener('webglcontextrestored', () => {
  connectRenderer();
  renderAddress(true);
});

for (const link of [...links, nextLink]) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(links.findIndex(destination => destination.hash === link.hash));
  });
}
for (const button of document.querySelectorAll('[data-open]')) {
  button.addEventListener('click', () => document.getElementById(button.dataset.open).showModal());
}
for(const dialog of dialogs) {
  dialog.addEventListener('close', () => {
    if(location.hash === '#' + dialog.id) {
      history.replaceState(null,'',dialog.dataset.floor);
      renderAddress();
    }
  });
}

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || dialogs.some(dialog => dialog.open)) return;
  const positions = {
    ArrowDown: selected + 1, PageDown: selected + 1,
    ArrowUp: selected - 1, PageUp: selected - 1,
    Home: 0, End: sections.length - 1, Escape: 0
  };
  if (!Object.hasOwn(positions, event.key)) return;
  if (event.key !== 'Escape' && document.documentElement.scrollHeight > innerHeight) return;
  event.preventDefault();
  go(positions[event.key]);
});

function point(x,y) {
  const frame = canvas.getBoundingClientRect();
  return [(x-frame.left)/frame.width,(y-frame.top)/frame.height];
}

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointer !== null || !scene?.down(...point(event.clientX,event.clientY))) return;
  pointer = event.pointerId;
  gaze=[event.clientX,event.clientY];
  canvas.setPointerCapture(pointer);
});
canvas.addEventListener('pointermove', event => {
  if (event.pointerId !== pointer) return;
  gaze=[event.clientX,event.clientY];
  scene?.move(...point(...gaze));
});
window.addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse') gaze=[event.clientX,event.clientY];
}, {capture:true,passive:true});
window.addEventListener('pointerout', event => {
  if (event.pointerType === 'mouse' && event.relatedTarget === null) gaze=null;
});
window.addEventListener('blur', () => { gaze=null; });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    if(event.pointerType!=='mouse') gaze=null;
    scene?.up(...point(event.clientX,event.clientY), type !== 'pointerup');
  });
}

canvas.addEventListener('wheel', event => {
  if (!scene || event.ctrlKey || document.documentElement.scrollHeight > innerHeight) return;
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  event.preventDefault();
  const now = performance.now();
  if (now - wheelTime > 200) {
    wheelDistance = 0;
    wheelUsed = false;
  }
  wheelTime = now;
  if (wheelUsed) return;
  wheelDistance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
  if (Math.abs(wheelDistance) < 34) return;
  wheelUsed = true;
  go(selected + Math.sign(wheelDistance));
}, { passive: false });

function draw(now) {
  const motion=!reduceMotion.matches;
  if (scene && !document.hidden && (needsSceneFrame || (motion && !dialogs.some(dialog => dialog.open)))) {
    const { clientWidth, clientHeight } = canvas;
    const mobile=clientWidth<=720;
    const elapsed=previousTime ? now-previousTime : 16.7;
    previousTime=now;
    if(motion){
      frameAverage+=(Math.min(elapsed,90)-frameAverage)*.14;
      if(++sampleFrames>=8 && frameAverage>24){
        const minimum=mobile ? .67 : .57;
        pixelScale=Math.max(minimum,pixelScale-(frameAverage>36 ? .18 : .08));
        sampleFrames=0;
      } else if(sampleFrames>=48){
        if(frameAverage<18) pixelScale=Math.min(1,pixelScale+.08);
        sampleFrames=0;
      }
    }
    const ratio = Math.min(devicePixelRatio, 1.65, 1800 / clientWidth)*pixelScale;
    const width = Math.round(clientWidth * ratio);
    const height = Math.round(clientHeight * ratio);
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    if(gaze) scene.point(...point(...gaze));
    else scene.point(null);
    context.viewport(0, 0, width, height);
    scene.draw({ width, height, dt: Math.min(elapsed,100)/1000, mobile: Number(mobile), motion, lowQuality: pixelScale<.85 });
    needsSceneFrame=false;
  } else previousTime=0;
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
