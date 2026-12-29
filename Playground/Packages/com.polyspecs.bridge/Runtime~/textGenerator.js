// Native half of Unity's legacy TextGenerator. The player supplies the
// validation, settings comparison, bounds helpers and IList caches.
// Graphic layout and generated glyphs use the same exported Font pages.
function polyTextGenerator(M,S){
    const {v,v2,q,color,copy,clamp}=M;
    const {advance,row}=S.typography;
    const {glyph,rich}=S.worldText;
    const fail=(reason,type='System.ArgumentException')=>{throw S.exception('TextGenerator: '+reason,type)};
    const empty=()=>({vertices:[],chars:[],lines:[],best:0,rect:{x:0,y:0,width:0,height:0}});
    const cache=new WeakMap();
    function make(capacity=50){
        if(capacity<0)fail('Negative initial capacity','System.ArgumentOutOfRangeException');
        return {$type:'TextGenerator',m_HasGenerated:0,m_CachedVerts:0,m_CachedCharacters:0,m_CachedLines:0,
            m_Verts:[],m_Characters:[],m_Lines:[],result:empty()};
    }
    function dispose(x){
        if(x.result){
            x.result=null;
            x.m_Verts.length=x.m_Characters.length=x.m_Lines.length=0;
        }
    }
    function invalidate(n){
        const c=cache.get(n);
        if(c)for(const gen of [c.draw,c.layout])if(gen)gen.m_HasGenerated=0;
    }
    function settings(n,extents){
        const u=n.ui,d=u.legacy,dynamic=u.face?.dynamic;
        return {$struct:true,$type:'TextGenerationSettings',generationExtents:copy(extents),
            fontSize:dynamic?d.fontSize:0,resizeTextMinSize:dynamic?d.resizeTextMinSize:0,
            resizeTextMaxSize:dynamic?d.resizeTextMaxSize:0,
            textAnchor:d.alignment,alignByGeometry:+!!d.alignByGeometry,scaleFactor:d.pixelsPerUnit,
            color:copy(n.label.color),font:u.face,pivot:copy(u.pivot||v2(.5,.5)),
            richText:+!!d.supportRichText,lineSpacing:d.lineSpacing,fontStyle:d.fontStyle,
            resizeTextForBestFit:+!!d.resizeTextForBestFit,updateBounds:0,
            horizontalOverflow:d.horizontalOverflow,verticalOverflow:d.verticalOverflow,generateOutOfBounds:0};
    }
    function text(name,n,extents){
        if(name==='GetGenerationSettings')return settings(n,extents);
        let c=cache.get(n);
        if(!c)cache.set(n,c={});
        const key=name.endsWith('ForLayout')?'layout':'draw';
        return c[key]||(c[key]=make());
    }
    // Segment rich text once per fit attempt. Preserve the integer
    // character advances and line metrics of the imported Unity font.
    function shape(text,d,base,width){
        const face=d.font,scale=d.scaleFactor,wrap=!d.horizontalOverflow&&width>0;
        const stack=[],letters=[],lines=[];
        const format=(size,style)=>{
            // Legacy dynamic fonts select the nearest integer pixel
            // size, resolving half pixels to the even integer.
            const px=size*scale,under=Math.floor(px);
            const rounded=px-under===.5?under+(under&1):Math.round(px);
            const em=face.dynamic?Math.max(1,rounded):face.fontSize;
            const r=row(face,em,style,1);
            if(!r)fail('This face has no exported metrics');
            const c=r.cursor,b=face.world?.line;
            const asc=c?c[3]*r.factor:Math.round(b?b[3]*em/b[0]:face.ascent*em/face.fontSize);
            return {r,em,style,asc,tall:c?Math.round(c[0]*r.factor):r.height,
                leading:c?c[1]*r.factor:r.step-r.height,dx:c?c[4]*r.factor:0,dy:c?c[2]*r.factor:0};
        };
        let cur={size:base,style:d.fontStyle,color:d.color};
        const normal=format(cur.size,cur.style);
        let f=normal;
        for(let i=0;i<text.length;i++){
            const ch=text[i];
            if(ch==='<'&&d.richText){
                const tag=rich(text,i,cur,stack);
                if(tag){
                    // Rich markup consumes UTF-16 indices, with empty
                    // cursor entries but no drawable geometry.
                    cur=tag.style;
                    f=format(clamp(cur.size,1,512),cur.style);
                    for(let j=0;j<tag.length;j++)letters.push({markup:true,f,amount:0});
                    i+=tag.length-1;
                    continue;
                }
            }
            const br=ch==='\n',cr=ch==='\r',tab=ch==='\t',space=ch===' '||tab;
            const amount=br||cr||tab?0:face.manual?face.manual.get(ch)?.width||0:advance(ch,f.r);
            letters.push({ch,br,cr,tab,space,amount,f,tint:cur.color});
        }
        let start=0,pen=0,past=-1,span=0,high=0,last='',widest=0;
        function end(to,wrapped=false){
            let style=normal;
            for(let i=start;i<to;i++)if(letters[i].f.em>style.em)style=letters[i].f;
            const leading=lines.length?Math.round(style.r.step*d.lineSpacing)-style.tall:0;
            const top=high+leading;
            high=top+style.tall;
            widest=Math.max(widest,pen);
            // Anchors align the final character's cursor plus its full
            // advance. Kerning of that pair still moves the ink and the
            // following cursor. A soft line break excludes its delimiter.
            let k=to-1;
            while(k>=start&&(letters[k].markup||letters[k].br||letters[k].cr))k--;
            if(wrapped&&k>=start&&letters[k].space)k--;
            const lastInk=k>=start?letters[k]:null;
            const extent=lastInk?lastInk.x+(lastInk.tab?lastInk.advance:lastInk.amount):0;
            lines.push({start,end:to,width:pen,style,top,leading,extent,wrapped});
            start=to;last='';pen=0;past=-1;
        }
        for(let i=0;i<letters.length;i++){
            const t=letters[i],r=t.f.r;
            if(t.markup){t.x=pen;t.advance=t.kern=0;continue}
            const gap=(last&&r.pairs?.[last+t.ch]||0)*r.factor;
            const interval=t.tab?advance(' ',r)*4:0;
            const dw=interval>0?interval-pen%interval:t.amount+gap;
            if(wrap&&!t.space&&!t.br&&i>start&&pen+dw>width+.0001){
                if(past>start){
                    pen=span;
                    end(past,true);
                    i=start-1;
                }else{end(i);i--}
                continue;
            }
            t.x=pen;t.advance=dw;t.kern=gap;
            pen+=dw;last=t.ch;
            if(t.space){past=i+1;span=pen}
            if(t.br)end(i+1);
        }
        end(letters.length);
        return {base,em:normal.em,letters,lines,width:widest,height:high};
    }
    function fit(text,d,w,h){
        if(!d.resizeTextForBestFit||!d.font.dynamic||d.horizontalOverflow&&d.verticalOverflow)return shape(text,d,d.fontSize||d.font.fontSize,w);
        let lo=clamp(d.resizeTextMinSize,1,512),hi=clamp(d.resizeTextMaxSize,lo,512),best;
        while(lo<=hi){
            const mid=(lo+hi)>>1,pass=shape(text,d,mid,d.verticalOverflow?0:w);
            if((d.horizontalOverflow||pass.width<=w+.0001)&&(d.verticalOverflow||pass.height<=h+.0001)){
                best=pass;lo=mid+1;
            }else hi=mid-1;
        }
        return best||shape(text,d,lo,w);
    }
    function metrics(n,w,h){
        const d=settings(n,v2(w,h)),scale=d.scaleFactor||1,str=n.label.text||'';
        if(!d.font)return {width:0,height:0,widest:0,rendered:d.fontSize,w,h,text:str};
        const base=d.fontSize||d.font.fontSize;
        const full=shape(str,d,base,0),wrapped=shape(str,d,base,w*scale);
        return {width:full.width/scale,height:wrapped.height/scale,widest:wrapped.width/scale,
            rendered:d.resizeTextForBestFit?fit(str,d,w*scale,h*scale).base:base,w,h,text:str};
    }
    const channel=x=>Math.round(Math.fround(clamp(x)*255));
    const ink=c=>color(channel(c.r),channel(c.g),channel(c.b),channel(c.a));
    const zero=()=>q(0,0,0,0);
    function populate(str,d){
        const scale=d.scaleFactor,ext=d.generationExtents;
        const w=ext.x*scale,h=ext.y*scale;
        if(!Number.isFinite(w+h+scale+d.lineSpacing))fail('Invalid generation extents');
        if(str.length>65535)fail('Use at most 65535 characters per label');
        const result=empty();
        if(!d.font?.world||scale<=0)return result;
        const s=fit(str,d,w,h),lines=s.lines;
        const ax=(d.textAnchor%3)*.5,ay=Math.floor(d.textAnchor/3)*.5;
        let width=0,height=0,end=0;
        for(const l of lines){
            const bottom=l.top+l.style.tall;
            if(!d.verticalOverflow&&!d.generateOutOfBounds&&bottom>h+.001)break;
            width=Math.max(width,l.width);
            height=bottom;
            end++;
        }
        // Each overflow axis can fit the content independently. The final
        // line includes its font's measured height rather than its advance.
        const overflow=height>h+.001||end<lines.length;
        const tight=d.updateBounds&&d.verticalOverflow,fitX=d.updateBounds&&d.horizontalOverflow;
        const bounds=Math.fround(height+(lines[end-1]?.style.r.height||0)-(lines[end-1]?.style.tall||0));
        const boxW=fitX?width:Math.fround(w+.0001);
        const boxH=tight?bounds:Math.fround(h+.0001);
        result.rect={x:0,y:0,width:boxW,height:boxH};
        const layoutWidth=fitX?width:w,layoutHeight=tight?bounds:h;
        const left=-layoutWidth*d.pivot.x,top=Math.round(boxH*(1-d.pivot.y)-(boxH-bounds)*ay);
        result.best=s.em;
        const {vertices,chars}=result;
        function cursor(x,y,advance){
            chars.push({$type:'UICharInfo',$struct:true,cursorPos:v2(x,y),charWidth:advance});
        }
        function vertex(x,y,u,t,c){
            vertices.push({$type:'UIVertex',$struct:true,position:v(x,y,0),normal:v(0,0,-1),
                tangent:q(1,0,0,-1),prevPosition:zero(),color:copy(c),uv0:q(u,t,0,0),uv1:zero(),uv2:zero(),uv3:zero()});
        }
        let tail=left,tailY=top,baselineY=top,lower=Infinity,upper=-Infinity;
        function spacer(x,y,width,c,visible){
            const u=visible?1:0;
            vertex(x,y,0,0,c);vertex(x+width,y,u,0,c);
            vertex(x+width,y,u,u,c);vertex(x,y,0,u,c);
        }
        for(let i=0;i<end;i++){
            const l=lines[i],y=top-l.top,baseline=y-l.style.asc;
            let x=left+(layoutWidth-l.extent)*ax;
            result.lines.push({$type:'UILineInfo',$struct:true,startCharIdx:chars.length,height:l.style.tall,topY:y,leading:l.style.leading});
            let lo=Infinity,hi=-Infinity;
            for(let k=l.start;k<l.end;k++){
                const it=s.letters[k];
                if(it.space&&!it.tab&&!(l.wrapped&&k===l.end-1)){
                    lo=Math.min(lo,it.x);hi=Math.max(hi,it.x+it.advance);
                }
                if(it.markup||it.space||it.br||it.cr)continue;
                const shape=it.g=glyph(d.font,it.ch,it.f.em,it.f.style);
                if(shape&&shape[2]>0){
                    const start=it.x+it.kern+shape[0]+it.f.dx;
                    lo=Math.min(lo,start);hi=Math.max(hi,start+shape[2]);
                }
            }
            if(d.alignByGeometry&&hi>=lo)x=left+(layoutWidth-(hi-lo))*ax-lo;
            // Pixel ties on the fixed rect fall toward the leading
            // edge. A fitted axis uses its measured dimensions directly.
            x=fitX?Math.round(x):Math.ceil(x-.5);
            tailY=y-l.style.dy;
            baselineY=baseline;
            for(let k=l.start;k<l.end;k++){
                const it=s.letters[k],g=it.g;
                cursor(x+it.x,baseline+it.f.asc-it.f.dy,it.tab?it.advance:it.amount);
                if(it.cr)spacer(x+it.x,baseline,0,ink(it.tint),false);
                else if(overflow&&it.br)spacer(x+it.x,baseline,0,
                    k+1===l.end&&i+1===end?ink(it.tint):color(0,0,0,0),true);
                else if(overflow&&it.space)spacer(x+it.x,baseline,it.advance,color(0,0,0,0),true);
                if(!g||!g[2]||!g[3])continue;
                const a=x+it.x+it.kern+it.f.dx+g[0],b=baseline+g[1],r=a+g[2],t=b-g[3],c=ink(it.tint);
                upper=Math.max(upper,b);lower=Math.min(lower,t);
                vertex(a,b,g[8],g[9],c);
                vertex(r,b,g[6]+g[8]-g[4],g[7]+g[9]-g[5],c);
                vertex(r,t,g[6],g[7],c);
                vertex(a,t,g[4],g[5],c);
            }
            tail=x+l.width;
        }
        if(end===lines.length){
            cursor(tail,tailY,0);
            if(overflow)spacer(tail,baselineY,0,color(0,0,0,0),true);
        }
        if(d.alignByGeometry){
            // Blank text has a cursor and a line but no ink. Its baseline
            // coincides with the anchor and its preferred ink height is zero.
            const ink=upper>=lower,measured=ink?upper-lower:0;
            if(tight)result.rect.height=measured;
            const desired=(tight?measured:layoutHeight)*(1-d.pivot.y-ay)+measured*ay;
            const origin=ink?upper:top-(lines[0]?.style.asc||0);
            const shift=Math.ceil(desired-origin-.5);
            if(shift){
                for(const line of result.lines)line.topY+=shift;
                for(const ch of chars)ch.cursorPos.y+=shift;
                for(const v of vertices)v.position.y+=shift;
            }
        }
        return result;
    }
    function call(name,x,args){
        if(name==='.ctor')return make(args[0]);
        const r=x?.result;
        if(!r)fail('Generator has been disposed','System.ObjectDisposedException');
        switch(name){
            case 'get_rectExtents':return copy(r.rect);
            case 'get_vertexCount':return r.vertices.length;
            case 'get_characterCount':return r.chars.length;
            case 'get_lineCount':return r.lines.length;
            case 'get_fontSizeUsedForBestFit':return r.best;
            case 'Populate_Internal':{
                const [str,font,color,fontSize,scaleFactor,lineSpacing,fontStyle,richText,resizeTextForBestFit,
                    resizeTextMinSize,resizeTextMaxSize,verticalOverflow,horizontalOverflow,updateBounds,textAnchor,
                    generationExtents,pivot,generateOutOfBounds,alignByGeometry,status]=args;
                if(!font||font.$dead){S.write(status,4);return 0}
                x.result=populate(str||'',{font,color,fontSize,scaleFactor,lineSpacing,fontStyle,richText,
                    resizeTextForBestFit,resizeTextMinSize,resizeTextMaxSize,verticalOverflow,horizontalOverflow,updateBounds,
                    textAnchor,generationExtents,pivot,generateOutOfBounds,alignByGeometry});
                S.write(status,0);
                return 1;
            }
        }
        const src=name.startsWith('GetVert')?r.vertices:name.startsWith('GetChar')?r.chars:
            name.startsWith('GetLines')?r.lines:null;
        if(!src)fail('Unknown operation '+name,'System.NotSupportedException');
        const out=name.endsWith('Array')?[]:args[0];
        if(!out)fail('Missing destination list','System.ArgumentNullException');
        out.length=src.length;
        for(let i=0;i<src.length;i++)out[i]=copy(src[i]);
        if(name.endsWith('Array'))return out;
    }
    return {text,call,metrics,dispose,invalidate};
}
