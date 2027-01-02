// UI Toolkit's standard generator lays out glyphs in font units before
// snapping the measured size. Hit testing and paint must use the original
// fractional positions, not advances rounded separately for every glyph.
function polyPanelMetrics(M,S,selection,dimension,contentInsets){
    const {v2}=M;
    const faces=S.typography?.fonts||[];
    const glyphs=S.typography?.lookup||{};
    const theme=S.doc.panelDefaultMetrics;
    const base=theme?{panelMetrics:theme}:null;
    const letters=Object.create(null),pairs=new Map();
    if(theme){
        for(let i=0;i<theme.characters.length;i++)letters[theme.characters[i]]=i;
        for(let i=0;i<theme.pairs?.length;i+=2)pairs.set(theme.pairs[i],theme.pairs[i+1]);
    }
    const cache=new WeakMap();
    function font(e){
        const d=e.style.unityFontDefinition;
        const assigned=d?.font||d?.fontAsset?.panelSource||d?.fontAsset?.sourceFontFile||d?.fontAsset?.m_SourceFontFile||e.style.unityFont;
        if(assigned)return assigned;
        if(d||e.style.unityFont!==undefined)return null;
        return faces[e.raw.panelFont]||null;
    }
    function advance(ch,metrics,em){
        if(ch==='\n'||ch==='\r'||ch==='\u200b'||ch==='\u00ad')return 0;
        const map=metrics===theme?letters:glyphs;
        const w=metrics.advances,i=ch==='…'?w.length-2:map[ch];
        const n=w[i]>=0?w[i]:w[w.length-1]>=0?w[w.length-1]:w[map['?']];
        return Math.max(0,n||0)*em*metrics.scale/metrics.sample;
    }
    const ceil=(n,dpi)=>Math.ceil(n*dpi)/dpi;
    function parse(e,text,face,size,rich){
        const metrics=face.panelMetrics,out=[],stack=[];
        const letter=dimension(e,'letterSpacing',true),word=dimension(e,'wordSpacing',true);
        let style={size,style:e.style.unityFontStyleAndWeight??e.raw.fontStyle??0};
        for(let i=0;i<text.length;){
            if(rich&&text[i]==='<'){
                const tag=S.worldText?.rich(text,i,style,stack);
                if(tag){style=tag.style;i+=tag.length;continue}
                if(/^<br\s*\/?>/i.test(text.slice(i,i+8))){
                    out.push({ch:'\n',width:0,extra:0,start:i,...style});
                    i=text.indexOf('>',i)+1;continue;
                }
            }
            const cp=text.codePointAt(i),ch=String.fromCodePoint(cp);
            const space=ch===' '||ch==='\t'||ch==='\u00a0';
            const width=ch==='\t'?advance(' ',metrics,style.size)*10:
                advance(ch,metrics,style.size)+(space?word:0);
            if(metrics===theme&&out.length&&cp<=65535){
                const prior=out[out.length-1];
                const shift=pairs.get(prior.ch.codePointAt(0)*65536+cp);
                if(shift&&prior.size===style.size&&prior.style===style.style)
                    prior.width+=shift*style.size*metrics.scale/metrics.sample;
            }
            out.push({ch,width,start:i,extra:letter,...style});
            i+=ch.length;
        }
        return out;
    }
    function lines(items,metrics,size,width,wrap,gap){
        const result=[];
        let start=0,pen=0,split=-1;
        const factor=metrics.scale/metrics.sample;
        let y=0,widest=0,total=0;
        function commit(end,paragraph=false){
            let em=end>start?0:size,x=0,extent=0;
            const line={start,end};
            for(let i=start;i<end;i++){
                const it=items[i];
                it.line=line;
                em=Math.max(em,it.size);
                it.x=x;
                if(it.ch==='\t'&&it.width)x+=it.width-x%it.width;
                else if(it.ch!=='\n'&&it.ch!=='\r'){
                    extent=x+it.width;
                    x=Math.fround(extent+it.extra);
                }
                it.next=x;
            }
            const scale=em*factor;
            line.baseline=y+metrics.ascent*scale;
            line.top=y;
            line.bottom=total=line.baseline-metrics.descent*scale;
            line.extent=extent;
            widest=Math.max(widest,extent);
            y+=metrics.height*scale+(paragraph?gap:0);
            result.push(line);
            start=end;split=-1;pen=0;
        }
        for(let i=0;i<items.length;i++){
            const item=items[i],c=item.ch;
            if(c==='\n'){commit(i+1,true);continue}
            const cut=c===' '||c==='\t'||c==='\u200b';
            if(wrap&&!cut&&i>start&&pen+item.width>width+.0001){
                commit(split>start?split:i);
                i=start-1;continue;
            }
            pen+=item.width+item.extra;
            if(cut||c==='-'||c==='\u00ad')split=i+1;
        }
        if(start===items.length&&start>0&&items[start-1].ch==='\n'||start<items.length||!items.length)commit(items.length);
        return {items,lines:result,width:widest,height:total};
    }
    function style(e){
        const s=e.editText?.style??e.style,r=e.raw;
        const white=s.whiteSpace??r.whiteSpace??0;
        return {gap:dimension(e,'unityParagraphSpacing',true),
            wrap:white===0||white===3,collapse:!e.entry&&(white===0||white===1),
            align:s.unityTextAlign??r.align??0,
            trim:(s.overflow??r.overflow)===1&&(s.textOverflow??r.textOverflow)===1,
            mode:s.unityTextOverflowPosition??r.unityTextOverflowPosition??0};
    }
    // Unity 6.7's Advanced generator shares the 26.6-point TextCore
    // shaper with managed FontAssets. A panel Font has a private face,
    // leaving the game's currently selected FontEngine face unchanged.
    let registry,generate;
    const pointers=new WeakMap();
    function pointer(font){
        let key=pointers.get(font);
        if(key)return key;
        if(!registry){
            registry=polyTextFaces(S);
            generate=polyTextRuns(M,S,registry);
        }
        const metrics=font.panelMetrics;
        const info={panelSource:true,m_PointSize:metrics.sample,m_Scale:metrics.scale,m_AscentLine:metrics.ascent,
            m_DescentLine:metrics.descent,m_LineHeight:metrics.height,m_TabWidth:metrics.advances[glyphs[' ']]};
        let atlas;
        if(!S.doc.fontEngine?.faces?.some(source=>source.font===font.id)){
            // Built-in and non-embedded faces use the exported advances.
            // These glyph IDs are local to the baked atlas.
            atlas={m_GlyphTable:[],m_CharacterTable:[]};
            const chars=S.doc.characters+'…□';
            for(let i=0;i<metrics.advances.length;i++){
                const amount=metrics.advances[i];
                if(amount<0||chars[i]===undefined)continue;
                atlas.m_GlyphTable.push({m_Index:i+1,m_Metrics:{m_HorizontalAdvance:amount}});
                atlas.m_CharacterTable.push({m_Unicode:chars.charCodeAt(i),m_GlyphIndex:i+1});
            }
        }
        // The player creates a dynamic TextCore FontAsset for a Font.
        // Its default synthetic bold tracking is 7 percent of the em.
        // CreateNativeFontAsset receives a 26.6 percentage value.
        key=registry.assetApi('CreateNativeFontAsset',null,
            [info,font,null,null,font.id,[],[],[],0,35,.75,7*64,10,0,atlas]);
        pointers.set(font,key);
        return key;
    }
    function advanced(e){return (e.style.unityTextGenerator??e.raw.unityTextGenerator??(!e.panel&&S.doc.toolkit?.styleVersion>=67?1:0))===1}
    function shaped(e,face,text,size,rich,rect,settings,measure){
        const id=pointer(face);
        const units=n=>Math.round(n*64);
        const config={fontAsset:id,fontSize:units(size),richTextEnabled:rich,preProcessFlags:settings.collapse?1:0,
            screenWidth:rect.width>=0?units(rect.width):-1,screenHeight:rect.height>=0?units(rect.height):-1,
            wordWrapEnabled:settings.wrap,horizontalAlignment:settings.align%3,
            verticalAlignment:Math.floor(settings.align/3),overflow:settings.trim?settings.mode+1:0,
            fontStyle:e.style.unityFontStyleAndWeight??e.raw.fontStyle??0,
            characterSpacing:units(dimension(e,'letterSpacing',true)),wordSpacing:units(dimension(e,'wordSpacing',true)),
            paragraphSpacing:units(settings.gap),color:{r:255,g:255,b:255,a:255},panel:true};
        const fit=e.style.unityTextAutoSize??e.raw.unityTextAutoSize;
        if(fit?.m_Mode===1){
            config.bestFit=true;
            config.minFontSize=units(fit.m_MinSize.value);
            config.maxFontSize=units(fit.m_MaxSize.value);
        }
        const run=generate(config,text,measure);
        const data={width:run.info.totalWidth/64,height:run.info.totalHeight/64,elided:!!run.info.isElided};
        if(measure)return data;
        const items=[],lines=[],paint=[];
        for(const row of run.lines){
            const line={left:rect.x+row.x,top:rect.y+row.top,bottom:rect.y+row.top+row.height,
                baseline:rect.y+row.baseline,start:items.length,extent:row.width};
            lines.push(line);
            for(const cell of row.cells){
                const item={ch:run.text.slice(cell.start,cell.end),start:cell.start,line,
                    x:cell.x-row.x,next:cell.right-row.x};
                items.push(item);
            }
            line.end=items.length;
        }
        for(const {text:ch,x,y,style} of run.visual){
            const c=style.color;
            const color=c===config.color?null:M.color(c.r/255,c.g/255,c.b/255,c.a/255);
            paint.push({ch,x:rect.x+x,size:style.size/64,style:style.flags&3,color,
                line:{left:0,baseline:rect.y+y}});
        }
        const carets=run.carets.map(p=>p&&v2(rect.x+p.x,rect.y+p.y));
        return Object.assign(data,{items,lines,carets,paint});
    }
    function measure(e,text,width,wm,height,hm,size){
        const explicit=font(e);
        const f=explicit||(!e.panel&&faces[S.doc.legacyFont])||base,metrics=f?.panelMetrics;
        if(!metrics)return v2(NaN,NaN);
        const dpi=e.panel?.density??1;
        if(dpi<=0)return v2();
        const em=size?.value??size??(!e.panel&&e.style.fontSize==null?14:dimension(e,'fontSize',true));
        const exact=wm===1&&hm===1;
        const limit=Math.floor(width*dpi)/dpi,{wrap,gap,collapse}=style(e);
        const rich=selection?selection.rich(e):e.enableRichText!==false;
        let caption=text||'';
        if(f===base&&collapse)caption=caption.replace(/[ \t\n\r]+/g,' ').replace(/^ | $/g,'');
        const data=exact?null:f!==base&&advanced(e)?
            shaped(e,f,caption,em,rich,{width:wm?limit:-1,height:hm?height:-1},style(e),true):
            f===base&&!caption?{width:0,height:em*theme.height*theme.scale/theme.sample}:
            lines(parse(e,caption,f,em,rich),metrics,em,limit,wrap&&limit>0,gap);
        function axis(value,bound,mode){
            const natural=advanced(e)?ceil(value,dpi):value;
            const limited=mode===1?bound:mode===2?Math.min(natural,bound):natural;
            return advanced(e)?limited:ceil(limited,dpi);
        }
        return v2(axis(data?.width,width,wm),axis(data?.height,height,hm));
    }
    function box(e,w=e.bounds.width,h=e.bounds.height){
        const [x,y,r,b]=contentInsets(e,e.parent?.bounds.width??w);
        return {x,y,width:Math.max(0,w-x-r),height:Math.max(0,h-y-b)};
    }
    function fit(e,data,metrics,size,rect,settings){
        const items=data.items;
        if(!settings.trim||items.length<2||data.width<=rect.width+1&&!settings.wrap)return data;
        const end=items.length;
        const n=end;
        if(settings.wrap&&data.height<=rect.height)return data;
        const dots={ch:'…',size,style:items[0].style,extra:0,width:advance('…',metrics,size)};
        const cut=settings.mode;
        let lo=0,hi=n-1,good;
        // Bound the search even for long player-authored captions.
        while(lo<=hi){
            const mid=(lo+hi)>>1;
            const left=cut===1?0:cut===2?Math.ceil(mid/2):mid;
            const right=mid-left;
            const shown=items.slice(0,left).concat(dots,items.slice(end-right));
            const candidate=lines(shown,metrics,size,rect.width,settings.wrap,settings.gap);
            if(mid===0||candidate.width<=rect.width&&(!settings.wrap||candidate.height<=rect.height)){
                good=shown;lo=mid+1;
            }else hi=mid-1;
        }
        if(!good)good=[dots];
        const visible=lines(good,metrics,size,rect.width,settings.wrap,settings.gap);
        visible.elided=true;
        return visible;
    }
    function layout(e,rect=box(e),override){
        const f=font(e),metrics=f?.panelMetrics;
        if(!metrics)return null;
        const text=override??selection.caption(e),rich=selection.rich(e);
        const size=dimension(e,'fontSize',true),settings=style(e);
        const key=[text,f,rich,size,settings.gap,settings.wrap,settings.collapse,settings.align,settings.trim,settings.mode,
            rect.x,rect.y,rect.width,rect.height,dimension(e,'letterSpacing',true),
            dimension(e,'wordSpacing',true),e.style.unityFontStyleAndWeight,advanced(e),
            e.style.unityTextAutoSize??e.raw.unityTextAutoSize];
        const prior=cache.get(e);
        if(prior&&prior.key.every((k,i)=>k===key[i]))return prior;
        if(advanced(e)&&text.length){
            const shapedText=shaped(e,f,text,size,rich,rect,settings,false);
            shapedText.key=key;
            cache.set(e,shapedText);
            return shapedText;
        }
        const items=parse(e,text,f,size,rich);
        let data=lines(items,metrics,size,rect.width,settings.wrap&&rect.width>0,settings.gap);
        data=fit(e,data,metrics,size,rect,settings);
        const dy=rect.y+(rect.height-data.height)*Math.floor(settings.align/3)*.5;
        for(const row of data.lines){
            row.left=rect.x+(rect.width-row.extent)*(settings.align%3)*.5;
            row.top+=dy;row.bottom+=dy;row.baseline+=dy;
        }
        data.key=key;
        cache.set(e,data);
        return data;
    }
    function cursor(e,j){
        const d=e.entry;
        const text=d?.isPasswordField?String.fromCharCode(d.maskChar).repeat(e.text.length):undefined;
        const data=layout(e,d?.editRect,text);
        if(j>=0&&data?.carets?.length){
            const entry=data.carets[Math.min(j,data.carets.length-1)];
            if(entry)return M.copy(entry);
        }
        if(!data||j<0||!data.items.length){
            const p=box(e);
            return v2(p.x,p.y);
        }
        const {items}=data;
        const it=items[Math.min(items.length-1,j)];
        return v2(it.line.left+(j<items.length?it.x:it.next),it.line.bottom);
    }
    function call(e,name,args){
        if(name==='MeasureTextSize')return measure(e,...args);
        if(name==='get_isElided')return +!!layout(e)?.elided;
        const index=name==='get_cursorPosition'?selection.call(e,'get_cursorIndex',[]):args[0];
        return cursor(e,index);
    }
    function intrinsic(e,pw,ph,w,h,flow=false){
        if(!e.dynamic||e.raw.rect||!(font(e)||base)?.panelMetrics||e.row||e.slot&&!flow||e.iconPart)return null;
        const align=e.style.alignSelf??e.raw.self??0;
        const row=(e.parent?.style.flexDirection??e.parent?.raw.direction??0)>=2;
        const stretch=(align||e.parent?.style.alignItems||e.parent?.raw.alignItems||4)===4;
        const autoWidth=e.style.width==null&&(row||!stretch);
        const autoHeight=e.style.height==null&&(!row||!stretch);
        if(!autoWidth&&!autoHeight)return null;
        const [l,t,r,b]=contentInsets(e,pw);
        const max=Math.max(0,(autoWidth?pw:w)-l-r);
        const preferred=measure(e,selection?.caption(e)??e.text??'',max,autoWidth?2:1,ph,0);
        return [autoWidth?preferred.x+l+r:w,autoHeight?preferred.y+t+b:h];
    }
    function draw(e,label,w,h){
        const data=layout(e,box(e,w,h));
        label.panelLayout=data;
        if(data?.elided)label.text=data.items.map(item=>item.ch).join('');
    }
    // The exported glyph texture is shared with TextMesh. Only pen
    // positions differ. Keep missing glyph fallback on the native label.
    // TextCore records glyph bearings in atlas pixels. Keep the line layout
    // and hit testing in panel units. Every layer uses the same glyph origin,
    // even when an underlay sits well outside the bounds of its face.
    function styledMesh(label,w,h,ink,field,paint){
        const {rects,padding:pad,size,width,height}=field;
        if(!rects||!(pad>0&&size>0&&width>0&&height>0))return null;
        const items=label.panelLayout.paint||label.panelLayout.items;
        const glyphsToDraw=[];
        for(const it of items){
            if(/[\s\u200b\u00ad]/.test(it.ch))continue;
            const rect=rects[glyphs[it.ch]];
            if(!rect)return null;
            if(it.size>0&&rect[2]>0&&rect[3]>0)glyphsToDraw.push([it,rect]);
        }
        const outline=paint[1]>0&&paint[5]>0,shadow=paint[11]>0;
        if(glyphsToDraw.length*(1+outline+shadow)>16383)return null;
        const vertices=[],indices=[];
        function layer(dx,dy,c,stroke,blur){
            for(const [it,g]of glyphsToDraw){
                const k=it.size/size;
                const x=it.line.left+it.x+dx-w*.5,y=h*.5-it.line.baseline-dy;
                const weight=it.style&1?field.bold||0:0,slant=it.style&2?field.italic||0:0;
                const tint=c||it.color||ink;
                // The outer atlas texel can already interpolate a neighbouring
                // glyph. Keep the requested contour and its half transition
                // inside this glyph's own measured distance range.
                const spread=field.spread||2*(pad+1),gradient=k*spread;
                const available=Math.max(0,pad-1)/spread;
                const bias=Math.min(available,weight+stroke/gradient);
                const softness=Math.min(2*(available-bias),blur/gradient);
                const start=vertices.length/14;
                function corner(a,b){
                    const top=b+g[5]-g[3];
                    vertices.push(x+(a+g[4]+top*slant)*k,y+top*k,0,0,0,1,(g[0]+a)/width,(g[1]+b)/height,
                        tint.r,tint.g,tint.b,tint.a,bias,softness);
                }
                corner(-pad,-pad);corner(-pad,g[3]+pad);
                corner(g[2]+pad,g[3]+pad);corner(g[2]+pad,-pad);
                indices.push(start,start+1,start+2,start+2,start+3,start);
            }
        }
        // Finish a layer across the complete run before the next. Otherwise a
        // following letter's shadow would cover the preceding letter's face.
        if(shadow)layer(paint[6],paint[7],M.color(...paint.slice(8,12)),0,Math.max(0,paint[12]));
        if(outline)layer(0,0,M.color(...paint.slice(2,6)),paint[1],0);
        layer(0,0,null,0,0);
        return {vertices,indices,stride:14,renderType:3,texture:field.texture,glyphField:true};
    }
    function mesh(label,w,h,ink){
        const face=label.face,vertices=[],indices=[];
        if(face.world.field&&label.glyphPaint){
            const batch=styledMesh(label,w,h,ink,face.world.field,label.glyphPaint);
            if(batch)return batch;
        }
        for(const it of label.panelLayout.paint||label.panelLayout.items){
            if(/[\s\u200b\u00ad]/.test(it.ch))continue;
            const glyph=S.worldText.glyph(face,it.ch,it.size,it.style);
            if(!glyph)return null;
            const [dx,dy,width,height,u,v,ru,rv,tu,tv]=glyph;
            if(!width||!height)continue;
            const x=it.line.left+it.x+dx-w*.5,y=h*.5-it.line.baseline+dy;
            const start=vertices.length/12,c=it.color||ink;
            function corner(x,y,s,t){vertices.push(x,y,0,0,0,1,s,t,c.r,c.g,c.b,c.a)}
            corner(x,y-height,u,v);corner(x,y,tu,tv);
            corner(x+width,y,ru+tu-u,rv+tv-v);corner(x+width,y-height,ru,rv);
            indices.push(start,start+1,start+2,start+2,start+3,start);
        }
        return {vertices,indices,stride:12,renderType:3,texture:face.material.texture};
    }
    return {measure,layout,cursor,call,intrinsic,draw,mesh,font};
}
