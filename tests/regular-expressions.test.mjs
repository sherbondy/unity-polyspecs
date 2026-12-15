import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

function player(){
    const state=polyScene({v:1,nodes:[],i64:true,regex:true,managedText:true,scheduling:true,collections:true},[]);
    const type='System.Text.RegularExpressions.Regex';
    const call=(t,k,...a)=>state.call(t?.$type||type,k,t,a);
    const pattern=(p,f=0)=>call(null,'.ctor',p,f);
    const all=(s,p,f=0)=>Array.from(call(null,'Matches',s,p,f).values,m=>[m.index,m.value]);
    return {state,pattern,call,all};
}

test('the C# Regex client exercises the installed player profile and Simulator',()=>{
    const p=JSON.parse(readFileSync('Validation/simulator/regex.json'));
    assert.equal(p.packageId,'dev.polyspecs.tests.regex');
    assert.equal(p.errors,0);
    assert.equal(p.signatureVerified,true);
    assert(p.diagnostics.includes('PS337'));
    assert.match(p.checkpoints.at(-1),/53 checks, pattern syntax, captures and replacement PASS$/);
});

test('common syntax matches independent native JS positions across alternatives, empty runs, greedy retries and lookarounds',()=>{
    const {all}=player();
    const patterns=['','(.)','[a-c]*','[^b]*','a+?','a.*?a','a+a','a{0,3}b','(?:ab|a)+b?',
        '(aa|a)+?b','(?=aa)','(?<!a)b+','(?<=a)b(?!b)','(a|b)\\1','\\b\\w+\\b','a|ba|','(a?)*','^(a+)?$',
        '[0-9]+(?:\\.[0-9]+)?','\\d*?','(?:ab?){1,3}b','((.)\\2)+','(ab+?)+a','^|$'];
    const inputs=['12, 4.2', ' aa 123','abc baa ','7',''];
    for(let mask=1;mask<256;mask++)inputs.push(mask.toString(2).slice(1).replaceAll('0','a').replaceAll('1','b'));
    for(const p of patterns)for(const s of inputs){
        const expected=Array.from(s.matchAll(new RegExp(p,'g')),m=>[m.index,m[0]]);
        assert.deepEqual(all(s,p),expected,JSON.stringify({p,s}));
    }
});

test('CLR ordering, captured history, subtractive classes, reverse matching and replacement syntax',()=>{
    const {pattern,call,all}=player();
    const r=pattern('(?<key>[a-z]+):(?<value>\\d)(,(?<value>\\d))*');
    const m=call(r,'Match','a:1,2,3 z:9');
    assert.deepEqual(Array.from(call(r,'GetGroupNames')),['0','1','key','value']);
    assert.deepEqual(Array.from(call(m.groups,'get_Item','value').captures.values,c=>[c.index,c.value]),[[2,'1'],[4,'2'],[6,'3']]);
    assert.equal(call(m,'Result','${key}=$+; $$; $&; $'+"'"),'a=3; $; a:1,2,3;  z:9');
    assert.equal(call(call(m,'NextMatch'),'get_Index'),8);
    assert.deepEqual(all('aaazzz test','[a-z-[aeiou]]+'),[[3,'zzz'],[7,'t'],[9,'st']]);
    assert.deepEqual(all('2-455-6','\\d+',64),[[6,'6'],[2,'455'],[0,'2']]);
    assert.equal(call(pattern('[a-z]+',64),'Replace','chips 1 salsa 2','x',1),'chips 1 x 2');
    assert.deepEqual(Array.from(call(pattern('(,)',64),'Split','a,b,c',2)),['a,b',',','c']);
    const balance='^(?<open>a)+(?<-open>b)+(?(open)(?!))$';
    assert.equal(call(null,'IsMatch','aaabbb',balance),1);
    assert.equal(call(null,'IsMatch','aaabb',balance),0);
});

test('cache, options, bounds and unsupported constructs do not return a successful match',()=>{
    const {pattern,call}=player();
    call(null,'set_CacheSize',0);
    assert.equal(call(null,'get_CacheSize'),0);
    assert.throws(()=>pattern('a',256|64),e=>e.$type==='System.ArgumentOutOfRangeException');
    for(const p of ['[','a{2,1}','*','[b-a]','(x','foo)','(?<d>x)\\k<y>','\\p{unknown}'])
        assert.throws(()=>pattern(p),e=>e.$type==='System.ArgumentException',p);
    assert.throws(()=>call(pattern('a'),'Match','abc',1,4),e=>e.$type==='System.ArgumentOutOfRangeException');
    assert.throws(()=>call(null,'IsMatch',null,'a'),e=>e.$type==='System.ArgumentNullException');
});

test('pathological matches stop with a catchable timeout and the next frame can still run',()=>{
    const {state,call,pattern}=player();
    const input='a'.repeat(80)+'!',p='^(a+)+$';
    assert.throws(()=>call(pattern(p),'Match',input),e=>{
        assert.equal(e.input,input);
        assert.equal(e.pattern,p);
        return state.catches(e,'System.TimeoutException');
    });
    state.tick(1/60);
    assert.equal(call(null,'IsMatch','a','^a$'),1);
});
