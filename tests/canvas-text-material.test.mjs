import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

test('Canvas text and Graphic share one UI/Default material per player',()=>{
    for(const textFirst of [true,false]){
        const fixture=()=>polyScene({v:1,nodes:[],ui:true,canvasApi:true,materialOps:true,graphicMeshes:true,mutableMeshes:[]},[]);
        const state=fixture(),other=fixture();
        const material=(s,text)=>s.call('Canvas',text?'GetDefaultCanvasTextMaterial':'GetDefaultCanvasMaterial',null,[]);
        const first=material(state,textFirst);
        assert.equal(material(state,!textFirst),first);
        assert.equal(state.call('UI.Graphic','get_defaultGraphicMaterial',null,[]),first);
        assert.equal(first.name,'Default UI Material');
        assert.equal(state.call('Material','get_renderQueue',first,[]),3000);
        const shader=state.call('Material','get_shader',first,[]);
        assert.equal(shader.name,'UI/Default');
        assert.equal(shader,state.call('Shader','Find',null,['UI/Default']));
        assert.notEqual(material(other,textFirst),first);
        assert.notEqual(state.call('Canvas','GetETC1SupportedCanvasMaterial',null,[]),first);
    }
});
