// A private layout face is independent from FontEngine.LoadFontFace's
// current face. Typography code can rasterize a different glyph in a nested
// callback without changing the font used for the next shaped run.
function polyTextFaces(S){
    const doc=S.doc.fontEngine||{};
    const byPointer=new Map(),byAsset=new WeakMap(),settings=new Map(),updates=new Set();
    const emptyTable=[];
    let next=1,revision=1,language=null;
    const bad=text=>{throw S.exception(text,'System.InvalidOperationException')};
    const core='TextCore.Text.';
    const registry='TextCore.NativeRichTextAssetRegistry.';
    const ref=(obj,k,fallback)=>S.ref(obj,k,fallback);
    function delegate(key,args){
        const fn=S.statics[registry+key];
        return fn?S.broadcast(fn,args):null;
    }
    const notify=(obj,args)=>obj?S.broadcast(obj,args):null;
    function hash(name){
        let h=2166136261;
        for(let i=0;i<name.length;i++){
            let c=name.charCodeAt(i);
            if(c>=97&&c<=122)c-=32;
            h=Math.imul(h^(c&255),16777619);
            h=Math.imul(h^(c>>>8),16777619)>>>0;
        }
        return h;
    }
    function source(f){
        const faces=doc.faces||[],imported=f.font||f.editor;
        const direct=imported&&(imported.$sourceFace||faces.find(t=>t.font===imported.id));
        const name=f.path?.split(/[\\/]/).pop();
        if(direct)return direct;
        const embedded=S.fontEngine?.resolve(f.path);
        if(embedded)return embedded;
        if(name){
            const file=faces.find(t=>t.file===name);
            if(file)return file;
        }
        return f.info.m_FamilyName&&faces.find(t=>t.family===f.info.m_FamilyName&&t.style===f.info.m_StyleName);
    }
    function stringArg(value){
        if(!value)return '';
        if(typeof value==='string')return value;
        if(typeof value.source==='string')return value.source.slice(value.first,value.first+value.length);
        const data=typeof value.values==='object'?value.values:value,first=value.first||0;
        const n=value.length;
        let s='';
        for(let i=0;i<n;i+=4096)s+=String.fromCharCode(...data.slice(first+i,first+Math.min(i+4096,n)));
        return s;
    }
    function message(type,s,a,b=0){
        if(s.length>262144)bad('Text run exceeds the native character limit');
        const input=new ArrayBuffer(32+s.length*2);
        new Int32Array(input,0,8).set([type,s.length,a,b]);
        const text=new Uint16Array(input,32);
        for(let i=0;i<s.length;i++)text[i]=s.charCodeAt(i);
        return input;
    }
    function paragraph(s,rtl){
        if(!rtl&&!/[^\x00-\x7f]/.test(s))return null;
        language??=S.adapter.openFace?.();
        if(!language)return null;
        const input=message(10,s,+!!rtl),out=new ArrayBuffer(input.byteLength);
        if(language(input,out)!==0)bad('Could not resolve the text paragraph');
        return {level:new Uint8Array(out,32,s.length),script:new Uint8Array(out,32+s.length,s.length)};
    }
    function invalidate(f){
        f.api?.('UnloadFontFace',[]);
        f.api=null;f.ready=false;f.table=null;f.outlineMetrics=null;
        revision++;
    }
    function index(f){
        const owner=f.owner,table=owner?.m_GlyphTable||emptyTable,characters=owner?.m_CharacterTable||emptyTable;
        const version=table.$version||0;
        if(f.table===table&&f.tableCount===table.length&&f.version===version&&
            f.charTable===characters&&f.charCount===characters.length&&f.charVersion===(characters.$version||0))return;
        f.table=table;f.tableCount=table.length;f.version=version;
        f.charTable=characters;f.charCount=characters.length;f.charVersion=characters.$version||0;
        f.glyphs.clear();f.codes.clear();f.ids.clear();
        f.extra=[];
        for(const glyph of table)if(glyph)f.glyphs.set(glyph.m_Index,glyph);
        for(const c of characters)if(c)f.codes.set(c.m_Unicode,c.m_GlyphIndex);
        f.shapeVersion=-1;
        f.stamp=++revision;
    }
    function face(f){
        index(f);
        if(f.ready)return f.api;
        const src=source(f);
        if(!src){f.ready=true;return null}
        const run=polyFontFace(S,{immediate:false});
        if(run('LoadFontFace',[src,f.info.m_PointSize||0,f.info.m_FaceIndex||0])!==0)
            bad('Could not open font '+(src.file||f.info.m_FamilyName));
        f.api=run;
        f.ready=true;
        return run;
    }
    function id(f,cp){
        if(f.codes.has(cp))return f.codes.get(cp);
        if(!f.ids.has(cp))f.ids.set(cp,face(f)?.('GetGlyphIndex',[cp])||0);
        return f.ids.get(cp);
    }
    // FontAsset metrics for scalable distance fields use unscaled outline
    // coordinates. Rasterized atlas glyphs keep the font driver's grid.
    // Quantize the two extents separately at 1/64 px precision and only
    // round the advance to the nearest grid point.
    function outlineBounds(raw,point,units){
        const scale=Math.fround(point*64/units);
        const unit=px=>Math.fround(px*64*scale);
        const x=unit(raw.m_HorizontalBearingX),y=unit(raw.m_HorizontalBearingY);
        const left=Math.floor(x),top=Math.floor(y);
        const right=Math.ceil(Math.fround(x+unit(raw.m_Width)));
        const bottom=Math.ceil(Math.fround(y-unit(raw.m_Height)));
        return {...raw,m_Width:(right-left)/64,m_Height:(top-bottom)/64,
            m_HorizontalBearingX:left/64,m_HorizontalBearingY:top/64,
            m_HorizontalAdvance:Math.round(unit(raw.m_HorizontalAdvance))/64};
    }
    function assetMetrics(f,id){
        if(!f.owner?.m_AtlasPopulationMode||!(f.renderMode&96)||f.renderMode&8)return glyph(f,id)?.m_Metrics;
        const cache=f.outlineMetrics??=new Map();
        if(cache.has(id))return cache.get(id);
        const run=face(f),out={},point=f.info.m_PointSize,units=f.info.m_UnitsPerEM;
        if(!run||!point||!units||!run('TryGetGlyphWithIndexValue',[id,1,ref(out,'glyph',null)]))
            return glyph(f,id)?.m_Metrics;
        const result=outlineBounds(out.glyph.m_Metrics,point,units);
        cache.set(id,result);
        return result;
    }
    function glyph(f,id){
        let g=f.glyphs.get(id);
        if(!g){
            const run=face(f),out={};
            if(!run)return null;
            // Hinted atlas modes honor the font's own instructions. They
            // do not synthesize hints for outlines without a hint program.
            const flags=f.renderMode&8?32768:2;
            if(run('TryGetGlyphWithIndexValue',[id,flags,ref(out,'glyph',null)])){
                g=out.glyph;
                f.glyphs.set(id,g);
            }
        }
        return g;
    }
    function uploadMetrics(f,api){
        if(f.shapeVersion===f.stamp)return;
        const n=f.table.length+f.extra.length;
        if(n>65536)bad('OpenType glyph limit exceeded');
        const a=new Int32Array(8+2*n);
        a.set([9,n,Math.round((f.info.m_PointSize||1)*64)]);
        for(let i=0;i<n;i++){
            const g=i<f.table.length?f.table[i]:f.extra[i-f.table.length];
            if(!g)bad('Invalid glyph in atlas');
            a[8+2*i]=g.m_Index;
            a[9+2*i]=Math.round(g.m_Metrics.m_HorizontalAdvance*64);
        }
        if(api('$native',[a.buffer,new ArrayBuffer(32)])!==0)bad('Invalid font advance table');
        f.shapeVersion=f.stamp;
    }
    function shape(f,s,size,flags){
        const run=face(f);
        if(!run)return null;
        // Dynamically loaded glyphs use the same sampling grid as the
        // original atlas. Query only new code points before shaping.
        for(let i=0;i<s.length;){
            const cp=s.codePointAt(i),index=id(f,cp);
            if(index&&!f.glyphs.has(index)){
                const g=glyph(f,index);
                if(g){f.extra.push(g);f.shapeVersion=-1}
            }
            i+=cp>=65536?2:1;
        }
        // Advanced UI uses design advances from the outline at the
        // requested size. TextCore FontAssets instead use atlas metrics
        // rounded at their own sampling size.
        if(!f.info.panelSource)uploadMetrics(f,run);
        const input=message(8,s,size,flags);
        let out=new ArrayBuffer(32+24*s.length);
        let error=run('$native',[input,out]);
        if(error===101){
            const n=new Int32Array(out,0,1)[0];
            if(n>s.length&&n<=524288){
                out=new ArrayBuffer(32+24*n);
                error=run('$native',[input,out]);
            }
        }
        if(error)bad('Could not shape font run ('+error+')');
        return new Int32Array(out,32,new Int32Array(out,0,1)[0]*6);
    }
    const dirty=new Set();
    function assetApi(name,x,args){
        const [a,b]=args;
        switch(name){
            case 'CreateNativeFontAsset':{
                const [info,font,editor,path,entity,fallbacks,weights,italic,renderMode,
                    italicAngle,boldWeight,boldSpacing,tabMultiple,normalSpacingOffset,owner]=args;
                const f={info,font,editor,path,entity,fallbacks,weights,italic,renderMode,italicAngle,boldWeight,
                    boldSpacing,tabMultiple,normalSpacingOffset,owner,ptr:next++,
                    glyphs:new Map(),codes:new Map(),ids:new Map()};
                byPointer.set(f.ptr,f);
                if(owner)byAsset.set(owner,f);
                dirty.add(f);revision++;
                return f.ptr;
            }
            case 'DestroyNativeFontAsset':{
                const f=byPointer.get(a)??byAsset.get(x);
                if(f){
                    invalidate(f);dirty.delete(f);byPointer.delete(f.ptr);
                    if(f.owner&&byAsset.get(f.owner)===f)byAsset.delete(f.owner);
                }
                return;
            }
            case 'CreateHbFaceIfNeeded':
                // Build immutable table indexes now. Defer opening face files
                // until the run actually uses one of the fallback fonts.
                for(const f of dirty)index(f);
                dirty.clear();
                return;
            case 'UpdateFontAssetsInUpdateQueue':
                for(const image of updates)S.pixels.call('Apply',image,[false,false]);
                updates.clear();
                return;
            case 'get_atlasTextures':return x.m_AtlasTextures;
            case 'get_atlasWidth':return x.m_AtlasWidth;
            case 'get_atlasHeight':return x.m_AtlasHeight;
            case 'get_atlasPadding':return x.m_AtlasPadding;
            case 'get_regularStyleWeight':return x.m_RegularStyleWeight||0;
            case 'get_boldStyleWeight':return x.m_BoldStyleWeight||0;
            case 'IsBitmap':return +((x.m_AtlasRenderMode&65552)===16);
            case 'IsColor':return +!!(x.m_AtlasRenderMode&65536);
            case 'TryGetGlyphIndex':{
                const f=byPointer.get(a);
                if(f)index(f);
                const glyphId=f?id(f,b):0;
                S.write(args[2],glyphId);
                return +!!glyphId;
            }
            case 'TryGetGlyphMetrics':{
                const f=byPointer.get(a);
                if(f)index(f);
                const metrics=f&&assetMetrics(f,b);
                S.write(args[2],metrics?{...metrics}:S.zero('TextCore.GlyphMetrics'));
                return +!!metrics;
            }
            case 'GetGlyphInCache':{
                const f=byAsset.get(x);
                if(f){index(f);const g=f.glyphs.get(a);if(g?.m_GlyphRect?.m_Width&&f.table.includes(g))return g}
                return x.m_GlyphTable?.find(g=>g.m_Index===a)||null;
            }
            case 'TryAddGlyphs':{
                const f=byAsset.get(x);
                if(!f||!face(f))return 0;
                const image=x.m_AtlasTextures?.[x.m_AtlasTextureIndex||0];
                const free=x.m_FreeGlyphRects,used=x.m_UsedGlyphRects;
                if(!image||!free||!used||!x.m_GlyphTable)return 0;
                let ok=1;
                for(const i of a){
                    if(x.m_GlyphTable.some(g=>g.m_Index===i))continue;
                    const output={};
                    if(!f.api('TryAddGlyphToTexture',[i,x.m_AtlasPadding,0,free,used,
                        x.m_AtlasRenderMode,image,ref(output,'value',null)])){ok=0;continue}
                    const item=output.value;
                    item.m_AtlasIndex=x.m_AtlasTextureIndex||0;
                    x.m_GlyphTable.push(item);
                    x.m_GlyphTable.$version=(x.m_GlyphTable.$version||0)+1;
                    updates.add(image);
                }
                index(f);
                return ok;
            }
        }
        const field=({UpdateNativeFaceInfo:'info',UpdateNativeFallbacks:'fallbacks',UpdateNativeSourceFontFile:'font',
            UpdateNativeTabMultiple:'tabMultiple',UpdateNativeItalicAngle:'italicAngle',UpdateNativeBoldWeight:'boldWeight',
            UpdateNativeBoldSpacing:'boldSpacing',UpdateNativeRenderMode:'renderMode',
            UpdateNativeNormalSpacingOffset:'normalSpacingOffset',UpdateIsEditorFont:'isEditorFont'})[name];
        if(!field)bad('Unknown font operation '+name);
        const f=byPointer.get(a);
        if(!f)return;
        if(field==='info'||field==='font'||field==='renderMode')invalidate(f);
        f[field]=b;revision++;
    }
    function settingsApi(name,x,a,b){
        switch(name){
            case 'TryGetOSFallbackFontReference':
                if(S.fontEngine)return S.fontEngine.fallback(a,b);
                S.write(b,{$type:'TextCore.LowLevel.FontReference',$struct:true,faceIndex:0,
                    familyName:null,styleName:null,filePath:null});
                return 0;
            case 'set_defaultStyleSheet':
                x.m_DefaultStyleSheet=a;revision++;
                return;
            case 'SetNativeTextSettingsDirty':x.m_IsNativeTextSettingsDirty=true;revision++;return;
            case 'get_nativeTextSettings':{
                let key=x.m_NativeTextSettings;
                if(!key){
                    key=x.m_NativeTextSettings=next++;
                    x.m_IsNativeTextSettingsDirty=true;
                    settings.set(key,{owner:x,fallbacks:[]});
                }
                if(x.m_IsNativeTextSettingsDirty){
                    const row=settings.get(key);
                    row.fallbacks=notify(x.externalGlobalFallbackProvider,[])||
                        (x.m_FallbackFontAssets||[]).map(f=>byAsset.get(f)?.ptr).filter(Boolean);
                    x.m_IsNativeTextSettingsDirty=false;
                    revision++;
                }
                return key;
            }
        }
        bad('Unknown text setting '+name);
    }
    function styleApi(name,x){
        const styles=x.m_StyleList??=[];
        if(name==='get_styles')return styles;
        if(name!=='RefreshStyles')bad('Unknown style sheet operation '+name);
        const lookup=x.$names=new Map();
        for(const style of styles)if(style?.m_Name){
            const key=style.m_Name.toUpperCase();
            if(!lookup.has(key))lookup.set(key,style);
        }
        revision++;
    }
    function preload(s,owner){
        const re=/<(font|sprite)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
        for(let m;(m=re.exec(s));){
            const font=m[1].toLowerCase()==='font',name=m[2]??m[3]??m[4];
            if(name&&name.toLowerCase()!=='default'&&(!font||!/^\d+$/.test(name)))
                delegate(font?'externalFontAssetLoader':'externalSpriteAssetLoader',[S.entityId(owner),name]);
        }
    }
    function sprite(settingsId,asset,name,hint){
        const x={};
        if(!delegate('externalSpriteResolver',[S.entityId(settings.get(settingsId)?.owner),hash(asset),hash(name),
            hint,ref(x,'id',-1),ref(x,'entity',null),ref(x,'metrics',null),ref(x,'scale',1)]))return null;
        return x;
    }
    function resolve(input){
        // A font returned by an external asset loader might have obtained its
        // managed identity after shaping. Bind only a matching live owner.
        let remapped=0;
        for(const result of Array.isArray(input)?input:[input]){
            for(const mesh of result?.m_MeshInfosPtr||[]){
                const f=byPointer.get(mesh.$font);
                if(!mesh.textAssetId&&f?.owner){
                    mesh.textAssetId=S.entityId(f.owner);
                    remapped=1;
                }
            }
        }
        return remapped;
    }
    function external(name){return byPointer.get(delegate('externalFontAssetResolver',[hash(name)]))}
    function pick(f,settingsId,cp,weight,italic){
        const seen=new Set();
        function tryFace(item){
            if(!item||seen.has(item))return null;
            seen.add(item);
            const link=(italic?item.italic:item.weights)?.[Math.round(weight/100)];
            const alternative=link&&tryFace(byPointer.get(link));
            if(alternative)return alternative;
            index(item);
            if(id(item,cp))return item;
            for(const ptr of item.fallbacks||[]){
                const local=tryFace(byPointer.get(ptr));
                if(local)return local;
            }
            return null;
        }
        const local=tryFace(f);
        if(local)return local;
        for(const ptr of settings.get(settingsId)?.fallbacks||[]){
            const global=tryFace(byPointer.get(ptr));
            if(global)return global;
        }
        return f;
    }
    // List growth, a SetItem or a table replacement changes a layout even
    // when the backing text and generation settings have not changed.
    function current(stamp){
        if(stamp!==revision)return false;
        for(const f of byPointer.values())if(f.table)index(f);
        return stamp===revision;
    }
    return {assetApi,settingsApi,styleApi,face,id,glyph,shape,paragraph,preload,external,resolve,pick,sprite,current,
        byPointer,settings,stringArg,hash,get revision(){return revision}};
}
// The handles are scene-local integers, never native pointers. Unity owns
// allocation and release through TextGenerationInfo.Create/Destroy.
function polyTextCore(M,S){
    const {v2,copy}=M;
    const services=polyTextFaces(S);
    const generate=polyTextRuns(M,S,services);
    const edit=polyTextEditing(M,S,services.stringArg);
    const states=new Map();
    let next=1;
    const fail=message=>{throw S.exception(message,'System.InvalidOperationException')};
    function readBuffer(buffer,n){
        if(n===0)return '';
        if(!buffer||!Number.isInteger(n)||n<0||n>262144||n>S.buffers.count(buffer))
            fail('Invalid native text buffer length');
        const block=S.buffers.check(buffer);
        return services.stringArg({first:buffer.start,values:block.data,length:n});
    }
    const span=values=>({$type:'System.Span`1',$struct:true,
        source:values,values,first:0,length:values?.length||0});
    function state(handle){
        const s=states.get(handle);
        if(!s)fail('Text generation handle has been released');
        return s;
    }
    function empty(){
        return {$type:'TextCore.Text.NativeTextInfo',$struct:true,m_MeshInfosPtr:[],
            meshInfoCount:0,totalWidth:0,totalHeight:0,isElided:false,hasMultipleColors:false};
    }
    function library(name,target,a,b,c){
        if(name==='.ctor'){
            // The Unicode category table comes from the installed Unity
            // runtime. HarfBuzz and SheenBidi use their own local data.
            const lib={$type:'TextCore.Text.TextLib',m_Ptr:next++};
            if(target?.$ref)S.write(target,lib);
            return lib;
        }
        const s=b?state(b):{};
        const text=readBuffer(a.textBufferPtr,a.textBufferLength||0);
        const measure=name==='MeasureText';
        if(!measure&&name!=='GenerateText')fail('Unknown layout request '+name);
        // Buffer identity is not a cache key. A component can change
        // the contents of a native allocation without reallocating.
        const key=JSON.stringify({...a,textBufferPtr:null});
        const cached=!measure&&s.layout&&s.source===text&&s.key===key&&services.current(s.revision);
        if(c)S.write(c,+!!cached);
        const layout=cached?s.layout:generate(a,text,measure);
        if(measure)return v2(layout.info.totalWidth/64,layout.info.totalHeight/64);
        s.key=key;s.source=text;s.revision=services.revision;s.layout=layout;
        return copy(layout.info);
    }
    function info(name,a,b){
        if(name==='Create'){
            const handle=next++;
            states.set(handle,{permanent:!!a});
            return handle;
        }
        if(name==='Destroy'){states.delete(a);return}
        const s=state(a).layout;
        const line=s?.lines[b],g=s?.glyphs[b];
        switch(name){
            case 'GetTextInfo':return s?copy(s.info):empty();
            case 'GetParsedText':return s?.text||'';
            case 'GetParsedTextLength':return s?.text.length||0;
            case 'GetWords':{
                const words=s?.bounds.words||[];
                let array=S.get(b);
                if(!array||array.length<words.length)array=new Array(words.length);
                for(let i=0;i<words.length;i++){
                    const {start,end}=words[i];
                    array[i]={$type:'RangeInt',$struct:true,start,length:end-start};
                }
                S.write(b,array);
                return words.length;
            }
            case 'GetLineCount':return s?.lines.length||0;
            case 'GetGlyphCount':return s?.glyphs.length||0;
            case 'GetGlyphRenderInfo':return g?copy(g):S.zero('TextCore.Text.NativeGlyphRenderInfo');
            case 'GetLogicalIndexFromGlyphIndex':return g?.textRangeStart??-1;
            case 'GetLineStartIndex':return line?.start||0;
            case 'GetLineAscender':return line?.ascender||0;
            case 'GetLineBaselineY':return line?.baseline||0;
            case 'GetLineWidth':return line?.width||0;
            case 'GetLineHeight':return line?.height||0;
            case 'GetLineXOrigin':return line?.x||0;
        }
        fail('Unknown generation query '+name);
    }
    return function textCall(type,name,target,args){
        const [a,b,c]=args,x=S.get(target);
        switch(type){
            case 'TextCore.NativeTextGenerationSettings':
                if(name!=='SetTextBuffer')break;
                if(b<0||b>S.buffers.count(a))fail('Invalid text buffer range');
                x.textBufferPtr=a;x.textBufferLength=b;
                return;
            case 'TextCore.NativeRichTextAssetRegistry':
                if(name==='HashName')return services.hash(services.stringArg(a));
                if(name==='PreloadAssetsFromTags')return services.preload(readBuffer(a.m_Buffer,a.m_Length),b);
                break;
            case 'TextCore.Text.NativeTextInfo':return span(x.m_MeshInfosPtr);
            case 'TextCore.Text.ATGMeshInfo':return span(x.m_TextElementInfosPtr);
            case 'TextCore.Text.TextLib':return library(name,target,a,b,c);
            case 'TextCore.Text.TextSelectionService':
            case 'TextCore.Text.TextEditingService':return edit(state(a),name,args);
            case 'TextCore.Text.TextGenerationInfo':return info(name,a,b);
            case 'TextCore.Text.TextSettings':return services.settingsApi(name,x,a,b);
            case 'TextCore.Text.TextStyleSheet':return services.styleApi(name,x);
            case 'TextCore.Text.FontAsset':return services.assetApi(name,x,args);
            case 'TextCore.Text.OSFontFallbackResolver':return services.resolve(a);
            // The editor-only callback is absent in a standalone Lens.
            case 'TextCore.Text.TextHandle':
                if(name==='GetICUAssetStaticFalback')return S.files?.files.find(t=>!t.$dead&&t.name==='icudt73l')||null;
        }
        fail('Unknown TextCore call '+type+'.'+name);
    };
}
