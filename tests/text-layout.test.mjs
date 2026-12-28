import {polyScene} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

function editor(program=[],textLayout=true){
    const s=polyScene({v:1,nodes:[],imgui:{},ui:true,textLayout},program);
    const {edit,call}=s.imgui;
    const style=call('GUIStyle','.ctor',null,[]);
    style.fontSize=20;style.alignment=0;
    const geometry=(text,width=500)=>edit('IMGUITextHandle','GetTextHandle',null,
        [style,{x:0,y:0,width,height:200},text+'\u200b',{},false]);
    const at=(h,x,y)=>edit('TextHandle','GetCursorIndexFromPosition',h,[{x,y},true]);
    return {style,geometry,at,edit,call,s};
}

test('TextCore receives UTF-16 ranges in code-point order with a final zero-width caret',()=>{
    const {geometry,at,edit}=editor(),t=geometry('a😊b\n鹿');
    const info=edit('TextHandle','get_textInfo',t,[]);
    assert.equal(info.characterCount,6);
    assert.deepEqual(Array.from(info.textElementInfo,g=>[g.character,g.index,g.stringLength,g.lineNumber]),[
        [97,0,1,0],[128522,1,2,0],[98,3,1,0],[10,4,1,0],[40575,5,1,1],[8203,6,1,1]
    ]);
    assert.deepEqual(Array.from(info.lineInfo,l=>[l.firstCharacterIndex,l.lastCharacterIndex]),[[0,3],[4,5]]);
    assert.equal(at(t,0,0),0);assert.equal(at(t,20,10),2);
    assert.equal(at(t,100,10),3);assert.equal(at(t,100,38),5);
    assert.equal(at(geometry(''),200,2),0);
    assert.equal(edit('TextHandle','get_preferredSize',t,[]).y,40);
});

test('Wrapped rich links retain their source range and hit area on both lines',()=>{
    const {geometry,style,edit,s}=editor();
    style.wordWrap=true;
    const t=geometry('<link="crew">Abcd</link>',22);
    assert.equal(t.info.lineCount,2);
    const list=['no hit'],out=s.ref(list,0);
    for(const y of [1,22]){
        assert.equal(edit('IMGUITextHandle','HasClickedOnLink',t,[{x:9,y},out]),1);
        assert.equal(list[0],'crew');
    }
    assert.equal(edit('IMGUITextHandle','HasClickedOnLink',t,[{x:35,y:1},out]),0);
    assert.equal(list[0],'');
    const anchor=geometry('<a href="https://polyspecs.dev">Open</a>',90);
    assert.equal(edit('IMGUITextHandle','HasClickedOnHREF',anchor,[{x:4,y:14},out]),1);
    assert.equal(list[0],'https://polyspecs.dev');
    assert.equal(anchor.info.textElementInfo[0].index,'<a href="https://polyspecs.dev">'.length);
    assert.equal(edit('GUIStyle','GetHyperlinkRects',style,[t,t.rect]).length,2);
});

test('Text wrappers share the local copy buffer, support silent updates and dispatch GUIContent changes once',()=>{
    let events=0;
    const a=editor([()=>events++]),b=editor(),handler={id:0};
    const c=a.call('GUIContent','.ctor',null,['start']);
    a.edit('GUIContent','add_OnTextChanged',c,[handler]);
    a.edit('GUIContent','SetTextWithoutNotify',c,['first']);
    assert.equal(a.edit('GUIContent','get_textWithWhitespace',c,[]),'first\u200b');
    assert.equal(events,0);
    a.call('GUIContent','set_text',c,['second']);
    a.call('GUIContent','set_text',c,['second']);
    assert.equal(events,1);
    a.edit('GUIContent','remove_OnTextChanged',c,[handler]);
    a.call('GUIContent','set_text',c,['other']);
    assert.equal(events,1);
    a.edit('StytemCopyBuffer','set_systemCopyBuffer',null,['copy']);
    assert.equal(a.call('GUIUtility','get_systemCopyBuffer',null,[]),'copy');
    assert.equal(b.edit('StytemCopyBuffer','get_systemCopyBuffer',null,[]),'');
});

test('Text selection resolves face and fallback glyphs independently of UTF-16 cursor ranges',()=>{
    const {geometry,edit,style}=editor([],{
        default:[0x20,0x7e],fallback:[0x390,0x3ff,0x6f22,0x6f22],
        fonts:{27:[0x61,0x7a,0x1f600,0x1f64f]}
    });
    const measure=()=>Array.from(edit('TextHandle','get_textInfo',geometry('AΩ漢😊\u0378z'),[]).textElementInfo,
        e=>[e.character,e.index,e.stringLength]);
    const box=0x25a1;
    assert.deepEqual(measure(),[[65,0,1],[937,1,1],[28450,2,1],[box,3,2],[box,5,1],[122,6,1],[8203,7,1]]);
    style.font={id:27};
    assert.deepEqual(measure(),[[box,0,1],[937,1,1],[28450,2,1],[128522,3,2],[box,5,1],[122,6,1],[8203,7,1]]);
});
