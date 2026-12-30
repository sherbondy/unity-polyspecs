// Exercise the same JS and C++ font implementation that ships in both
// native modules. Only summary statistics and SDK digests leave CompatLab.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {polyScene} from './runtime.mjs';

const sdk='Playground/Packages/com.polyspecs.bridge/';
const ledger='Validation/font-metrics.json';
const inputs=['Runtime~/fontEngine.js','Runtime~/textCore.js','Native~/build-text.py','Native~/text/CMakeLists.txt','Native~/text/face.cpp',
    'Native~/text/face.hpp','Native~/text/shape.hpp','Native~/text/binding.cpp','Native~/text/node.cpp','Native~/text/options.h','Native~/text/modules.h',
    'Native~/prebuilt/libpolyspecstext.so','Native~/prebuilt/libpolyspecstext.dylib'].map(k=>sdk+k).concat('Validation/Editor/FontTrials.cs','tools/font-metrics.mjs');
const digest=()=>Object.fromEntries(inputs.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));
export function verifyFontMetrics(t=JSON.parse(readFileSync(ledger))){
    assert.deepEqual(t.sources,digest(),'Re-run the local font comparison');
    assert(t.backend==='FreeType 2.14.3 host'&&t.faces>=6&&t.sizes>=6&&t.flags>=8);
    assert(t.tested>=4608&&t.missing>0&&t.glyphs>4000&&t.glyphs+t.missing===t.tested);
    assert(t.coordinates===4*t.glyphs&&t.metrics===5*t.glyphs&&t.maxError<=1e-6&&t.maxError>=0);
    assert(t.faceMeasurements>=t.faces*t.sizes*13&&t.maxFaceError>=0&&t.maxFaceError<.0001);
    const q=t.collection;
    assert.equal(q.collections,t.faces);
    for(const n of Object.values(q))assert(Number.isSafeInteger(n)&&n>=0);
    assert(q.requests>=17*t.faces&&q.later>0&&q.rejected>=t.faces);
    assert(q.rejected+q.later<=q.requests&&q.unchanged===q.requests);
    return t;
}
// Build a temporary TrueType collection in memory. All glyph expectations
// come from the independent Unity measurements of the original font files.
// No font data, original or rearranged, is emitted into the report.
function collectionBytes(files){
    const header=Buffer.alloc(12+4*files.length);
    header.write('ttcf');
    header.writeUInt32BE(0x10000,4);
    header.writeUInt32BE(files.length,8);
    let at=header.length;
    const blocks=[header];
    for(const [i,entry]of files.entries()){
        const font=Buffer.from(entry.bytes,'base64');
        assert.notEqual(font.toString('latin1',0,4),'ttcf');
        header.writeUInt32BE(at,12+4*i);
        const count=font.readUInt16BE(4);
        for(let j=0;j<count;j++){
            const start=12+j*16+8,offset=font.readUInt32BE(start);
            assert(offset+font.readUInt32BE(start+4)<=font.length);
            font.writeUInt32BE(at+offset,start);
        }
        const pad=Buffer.alloc((4-font.length%4)%4);
        blocks.push(font,pad);
        at+=font.length+pad.length;
    }
    return Buffer.concat(blocks);
}
function measureCollection(native,files,rows){
    const refs=rows.map(({result})=>{
        const {familyName,styleName}=result[0].metrics;
        const covered=new Map();
        for(const {glyphs}of result)for(const {ch,found}of glyphs){
            const cp=ch.codePointAt(0);
            if(covered.has(cp))assert.equal(covered.get(cp),found);
            covered.set(cp,found);
        }
        return {familyName,styleName,covered};
    });
    let requests=0,later=0,rejected=0,unchanged=0;
    for(let start=0;start<files.length;start++){
        const rotate=x=>x.slice(start).concat(x.slice(0,start)),expected=rotate(refs);
        const bytes=collectionBytes(rotate(files)),labels=expected.map(x=>x.familyName+' - '+x.styleName);
        const faces=[{font:0,file:'Combined.ttc',bytes:bytes.toString('base64'),faces:labels,
            family:expected[0].familyName,style:expected[0].styleName}];
        const S=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],textCore:true,fontEngine:{native:true,faces}},
            [],{openFace:native.openFace,bytes:x=>Buffer.from(x,'base64')});
        const call=(name,...args)=>S.call('TextCore.LowLevel.FontEngine',name,null,args);
        const [file]=S.call('Font','GetPathsToOSFonts',null,[]);
        // Alternate catalog and byte-array entry points and vary the active
        // face. Neither observation nor a caller mutating a returned copy
        // may change the next glyph lookup.
        const selection=start,point=21+start;
        assert.equal(call('LoadFontFace',start%2?file:new Uint8Array(bytes),point,selection),0);
        const names=call('GetFontFaces');
        assert.deepEqual([...names],labels);
        names[0]='changed by caller';
        assert.deepEqual([...call('GetFontFaces')],labels);
        assert.equal(call('GetFaceCount'),expected.length);
        const glyph=call('GetGlyphIndex',65);
        for(const cp of [...expected[0].covered.keys(),0x110000]){
            const invalid=cp>0x10ffff;
            const index=invalid?-1:expected.findIndex(x=>x.covered.get(cp));
            if(!invalid)assert(expected.every(x=>x.covered.has(cp)));
            const ref={value:'unchanged'};
            const found=S.call('TextCore.Text.TextSettings','TryGetOSFallbackFontReference',null,[cp,S.ref(ref,'value',null)]);
            requests++;
            assert.equal(!!found,index!==-1);
            if(index===-1){
                assert.equal(ref.value.filePath,null);rejected++;
            }else{
                const {familyName,styleName}=expected[index];
                assert.equal(ref.value.filePath,file);
                assert.equal(ref.value.familyName,familyName);
                assert.equal(ref.value.styleName,styleName);
                assert.equal(ref.value.faceIndex,index);
                if(index>0)later++;
            }
            const info=call('GetFaceInfo');
            assert.equal(info.m_FaceIndex,selection);
            assert.equal(info.m_PointSize,point);
            assert.equal(info.m_FamilyName,expected[selection].familyName);
            assert.equal(call('GetGlyphIndex',65),glyph);
            unchanged++;
        }
        assert.equal(call('UnloadFontFace'),0);
        assert.equal(call('DestroyFontEngine'),0);
    }
    return {collections:files.length,requests,later,rejected,unchanged};
}
function measure(driver){
    const work=realpathSync('.work/CompatLab');
    const rows=JSON.parse(readFileSync(resolve(work,'Builds/font-probe.json')));
    const files=rows.map(({file},font)=>{
        const input=realpathSync(resolve(work,file)),part=relative(work,input);
        assert(!isAbsolute(part)&&part.startsWith('Assets/')&&/\.(o|t)tf$/i.test(part));
        return {font,bytes:readFileSync(input).toString('base64')};
    });
    const native=createRequire(import.meta.url)(resolve(driver));
    const S=polyScene({v:1,nodes:[],scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        scenes:[{index:0,name:'Type',path:'Assets/Type.unity'}],fontEngine:{native:true,faces:files}},
        [],{openFace:native.openFace,bytes:x=>Buffer.from(x,'base64')});
    const call=(name,...args)=>S.call('TextCore.LowLevel.FontEngine',name,null,args);
    const props=(o,k)=>o['m_'+k[0].toUpperCase()+k.slice(1)];
    const flags=new Set(),sizes=new Set();
    let tested=0,glyphs=0,missing=0,metrics=0,coordinates=0,maxError=0,faceMeasurements=0,maxFaceError=0;
    const issues={};
    rows.forEach((row,id)=>{
        for(const {size,metrics:expected,glyphs:requests} of row.result){
            assert.equal(call('LoadFontFace',{$type:'Font',id},size,0),0);
            sizes.add(size);
            const info=call('GetFaceInfo');
            for(const [key,v] of Object.entries(expected)){
                const actual=props(info,key);
                if(typeof v==='string'){assert.equal(actual,v);continue}
                const difference=Math.abs(v-actual);
                if(!(difference<.0001))issues[key]??=[id,size,actual,v];
                maxFaceError=Math.max(maxFaceError,difference);faceMeasurements++;
            }
            for(const item of requests){
                const tmp={},dst=S.ref(tmp,'value',null);
                flags.add(item.flags);tested++;
                const cp=item.ch.codePointAt(0);
                const found=call('TryGetGlyphWithUnicodeValue',cp,item.flags,dst);
                assert.equal(!!found,item.found);
                if(!found){assert.equal(tmp.value,null);missing++;continue}
                glyphs++;
                assert.equal(item.glyph.index,tmp.value.m_Index);
                assert.equal(call('GetGlyphIndex',cp),tmp.value.m_Index);
                for(const [name,v] of Object.entries(item.glyph.metrics)){
                    const actual=props(tmp.value.m_Metrics,name);
                    maxError=Math.max(maxError,Math.abs(actual-v));
                    metrics++;
                }
                for(const [name,v] of Object.entries(item.glyph.glyphRect)){
                    assert.equal(props(tmp.value.m_GlyphRect,name),v);coordinates++;
                }
            }
        }
        assert.equal(call('UnloadFontFace'),0);
    });
    const report={collection:measureCollection(native,files,rows),backend:'FreeType 2.14.3 host',faces:files.length,flags:flags.size,sizes:sizes.size,
        tested,missing,glyphs,metrics,coordinates,maxError,faceMeasurements,maxFaceError,sources:digest()};
    if(Object.keys(issues).length)console.error(issues);
    verifyFontMetrics(report);
    writeFileSync(ledger,JSON.stringify(report,null,2)+'\n');
    return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const {sources,...result}=process.argv[2]==='--record'?measure(process.argv[3]||'.work/text31/host/text_driver.node'):verifyFontMetrics();
    console.log(result);
}
