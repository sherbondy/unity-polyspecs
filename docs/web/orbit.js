import {onScreen} from './on-screen.js';
// Browser adapter for the trusted, exported Orbit Foundry program.
// Only the 3D host and presentation controls differ from the standalone Lens.
import * as T from 'three';
import { polyScene, polyDecode, doc, methods } from 'polyspecs:orbit';
import { controller } from './pointer.js';

const root = document.querySelector('[data-orbit]');
const canvas = root.querySelector('canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const pick = name => root.querySelector('[data-'+name+']');
const game = controller(polyScene,doc,methods);
const { state, script } = game;
let playing = false, visible = false, animating = !reduced.matches, targetX=0,targetY=0;
let render, invalidate = true, time=0, last=0, lastCounter=-1, frame=0, focus=0;
let drag=null,selected=null;
const camera = new T.PerspectiveCamera(doc.fov,doc.aspect,.01,100);
const scene = new T.Scene();
const assembly = new T.Group();
const rings = new T.Group();
scene.add(assembly,rings);
const cameraNode = state.world(state.map[doc.camera]);
const cameraZ=-cameraNode.p.z;
const sRGB = c => new T.Color().setRGB(c.r,c.g,c.b,T.SRGBColorSpace);
const bases = script.planets.map(n=>n.$node);
const angle = [0,1,2].map(i=>i*.6);
const hero = [[-.077,.027,0,3.25],[.483,.281,-.22,1.16],[.321,-.263,.13,.93]];
const art = [];
const geo = new Map();
const world = vec=>new T.Vector3(vec.x,vec.y,-vec.z);
const orientation = r=>new T.Quaternion(-r.x,-r.y,r.z,r.w);
const groups = bases.map(()=>new T.Group());
const initial = bases.map(n=>world(state.world(n).p));
groups.forEach(g=>assembly.add(g));
const decode = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function geometry(id){
    if(geo.has(id))return geo.get(id);
    const data=polyDecode(doc.meshes[id],decode);
    const shape=new T.BufferGeometry();
    const buf=new T.InterleavedBuffer(new Float32Array(data.vertices),8);
    shape.setAttribute('position',new T.InterleavedBufferAttribute(buf,3,0));
    shape.setAttribute('normal',new T.InterleavedBufferAttribute(buf,3,3));
    // This sample's front faces use the Lens mesh winding. Three.js
    // flips normals on back faces, so orient triangles for its renderer.
    const ix=data.indices,vertices=data.vertices;
    for(let k=0;k<ix.length;k+=3){
        const a=ix[k]*8,b=ix[k+1]*8,c=ix[k+2]*8;
        const x=vertices[b]-vertices[a],y=vertices[b+1]-vertices[a+1],z=vertices[b+2]-vertices[a+2];
        const u=vertices[c]-vertices[a],v=vertices[c+1]-vertices[a+1],w=vertices[c+2]-vertices[a+2];
        const d=(y*w-z*v)*vertices[a+3]+(z*u-x*w)*vertices[a+4]+(x*v-y*u)*vertices[a+5];
        if(d<0)[ix[k+1],ix[k+2]]=[ix[k+2],ix[k+1]];
    }
    shape.setIndex(ix);
    geo.set(id,shape);
    return shape;
}
for(const n of state.nodes){
    if(!n.parts||n.worldText)continue;
    let b=n;
    while(b&&typeof b.parent==='number'&&b.parent!==4&&b.parent!==0)b=state.map[b.parent];
    if(!b||b.parent!==4||/^(Show paths|Reset|V sign progress)$/.test(b.name))continue;
    const planet=bases.indexOf(b);
    for(const [index,p] of n.parts.entries()){
        const mat=planet>=0&&n.name!=='Glint'?
            new T.MeshStandardMaterial({roughness:.66,metalness:.06,side:T.DoubleSide}):
            new T.MeshBasicMaterial({side:T.DoubleSide});
        const mesh=new T.Mesh(geometry(p.mesh),mat);
        mesh.frustumCulled=false;
        (planet>=0?groups[planet]:assembly).add(mesh);
        art.push({n,mesh,index,planet});
    }
}
const key = new T.DirectionalLight(0xfff4dd,3.15);
key.position.set(-2,3,3.4);
const bounce=new T.DirectionalLight(0x9bbaff,2.4);
bounce.position.set(2,-.3,-2);
scene.add(new T.HemisphereLight(0xfffbeb,0xca7459,1.32),key,bounce);
function ellipse(rx,ry,tilt,phase,opacity,dashed){
    const arc=new T.EllipseCurve(-.06,.03,rx,ry,0,Math.PI*2,false,tilt);
    const path=new T.BufferGeometry().setFromPoints(arc.getPoints(240));
    const line=new T.Line(path,new T.LineDashedMaterial({color:0xbdd0ff,transparent:true,
        depthWrite:false,dashSize:dashed?.012:1,gapSize:dashed?.013:0,opacity}));
    line.computeLineDistances();
    line.position.z=-.41;
    rings.add(line);
    for(const t of phase){
        const xy=arc.getPoint(t);
        const marker=new T.Mesh(new T.OctahedronGeometry(.007),new T.MeshBasicMaterial({color:0xb8c5e4}));
        marker.position.set(xy.x,xy.y,-.4);rings.add(marker);
    }
}
ellipse(.79,.345, .39,[.09,.67],.34,false);
ellipse(.67,.423,-.48,[.29,.84],.38,true);
ellipse(.95,.399,.39,[.15,.57],.2,false);

function installGraphics(){
    const context=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
    if(!context)return false;
    const gl=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
    gl.setPixelRatio(Math.min(devicePixelRatio||1,2));
    const resize=()=>{
        const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);
        gl.setSize(w,h,false);
        camera.aspect=w/h;
        // Preserve the Unity ray projection while cropping out the original text.
        const span=playing?Math.max(.81,1.095/camera.aspect):Math.max(.99,1.175/camera.aspect);
        camera.position.set(0,playing?-.039:0,cameraZ);
        camera.fov=2*Math.atan(span/(2*cameraZ))*180/Math.PI;
        camera.updateProjectionMatrix();
        game.viewport(camera.aspect,camera.fov,camera.position.y);
        invalidate=true;
    };
    refreshGraphics=resize;
    new ResizeObserver(resize).observe(canvas);resize();
    render=()=>{
        for(const {n,mesh,index,planet} of art){
            mesh.visible=!!n.visible&&state.active(n)&&(playing||planet>=0);
            if(!mesh.visible)continue;
            const transform=state.world(n);
            mesh.position.copy(world(transform.p));
            if(planet>=0)mesh.position.sub(initial[planet]);
            mesh.quaternion.copy(orientation(transform.q));
            mesh.scale.set(transform.s.x,transform.s.y,transform.s.z);
            const color=n.parts[index].color;
            mesh.material.color.copy(sRGB(color));
            mesh.material.opacity=color.a;
            mesh.material.transparent=color.a<.999;
        }
        rings.visible=!playing;
        assembly.rotation.set(playing?0:targetY*.12,playing?0:targetX*.16,0);
        for(let i=0;i<groups.length;i++){
            const [x,y,z,s]=hero[i],group=groups[i];
            if(playing){
                group.position.copy(initial[i]);group.rotation.set(0,0,0);group.scale.setScalar(1);
            }else{
                group.position.set(x,y+Math.sin(time*.73+angle[i])*.012,z);
                group.rotation.set(i===0?-.18:.09,Math.sin(time*.26+i)*.21,i===0?.88:0);
                group.scale.setScalar(s);
            }
        }
        gl.render(scene,camera);
    };
    return true;
}

function showMotion(){
    const button=pick('motion');
    button.setAttribute('aria-label',animating?'Pause motion':'Resume motion');
    button.title=button.getAttribute('aria-label');
    button.classList.toggle('paused',!animating);
    root.classList.toggle('motion-off',!animating);
}
function feedback(){
    const count=script.filled;
    if(lastCounter!==count){
        pick('score').textContent=count+' / 3';
        pick('message').textContent=count===3?'System in balance':count>0?'Match the remaining planets':'Drag each planet to its matching ring';
        lastCounter=count;
    }
    pick('paths').textContent=script.routes.$node.active?'Hide paths':'Show paths';
    pick('paths').setAttribute('aria-pressed',String(script.routes.$node.active));
}
function loop(now){
    frame=0;
    if(!visible||document.hidden)return;
    const dt=Math.min((now-last)*.001,.06);
    if(invalidate||drag||((playing||animating)&&dt>=1/36)){
        time+=dt;last=now;
        if(playing||animating)state.tick(dt||1/60);
        render();invalidate=false;
        if(playing)feedback();
    }
    if(playing||animating||drag)wake();
}
function wake(){if(!frame)frame=requestAnimationFrame(loop)}
function move(event){
    const rect=canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width,y=1-(event.clientY-rect.top)/rect.height;
    if(!playing){
        if(animating){targetX=x-.5;targetY=.5-y}
        return;
    }
    if(drag===event.pointerId)game.input(x,y,true);
}
function stopCapture(e){
    if(drag==null||e&&e.pointerId!==drag)return;
    drag=null;game.release();
    if(e&&canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
}
function mode(value){
    stopCapture();
    playing=value;selected=null;
    root.classList.toggle('playing',value);
    pick('cover').hidden=value;
    pick('controls').hidden=!value;
    canvas.tabIndex=value?0:-1;
    if(value){
        canvas.focus({preventScroll:true});feedback();
        const bounds=root.getBoundingClientRect();
        if(bounds.top<document.querySelector('header').getBoundingClientRect().bottom||bounds.bottom>innerHeight)
            root.scrollIntoView({block:'center',behavior:'instant'});
    }
    else pick('play').focus({preventScroll:true});
    if(render)refreshGraphics();
    invalidate=true;wake();
}
let refreshGraphics=()=>{};
try{
    if(!installGraphics()){
        const { software }=await import('./software.js');
        render=software(canvas,game,()=>playing,()=>time);
        new ResizeObserver(()=>{invalidate=true;wake()}).observe(canvas);
    }
    render();
    root.classList.add('ready');
    pick('play').disabled=false;
    showMotion();
    onScreen(root,value=>{visible=value;if(visible)wake()});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();else stopCapture()});
    pick('play').onclick=()=>mode(true);
    pick('exit').onclick=()=>mode(false);
    pick('motion').onclick=()=>{animating=!animating;showMotion();wake()};
    pick('paths').onclick=()=>{game.click(script.guide);feedback()};
    pick('restart').onclick=()=>{game.click(script.reset);selected=null;lastCounter=-1;feedback()};
    canvas.addEventListener('pointerdown',e=>{
        if(!playing||drag!==null||e.button!==0)return;
        selected=null;drag=e.pointerId;
        canvas.setPointerCapture(drag);
        move(e);
    });
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerup',e=>{if(drag===e.pointerId)move(e);stopCapture(e)});
    canvas.addEventListener('pointercancel',stopCapture);
    canvas.addEventListener('lostpointercapture',stopCapture);
    canvas.addEventListener('pointerleave',()=>{targetX=targetY=0});
    root.addEventListener('keydown',e=>{
        if(!playing)return;
        if(e.key==='Escape'){mode(false);return}
        if(e.target!==canvas)return;
        if(!['1','2','3','ArrowLeft','ArrowRight','Enter',' '].includes(e.key))return;
        e.preventDefault();
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
            focus=(focus+(e.key==='ArrowLeft'?2:1))%3;
            pick('message').textContent=(selected==null?'Planet ':'Ring ')+(focus+1)+' selected. Press Enter.';
            return;
        }
        if(/[123]/.test(e.key))focus=Number(e.key)-1;
        if(selected==null){
            selected=focus;
            pick('message').textContent=['Gold','Blue','Coral'][focus]+' planet. Choose a ring from left to right with 1, 2 or 3.';
        }else{
            game.dock(selected,[2,0,1][focus]);
            selected=null;lastCounter=-1;feedback();
        }
    });
}catch(error){
    root.classList.add('fallback');
    pick('play').hidden=true;
    pick('motion').hidden=true;
    pick('alt').hidden=false;
    console.error('Orbit preview unavailable',error);
}
