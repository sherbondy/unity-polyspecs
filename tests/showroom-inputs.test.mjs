import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {stageInputs} from '../tools/showroom-inputs.mjs';

test('sample staging pins the source, leaves changed input alone and refuses redirected paths',t=>{
    const root=realpathSync(mkdtempSync(join(tmpdir(),'polyspecs-inputs-')));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const fixture=(file,data)=>{
        const f=join(root,file);
        mkdirSync(dirname(f),{recursive:true});
        writeFileSync(f,data);
        return createHash('sha256').update(data).digest('hex');
    };
    function install(name,version){
        const d='Library/PackageCache/'+name+'@sample';
        fixture(d+'/package.json',JSON.stringify({name,version}));
        return d+'/Samples~/';
    }
    const input=install('com.unity.inputsystem','6.7.0');
    const xr=install('com.unity.xr.interaction.toolkit','3.7.0');
    const font='Assets/TextMesh Pro/Resources/Font.asset';
    const scene='Assets/Samples/SimpleDemo/scene.unity';
    const helper='Assets/Samples/XRStarter/XRPokeFollowAffordance.cs.meta';
    const paths={
        [scene]:fixture(input+'SimpleDemo/scene.unity','sample'),
        [helper]:fixture(xr+'Starter Assets/Scripts/XRPokeFollowAffordance.cs.meta','meta'),
        [font]:fixture(font,'font')
    };
    assert.throws(()=>stageInputs(root,paths),/Missing input/);
    assert.throws(()=>stageInputs(root,{...paths,[helper]:paths[scene]},true),/Wrong package source/);
    assert(!existsSync(join(root,scene)));
    assert.throws(()=>stageInputs(root,{'Assets/Samples/../temp':paths[helper]},true));
    if(process.platform!=='win32'){
        const link=join(root,'Assets/Samples');
        symlinkSync(join(root,'missing'),link);
        assert.throws(()=>stageInputs(root,paths,true));
        rmSync(link);
        symlinkSync(join(root,'Assets/TextMesh Pro'),link);
        assert.throws(()=>stageInputs(root,paths,true));
        rmSync(link);
    }
    assert.equal(stageInputs(root,paths,true),2);
    assert.equal(stageInputs(root,paths),0);
    assert.equal(stageInputs(root,paths,true),0);
    fixture(scene,'local');
    assert.throws(()=>stageInputs(root,paths,true),/Changed input/);
    assert.equal(readFileSync(join(root,scene),'utf8'),'local');
    fixture('Temp/UnityLockfile','busy');
    assert.throws(()=>stageInputs(root,paths,true),/Close/);
});
