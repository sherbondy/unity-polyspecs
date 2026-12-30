// UI Toolkit background layout in panel pixels. Use the player's structs
// at the C# boundary. Keep lengths as lengths until the box is measured.
function polyPanelBackgrounds(M,S,{asLength,lengthValue,copy,write}){
    const type={backgroundPositionX:'BackgroundPosition',backgroundPositionY:'BackgroundPosition',
        backgroundSize:'BackgroundSize',backgroundRepeat:'BackgroundRepeat',aspectRatio:'Ratio'};
    const wrap=(name,obj)=>({$type:'UIElements.'+name,$struct:true,...obj});
    const prop=(e,k)=>e.style[k]??e.raw[k];
    const value=(e,k)=>{const a=prop(e,k);return a?.keyword?null:a};
    const percent=()=>lengthValue(100,1);
    function size(e){
        const dim=value(e,'backgroundSize');
        if(dim)return dim;
        const mode=prop(e,'unityBackgroundScaleMode');
        return mode===1||mode===2?[mode,0,0]:[0,percent(),percent()];
    }
    function position(e,axis){return value(e,axis?'backgroundPositionY':'backgroundPositionX')||[0,0]}
    function pack(t,v){
        switch(t){
            case 'BackgroundPosition':return [v.keyword,copy(v.offset)];
            case 'BackgroundRepeat':return [v.x,v.y];
            case 'BackgroundSize':return [v.m_SizeType,copy(v.m_X),copy(v.m_Y)];
            case 'Ratio':return v.m_Value;
        }
    }
    function unpack(t,a){
        switch(t){
            case 'BackgroundPosition':return wrap(t,{keyword:a?.[0]??0,offset:asLength(a?.[1]??0)});
            case 'BackgroundRepeat':return wrap(t,{x:a?.[0]??0,y:a?.[1]??0});
            case 'BackgroundSize':return wrap(t,{m_SizeType:a?.[0]??0,
                m_X:asLength(a?.[1]??0),m_Y:asLength(a?.[2]??0)});
            case 'Ratio':return wrap(t,{m_Value:a??NaN});
        }
    }
    function style(e,k,resolved,get,a){
        const t=type[k];
        if(!get)return write(e,k,a.m_Keyword?{keyword:a.m_Keyword}:pack(t,a.m_Value));
        if(resolved)return unpack(t,k==='backgroundSize'?size(e):value(e,k));
        const active=Object.prototype.hasOwnProperty.call(e.style,k);
        const inline=active?e.style[k]:null,keyword=inline==null?1:inline.keyword||0;
        return wrap('Style'+t,{m_Keyword:keyword,m_Value:unpack(t,keyword?null:inline)});
    }

    // Offsets and percentages are relative to the free span. Right and
    // bottom anchors reverse the direction. Each cell has its own UV range
    // so sampling never depends on the texture's hardware repeat mode.
    function resolve(length,span){
        if(typeof length==='number')return length;
        if(!length||length.unit>1)return NaN;
        return length.unit===1?length.value*span*.01:length.value;
    }
    const limit=16383;
    function overflow(){throw S.exception('UI Toolkit background exceeds the 16-bit vertex limit','System.NotSupportedException')}
    function tiles(span,step,repeat,origin){
        if(!(step>0&&span>0&&Number.isFinite(step)))return [];
        const free=span-step,off=resolve(origin[1],free)||0;
        let x=origin[0]===0?free*.5:origin[0]===4||origin[0]===2?free-off:off;
        let delta=step,count=1;
        if(repeat===1){
            const n=Math.floor(span/step);
            if(n>1){x=0;count=n;delta=free/(n-1)}
        }else if(repeat===2){
            x=0;count=Math.max(1,Math.round(span/step));delta=step=span/count;
        }else if(repeat===3){
            x=(x%step+step)%step;if(x>0)x-=step;
            count=Math.ceil((span-x)/step);
        }
        if(!Number.isFinite(x)||count>limit)overflow();
        const out=[];
        for(let i=0;i<count;i++){
            const start=x+delta*i,a=Math.max(0,start),b=Math.min(span,start+step);
            if(b>a)out.push([a,b,(a-start)/step,(b-start)/step]);
        }
        return out;
    }
    function slices(span,px,lo,hi,scale){
        const k=Math.min(1,px/(lo+hi||1)),d=Math.min(scale,span/(lo+hi||1));
        const left=lo*d,right=span-hi*d,a=lo*k/px,b=1-hi*k/px;
        const out=[];
        if(left>0)out.push([0,left,0,a]);
        if(b>a&&right>left){
            for(const [x,y,u,v] of tiles(right-left,px*(b-a)*scale,3,[3,0]))
                out.push([x+left,y+left,a+(b-a)*u,a+(b-a)*v]);
        }
        if(right<span)out.push([right,span,b,1]);
        return out;
    }
    function span(e,w,h,dims,insets,scale){
        const [iw,ih]=dims;
        if(insets.some(Boolean)&&scale>0){
            if(!value(e,'unitySliceType'))return null;
            return [slices(w,iw,insets[0],insets[2],scale),slices(h,ih,insets[3],insets[1],scale)];
        }
        const [mode,p,q]=size(e),ratio=iw/ih;
        let width,height;
        if(mode===1||mode===2){
            const gain=(mode===1?Math.max:Math.min)(w/iw,h/ih);
            width=gain*iw;height=gain*ih;
        }else{
            width=resolve(p,w);height=resolve(q,h);
            if(!Number.isFinite(width))width=Number.isFinite(height)?height*ratio:iw;
            if(!Number.isFinite(height))height=width/ratio;
        }
        if(!(width>0&&height>0))return [[],[]];
        const [rx,ry]=value(e,'backgroundRepeat')||[0,0];
        if(rx===2&&ry!==2&&!mode&&!Number.isFinite(resolve(q,h)))
            height=w/Math.max(1,Math.round(w/width))/ratio;
        if(ry===2&&rx!==2&&!mode&&!Number.isFinite(resolve(p,w)))
            width=h/Math.max(1,Math.round(h/height))*ratio;
        return [tiles(w,width,rx,position(e,0)),tiles(h,height,ry,position(e,1))];
    }
    function clip(points,axis,v,positive){
        if(!points.length)return points;
        const inside=p=>positive?p[axis]>=v:p[axis]<=v;
        const out=[];
        let last=points[points.length-1],prev=inside(last);
        for(const p of points){
            const here=inside(p);
            if(here!==prev){
                const t=(v-last[axis])/(p[axis]-last[axis]);
                out.push([last[0]+t*(p[0]-last[0]),last[1]+t*(p[1]-last[1])]);
            }
            if(here)out.push(p);
            last=p;prev=here;
        }
        return out;
    }
    function build(e,w,h,dims,insets,scale,uv,outline=null){
        const bands=span(e,w,h,dims,insets,scale);
        if(!bands)return null;
        const [xs,ys]=bands;
        if(xs.length*ys.length>limit)overflow();
        const batch={stride:8,vertices:[],indices:[]};
        for(const [x,r,u0,u1] of xs)for(const [y,b,v0,v1] of ys){
            const pts=outline?
                clip(clip(clip(clip(outline,0,x,true),0,r,false),1,y,true),1,b,false):
                [[x,y],[r,y],[r,b],[x,b]];
            if(pts.length<3)continue;
            const first=batch.vertices.length/8;
            if(first+pts.length>65535)overflow();
            for(const [px,py] of pts){
                const u=u0+(u1-u0)*(px-x)/(r-x),v=v0+(v1-v0)*(py-y)/(b-y);
                batch.vertices.push(px-w*.5,h*.5-py,0,0,0,1,uv[2]+uv[0]*u,uv[3]+uv[1]*(1-v));
            }
            for(let i=2;i<pts.length;i++)S.ui.triangle(batch,first,first+i-1,first+i);
        }
        return batch;
    }
    function paint(e,part,w,h,dims,insets,scale,uv){
        const order=['backgroundPositionX','backgroundPositionY','backgroundSize','backgroundRepeat','unitySliceType'];
        const record=order.map(k=>prop(e,k));
        if(!record.some(x=>x!=null))return false;
        const key=[w,h,scale,...dims,...insets,...uv,...record,e.edge];
        if(e.tileStamp&&part.picture===e.tileStamp.picture&&key.every((x,i)=>x===e.tileStamp.key[i]))return true;
        const picture=build(e,w,h,dims,insets,scale,uv,e.edge?e.outline:null);
        if(!picture)return false;
        e.tileStamp={key,picture};e.node.ui.painted=true;part.picture=picture;return true;
    }
    // Tokens come from the StyleSheet asset after custom properties have
    // resolved. Longhands and the two-axis shorthands share length handling.
    function parse(key,list){
        const word=t=>t?.[1],names=['center','top','bottom','left','right'];
        const dimension=t=>{
            if(t?.[0]===2||t?.[0]===3&&(t[2]===1||t[2]===2))
                return lengthValue(t[1],+(t[2]===2));
            if(word(t)==='auto')return lengthValue(0,2);
        };
        const empty=word(list[0])==='initial'||word(list[0])==='unset';
        if(key==='aspectRatio'){
            if(empty||word(list[0])==='auto')return {aspectRatio:{keyword:2}};
            const n=list[0][1],d=list[2]?.[1]??1;
            return (list.length===1||list.length===3&&word(list[1])==='/')&&Number.isFinite(n)&&n>=0&&d>0?
                {aspectRatio:n/d}:undefined;
        }
        if(key==='unitySliceType'){
            const mode=empty?0:['sliced','tiled'].indexOf(word(list[0]));
            if(mode>=0)return {unitySliceType:mode};
            return;
        }
        if(key==='backgroundSize'){
            if(empty)return {backgroundSize:[0,percent(),percent()]};
            if(list.length===1){
                const mode=['cover','contain'].indexOf(word(list[0]));
                if(mode!==-1)return {backgroundSize:[mode+1,0,0]};
            }
            const x=dimension(list[0]),y=list.length===1?lengthValue(0,2):dimension(list[1]);
            if(x&&y&&list.length<=2)return {backgroundSize:[0,x,y]};
            return;
        }
        if(key==='backgroundRepeat'){
            if(empty)return {backgroundRepeat:[0,0]};
            const a=word(list[0]),b=word(list[1])??a;
            if(a==='repeat-x'||a==='repeat-y')return {backgroundRepeat:a==='repeat-x'?[3,0]:[0,3]};
            const modes=['no-repeat','space','round','repeat'],x=modes.indexOf(a),y=modes.indexOf(b);
            if(x>=0&&y>=0&&list.length<=2)return {backgroundRepeat:[x,y]};
            return;
        }
        const horizontal='backgroundPositionX',vertical='backgroundPositionY';
        if(key!==horizontal&&key!==vertical&&key!=='backgroundPosition')return;
        const axes=key==='backgroundPosition'?[horizontal,vertical]:[key];
        const out={};
        if(!empty){
            let next=0;
            while(next<list.length){
                const token=list[next++],edge=names.indexOf(word(token));
                const single=axes.length===1;
                let axis=single?key:edge===1||edge===2?vertical:edge===3||edge===4?horizontal:
                    horizontal in out||word(list[next])==='left'||word(list[next])==='right'?vertical:horizontal;
                if(axis in out||edge>0&&(edge<3)!==(axis===vertical))return;
                if(edge<0){
                    const d=dimension(token);
                    if(!d||d.unit===2)return;
                    out[axis]=[axis===horizontal?3:1,d];
                }else{
                    const offset=edge>0&&(single||list.length>2)&&dimension(list[next]);
                    if(offset)next++;
                    out[axis]=[edge,offset||0];
                }
            }
        }
        for(const axis of axes)out[axis]??=[0,0];
        return out;
    }
    return {type,style,paint,build,parse};
}
