// Replay Unity's 6.7 text measurements with the runtime and native host driver.
// Keep font bytes and raw player data in the local comparison project.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {polyScene} from './runtime.mjs';

const sdk='Playground/Packages/com.polyspecs.bridge/';
const ledger='Validation/text-layout.json';
const inputs=['Runtime~/fontEngine.js','Runtime~/textCore.js','Runtime~/textRuns.js','Runtime~/textEditing.js',
    'Native~/build-text.py','Native~/text/CMakeLists.txt','Native~/text/face.cpp','Native~/text/shape.hpp',
    'Native~/prebuilt/libpolyspecstext.so','Native~/prebuilt/libpolyspecstext.dylib'].map(k=>sdk+k)
    .concat('Validation/Editor/TypeTrials.cs','tools/text-layout.mjs');
const digest=()=>Object.fromEntries(inputs.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));

function open(driver,project){
    const root=realpathSync(project);
    function local(path){
        const file=realpathSync(resolve(root,path)),part=relative(root,file);
        assert(!isAbsolute(part)&&!part.startsWith('..'),'Expected project-local files');
        return file;
    }
    const dir=relative(root,local(readFileSync(local('Builds/latest-text-layout.txt'),'utf8').trim()));
    assert.match(dir,/^Builds\/TextLayout-[a-f0-9]{32}$/);
    const read=name=>JSON.parse(readFileSync(local(dir+'/'+name+'.json')));
    const native=createRequire(import.meta.url)(resolve(driver));
    const {table,face,settings,characters,lines,more}=read('text-lines');
    const {rows,options}=read('styles');
    const fontData=readFileSync(local('Assets/TextMesh Pro/Fonts/LiberationSans.ttf')).toString('base64');
    const S=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        buffers:true,spans:true,categories:read('categories'),textCore:true,
        scenes:[{index:0,name:'Type',path:'Assets/Type.unity'}],
        fontEngine:{native:true,faces:[{font:0,file:'LiberationSans.ttf',bytes:fontData}]}},
        [],{openFace:native.openFace,bytes:x=>Buffer.from(x,'base64')});
    const tag=(type,props)=>({$type:'TextCore.'+type,$struct:true,...props});
    const call=(type,name,x,...args)=>S.call('TextCore.Text.'+type,name,x,args);
    const lib=call('TextLib','.ctor',null,[]);
    const owner={$asset:true,
        m_GlyphTable:table.map(([m_Index,w,h,x,y,a,s])=>({m_Index,m_Scale:s,m_Metrics:{m_Width:w,m_Height:h,
            m_HorizontalBearingX:x,m_HorizontalBearingY:y,m_HorizontalAdvance:a}})),
        m_CharacterTable:characters.map(([m_Unicode,m_GlyphIndex])=>({m_Unicode,m_GlyphIndex}))};
    const ptr=call('FontAsset','CreateNativeFontAsset',null,tag('FaceInfo',face),{$type:'Font',id:0},
        null,'',S.entityId(owner),[],[],[],...settings,owner);
    const set=call('TextSettings','get_nativeTextSettings',{});
    const handle=call('TextGenerationInfo','Create',null,1);
    const query=(name,...args)=>call('TextGenerationInfo','Get'+name,null,handle,...args);
    const selection=(name,...args)=>call('TextSelectionService',name,null,handle,...args);
    const edit=(name,...args)=>call('TextEditingService',name,null,handle,...args);
    function generate(text,opt){
        const data=S.buffers.make('Unity.Collections.NativeArray`1',text.length,4,0,2);
        try{
            for(let j=0;j<text.length;j++)S.buffers.put(data,j,text.charCodeAt(j));
            const cfg=tag('NativeTextGenerationSettings',{...options[0],...opt,
                color:{r:255,g:255,b:255,a:255},fontAsset:ptr,textSettings:set});
            S.call('TextCore.NativeTextGenerationSettings','SetTextBuffer',cfg,[data,text.length]);
            const ret={};
            return call('TextLib','GenerateText',lib,cfg,handle,S.ref(ret,'hit',0));
        }finally{
            S.buffers.dispose(data);
        }
    }
    function close(){
        call('TextGenerationInfo','Destroy',null,handle);
        call('FontAsset','DestroyNativeFontAsset',null,ptr);
    }
    return {S,generate,query,selection,edit,lines,more,rows,options,read,close};
}

function compareLayout({S,generate,query,selection,lines,more,rows,options},mismatch){
    let samples=0,fields=0,cursors=0,elided=0,glyphs=0,peak=0,rounded=0;
    function run(ref,settings,id){
        samples++;
        let difference=0;
        function equal(key,observed,expected){
            fields++;
            if(observed!==expected)mismatch(key,id,observed,expected);
        }
        function close(key,value,want){
            fields++;
            const error=Math.abs(value-want);
            if(!Number.isFinite(error))throw Error('Non-finite '+key+' in '+id);
            difference=Math.max(difference,error);
            // Native output positions are multiples of 1/64 point.
            if(error>1/16)mismatch(key,id,value,want);
        }
        const info=generate(ref.text,settings);
        equal('text',query('ParsedText'),ref.parsed);
        equal('length',query('ParsedTextLength'),ref.len);
        equal('lines',query('LineCount'),ref.n);
        equal('glyphs',query('GlyphCount'),ref.count);
        equal('mesh',info.meshInfoCount,ref.info[0]);
        close('width',info.totalWidth/64,ref.info[1]/64);
        close('height',info.totalHeight/64,ref.info[2]/64);
        equal('elided',!!info.isElided,ref.info[3]);
        equal('colors',!!info.hasMultipleColors,ref.info[4]);
        const result={};
        const n=query('Words',S.ref(result,'words',null));
        equal('words',JSON.stringify(result.words?.slice(0,n).map(x=>[x.start,x.length])||[]),JSON.stringify(ref.words));
        for(const [i,line] of ref.lines.entries()){
            equal('start',query('LineStartIndex',i),line[0]);
            for(const [j,key] of ['Height','Ascender','BaselineY','Width','XOrigin'].entries())
                close(key,query('Line'+key,i),line[j+1]);
        }
        for(const [i,g] of ref.glyphs.entries()){
            const a=query('GlyphRenderInfo',i);
            const actual=[a.meshIndex,a.textElementInfoIndex,a.lineIndex,a.linkID,a.kind,
                a.textRangeStart,a.textRangeLength,!!a.isHiddenByVisibilityLimit];
            equal('glyph',actual.join(),g.join());
            glyphs++;
            if(g[0]<0||!ref.chars[g[5]]?.[1])continue;
            const el=info.m_MeshInfosPtr[a.meshIndex].m_TextElementInfosPtr[a.textElementInfoIndex];
            const {bottomLeft:b,topRight:t}=el;
            const exp=ref.chars[g[5]].slice(3,7);
            [b.position.x,b.position.y,t.position.x,t.position.y].forEach((v,i)=>close('quad',v,exp[i]));
        }
        if(ref.carets.length===0){
            // The Unity reference omits selection requests on clipped text.
            // Exercise our bounded fallback, without claiming a comparison.
            assert(info.isElided);
            elided++;
            for(let i=0;i<=ref.len;i++){
                const p=selection('GetCursorPositionFromLogicalIndex',i);
                assert(Number.isFinite(p.x)&&Number.isFinite(p.y));
            }
        }else{
            assert.equal(ref.carets.length,ref.len+1);
            for(const [i,[x,y]] of ref.carets.entries()){
                const p=selection('GetCursorPositionFromLogicalIndex',i);
                close('cursorX',p.x,x);close('cursorY',p.y,y);
                cursors++;
            }
        }
        if(difference>1/32)rounded++;
        peak=Math.max(peak,difference);
    }
    lines.forEach((l,i)=>run(l,{},'line '+i));
    more.forEach(({size,items},i)=>items.forEach((l,j)=>run(l,{fontSize:size*64,screenWidth:110*64,
        horizontalAlignment:i%3,verticalAlignment:i%3},'scale '+i+'/'+j)));
    rows.forEach((l,i)=>run(l,options[i],'style '+i));
    return {samples,fields,glyphs,cursors,elided,peak,rounded};
}

function compareQuads({generate,read},mismatch){
    let peak=0,fields=0,elements=0;
    const tuple=v=>[v.position.x,v.position.y,v.uv2.x,v.uv2.y,...['r','g','b','a'].map(k=>v.color[k])];
    for(const [k,{s,list}] of read('native-quads').entries()){
        const groups=generate(s,{}).m_MeshInfosPtr;
        assert.deepEqual(Array.from(groups,x=>x.m_TextElementInfosPtr.length),list.map(a=>a.length));
        const actual=Array.from(groups).flatMap(group=>group.m_TextElementInfosPtr);
        const expected=list.flat();
        for(const [i,got] of actual.entries()){
            const values=[got.glyphID,...tuple(got.bottomLeft),...tuple(got.topRight)],ref=expected[i].flat();
            for(const [j,value] of values.entries()){
                const error=Math.abs(value-ref[j]);
                const position=[1,2,9,10].includes(j),scale=[3,4,11,12].includes(j);
                if(!Number.isFinite(error)||error>(position?1/16:scale ? .0001 : 0))mismatch('vertex',k,i,j,value,ref[j]);
                if(position)peak=Math.max(peak,error);
                fields++;
            }
            elements++;
        }
    }
    return {elements,fields,peak};
}

function compareEdits({edit,selection,generate,read,S},mismatch){
    const {actions,queries,sets,count}=read('text-moves');
    let measurements=0,selections=0,states=0;
    const fields=['cursorIndex','selectIndex','revealCursor','hasHorizontalCursorPos','justSelected'];
    for(const [k,{text,rows}] of sets.entries()){
        generate(text,{});
        for(const {i,j,query,data} of rows){
            if(i===j){
                edit('SetText',text);
                const range={},args=[S.ref(range,'start',0),S.ref(range,'end',0)];
                selection('ComputeWordBounds',i,...args);
                const values=queries.map(name=>selection(name,i)).concat(range.start,range.end);
                const keys=queries.concat('word start','word end');
                for(let m=0;m<values.length;m++){
                    if(values[m]!==query[m])mismatch(keys[m],k,i,j,values[m],query[m]);
                    selections++;
                }
            }
            for(const [idx,name] of actions.entries()){
                const expected=data[idx],change=expected[6]!==null;
                edit('SetState',{cursorIndexSavedState:-1,iAltCursorPos:-1,cursorIndex:0,selectIndex:0,
                    revealCursor:false,hasHorizontalCursorPos:false,justSelected:false});
                edit('SetText',text);
                selection('SetCursorIndex',i);
                selection('SetSelectIndex',j);
                const flag=change?edit(name,'good'):selection(name,45);
                const content=change?edit('GetText'):null;
                // Compare UTF-16 units directly. Editing a partial selection
                // can leave an unpaired surrogate, which UTF-8 would replace.
                const units=change?Array.from({length:content.length},(_,n)=>content.charCodeAt(n)):null;
                const actual=[flag,selection('GetCursorIndex'),selection('GetSelectIndex')];
                if(actual.some((v,n)=>v!==expected[n])||JSON.stringify(units)!==JSON.stringify(expected[6]))
                    mismatch(name,k,i,j,actual.concat([units]),expected.slice(0,3).concat([expected[6]]));
                const v={};
                edit('GetState',S.ref(v,'state',null));
                if(fields.some((field,n)=>v.state[field]!==expected[n+1]))
                    mismatch('state '+name,k,i,j,fields.map(f=>v.state[f]),expected.slice(1,6));
                measurements++;
                states++;
            }
        }
    }
    if(measurements!==count)throw Error('Incorrect sample count');
    return {actions:actions.length,strings:sets.length,measurements,states,selections};
}

function compareDrags({edit,selection,generate,read,S},mismatch){
    const fields='cursorIndex selectIndex iAltCursorPos dblClickInitPosStart dblClickInitPosEnd dblClickSnap cursorIndexSavedState previewCompositionLength revealCursor hasHorizontalCursorPos justSelected mouseDragSelectsWholeWords'.split(' ');
    function reset(text,cursor,anchor,alt){
        const state=Object.fromEntries(fields.map((k,i)=>[k,i>=8?false:0]));
        edit('SetState',{...state,cursorIndexSavedState:-1,iAltCursorPos:-1});
        edit('SetText',text);
        selection('SetCursorIndex',cursor);
        selection('SetSelectIndex',anchor);
        selection('SetIAltCursorPos',alt);
    }
    let assertions=0;
    function check(row,command,run,...args){
        const [name,expected,values,content]=command;
        const result=run(name,...args)??null,ref={};
        edit('GetState',S.ref(ref,'state',null));
        const actual=fields.map(k=>ref.state[k]);
        if((typeof expected==='boolean'?!!result:result)!==expected||
           values.some((v,i)=>v!==actual[i])||content!==undefined&&edit('GetText')!==content)
            mismatch(name,...row,[result,...actual,edit('GetText')],[expected,...values,content]);
        assertions++;
    }
    for(const [k,{text,rows}] of read('interaction').entries()){
        generate(text,{});
        for(const {pos,anchor,alt,data} of rows){
            const id=[k,pos,anchor,alt];
            let i=0;
            reset(text,pos,anchor,alt);
            if(alt>=0)check(id,data[i++],edit);
            reset(text,pos,anchor,alt);
            for(const v of [true,true,true,1,true,undefined])check(id,data[i++],selection,v);
            for(const v of [2,3,undefined,undefined,undefined])check(id,data[i++],edit,v);
            reset(text,pos,anchor,alt);
            check(id,data[i++],selection);
            for(const v of [true,false])check(id,data[i++],selection,v);
            if(i!==data.length)throw Error('Missing composition comparisons');
        }
    }
    for(const [k,{text,rows}] of read('pointer').entries()){
        generate(text,{});
        for(const {i,j,x,y,target,data} of rows){
            const id=[k,i,j,x,y,target],p={x,y};
            let n=0;
            const drag=(...args)=>check(id,data[n++],selection,...args);
            reset(text,i,j,-1);
            const index=selection('GetCursorLogicalIndexFromPosition',p);
            if(index!==target)mismatch('hit',...id,index);
            drag(p);drag(p);drag(p,false);
            reset(text,i,j,-1);drag(p,true);
            reset(text,i,j,-1);drag(p);
            for(const mode of [0,1]){
                reset(text,i,j,-1);
                drag(mode);drag(true);drag(p);
            }
            if(n!==data.length)throw Error('Missing drag comparisons');
        }
    }
    return {assertions};
}

export function verifyLayout(report=JSON.parse(readFileSync(ledger))){
    const {unity,layout,quads,edits,interactions}=report;
    assert(/^6000\.7\./.test(unity));
    assert.equal(report.errors,0);
    assert.deepEqual(report.sources,digest(),'Repeat the TextCore comparison');
    assert(layout.samples>=152&&layout.fields>8000&&layout.cursors>1000&&layout.glyphs>1000);
    assert.equal(layout.elided,3);
    assert(layout.peak>=0&&layout.peak<=1/16&&layout.rounded>=0&&layout.rounded<=layout.samples);
    assert(quads.elements>=48&&quads.fields===quads.elements*17&&quads.peak>=0&&quads.peak<=1/16);
    assert(edits.actions>=52&&edits.strings>=20&&edits.measurements>=31616);
    assert(edits.states===edits.measurements&&edits.selections>=2376);
    assert(interactions.assertions>=5936);
    return report;
}

export function measureLayout(driver,project,save=false){
    assert(/\.node$/.test(driver),'Supply a trusted local text_driver.node');
    const suite=open(driver,project);
    let errors=0;
    const mismatch=(...xs)=>{if(++errors<=10)console.error(...xs)};
    try{
        const report={unity:suite.read('version').unity,
            layout:compareLayout(suite,mismatch),quads:compareQuads(suite,mismatch),
            edits:compareEdits(suite,mismatch),interactions:compareDrags(suite,mismatch),errors};
        console.log(report);
        report.sources=digest();
        verifyLayout(report);
        if(save)writeFileSync(ledger,JSON.stringify(report,null,2)+'\n');
        return report;
    }finally{suite.close()}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [, ,mode,driver,project]=process.argv;
    if(mode==='--record'||mode==='--compare')measureLayout(driver,project,mode==='--record');
    else if(!mode)console.log(verifyLayout().layout);
    else throw Error('Use [--record|--compare] <host/text_driver.node> <Unity comparison project>');
}
