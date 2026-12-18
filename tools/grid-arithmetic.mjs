import {readFileSync} from 'node:fs';
import {polyScene} from './runtime.mjs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

// Compare all bits, with a single sentinel for NaN payloads. Inputs
// originate in Unity's managed player, outside the standalone runtime.
export function checkGrid(source){
    const s=polyScene({v:1,types:{},nodes:[],values:true},[]);
    const call=(type,name,x,...args)=>s.call(type,name,x,args);
    const vec2='Vector2Int',vec3='Vector3Int',rect='RectInt',bounds='BoundsInt';
    const bytes=new DataView(new ArrayBuffer(4));
    const rows=source.trim().split(/\r?\n/);
    const failures=new Map();
    let compared=0;
    for(const [index,line] of rows.entries()){
        const [x,y,z,h,j,k,...expected]=line.split(' ').map(Number);
        const actual=[];
        const u={x,y},w={x:h,y:j},a={x,y,z},b={x:h,y:j,z:k};
        const point=p=>actual.push(p.x,p.y,p.z);
        const pair=p=>actual.push(p.x,p.y);
        const single=value=>{
            bytes.setFloat32(0,value,true);
            actual.push(Number.isNaN(value)?2147483647:bytes.getInt32(0,true));
        };
        const region=(type,v,add)=>{
            for(const field of ['position','size','min','max'])add(call(type,'get_'+field,v));
            const center=call(type,'get_center',v);
            single(center.x);single(center.y);
            if(type===bounds)single(center.z);
            actual.push(call(type,'GetHashCode',v));
        };
        const r=call(rect,'.ctor',null,u,w);
        const box=call(bounds,'.ctor',null,a,b);
        const areas=()=>{region(rect,r,pair);region(bounds,box,point)};
        for(const name of ['GetHashCode','get_sqrMagnitude']){
            actual.push(call(vec2,name,u),call(vec3,name,a));
        }
        single(call(vec2,'get_magnitude',u));single(call(vec3,'get_magnitude',a));
        single(call(vec2,'Distance',null,u,w));single(call(vec3,'Distance',null,a,b));
        pair(call(vec2,'Scale',null,u,w));point(call(vec3,'Scale',null,a,b));
        const v={...u},p={...a};
        call(vec2,'Scale',v,w);call(vec3,'Scale',p,b);pair(v);point(p);
        areas();
        call(rect,'set_xMin',r,w.y);call(rect,'set_yMax',r,u.x);
        call(bounds,'set_yMax',box,b.z);call(bounds,'set_zMin',box,a.x);
        areas();
        call(rect,'SetMinMax',r,w,u);call(bounds,'SetMinMax',box,b,a);
        areas();
        call(rect,'ClampToBounds',r,call(rect,'.ctor',null,-6,-8,20,16));
        call(bounds,'ClampToBounds',box,call(bounds,'.ctor',null,5,-1,-7,11,8,16));
        areas();
        const f=call(vec3,'op_Implicit',null,a);
        single(f.x);single(f.y);single(f.z);
        point(call(vec3,'RoundToInt',null,f));
        assert.equal(actual.length,132);
        assert.equal(actual.length,expected.length);
        for(let i=0;i<actual.length;i++){
            compared++;
            if(expected[i]!==actual[i]){
                if(!failures.has(i))failures.set(i,{index,expected:expected[i],actual:actual[i],count:0});
                failures.get(i).count++;
            }
        }
    }
    assert.equal(rows.length,1024);
    if(failures.size)throw Error('Grid comparison failed in columns '+JSON.stringify(Array.from(failures)));
    return {rows:rows.length,compared};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const path=process.argv[2]||'Playground/Builds/Captures/grid-arithmetic.log';
    console.log(checkGrid(readFileSync(path,'utf8')));
}
