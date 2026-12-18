import {polyScene} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

// Unity 6000.7.1f1, identical results from unityjit-macos and unityaot-macos.
// key, string.GetHashCode(), StringComparer.OrdinalIgnoreCase.GetHashCode(key)
const samples=[
    ["",371857150,371857150],
    ["--",1214590000,814267899],
    ["--paint",-573316760,-2110205742],
    ["--p-2",-213951517,-1810028803],
    ["x",372029398,1458869212],
    ["\u0000",371857150,-835684896],
    ["b\u0000",372029376,-1599953957],
    ["a\u0000b",372029373,2085853463],
    ["--z\u0000q",1220271514,1808823386],
    ["🪐",1818525828,-1965177808],
    ["Å",-647115281,-260470701],
    ["Straße",-950420924,1019052427],
    ["İIıi",265248253,-1093010204],
    ["é\ud800z\udc00",-1827330321,1757758754],
    ["ß",372029299,638498148],
    ["Σσς",998559042,1868813967],
    ["a\u0000bc\u0000é",372029373,1970759491],
    ["hello",-327419862,181837210],
    ["HELLO",1319774346,181837210]
];
const state=managedText=>polyScene({v:1,nodes:[],types:{},collections:true,
    valueContracts:true,comparisons:true,textConversion:true,managedText,
    charUpper:{233:201,963:931,105:73,97:65,101:69,98:66,99:67,115:83,116:84,114:82,122:90}},[]);

for(const managed of [false,true])test('Unity UTF-16 hashes through strings, objects and comparers, managedText='+managed,()=>{
    const S=state(managed),api=S.comparisons,type='System.String';
    const read=method=>api.call(type,'string',method,null,[]);
    const insensitive=read('get_OrdinalIgnoreCase'),ordinal=read('get_Ordinal');
    const standard=api.standard(type,'equality');
    for(const [s,result,folded] of samples){
        assert.equal(S.call(type,'GetHashCode',s,[]),result);
        assert.equal(S.call('System.Object','GetHashCode',s,[]),result);
        assert.equal(api.call(type,'equality','GetHashCode',standard,[s]),result);
        assert.equal(api.call(type,'string','GetHashCode',ordinal,[s]),result);
        assert.equal(api.call(type,'string','GetHashCode',insensitive,[s]),folded);
    }
    assert.throws(()=>S.call(type,'GetHashCode',null,[]),{$type:'System.NullReferenceException'});
    assert.throws(()=>api.call(type,'string','GetHashCode',ordinal,[null]),{$type:'System.ArgumentNullException'});
    assert.equal(api.call(type,'equality','GetHashCode',standard,[null]),0);
    const dict=api.index(type,ordinal);
    const left=dict.locate('a',true),right=dict.locate('a\0b',true);
    assert.equal(left.code,right.code);
    assert.notEqual(left,right);
    dict.remove(left);
    assert.equal(dict.locate('a\0b',false),right);
    assert.equal(dict.locate('a',false),null);
    const folded=api.index(type,insensitive);
    assert.equal(folded.locate('hello',true),folded.locate('HELLO',false));
});

test('built-in text encodings combine code pages, fallback hashes and BOM settings',()=>{
    const s=state(true),f=s.textConversion;
    const pages={UTF8:744068748,ASCII:744078789,Unicode:744004950,UTF32:744015750,BigEndianUnicode:744004959};
    for(const [name,value] of Object.entries(pages)){
        const enc=f('Encoding','get_'+name,null,[],'array');
        assert.equal(f('Encoding','GetHashCode',enc,[],'array'),value,name);
    }
});

test('an Encoding through Object, EqualityComparer and dictionaries uses its concrete policy',()=>{
    const s=state(true),f=s.textConversion;
    const kind='System.Text.Encoding',object='System.Object';
    const hash=x=>s.call(object,'GetHashCode',x,[]);
    const same=(x,y)=>s.call(object,'Equals',x,[y]);
    const strict=f('UTF8Encoding','.ctor',null,[false,true]);
    const latin=f('Encoding','GetEncoding',null,[28591]);
    assert.equal(hash(strict),66534);
    assert.equal(hash(strict.encode),654);
    assert.equal(hash(strict.decode),879);
    assert.equal(hash(latin),85773);
    assert.equal(hash(latin.encode),28591);
    assert.equal(hash(latin.decode),28591);
    assert.equal(same(strict.encode,strict.decode),0);
    const replacement=f('EncoderReplacementFallback','.ctor',null,['']);
    assert.equal(same(strict.encode,replacement),0);
    assert.throws(()=>f('DecoderReplacementFallback','.ctor',null,['\ud800']),{$type:'System.ArgumentException'});
    const clone=f('Encoding','Clone',latin,[]);
    assert.equal(hash(clone),hash(latin));
    assert.equal(same(latin,clone),1);
    const map=s.comparisons.index(kind,null);
    const token=map.locate(latin,true);
    assert.equal(map.locate(clone,false),token);
    f('Encoding','set_EncoderFallback',clone,[replacement]);
    assert.equal(same(latin,clone),0);
    assert.equal(map.locate(clone,false),null);
    const one=f('EncoderFallback','get_ReplacementFallback',null,[]);
    assert.equal(one,f('Encoding','get_ASCII',null,[]).encode);
    assert.equal(f('Encoding','get_Default',null,[]),f('Encoding','get_UTF8',null,[]));
});

test('Latin-1 best fits and UTF-32 worst-case buffers honor explicit replacements',()=>{
    const s=polyScene({v:1,nodes:[],types:{},valueContracts:true,textConversion:true,latin1BestFit:'ĀAāa—-'},[]);
    const f=s.textConversion;
    const policy=(side,text)=>f(side+'ReplacementFallback','.ctor',null,[text]);
    const encode=policy('Encoder','!'),decode=policy('Decoder','oops');
    const make=(page,...rest)=>f('Encoding','GetEncoding',null,[page,...rest]);
    const convert=encoding=>Array.from(f('Encoding','GetBytes',encoding,['Āā—€Ω🪐'],'array'));
    assert.deepEqual(convert(make(28591)),[65,97,45,63,63,63,63]);
    assert.deepEqual(convert(make(28591,encode,decode)),Array(7).fill(33));
    for(const page of [12000,12001]){
        for(const [size,expected] of [[0,[2,3,4,6]],[2,[2,3,4,6]],[3,[3,4,6,9]],[4,[4,6,8,12]]]){
            const wide=make(page,encode,policy('Decoder','x'.repeat(size)));
            assert.deepEqual([0,2,5,8].map(n=>f('Encoding','GetMaxCharCount',wide,[n])),expected);
        }
    }
});
