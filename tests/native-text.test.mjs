import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
import {verifyLayout} from '../tools/text-layout.mjs';
import {frameSummary} from '../Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

test('Signed score and physics trials use the checked-in traces and intact frame logs',()=>{
    for(const label of ['scorecard','basin']){
        const p=JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
        assert.equal(p.packageId,'dev.polyspecs.tests.'+label);
        assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<=25_000_000);
        assert.equal(p.errors+p.warningCount,0);
        assert.match(p.unity,/^6000\.7\./);
        const r=p.comparison;
        assert.match(r.reference,/^[a-f0-9]{64}$/);
        assert.equal(Object.keys(r.sources).length,3);
        for(const [key,hash] of Object.entries(r.sources)){
            assert.match(key,/^(?:Runtime|Interop|Editor)\/[A-Za-z]+\.(?:js|cs)$/);
            assert.equal(createHash('sha256').update(readFileSync('Validation/'+key)).digest('hex'),hash);
        }
        if(label==='scorecard'){
            const run={source:p.runner,clock:r.clock,entries:r.entries};
            assert(r.maxError>=0&&r.maxError<=.1);
            assert.deepEqual(r.summary,frameSummary(run));
            assert.deepEqual(r.updates,frameSummary(run,{skip:63,count:300}));
            for(const expected of ['8 captions, 80 values matched Unity PASS','30 scoreboard updates PASS'])
                assert(p.checkpoints.includes('Score Card | '+expected));
        }else{
            assert.deepEqual([r.count,r.used,r.overloads],[56,147,47]);
            assert(r.peakMicrons>=0&&r.peakMicrons<=1000);
            assert(p.checkpoints.some(line=>line.endsWith('peak '+r.peakMicrons+' um PASS')));
        }
    }
});

function setup(){
    const S=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        fontEngine:{faces:[]},textCore:true,spans:true,buffers:true,imgui:true,
        categories:[0,32*32+11,33*32+24,65*32,91*32+24,97*32+1,123*32+24,768*32+5,880*32+1]},[],{});
    const call=(t,n,x,...args)=>S.call('TextCore.Text.'+t,n,x,args);
    const generate=(name,...args)=>call('TextGenerationInfo',name,null,...args);
    const h=generate('Create',1);
    const edit=(name,...args)=>call('TextEditingService',name,null,h,...args);
    const select=(name,...args)=>call('TextSelectionService',name,null,h,...args);
    const owner={$asset:true,m_GlyphTable:[],m_CharacterTable:[]};
    for(const ch of ' AB…'){
        const id=ch.charCodeAt(0);
        owner.m_GlyphTable.push({m_Index:id,m_Scale:1,m_Metrics:{m_Width:8,m_Height:8,
            m_HorizontalAdvance:ch==='B'?12:8,m_HorizontalBearingX:0,m_HorizontalBearingY:8}});
        owner.m_CharacterTable.push({m_Unicode:id,m_GlyphIndex:id});
    }
    const face={m_PointSize:16,m_Scale:1,m_LineHeight:16,m_AscentLine:12,m_DescentLine:-4,m_TabWidth:8};
    const font=call('FontAsset','CreateNativeFontAsset',null,face,null,null,'',S.entityId(owner),[],[],[],0,0,0,0,4,0,owner);
    const lib=call('TextLib','.ctor',null,[]);
    const config={screenWidth:300*64,screenHeight:240*64,fontSize:16*64,wordWrapEnabled:true,
        fontAsset:font,richTextEnabled:true,textSettings:call('TextSettings','get_nativeTextSettings',{}),
        color:{r:255,g:255,b:255,a:255},fontWeight:400,pixelsPerPointFixed64:64};
    function layout(buffer,n,info){
        S.call('TextCore.NativeTextGenerationSettings','SetTextBuffer',config,[buffer,n]);
        return call('TextLib','GenerateText',lib,config,h,S.ref(info,'cached',0));
    }
    return {S,owner,select,edit,h,generate,call,config,layout,font};
}

test('The host comparison covers both glyph output and UTF-16 editing operations',()=>{
    const t=verifyLayout();
    assert.throws(()=>verifyLayout({...t,errors:1}));
    assert.throws(()=>verifyLayout({...t,sources:{}}));
    assert.throws(()=>verifyLayout({...t,layout:{...t.layout,peak:1}}));
});

test('Text generation handles reject invalid buffers and invalidate old layout metrics',()=>{
    const {S,h,config,layout,generate,call,owner,font}=setup();
    const a=S.buffers.make('Unity.Collections.NativeArray`1',2,4,0,2);
    S.buffers.put(a,0,65);S.buffers.put(a,1,65);
    const result={};
    assert.equal(layout(a,2,result).totalWidth,16*64);
    assert.equal(result.cached,0);
    assert.equal(layout(a,2,result).totalWidth,16*64);
    assert.equal(result.cached,1);
    S.buffers.put(a,1,66);
    assert.equal(layout(a,2,result).totalWidth,20*64);
    assert.equal(result.cached,0);
    assert.equal(generate('GetParsedText',h),'AB');
    const old=owner.m_GlyphTable[2];
    owner.m_GlyphTable=owner.m_GlyphTable.slice();
    owner.m_GlyphTable[2]={...old,m_Metrics:{...old.m_Metrics,m_HorizontalAdvance:16}};
    assert.equal(layout(a,2,result).totalWidth,24*64);
    assert.equal(result.cached,0);
    assert.throws(()=>layout(a,3,result),/range/);
    assert.throws(()=>layout(a,-1,result),/range/);
    config.fontSize=32*64;
    assert.equal(layout(a,2,result).totalWidth,48*64);
    assert.equal(layout(a,0,result).meshInfoCount,0);
    call('FontAsset','DestroyNativeFontAsset',null,font);
    assert.throws(()=>layout(a,2,result),/live font asset/);
    S.buffers.dispose(a);
    generate('Destroy',h);
    assert.throws(()=>generate('GetTextInfo',h),/released/);
});

test('Selection tracks grapheme stops, composition preview and a Lens-local clipboard',()=>{
    const {S,select,edit}=setup();
    edit('SetText','A\u0301BA');
    assert.equal(select('GetValidPointIndex',1),2);
    select('MoveRight');
    assert.equal(select('GetCursorIndex'),2);
    select('SelectRight');
    assert.equal(select('GetSelectedText'),'B');
    assert.equal(edit('Cut'),9);
    assert.equal(S.call('GUIUtility','get_systemCopyBuffer',null,[]),'B');
    assert.equal(edit('GetText'),'A\u0301A');
    edit('EnableCursorPreviewState',3);
    edit('EnableCursorPreviewState',4);
    assert.equal(select('GetCursorIndexNoValidation'),5);
    edit('RestoreCursorState');
    assert.equal(select('GetCursorIndex'),2);
    assert.equal(edit('Backspace'),11);
    assert.equal(edit('GetText'),'A');
    assert.equal(setup().S.call('GUIUtility','get_systemCopyBuffer',null,[]),'');
});

test('Changed material checksums preserve the existing UTF-16 CRC32 representation',()=>{
    const {S}=setup();
    const m={$type:'Material',shader:{name:'Café 🌀'},color:[1,.55,0,1],texture:'Été',queue:3000,
        values:{wind:7,age:0},keywords:new Set(['Y','A']),tags:{season:'été'},disabled:new Set()};
    const crc=()=>S.call('Material','ComputeCRC',m,[]);
    const str=JSON.stringify([m.shader.name,m.queue,m.color,m.texture,null,null,null,null,null,null,
        ['A','Y'],[],[['season','été']],[['age',0],['wind',7]]]);
    let bits=-1;
    for(const byte of Buffer.from(str,'utf16le')){
        bits^=byte;
        for(let j=0;j<8;j++)bits=(bits>>>1)^(bits&1?0xedb88320:0);
    }
    assert.equal(crc(),~bits);
    m.baseHash=crc();m.capturedHash=777;
    m.values={age:0,wind:7};
    assert.equal(crc(),777);
    m.values.wind=8;
    assert.notEqual(crc(),777);
    m.values.wind=7;
    assert.equal(crc(),777);
});

test('End ellipsis removes negative tracking at the last non-space caret',()=>{
    const {S,config,layout}=setup();
    const text='AA BBBB';
    const a=S.buffers.make('Unity.Collections.NativeArray`1',text.length,4,0,2);
    for(let i=0;i<text.length;i++)S.buffers.put(a,i,text.charCodeAt(i));
    Object.assign(config,{wordWrapEnabled:false,overflow:1,characterSpacing:-64,
        wordSpacing:4*64,screenWidth:34*64});
    const result=layout(a,text.length,{});
    const glyphs=result.m_MeshInfosPtr[0].m_TextElementInfosPtr;
    assert(result.isElided);
    // 16px at -1% is -10 units on the letters and -11 on the blank.
    // The full blank advance stays in the prefix, including word spacing.
    const expected=32*64-10-11+40;
    assert.equal(result.totalWidth,expected);
    assert.equal(glyphs.at(-1).glyphID,0x2026);
    assert.equal(glyphs.at(-1).bottomLeft.position.x,expected/64-8);
});

test('Advanced Text keeps the visible suffix beside the ellipsis at start and middle',()=>{
    const {S,config,h,layout,generate,select}=setup();
    const text='AABBBABA',count=text.length;
    const a=S.buffers.make('Unity.Collections.NativeArray`1',count,4,0,2);
    for(let i=0;i<count;i++)S.buffers.put(a,i,text.charCodeAt(i));
    config.wordWrapEnabled=false;
    for(const tracking of [0,1]){
        config.screenWidth=(36+tracking*2)*64;
        config.characterSpacing=tracking*400; // 6.25% of 16px
        for(const [mode,expected,positions] of [
            [1,'AAB…',[0,8+tracking,16+2*tracking,28+2*tracking]],
            [2,'…ABA',[0,8,16+tracking,28+2*tracking]],
            [3,'A…BA',[0,8+tracking,16+tracking,28+2*tracking]]
        ]){
            config.overflow=mode;
            const output=layout(a,count,{});
            assert(output.isElided);
            assert.equal(output.totalWidth,config.screenWidth);
            const glyphs=output.m_MeshInfosPtr[0].m_TextElementInfosPtr;
            assert.equal(String.fromCodePoint(...glyphs.map(g=>g.glyphID)),expected);
            assert.deepEqual(Array.from(glyphs,g=>g.bottomLeft.position.x),positions);
            const at=i=>select('GetCursorPositionFromLogicalIndex',i).x;
            const t=tracking;
            // ITextSelection follows the underlying text. A start
            // ellipsis can put source-string stops to the left of the box.
            const stops=mode===1?[0,8+t,16+2*t,28+2*t,40+3*t,52+4*t,60+5*t,72+6*t,80+7*t]:
                mode===2?[-44-5*t,-36-4*t,-28-3*t,-16-2*t,-4-t,8,16+t,28+2*t,36+2*t]:
                [0,8+t,8+t,8+t,8+t,8+t,16+t,28+2*t,36+2*t];
            assert.deepEqual(stops.map((_,i)=>at(i)),stops);
            assert.equal(generate('GetParsedText',h),text);
        }
    }
    S.buffers.dispose(a);
    generate('Destroy',h);
});

test('TextCore collapses spaces per line only when requested and keeps source fields editable',()=>{
    const {S,config,h,layout,generate}=setup();
    const text='  A   B  \n  A  A  ';
    const a=S.buffers.make('Unity.Collections.NativeArray`1',text.length,4,0,2);
    for(let i=0;i<text.length;i++)S.buffers.put(a,i,text.charCodeAt(i));
    for(const flags of [0,1,0]){
        config.preProcessFlags=flags;
        layout(a,text.length,{});
        assert.equal(generate('GetParsedText',h),flags?'A B\nA A':text);
    }
    S.buffers.dispose(a);
    generate('Destroy',h);
});
