// Keep scene identity and known source failures explicit. An aggregate
// count could otherwise trade a new compile failure for a repaired asset.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {matchingPipeline} from './unity-version.mjs';

export const examples={
    'XR Hands 1.10.0':['HandVisualizer','Gestures'],
    'XR Interaction Toolkit 3.7.0':['Starter Assets','Hands Interaction Demo','World Space UI','Spatial Keyboard'],
    'Gem Hunter Match':['Init','Main','Level1','Level2','Level3'],
    'Happy Harvest':['Loader','MainMenu','Farm_Outdoor','House_Interior']
};

export function installedSDK(){
    const dir='Playground/Packages/com.polyspecs.bridge/';
    const release=JSON.parse(readFileSync(dir+'package.json')).version;
    const bindings=createHash('sha256').update(readFileSync(dir+'Runtime~/bindings.json')).digest('hex');
    return {release,bindings};
}

export function checkRows(rows,onlyXR=false){
    const expected=new Set();
    for(const [sample,names] of Object.entries(examples)){
        if(onlyXR&&!sample.startsWith('XR '))continue;
        for(const name of names)expected.add(sample+'/'+name);
    }
    for(const {sample,scene,objects,methods,missing,errors,warnings,diagnostics,failures} of rows){
        const key=sample+'/'+scene;
        assert(expected.delete(key),'Unexpected or duplicate sample '+key);
        for(const n of [objects,methods,missing,errors,warnings])assert(Number.isSafeInteger(n)&&n>=0,key);
        assert(objects>0&&methods>0,'Empty analysis for '+key);
        for(const [group,total] of [[diagnostics,errors+warnings],[failures,errors]]){
            let count=0;
            for(const [id,n] of Object.entries(group)){
                assert(/^PS\d{3}$/.test(id)&&Number.isInteger(n)&&n>0&&n<=diagnostics[id],key);
                count+=n;
            }
            assert.equal(count,total,key);
        }
        assert(!diagnostics.PS154,'Missing baked VFX frames for '+key);
        // The unedited outdoor scene contains one missing component.
        // Never allow another error under that exception, even in this scene.
        if(key==='Happy Harvest/Farm_Outdoor'&&missing===1){
            assert.equal(errors,1,key);
            assert.deepEqual(failures,{PS200:1},key);
        }else{
            assert.equal(missing,0,'Missing component in '+key);
            assert.equal(errors,0,key+' failed with '+JSON.stringify(failures));
        }
    }
    assert.equal(expected.size,0,'Missing analysis for '+[...expected].join(', '));
}

export function verifySamples(data){
    assert.equal(data.mode,'Standalone');
    const {release,bindings}=installedSDK();
    assert.equal(data.release,release,'Run the scene checks with the current package');
    assert.equal(data.bindings,bindings,'Scene checks used a different binding inventory');
    assert.equal(matchingPipeline(data.unity,[data.urp]),data.urp);
    return checkRows(data.rows);
}
