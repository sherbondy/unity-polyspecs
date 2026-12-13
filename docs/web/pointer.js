// Match a cropped browser view to the original Unity camera. Program and
// scene are local, reviewed exports. No game code is fetched at runtime.
export function controller(factory,doc,methods){
    const state=factory(doc,methods);
    const tick=(frames=1)=>{for(let i=0;i<frames;i++)state.tick(1/60)};
    tick(2);
    const script=state.nodes.flatMap(n=>n.scripts).find(s=>s.$type.endsWith('.OrbitFoundry'));
    const camera=state.component(state.map[doc.camera],'Camera');
    const point=component=>state.call('Camera','WorldToViewportPoint',camera,[state.world(component.$node).p]);
    const tan=a=>Math.tan(a*Math.PI/360);
    let last,aspect=doc.aspect,scale=1,offset=0;
    function viewport(ratio,fov,y){
        aspect=ratio;
        scale=tan(fov)/tan(doc.fov);
        // The authored interaction plane is in front of the stage origin.
        offset=y/(2*point(script.docks[0]).z*tan(doc.fov));
    }
    function pointer(x,y,held){
        last=held?{x,y}:null;
        state.pointer(x,y,held,0);
        tick(2);
    }
    function input(x,y,held){
        pointer(.5+(x-.5)*scale*aspect/doc.aspect,.5+(y-.5)*scale+offset,held);
    }
    function at(component,held){
        const p=point(component);pointer(p.x,p.y,held);
    }
    function release(){if(last)pointer(last.x,last.y,false)}
    function click(component){release();at(component,true);at(component,false)}
    function dock(i,j){release();at(script.planets[i],true);at(script.docks[j],true);release();tick(20)}
    return {state,script,doc,viewport,input,release,click,dock};
}
