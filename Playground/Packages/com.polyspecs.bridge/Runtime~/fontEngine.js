// TextCore's native boundary. Managed text layout, shaping decisions and
// vertex construction run in the original player assemblies.
function polyFontEngine(S){
    const faces=S.doc.fontEngine.faces||[];
    const query=S.adapter.openFace?.();
    const request=new Int32Array(8);
    let out=new ArrayBuffer(65536),words=new Int32Array(out),source=null,point=0,face=0,design=null,info=null;
    const error=message=>{throw S.exception(message,'System.InvalidOperationException')};
    const record=(kind,fields)=>Object.assign({$type:'TextCore.'+kind,$struct:true},fields);
    const ot=(kind,fields)=>record('LowLevel.'+kind,fields);
    const box=(x=0,y=0,w=0,h=0)=>record('GlyphRect',{m_X:x,m_Y:y,m_Width:w,m_Height:h});
    const rect=r=>[r.m_X||0,r.m_Y||0,r.m_Width||0,r.m_Height||0];
    const empty=()=>record('FaceInfo',{});
    function call(op,a=0,b=0,c=0){
        request[0]=op;request[1]=a;request[2]=b;request[3]=c;
        return query(request.buffer,out);
    }
    function glyphIndex(cp,variant=0){return source?call(3,cp,variant)>>>0:0}
    function glyph(id,flags=0){
        if(!source||call(4,id,flags))return null;
        const w=words[1]/64,h=words[2]/64,x=words[3]/64,y=words[4]/64;
        const metrics=record('GlyphMetrics',{m_Width:w,m_Height:h,m_HorizontalBearingX:x,
            m_HorizontalBearingY:y,m_HorizontalAdvance:words[5]/64});
        const bounds=flags&1?box():box(0,0,Math.ceil(x+w)-Math.floor(x),Math.ceil(y)-Math.floor(y-h));
        return {$type:'TextCore.Glyph',m_Index:id,m_Metrics:metrics,m_GlyphRect:bounds,
            m_Scale:1,m_AtlasIndex:0,m_ClassDefinitionType:0};
    }
    function text(offset){
        const bytes=new Uint8Array(out,offset,128);
        let name='';
        for(let i=0;i<bytes.length&&bytes[i];i++)name+=String.fromCharCode(bytes[i]);
        try{return decodeURIComponent(Array.from(name,c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join(''))}
        catch(e){return name}
    }
    function metrics(){
        design=Array.from(words.slice(0,10));
        const [units,up,down,height,underline,thickness]=design;
        const factor=point/(units||1),value=n=>Math.fround(n*factor);
        const family=text(64),style=text(192);
        function at(cp){const i=glyphIndex(cp);return i?glyph(i)?.m_Metrics:null}
        const top=at(72)?.m_HorizontalBearingY??0,mean=at(120)?.m_HorizontalBearingY??0;
        info=record('FaceInfo',{m_FamilyName:family,m_StyleName:style,m_FaceIndex:face,m_PointSize:point,m_Scale:1,
            m_UnitsPerEM:units,m_LineHeight:value(height),m_AscentLine:value(up),m_CapLine:top,m_MeanLine:mean,
            m_Baseline:0,m_DescentLine:value(down),m_SuperscriptOffset:value(up),m_SuperscriptSize:.5,
            m_SubscriptOffset:value(down),m_SubscriptSize:.5,m_UnderlineOffset:value(underline),
            m_UnderlineThickness:value(thickness),m_StrikethroughOffset:Math.fround(mean*.4),
            m_StrikethroughThickness:value(thickness),m_TabWidth:at(32)?.m_HorizontalAdvance??0});
    }
    function load(args){
        const [a,b,c]=args;
        let entry,size=b,index=c||0;
        if(a==null)return 35;
        if(a.$type==='Font')entry=faces.find(x=>x.font===a.id);
        else if(typeof a==='string'){
            if(typeof b==='string'){
                size=c;index=0;
                entry=faces.find(x=>x.family.toLowerCase()===a.toLowerCase()&&(!b||x.style.toLowerCase()===b.toLowerCase()));
            }else entry=faces.find(x=>x.file.toLowerCase()===a.split(/[\\/]/).pop().toLowerCase());
        }else if(Array.isArray(a)||ArrayBuffer.isView(a))entry={buffer:a};
        if(!entry)return typeof a==='string'?1:35;
        if(!query)return 33;
        size=size===undefined?16:size;
        if(size<=0||size>1024||!Number.isFinite(size))return 23;
        if(index<0||!Number.isInteger(index))return 35;
        if(source===entry&&face===index)return point===size?0:setSize(size);
        const bytes=new Uint8Array(entry.buffer||S.adapter.bytes(entry.bytes));
        if(bytes.byteLength>25000000)return 4;
        const data=new Uint8Array(bytes.length+32);
        new Int32Array(data.buffer,0,8).set([1,index,Math.round(size*64)]);
        data.set(bytes,32);
        const status=query(data.buffer,out);
        source=null;info=null;design=null;
        if(status)return status;
        face=index;source=entry;point=size;metrics();
        return 0;
    }
    function setSize(size){
        if(!source)return 35;
        if(size<=0||size>1024||!Number.isFinite(size))return 23;
        const status=call(6,Math.round(size*64));
        if(!status){point=size;metrics()}
        return status;
    }
    function fits(mode,W,H,a,used){
        const [x,y,w,h]=a,dx=w-W,dy=h-H,short=Math.min(dx,dy),long=Math.max(dx,dy);
        if(short<0)return null;
        if(mode===1)return [long,short];
        if(mode===2)return [w*h-W*H,short];
        if(mode===3)return [y+H,x];
        if(mode===4){
            const shared=(a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
            let score=(x===0?H:0)+(y===0?W:0);
            for(const r of used){
                const [l,t,u,v]=rect(r);
                if(x===l+u||x+W===l)score+=shared(y,y+H,t,t+v);
                if(y===t+v||y+H===t)score+=shared(x,x+W,l,l+u);
            }
            return [-score,0];
        }
        return [short,long];
    }
    function pack(r,padding,mode,free,used,distance){
        const [, ,w,h]=rect(r);
        if(!w||!h)return box();
        const border=distance?1:0,d=padding+border;
        const width=w+padding+d,height=h+padding+d;
        let best,x,y;
        for(const slot of free){
            const area=rect(slot),score=fits(mode,width,height,area,used);
            if(score&&(!best||score[0]<best[0]||score[0]===best[0]&&score[1]<best[1])){
                best=score;x=area[0];y=area[1];
            }
        }
        if(!best)return null;
        const next=[],added=[],right=x+width,top=y+height;
        for(const slot of free){
            const [a,b,c,k]=rect(slot);
            if(a>=right||b>=top||a+c<=x||b+k<=y){next.push(slot);continue}
            if(b<y)added.push(box(a,b,c,y-b));
            if(b+k>top)added.push(box(a,top,c,b+k-top));
            if(a<x)added.push(box(a,b,x-a,k));
            if(a+c>right)added.push(box(right,b,a+c-right,k));
        }
        next.push(...added);
        function inside(r,s){
            return r.m_X>=s.m_X&&r.m_Y>=s.m_Y&&r.m_X+r.m_Width<=s.m_X+s.m_Width&&r.m_Y+r.m_Height<=s.m_Y+s.m_Height;
        }
        free.length=0;
        for(let i=0;i<next.length;i++){
            let skip=false;
            for(let j=0;j<next.length;j++){
                if(i===j||!inside(next[i],next[j]))continue;
                if(i>j||!inside(next[j],next[i])){skip=true;break}
            }
            if(!skip)free.push(next[i]);
        }
        used.push(box(x,y,width,height));free.$version=(free.$version||0)+1;used.$version=(used.$version||0)+1;
        return box(x+d,y+d,w,h);
    }
    function ensure(t){
        if(!t||!S.pixels?.readable(t)||!(t.sourceWidth??t.width)||!(t.sourceHeight??t.height))return false;
        S.pixels.prepare(t);
        return true;
    }
    function paint(g,t,padding,mode){
        const [x,y,w,h]=rect(g.m_GlyphRect);
        if(!w||!h)return true;
        if(!source||!ensure(t))return false;
        let code=call(5,g.m_Index,mode||4117,padding);
        if(code===101){
            const needed=64+words[8]*words[9]*words[10];
            if(needed<=out.byteLength||needed>16777216)return false;
            out=new ArrayBuffer(needed);words=new Int32Array(out,0,16);
            code=call(5,g.m_Index,mode||4117,padding);
        }
        if(code)return false;
        const [left,top,bw,bh,channels]=Array.from(words.slice(6,11));
        const pixels=new Uint8Array(out,64),dest=t.data,{width,height}=t.levels[0];
        if(t.format!==1&&t.format!==4)return false;
        const ox=x+left-Math.floor(g.m_Metrics.m_HorizontalBearingX);
        const oy=y+h+top-Math.ceil(g.m_Metrics.m_HorizontalBearingY);
        for(let row=0;row<bh;row++){
            const py=oy-1-row;
            if(py<0||py>=height)continue;
            for(let col=0;col<bw;col++){
                const px=ox+col;
                if(px<0||px>=width)continue;
                const p=py*width+px,j=p*4,i=(row*bw+col)*channels;
                if(t.format===1)dest[p]=pixels[i+channels-1];
                else if(channels===4)for(let c=0;c<4;c++)dest[j+c]=pixels[i+c];
                else{
                    dest[j]=dest[j+1]=dest[j+2]=255;
                    dest[j+3]=pixels[i];
                }
            }
        }
        return true;
    }
    function add(id,padding,packing,free,used,mode,texture){
        if(padding<0||padding>128)return null;
        const g=glyph(id,(mode&8)?0:2);
        if(!g)return null;
        const tmp=free.slice(),marked=used.slice();
        const r=pack(g.m_GlyphRect,padding,packing,tmp,marked,!!(mode&96));
        if(!r)return null;
        g.m_GlyphRect=r;
        if(!paint(g,texture,padding,mode))return null;
        free.length=0;free.push(...tmp);
        if(marked.length>used.length)used.push(marked[marked.length-1]);
        free.$version=tmp.$version+(free.$version||0)||0;used.$version=marked.$version+(used.$version||0)||0;
        return g;
    }
    function records(name,selector){
        if(!source)return null;
        const all=name.startsWith('GetAll'),kind=name.slice(all?6:3,-7);
        const rows=source[kind];
        if(!rows||!rows.length)return null;
        const wanted=all?null:new Set(typeof selector==='number'?[selector]:selector||[]);
        const adjust=(v,i)=>ot('GlyphAdjustmentRecord',{m_GlyphIndex:v[i],
            m_GlyphValueRecord:ot('GlyphValueRecord',{m_XPlacement:v[i+1],m_YPlacement:v[i+2],m_XAdvance:v[i+3],m_YAdvance:v[i+4]})});
        const found=[];
        for(const row of rows){
            if(!row[0])continue;
            if(wanted&&!wanted.has(row[0])&&(kind==='LigatureSubstitution'||!wanted.has(row[kind==='PairAdjustment'?5:3])))continue;
            if(kind==='PairAdjustment')found.push(ot('GlyphPairAdjustmentRecord',{
                m_FirstAdjustmentRecord:adjust(row,0),m_SecondAdjustmentRecord:adjust(row,5),m_FeatureLookupFlags:row[10]}));
            else if(kind==='LigatureSubstitution')found.push(ot('LigatureSubstitutionRecord',{
                m_ComponentGlyphIDs:row.slice(0,-1),m_LigatureGlyphID:row[row.length-1]}));
            else{
                const anchor=ot('GlyphAnchorPoint',{m_XCoordinate:row[1],m_YCoordinate:row[2]});
                const shift=ot('MarkPositionAdjustment',{m_XPositionAdjustment:row[4],m_YPositionAdjustment:row[5]});
                found.push(kind==='MarkToMarkAdjustment'?ot('MarkToMarkAdjustmentRecord',{
                    m_BaseMarkGlyphID:row[0],m_BaseMarkGlyphAnchorPoint:anchor,m_CombiningMarkGlyphID:row[3],m_CombiningMarkPositionAdjustment:shift
                }):ot('MarkToBaseAdjustmentRecord',{m_BaseGlyphID:row[0],m_BaseGlyphAnchorPoint:anchor,
                    m_MarkGlyphID:row[3],m_MarkPositionAdjustment:shift}));
            }
        }
        return found.length?found:null;
    }
    return function fontOperation(name,args,param){
        const [a,b,c,d,e,f,g,h]=args;
        if(name.endsWith('Records'))return records(name,a);
        switch(name){
            case 'InitializeFontEngine':return query||!S.doc.fontEngine.native?0:33;
            case 'UnloadFontFace':case 'DestroyFontEngine':
                source=null;info=null;design=null;
                return query?call(2):0;
            case 'LoadFontFace':return load(args);
            case 'SetFaceSize':return setSize(a);
            case 'GetFaceInfo':return info?{...info}:empty();
            case 'GetFontFaces':return source?[info.m_StyleName]:null;
            case 'GetSystemFontNames':return Array.from(new Set(faces.map(x=>x.family)));
            case 'GetGlyphIndex':return glyphIndex(a);
            case 'GetVariantGlyphIndex':return glyphIndex(a,b);
            case 'TryGetGlyphWithUnicodeValue':case 'TryGetGlyphWithIndexValue':{
                const id=name==='TryGetGlyphWithIndexValue'?a:glyphIndex(a);
                const item=id||name==='TryGetGlyphWithIndexValue'?glyph(id,b):null;
                S.write(c,item);
                return +!!item;
            }
            case 'ResetAtlasTexture':
                if(ensure(a)){a.data.fill(0);S.pixels.call('Apply',a,[false,false])}
                return;
            case 'TryAddGlyphToTexture':{
                const result=add(a,b,c,d,e,f,g);
                S.write(h,result);
                if(result&&g?.data)S.pixels.call('Apply',g,[false,false]);
                return +!!result;
            }
            case 'TryAddGlyphsToTexture':{
                const result=[],pending=[];
                for(const id of a){
                    const entry=add(id,b,c,d,e,f,g);
                    if(entry)result.push(entry);else pending.push(id);
                }
                a.length=0;a.push(...pending);a.$version=(a.$version||0)+1;
                S.write(h,result);
                if(result.length&&g?.data)S.pixels.call('Apply',g,[false,false]);
                return +(pending.length===0);
            }
        }
        error('Unhandled FontEngine operation '+name);
    };
}
