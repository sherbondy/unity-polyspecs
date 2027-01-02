import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

test('Single equality, ordering and hashing agree for JSON fields, refs, generics and boxes',()=>{
    const s=polyScene({v:1,types:{},nodes:[],collections:true,values:true,comparisons:true,valueContracts:true},[]);
    const T='System.Single',D='System.Double',c=s.comparisons;
    // The light's inner angle is serialized in decimal. IL loads the
    // other operand from a copied VisibleLight as an IEEE binary32.
    const samples=[21.8020821,0.1,-0.00000000001,16777217,1e-50,-1e-50,-0,NaN,Infinity,-Infinity];
    for(const value of samples){
        const owner={angle:value};
        const address=s.ref(owner,'angle'),f=Math.fround(value),box=s.boxes.wrap(T,f);
        for(const [a,b] of [[address,f],[s.ref([f],0),value]]){
            assert.equal(s.call(T,'Equals',a,[b],'',T,T),1);
            assert.equal(s.call(T,'CompareTo',a,[b],'',T,T),0);
            assert.equal(s.call(T,'GetHashCode',a,[]),s.call(T,'GetHashCode',s.ref([f],0),[]));
        }
        assert.equal(s.call(T,'Equals',address,[box],'','System.Object'),1);
        assert.equal(s.call(T,'Equals',address,[s.boxes.wrap(D,f)],'','System.Object'),0);
        assert.equal(c.equal(T,null,value,f),true);
        assert.equal(c.compare(T,null,value,f),0);
        assert.equal(c.hash(T,null,value),c.hash(T,null,f));
        if(Number.isFinite(value)&&value!==f){
            assert.equal(c.equal(D,null,value,f),false);
            assert.notEqual(c.compare(D,null,value,f),0);
        }
        assert.ok(Object.is(owner.angle,value),'reading an address must not rewrite its field');
    }
    assert.equal(c.equal(T,null,1,1+2**-23),false);
    assert.equal(c.compare(T,null,NaN,-Infinity),-1);
    assert.equal(c.compare(T,null,Infinity,NaN),1);
});
