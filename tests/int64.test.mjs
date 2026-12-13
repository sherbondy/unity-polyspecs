import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

const {i64}=play('../Validation/Fixtures/grid').state;
const signed=n=>BigInt.asIntN(64,n);
const unsigned=n=>BigInt.asUintN(64,n);
const load=n=>i64.make(Number(BigInt.asUintN(32,n)),Number(signed(n)>>32n));
function compare(result,wanted,op=''){
    assert.equal(i64.string(result),signed(wanted).toString(),op);
    assert.equal(i64.string(result,true),unsigned(wanted).toString(),op);
    assert.equal(i64.string(result,true,'X16'),unsigned(wanted).toString(16).toUpperCase().padStart(16,'0'),op);
}
const edges=[0n,1n,-1n,0xffffffffn,0x100000000n,0x1fffffffffffffn,-0x20000000000000n,
    0x7fffffffffffffffn,0x8000000000000000n,0xcdef125634789010n];
test('ES2019 integer operations agree with a 64-bit BigInt oracle at carry, sign and precision boundaries',()=>{
    for(const a of edges){
        compare(load(a),a);compare(i64.neg(load(a)),-a);
        for(const n of [0,1,16,31,32,33,62,63,64,65]){
            const distance=BigInt(n&63);
            compare(i64.op('shl',load(a),n),a<<distance);
            compare(i64.op('shr',load(a),n),signed(a)>>distance);
            compare(i64.op('shr.un',load(a),n),unsigned(a)>>distance);
        }
    }
});
test('64-bit division, products, bitmasks, comparisons and wrapping match exact arithmetic',()=>{
    let seed=0x2343408c9ddfd0e2n;
    const random=()=>seed=unsigned(seed*6364136223846793005n+1n);
    for(const [l,r] of [...edges.flatMap(a=>edges.map(b=>[a,b])),...Array.from({length:512},()=>[random(),random()])]){
        const a=signed(l),b=signed(r),x=load(a),y=load(b);
        const entries={add:a+b,sub:a-b,mul:a*b,and:a&b,xor:a^b,or:a|b};
        if(b!==0n){
            entries['div.un']=unsigned(a)/unsigned(b);entries['rem.un']=unsigned(a)%unsigned(b);
            if(!(a===-0x8000000000000000n&&b===-1n)){entries.div=a/b;entries.rem=a%b}
        }
        for(const [op,wanted] of Object.entries(entries))compare(i64.op(op,x,y),wanted,op);
        assert.equal(i64.op('cgt.un',x,y),unsigned(a)>unsigned(b));
        assert.equal(i64.op('clt',x,y),a<b);
        assert.equal(i64.op('ceq',x,y),a===b);
    }
    assert.throws(()=>i64.op('div',load(20n),0),/Division by zero/);
    assert.throws(()=>i64.op('div',load(1n<<63n),-1),/overflow/);
});

test('Unity C# long and ulong code agrees with the IL export including negative quotients and hex formatting',()=>{
    const expected=JSON.parse(readFileSync(new URL('../Validation/Fixtures/bits/reference.json',import.meta.url)));
    const app=play('../Validation/Fixtures/bits');
    app.tick(2);
    const actual=app.script('BitProbe');
    for(const [key,value] of Object.entries(expected))
        assert.equal(typeof value==='boolean'?!!actual[key]:actual[key],value,key);
});
