import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fixes} from '../docs/diagnostics.mjs';

function identifiers(pkg){
    const root='Playground/Packages/com.polyspecs.'+pkg+'/Editor',codes=new Set();
    for(const file of readdirSync(root,{recursive:true})){
        if(!file.endsWith('.cs'))continue;
        const source=readFileSync(join(root,file),'utf8');
        for(const [,code] of source.matchAll(/"(PS\d{3,4})"/g))codes.add(code);
    }
    return codes;
}

test('each package has actionable diagnostic links and shares only the XR Origin check',()=>{
    const bridge=identifiers('bridge'),xr=identifiers('xr');
    assert(bridge.has('PS494')&&bridge.has('PS495')&&xr.has('PS487'));
    for(const k of new Set([...bridge,...xr])){
        assert.equal(typeof fixes[k],'string',k);
        assert(fixes[k].length>16,k);
    }
    assert.deepEqual([...bridge].filter(k=>xr.has(k)),['PS415']);
    assert.match(fixes.PS415,/XR Origin/);
    assert.match(fixes.PS487,/XR Target Filter/);
    assert.match(fixes.PS494,/Physics Core 2D/);
    assert.match(fixes.PS495,/Custom Render Texture/);
});
