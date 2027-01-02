// TextCore layout in 26.6 points. Keep three index spaces: source tokens,
// UTF-16 offsets in the parsed string, and the glyphs in each atlas.
function polyTextRuns(M,S,faces){
    const {v,v2,q}=M;
    const kind='TextCore.Text.';
    const record=(name,values)=>Object.assign({$type:kind+name,$struct:true},values);
    const fixed=x=>Math.round(x*64);
    const int=Math.trunc;
    const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
    const dimension=(x,em)=>{
        const n=parseFloat(x);
        if(!Number.isFinite(n))return 0;
        if(x.endsWith('%'))return Math.round(n*em*.01);
        if(x.endsWith('em'))return Math.round(n*em);
        return fixed(n);
    };
    const colorsEqual=(a,b)=>a.r===b.r&&a.g===b.g&&a.b===b.b&&a.a===b.a;
    function parse(c,primary,raw,em){
        const styles=[],offsets=new Map(),sprites=new Map(),frames=[];
        let text='',literal=false,links=0,space=0,tinted=false;
        const initial={font:primary,flags:c.fontStyle||0,weight:c.fontWeight||400,color:c.color,
            size:em,shift:0,align:c.horizontalAlignment||0,nobr:false,link:-1,extra:0,mono:0};
        let style=initial;
        // Collapse ordinary spaces per line, preserving explicit line
        // breaks, nonbreaking spaces and character styles on either side.
        function trimSpace(){
            if(!text.endsWith(' '))return;
            text=text.slice(0,-1);
            styles.pop();
            offsets.delete(text.length);
        }
        function append(input,token=style){
            if(!input)return;
            if(c.preProcessFlags&1){
                if(input===' '||input==='\t'){
                    if(!text.length||text.endsWith(' ')||text.endsWith('\n')||text.endsWith('\r'))return;
                    input=' ';
                }else if(input==='\n'||input==='\r')trimSpace();
            }
            if(token.flags&8)input=input.toLowerCase();
            else if(token.flags&48){
                if((token.flags&32)&&input!==input.toUpperCase())token={...token,size:int(token.size*.8)};
                input=input.toUpperCase();
            }
            if(space){offsets.set(text.length,space);space=0}
            if(styles.length&&!colorsEqual(styles[0].color,token.color)||token.mark)tinted=true;
            text+=input;
            for(let j=0;j<input.length;j++)styles.push(token);
        }
        function rich(tag,depth){
            const m=/^(\/)?([#\w-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?(.*)$/.exec(tag);
            if(!m)return false;
            let key=m[2].toLowerCase(),value=m[3]??m[4]??m[5]??'';
            if(literal&&!(key==='noparse'&&m[1]))return false;
            if(key==='noparse'){literal=!m[1];return true}
            if(key[0]==='#'){value=key;key='color'}
            if(m[1]){
                for(let n=frames.length-1;n>=0;n--){
                    const frame=frames[n];
                    if(frame.key!==key)continue;
                    frames.splice(n,1);
                    if(frame.closing){scan(frame.closing,depth+1);return true}
                    style={...style,...frame.previous};return true;
                }
                return false;
            }
            const changed={};
            const flags={b:1,i:2,u:4,lowercase:8,uppercase:16,allcaps:16,smallcaps:32,s:64,sup:128,sub:256,mark:512};
            if(Object.prototype.hasOwnProperty.call(flags,key)){
                changed.flags=style.flags|flags[key];
                if(key==='b')changed.weight=700;
                if(key==='mark'){
                    const rgba=S.fromHtml(value)||'ffff0040';
                    const [r,g,b,a]=rgba.match(/[a-f\d]{2}/gi).map(v=>parseInt(v,16));
                    changed.mark={r,g,b,a};
                }
                if(key==='sub'||key==='sup'){
                    const info=style.font.info,up=key==='sup';
                    const ratio=info[up?'m_SuperscriptSize':'m_SubscriptSize']||.5;
                    changed.lineSize=style.size;
                    changed.size=Math.max(1,Math.round(style.size*ratio));
                    const offset=info[up?'m_SuperscriptOffset':'m_SubscriptOffset']??(up?info.m_AscentLine:info.m_DescentLine);
                    changed.shift=style.shift+int(offset*changed.size/info.m_PointSize);
                }
            }else switch(key){
                case 'br':append('\n');return true;
                case 'nbsp':append('\u00a0');return true;
                case 'zwsp':append('\u200b');return true;
                case 'shy':append('\u00ad');return true;
                case 'nobr':changed.nobr=true;break;
                case 'align':{
                    const align=({left:0,center:1,right:2,justified:3,flush:4})[value.toLowerCase()];
                    if(!Number.isInteger(align))return false;
                    changed.align=align;break;
                }
                case 'size':{
                    const n=dimension(value,em)+(/^[+-]/.test(value)?em:0);
                    if(n<=0||n>16384*64)return false;
                    changed.size=n;break;
                }
                case 'link':case 'a':changed.link=links++;break;
                case 'color':case 'alpha':{
                    const hex=key==='alpha'?value.replace(/^#/,''):S.fromHtml(value);
                    if(!hex)return false;
                    const data=hex.match(/[\da-f]{2}/gi)?.map(s=>parseInt(s,16));
                    if(data?.length===1&&key==='alpha'){
                        style={...style,color:{...style.color,a:data[0]}};return true;
                    }
                    if(data?.length!==4)return false;
                    changed.color={r:data[0],g:data[1],b:data[2],a:Math.min(data[3],c.color.a)};break;
                }
                case 'space':space+=dimension(value,style.size);return true;
                case 'voffset':changed.shift=dimension(value,style.size);break;
                case 'cspace':changed.extra=dimension(value,style.size);break;
                case 'mspace':changed.mono=dimension(value,style.size);break;
                case 'font-weight':{
                    const weight=Number(value);
                    if(!Number.isInteger(weight)||weight<100||weight>900)return false;
                    changed.weight=weight;break;
                }
                case 'font':{
                    const font=value.toLowerCase()==='default'?primary:faces.external(value);
                    if(!font)return false;
                    changed.font=font;break;
                }
                case 'sprite':{
                    const numeric=/^\d+$/.test(value);
                    const name=/\bname\s*=\s*["']?([^'"\s>]+)/i.exec(m[6])?.[1]||'';
                    const index=numeric?+value:Number(/\bindex\s*=\s*(\d+)/i.exec(m[6])?.[1]??-1);
                    const sprite=faces.sprite(c.textSettings,numeric?'':value,name,index);
                    if(!sprite)return false;
                    sprites.set(text.length,sprite);append('\ufffc');return true;
                }
                case 'style':{
                    const sheet=faces.settings.get(c.textSettings)?.owner.m_DefaultStyleSheet;
                    const preset=sheet?.$names?.get(value.toUpperCase());
                    if(!preset||depth>=12)return false;
                    frames.push({key,closing:preset.m_ClosingDefinition||''});
                    scan(preset.m_OpeningDefinition||'',depth+1);return true;
                }
                default:return false;
            }
            if(frames.length>=256)return false;
            const previous={};
            for(const name of Object.keys(changed))previous[name]=style[name];
            frames.push({key,previous});
            style={...style,...changed};
            return true;
        }
        const escapes={n:'\n',t:'\t',r:'\r','\\':'\\'};
        let remaining=524288;
        function scan(input,depth){
            if(depth>12)return;
            for(let i=0;i<input.length;){
                if(--remaining<0)throw S.exception('Excessive rich-text expansion');
                if(input[i]==='<'&&c.richTextEnabled){
                    const end=input.slice(i+1,i+1025).indexOf('>');
                    if(end>0&&rich(input.slice(i+1,i+1+end),depth)){i+=end+2;continue}
                }
                let symbol=String.fromCodePoint(input.codePointAt(i));i+=symbol.length;
                if(symbol==='\\'&&(c.preProcessFlags&2)&&i<input.length){
                    if(escapes[input[i]])symbol=escapes[input[i++]];
                    else if(input[i]==='u'||input[i]==='U'){
                        const n=input[i]==='u'?4:8,hex=input.slice(i+1,i+1+n);
                        const code=parseInt(hex,16);
                        if(hex.length===n&&/^[0-9a-f]+$/i.test(hex)&&code<=0x10ffff){
                            symbol=String.fromCodePoint(code);i+=1+n;
                        }
                    }
                }
                append(symbol);
            }
        }
        scan(raw,0);
        if(c.preProcessFlags&1)trimSpace();
        return {styles,offsets,sprites,text,tinted,initial};
    }
    function metric(info,size){
        const sample=info.m_PointSize||1;
        const scale=size*(info.m_Scale||1)/sample;
        // FaceInfo fields have Single precision, including JSON input
        // rounded by the exporter. Round before quantizing to 26.6.
        const scaled=value=>int(Math.fround(Math.fround(value)*scale));
        const top=scaled(info.m_AscentLine),below=scaled(-info.m_DescentLine);
        const height=top+below;
        return {scale,top,below,height,advance:scaled(info.m_LineHeight)||height};
    }
    function localShape(font,text,size,flags){
        // An authored atlas may have no source font. In that case use
        // its advances and pair records, with no access to editor files.
        const values=[];
        let previous;
        if(!font.pairs||font.pairTable!==font.owner?.m_FontFeatureTable?.m_GlyphPairAdjustmentRecords){
            font.pairTable=font.owner?.m_FontFeatureTable?.m_GlyphPairAdjustmentRecords;
            font.pairs=new Map();
            for(const rule of font.pairTable||[]){
                const a=rule.m_FirstAdjustmentRecord,b=rule.m_SecondAdjustmentRecord;
                font.pairs.set(a.m_GlyphIndex*65536+b.m_GlyphIndex,[a.m_GlyphValueRecord,b.m_GlyphValueRecord]);
            }
        }
        const scale=size/(font.info.m_PointSize||1);
        for(let i=0;i<text.length;){
            const cp=text.codePointAt(i),id=faces.id(font,cp);
            const g=faces.glyph(font,id);
            const adv=Math.round((g?.m_Metrics.m_HorizontalAdvance||0)*scale);
            const pair=!(flags&6)&&font.pairs.get(previous*65536+id);
            let x=0,y=0,add=0;
            if(pair&&values.length){
                const [a,b]=pair,k=values.length;
                values[k-4]+=int(a.m_XAdvance*scale);values[k-2]+=int(a.m_XPlacement*scale);values[k-1]+=int(a.m_YPlacement*scale);
                x=int(b.m_XPlacement*scale);y=int(b.m_YPlacement*scale);add=int(b.m_XAdvance*scale);
            }
            values.push(id,i,adv+add,0,x,y);
            previous=id;i+=cp>=65536?2:1;
        }
        return values;
    }
    function runs(c,parsed,bounds){
        const {text,styles,offsets,sprites}=parsed;
        const bidi=faces.paragraph(text,c.languageDirection===1);
        const result=[],groups=[];
        for(const ch of bounds.clusters){
            const {start,cp,end}=ch;
            const style=styles[start];
            const sprite=sprites.get(start);
            const level=bidi?.level[start]??(c.languageDirection||0),script=bidi?.script[start]||0;
            const weight=style.flags&1?700:style.weight,italic=!!(style.flags&2);
            const special=ch.hard||cp===9||cp===0xad||cp===0x200b||cp===3||sprite;
            const font=special?style.font:faces.pick(style.font,c.textSettings,cp,weight,italic);
            const last=groups[groups.length-1];
            if(last&&!special&&!last.special&&last.style===style&&last.font===font&&
                last.script===script&&last.level===level&&!offsets.has(start))last.end=end;
            else groups.push({style,font,start,end,level,script,special,sprite,weight,italic});
        }
        for(const group of groups){
            const {font,start,end,level,style,special,sprite,weight,italic}=group;
            const size=style.size,rtl=(level&1)!==0;
            const box=metric(font.info,size);
            const lineBox=style.lineSize?metric(font.info,style.lineSize):box;
            const fakeBold=weight>=700&&style.font===font,fakeItalic=italic&&style.font===font;
            const settings=(rtl?1:0)|(c.disableAdvancedFontFeatures?2:0);
            const value=text.slice(start,end);
            let records;
            if(!special)records=faces.shape(font,value,size,settings)||localShape(font,value,size,settings);
            const byCluster=new Map();
            if(records)for(let j=0;j<records.length;j+=6){
                const i=start+records[j+1];
                if(i<start||i>=end)throw S.exception('Invalid cluster from shaper');
                const list=byCluster.get(i)||[];
                list.push({id:records[j],advance:records[j+2],dx:records[j+4],dy:records[j+5]});
                byCluster.set(i,list);
            }
            if(!byCluster.size)byCluster.set(start,[]);
            const sequence=Array.from(byCluster.keys()).sort((a,b)=>a-b);
            for(let n=0;n<sequence.length;n++){
                const i=sequence[n],j=sequence[n+1]??end;
                const ch=bounds.clusters[bounds.at[i]],items=byCluster.get(i);
                const blank=ch.blank&&ch.cp!==0xa0,tab=ch.cp===9;
                let advance=0;
                if(tab)items.push({id:faces.id(font,32),dx:0,dy:0,advance:0});
                if(sprite)items.push({id:sprite.id,advance:Math.round(sprite.metrics.m_HorizontalAdvance*sprite.scale*box.scale),
                    sprite,dx:0,dy:0});
                for(const g of items){
                    if(!g.id&&!sprite&&!ch.blank){
                        const id=faces.id(font,0x25a1)||faces.id(font,0xfffd)||faces.id(font,63);
                        if(id){g.id=id;g.advance=Math.round((faces.glyph(font,id)?.m_Metrics.m_HorizontalAdvance||0)*box.scale)}
                    }
                    advance+=g.advance;
                }
                const tracking=style.extra+(blank?Math.floor:int)(size*(c.characterSpacing||0)/6400)+
                    int(size*(fakeBold?font.boldSpacing||0:font.normalSpacingOffset||0)/6400);
                const extra=tracking+(blank?int(size*(c.wordSpacing||0)/6400):0);
                const space=int((font.info.m_TabWidth||font.info.m_PointSize*.25)*box.scale);
                const move=style.mono?int((style.mono-advance)*.5):0;
                const gap=offsets.get(i)||0;
                const index=ch.token;
                result.push({start:i,end:j,cp:ch.cp,level,style,font,items,box,lineBox,fakeBold,fakeItalic,
                    hard:ch.hard,blank,tab,space,move,gap,tracking,extra,advance:style.mono||advance,index,
                    soft:!style.nobr&&(blank||ch.cp===45||ch.cp===0xad||ch.cp===0x200b||
                        ch.cp>=0x2e80&&ch.cp<=0x9fff)});
            }
        }
        return result;
    }
    function reorder(items,rtl){
        if(!items.length)return items;
        let highest=0,lowest=126;
        for(let i=items.length-1;i>=0&&(items[i].blank||items[i].hard);i--)items[i].level=+rtl;
        for(const t of items){
            highest=Math.max(highest,t.level);
            if(t.level%2===1)lowest=Math.min(lowest,t.level);
        }
        for(let level=highest;level>=lowest;level--){
            for(let a=0;a<items.length;){
                if(items[a].level<level){a++;continue}
                let b=a+1;
                while(b<items.length&&items[b].level>=level)b++;
                for(let i=a,j=b-1;i<j;i++,j--)[items[i],items[j]]=[items[j],items[i]];
                a=b;
            }
        }
        return items;
    }
    function flow(c,items,initial){
        const rows=[];
        const max=c.screenWidth>=0?c.screenWidth:Infinity;
        const wrap=c.wordWrapEnabled&&(max>0||c.panel)&&Number.isFinite(max);
        let total=0,width=0;
        for(let a=0;a<items.length;){
            let cursor=0,stop=a,soft=-1;
            for(;stop<items.length;stop++){
                const t=items[stop];
                if(t.hard){stop++;break}
                if(t.tab){
                    const tab=Math.max(1,int((t.font.info.m_TabWidth||1)*t.box.scale*(t.font.tabMultiple||1)));
                    t.advance=tab-cursor%tab;
                }
                if(wrap&&stop>a&&!t.blank&&cursor+t.gap+t.advance>max){
                    if(soft>a)stop=soft;
                    break;
                }
                cursor+=t.gap+t.advance+t.extra;
                if(t.soft)soft=stop+1;
            }
            if(stop<=a)stop=a+1;
            const units=items.slice(a,stop),first=units[0],last=units[units.length-1];
            let top=0,desc=0,lead=0,used=0,span=0;
            let trim=units.length;
            if(stop<items.length&&!last.hard)while(trim&&units[trim-1].blank)trim--;
            for(let i=0;i<units.length;i++){
                const t=units[i];
                top=Math.max(top,t.lineBox.top);
                desc=Math.max(desc,t.lineBox.below);
                lead=Math.max(lead,t.lineBox.advance);
                t.trim=i>=trim;
                if(!t.trim&&!t.hard){
                    span=used+t.gap+t.advance;
                    used=span+t.extra;
                }
            }
            const h=top+desc;
            const extra=int(initial.size*((c.lineSpacing||0)+(last.hard?c.paragraphSpacing||0:0))/6400);
            const after=last.end;
            const end=last.hard||last.trim?last.start:after;
            rows.push({units,start:first.start,end,after,top:total,height:h,ascender:top,baseline:total+top,
                width:span,x:0,stops:[],cells:[],final:last.hard||stop===items.length});
            total+=stop<items.length?lead+extra:h;
            width=Math.max(width,span);
            a=stop;
        }
        if(items.length&&items[items.length-1].hard){
            const last=items[items.length-1],h=last.box.advance;
            rows.push({units:[],start:last.end,end:last.end,after:last.end,top:total,
                height:h,ascender:0,baseline:total+h,x:0,width:0,stops:[],cells:[],final:true,terminal:true});
        }
        return {rows,total,width};
    }
    function elide(c,flow,primary){
        if(!c.overflow)return false;
        const rows=flow.rows,width=c.screenWidth<0?Infinity:c.screenWidth;
        let elided=false,excess=-1;
        if(c.screenHeight>=0&&rows.length>1){
            const overflow=rows.findIndex(l=>!l.terminal&&l.top+l.height>c.screenHeight);
            if(overflow>=0){
                excess=Math.max(0,overflow-1);
                flow.hidden=rows.slice(excess+1).flatMap(l=>l.units);
                rows.length=excess+1;
                flow.total=rows[excess].top+rows[excess].height;
            }
        }
        flow.width=0;
        for(let i=0;i<rows.length;i++){
            const line=rows[i];
            if(line.units.length&&(line.width>width||excess===i)){
                const visible=line.units.filter(t=>!t.hard&&!t.trim);
                if(!visible.length)continue;
                const sample=c.overflow===2?visible[0]:visible[visible.length-1];
                const font=faces.pick(primary,c.textSettings,0x2026,sample.style.weight,false);
                const id=faces.id(font,0x2026);
                const box=metric(font.info,sample.style.size);
                const advance=Math.round((faces.glyph(font,id)?.m_Metrics.m_HorizontalAdvance||0)*box.scale)||sample.style.size;
                // The middle position reserves half the remaining width for
                // the prefix. Fill the suffix with the space actually left.
                // Keep whole shaped clusters, including kerning and tracking.
                let used=advance,left=0,right=visible.length,tail=0;
                if(c.overflow!==2){
                    const prefix=c.overflow===3?(width-advance)/2:width-advance;
                    while(left<right){
                        const t=visible[left];
                        const w=t.advance+t.gap+t.extra;
                        const allowance=c.overflow===3||t.blank?0:t.tracking;
                        if(used-advance+w-allowance>prefix)break;
                        used+=w;tail=t.tracking;left++;
                    }
                }
                if(c.overflow!==1){
                    const tracking=visible[visible.length-1].tracking;
                    while(left<right){
                        const t=visible[right-1];
                        const w=t.advance+t.gap+t.extra;
                        if(used+w-tracking>width)break;
                        used+=w;tail=tracking;right--;
                    }
                }
                for(let j=left;j<right;j++)visible[j].elided=true;
                // TextCore paints a shorter line but preserves insertion
                // positions in the source string. End and start anchor the
                // uncut run on the visible side. Middle replaces the last
                // hidden advance, leaving all prior hidden stops coincident.
                let last=left;
                if(c.overflow===1){
                    while(last&&visible[last-1].blank)last--;
                    // Spaces reserve their advance and word spacing. Remove
                    // tracking from the last non-space cluster, the same
                    // stop that owns the trailing caret. A negative spacing
                    // can round differently on a blank in 26.6 units.
                    if(last)tail=visible[last-1].tracking;
                }else last=visible.length;
                used-=tail;
                if(last)visible[last-1].caretTrim=tail;
                if(c.overflow===3){
                    for(let j=left;j<right;j++)visible[j].caretAdvance=j===right-1?advance:0;
                }
                line.caretShift=c.overflow===2?used-line.width:0;
                line.ellipsis={font,box,id,advance,style:sample.style,
                    fakeBold:sample.fakeBold,fakeItalic:sample.fakeItalic,
                    trim:right===visible.length?tail:0};
                line.width=used;elided=true;
            }
            flow.width=Math.max(flow.width,line.width);
        }
        return elided;
    }
    function output(c,em,primary,parsed,bounds,flow,measure){
        const {text,initial}=parsed;
        const truncated=elide(c,flow,primary),lines=flow.rows;
        const info=record('NativeTextInfo',{m_MeshInfosPtr:[],meshInfoCount:0,totalWidth:flow.width,totalHeight:flow.total,
            isElided:truncated,hasMultipleColors:parsed.tinted});
        if(measure)return {info};
        const meshes=info.m_MeshInfosPtr,byFont=new Map(),glyphs=[],carets=new Array(text.length+1);
        const visual=c.panel?[]:null;
        let dy=0;
        switch(c.verticalAlignment){
            case 1:dy=int((c.screenHeight-flow.total)/2);break;
            case 2:dy=c.screenHeight-flow.total;break;
            case 3:dy=int(c.screenHeight/2)-(lines[0]?.ascender||0);break;
            case 4:dy=int((c.screenHeight-flow.total)/2);break;
            case 5:dy=int((c.screenHeight+primary.info.m_CapLine*em/primary.info.m_PointSize)/2)-(lines[0]?.ascender||0);break;
        }
        if(c.screenHeight<0)dy=0;
        dy+=c.verticalOffset||0;
        function mesh(f,sprite){
            const entity=sprite?sprite.entity:f.entity;
            const key=sprite?'s'+(entity.m_rawData??entity.m_Data):f.ptr;
            let m=byFont.get(key);
            if(!m){
                const data=record('ATGMeshInfo',{$font:sprite?0:f.ptr,textAssetId:entity,m_TextElementInfosPtr:[],m_TextElementCount:0});
                m={data,index:meshes.length};byFont.set(key,m);meshes.push(data);
            }
            return m;
        }
        function draw(t,g,pen,baseline){
            const {font,style,box}=t;
            if(visual){
                if(!t.blank)visual.push({text:t.start==null?'…':text.slice(t.start,t.end),
                    x:(pen+g.dx)/64,y:(baseline-g.dy-style.shift)/64,style});
                return [-1,-1];
            }
            const sprite=g.sprite;
            const glyph=sprite?null:faces.glyph(font,g.id);
            const metrics=sprite?.metrics||glyph?.m_Metrics;
            const scale=box.scale*(sprite?.scale||glyph?.m_Scale||1);
            const empty=!metrics||!metrics.m_Width||!metrics.m_Height||t.blank;
            const pad=empty||sprite?0:int((c.vertexPadding||0)*scale/64);
            const left=pen+g.dx+(empty?0:int(metrics.m_HorizontalBearingX*scale)-pad);
            const top=baseline-g.dy-style.shift-(empty?0:int(metrics.m_HorizontalBearingY*scale)+pad);
            const right=left+(empty?0:int(metrics.m_Width*scale)+2*pad);
            const bottom=top+(empty?0:int(metrics.m_Height*scale)+2*pad);
            const slope=t.fakeItalic?(font.italicAngle||0)*.01:0;
            const mid=baseline-style.shift-(font.info.m_CapLine||0)*scale*.5;
            const bl=left+slope*(mid-bottom),tl=left+slope*(mid-top);
            const color=style.color;
            const uv2=v2(style.size/em,t.fakeBold?font.boldWeight:0);
            const rect=glyph?.m_GlyphRect;
            const w=font.owner?.m_AtlasWidth||1,h=font.owner?.m_AtlasHeight||1;
            const vertex=(x,y,u,vv)=>record('TextCoreVertex',{position:v(x/64,(c.flipYAxis?-y:y)/64,0),color,
                uv0:v2(((rect?.m_X||0)+u*(rect?.m_Width||0))/w,((rect?.m_Y||0)+vv*(rect?.m_Height||0))/h),uv2});
            const group=mesh(font,sprite);
            group.data.m_TextElementInfosPtr.push(record('NativeTextElementInfo',{glyphID:g.id,
                bottomLeft:vertex(bl,bottom,0,0),topLeft:vertex(tl,top,0,1),
                topRight:vertex(tl+right-left,top,1,1),bottomRight:vertex(bl+right-left,bottom,1,0)}));
            return [group.index,group.data.m_TextElementCount++];
        }
        function decorations(l,regions){
            for(const d of regions){
                const {font,box,style,left,right,flag}=d;
                if(right<=left)continue;
                const id=faces.id(font,95);
                if(!id)continue;
                const metrics=faces.glyph(font,id)?.m_Metrics;
                if(!metrics)continue;
                const group=mesh(font);
                const color=flag===512?style.mark:style.color;
                const vertex=(x,y,u,vv)=>record('TextCoreVertex',{color,uv0:v2(u,vv),uv2:v2(0,0),
                    position:v(x/64,(c.flipYAxis?-y:y)/64,0)});
                function block(x1,y1,x2,y2,u1,u2){
                    const quad=record('NativeTextElementInfo',{glyphID:id,
                        bottomLeft:vertex(x1,y2,u1,0),topLeft:vertex(x1,y1,u1,1),
                        topRight:vertex(x2,y1,u2,1),bottomRight:vertex(x2,y2,u2,0)});
                    if(flag===512)group.data.m_TextElementInfosPtr.unshift(quad);
                    else group.data.m_TextElementInfosPtr.push(quad);
                    group.data.m_TextElementCount++;
                }
                if(flag===512){
                    block(left,l.top+dy,right,l.top+l.height+dy,.5,.5);
                    continue;
                }
                const info=font.info;
                const offset=flag===64?info.m_StrikethroughOffset:info.m_UnderlineOffset;
                const thickness=flag===64?info.m_StrikethroughThickness:info.m_UnderlineThickness;
                const center=l.baseline+dy-int((offset||0)*box.scale);
                const padding=int((c.vertexPadding||0)*box.scale/64);
                const radius=int((thickness||1)*box.scale*.5)+padding;
                const cap=Math.min(int((right-left)*.5),int(metrics.m_Width*box.scale*.5)-padding);
                const y=center-radius,y2=center+radius;
                block(left-padding,y,left+cap,y2,0,.5);
                block(left+cap,y,right-cap,y2,.5,.5);
                block(right-cap,y,right+padding,y2,.5,1);
            }
        }
        const firstLimit=c.applyVisibilityLimits?bounds.words[c.maxVisibleWords]?.start:undefined;
        const limited=(t,row)=>!!c.applyVisibilityLimits&&
            (t.start>=c.maxVisibleCharacters||t.start>=firstLimit||row>=c.maxVisibleLines);
        for(let row=0;row<lines.length;row++){
            const l=lines[row],align=l.units[0]?.style.align??initial.align;
            const remaining=c.screenWidth<0?0:c.screenWidth-l.width;
            const justify=remaining>0&&(align===4||align===3&&!l.final);
            const spaces=justify?l.units.filter(t=>!t.elided&&!t.trim&&t.blank).length:0;
            const start=align===1?int(remaining/2):align===2?remaining:0;
            const baseline=l.baseline+dy,y=(l.top+l.height+dy)/64;
            let pen=start,stretch=0,ellipsis=l.ellipsis;
            let logical=start+(l.caretShift||0);
            const regions=[];
            const active={};
            const mark=(index,x)=>{
                carets[index]={row,x:x/64,y};
                l.stops.push([index,x/64]);
            };
            if(!l.units.length)mark(l.start,start);
            for(const t of reorder(l.units.slice(),c.languageDirection===1)){
                const reverse=!!(t.level&1);
                // The ink and the selection have independent advances.
                let replacement=0;
                if(t.elided&&ellipsis){
                    pen-=ellipsis.trim;
                    draw(ellipsis,{id:ellipsis.id,dx:0,dy:0},pen,baseline);
                    replacement=ellipsis.advance;
                    ellipsis=null;
                }
                if(!t.elided)pen+=t.gap;
                const origin=pen;
                const expand=spaces&&t.blank&&!t.trim&&!t.elided?int(++stretch*remaining/spaces)-int((stretch-1)*remaining/spaces):0;
                const next=t.elided?origin+replacement:origin+t.advance+t.extra+expand;
                if(t.caretAdvance===undefined)logical+=t.gap;
                const cellStart=logical;
                logical+=t.caretAdvance??(t.advance+t.extra+expand-(t.caretTrim||0));
                const width=t.hard||t.trim?Math.round((t.font.info.m_TabWidth||1)*t.box.scale):logical-cellStart;
                // One grapheme can own several positioned glyphs. A ligature
                // can span several graphemes with interior caret positions.
                const offsets=[];
                for(let j=t.start;j<t.end;){
                    offsets.push(j);j=bounds.right(j);
                }
                for(let i=0;i<offsets.length;i++){
                    const x=cellStart+int((reverse?offsets.length-i:i)*width/offsets.length);
                    const right=cellStart+int((reverse?offsets.length-i-1:i+1)*width/offsets.length);
                    mark(offsets[i],x);
                    const end=offsets[i+1]??t.end;
                    for(let j=offsets[i]+1;j<end;j++)carets[j]=carets[offsets[i]];
                    l.cells.push({start:offsets[i],end,x:x/64,right:right/64});
                }
                if(t.end===l.after&&!t.hard&&!t.trim)mark(t.end,reverse?cellStart:logical);
                if(!t.elided&&!t.hard&&!t.trim&&!limited(t,row)){
                    const flags=t.style.flags;
                    for(const flag of [512,4,64]){
                        if(!(flags&flag)){delete active[flag];continue}
                        const band=active[flag];
                        if(band&&band.font===t.font&&band.style===t.style)band.right=next-t.extra;
                        else{
                            const region={...t,left:origin,right:next-t.extra,flag};
                            active[flag]=region;regions.push(region);
                        }
                    }
                }
                let x=origin+t.move;
                const any=t.items.length;
                for(let g=0;g<Math.max(1,any);g++){
                    const item=t.items[g];
                    const [meshIndex,textElementInfoIndex]=!item||t.trim||t.hard||t.elided?[-1,-1]:draw(t,item,x,baseline);
                    glyphs.push(record('NativeGlyphRenderInfo',{meshIndex,textElementInfoIndex,lineIndex:row,linkID:t.style.link,
                        kind:item?.sprite?1:0,textRangeStart:t.start,textRangeLength:t.end-t.start,
                        isHiddenByVisibilityLimit:limited(t,row)}));
                    x+=item?.advance||0;
                }
                pen=next;
            }
            if(regions.length&&!visual)decorations(l,regions);
            if(c.languageDirection===1&&!l.terminal){
                mark(l.start,start+l.width);
                if(l.final&&!l.units[l.units.length-1]?.hard)mark(l.after,start);
            }
            l.x=start/64;l.top=(l.top+dy)/64;l.width/=64;l.height/=64;
            l.baseline=baseline/64;l.ascender/=64;
            delete l.units;delete l.ellipsis;
        }
        if(!meshes.length&&text.length)mesh(primary);
        if(flow.hidden?.length){
            // Unity can leave undefined positions for logical indices
            // outside a clipped paragraph. Clamp them to the last row.
            const tail=lines[lines.length-1];
            const last=carets[tail.after]||{row:lines.length-1,x:tail.cells[tail.cells.length-1]?.right??tail.x,y:tail.top+tail.height};
            for(const t of flow.hidden){
                for(let i=t.start;i<=t.end;i++)carets[i]=last;
                for(let i=0;i<Math.max(1,t.items.length);i++)glyphs.push(record('NativeGlyphRenderInfo',{
                    meshIndex:-1,textElementInfoIndex:-1,lineIndex:-1,linkID:t.style.link,
                    kind:t.items[i]?.sprite?1:0,textRangeStart:t.start,textRangeLength:t.end-t.start,isHiddenByVisibilityLimit:false}));
            }
        }
        info.meshInfoCount=meshes.length;
        return {text,bounds,glyphs,lines,carets,info,visual};
    }
    return function layout(c,raw,measure){
        const primary=faces.byPointer.get(c.fontAsset);
        if(!primary)throw S.exception('Text layout needs a live font asset','System.InvalidOperationException');
        function calculate(em){
            const parsed=parse(c,primary,raw,em),bounds=polyTextBoundaries(S,parsed.text);
            const items=runs(c,parsed,bounds),result=flow(c,items,parsed.initial);
            return {parsed,bounds,result,em};
        }
        let layout;
        if(c.bestFit){
            let low=Math.max(c.minFontSize||1,1),high=Math.max(low,Math.min(16384*64,c.maxFontSize||c.fontSize));
            while(low<=high){
                const mid=Math.floor((low+high)/2),r=calculate(mid);
                if((c.screenWidth<0||r.result.width<=c.screenWidth)&&(c.screenHeight<0||r.result.total<=c.screenHeight)){
                    layout=r;low=mid+1;
                }else high=mid-1;
            }
            if(!layout)layout=calculate(Math.max(c.minFontSize||1,1));
        }else layout=calculate(clamp(c.fontSize||1,1,16384*64));
        return output(c,layout.em,primary,layout.parsed,layout.bounds,layout.result,measure);
    };
}
