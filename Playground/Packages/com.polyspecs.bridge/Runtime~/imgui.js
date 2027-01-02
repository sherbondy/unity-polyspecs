// Pair a layout pass with input and repaint. Keep a per-behaviour control pool
// so ray/poke capture, text focus and fade survive the immediate API.
function polyIMGUI(M,S){
    const {v,v2,q,ar,color,copy,add,rotate,clamp}=M;
    const rows=new Map(),white=[1,1,1,1],quad=S.doc.imgui;
    const tints=[white,[.68,1.35,1.23,1],[.44,1.16,.94,1],[.7,.7,.7,.45],white];
    const states=['normal','hover','active','focused','onNormal','onHover','onActive','onFocused'];
    const rect=(x=0,y=0,width=0,height=0)=>({x,y,width,height});
    const state=()=>({$type:'GUIStyleState',textColor:color(),background:null});
    const profile=S.doc.guiSkin;
    const styleFields=['fixedWidth','fixedHeight','stretchWidth','stretchHeight','wordWrap','richText',
        'fontSize','fontStyle','alignment','clipping','imagePosition'];
    function style(name,from){
        const preset=profile?.styles?.[name];
        const obj={$type:'GUIStyle',name,alignment:!name?0:name==='label'?3:4,fontSize:0,fontStyle:0,
            fixedWidth:0,fixedHeight:0,contentOffset:v2(),wordWrap:false,richText:true,
            clipping:0,imagePosition:0,stretchWidth:1,stretchHeight:0,clipOffset:v2(),font:null,...from};
        if(!from&&preset)for(let i=0;i<styleFields.length;i++)obj[styleFields[i]]=preset[i];
        let index=styleFields.length;
        for(const key of ['border','margin','padding','overflow']){
            const x=key==='padding'&&name&&name!=='none'?8:0,y=x?5:0;
            const [left,right,top,bottom]=preset?.[index++]||[x,x,y,y];
            obj[key]={$type:'RectOffset',left,right,top,bottom,...from?.[key]};
        }
        obj.contentOffset=copy(obj.contentOffset);obj.clipOffset=copy(obj.clipOffset);
        for(const k of states)obj[k]=from?{...from[k],textColor:copy(from[k].textColor)}:state();
        return obj;
    }
    const keys='box button toggle label window textField textArea horizontalSlider horizontalSliderThumb verticalSlider verticalSliderThumb horizontalScrollbar horizontalScrollbarThumb horizontalScrollbarLeftButton horizontalScrollbarRightButton verticalScrollbar verticalScrollbarThumb verticalScrollbarUpButton verticalScrollbarDownButton scrollView'.split(' ');
    const extras=['horizontalsliderthumbextent','SliderMixed','verticalsliderthumbextent'];
    const none=style(''),error=style('error');
    function settings(){return {$type:'GUISettings',doubleClickSelectsWord:1,tripleClickSelectsLine:1,
        cursorColor:color(),selectionColor:color(.5,.5,1,1),cursorFlashSpeed:2}}
    function newSkin(){
        const s={$type:'GUISkin',customStyles:[],settings:settings(),font:null,byName:null};
        for(const key of keys)s[key]=style(key.toLowerCase());
        if(!profile)Object.assign(s.window.padding,{left:10,right:10,top:20,bottom:10});
        return s;
    }
    const standard=newSkin();
    let skin=standard;
    function catalog(s){
        if(s.byName)return s.byName;
        const table=new Map();
        for(const key of keys){
            const label=key.toLowerCase();
            const member=s[key]||(s[key]=style(label));
            member.name=label;table.set(label,member);
        }
        for(const custom of s.customStyles||[])if(custom?.name)table.set(custom.name.toLowerCase(),custom);
        for(const key of extras)if(!table.has(key.toLowerCase()))table.set(key.toLowerCase(),style(key));
        return s.byName=table;
    }
    function find(name,s=skin){return catalog(s).get(String(name).toLowerCase())||null}
    function useSkin(name,x,k,a){
        if(name==='.ctor')return newSkin();
        if(name==='FindStyle')return find(a,x);
        if(name==='GetStyle')return find(a,x)||error;
        if(name==='GetEnumerator')return {$enumerator:true,values:Array.from(catalog(x).values()),index:-1,version:0};
        if(name.startsWith('get_'))return x[k];
        x[k]=a;
        if(k!=='font'){x.byName=null;catalog(x)}
    }
    function visualState(style,control,selected,focused){
        const hover=control&&S.ui.slots.some(p=>p.hover===control);
        const held=control&&S.ui.slots.some(p=>p.capture===control);
        let key=held?'active':hover?'hover':focused?'focused':'normal';
        if(selected)key='on'+key[0].toUpperCase()+key.slice(1);
        return style[key]||style.normal;
    }
    let gui,event,stack,last,root,current,ordinal,width,height,focus='',prev=v2();
    const text=c=>typeof c==='string'?c:(c?.text||'');
    const image=c=>c?.image||c?.id&&c||null;
    const pad=(s,vertical=false)=>vertical?s.padding.top+s.padding.bottom:s.padding.left+s.padding.right;
    // TextCore stores unhinted advances in a fixed point grid. Scale once at
    // use, after summing advances, including any pair at the current boundary.
    const faces=new Map(),indexByCode=new Map();
    if(profile){
        for(let i=0;i<profile.characters.length;i++)indexByCode.set(profile.characters.charCodeAt(i),i);
        for(const key in profile.fonts){
            const f=profile.fonts[key],pairs=new Map();
            for(let i=0;i<f.pairs?.length;i+=2)pairs.set(f.pairs[i],f.pairs[i+1]);
            faces.set(key,{...f,pairs});
        }
    }
    const face=s=>faces.get(String((s.font||skin.font)?.id))||faces.get('default');
    const pixels=s=>s.fontSize|| (profile?13:16);
    const fontStep=s=>pixels(s)*.55;
    const factor=(s,f)=>pixels(s)*f.scale/f.sample;
    function lineHeight(s){
        const f=face(s);
        return f?M.round(f.height*factor(s,f)):pixels(s);
    }
    function advance(s,code,next,f=face(s)){
        if(code===8203||code>=768&&code<=879||code>=65024&&code<=65039)return 0;
        if(!f)return fontStep(s);
        if(code===9)return 4*advance(s,32,0,f);
        let width=f.advances[indexByCode.get(code)];
        if(!(width>=0))width=f.advances[profile.characters.length+(code===8230?0:1)];
        if(!(width>=0))return fontStep(s);
        const change=next>0&&next<=65535&&code<=65535?f.pairs.get(code*65536+next)||0:0;
        return (width+change)*factor(s,f);
    }
    // Tags change measurement without adding caret positions. Keep the
    // original UTF-16 offsets across formatting, CRLF and surrogate pairs.
    function glyphs(s,raw,f){
        const glyphs=[],sizes=[pixels(s)];
        let bold=0,endTag=0;
        for(let i=0;i<raw.length;){
            let start=i,code=raw.codePointAt(i);
            i+=code>65535?2:1;
            if(code===60&&s.richText){
                if(endTag>=0&&endTag<i)endTag=raw.indexOf('>',i);
                const end=endTag;
                if(end>=i&&end-i<512){
                    const tag=raw.slice(i,end);
                    const match=/^size\s*=\s*['"]?([+-]?\d+(?:\.\d+)?)(%)?['"]?$/i.exec(tag);
                    if(match){
                        const v=Number(match[1]),size=match[2]?pixels(s)*v/100:
                            /^[-+]/.test(match[1])?pixels(s)+v:v;
                        sizes.push(size>0&&Number.isFinite(size)?size:sizes[sizes.length-1]);
                    }else if(/^\/size$/i.test(tag)){if(sizes.length>1)sizes.pop()}
                    else if(/^b$/i.test(tag))bold++;
                    else if(/^\/b$/i.test(tag))bold=Math.max(0,bold-1);
                    else if(/^br\s*\/?$/i.test(tag))code=10;
                    else if(!/^\/?(?:i|u|s|color|material|alpha|link|mark)(?:\s*=.*)?$/i.test(tag))start=-1;
                    if(start>=0){
                        i=end+1;
                        if(code!==10)continue;
                    }else start=i-1;
                }
            }
            if(code===13){if(raw.charCodeAt(i)===10)i++;code=10}
            glyphs.push({start,end:i,code,em:sizes[sizes.length-1],bold:bold>0||s.fontStyle===1||s.fontStyle===3});
        }
        const base=pixels(s);
        for(let j=0;j<glyphs.length;j++){
            const item=glyphs[j];
            // TextCore tests the base glyph against the remaining line
            // width before advancing with pair spacing and weight.
            item.fit=advance(s,item.code,0,f)*item.em/base;
            item.width=advance(s,item.code,glyphs[j+1]?.code,f)*item.em/base;
            if(f&&item.bold&&item.width>0)item.width+=item.em*.07;
        }
        return glyphs;
    }
    function lines(s,c,width=Infinity){
        const raw=text(c),f=face(s),rows=[],items=glyphs(s,raw,f);
        const max=s.wordWrap&&width>0?Math.max(.01,width-pad(s)):Infinity;
        let start=0,from=0;
        do{
            const stops=[{at:start,x:0}];
            let j=from,x=0,space=-1,split=-1;
            while(j<items.length){
                const g=items[j],code=g.code;
                if(code===10)break;
                if(j>from&&x+g.fit>max+.00001){
                    if(space>=from){j=space;x=stops[split].x;stops.length=split+1}
                    break;
                }
                if(code===32||code===9||code===8203){space=j;split=stops.length-1}
                x=Math.fround(x+g.width);j++;
                stops.push({at:g.end,x});
                if(code===45||code===173){space=j;split=stops.length-1}
            }
            const end=j===items.length?raw.length:items[j].start;
            let em=0;
            for(let k=from;k<j;k++)em=Math.max(em,items[k].em);
            const first=items[from]?.em||pixels(s);
            rows.push({start,end,width:x,stops,first,em:em||first});
            // A glyph can be wider than the whole box. Allow it to make
            // progress, and put the following line terminator on its own row.
            if(j>from&&x>max+.00001&&(j===items.length||items[j].code===10)){
                const terminal=items[j]?.em||pixels(s);
                rows.push({start:end,end,width:0,stops:[{at:end,x:0}],first:terminal,em:terminal});
            }
            if(j===items.length)break;
            const br=items[j].code;
            from=j+(br===10||space===j&&(br===32||br===9||br===8203)?1:0);
            start=from>j?items[j].end:end;
        }while(from<=items.length);
        return rows;
    }
    function metrics(s,f,rows){
        const scale=f.scale/f.sample,base=pixels(s);
        const gap=(f.height-f.ascent+f.descent)*base*scale;
        // Preferred height and cursor baselines are different for mixed
        // point sizes. The former begins with the opening glyph, while
        // carets share the tallest baseline on each line. The final row
        // includes the implicit end marker at the base size.
        let y=0,display=0;
        for(let i=0;i<rows.length;i++){
            const row=rows[i],last=i===rows.length-1,tail=last?base:0;
            row.y=display;
            const size=Math.max(tail,row.first);
            const height=(f.ascent*(i===0?row.first:size)-f.descent*(last?size:row.em))*scale;
            row.baseline=display+Math.max(row.em,tail)*(f.ascent-f.descent)*scale;
            display=row.baseline+gap;
            y+=height;
            if(!last)y+=gap;
        }
        return y;
    }
    function screenSize(s,w,h){return v2(s.fixedWidth||Math.ceil(w+pad(s)),s.fixedHeight||Math.ceil(h+pad(s,true)))}
    // TextCore's preferred extents advance to the next hundredth. Retain
    // fractional sizes here. GUILayout rounds on its distribution axis.
    const preferred=n=>n>0?Math.fround((Math.trunc(Math.fround(n*100))+1)/100):0;
    function dimensions(s,c,width=Infinity,includeText=s.imagePosition!==2){
        const texture=image(c),show=texture&&s.imagePosition!==3;
        const iw=show?texture.sourceWidth||texture.width||0:0;
        const ih=show?texture.sourceHeight||texture.height||0:0;
        const beside=s.imagePosition===0;
        const f=face(s),raw=text(c);
        let w=0,h=0;
        if(includeText&&(raw||!show)){
            const rows=lines(s,c,width-(beside?iw:0));
            w=rows.reduce((n,r)=>Math.max(n,r.width),0);
            if(f&&raw){
                w=preferred(w);
                h=preferred(metrics(s,f,rows));
            }else h=rows.length*lineHeight(s);
        }
        if(beside){w+=iw;h=Math.max(h,ih)}
        else{w=Math.max(w,iw);h+=ih+(show&&includeText&&raw&&Number.isFinite(width)?1:0)}
        if(!f)return screenSize(s,w,h);
        return v2(s.fixedWidth||Math.fround(w+pad(s)),s.fixedHeight||Math.fround(h+pad(s,true)));
    }
    function size(s,c){return dimensions(s,c)}
    function depends(s){return !s.fixedHeight&&s.wordWrap&&s.imagePosition!==2}
    function widthRange(s,c){
        const texture=image(c),show=texture&&s.imagePosition!==3;
        // The player allows wrapped text to shrink to a 32 point content
        // width. Padding and a side image stay outside that constraint.
        if(s.fixedWidth||show&&s.imagePosition===2){
            const w=size(s,c).x;
            return [w,w];
        }
        const imageWidth=show?texture.sourceWidth||texture.width||0:0;
        const beside=s.imagePosition===0&&show&&text(c);
        const gap=beside?imageWidth+1:0;
        const sum=dimensions(s,{text:text(c)},Infinity,true).x+gap;
        const max=Math.fround(Math.max(imageWidth+pad(s),sum));
        return [s.wordWrap?Math.min(max,pad(s)+Math.max(imageWidth,32+gap)):max,max];
    }
    function distance(row,index){
        const stop=row.stops.find(s=>s.at>=index);
        return stop?stop.x:row.width;
    }
    function cursor(s,rect,c,value,reverse){
        const rows=lines(s,c,rect.width),h=lineHeight(s),f=face(s);
        const block=f?metrics(s,f,rows):rows.length*h;
        const y=rect.y+s.padding.top+s.contentOffset.y+(rect.height-pad(s,true)-block)*Math.floor(s.alignment/3)*.5;
        const from=Math.max(0,Math.min(text(c).length,value));
        let line=reverse?clamp(Math.floor((value.y-y)/h),0,rows.length-1):rows.findIndex(r=>from<=r.end);
        if(line<0)line=rows.length-1;
        const row=rows[line],x=rect.x+s.padding.left+s.contentOffset.x+(rect.width-pad(s)-row.width)*(s.alignment%3)*.5;
        if(reverse){
            for(let i=1;i<row.stops.length;i++)if(value.x-x<(row.stops[i-1].x+row.stops[i].x)/2)return row.stops[i-1].at;
            return row.end;
        }
        return v2(x+distance(row,from),y+(f?row.baseline-h:line*h));
    }
    const tint=(a,b)=>color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a);
    function controlSignal(c,key,args){
        const item=c.immediate;
        if(key==='onClick')item.click=true;
        if(key==='onValueChanged')item.pending=args[0];
    }
    function panel(){
        const doc=S.doc,cam=S.map[doc.camera],pose=cam?S.world(cam):null;
        const origin=pose?.p||v(...(doc.origin||[])),orientation=pose?.q||q(...(doc.rotation||[]));
        const distance=doc.display?(cam?.projection?.near||.3)+.17:Math.max(.01,60/(doc.scale||100));
        const frame=doc.display?S.cameras.screenPlane(cam,distance):null;
        const unit=frame?frame.height/height:Math.min(distance*.5/width,distance*.62/height);
        if(!root||root.dead)root=S.makeNode({generated:true,name:'Immediate controls',ui:{canvas:true},
            spatialCanvas:true,panelProxy:true,overlaySurface:true});
        root.p=frame?.p||add(origin,rotate(orientation,v(0,0,distance)));
        root.s=v(unit,unit,unit);root.q=frame?.q||copy(orientation);
    }
    // Per-player focus, per-script identity. An explicit hint distinguishes
    // custom controls from one another. A repeated hint is legal even when
    // two controls occupy the same rectangle.
    let nextID=1,hot=0,keyboard=0,modal=null,window=null;
    const persistent=new Map(),windowStack=[],windows=new Map();
    function enterScript(row){
        if(!row.ids){row.ids=new Map();row.scopes=[];row.scroll=[]}
        row.seen=new Map();row.live=new Set();row.used=0;row.scrolled=0;
    }
    function identify(hint){
        const label=(window?'w'+window.key+':':'')+hint;
        const count=current.seen.get(label)||0;
        current.seen.set(label,count+1);
        const key=label+':'+count;
        if(!current.ids.has(key))current.ids.set(key,nextID++);
        current.live.add(key);
        return current.ids.get(key);
    }
    function forget(row,all){
        for(const [key,id] of row.ids)if(all||!row.live.has(key)){
            row.ids.delete(key);
            persistent.delete(id);
            if(keyboard===id)keyboard=0;
            if(hot===id)hot=0;
        }
        if(all)row.used=row.scrolled=0;
        while(row.scopes.length>row.used){
            const item=row.scopes.pop();
            if(!item.dead)S.dispose(item);
        }
        row.scroll.length=row.scrolled;
    }
    function utility(name,args){
        const [a,b,c]=args;
        switch(name){
            case 'get_hotControl':return hot;
            case 'set_hotControl':hot=a;return;
            case 'get_keyboardControl':return keyboard;
            case 'set_keyboardControl':keyboard=a;return;
            case 'get_hasModalWindow':return +(modal!=null);
            case 'GetControlID':{
                if(!current)throw S.exception('Request a control ID in OnGUI');
                const hinted=typeof b==='number';
                const hint=hinted?(typeof a==='number'?a:text(a)):0;
                return identify('user:'+String(hint)+':'+(hinted?b:a));
            }
            case 'GetStateObject':case 'QueryStateObject':{
                const entry=persistent.get(b);
                if(entry&&entry.type===a)return entry.value;
                if(name==='QueryStateObject'){
                    if(!entry)throw S.exception('No control state for '+b,'System.Collections.Generic.KeyNotFoundException');
                    return a==='System.Object'||S.matches(entry.value,a)?entry.value:null;
                }
                const value=S.call('System.Activator','CreateInstance',null,[a]);
                persistent.set(b,{type:a,value});
                return value;
            }
            case 'ExitGUI':{
                // A private unwind signal reaches the script boundary even
                // when a handler uses try/finally around its GUI group.
                const exit=new Error('ExitGUI');
                exit.endImmediatePass=true;throw exit;
            }
        }
        return geometry(name,args);
    }
    // GUI coordinates are in top-left pixels. Group origins live in the
    // untransformed space. GUI.matrix survives an EndGroup and is reset
    // only at the next callback.
    const mat=(op,x,...args)=>S.values.call('Matrix4x4',op,x,args);
    const transform=()=>gui.matrix||(gui.matrix=mat('get_identity',null));
    const concat=(a,b)=>mat('op_Multiply',null,a,b);
    const translate=(x,y)=>mat('Translate',null,v(x,y,0));
    const top=()=>stack[stack.length-1];
    function screenPoint(x,y){
        const m=gui.matrix;
        if(!m)return v2(x,y);
        return v2(m.m00*x+m.m01*y+m.m03,m.m10*x+m.m11*y+m.m13);
    }
    function localPoint(x,y){
        const m=gui.matrix,g=top().r;
        if(!m)return v2(x-g.x,y-g.y);
        const det=m.m00*m.m11-m.m01*m.m10;
        if(!det)return v2();
        x-=m.m03;y-=m.m13;
        return v2((x*m.m11-y*m.m01)/det-g.x,(y*m.m00-x*m.m10)/det-g.y);
    }
    function syncPointer(){
        const p=localPoint(event.screen.x,event.screen.y);
        event.mousePosition=p;
    }
    function setMatrix(m){
        gui.matrix=copy(m);syncPointer();
    }
    function geometry(name,[p,b,c]){
        if(!current)throw S.exception('Use GUIUtility.'+name+' in OnGUI');
        if(name==='AlignRectToDevice'){
            // Snap origin and size separately in device pixels. For rotated
            // controls the edge from min to max may have negative components.
            const m=transform(),det=m.m00*m.m11-m.m01*m.m10;
            const pair=(x,y)=>{
                const a=Math.round(m.m00*x+m.m01*y),d=Math.round(m.m10*x+m.m11*y);
                return det?[v2((m.m11*a-m.m01*d)/det,(m.m00*d-m.m10*a)/det),a,d]:[v2(),0,0];
            };
            const [origin]=pair(p.x,p.y),[size,w,h]=pair(p.width,p.height);
            if(b)S.write(b,Math.abs(w));
            if(c)S.write(c,Math.abs(h));
            return rect(origin.x,origin.y,size.x,size.y);
        }
        const g=top().r;
        if(name==='GUIToScreenPoint'||name==='GUIToScreenRect'){
            // Unity transforms the local point before adding the current clip.
            const a=screenPoint(p.x,p.y);
            a.x+=g.x;a.y+=g.y;
            return name.endsWith('Rect')?rect(a.x,a.y,p.width,p.height):a;
        }
        if(name==='ScreenToGUIPoint'||name==='ScreenToGUIRect'){
            const a=localPoint(p.x,p.y);
            return name.endsWith('Rect')?rect(a.x,a.y,p.width,p.height):a;
        }
        if(name==='RotateAroundPivot'||name==='ScaleAroundPivot'){
            const old=transform(),scale=name==='ScaleAroundPivot';
            const a=scale?screenPoint(b.x,b.y):copy(b);
            a.x+=g.x;a.y+=g.y;
            const half=scale?0:p*Math.PI/360;
            const step=name==='ScaleAroundPivot'?mat('Scale',null,v(p.x,p.y,1)):
                mat('Rotate',null,q(0,0,Math.sin(half),Math.cos(half)));
            setMatrix(concat(concat(translate(a.x,a.y),step),concat(translate(-a.x,-a.y),old)));
            return;
        }
        throw Error('Unknown GUIUtility.'+name);
    }
    // Convert the transformed rectangle to the local frame of its clip.
    // Rotation about Z changes sign going from pixel space to the canvas.
    function position(n,r,frame){
        const m=gui.matrix;
        const p=screenPoint(r.x+r.width*.5,r.y+r.height*.5);
        const basis={x:p.x,y:p.y,a:m?.m00??1,b:m?.m01??0,c:m?.m10??0,d:m?.m11??1};
        const t=frame||{x:width*.5,y:height*.5,a:1,b:0,c:0,d:1};
        const det=t.a*t.d-t.b*t.c;
        const inv=det?1/det:0;
        const dx=p.x-t.x,dy=p.y-t.y;
        n.p=v((t.d*dx-t.b*dy)*inv,(t.c*dx-t.a*dy)*inv,0);
        const a=(t.d*basis.a-t.b*basis.c)*inv,b=(t.d*basis.b-t.b*basis.d)*inv;
        const c=(t.a*basis.c-t.c*basis.a)*inv,d=(t.a*basis.d-t.c*basis.b)*inv;
        const length=Math.hypot(a,c),sy=length?(a*d-b*c)/length:0;
        const angle=Math.atan2(-c,a)*.5;
        n.q=q(0,0,Math.sin(angle),Math.cos(angle));
        n.s=v(length,sy,1);
        if(!(length&&sy))n.visible=false;
        return basis;
    }
    function offset(r){
        const g=top().r;
        return rect(g.x+r.x,g.y+r.y,r.width,r.height);
    }
    function openClip(r,kind,scroll=v2(),reset=false){
        const parent=top(),box=offset(r),w=Math.max(0,box.width),h=Math.max(0,box.height);
        const host=parent.view||root;
        let node,basis;
        if(!planning&&S.ui.clipping){
            const at=current.used++;
            node=current.scopes[at];
            if(!node||node.dead||node.parent!==host.id){
                if(node&&!node.dead)S.dispose(node);
                node=current.scopes[at]=S.makeNode({generated:true,parent:host.id,name:'IMGUI '+kind,
                    rect:[0,0,1,1],ui:{toolkit:true,ray:false,mask:{rectOnly:true}}});
                S.ui.hydrate(node);
            }
            place(node,0,0,w,h,host.order||0);
            basis=position(node,box,parent.basis);
        }
        if(reset)scroll=v2();
        const x=box.x,y=box.y;
        begin(rect(x+scroll.x,y+scroll.y,w,h),false,true);
        const entry=top();
        entry.kind=kind;entry.view=node;entry.basis=basis;
        syncPointer();
        return entry;
    }
    function closeClip(kind){
        if(stack.length<2||top().kind!==kind)throw S.exception('Unmatched GUI.End'+kind);
        const entry=stack.pop();syncPointer();
        return entry;
    }
    // Each axis has a range, a stretch weight and two margins. Width must
    // be final before text and aspect boxes can request their height.
    let planning=false;
    const blank=()=>rect(0,0,1,1);
    const before=['left','top'],after=['right','bottom'];
    const lengths=['width','height'],origins=['x','y'];
    function entry(kind,s,opts,w=0,h=0,maxW=w,maxH=h){
        const e={kind,s,min:[w,h],max:[maxW,maxH],margin:{...s.margin},explicit:[false,false],
            stretch:[+(!s.fixedWidth&&!!s.stretchWidth),+(!s.fixedHeight&&!!s.stretchHeight)]};
        for(const t of opts||[]){
            if(!t)continue;
            const a=t.name.endsWith('Height')?1:0,n=t.value;
            switch(t.name){
                case 'Width':case 'Height':
                    e.min[a]=e.max[a]=n;e.stretch[a]=0;e.explicit[a]=true;break;
                case 'MinWidth':case 'MinHeight':
                    e.min[a]=n;e.max[a]=Math.max(e.max[a],n);e.explicit[a]=true;break;
                case 'MaxWidth':case 'MaxHeight':
                    e.max[a]=n;e.min[a]=Math.min(e.min[a],n);e.stretch[a]=0;e.explicit[a]=true;break;
                case 'ExpandWidth':case 'ExpandHeight':e.stretch[a]=+!!n;break;
            }
        }
        for(let a=0;a<2;a++)if(e.max[a])e.max[a]=Math.max(e.max[a],e.min[a]);
        return e;
    }
    function addEntry(e,independent=false){
        const group=top().layout;
        if(planning){
            if(independent)e.detached=true;
            group.children.push(e);
            return e;
        }
        const prior=group.children?.[top().cursor++];
        // A user can remove or insert controls during a mouse event.
        // Do not apply a different control's pending selection in that pass.
        if(prior&&prior.kind===e.kind)return prior;
        return {...e,r:blank(),children:[]};
    }
    function natural(e,a){
        if(!a)e.r=e.detached?copy(e.frame):rect();
        if(a&&e.aspect)e.min[1]=e.max[1]=e.r.width/e.aspect;
        if(a&&e.wrap){
            const measured=dimensions(e.s,e.content,e.r.width).y;
            if(!e.min[1])e.min[1]=measured;
            if(!e.max[1])e.max[1]=measured;
        }
        if(!e.children)return;
        const along=a?!e.horizontal:e.horizontal;
        const lead=before[a],trail=after[a];
        let low=0,high=0,count=0,lo=0,hi=0,first=true;
        for(const i of e.children){
            natural(i,a);
            if(i.detached)continue;
            const l=i.margin[lead],r=i.margin[trail];
            if(along){
                // Space entries take up room without splitting a pair of
                // collapsing margins or contributing their own margins.
                i.gap=0;
                if(!i.spacer){
                    i.gap=first?0:Math.max(hi,l);
                    if(first)lo=l;
                    hi=r;first=false;
                }
                low+=i.min[a]+i.gap;high+=i.max[a]+i.gap;
            }else{
                if(i.spacer)continue;
                lo=first?l:Math.min(lo,l);hi=first?r:Math.min(hi,r);first=false;
                const margin=a?0:l+r;
                low=Math.max(low,i.min[a]+margin);high=Math.max(high,i.max[a]+margin);
            }
            count+=i.stretch[a];
        }
        if(!along&&!a){low-=lo+hi;high-=lo+hi}
        const padding=e.s.padding;
        if(e.s===none&&!e.explicit[1-a]){
            // Plain groups pass edge margins to their parent. A dimension
            // constraint on the cross axis contains those margins instead.
            e.margin[lead]=lo;e.margin[trail]=hi;
        }else{
            lo=Math.max(lo,padding[lead]);hi=Math.max(hi,padding[trail]);
        }
        const contain=e.s!==none||e.explicit[1-a],edges=contain?lo+hi:0;
        e.flow={along,low,high,count};
        e.min[a]=Math.max(e.min[a],low+edges);
        if(!e.max[a]){
            e.max[a]=high+edges;
            e.stretch[a]+=count+ +(a?!!e.s.stretchHeight:!!e.s.stretchWidth);
        }else e.stretch[a]=0;
        e.max[a]=Math.max(e.max[a],e.min[a]);
        const fixed=a?e.s.fixedHeight:e.s.fixedWidth;
        if(fixed){e.min[a]=e.max[a]=fixed;e.stretch[a]=0}
    }
    function assignFlow(e,a){
        if(!e.children)return;
        const {along,low,high,count}=e.flow;
        const lead=before[a],trail=after[a],pos=origins[a],size=lengths[a];
        const framed=e.s!==none,pad=e.s.padding;
        const items=e.children.filter(i=>!i.detached);
        let cursor=e.independent?0:e.r[pos];
        if(e.scroll){
            e.r[size]=Math.max(e.viewport?.r[size]||e.r[size],e.min[a]);
            e.scroll[size]=e.r[size];
        }
        let space=e.r[size];
        if(along&&framed){
            const start=Math.max(pad[lead],items[0]?.margin[lead]||0);
            const end=Math.max(pad[trail],items[items.length-1]?.margin[trail]||0);
            cursor+=start;space-=start+end;
        }
        const t=low===high?0:clamp((space-low)/(high-low),0,1);
        const unit=count?Math.max(0,space-high)/count:0;
        for(const i of items){
            if(along){
                const length=i.min[a]+(i.max[a]-i.min[a])*t+i.stretch[a]*unit;
                cursor+=i.gap;
                // The player rounds origins and sizes independently. Keep
                // fractional remainders for the following control.
                i.r[pos]=M.round(cursor);i.r[size]=M.round(length);
                cursor+=length;
            }else{
                const start=framed?Math.max(pad[lead],i.margin[lead]):i.margin[lead]-e.margin[lead];
                const end=framed?Math.max(pad[trail],i.margin[trail]):i.margin[trail]-e.margin[trail];
                const length=space-start-end;
                i.r[pos]=cursor+start;
                i.r[size]=i.stretch[a]?length:clamp(length,i.min[a],i.max[a]);
            }
        }
        for(const i of e.children)assignFlow(i,a);
    }
    function arrange(e){
        for(let a=0;a<2;a++){
            natural(e,a);
            e.r[lengths[a]]=Math.min(a?height:width,e.max[a]);
            assignFlow(e,a);
        }
    }
    function begin(r,horizontal=false,group=false,layout=null){
        const parent=stack[stack.length-1];
        stack.push({r,horizontal,group,layout:layout||parent?.layout,cursor:0,
            view:parent?.view,basis:parent?.basis});
    }
    function region(kind,r,s=none){
        const e=entry(kind,s,[],r.width,r.height);
        e.children=[];e.frame=rect(0,0,r.width,r.height);e.independent=true;
        return addEntry(e,true);
    }
    function take(e){
        const item=addEntry(e);
        last=planning?blank():item.r;
        return copy(last);
    }
    function reserve(name,args){
        if(name==='GetLastRect')return planning?blank():copy(last||rect());
        if(!current)throw S.exception('Reserve layout space in OnGUI');
        const s=args.find(x=>x?.$type==='GUIStyle')||none;
        const [a,b,c,d]=args,opts=optionsFor(args);
        if(name==='GetAspectRect'){
            const e=entry(name,s,opts);
            if(a>0)e.aspect=a;
            return take(e);
        }
        if(name!=='GetRect')throw Error('Unknown GUILayoutUtility.'+name);
        if(typeof a!=='number')return measure(name,a,s,opts);
        return take(typeof d==='number'?entry(name,s,opts,a,c,b,d):entry(name,s,opts,a,b));
    }
    function optionsFor(args){
        const end=args[args.length-1];
        return Array.isArray(end)?end:[];
    }
    function measure(name,content,s,options){
        if(name==='ScrollView'){
            const item=entry(name,s,options,32,32);
            if(!item.explicit[1])item.stretch[1]=1;
            return take(item);
        }
        if(name.startsWith('Vertical'))content='\n\n\n\n';
        if(name.startsWith('Horizontal'))content='mmmm';
        if(depends(s)){
            const e=entry(name,s,options),[low,high]=widthRange(s,content);
            e.wrap=true;e.content=content;
            if(!e.min[0])e.min[0]=Math.ceil(low);
            if(!e.max[0])e.max[0]=Math.ceil(high);
            return take(e);
        }
        const hint=size(s,content);
        return take(entry(name,s,options,Math.ceil(hint.x),Math.ceil(hint.y)));
    }
    function automatic(name,args,options){
        const parent=top();
        switch(name){
            case 'Space':case 'FlexibleSpace':{
                const flex=name==='FlexibleSpace',n=flex?0:args[0];
                const e=entry(name,none,[],parent.horizontal?n:0,parent.horizontal?0:n);
                e.spacer=true;e.stretch=[0,0];
                if(flex)e.stretch[parent.horizontal?0:1]=10000;
                take(e);return true;
            }
            case 'BeginHorizontal':case 'BeginVertical':{
                const horizontal=name==='BeginHorizontal';
                const s=args.find(x=>x?.$type==='GUIStyle')||none;
                const e=entry(name,s,options);
                e.horizontal=horizontal;e.children=[];
                const item=addEntry(e);
                if(s!==none&&!planning)render('Box',offset(item.r),s,args[0]===s?'':args[0]);
                begin(parent.r,horizontal,false,item);
                top().kind=name.slice(5);
                return true;
            }
            case 'BeginGroup':case 'BeginArea':{
                const r=args[0],tag=name.slice(5),a=args[1];
                const s=args.find(x=>x?.$type==='GUIStyle');
                if(a!=null&&a!==s||s&&s!==none)render(s?'Box':'Label',offset(r),s||skin.label,a===s?'':a);
                const layout=region(tag,r,s);
                openClip(r,tag).layout=layout;
                return true;
            }
            case 'BeginClip':{
                const r=args[0],layout=region('Clip',r);
                openClip(r,'Clip',args[1],args[3]).layout=layout;return true;
            }
            case 'EndHorizontal':case 'EndVertical':case 'EndGroup':case 'EndArea':case 'EndClip':{
                const scope=closeClip(name.slice(3));
                if(!planning&&(name==='EndHorizontal'||name==='EndVertical'))last=scope.layout.r;
                return true;
            }
        }
        return false;
    }
    function bar(r,vertical,style,value,page,start,end,thumbStyle=null,id=0){
        const span=Math.abs(end-start);
        const size=clamp(page,0,span);
        const last=end-(end<start?-size:size);
        const name=vertical?'VerticalSlider':'HorizontalSlider';
        const next=render(name,r,style,null,value,start,last,false,null,{fraction:span?size/span:1,thumbStyle,id});
        if(next!==value)gui.changed=1;
        return next;
    }
    function scrolling(scope,area,delta){
        const view=scope.viewRect,span=scope.visible,pos=scope.next||scope.value;
        function move(a,length,lo,breadth){
            const pad=Math.max(0,(length-breadth)*.5);
            const first=a+pad,last=a+length-pad;
            return last>lo+breadth?last-lo-breadth:Math.min(0,first-lo);
        }
        let dx=move(area.x,area.width,view.x+pos.x,span.x),dy=move(area.y,area.height,view.y+pos.y,span.y);
        dx=clamp(pos.x+dx,view.x,view.x+scope.max.x)-pos.x;
        dy=clamp(pos.y+dy,view.y,view.y+scope.max.y)-pos.y;
        const length=Math.hypot(dx,dy);
        if(length<.01)return 0;
        if(delta>0){
            const t=Math.min(1,delta/length);
            scope.next=v2(pos.x+dx*t,pos.y+dy*t);
        }
        return 1;
    }
    function showScroll(auto,args){
        const options=optionsFor(args),at=current.scrolled++;
        const prior=current.scroll[at];
        const record=prior&&prior.auto===auto?prior:(current.scroll[at]={});
        const input=auto?args[0]:args[1];
        const styles=args.filter(x=>x?.$type==='GUIStyle');
        const [horizontal,vertical]=styles.length>1?styles:[skin.horizontalScrollbar,skin.verticalScrollbar];
        const [alwaysX,alwaysY]=args.slice(auto?1:3);
        const fixedX=typeof alwaysX==='number'||typeof alwaysX==='boolean';
        const r=auto?measure('ScrollView','',styles.length===1?styles[0]:skin.scrollView,options):args[0];
        last=copy(r);
        const box=offset(r),view=auto?rect(0,0,record.width||0,record.height||0):args[2];
        const gx=planning||horizontal===none?0:horizontal.fixedHeight||16;
        const gy=planning||vertical===none?0:vertical.fixedWidth||16;
        let needX=fixedX&&alwaysX||view.width>r.width;
        const needY=fixedX&&alwaysY||view.height>r.height-(needX?gx:0);
        needX=needX||view.width>r.width-(needY?gy:0);
        const w=Math.max(0,r.width-(needY?gy:0)),h=Math.max(0,r.height-(needX?gx:0));
        const viewport=auto&&planning?top().layout.children[top().layout.children.length-1]:null;
        const layout=region('ScrollView',rect(0,0,w,h));
        if(viewport){layout.scroll=record;layout.viewport=viewport}
        const max=v2(Math.max(0,view.width-w),Math.max(0,view.height-h));
        const raw=record.next||input;
        let x=horizontal===none?raw.x:clamp(raw.x,0,max.x);
        let y=vertical===none?raw.y:clamp(raw.y,0,max.y);
        if(needX&&gx>0)x=bar(rect(box.x,box.y+h,w,gx),false,horizontal,x,w,0,view.width);
        if(needY&&gy>0)y=bar(rect(box.x+w,box.y,gy,h),true,vertical,y,h,0,view.height);
        record.next=null;
        record.value=v2(x,y);record.max=max;record.visible=v2(w,h);record.viewRect=view;
        record.bounds=r;record.auto=auto;
        const entry=openClip(rect(r.x,r.y,w,h),'ScrollView',v2(-Math.round(x+view.x),-Math.round(y+view.y)));
        entry.layout=layout;entry.scroller=record;
        if(auto)entry.r.width=Math.max(w,view.width);
        return copy(record.value);
    }
    function endScroll(handle){
        const entry=closeClip('ScrollView'),sc=entry.scroller;
        if(handle&&event.type===6&&inside(sc.bounds,event.mousePosition)){
            const pos=sc.next||sc.value;
            sc.next=v2(clamp(pos.x+event.delta.x*20,0,sc.max.x),clamp(pos.y+event.delta.y*20,0,sc.max.y));
            event.type=12;
        }
    }
    function inside(r,p){
        return p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
    }
    function scrollAction(name,args){
        for(let i=stack.length-1;i>=0;i--)if(stack[i].scroller){
            const ok=scrolling(stack[i].scroller,args[0],name==='ScrollTowards'?args[1]:Infinity);
            return name==='ScrollTowards'?ok:undefined;
        }
        return name==='ScrollTowards'?0:undefined;
    }
    let focusedWindow=null;
    function orderWindow(id,front){
        const i=windowStack.indexOf(id);
        if(i>=0)windowStack.splice(i,1);
        if(front)windowStack.push(id);
        else windowStack.unshift(id);
    }
    function moveWindow(r){
        if(!window||planning||!gui.enabled||modal!=null&&window.key!==modal)return;
        const p=event.mousePosition;
        if(event.type===0&&(!r||inside(r,p))&&!hot){
            window.drag={x:p.x,y:p.y};hot=window.id;
            orderWindow(window.key,true);
            event.type=12;
        }else if(window.drag&&hot===window.id){
            if(event.type===3){
                window.rect.x+=p.x-window.drag.x;
                window.rect.y+=p.y-window.drag.y;
                gui.changed=1;event.type=12;
            }else if(event.type===1){
                window.drag=null;hot=0;event.type=12;
            }
        }
    }
    function showWindow(name,args,auto){
        const [key,bounds,fn,content]=args,prior=window;
        const style=args.find(x=>x?.$type==='GUIStyle')||skin.window;
        const r=copy(bounds),id=identify('window:'+key);
        let item=windows.get(key);
        if(!item){
            windows.set(key,item={key,id});
            orderWindow(key,true);
        }
        item.stamp=S.time.frameCount;item.rect=r;
        if(name==='ModalWindow'){modal=key;orderWindow(key,true)}
        const layout=region(name,r,auto?style:none);
        const options=optionsFor(args);
        if(!planning){
            for(const opt of options)switch(opt.name){
                case 'Width':r.width=opt.value;break;
                case 'Height':r.height=opt.value;break;
                case 'MinWidth':r.width=Math.max(r.width,opt.value);break;
                case 'MinHeight':r.height=Math.max(r.height,opt.value);break;
                case 'MaxWidth':r.width=Math.min(r.width,opt.value);break;
                case 'MaxHeight':r.height=Math.min(r.height,opt.value);break;
            }
            if(auto&&!layout.children.length){
                r.width=style.padding.left+style.padding.right;
                r.height=style.padding.top+style.padding.bottom;
            }
            if(event.type===0&&inside(r,event.mousePosition)&&(modal==null||modal===key)){
                focusedWindow=key;orderWindow(key,true);
            }
        }
        window=item;
        const prev=stack.length,old=last;
        try{
            render('Box',offset(r),style,'',undefined,undefined,undefined,focusedWindow===key);
            const frame=openClip(r,name);
            frame.layout=layout;
            const title=rect(0,0,r.width,Math.min(24,r.height));
            render('Label',offset(title),skin.label,content);
            S.broadcast(fn,[key]);
        }finally{
            stack.length=prev;syncPointer();window=prior;last=old;
        }
        return copy(r);
    }
    function finishWindows(stamp){
        for(const [key,item] of windows)if(item.stamp!==stamp){
            windows.delete(key);windowStack.splice(windowStack.indexOf(key),1);
            if(modal===key)modal=null;
            if(focusedWindow===key)focusedWindow=null;
            if(hot===item.id)hot=0;
        }
        for(const row of rows.values())for(const item of row.pool){
            const n=item.node;
            if(n.dead)continue;
            let order=item.base;
            if(item.window!=null){
                const rank=modal===item.window?windowStack.length:windowStack.indexOf(item.window);
                order=14500000+Math.max(0,rank)*8192+item.sequence*3;
            }
            n.order=n.ui.order=order;
            if(item.thumb)item.thumb.order=item.thumb.ui.order=order+1;
            if(n.control)n.control.interactable=item.enabled&&(modal==null||modal===item.window);
        }
    }
    function paint(r,tint){
        if(r.width<=0||r.height<=0)return;
        render('DrawTexture',offset(r),none,null);
        current.pool[current.index-1].node.parts[0].color=tint;
    }
    function drawStyle(style,name,args){
        if(!current)throw S.exception('Use GUIStyle.'+name+' inside OnGUI');
        if(planning||event.type!==7)return;
        const [r,content,id,start,end]=args;
        if(name==='Draw'){
            const plain=args.length===5&&(typeof content==='number'||typeof content==='boolean');
            const explicit=plain||args.length===6;
            const [hover,held,on,focused]=explicit?args.slice(-4):[
                args.length===5?end:inside(r,event.mousePosition),hot===id,start,keyboard===id];
            let key=held?'active':hover?'hover':focused?'focused':'normal';
            if(on)key='on'+key[0].toUpperCase()+key.slice(1);
            return render('Label',offset(r),style,plain?'':content,undefined,undefined,undefined,on,null,{state:style[key]});
        }
        if(name==='DrawWithTextSelection'){
            const a=Math.min(start,end),b=Math.max(start,end);
            if(a!==b){
                for(const row of lines(style,content,r.width)){
                    const first=Math.max(row.start,a),last=Math.min(row.end,b);
                    if(first>=last)continue;
                    const p=cursor(style,r,content,first,false);
                    paint(rect(p.x,p.y,distance(row,last)-distance(row,first),lineHeight(style)),skin.settings.selectionColor);
                }
            }
            render('Label',offset(r),style,content);
        }
        if(keyboard===id){
            const caret=cursor(style,r,content,end??start,false);
            paint(rect(caret.x,caret.y,1,lineHeight(style)),skin.settings.cursorColor);
        }
    }
    // The compiler can emit either the concrete scope's Dispose or
    // IDisposable.Dispose through a finally block. Close the exact frame once.
    function scope(type,name,x,args){
        if(name==='.ctor'){
            const [api,suffix]=type.split('+'),kind=suffix.slice(0,-5);
            const position=call(api,'Begin'+kind,null,args);
            return {$type:type,$guiScope:true,api,kind,entry:top(),scrollPosition:position,
                handleScrollWheel:1};
        }
        if(name==='Dispose'){
            if(!x.entry)return;
            if(top()!==x.entry)throw S.exception('Close GUI scopes in reverse order');
            call(x.api,'End'+x.kind,null,x.kind==='ScrollView'?[x.handleScrollWheel]:[]);
            x.entry=null;
            return;
        }
        if(name==='set_handleScrollWheel'){x.handleScrollWheel=+!!args[0];return}
        if(name==='get_handleScrollWheel')return x.handleScrollWheel;
        if(name==='get_scrollPosition')return copy(x.scrollPosition);
        throw Error('Immediate GUI scope '+type+'.'+name);
    }
    function edges(value){
        if(typeof value==='number')return Array(4).fill(Math.max(0,value));
        return [value.x,value.y,value.z,value.w].map(n=>Math.max(0,n||0));
    }
    function textureGeometry(item,w,h,uv,widths,radii){
        const n=item.node,part=n.parts[0];
        const [left,top,right,bottom]=edges(widths);
        const border=left+top+right+bottom>0;
        const corners=edges(radii).map(r=>Math.min(w*.5,h*.5,r));
        const stamp=[w,h,...uv,...corners,top,right,bottom,left];
        if(item.shape&&stamp.every((v,i)=>item.shape[i]===v))return;
        const {outer,inner,which}=S.ui.outline(w,h,[top,right,bottom,left],corners);
        const mesh={stride:8,vertices:[],indices:[]};
        const vertex=([px,py])=>{
            mesh.vertices.push(px-w*.5,h*.5-py,0,0,0,1,uv[2]+uv[0]*px/w,uv[3]+uv[1]*(1-py/h));
        };
        for(const p of outer)vertex(p);
        const center=outer.length;
        if(border)for(const p of inner)vertex(p);
        else vertex([w*.5,h*.5]);
        const sides=[top,right,bottom,left];
        for(let i=0;i<center;i++){
            const j=(i+1)%center;
            if(!border)S.ui.triangle(mesh,center,i,j);
            else if(sides[which[i]]>0){
                S.ui.triangle(mesh,i,j,center+j);
                S.ui.triangle(mesh,i,center+j,center+i);
            }
        }
        n.ui.painted=true;item.shape=stamp;part.picture=mesh;
    }
    function drawImage(name,r,style,data){
        if(planning||!data[0])return;
        const coords=name==='DrawTextureWithTexCoords';
        const [image,mode=0,blend=true,aspect=0,tone=gui.color,widths=0,radii=0]=data;
        let uv=coords?mode:null;
        if(!coords&&r.width>0&&r.height>0&&mode!==0){
            const source=aspect||((image.sourceWidth||image.width||1)/(image.sourceHeight||image.height||1));
            const factor=source/(r.width/r.height);
            if(factor>0&&mode===1){
                const u=Math.min(1,1/factor),v=Math.min(1,factor);
                uv=rect((1-u)*.5,(1-v)*.5,u,v);
            }else if(factor>0&&mode===2){
                const w=r.width*Math.min(1,factor),h=r.height*Math.min(1,1/factor);
                r=rect(r.x+(r.width-w)*.5,r.y+(r.height-h)*.5,w,h);
            }
        }
        render(name,r,style,image,undefined,undefined,undefined,false,uv,{texture:true});
        const item=current.pool[current.index-1],part=item.node.parts[0];
        part.transparent=!!blend;
        part.color=copy(tone);
        if((widths||radii)&&r.width>0&&r.height>0)
            textureGeometry(item,r.width,r.height,part.uv||[1,1,0,0],widths,radii);
        else resetPicture(item);
    }
    function resetPicture(item){
        if(!item.shape)return;
        item.shape=null;item.node.ui.painted=false;item.node.parts[0].picture=null;
    }
    function graphic(parent,name,control,style,label,order){
        const n=S.makeNode({generated:true,parent:parent.id,name,kind:'UI.Image',rect:[-.5,-.5,1,1],order,
            parts:[{...quad,color:white,transparent:true,overlay:true}],
            label:label?{text:'',color:white,size:style.fontSize||16}:null,
            ui:{ray:!!control,control,toolkit:true,alignment:style.alignment,base:[-.5,-.5,1,1]}});
        if(control){
            control.target=n.id;
            if(control.edit)control.edit.label=n.id;
        }
        S.ui.hydrate(n);return n;
    }
    function place(n,x,y,w,h,order){
        n.p=v(x,y,0);
        n.order=order;n.ui.order=order;
        n.rect=[-w*.5,-h*.5,w,h];
        n.ui.size=v2(w,h);n.visible=w>0&&h>0;
    }
    function dispose(item){
        if(!item.node.dead)S.dispose(item.node);
    }
    function render(name,r,style,content,value,low,high,active=false,coords=null,settings={}){
        if(planning)return value;
        const slider=name==='HorizontalSlider'||name==='VerticalSlider',vertical=name==='VerticalSlider';
        const toggle=name==='Toggle',press=name==='Button'||name==='RepeatButton';
        const edit=name==='TextField'||name==='TextArea'||name==='PasswordField';
        const plain=name==='Label'||name.startsWith('DrawTexture');
        const label=!slider&&!name.startsWith('DrawTexture');
        const host=top().view||root;
        const id=current.index++,key=gui.next||String(id);gui.next='';
        const controlID=settings.id||identify('item:'+name+':'+key);
        if(id>=2048)throw S.exception('Too many immediate controls per behaviour');
        const order=12000000-Math.round(clamp(gui.depth,-500,500))*4096+(ordinal++)*3;
        let item=current.pool[id];
        if(!item||item.node.dead||item.node.parent!==host.id||item.key!==key||item.name!==name){
            if(item)dispose(item);
            const config=!(press||slider||toggle||edit)?null:{type:slider?'UI.Slider':toggle?'UI.Toggle':edit?'UI.InputField':'UI.Button',
                colors:tints,fade:.085,value,min:0,max:1,direction:0};
            if(edit)config.edit={text:value||'',limit:low||0,validation:'None',selectAll:true,
                mask:name==='PasswordField'?String.fromCharCode(settings.mask):''};
            const node=graphic(host,name,config,style,label,order);
            item=current.pool[id]={name,key,node};
            if(node.control)node.control.immediate=item;
            if(slider)item.thumb=graphic(node,'Thumb',null,style,false,order+1);
        }
        const n=item.node,c=n.control;
        const w=Math.max(0,r.width),h=Math.max(0,r.height);
        place(n,0,0,w,h,order);
        position(n,r,top().basis);
        item.window=window?.key??null;
        item.base=order;item.sequence=id;item.enabled=!!gui.enabled;
        const enabled=item.enabled&&(modal==null||item.window===modal);
        let result=value;
        if(c){
            c.interactable=enabled;
            if(!enabled){item.click=false;item.pending=undefined}
            if(hot===controlID&&!S.ui.slots.some(p=>p.capture===c))hot=0;
            if(enabled&&S.ui.slots.some(p=>p.capture===c))hot=controlID;
            if(gui.focus===key||item.click)keyboard=controlID;
            if(press){
                result=+(!!item.click||enabled&&name==='RepeatButton'&&event.type===7&&S.ui.slots.some(p=>p.capture===c&&p.hover===c));
                item.click=false;
            }else if(item.pending!==undefined){
                result=item.pending;item.pending=undefined;
            }
            if(!press&&result!==value)gui.changed=1;
            if(toggle){active=!!result;c.value=+active}
            if(edit){
                c.edit.limit=low||0;
                if(name==='PasswordField'){
                    c.edit.asteriskChar=settings.mask;
                    c.edit.mask=String.fromCharCode(settings.mask);
                }
                if(c.value!==result)S.ui.call(c.$type,'SetTextWithoutNotify',c,[result??'']);
                if(gui.focus===key)S.ui.call(c.$type,'ActivateInputField',c,[]);
                if(S.ui.call(c.$type,'get_isFocused',c,[])){focus=key;keyboard=controlID}
                if(keyboard===controlID)focus=key;
            }
            const hover=S.ui.slots.some(p=>p.hover===c);
            if(hover&&content?.tooltip)gui.tooltip=content.tooltip;
            if(slider){
                c.min=Math.min(low,high);c.max=Math.max(low,high);
                c.direction=vertical?(low>high?2:3):(low>high?1:0);
                c.value=result=clamp(result,c.min,c.max);
                const t=low===high?0:(result-low)/(high-low);
                const length=vertical?h:w;
                const size=Math.min(length,Math.max(8,(settings.fraction||0)*length,
                    vertical?settings.thumbStyle?.fixedHeight||0:settings.thumbStyle?.fixedWidth||0,Math.min(24,vertical?w:h)));
                const x=vertical?0:(t-.5)*Math.max(0,w-size);
                const y=vertical?(.5-t)*Math.max(0,h-size):0;
                place(item.thumb,x,y,vertical?w:size,vertical?size:h,order+1);
                const image=settings.thumbStyle?.normal?.background;
                item.thumb.parts[0].texture=image?.id||null;
                item.thumb.parts[0].color=tint(gui.color,image?color():color(.97,.98,.46,1));
            }
        }
        const state=settings.state||visualState(style,c,active,!!c&&focus===key),part=n.parts[0];
        if(!settings.texture&&name.startsWith('DrawTexture')){resetPicture(item);part.transparent=true}
        const source=image(content)||state.background||style.normal.background;
        part.texture=source?.id||null;
        if(coords){
            const old=part.uv;
            if(!old||old[0]!==coords.width||old[1]!==coords.height||old[2]!==coords.x||old[3]!==coords.y)
                part.uv=[coords.width,coords.height,coords.x,coords.y];
        }else part.uv=null;
        const base=source?color():plain?color(0,0,0,0):active?color(.08,.53,.43,1):
            slider?color(.17,.31,.38,.93):name==='Box'?color(.05,.09,.14,.8):color(.13,.22,.31,.96);
        part.color=tint(tint(gui.color,gui.backgroundColor),base);
        if(n.label){
            const length=Math.max(1,(edit?String(result??''):text(content)).length);
            n.label.size=profile?pixels(style):style.fontSize||Math.max(8,Math.min(34,h*.55,(w-12)/(.55*length)));
            n.ui.alignment=style.alignment;
            n.label.richText=!!style.richText;
            n.label.color=tint(tint(gui.color,gui.contentColor),state.textColor);
            if(!edit)n.label.text=(toggle&&style.name!=='button'?(active?'✓  ':'○  '):'')+text(content);
        }
        return result;
    }
    function draw(type,name,args){
        const auto=type==='GUILayout',end=args[args.length-1];
        const options=auto&&Array.isArray(end)?end:[];
        if(automatic(name,args,options))return;
        const data=auto?args:args.slice(1),[a,b,c]=data;
        const style=args.find(x=>x?.$type==='GUIStyle')||skin[name[0].toLowerCase()+name.slice(1)]||skin.button;
        let r=auto?measure(name,name==='Toggle'?b:a,style,options):args[0];
        last=copy(r);
        const group=stack[stack.length-1].r;
        r=rect(r.x+group.x,r.y+group.y,r.width,r.height);
        switch(name){
            case 'Label':case 'Box':return render(name,r,style,a);
            case 'Button':case 'RepeatButton':return render(name,r,style,a,0);
            case 'Toggle':return render(name,r,style,b,+!!a);
            case 'HorizontalSlider':case 'VerticalSlider':return render(name,r,style,null,a,b,c);
            case 'PasswordField':return render(name,r,style,null,a,typeof c==='number'?c:0,null,false,null,{mask:b});
            case 'VerticalScrollbar':case 'HorizontalScrollbar':
                return bar(r,name==='VerticalScrollbar',style,a,b,c,data[3]);
            case 'Slider':return bar(r,!data[6],style,a,b,c,data[3],data[5],data[7]);
            case 'TextArea':case 'TextField':return render(name,r,style,null,a,typeof b==='number'?b:0);
            case 'DrawTextureWithTexCoords':case 'DrawTexture':return drawImage(name,r,style,data);
            case 'Toolbar':case 'SelectionGrid':{
                const columns=Math.max(1,name==='Toolbar'?b.length:c);
                const w=r.width/columns,h=r.height/Math.max(1,Math.ceil(b.length/columns));
                let selected=a;
                for(let i=0;i<b.length;i++){
                    const cell=rect(r.x+w*(i%columns),r.y+h*Math.floor(i/columns),w-1,h-1);
                    if(render('Button',cell,style,b[i],0,0,0,i===a))selected=i;
                }
                if(a!==selected)gui.changed=1;
                return selected;
            }
        }
        throw Error(type+'.'+name);
    }
    // The event queue belongs to one player loop. A text keyboard edits
    // its full buffer via TouchScreenKeyboard. Only hardware/button events
    // are queued here so a software edit cannot be inserted a second time.
    const pending=[],events=[],modifier={shift:1,control:2,alt:4,command:8,numeric:16,capsLock:32,functionKey:64};
    let activeEvent=null;
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function createEvent(source){
        const e={$type:'Event',type:1003,rawType:1003,mousePosition:v2(),delta:v2(),button:0,
            displayIndex:0,modifiers:0,clickCount:0,character:0,keyCode:0,commandName:'',
            pressure:1,pointerType:0,penStatus:0,tilt:v2(),twist:0};
        if(typeof source==='number')e.displayIndex=source;
        else if(source){
            Object.assign(e,source);
            e.mousePosition=copy(source.mousePosition||v2());
            e.delta=copy(source.delta||v2());e.tilt=copy(source.tilt||v2());
            e.rawType=source.rawType??e.type;
        }
        return e;
    }
    function keyEvent(value){
        const e=createEvent();
        e.type=e.rawType=4;
        let name=String(value??'').toLowerCase();
        for(;name.length;name=name.slice(1)){
            const bit={'#':1,'^':2,'&':4,'%':8}[name[0]];
            if(!bit)break;
            e.modifiers|=bit;
        }
        if(name.length===1){
            e.keyCode=name.charCodeAt(0);
            if(!e.modifiers)e.character=e.keyCode;
        }else{
            const set=S.doc.eventKeys||{};
            if(own(set,name)){
                const [key,unit,bits]=set[name];
                e.keyCode=key;e.character=unit;e.modifiers|=bits;
            }
        }
        return e;
    }
    function post(e){
        if(pending.length>=8192)throw S.exception('Too many input events in a single frame','System.InvalidOperationException');
        pending.push(createEvent(e));
    }
    function beginFrame(){
        activeEvent=null;
        events.length=0;
        if(!S.doc.eventKeys&&!pending.length)return;
        for(const e of pending)events.push(e);
        pending.length=0;
        S.panel?.keyEvents?.((name,down,flags)=>{
            const e=keyEvent(name);
            e.modifiers|=flags;
            if(!down){e.type=e.rawType=5;e.character=0}
            else if(flags&14)e.character=0;
            else if((flags&1)&&e.character>=97&&e.character<=122)e.character-=32;
            events.push(e);
        });
        const input=S.input,mouse=S.screen.mouse,w=S.screen.width;
        const point=v2(input.point.x*w,(1-input.point.y)*Math.round(w/(S.doc.aspect||1.5)));
        if(input.down||input.up||input.held||mouse?.scroll?.x||mouse?.scroll?.y){
            const type=input.down?0:input.up?1:input.held?3:6;
            events.push(createEvent({type,mousePosition:point,delta:type===6?copy(mouse.scroll):v2(point.x-prev.x,point.y-prev.y),
                clickCount:input.down?1:0,pressure:input.held?1:0}));
        }
    }
    function unityEvent(name,x,a,k){
        if(name==='.ctor')return createEvent(a);
        if(name==='get_current')return activeEvent??(current?event:null);
        if(name==='set_current'){activeEvent=a;return}
        if(name==='KeyboardEvent')return keyEvent(a);
        if(name==='GetEventCount')return events.length;
        if(name==='PopEvent'){
            if(!a)throw S.exception('A destination event is required','System.ArgumentNullException');
            if(!events.length)return 0;
            Object.assign(a,events.shift());
            return 1;
        }
        if(!x)throw S.exception('Null event','System.NullReferenceException');
        const key=x.type===4||x.type===5,mouse=x.type>=0&&x.type<=3||x.type===20||x.type===21;
        if(name==='Use'){x.rawType=x.type=12;return}
        if(name==='get_isMouse')return +mouse;
        if(name==='get_isKey')return +key;
        if(name==='get_isScrollWheel')return +(x.type===6);
        if(name==='GetTypeForControl'){
            if(x!==event&&x!==activeEvent)return x.type;
            if(mouse&&hot!==0&&hot!==a)return 11;
            if(key&&keyboard!==a)return 11;
            return x.type;
        }
        if(name==='GetHashCode'){
            const code=key?x.keyCode:mouse?M.floatHash(x.mousePosition.x)^(M.floatHash(x.mousePosition.y)<<2):1;
            return Math.imul(code,37)|(key||mouse?x.modifiers:0);
        }
        if(name==='Equals'){
            if(x===a)return 1;
            if(!a||a.$type!=='Event'||x.type!==a.type||(x.modifiers&~32)!==(a.modifiers&~32))return 0;
            if(key)return +(x.keyCode===a.keyCode);
            return +(mouse&&x.mousePosition.x===a.mousePosition.x&&x.mousePosition.y===a.mousePosition.y);
        }
        if(own(modifier,k)){
            if(name.startsWith('get_'))return +!!(x.modifiers&modifier[k]);
            x.modifiers=a?x.modifiers|modifier[k]:x.modifiers&~modifier[k];return;
        }
        if(name==='set_type'){x.rawType=x.type=a;return}
        if(name.startsWith('get_'))return copy(x[k]??0);
        if(name.startsWith('set_')){x[k]=copy(a);return}
        throw Error('Unsupported Event.'+name);
    }
    function call(type,name,x,args){
        const [a,b]=args,k=name.slice(4);
        if(type.endsWith('Scope'))return scope(type,name,x,args);
        if(type==='GUIStyle'&&name==='.ctor')return style(a?.name||'',a);
        if(type==='GUIStyleState'&&name==='.ctor')return state();
        if(type==='GUIContent'){
            if(name==='.ctor'){
                if(a?.$type===type)return {...a};
                const strings=args.filter(s=>typeof s==='string');
                return {$type:type,text:typeof a==='string'?a:'',tooltip:strings[typeof a==='string'?1:0]||'',
                    image:args.find(i=>i?.id!=null)||null};
            }
            if(name==='set_text'&&x.changed){
                const next=a??'';
                if(next!==x.text){x.text=next;S.broadcast(x.changed,[])}
                return;
            }
            if(name==='ToString')return x.text;
        }
        if(type==='GUIStyle'){
            if(name==='Draw'||name==='DrawCursor'||name==='DrawWithTextSelection')return drawStyle(x,name,args);
            if(name==='op_Implicit')return find(a)||error;
            if(name==='get_none')return none;
            if(name==='get_lineHeight')return lineHeight(x);
            if(name==='CalcSize')return size(x,a);
            if(name==='CalcHeight')return dimensions(x,a,b).y;
            if(name==='get_isHeightDependantOnWidth')return +depends(x);
            if(name==='CalcScreenSize')return screenSize(x,a.x,a.y);
            if(name==='CalcMinMaxWidth'){
                const [min,max]=widthRange(x,a);
                S.write(b,min);S.write(args[2],max);return;
            }
            if(name==='GetCursorPixelPosition'||name==='GetCursorStringIndex')
                return cursor(x,a,b,args[2],name==='GetCursorStringIndex');
            if(name==='ToString')return 'GUIStyle: '+x.name;
        }
        if(type==='GUISettings'&&name==='.ctor')return settings();
        if(type==='GUISkin')return useSkin(name,x,k,a);
        if(type==='Event')return unityEvent(name,x,a,k);
        if(type==='GUIUtility'&&k==='systemCopyBuffer'){
            if(name.startsWith('get_'))return S.clipboard||'';
            S.clipboard=String(a??'');return;
        }
        if(type==='GUIUtility')return utility(name,args);
        if(type==='GUILayoutUtility')return reserve(name,args);
        if(type==='GUILayout'&&['Width','MinWidth','MaxWidth','Height','MinHeight','MaxHeight','ExpandWidth','ExpandHeight'].includes(name))
            return {$type:'GUILayoutOption',name,value:a};
        if(type==='GUI'||type==='GUILayout'){
            if(name==='get_skin')return skin;
            if(name==='set_skin'){skin=a||standard;return}
            if(!current)throw S.exception('Call '+type+'.'+name+' inside OnGUI');
            switch(name){
                case 'get_matrix':return copy(transform());
                case 'set_matrix':setMatrix(a);return;
                case 'SetNextControlName':gui.next=a;return;
                case 'GetNameOfFocusedControl':return focus;
                case 'FocusControl':gui.focus=a;return;
                case 'BeginScrollView':return showScroll(type==='GUILayout',args);
                case 'EndScrollView':return endScroll(a===undefined||a);
                case 'ScrollTo':case 'ScrollTowards':return scrollAction(name,args);
                case 'Window':case 'ModalWindow':return showWindow(name,args,type==='GUILayout');
                case 'DragWindow':return moveWindow(a);
                case 'FocusWindow':focusedWindow=a;orderWindow(a,true);return;
                case 'UnfocusWindow':focusedWindow=null;return;
                case 'BringWindowToBack':case 'BringWindowToFront':orderWindow(a,name==='BringWindowToFront');return;
            }
            if(!name.includes('_'))return draw(type,name,args);
            x=gui;
        }
        if(name.startsWith('get_'))return copy(x[k]===undefined?0:x[k]);
        if(name.startsWith('set_')){x[k]=copy(a);return}
        throw Error('Immediate UI '+type+'.'+name);
    }
    function pass(script,invoke,source,build){
        planning=build;
        const row=current;
        enterScript(row);
        row.index=0;stack=[];last=null;skin=standard;window=null;
        gui={enabled:1,changed:0,depth:0,tooltip:'',color:color(),backgroundColor:color(),contentColor:color()};
        event=createEvent(source);event.screen=copy(event.mousePosition);activeEvent=null;
        if(build){
            event.type=event.rawType=8;
            row.layout={...entry('Root',none,[]),children:[]};
        }
        begin(rect(0,0,width,height),false,false,row.layout||{children:[]});
        try{
            invoke(script,'OnGUI');
        }catch(error){
            if(!error.endImmediatePass)throw error;
        }finally{activeEvent=null}
        if(build)arrange(row.layout);
    }
    function frame(scripts,invoke){
        const id=S.time.frameCount,input=S.input;
        width=S.screen.width;height=Math.round(width/(S.doc.aspect||1.5));
        const point=v2(input.point.x*width,(1-input.point.y)*height);
        const delta=v2(point.x-prev.x,point.y-prev.y),scroll=S.screen.mouse?.scroll;
        const wheel=!!(scroll?.x||scroll?.y);
        const type=input.down?0:input.up?1:input.held?3:wheel?6:7;
        const mouse={type,mousePosition:point,delta:wheel?copy(scroll):delta,clickCount:input.down?1:0};
        const paint={type:7,mousePosition:point};
        prev=point;ordinal=0;focus='';
        let started=false;
        for(const s of scripts)if(s.$enabled&&S.active(s.$node)){
            if(!started){panel();started=true}
            current=rows.get(s);
            if(!current){current={pool:[]};rows.set(s,current)}
            current.stamp=id;
            try{
                const send=source=>{
                    if(s.$gui!==false)pass(s,invoke,source,true);
                    if(s.$enabled&&S.active(s.$node))pass(s,invoke,source,false);
                };
                for(const e of events)if(e.type===4||e.type===5)send(e);
                if(type!==7)send(mouse);
                if(s.$enabled&&S.active(s.$node))send(paint);
                while(current.pool.length>current.index)dispose(current.pool.pop());
                forget(current,false);
            }finally{current=null;planning=false;window=null}
        }
        for(const [script,row] of rows)if(row.stamp!==id){
            for(const item of row.pool)dispose(item);
            forget(row,true);
            rows.delete(script);
        }
        finishWindows(id);
        if(!started&&root){if(!root.dead)S.dispose(root);root=null}
    }
    const edit=S.doc.textLayout?polyTextLayout(M,S,{fontStep,lineHeight,advance,font:()=>skin.font,
        point:p=>current?geometry('GUIToScreenPoint',[p]):copy(p)}):null;
    return {frame,beginFrame,post,signal:controlSignal,call,edit};
}
