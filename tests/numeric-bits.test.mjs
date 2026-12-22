import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=['numericHashes','mathematics']
    .map(file=>readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/'+file+'.js',import.meta.url),'utf8'))
    .join('\n')+'\npolyNumerics';

function numbers(canonical){
    // Model a JS host which writes only the positive quiet NaN to raw storage.
    const f32=function(buffer){
        const view=new Float32Array(buffer);
        return new Proxy(view,{set(t,k,v){t[k]=Number.isNaN(v)?NaN:v;return true}});
    };
    class Bytes extends DataView{
        setFloat64(offset,n,le){super.setFloat64(offset,Number.isNaN(n)?NaN:n,le)}
    }
    const api=runInNewContext(source,canonical?{Float32Array:f32,DataView:Bytes}:{});
    const numericHashes={Double:[[0],[1]],Single:[[0],[1]]};
    const n=api({}, {doc:{numericHashes}}).call;
    return (name,type,x)=>n('math',name,null,[x],'UInt32',type);
}

test('Unity NaN bitcasts and folded hashes on sign-preserving and canonicalizing JS hosts',()=>{
    for(const canonical of [false,true]){
        const call=numbers(canonical);
        for(const [value,bits,folded] of [[-NaN,0xffc00000,0xfff80000],[-0,0x80000000,0x80000000],
            [0,0,0],[1,0x3f800000,0x3ff00000],[Infinity,0x7f800000,0x7ff00000],[-Infinity,0xff800000,0xfff00000]]){
            assert.equal(call('asuint','Single',value),bits);
            assert.equal(call('hash','Single',value),bits);
            assert.equal(call('hash','Double',value),folded);
        }
        assert.equal(call('hash','Double',Number.MIN_VALUE),1);
        assert.equal(call('asuint','Single',2**-149),1);
    }
});
