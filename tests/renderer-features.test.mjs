import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),U='Rendering.Universal.';
function game(id){
    return play('../Validation/Fixtures/'+id);
}
const close=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<=tolerance,a+' expected '+b);
const pick=(s)=>s.features.output(s.find('Scope'),s.find('Scope').projection);

for(const [label,count] of [['survey',291],['classic',177]]){
    test(label+' follows the Unity camera, culling and pass order three times',()=>{
        const reference=JSON.parse(readFileSync('Validation/Fixtures/'+label+'/reference.json'));
        const expected=reference.callbacks.flat();
        assert.equal(expected.length,count);
        for(const hz of [24,60,90]){
            const g=game(label),s=g.state;
            g.tick(3,1/hz);
            assert.deepEqual(Array.from(s.assets[0].log),expected);
            const result=pick(s);
            assert.equal(result.featureList.size,0);
            const actual=Array.from(result.clear).slice(0,3).map(x=>Math.round(x*255));
            actual.forEach((x,i)=>close(x,reference.rgb[0][i],1));
            assert.equal(s.targets.active,null);
            assert.equal(s.call('Camera','get_current',null,[]),null);
            assert.deepEqual(g.logs,[]);
        }
    });
}

for(const id of ['palettedial','classicdial']){
    test(id+' exports a changing scalar, reuses color buffers and releases owned memory',()=>{
        for(const hz of [24,60,90]){
            const g=game(id),s=g.state,f=s.assets[0];
            assert.equal(s.doc.featureSets.length,1);
            assert.equal(f.material.$range.name,'_Strength');
            let before=null;
            for(const [ticks,amount] of [[13,.21],[34,.82],[36,1],[187,1]]){
                g.tick(ticks,1/hz);
                const m=pick(s).grade;
                close(m[0],1-amount); close(m[1],.81*amount); close(m[4],.06*amount);
                close(m[7],.92*amount); close(m[10],.78*amount); close(m[18],1);
                if(before)assert.equal(m,before);
                if(amount===1)before=m;
                const targets=s.targets.passes();
                const slots=id==='classicdial'?2:1;
                assert.equal(targets.length,slots);
                assert.equal(s.targets.allocated,96*64*slots);
                assert.equal(Object.keys(s.targets.pool).length,slots-1);
            }
            s.call(U+'ScriptableRendererFeature','SetActive',f,[0]);g.tick();
            assert.equal(pick(s).grade,undefined);
            assert.equal(s.targets.passes().length,1);
            s.call(U+'ScriptableRendererFeature','SetActive',f,[1]);g.tick();
            assert.equal(pick(s).grade.length,20);
            s.call(U+'ScriptableRendererFeature','Dispose',f,[]);
            s.call(U+'ScriptableRendererFeature','Dispose',f,[]);
            assert.equal(s.targets.allocated,96*64);
            assert.equal(Object.keys(s.targets.pool).length,0);
            g.tick();
            assert.equal(pick(s).grade,undefined);
            assert.deepEqual(g.logs,[]);
        }
    });
}

test('a material instance has an independent range and rejects unbaked inputs',()=>{
    const g=game('palettedial'),s=g.state,m=s.assets[0].material;
    const clone=s.call('Material','.ctor',null,[m]);
    const read=(x)=>s.call('Material','GetFloat',x,['_Strength']);
    close(read(m),.62);
    s.call('Material','SetFloat',clone,['_Strength',.42]);
    close(read(m),.62);close(read(clone),.42);
    assert.throws(()=>s.call('Material','SetFloat',clone,['_Curve',1]),/Rebuild/);
    assert.throws(()=>s.call('Material','EnableKeyword',m,['SOFT']),/Rebuild/);
    g.tick();
    s.call('Material','SetFloat',m,['_Strength',1.1]);
    assert.throws(()=>g.tick(),/inside its exported range/);
    assert.equal(s.targets.active,null);
    s.call('Material','SetFloat',m,['_Strength',.5]);g.tick();
    close(pick(s).grade[0],.5);
});

test('GL and buffer color clears encode sRGB once and keep alpha linear',()=>{
    const s=game('survey').state;
    for(const rw of [0,1,2]){
        const target=s.call('RenderTexture','.ctor',null,[8,8,0,0,rw]);
        s.targets.select(target);
        for(const command of [false,true]){
            const value=M.color(.114,.5,.9,.45);
            if(command){
                const cmd=s.commands.bufferPool('Get','Color');
                s.call('Rendering.CommandBuffer','ClearRenderTarget',cmd,[false,true,value]);
                s.commands.execute(cmd,s.find('Scope'));
                s.commands.bufferPool('Release',cmd);
            }else s.call('GL','Clear',null,[true,true,value]);
            const expected=rw===1?[29,128,229,115]:[95,188,243,115];
            for(let i=0;i<8*8*4;i++)close(target.cpu[i],expected[i%4],1);
        }
        s.targets.release(target,true);
    }
});

test('custom culling copies planes and distances and rejects a foreign camera',()=>{
    const s=game('survey').state,node=s.find('Scope'),camera=node.components.Camera;
    const p={},slot=s.ref(p,'a'),type='Rendering.ScriptableCullingParameters';
    assert.equal(s.call('Camera','TryGetCullingParameters',camera,[false,slot]),1);
    const clone=M.copy(p.a);
    s.call(type,'SetLayerCullingDistance',clone,[21,1]);
    assert.notEqual(s.call(type,'GetLayerCullingDistance',p.a,[21]),1);
    s.call(type,'set_cullingMask',clone,[1<<21]);
    s.call(type,'SetLayerCullingDistance',clone,[21,40]);
    assert.throws(()=>s.call(type,'GetCullingPlane',clone,[6]),/index/);
    assert.throws(()=>s.call(type,'SetLayerCullingDistance',clone,[32,1]),/out of range/);
    s.features.open(node,node,true);
    try{
        const result=s.features.contextCall('Cull',[clone]);
        assert.deepEqual(Array.from(result.visible,n=>n.name),['Scarlet']);
        s.call(type,'set_cullingMask',clone,[1<<22]);
        assert.deepEqual(Array.from(result.visible,n=>n.name),['Scarlet']);
        assert.deepEqual(Array.from(s.features.contextCall('Cull',[clone]).visible,n=>n.name),['Lemon']);
        assert.throws(()=>s.features.contextCall('Cull',[{...clone,camera:{}}]),/current camera/);
    }finally{s.features.close(node)}
});
