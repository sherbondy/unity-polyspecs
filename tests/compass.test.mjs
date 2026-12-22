import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {inputs,signatures} from '../tools/spatial-value-cases.mjs';
import {compass,verifyCompass,compareCompass,verifyCompassBits} from '../tools/compass-measures.mjs';

const file=name=>readFileSync(new URL('../Validation/'+name,import.meta.url));
const proof=JSON.parse(file('simulator/compass.json'));
const bytes=file('compass.bin.gz');
const entries=compass.pages.flat();

test('Spatial and color APIs exercise every public overload in the selected player types',()=>{
    const core=JSON.parse(file('engine-api67.json')).modules['UnityEngine.CoreModule'];
    const types=`Vector2 Vector3 Vector4 Quaternion Color Color32 ColorUtility Matrix4x4 Mathf
        Vector2Int Vector3Int Pose Plane Bounds BoundsInt BoundsInt+PositionEnumerator RectInt
        RectInt+PositionEnumerator Rect Ray Ray2D Resolution RangeInt RefreshRate`.split(/\s+/);
    const keys=types.flatMap(type=>core['UnityEngine.'+type].map(([method])=>'UnityEngine.'+type+'::'+method));
    assert.equal(types.length,24);
    assert.equal(inputs,10);
    assert.equal(signatures.length,1060);
    assert.equal(compass.pages.length,67);
    assert.deepEqual(entries.map(e=>e.type+'::'+e.signature).toSorted(),keys.toSorted());
    const stats=verifyCompass(proof,bytes);
    assert.equal(stats.signatures,1060);
    assert.equal(stats.calls,10600);
    assert.equal(stats.types,24);
    assert.equal(stats.values,55967);
    assert(stats.exact<=stats.values&&stats.exact>0);
    const hits=verifyCompassBits(proof.callIndex,proof.usage);
    assert(hits.bindings>0&&hits.managed>0&&hits.bindings+hits.managed===entries.length);
});

test('A by-value overload cannot stand in for the readonly-reference overload',()=>{
    const select=(name,byRef)=>entries.findIndex(x=>x.owner==='Vector3'&&x.name===name&&x.signature.includes('&')===byRef);
    const calls=Buffer.from(proof.callIndex,'base64');
    for(const method of ['SignedAngle','Cross','Dot']){
        const direct=select(method,false),readonly=select(method,true);
        assert(direct>=0&&readonly>=0);
        const bad=Buffer.from(calls);
        bad.writeUInt16LE(calls.readUInt16LE(direct*2),readonly*2);
        assert.throws(()=>verifyCompassBits(bad.toString('base64'),proof.usage),/duplicated execution/);
    }
});

test('A change to a ref/out write or a single character invalidates the recorded pair',()=>{
    const pair=gunzipSync(bytes,{maxOutputLength:2*1024*1024});
    const reference=pair.subarray(0,pair.length/2),actual=pair.subarray(pair.length/2);
    let position=4;
    const lanes=new Map();
    for(const page of compass.pages){
        const start=position+4*(1+page.length);
        let end=0;
        for(let i=0;i<page.length;i++){
            const {owner,name}=page[i];
            const last=end;
            end=actual.readInt32LE(position+4+4*i);
            if(owner==='Plane'&&name==='Raycast'||owner==='ColorUtility'&&name==='TryParseHtmlString'||
               owner==='Quaternion'&&name==='ToAngleAxis'||owner==='Vector3'&&name==='SmoothDamp'||
               owner==='Matrix4x4'&&name==='ToString'){
                assert(end-last>1);
                lanes.set(owner,start+8*(end-1));
            }
        }
        position=start+8*end;
    }
    assert.equal(lanes.size,5);
    for(const [owner,at] of lanes){
        const damaged=Buffer.from(actual);
        const x=damaged.readDoubleLE(at);
        assert(Number.isFinite(x));
        damaged.writeDoubleLE(x+(owner==='Matrix4x4'?1e-9:1),at);
        assert.throws(()=>compareCompass(reference,damaged),/lane/,owner);
    }
});
