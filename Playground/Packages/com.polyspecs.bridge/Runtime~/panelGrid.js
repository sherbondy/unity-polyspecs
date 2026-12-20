// Grid tracks are kept in their authored units. Only the resolved template
// exposes floats, in panel pixels. Line numbers in USS start at one, while
// the placement pass uses zero-based coordinates in the explicit grid.
function polyPanelGrid(M,S,layout){
    const api='UIElements.',{copy}=M;
    const {size,automatic,spacing,gap,contentInsets,constrained,dirty}=layout;
    const column=['gridColumnStart','gridColumnEnd'],row=['gridRowStart','gridRowEnd'];
    const template=['gridTemplateColumns','gridTemplateRows'],extra=['gridAutoColumns','gridAutoRows'];
    const properties=new Set([...column,...row,...template,...extra,'gridAutoFlow','justifyItems','justifySelf']);
    const types=new Set(['GridLine','StyleGridLine','GridTrackSize']);
    const record=(t,data)=>({$struct:true,$type:api+t,...data});
    const line=(index=0,span=0)=>record('GridLine',{line:index,span});
    const wrap=(value,keyword=0)=>record('StyleGridLine',{$style:true,value,keyword});
    const track=(maxValue=0,maxUnit=0,minValue=maxValue,minUnit=maxUnit,kind=0)=>
        record('GridTrackSize',{minValue,minUnit,maxValue,maxUnit,kind});
    const frac=n=>track(n,3,0,0);
    const automaticTrack=track(),implicit=line();
    function emptyValue(type){
        return type==='GridLine'?line():type==='StyleGridLine'?wrap(line()):track();
    }
    function lineValue(n,span=false){
        if(span?n<1:!n)throw S.exception(span?'A grid span must be >= 1.':'A grid line must not be 0.',
            'System.ArgumentOutOfRangeException');
        return span?line(0,Math.min(2147383647,n)):line(Math.max(-100000,n));
    }
    function signature(x){
        if(x.$type===api+'GridLine')return [x.line,x.span];
        if(x.$style)return [x.keyword,...signature(x.value)];
        return [x.kind,x.minValue,x.minUnit,x.maxValue,x.maxUnit];
    }
    function equals(a,b){
        if(!a||a.$type!==b?.$type)return false;
        const row=signature(b);
        return signature(a).every((v,i)=>v===row[i]);
    }
    function describe(v){
        if(v.$style)return v.keyword?['Undefined','Null','Auto','None','Initial'][v.keyword]:describe(v.value);
        if(v.$type===api+'GridLine')return v.span?'span '+v.span:v.line?String(v.line):'auto';
        const part=(n,u)=>['auto',n+'px',n+'%',n+'fr','min-content','max-content'][u];
        const upper=part(v.maxValue,v.maxUnit),lower=part(v.minValue,v.minUnit);
        if(v.kind===2)return 'fit-content('+upper+')';
        const combined='minmax('+lower+', '+upper+')';
        if(v.kind===1)return combined;
        if(v.kind>=3)return 'repeat('+(v.kind===4?'auto-fit':'auto-fill')+', '+
            (v.minUnit!==v.maxUnit||v.minValue!==v.maxValue?combined:upper)+')';
        return upper;
    }
    function call(kind,name,x,a,b,param,set){
        if(name==='op_Equality'||name==='op_Inequality')return +(equals(a,b)===(name==='op_Equality'));
        if(name==='Equals')return +equals(x,a?.$box?a.value:a);
        if(name==='GetHashCode')return signature(x).reduce((n,v)=>Math.imul(n,397)^v,0);
        if(name==='ToString')return describe(x);
        if(kind==='StyleGridLine'){
            if(name==='.ctor'||name==='op_Implicit'){
                if(a?.$type===api+kind)return a.keyword?line():copy(a.value);
                if(param===api+'StyleKeyword')return set(wrap(line(),a));
                return set(wrap(typeof a==='number'?lineValue(a):copy(a)));
            }
            if(name==='get_value')return x.keyword?line():copy(x.value);
            if(name==='get_keyword')return x.keyword;
            if(name==='set_value')return set(wrap(copy(a)));
            if(name==='set_keyword')return set(wrap(x.value,a));
        }
        if(kind==='GridLine'){
            if(name==='get_Auto')return line();
            if(name==='AtLine'||name==='op_Implicit'||name==='Span')return lineValue(a,name==='Span');
            if(name==='get_placement')return x.line?1:x.span?2:0;
            if(name==='get_isAuto')return +(!x.line&&!x.span);
            if(name==='get_isLine')return +!!x.line;
            if(name==='get_isSpan')return +!!x.span;
            if(name==='get_line'||name==='get_span')return x[name.slice(4)];
        }
        if(kind==='GridTrackSize'){
            switch(name){
                case 'Auto':return track();
                case 'Pixels':return track(a,1);
                case 'Percent':return track(a,2);
                case 'Fraction':return frac(a);
                case 'MinContent':return track(0,4);
                case 'MaxContent':return track(0,5);
                case 'Minmax':return track(b.maxValue,b.maxUnit,a.maxValue,a.maxUnit,1);
                case 'FitContent':return track(a,b,0,0,2);
                case 'RepeatAutoFill':case 'RepeatAutoFit':return {...a,kind:name==='RepeatAutoFit'?4:3};
                case 'get_isMinmax':return +(x.kind===1);
                case 'get_isFitContent':return +(x.kind===2);
                case 'get_isAutoFill':return +(x.kind===3);
                case 'get_isAutoFit':return +(x.kind===4);
                default:if(name.startsWith('get_'))return x[name.slice(4)];
            }
        }
        throw Error('Unresolved grid operation '+kind+'.'+name);
    }
    function raw(e,k){
        const v=e.style[k]??e.raw[k];
        if(v?.keyword)return;
        if((column.includes(k)||row.includes(k))&&v!=null&&!v.$struct)
            return line(v[0]||0,v[1]||0);
        return v;
    }
    function style(e,k,resolved,get,a){
        const placement=column.includes(k)||row.includes(k);
        const tracks=template.includes(k)||extra.includes(k);
        if(!get){
            if(a?.keyword===1)delete e.style[k];
            else if(a?.keyword)e.style[k]={keyword:a.keyword};
            else{
                const v=a?.$style?a.value:a;
                e.style[k]=tracks?(v||[]).map(copy):copy(v);
            }
            dirty(e,k);
            return;
        }
        if(resolved){
            if(template.includes(k))return (e.gridMetrics?.[template.indexOf(k)]||[]).slice();
            if(tracks)return (raw(e,k)||[]).map(copy);
            return copy(raw(e,k)??(placement?implicit:k==='justifyItems'?4:0));
        }
        const v=Object.prototype.hasOwnProperty.call(e.style,k)?e.style[k]:null;
        const key=v==null?1:v.keyword||0;
        if(placement)return wrap(key?line():copy(v),key);
        return record(tracks?'StyleList`1':'StyleEnum`1',{$style:true,keyword:key,
            value:key?tracks?null:0:tracks?v.map(copy):v});
    }
    const limit=4096;
    function trackList(tokens,allowRepeat){
        const list=[];
        function simple(t){
            if(t[0]===2&&t[1]===0)return track(0,1);
            if(t[0]===3){
                if(t[2]===9)return frac(t[1]);
                if(t[2]===1||t[2]===2)return track(t[1],t[2]);
            }
            if(t[1]==='auto')return track();
            if(t[1]==='min-content')return track(0,4);
            if(t[1]==='max-content')return track(0,5);
        }
        for(const t of tokens){
            if(t[0]!==10){
                const a=simple(t);
                if(!a)return;
                list.push(a);continue;
            }
            const [id,args]=t.slice(1);
            if(!args?.length)return;
            if(id===19&&args.length===1){
                const a=simple(args[0]);
                if(!a)return;
                list.push(track(a.maxValue,a.maxUnit,0,0,2));continue;
            }
            if(args.length<3||args[1][0]!==11)return;
            if(id===17&&args.length===3){
                const a=simple(args[0]),b=simple(args[2]);
                if(!a||!b)return;
                list.push(track(b.maxValue,b.maxUnit,a.maxValue,a.maxUnit,1));
            }else if(id===18&&allowRepeat){
                const tracks=trackList(args.slice(2),false),count=args[0][1];
                if(!tracks?.length)return;
                if(count==='auto-fit'||count==='auto-fill'){
                    if(tracks.length!==1)return;
                    list.push({...tracks[0],kind:count==='auto-fit'?4:3});
                }else{
                    if(!Number.isInteger(count)||count<1||count*tracks.length+list.length>limit)return;
                    for(let j=0;j<count;j++)list.push(...tracks);
                }
            }else return;
        }
        return list;
    }
    function parse(key,tokens){
        const first=tokens[0][1];
        if(key==='gridAutoFlow'){
            const i=['row','column','row-dense','column-dense'].indexOf(first);
            if(i>=0)return {gridAutoFlow:i};
            return;
        }
        if(template.includes(key)||extra.includes(key)){
            if(first==='initial'||first==='none'||first==='unset')return {[key]:[]};
            const list=trackList(tokens,template.includes(key));
            return list&&{[key]:list};
        }
        function one(tokens){
            if(!tokens.length||['auto','initial','unset'].includes(tokens[0][1]))return line();
            const span=tokens[0][1]==='span',n=tokens[+span]?.[1];
            if(!Number.isInteger(n)||!n||span&&n<0)return;
            return lineValue(n,span);
        }
        if(column.includes(key)||row.includes(key)){
            const v=one(tokens);
            return v&&{[key]:v};
        }
        const which=key==='gridColumn'?column:key==='gridRow'?row:null;
        if(!which)return;
        const split=tokens.findIndex(t=>t[1]==='/'||t[0]===11);
        const a=one(split<0?tokens:tokens.slice(0,split)),b=split<0?line():one(tokens.slice(split+1));
        // A lone span in a shorthand addresses the end line. This is
        // observable through IResolvedStyle even when placement is equal.
        if(split<0&&a?.span)return {[which[0]]:line(),[which[1]]:a};
        if(a&&b)return {[which[0]]:a,[which[1]]:b};
    }
    function check(count){
        if(count>limit)throw S.exception('Grid exceeds '+limit+' tracks on one axis','System.InvalidOperationException');
        return count;
    }
    function pixels(value,unit,span){
        if(unit===1)return Math.max(0,value);
        if(unit===2&&span!=null)return Math.max(0,value*span/100);
        return null;
    }
    function expand(tracks,available,space){
        let repeated=0,sum=0;
        for(const t of tracks){
            const x=pixels(t.minValue,t.minUnit,available),y=pixels(t.maxValue,t.maxUnit,available);
            if(t.kind>=3)repeated+=Math.max(x||0,y||0,1)+space;
            else sum+=(Math.max(x||0,y||0)+space);
        }
        if(!repeated)return tracks.slice();
        const n=Math.max(1,Math.floor(((available||0)+space-sum)/repeated+1e-7));
        const out=[];
        for(const t of tracks){
            const count=t.kind>=3?n:1;
            check(out.length+count);
            for(let i=0;i<count;i++)out.push(t);
        }
        return out;
    }
    // Negative indices are relative to the *explicit* template, even after
    // an earlier item has created implicit tracks before or after the grid.
    function range(child,keys,count){
        const first=raw(child,keys[0])||implicit,last=raw(child,keys[1])||implicit;
        const index=x=>!x.line?null:x.line>0?x.line-1:count+1+x.line;
        const a=index(first),b=index(last);
        if(a!=null&&b!=null)return {start:Math.min(a,b),length:Math.abs(b-a)||1};
        const length=first.span||last.span||1;
        return {start:a??(b==null?null:b-length),length};
    }
    function arrange(items,dims,flow){
        const a=flow&1,b=1-a,dense=flow>=2;
        const before=[0,0],count=dims.slice();
        for(const item of items)for(let d=0;d<2;d++){
            const {start,length}=item.axes[d];
            if(start==null)continue;
            before[d]=Math.max(before[d],-start);
            count[d]=Math.max(count[d],start+length);
        }
        for(let i=0;i<2;i++)count[i]=check(count[i]+before[i]);
        for(const item of items)for(let d=0;d<2;d++){
            const axis=item.axes[d];
            if(axis.start!=null)axis.start+=before[d];
            if(d===a)count[d]=check(Math.max(count[d],axis.length));
        }
        // Sorted disjoint intervals avoid allocating an implicit matrix
        // when a small number of children are placed on distant lines.
        const occupied=new Map();
        function claim(u,v){
            const end=u.start+u.length;
            count[a]=check(Math.max(count[a],end));
            count[b]=check(Math.max(count[b],v.start+v.length));
            for(let j=v.start;j<v.start+v.length;j++){
                const spans=occupied.get(j)||[];
                let i=0,lo=u.start,hi=end;
                while(i<spans.length&&spans[i][1]<lo)i++;
                let k=i;
                while(k<spans.length&&spans[k][0]<=hi){
                    lo=Math.min(lo,spans[k][0]);hi=Math.max(hi,spans[k][1]);k++;
                }
                spans.splice(i,k-i,[lo,hi]);
                occupied.set(j,spans);
            }
        }
        function free(x,y,w,h){
            check(x+w);check(y+h);
            for(let j=y;j<y+h;j++){
                const spans=occupied.get(j);
                if(!spans)continue;
                for(const [lo,hi] of spans){
                    if(lo>=x+w)break;
                    if(hi>x)return hi;
                }
            }
            return x;
        }
        for(const {axes} of items)if(axes[a].start!=null&&axes[b].start!=null)claim(axes[a],axes[b]);
        const last=new Map();
        for(const {axes} of items){
            const u=axes[a],v=axes[b];
            if(u.start!=null||v.start==null)continue;
            let x=dense?0:last.get(v.start)||0;
            while(true){
                const next=free(x,v.start,u.length,v.length);
                if(next===x)break;
                x=next;
            }
            u.start=x;
            last.set(v.start,x+u.length);
            claim(u,v);
        }
        let x=0,y=0;
        for(const {axes} of items){
            const u=axes[a],v=axes[b];
            if(v.start!=null)continue;
            if(dense){x=0;y=0}
            if(u.start!=null){
                if(u.start<x)y++;
                x=u.start;
                while(free(x,y,u.length,v.length)!==x)y++;
            }else{
                while(true){
                    if(x+u.length>count[a]){x=0;y++}
                    const next=free(x,y,u.length,v.length);
                    if(x===next)break;
                    x=next;
                }
                u.start=x;
            }
            v.start=y;
            claim(u,v);
        }
        return {count,before};
    }
    function contentSize(item,axis,span){
        const c=item.child,r=c.raw.rect;
        const original=(r?.[axis+2]||0)+(c.adjust?.[axis+2]||0);
        const value=c.style[axis?'height':'width'];
        const estimate=automatic(c,axis)&&item.stretch[axis]&&c.raw.gridStretched?.[axis]?0:original;
        return constrained(c,axis,span,size(value,span,estimate));
    }
    function measure(e,items,axis,grid,auto,before,count,span,space,alignment){
        const tracks=[];
        for(let i=0;i<count;i++){
            const q=i-before,at=q<0?q:q-grid.length;
            const t=grid[q]||(auto.length?auto[(at%auto.length+auto.length)%auto.length]:automaticTrack);
            const min=pixels(t.minValue,t.minUnit,span),max=pixels(t.maxValue,t.maxUnit,span);
            const fit=t.kind===2,weight=t.maxUnit===3?Math.max(0,t.maxValue):0;
            const base=min??(!fit&&t.kind===0?max:0)??0;
            tracks.push({base,weight,collapse:t.kind===4,auto:t.maxUnit===0,
                intrinsic:min==null&&max==null||fit,cap:Math.max(base,max??Infinity),goal:base});
        }
        for(const item of items){
            const {start,length}=item.axes[axis];
            for(let j=start;j<start+length;j++)tracks[j].collapse=false;
        }
        // Non-spanning items establish the content minimum before a span
        // distributes any remaining deficit among eligible tracks.
        const ordered=items.slice().sort((a,b)=>a.axes[axis].length-b.axes[axis].length);
        for(const item of ordered){
            const {start,length}=item.axes[axis],m=item.margin;
            let needed=contentSize(item,axis,span||0)+m[axis]+m[axis+2]-(length-1)*space;
            const eligible=[];
            for(let j=start;j<start+length;j++){
                const t=tracks[j];needed-=t.base;
                if(t.intrinsic)eligible.push(t);
            }
            if(!(needed>0)||!eligible.length)continue;
            for(const t of eligible)t.base=Math.min(t.cap,t.base+needed/eligible.length);
        }
        let shown=0,automatic=0;
        const flex=[],finite=[];
        for(const t of tracks){
            if(t.collapse){t.base=0;continue}
            shown++;
            if(t.auto)automatic++;
            if(t.weight)flex.push(t);
            else if(t.cap!==Infinity&&t.cap>t.base&&!t.intrinsic)finite.push(t);
        }
        const totalGaps=Math.max(0,shown-1)*space;
        let slack=span==null?0:Math.max(0,span-totalGaps-tracks.reduce((n,t)=>n+t.base,0));
        // Grow a bounded minmax track no further than its declared upper
        // limit, then freeze any fractional track whose minimum is larger
        // than its share. Fractions below one can leave unused space.
        finite.sort((a,b)=>(a.cap-a.base)-(b.cap-b.base));
        for(let i=0;i<finite.length&&slack>0;i++){
            const t=finite[i],add=Math.min(t.cap-t.base,slack/(finite.length-i));
            t.base+=add;slack-=add;
        }
        if(flex.length){
            let total=0,remaining=slack;
            for(const t of flex){total+=t.weight;remaining+=t.base}
            flex.sort((a,b)=>b.base/b.weight-a.base/a.weight);
            let unit=0;
            for(let i=0;i<flex.length;i++){
                const t=flex[i];
                if(span==null)unit=Math.max(unit,t.base/t.weight);
                else if(!unit){
                    const next=remaining/Math.max(1,total);
                    if(next*t.weight<t.base){remaining-=t.base;total-=t.weight;continue}
                    unit=next;
                }
                if(span!=null){
                    const extra=Math.max(0,unit*t.weight-t.base);
                    t.base+=extra;slack-=extra;
                }
            }
            if(span==null)for(const t of flex)t.base=t.weight*unit;
        }
        slack=Math.max(0,slack);
        if(automatic&&(alignment===0||alignment===4)&&slack>0){
            for(const t of tracks)if(t.auto&&!t.collapse)t.base+=slack/automatic;
            slack=0;
        }
        let cursor=alignment===2?slack/2:alignment===3?slack:0;
        let seen=false;
        for(const t of tracks){
            if(seen&&!t.collapse)cursor+=space;
            t.start=cursor;cursor+=t.base;t.end=cursor;
            if(!t.collapse)seen=true;
        }
        return {tracks,extent:cursor};
    }
    function compute(e,w,h,placing){
        const {style,raw:r}=e,pad=contentInsets(e,w),room=[Math.max(0,w-pad[0]-pad[2]),Math.max(0,h-pad[1]-pad[3])];
        const span=room.map((v,i)=>placing||!automatic(e,i)||!e.parent||i===0&&v>0?v:null);
        const space=span.map((v,i)=>gap(e,i,room));
        const grids=template.map((k,i)=>expand(raw(e,k)||[],span[i],space[i]));
        const items=[];
        for(const c of e.gridFlow){
            const align=[raw(c,'justifySelf')||raw(e,'justifyItems')||4,
                c.style.alignSelf||c.raw.self||style.alignItems||r.alignItems||4];
            items.push({child:c,align,stretch:align.map(x=>x===4),margin:spacing(c,'margin',w),
                axes:[range(c,column,grids[0].length),range(c,row,grids[1].length)]});
        }
        const {count,before}=arrange(items,grids.map(g=>g.length),raw(e,'gridAutoFlow')||0);
        const justify=style.justifyContent??r.justify??0;
        const align=[[0,2,3,5,6,7][justify]||0,style.alignContent??r.alignContent??0];
        const axes=grids.map((g,i)=>measure(e,items,i,g,raw(e,extra[i])||[],before[i],count[i],span[i],space[i],align[i]));
        if(!placing){
            for(let i=0;i<2;i++)if(e.parent&&span[i]==null&&automatic(e,i))
                e.adjust[i+2]=constrained(e,i,room[i],axes[i].extent+pad[i]+pad[i+2])-(r.rect?.[i+2]||0);
            return;
        }
        e.gridMetrics=axes.map(axis=>axis.tracks.map(t=>Math.fround(t.base)));
        for(const item of items){
            const {child:c,align,margin:m}=item,rect=c.slot=[0,0,0,0];
            for(let i=0;i<2;i++){
                const {start,length}=item.axes[i],{tracks}=axes[i];
                const first=tracks[start].start,last=tracks[start+length-1].end;
                const extent=Math.max(0,last-first-m[i]-m[i+2]);
                const value=align[i]===4&&automatic(c,i)?extent:contentSize(item,i,extent);
                rect[i+2]=constrained(c,i,extent,value);
                const left=extent-rect[i+2];
                rect[i]=pad[i]+first+m[i]+(align[i]===2?left*.5:align[i]===3?left:0);
            }
        }
    }
    return {types,properties,emptyValue,call,style,parse,compute};
}
