// World-space text shares the same vertex, material and renderer paths as a
// procedural mesh. The packed texture is immutable. Measuring a label or
// instantiating it never changes another renderer's UVs or geometry.
function polyWorldText(M,S){
    const {color,v,v2,copy,ar,clamp}=M;
    const {fonts,row,advance,lookup}=S.typography,labels=new Set();
    const builtin=fonts[S.doc.legacyFont];
    const defaults={fontSize:0,fontStyle:0,anchor:0,alignment:0,richText:true,
        characterSize:1,offsetZ:0,lineSpacing:1,tabSize:4};
    const byte=x=>Math.round(Math.fround(clamp(x)*255))/255;
    const quantize=c=>color(byte(c.r),byte(c.g),byte(c.b),byte(c.a));
    const flat=()=>({x:0,y:0,width:0,height:0});
    const empty=()=>({$type:'CharacterInfo',$struct:true,index:0,uv:flat(),vert:flat(),width:0,size:0,style:0,flipped:0});
    let rebuilt=null;
    for(const f of fonts){
        if(!f.world)continue;
        f.material=S.visual.asset(f.world.material);
        f.requested=new Map();
    }
    function box(face,g,index,size,style){
        const {boxes,pixels}=face.world;
        const variants=boxes?.[face.dynamic?size:face.fontSize];
        const packed=variants?.[style]||variants?.[0];
        if(packed&&index>=0&&index*4+4<=packed.length){
            const i=index*4;
            return [packed.charCodeAt(i)-4352,packed.charCodeAt(i+1)-4352,
                packed.charCodeAt(i+2)-4352,packed.charCodeAt(i+3)-4352];
        }
        const scale=face.dynamic?size/pixels:1;
        return [g[0]*scale,g[1]*scale,g[2]*scale,g[3]*scale];
    }
    function data(face,ch,size,style){
        if(face.manual){
            const info=face.manual.get(ch);
            if(!info)return null;
            const a=info.uv,b=info.vert;
            return [b.x,b.y,b.width,-b.height,a.x,a.y,a.x+(info.flipped?0:a.width),
                a.y+(info.flipped?a.height:0),a.x+(info.flipped?a.width:0),a.y+(info.flipped?0:a.height)];
        }
        const i=lookup[ch],f=face.world,choices=f?.glyphs,entry=(choices?.[style]||choices?.[0])?.[i];
        if(!entry)return null;
        return [...box(face,entry,i,size,style),...entry.slice(4)];
    }
    function info(face,ch,size,style){
        if(face.manual)return copy(face.manual.get(ch));
        const px=size||face.fontSize,entry=data(face,ch,px,style);
        if(!entry)return null;
        const [x,y,w,h,u,t,ru,rt,tu,tt]=entry;
        const result=empty();
        result.index=ch.charCodeAt(0);result.style=style;result.size=size;
        result.width=advance(ch,row(face,px,style,1));
        result.vert={x,y,width:w,height:-h};
        result.uv={x:u,y:t,width:ru+tu-2*u,height:rt+tt-2*t};
        result.flipped=+(ru===u&&rt!==t);
        face.requested.set([result.index,size,style].join('/'),result);
        return copy(result);
    }
    // A Lens can use exported glyph pages only. Keep runtime requests as
    // separate Font objects, sharing immutable coverage but never the mutable
    // name list, character requests, replacement table or material slot.
    let families;
    // Snapshots keep reassignment on one Font from modifying the source of
    // a later CreateDynamicFontFromOSFont request for the original family.
    const sources=fonts.map(f=>({...f}));
    function included(){
        if(!families){
            families=new Map();
            for(const f of sources)if(f.dynamic&&f.world?.glyphs){
                for(const name of [f.name,...(f.world.names||[])]){
                    const key=name?.trim().toLowerCase();
                    if(key&&!families.has(key))families.set(key,f);
                }
            }
        }
        return families;
    }
    function dynamic(requested,pixels){
        const names=Array.isArray(requested)?requested.slice():[requested];
        const known=included();
        let face,entry;
        for(const name of names)if(typeof name==='string'){
            entry=S.fontEngine?.resolve(name);
            if(entry){
                face=sources[entry.font];
                if(face?.world)break;
            }
            face=known.get(name.trim().toLowerCase());
            if(face)break;
        }
        if(!face)face=builtin;
        if(!face?.world)throw S.exception('No packaged dynamic Font is available','System.NotSupportedException');
        const size=pixels>0?pixels:face.fontSize;
        const factor=size/Math.max(1,face.fontSize);
        const chosen=entry||S.doc.fontEngine?.faces?.find(t=>t.font===face.id);
        const title=entry?.family||names[0]||face.name;
        return {...face,$clone:true,$runtimeFont:true,$sourceFace:chosen,name:title,requested:new Map(),manual:null,
            world:{...face.world,names:entry?[title]:names},fontSize:size,ascent:Math.round(face.ascent*factor),
            lineHeight:Math.round(face.lineHeight*factor)};
    }
    function refreshFont(f){
        for(const n of labels)if(n.worldText.font===f)n.worldText.dirty=true;
        for(const n of S.nodes)if(n?.ui?.face===f)S.typography.invalidate(n);
        if(rebuilt)S.broadcast(rebuilt,[f]);
    }
    function font(name,f,args){
        const [a,b,c,d]=args;
        switch(name){
            case '.ctor':
                if(args.length&&a==null)throw S.exception('Expected a font name','System.ArgumentNullException');
                return dynamic(a||[],b);
            case 'CreateDynamicFontFromOSFont':return dynamic(a,b);
            case 'set_fontNames':{
                if(!a)throw S.exception('Expected font names','System.ArgumentNullException');
                const next=dynamic(a,f.fontSize);
                for(const key of ['world','ascent','lineHeight','sizes','rows','material','$sourceFace','manual','requested'])
                    f[key]=next[key];
                refreshFont(f);return;
            }
            case 'GetMaxVertsForString':return 4*((a?.length||0)+1);
            case 'get_fontNames':return f.world.names.slice();
            case 'get_material':return f.material;
            case 'set_material':f.material=a;return;
            case 'HasCharacter':return +(f.manual?f.manual.has(String.fromCharCode(a)):
                !!f.world?.glyphs?.[0]?.[lookup[String.fromCharCode(a)]]);
            case 'GetCharacterInfo':{
                const value=info(f,String.fromCharCode(a),c||0,d||0);
                S.write(b,value||empty());return +!!value;
            }
            case 'RequestCharactersInTexture':
                for(const ch of a||'')info(f,ch,b||0,c||0);
                return;
            case 'get_characterInfo':return Array.from((f.manual||f.requested).values(),copy);
            case 'set_characterInfo':
                f.manual=new Map((a||[]).map(g=>[String.fromCharCode(g.index),copy(g)]));
                refreshFont(f);
                return;
            case 'add_textureRebuilt':case 'remove_textureRebuilt':rebuilt=S.combine(rebuilt,a,name.startsWith('remove'));return;
            default:return S.typography.call('Font',name,f,a);
        }
    }
    function attach(n,source={}){
        if(n.worldText)return n.components.TextMesh;
        const settings={...defaults};
        for(const k in settings)if(source[k]!==undefined)settings[k]=source[k];
        const face=source.runtimeFace||fonts[source.face]||builtin;
        n.kind='MeshRenderer';
        if(!n.components.MeshRenderer)S.attach(n,'MeshRenderer');
        const c=n.components.TextMesh||S.attach(n,'TextMesh');
        const mesh=S.meshes.create('TextMesh');
        n.worldText={settings,font:face,dirty:true,mesh};
        if(!n.label)n.label={text:'',color:color(),size:1.3};
        if(!n.parts?.length||!n.parts[0].material&&!n.parts[0].source){
            n.parts=[{color:color()}];
            const surface=source.surface?S.visual.asset(source.surface):face?.material;
            if(surface)S.visual.setMaterial(n.parts[0],surface,false);
        }
        S.meshes.assign(n,mesh,true);
        labels.add(n);
        return c;
    }
    function snapshot(n,raw){
        const d=n.worldText;
        raw.worldText={...d.settings,face:d.font?.id};
        if(d.font?.$runtimeFont)raw.worldText.runtimeFace=d.font;
        raw.kind='TextMesh';raw.label={...n.label,color:ar(n.label.color)};
    }
    function detach(n){
        labels.delete(n);
        n.components.TextMesh.$dead=true;
        delete n.components.TextMesh;
        delete n.worldText;delete n.label;
        S.meshes.assign(n,null,false);
    }
    function call(type,name,x,args){
        if(type==='Font')return font(name,x,args);
        const n=x.$node,d=n.worldText,s=d.settings,key=name.slice(4),a=args[0];
        if(name.startsWith('get_')){
            if(key==='text')return n.label.text;
            if(key==='color')return copy(n.label.color);
            if(key==='font')return d.font;
            return key==='richText'?+s[key]:s[key];
        }
        if(key==='text')n.label.text=a||'';
        else if(key==='color')n.label.color=quantize(a);
        else if(key==='font')d.font=a||builtin;
        else s[key]=key==='richText'?!!a:a;
        d.dirty=true;
    }
    function rich(text,i,cur,stack){
        const tag=/^<(\/?)(b|i|size|color)(?:=([^>]{1,32}))?>/i.exec(text.slice(i,i+48));
        if(tag){
            const end=!!tag[1],key=tag[2].toLowerCase(),value=tag[3];
            let next=null;
            if(end){
                if(stack.length&&stack[stack.length-1].key===key)next=stack.pop().prev;
            }else if(key==='size'&&/^\d+$/.test(value)&&+value>0)next={...cur,size:+value};
            else if(key==='b'||key==='i')next={...cur,style:cur.style|(key==='b'?1:2)};
            else if(key==='color'){
                const hex=S.fromHtml(value);
                if(hex){
                    const channels=[0,2,4,6].map(i=>parseInt(hex.slice(i,i+2),16)/255);
                    next={...cur,color:color(...channels)};
                }
            }
            if(next){
                if(!end)stack.push({key,prev:cur});
                return {style:next,length:tag[0].length};
            }
        }
    }
    function layout(n){
        const d=n.worldText,label=n.label,s=d.settings,face=d.font,ink=label.color;
        if(!d.dirty&&label.text===d.text&&d.r===ink.r&&d.g===ink.g&&d.b===ink.b&&d.a===ink.a)return;
        d.dirty=false;d.text=label.text;d.r=ink.r;d.g=ink.g;d.b=ink.b;d.a=ink.a;
        const mesh=d.mesh,indices=mesh.parts[0].indices,scale=s.characterSize*.1;
        const base=Math.max(1,s.fontSize||face.fontSize);
        label.size=base*scale;
        const text=label.text||'',f=face.world;
        const [units,first,step,ascent]=f.line;
        const lines=[],stack=[],origin={size:base,style:s.fontStyle,color:ink};
        let cur=origin,width=0,height=0,last='',line=[],em=base,x=0,fallback=!f.glyphs&&!face.manual;
        const kern=face.rows[face.fontSize]?.[0]?.[3];
        let metrics=row(face,base,s.fontStyle,1);
        function finish(){
            if(!lines.length)height=em*first/units;
            else{
                const gap=(lines[lines.length-1].em-em)*(first-ascent);
                height+=(em*step*s.lineSpacing+gap*(s.lineSpacing-1))/units;
            }
            width=Math.max(width,x);
            lines.push({glyphs:line,em,width:x,y:height-(first-ascent)*em/units});
            last='';line=[];em=base;x=0;
        }
        for(let i=0;i<text.length;i++){
            const ch=text[i];
            if(ch==='\n'){finish();continue}
            if(ch==='\r')continue;
            if(ch==='<'&&s.richText){
                const t=rich(text,i,cur,stack);
                if(t){
                    cur=t.style;metrics=row(face,cur.size,cur.style,1);
                    i+=t.length-1;continue;
                }
            }
            const {size,style}=cur;
            em=Math.max(em,size);
            if(ch==='\t'){
                const tab=advance(' ',metrics)*s.tabSize;
                if(tab>0)x=(Math.floor(x/tab)+1)*tab;
                last='';continue;
            }
            if(last&&s.letterSpacing)x+=s.letterSpacing;
            if(last&&kern)x+=(kern[last+ch]||0)*size/Math.max(1,face.fontSize);
            const glyph=data(face,ch,size,style);
            if(!glyph&&ch!==' ')fallback=true;
            if(glyph&&glyph[2]&&glyph[3]&&ch!==' ')line.push({x,glyph,tint:cur.color});
            x+=face.manual?face.manual.get(ch)?.width||0:advance(ch,metrics);
            last=ch;
        }
        finish();
        const left=-(s.anchor%3)*width*.5,top=Math.floor(s.anchor/3)*height*.5;
        mesh.bounds=S.meshes.bounds(v((left+width*.5)*scale,(top-height*.5)*scale,s.offsetZ),
            v(Math.abs(width*scale),Math.abs(height*scale),0));
        d.fallback=fallback;
        let j=0;
        function vertex(x,y,u,w,tint){
            mesh.vertices[j]=v(x*scale,y*scale,s.offsetZ);mesh.uv[j]=v2(u,w);
            mesh.colors[j]=tint;j++;
        }
        if(!fallback)for(const part of lines){
            const offset=left+(width-part.width)*s.alignment*.5,y=top-part.y;
            for(const {x,glyph:g,tint} of part.glyphs){
                const a=x+offset+g[0],b=y+g[1],r=a+g[2],t=b-g[3];
                const start=j;
                vertex(a,t,g[4],g[5],tint);
                vertex(a,b,g[8],g[9],tint);
                vertex(r,b,g[6]+g[8]-g[4],g[7]+g[9]-g[5],tint);
                vertex(r,t,g[6],g[7],tint);
                if(indices.length<start*1.5+6)indices.push(start,start+1,start+2,start,start+2,start+3);
            }
        }
        const topology=j!==mesh.vertexCount;
        mesh.vertices.length=mesh.colors.length=mesh.uv.length=mesh.vertexCount=j;
        indices.length=j*1.5;
        if(!d.temporary)S.meshes.dirty(mesh,topology);
    }
    // Render modifiable UI Toolkit glyphs with the same signed coverage
    // atlas used by TextMesh. Leave a label on the native text renderer if
    // a character cannot be represented by the packed atlas.
    function caption(label,align,w,h,ink){
        const font=label.face||builtin;
        if(!font?.world?.glyphs||!font.material?.texture)return null;
        if(label.panelLayout)return S.toolkit.metrics.mesh(label,w,h,ink);
        const mesh={vertices:[],colors:[],uv:[],parts:[{indices:[]}]};
        const settings={...defaults,characterSize:10,fontSize:label.size,anchor:align||0,alignment:(align||0)%3,
            fontStyle:(label.italic?2:0)|(label.weight===700?1:0)};
        settings.letterSpacing=label.letterSpacing;
        settings.richText=label.richText!==false;
        const worldText={dirty:true,temporary:true,font,settings,mesh};
        layout({worldText,label:{text:label.text,color:ink}});
        if(worldText.fallback)return null;
        const x=(settings.anchor%3-1)*w*.5,y=(1-Math.floor(settings.anchor/3))*h*.5;
        const vertices=[];
        for(let i=0;i<mesh.vertexCount;i++){
            const p=mesh.vertices[i],uv=mesh.uv[i],t=mesh.colors[i];
            vertices.push(p.x+x,p.y+y,p.z,0,0,1,uv.x,uv.y,t.r,t.g,t.b,t.a);
        }
        return {vertices,indices:mesh.parts[0].indices,stride:12,renderType:3,texture:font.material.texture};
    }
    function refresh(){
        for(const n of labels)if(!n.dead&&!n.prefab&&S.active(n))layout(n);
    }
    return {call,attach,snapshot,layout,caption,refresh,detach,glyph:data,rich,release:n=>labels.delete(n)};
}
