// uGUI measures layout in Unity units. Font files stay in Unity. The
// exporter records advances and line metrics for the sizes that can be used.
function polyTypography(M,S){
    const {color,copy,clamp,v2,ar}=M;
    const fonts=(S.doc.fonts||[]).map((f,id)=>({...f,$asset:true,$type:'Font',id,
        sizes:Object.keys(f.rows||{}).map(Number).sort((a,b)=>a-b)}));
    const characters=S.doc.characters||'',lookup=Object.create(null);
    for(let i=0;i<characters.length;i++)lookup[characters[i]]=i;
    const bools=new Set(['alignByGeometry','resizeTextForBestFit','supportRichText']);
    function create(n){
        const u=n.ui;
        u.legacy={face:-1,fontSize:14,fontStyle:0,alignment:0,lineSpacing:1,
            horizontalOverflow:0,verticalOverflow:0,supportRichText:true,alignByGeometry:false,
            resizeTextForBestFit:false,resizeTextMinSize:10,resizeTextMaxSize:40,pixelsPerUnit:1};
        u.fontRevision=1;u.face=null;u.alignment=0;u.plain=false;
        n.label={size:14,text:'',color:color(1,1,1,1)};
    }
    function attach(n,u){
        if(u.legacy){
            const d=u.legacy={...u.legacy};
            u.face=d.runtimeFace||fonts[d.face]||null;
            u.fontRevision=1;
        }
        if(u.effects){
            u.effects=u.effects.map(e=>{
                const previous=n.components[e.type],c=S.attach(n,e.type);
                if(previous)n.components[e.type]=previous;
                c.$enabled=e.enabled!==false;
                c.effectColor=color(...e.effectColor);c.effectDistance=v2(...e.effectDistance);
                c.useGraphicAlpha=e.useGraphicAlpha!==false;
                return c;
            });
            u.effectRevision=1;
        }
    }
    function snapshot(u,d){
        if(u.legacy)d.legacy={...u.legacy};
        if(u.effects)d.effects=u.effects.map(c=>({type:c.$type,enabled:c.$enabled,effectColor:ar(c.effectColor),
            effectDistance:ar(c.effectDistance),useGraphicAlpha:c.useGraphicAlpha}));
    }
    function invalidate(n){
        const u=n.ui;
        u.fontRevision++;u.metrics=null;S.legacyText?.invalidate(n);S.layout?.mark(n);
    }
    function label(n,value){
        value=value||'';
        if(n.label.text===value)return;
        n.label.text=value;
        invalidate(n);
    }
    function row(font,size,style,scale){
        if(!font?.sizes.length)return null;
        const px=font.dynamic?Math.max(1,Math.round(size*scale)):font.fontSize;
        let actual=px,data=font.rows[actual];
        if(!data){
            actual=font.sizes[0];
            for(const key of font.sizes)if(Math.abs(key-px)<Math.abs(actual-px))actual=key;
            data=font.rows[actual];
        }
        const r=data[style]||data[0];
        return {height:r[0]*px/actual,step:r[1]*px/actual,advances:r[2],pairs:r[3],cursor:r[4],factor:px/actual};
    }
    function advance(ch,r){
        const i=lookup[ch];
        const a=i===undefined?-1:r.advances.charCodeAt(i)-48;
        if(a>=0)return a*r.factor;
        if(ch==='\t')return 4*advance(' ',r);
        // A runtime string can contain letters absent from the authored text.
        // Use a measured fallback width and keep the original Unicode string.
        return Math.max(0,r.advances.charCodeAt(lookup['?'])-48)*r.factor;
    }
    function measure(n,size,limit,content){
        const u=n.ui,label=n.label,font=u.face,d=u.legacy;
        if(!font)return {width:0,height:0,widest:0};
        const scale=d.pixelsPerUnit||1,spacing=d.lineSpacing,wrap=d.horizontalOverflow===0&&limit>0;
        const max=wrap?Math.max(1,limit*scale):Infinity;
        const base=row(font,size,d.fontStyle,scale);
        if(!base)return {width:u.intrinsic?.[1]||0,height:u.intrinsic?.[4]||0,widest:0};
        let line=0,longest=0,span=0,widest=0,height=0,lines=0,word=0,lastBreak=0;
        let metric=base,fontSize=size,style=d.fontStyle,h=0,step=0;
        const sizes=[],styles=[];
        function finish(){
            height+=lines?Math.round(Math.max(base.step,step)*spacing):Math.max(base.height,h);
            widest=Math.max(widest,span);
            lines++;span=word=lastBreak=h=step=0;
        }
        const text=content??label.text??'';
        let last='';
        for(let i=0;i<text.length;i++){
            const ch=text[i];
            if(ch==='\r'&&text[i+1]==='\n')continue;
            if(ch==='<'&&d.supportRichText){
                const tag=/^<(\/?)(b|i|size|color|material)(?:=([^>]{1,80}))?>/i.exec(text.slice(i,i+96));
                if(tag){
                    const end=!!tag[1],key=tag[2].toLowerCase();
                    if(key==='size'){
                        if(end)fontSize=sizes.pop()??size;
                        else{sizes.push(fontSize);fontSize=clamp(parseInt(tag[3],10)||fontSize,1,512)}
                    }
                    if(key==='b'||key==='i'){
                        if(end)style=styles.pop()??d.fontStyle;
                        else{styles.push(style);style|=key==='i'?2:1}
                    }
                    metric=row(font,fontSize,style,scale)||base;i+=tag[0].length-1;continue;
                }
            }
            if(ch==='\n'||ch==='\r'){
                longest=Math.max(longest,line);line=0;last='';finish();continue;
            }
            const space=ch===' '||ch==='\t';
            const adjust=last&&metric.pairs?.[last+ch]||0;
            const dw=advance(ch,metric)+adjust*metric.factor;
            if(!line&&!lines&&!space&&dw>max){
                // An initial character wider than the line consumes an
                // empty row at the font's import size in Unity.
                height=row(font,font.fontSize,0,scale)?.height||font.lineHeight;
                lines++;
            }
            line+=dw;last=ch;
            if(!space&&span>0&&span+dw>max+.0001){
                if(lastBreak>0){
                    const carried=word;span=lastBreak;finish();span=word=carried;
                }else finish();
            }
            h=Math.max(h,metric.height);step=Math.max(step,metric.step);
            span+=dw;
            if(space){lastBreak=span;word=0}else word+=dw;
        }
        finish();
        return {width:Math.max(line,longest)/scale,height:height/scale,widest:widest/scale};
    }
    function metrics(n){
        const u=n.ui,d=u.legacy,w=n.rect[2],h=n.rect[3],before=u.metrics;
        if(before&&before.w===w&&before.h===h&&before.text===n.label.text)return before;
        if(S.legacyText&&u.face)return u.metrics=S.legacyText.metrics(n,w,h);
        const result=measure(n,d.fontSize,w);
        let rendered=d.fontSize;
        if(d.resizeTextForBestFit&&u.face?.dynamic){
            let lo=clamp(d.resizeTextMinSize,1,512),hi=clamp(d.resizeTextMaxSize,lo,512);
            rendered=lo;
            while(lo<=hi){
                const mid=(lo+hi)>>1,at=measure(n,mid,w);
                if((d.horizontalOverflow===1||at.widest<=w+.0001)&&(d.verticalOverflow===1||at.height<=h+.0001)){
                    lo=mid+1;rendered=mid;
                }else hi=mid-1;
            }
        }
        return u.metrics={...result,rendered,w,h,text:n.label.text};
    }
    function style(n){
        const u=n.ui,d=u.legacy;
        if(!d)return;
        if(d.resizeTextForBestFit)n.label.size=metrics(n).rendered;
        else n.label.size=d.fontSize;
    }
    // Keep shadow and outline triangles in the same draw as the source.
    // Offset first, so RectMask2D clips affected edges and all UV channels
    // together. A disabled effect releases its cached duplicate geometry.
    function effectMesh(source,base,effects,dx=1,dy=1){
        let stride=source.stride||8,vertices=source.vertices,indices=source.indices;
        for(const c of effects){
            if(!c.$enabled)continue;
            const x=c.effectDistance.x/dx,y=c.effectDistance.y/dy,tint=c.effectColor;
            const offsets=c.$type==='UI.Outline'?[[x,y],[x,-y],[-x,y],[-x,-y]]:[[x,y]];
            const count=vertices.length/stride*(offsets.length+1);
            if(count>=65000||indices.length*(offsets.length+1)>1048575)
                throw S.exception('Mesh effect exceeds the uGUI geometry budget');
            const values=[],triangles=[];
            function layer(ox,oy,shadow){
                const next=values.length/12;
                for(let i=0;i<vertices.length;i+=stride){
                    values.push(vertices[i]+ox,vertices[i+1]+oy);
                    for(let j=2;j<8;j++)values.push(vertices[i+j]);
                    const alpha=stride===12?vertices[i+11]:base.a;
                    if(shadow)values.push(tint.r,tint.g,tint.b,tint.a*(c.useGraphicAlpha?alpha:1));
                    else if(stride===12)values.push(vertices[i+8],vertices[i+9],vertices[i+10],alpha);
                    else values.push(base.r,base.g,base.b,alpha);
                }
                for(const index of indices)triangles.push(index+next);
            }
            for(const p of offsets)layer(p[0],p[1],true);
            layer(0,0,false);
            stride=12;vertices=values;indices=triangles;
        }
        return {vertices,indices,stride};
    }
    function paint(n,tint,alpha){
        const u=n.ui,part=n.parts[0],old=u.art;
        if(!part||!u.effects.some(c=>c.$enabled)||Math.abs(u.draw[0]*u.draw[1])<1e-8){
            u.art=null;return;
        }
        const dx=u.draw[0],dy=u.draw[1],ink=part.color;
        if(!old||old.mesh!==part.mesh||old.uv!==part.uv||old.original!==part.picture||
           old.version!==u.effectRevision||dx!==old.dx||dy!==old.dy||
           old.r!==ink.r||old.g!==ink.g||old.b!==ink.b||old.a!==ink.a){
            const source=part.picture||polyDecode(S.doc.meshes[part.mesh],S.adapter.bytes);
            if(!part.picture&&part.uv){
                const q=part.uv,p=source.vertices;
                for(let i=6;i<p.length;i+=8){p[i]=p[i]*q[0]+q[2];p[i+1]=p[i+1]*q[1]+q[3]}
            }
            u.art={...part,version:u.effectRevision,dx,dy,r:ink.r,g:ink.g,b:ink.b,a:ink.a,original:part.picture,
                picture:effectMesh(source,ink,u.effects,dx,dy),displayColor:color()};
        }
        u.art.texture=part.texture;
        const p=u.art.displayColor;
        p.r=tint[0];p.g=tint[1];p.b=tint[2];p.a=alpha;
    }
    function call(type,name,x,a){
        const n=x?.$node,u=n?.ui,k=name.slice(4),set=name.startsWith('set_');
        if(type==='Font')return k==='dynamic'?+!!x.dynamic:x[k];
        if(type==='UI.Shadow'){
            if(!set)return k==='useGraphicAlpha'?+!!x[k]:copy(x[k]);
            if(k==='effectDistance')x[k]=v2(clamp(a.x,-600,600),clamp(a.y,-600,600));
            else x[k]=k==='useGraphicAlpha'?!!a:copy(a);
            u.effectRevision++;
            return;
        }
        if(k==='text')return set?label(n,a):n.label.text;
        const d=u.legacy;
        if(k==='preferredWidth'||k==='preferredHeight')return metrics(n)[k==='preferredWidth'?'width':'height'];
        if(k==='minWidth'||k==='minHeight'||k==='layoutPriority')return 0;
        if(k==='flexibleWidth'||k==='flexibleHeight')return -1;
        if(name.startsWith('CalculateLayoutInput'))return;
        if(!set)return k==='font'?u.face:bools.has(k)?+!!d[k]:d[k];
        if(k==='font'){
            u.face=a||null;
            d.face=a?.id??-1;
            d.runtimeFace=a?.$runtimeFont?a:null;
        }else{
            d[k]=bools.has(k)?!!a:a;
            if(k==='alignment')u.alignment=a;
            if(k==='supportRichText')u.plain=!a;
            if(k==='fontSize')n.label.size=a;
        }
        invalidate(n);
    }
    return {fonts,call,create,attach,snapshot,measure,metrics,style,label,paint,effectMesh,row,advance,lookup,invalidate};
}

// Called by the Lens host after visibility, hierarchy alpha and layout.
function polyStyleText(n,e,ink){
    const u=n.ui,t=e.text,d=u.legacy;
    if(d&&e.fontRevision!==u.fontRevision){
        const a=d.alignment;
        t.horizontalAlignment=[HorizontalAlignment.Left,HorizontalAlignment.Center,HorizontalAlignment.Right][a%3];
        t.verticalAlignment=[VerticalAlignment.Top,VerticalAlignment.Center,VerticalAlignment.Bottom][Math.floor(a/3)];
        t.weight=(d.fontStyle&1)?700:400;
        t.italic=(d.fontStyle&2)!==0;
        t.enableRichText=!u.plain;
        t.lineSpacing=Math.max(.01,d.lineSpacing);
        t.horizontalOverflow=d.horizontalOverflow?HorizontalOverflow.Overflow:HorizontalOverflow.Wrap;
        t.verticalOverflow=d.verticalOverflow?VerticalOverflow.Overflow:VerticalOverflow.Truncate;
        e.fontRevision=u.fontRevision;
    }
    if(!u.effects||e.effectVersion===u.effectRevision&&e.effectAlpha===ink.a&&e.effectSize===n.label.size)return;
    const size=Math.max(1,n.label.size),opacity=u.draw?.[4]??ink.a;
    for(const outline of [true,false]){
        // Lens Text exposes one stroke and one shadow.
        const source=u.effects.find(c=>c.$enabled&&(c.$type==='UI.Outline')===outline);
        const effect=outline?t.outlineSettings:t.dropshadowSettings;
        effect.enabled=!!source;
        if(!source)continue;
        const p=source.effectDistance,c=source.effectColor;
        effect.fill.color=new vec4(c.r,c.g,c.b,c.a*(source.useGraphicAlpha?ink.a:opacity));
        if(outline)effect.size=Math.min(1,Math.max(Math.abs(p.x),Math.abs(p.y))/size);
        else effect.offset=new vec2(p.x/size,p.y/size);
    }
    e.effectVersion=u.effectRevision;e.effectAlpha=ink.a;e.effectSize=n.label.size;
}
