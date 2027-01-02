import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath} from '../tools/runtime.mjs';

const {v,sub,len,rotate,axisAngle}=polyMath();
const api='XR.Interaction.Toolkit.';
const directions=api+'Interactors.Visuals.IXRReticleDirectionProvider';
const targetType=api+'Locomotion.Teleportation.BaseTeleportationInteractable';
function fixture(){
    const app=play('../Validation/Fixtures/travel'),s=app.state;
    app.tick(2);
    const target=s.find('Landing pad').target,ray=s.find('Right ray').pointer;
    const get=(mode,p=null,type=directions)=>{
        s.call(targetType,'set_matchOrientation',target,[mode]);
        const out={up:null,forward:12};
        s.call(type,'GetReticleDirection',target,[p,v(1),s.ref(out,'up'),s.ref(out,'forward')]);
        return out;
    };
    return {get,app,s,target,ray};
}
const close=(a,b)=>assert.ok(a&&b&&len(sub(a,b))<1e-5);
test('teleport anchors distinguish world, surface, target and origin headings on both call paths',()=>{
    const {get,s,target}=fixture(),up=v(0,1),forward=v(0,0,1);
    target.$node.q=axisAngle(40,v(1));
    const q=s.world(target.$node).q;
    target.matchDirectionalInput=false;
    for(const type of [directions,targetType]){
        const direction=m=>get(m,null,type);
        const camera=rotate(s.world(s.map[s.doc.camera]).q,forward);
        close(direction(0).up,up);close(direction(0).forward,camera);
        close(direction(1).up,rotate(q,up));close(direction(1).forward,camera);
        close(direction(2).up,rotate(q,up));close(direction(2).forward,rotate(q,forward));
        close(direction(3).up,rotate(s.world(s.find('Origin')).q,up));
        close(direction(3).forward,camera);
    }
});
test('reticle does not manufacture a forward vector on a panel without an origin',()=>{
    const {get,s}=fixture();
    s.doc.xr.space=null;
    const d=get(3);
    close(d.up,v(1));assert.equal(d.forward,null);
    assert.equal(get(1).forward,null);
});
