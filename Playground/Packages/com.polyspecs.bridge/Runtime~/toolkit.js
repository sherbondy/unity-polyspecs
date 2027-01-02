// UI Toolkit adapter. Serialized UXML geometry comes from a measured Unity
// panel. Dynamic visual elements reuse the same hit testing, capture, depth
// checks and feedback paths as uGUI. Pixels are local to the panel.
function polyToolkit(M,S){
    const {v,v2,q,copy,ar,vec,scale,add,sub,rotate,clamp,color}=M;
    const panels=new Set(),scheduled=new Set(),pendingShapes=new Set();
    function slot(owner,i,bound,type){
        if(!(i>=0&&i<bound))throw S.exception('index','System.IndexOutOfRangeException');
        const key='__'+i;
        return S.ref(owner,key,S.own(owner,key)?undefined:S.zero(type));
    }
    const views=S.doc.panelViews?polyPanelViews(M,S,panels,findAt):null;
    const api='UIElements.',unit=S.doc.toolkit.graphic;
    const white=[1,1,1,1],clear=[0,0,0,0],zeros=[0,0,0,0];
    const painter=S.doc.painter?polyPainter(M,S,unit):null;
    const grid=S.doc.panelGrid?polyPanelGrid(M,S,{size:(x,n,v)=>size(x,n,v),
        automatic,spacing,gap,contentInsets,constrained,dirty}):null;
    const surfaces=S.doc.panelSurfaces?polyPanelSurfaces(M,S):null;
    const number=value=>typeof value==='number'?value:(value?.value??0);
    const size=(value,extent,fallback)=>value==null||value.keyword||value.unit===2||value.unit===3?fallback:value.unit===1?value.value*extent*.01:number(value);
    const short=type=>type?.startsWith(api)?type.slice(api.length):type;
    const menu=e=>e.kind==='DropdownField'||e.kind==='EnumField';
    const menuText=e=>e.enumOptions?e.choices[e.index]||'':String(e.value??'');
    const menuValue=(type,value)=>S.boxes.wrap(type,Array.isArray(value)?S.i64.make(...value):value);
    function initMenu(e,value,obsolete){
        if(!value)throw S.exception('defaultValue','System.ArgumentNullException');
        const type=S.boxes.name(value),table=S.doc.types?.$enumChoices?.[type];
        if(!table)throw S.exception('Missing EnumField values for '+type,'System.ArgumentException');
        const options=obsolete&&table[1]||table[0]||[];
        e.choices=options.map(row=>row[0]);
        e.enumOptions=options.map(row=>menuValue(type,row[1]));
        e.value=value;
        e.index=e.enumOptions.findIndex(entry=>S.boxes.equal(entry,value));
        if(e.node)dirty(e);
    }
    const isText=e=>['TextElement','Label','Button','Toggle','RadioButton','DropdownField','EnumField'].includes(e.kind);
    const key=type=>short(type)?.replace(/Event(?:\x601)?$/,'');
    const inTree=(a,b)=>{for(let p=b;p;p=p.parent)if(p===a)return true;return false};
    const enabled=e=>e&&e.enabled!==false&&(!e.parent||enabled(e.parent));
    const paintKeys=new Set(['opacity','backgroundColor','boxShadow','unityBackgroundImageTintColor',
        'scale','translate','rotate','transformOrigin']);
    const offsets=new Set(['left','top','right','bottom']);
    // Repaint requests and transforms preserve the selector tree and the
    // measured layout. A size change must also measure any siblings whose
    // share of a flex line can move. Stop at a fixed enclosing box. Rebuild
    // the panel conservatively on hierarchy, selector or scrolling changes.
    function dirty(e,field){
        const panel=e?.panel;
        if(!panel)return;
        if(field==='repaint')e.invalidPaint=true;
        if(field==='translate'||field==='rotate'||field==='scale'||field==='transformOrigin')updateTransform(e,panel);
        if(panel.dirty)return;
        // An explicitly sized label can change its glyphs without
        // affecting flex or grid tracks. Auto dimensions and list rows
        // still participate in their normal measurement pass.
        if(field==='text'&&!automatic(e,0)&&!automatic(e,1)&&!e.row&&!e.entry&&!e.fieldOwner)
            field='repaint';
        const measure=field==='width'||field==='height'||field==='text';
        if(!measure&&!paintKeys.has(field)&&field!=='repaint'&&
            !(offsets.has(field)&&(e.style.position??e.raw.position)===1&&!e.parent?.body)){
            panel.dirty=true;return;
        }
        if(!e.placement||e.placement.epoch!==panel.epoch){
            // Hidden subtrees have no retained draw items. Their latest
            // state is read when display or attachment next changes.
            for(let z=e;z;z=z.parent)if((z.style.display??z.raw.display)===1)return;
            panel.dirty=true;return;
        }
        let root=e;
        if(measure){
            while(root.parent&&((root.style.position??root.raw.position??0)!==1||root===e)){
                root=root.parent;
                if(root.list||root.body||root.row||root.entry)break;
                if(!automatic(root,0)&&!automatic(root,1))break;
            }
        }
        if(!root.parent||!root.placement||root.placement.epoch!==panel.epoch||root.body||
            root.list||root.row||root.bar||root.entry||root.parent.body){
            panel.dirty=true;return;
        }
        if(!panel.updates)panel.updates=new Map();
        panel.updates.set(root,measure||!!panel.updates.get(root));
    }
    // Resolve inheritance at the current parent, including after reparenting.
    // An explicit Visible may override a Hidden ancestor, never display:none.
    function visibility(e){
        for(let p=e;p;p=p.parent){
            const value=p.style?.visibility??p.raw?.visibility;
            if(value!=null)return value;
        }
        return 0;
    }
    function displayed(e){
        for(let p=e;p;p=p.parent)if((p.style?.display??p.raw?.display)===1)return false;
        return visibility(e)===0;
    }
    const input=polyPanelEvents(M,S,enabled,dirty,coords,interactive,displayed,findAt,bounds,change);
    const {emit,pointer}=input;
    const transitions=polyPanelTransitions(M,S,read,dirty,emit,angle=>degrees(angle));
    const styles=S.doc.styleSheets?polyPanelStyles(M,S,dirty,enabled,transitions,emit,shadowValue):null;
    const clips=S.doc.panelClips?polyPanelClips(M,S,dirty,read,angle=>degrees(angle)):null;
    const groups=S.doc.panelGroups?polyPanelGroups(M,S,{element,insert,remove,dirty,validate,setMixed,emit,coords}):null;
    const panes=S.doc.panelPanes?polyPanelPanes(M,S,{element,insert,remove,enabled,dirty,read,size,coords,spacing,constrained}):null;
    const tabs=S.doc.panelTabs?polyPanelTabs(M,S,{element,insert,remove,dirty,enabled,background,validate,emit,read,size,coords}):null;
    const menuHost=S.doc.panelMenus?polyPanelMenus(M,S,{input,styles,read,dirty,enabled,publicPanel:p=>publicPanel(p)}):null;
    const motion=S.doc.panelMotion?polyPanelMotion(M,S,read,dirty):null;
    const fields=S.doc.editFields?polyTextFields(M,S,input,dirty,enabled,unit,validate,element,insert,remove,contentInsets):null;
    const textSelection=S.doc.panelSelection?polyPanelSelection(M,S,dirty,fields):null;
    const metrics=S.doc.panelMetrics||S.doc.panelDefaultMetrics?polyPanelMetrics(M,S,textSelection,dimensionStyle,contentInsets):null;
    const icons=S.doc.panelIcons?polyPanelIcons(M,S,api,element,insert,remove,dirty,background,writeText):null;
    const ranges=typeof polyPanelRanges==='function'?polyPanelRanges(M,S,{element,insert,remove,dirty,emit,fields,unit,setMixed,validate}):null;
    const lists=S.doc.lists?polyListViews(M,S,element,template,insert,remove,dirty,enabled,unit,findAt,coords):null;
    const scrollers=S.doc.scrollers?polyPanelScrollers(M,S,element,draw,dirty,enabled,emit,input):null;
    const degrees=angle=>typeof angle==='number'?angle:
        (angle?.value||0)*[1,.9,180/Math.PI,360][angle?.unit||0];
    const angleOf=d=>({$type:api+'Angle',$struct:true,value:d,unit:0});
    function rotation(a,axis){
        if(a?.$type===api+'Rotate')return copy(a);
        if(a?.angle&&a?.axis)return rotation(a.angle,a.axis);
        const out=S.zero(api+'Rotate');
        if(a?.w!==undefined){
            const pair=M.toAngleAxis(a);
            out.angle=angleOf(pair.angle);
            out.axis=pair.axis;
        }else{
            out.angle=a?.unit!=null?copy(a):angleOf(a||0);
            out.axis=axis?copy(axis):v(0,0,1);
        }
        return out;
    }
    const isLength=k=>/^(?:left|top|right|bottom|width|height|(?:min|max)(?:Width|Height)|border(?:Top|Bottom)(?:Left|Right)Radius|fontSize|letterSpacing|wordSpacing|unityParagraphSpacing|rowGap|columnGap|flexBasis|(?:margin|padding)(?:Left|Right|Top|Bottom))$/.test(k);
    const lengthValue=(value=0,unit=0)=>({$type:api+'Length',$struct:true,
        value:Math.fround(Math.max(-8388608,Math.min(8388608,value))),unit});
    const asLength=a=>typeof a==='number'?Number.isNaN(a)?lengthValue(0,3):lengthValue(a):lengthValue(a?.value,a?.unit);
    const lengthKeyword=a=>a.unit===2||a.unit===3?a.unit:0;
    const equalLength=(a,b)=>!!a&&!!b&&a.unit===b.unit&&(lengthKeyword(a)||a.value===b.value);
    const lengthHash=a=>Math.imul(M.floatHash(a.value),397)^a.unit;
    function lengthString(n){
        if(!n||!Number.isFinite(n))return String(n);
        const digits=Number(n.toPrecision(7));
        if(Math.abs(digits)>=.0001&&Math.abs(digits)<1e7)return String(digits);
        const [mantissa,power]=digits.toExponential().split('e');
        return mantissa+'E'+(Number(power)<0?'-':'+')+String(Math.abs(Number(power))).padStart(2,'0');
    }
    const showLength=a=>a.unit===2?'auto':a.unit===3?'none':lengthString(a.value)+(a.unit?'%':a.value?'px':'');
    const styleLength=(value,keyword=0)=>({$type:api+'StyleLength',$struct:true,$style:true,value,keyword});
    function dimension(kind,name,x,a,b,param,set){
        const style=kind==='StyleLength',read=t=>t?.$box?t.value:t;
        x=read(x);a=read(a);b=read(b);
        if(name==='Percent'||name==='Pixels')return lengthValue(a,name==='Percent'?1:0);
        if(name==='Auto'||name==='None')return lengthValue(0,name==='Auto'?2:3);
        if(name==='IsAuto'||name==='IsNone')return +(x.unit===(name==='IsAuto'?2:3));
        if(name==='.ctor'||name==='op_Implicit'){
            if(!style)return set(name==='op_Implicit'?asLength(a):lengthValue(a,b));
            if(param===api+'StyleKeyword')return set(styleLength(lengthValue(),a));
            const value=asLength(a);
            return set(styleLength(value,lengthKeyword(value)));
        }
        if(name==='get_value')return style?asLength(x.value):x.value??x;
        if(name==='get_unit')return x.unit??0;
        if(name==='get_keyword')return x.keyword;
        if(name==='set_value'){
            if(style){x.value=asLength(a);x.keyword=lengthKeyword(x.value)}
            else x.value=lengthValue(a).value;
            return;
        }
        if(name==='set_unit'){x.unit=a;return}
        if(name==='set_keyword'){
            x.keyword=a;if(a)x.value=lengthValue(0,a===2||a===3?a:0);
            return;
        }
        if(name==='GetHashCode')return style?Math.imul(lengthHash(asLength(x.value)),397)^x.keyword:lengthHash(x);
        if(name==='ToString'){
            if(style&&x.keyword)return ['Undefined','Null','Auto','None','Initial'][x.keyword];
            return showLength(style?asLength(x.value):x);
        }
        if(name==='Equals'){b=a;a=x}
        const match=style?b?.$style&&a.keyword===b.keyword&&equalLength(asLength(a.value),asLength(b.value)):equalLength(a,b);
        return +(name==='op_Inequality'?!match:!!match);
    }
    function dimensionStyle(owner,k,resolved){
        if(!resolved){
            const pending=owner.transitions?.get(k);
            const inline=Object.prototype.hasOwnProperty.call(owner.style,k);
            const value=pending?pending.target:inline?owner.style[k]:null;
            const key=pending?.clear||value==null?1:value.keyword||0;
            return styleLength(key?lengthValue():asLength(value),key);
        }
        const value=read(owner,k);
        if(k==='width'||k==='height')return owner.bounds[k];
        const pw=owner.parent?.bounds.width??owner.panel?.width??0;
        const ph=owner.parent?.bounds.height??owner.panel?.height??0;
        if(k==='left'||k==='top')return owner.local?.[k==='left'?'x':'y']??0;
        if(k==='right'||k==='bottom')return trailingInset(owner,k==='right'?0:1,pw,ph);
        if(k==='rowGap'||k==='columnGap')return gap(owner,k==='rowGap'?1:0,[owner.bounds.width,owner.bounds.height]);
        if(k==='letterSpacing'||k==='wordSpacing'||k==='unityParagraphSpacing')return size(value,dimensionStyle(owner,'fontSize',true),0);
        if(k==='fontSize')return size(value,owner.parent?number(read(owner.parent,k)):16,16);
        // ResolvedStyleAccess returns the Length's numeric value even
        // for percentages. Resolve and clamp it only for painting.
        if(k.endsWith('Radius'))return number(value);
        if(lower.includes(k)||upper.includes(k)){
            const v=owner.style[k]??owner.raw[k];
            const keyword=v==null?(lower.includes(k)?2:3):v.keyword||lengthKeyword(v);
            const p=owner.parent,margin=p?spacing(p,'padding',pw):zeros;
            const space=k.endsWith('Width')?pw-margin[0]-margin[2]:ph-margin[1]-margin[3];
            return {$type:api+'StyleFloat',$style:true,$struct:true,keyword,value:keyword?0:size(v,Math.max(0,space),0)};
        }
        if(k==='flexBasis'){
            const row=(owner.parent?.style.flexDirection??owner.parent?.raw.direction??0)>=2;
            const length=owner.style.flexBasis??owner.raw.flexBasis;
            const span=owner.parent?spacing(owner.parent,'padding',pw):zeros;
            const area=row?pw-span[0]-span[2]:ph-span[1]-span[3];
            const keyword=S.doc.toolkit.styleVersion>=67?0:length==null||length.unit===2?2:0;
            return {$type:api+'StyleFloat',$style:true,$struct:true,keyword,value:size(length,Math.max(0,area),0)};
        }
        const part=k.startsWith('margin')?'margin':'padding';
        return spacing(owner,part,pw)[['Left','Top','Right','Bottom'].indexOf(k.slice(part.length))];
    }
    function pixels(value,percent=false){
        return {$type:api+'Length',$struct:true,value,unit:percent?1:0};
    }
    // Unity exposes three representations. Inline styles carry a keyword and
    // a typed value, resolved translation is in pixels, and ITransform reads
    // the current pose even while an inline property is transitioning.
    function translation(x,y,z=0){
        if(x&&x.x!==undefined&&y===undefined)
            return {$type:api+'Translate',$struct:true,x:asLength(x.x),y:asLength(x.y),z:x.z??0,none:!!x.none};
        return {$type:api+'Translate',$struct:true,x:asLength(x),y:asLength(y),z,none:false};
    }
    function scaling(a){
        const t=a.value??a;
        return {$type:api+'Scale',$struct:true,value:v(t.x,t.y,t.z??1)};
    }
    function motionValue(kind,a,b,c){
        if(kind==='Scale')return scaling(a);
        if(kind==='Translate')return translation(a,b,c);
        return rotation(a,b);
    }
    function motionDefault(kind,keyword=3){
        if(keyword===2)throw S.exception('Auto is not a transform value.','System.NotImplementedException');
        if(kind==='Scale')return scaling(v(1,1,1));
        const val=kind==='Rotate'?rotation(0):translation(0,0);
        val.none=kind!=='Rotate'||keyword!==4;
        return val;
    }
    function styledMotion(kind,value,keyword=0){
        return {$type:api+'Style'+kind,$struct:true,$style:true,keyword,value};
    }
    const angleString=a=>lengthString(a.value)+(!a.value&&!a.unit?'':['deg','grad','rad','turn'][a.unit]);
    const angleHash=a=>Math.imul(M.floatHash(a.value),397)^a.unit;
    const vectorHash=t=>M.floatHash(t.x)^(M.floatHash(t.y)<<2)^(M.floatHash(t.z)>>2);
    const vectorString=t=>'('+ar(t).map(x=>x.toFixed(2)).join(', ')+')';
    function motionHash(kind,t){
        if(kind==='Scale')return Math.imul(vectorHash(t.value),793);
        if(kind==='Rotate')return Math.imul(angleHash(t.angle),793)^Math.imul(vectorHash(t.axis),791)^(t.none?197:0);
        return Math.imul(lengthHash(t.x),793)^Math.imul(lengthHash(t.y),791)^Math.imul(M.floatHash(t.z),571);
    }
    const sameVector=(a,b)=>a.x===b.x&&a.y===b.y&&a.z===b.z;
    function sameMotion(kind,a,b){
        if(!b||a.$type!==b.$type||!!a.none!==!!b.none)return false;
        if(kind==='Scale')return sameVector(a.value,b.value);
        if(kind==='Rotate')return a.angle.value===b.angle.value&&a.angle.unit===b.angle.unit&&sameVector(a.axis,b.axis);
        return equalLength(a.x,b.x)&&equalLength(a.y,b.y)&&a.z===b.z;
    }
    function motionMethod(type,name,x,a,b,c,param,set){
        const style=type.startsWith('Style'),kind=style?type.slice(5):type;
        if(name==='None')return motionDefault(kind);
        if(name==='.ctor'||name==='op_Implicit'){
            if(style&&param===api+'StyleKeyword')return set(styledMotion(kind,S.zero(api+kind),a));
            const val=motionValue(kind,a,b,c);
            return set(style?styledMotion(kind,val):val);
        }
        if(x?.$box)x=x.value;
        if(a?.$box)a=a.value;
        if(name.startsWith('get_')){
            if(style&&x.keyword&&name==='get_value')return motionDefault(kind,x.keyword);
            return copy(x[name.slice(4)]);
        }
        if(name.startsWith('set_')){
            x[name.slice(4)]=copy(a);
            if(style&&name==='set_value')x.keyword=0;
            return;
        }
        if(name==='GetHashCode'){
            const h=motionHash(kind,style?x.value:x);
            return style?Math.imul(h,397)^x.keyword:h;
        }
        if(name==='ToString'){
            if(style&&x.keyword)return ['Undefined','Null','Auto','None','Initial'][x.keyword];
            const t=style?x.value:x;
            if(kind==='Scale')return vectorString(t.value);
            if(kind==='Rotate')return angleString(t.angle)+' '+vectorString(t.axis);
            return showLength(t.x)+' '+showLength(t.y)+' '+lengthString(t.z);
        }
        if(name==='Equals'){b=a;a=x}
        const same=style?!!b&&a.$type===b.$type&&a.keyword===b.keyword&&sameMotion(kind,a.value,b.value):sameMotion(kind,a,b);
        return +(name==='op_Inequality'?!same:same);
    }
    function motionStyle(e,k,get,resolved,style){
        const kind=k==='rotate'?'Rotate':k==='scale'?'Scale':'Translate';
        if(!get){
            const key=style?.$style?style.keyword:0;
            const value=style?.$style?style.value:style;
            if(key===1)return write(e,k,{keyword:1});
            const t=key?motionDefault(kind,key):motionValue(kind,value);
            // Keep painter and animation inputs in the same space. The keyword
            // belongs to the inline request, not to the interpolated frame.
            const current=k==='scale'?t.value:t;
            if(key)current.$keyword=key;
            return write(e,k,current);
        }
        if(resolved){
            if(k==='translate')return transform(e,'get_position','position');
            if(k==='scale')return scaling(transform(e,'get_scale','scale'));
            return rotation(read(e,k));
        }
        const pending=e.transitions?.get(k),inline=Object.prototype.hasOwnProperty.call(e.style,k);
        const t=pending?pending.target:inline?e.style[k]:null;
        const keyword=pending?.clear||t==null?1:t.$keyword||0;
        return styledMotion(kind,keyword?S.zero(api+kind):motionValue(kind,t),keyword);
    }
    function originValue(x=pixels(50,true),y=pixels(50,true),z=0){
        return {$type:api+'TransformOrigin',$struct:true,x:typeof x==='number'?pixels(x):copy(x),
            y:typeof y==='number'?pixels(y):copy(y),z};
    }
    function resolvedOrigin(e){
        const {width:w,height:h}=e.bounds,value=e.style.transformOrigin;
        if(!value&&!e.raw.origin)return v(w/2,h/2,0);
        if(!value)return vec(e.raw.origin);
        return v(size(value.x,w,w/2),size(value.y,h,h/2),value.z||0);
    }
    function originMethod(kind,name,x,a,b,c,param,set){
        const style=kind==='StyleTransformOrigin',type=api+kind;
        const read=t=>t?.$box?t.value:t;
        x=read(x);a=read(a);b=read(b);
        if(name==='Initial')return originValue();
        if(name==='.ctor'||name==='op_Implicit'){
            if(!style)return set(originValue(a,b,c));
            const keyword=param===api+'StyleKeyword';
            return set({$type:type,$struct:true,$style:true,keyword:keyword?a:0,value:keyword?originValue(0,0):copy(a)});
        }
        if(name.startsWith('get_'))return style&&name==='get_value'&&x.keyword?originValue():copy(x[name.slice(4)]);
        if(name.startsWith('set_')){
            x[name.slice(4)]=copy(a);
            if(name==='set_value')x.keyword=0;
            return;
        }
        const raw=t=>style?t.value:t;
        if(name==='GetHashCode'){
            const len=lengthHash;
            const p=raw(x),h=Math.imul(len(p.x),793)^Math.imul(len(p.y),791)^Math.imul(M.floatHash(p.z),571);
            return style?Math.imul(h,397)^x.keyword:h;
        }
        if(name==='ToString'){
            if(style&&x.keyword)return ['Undefined','Null','Auto','None','Initial'][x.keyword];
            const p=raw(x),format=showLength;
            return format(p.x)+' '+format(p.y)+' '+lengthString(p.z);
        }
        if(name==='Equals'){b=a;a=x}
        const same=equalLength;
        const l=raw(a),r=b&&raw(b),equal=!!r&&(!style||a.keyword===b.keyword)&&same(l.x,r.x)&&same(l.y,r.y)&&l.z===r.z;
        return +(name==='op_Inequality'?!equal:equal);
    }
    function placeTransform(e,node,w,h,x,y,pw,ph,z){
        const style=e.style,raw=e.raw;
        node.p=v(x+w*.5-pw*.5,ph*.5-y-h*.5,z);
        const zoom=style.scale??raw.scale??[1,1,1],a=Array.isArray(zoom)?zoom:ar(zoom);
        node.s=v(a[0],a[1],a[2]??1);
        const rot=panelRotation(e);
        node.q=q(-rot.x,rot.y,-rot.z,rot.w);
        if(style.transformOrigin||raw.origin){
            const origin=resolvedOrigin(e),offset=v(origin.x-w/2,h/2-origin.y,origin.z);
            node.p=add(node.p,sub(offset,rotate(node.q,M.mul(node.s,offset))));
        }
    }
    function updateTransform(e,panel){
        if(e.noLayout)e.hiddenOffset=null;
        // Applying a transform changes picking and WorldToLocal within
        // the ongoing event. Keep the most recent layout rectangle until
        // the next geometry pass, including for percentage translations.
        const r=e.placement,node=e.node;
        if(!node||!e.local||r&&r.epoch!==panel.epoch)return;
        const {width:w,height:h}=e.bounds;
        const t=transform(e,'get_position','position');
        if(panel.collider||panel.document?.space&&panel.document.pivotReferenceSize===0)panel.extentsDirty=true;
        placeTransform(e,node,w,h,e.local.x+t.x,e.local.y+t.y,
            e.parent?.bounds.width??r?.pw??panel.width,e.parent?.bounds.height??r?.ph??panel.height,number(t.z));
    }
    function panelRotation(e){
        const r=e.style.rotate;
        if(r?.angle)return M.axisAngle(degrees(r.angle),r.axis);
        return M.axisAngle(degrees(r??e.raw.rotation??0),v(0,0,1));
    }
    function transform(e,name,k,value){
        if(name.startsWith('get_')){
            if(k==='rotation')return panelRotation(e);
            if(k==='scale'){
                const scale=e.style.scale??e.raw.scale;
                return scale?Array.isArray(scale)?v(scale[0],scale[1],scale[2]??1):copy(scale.value||scale):v(1,1,1);
            }
            const trans=e.style.translate,xform=e.raw.translate||zeros;
            return trans?v(size(trans.x,e.bounds.width,0),size(trans.y,e.bounds.height,0),number(trans.z)):vec(xform.slice(0,3));
        }
        if(k==='rotation')e.style.rotate=rotation(value);
        else if(k==='scale')e.style.scale=copy(value);
        else e.style.translate=translation(value);
        dirty(e,k==='scale'?'scale':k==='rotation'?'rotate':'translate');
    }
    function visit(e,fn){fn(e);for(const child of e.children)visit(child,fn)}
    // BaseField owns a stable label even while it is detached. Keep the
    // caption in the visual tree so UQuery, styles and bindings can reach it.
    const blankCaption='unity-base-field--no-label';
    const familyOf=e=>e.kind==='RadioButton'?'radio-button':e.kind==='RadioButtonGroup'?'radio-button-group':e.kind==='ToggleButtonGroup'?'toggle-button-group':e.kind==='BaseField`1'?'base-field':e.entry?'text-field':e.kind==='Toggle'?'toggle':e.kind==='DropdownField'?'popup-field':e.kind==='EnumField'?'enum-field':
        e.kind==='Slider'?'slider':e.kind==='SliderInt'?'slider-int':e.kind==='MinMaxSlider'?'min-max-slider':'';
    function buildField(e){
        const family=familyOf(e);
        if(!family)return;
        const slider=family.startsWith('slider');
        const kinds=['base-field'];
        if(family==='popup-field')kinds.push('base-popup-field');
        if(e.entry)kinds.push('base-text-field');
        if(slider)kinds.push('base-slider');
        if(family!=='base-field')kinds.push(family);
        for(const name of kinds)e.classes.add('unity-'+name);
        const labels=e.raw.labelClasses||['unity-label','unity-text-element',...kinds.map(n=>'unity-'+n+'__label')];
        if(slider&&!e.raw.labelClasses)labels.push('unity-base-field__label--with-dragger');
        const label=e.fieldLabel=element({type:api+'Label',position:1,ignore:true,align:3,classes:labels,
            fontSize:e.raw.captionSize||e.raw.fontSize,color:e.raw.captionColor||e.raw.color});
        label.fieldOwner=e;
        // The field owns the control and its events. The child reserves the
        // input rectangle and draws the selected choice or toggle legend.
        const caption=menu(e)||family==='toggle'||family==='radio-button';
        const body=e.fieldBody=element({type:api+(caption?'TextElement':'VisualElement'),
            position:1,ignore:true,classes:kinds.map(n=>'unity-'+n+'__input'),fontSize:e.raw.fontSize,color:e.raw.color},e);
        e.children.unshift(body);
        label.text=e.label=e.raw.label||'';
        if(e.label){
            e.classes.delete(blankCaption);label.parent=e;label.panel=e.panel;
            e.children.unshift(label);
        }else e.classes.add(blankCaption);
        if(e.raw.mixed)setMixed(e,true);
        if(e.entry)fields.mount(e);
        if(ranges?.slider(e))ranges.setup(e);
    }
    function setCaption(e,text){
        const label=e.fieldLabel;
        text=text||'';
        if(label.text===text&&!!text===(label.parent===e))return;
        label.text=e.label=text;
        if(text){
            e.classes.delete(blankCaption);
            if(label.parent!==e)insert(e,label,0);
        }else{
            e.classes.add(blankCaption);
            if(label.parent===e)remove(label);
        }
        if(S.panelData)S.panelData.changed(e,'label');
        dirty(e);
    }
    function setMixed(e,on){
        if(!!e.mixed===!!on)return;
        e.mixed=!!on;
        if(e.customField?.mixed>=0&&S.overridden(e.customField.mixed,e))S.run(S.method(e.customField.mixed,e),[e]);
        if(e.entry)e.classes[on?'add':'delete']('unity-base-field__label--mixed-value');
        if(S.panelData)S.panelData.changed(e,'showMixedValue');
        dirty(e);
    }
    function sizeField(e,w,h){
        const label=e.fieldLabel,body=e.fieldBody;
        const caption=label.parent===e&&(label.style.display??label.raw.display)!==1;
        const d=caption?size(label.style.width,w,e.raw.captionWidth||.32*w):0;
        const width=e.captionPixels=clamp(d,0,w);
        label.slot=[0,0,width,h];
        body.slot=[width,0,w-width,h];
        if(e.kind==='Toggle')body.text=(e.mixed?'—  ':e.value?'✓  ':'○  ')+e.text;
        if(e.kind==='RadioButton')body.text=(e.mixed?'—  ':e.value?'●  ':'○  ')+e.text;
        if(e.foldParent)body.text=(e.value?'▾  ':'▸  ')+e.text;
        if(menu(e))body.text=e.mixed?'—':menuText(e);
    }
    // Unity assigns class IDs in the current scripting domain. Never persist
    // one in an export. Startup order and the loaded styles can change it.
    const keyType=api+'UniqueStyleString';
    const interned=new Map([[null,0],['',1]]);
    const styleText=value=>value?.$type===keyType?(value.$box?value.value:value).text:value??null;
    function styleId(text){
        let id=interned.get(text);
        if(id===undefined){id=interned.size;interned.set(text,id)}
        return id;
    }
    function styleKey(value){
        const text=styleText(value);
        return {$type:keyType,$struct:true,id:styleId(text),text};
    }
    function unique(name,receiver,args,set){
        const [a,b]=args,x=receiver?.$box?receiver.value:receiver;
        const other=key=>key?.$type===keyType?(key.$box?key.value:key).id:-1;
        switch(name){
            case '.ctor':return set(styleKey(a));
            case 'get_id':case 'GetHashCode':return x.id;
            case 'get_IsNull':return +(x.id===0);
            case 'get_IsEmpty':return +(x.id===1);
            case 'IsNullOrEmpty':return +(x.id<2);
            case 'IsSame':return +(x.text===(a??null));
            case 'TryGet':{
                const found=interned.has(a??null);
                S.write(b,styleKey(found?a:null));
                return +found;
            }
            case 'op_Equality':return +(other(a)===other(b));
            case 'op_Inequality':return +(other(a)!==other(b));
            case 'Equals':return +(x.id===other(a));
            case 'ToString':return x.text;
        }
        throw Error('Unknown style string operation '+name);
    }
    // The same class set is also populated by native controls and USS.
    // Record IDs on insertion, not when an enumeration happens to run.
    class StyleClasses extends Set{
        add(item){
            const text=styleText(item);
            if(text&&!this.has(text)){styleId(text);super.add(text);this.version=(this.version||0)+1}
            return this;
        }
        delete(text){
            if(!super.delete(text))return false;
            this.version=(this.version||0)+1;
            return true;
        }
        clear(){
            if(this.size){super.clear();this.version=(this.version||0)+1}
        }
    }
    function readClasses(e,keys){
        const items=Array.from(e.classes);
        if(keys||S.doc.toolkit.uniqueNames)items.sort((a,b)=>interned.get(a)-interned.get(b));
        return keys?items.map(styleKey):items;
    }
    function editClasses(e,name,args,param){
        const [a,b]=args,before=e.classes.size;
        if(name==='AddToClassList'){
            if(a==null&&param==='System.String[]')throw S.exception('Missing class names','System.NullReferenceException');
            if(a?.$type==='System.ReadOnlySpan`1'){
                for(let i=0;i<a.length;i++)e.classes.add(a.values[a.first+i]);
            }else for(const key of Array.isArray(a)?a:args)e.classes.add(key);
        }else{
            const text=styleText(a);
            if(!text)return;
            if(name==='RemoveFromClassList')e.classes.delete(text);
            else{
                styleId(text);
                if(name==='ToggleInClassList'?!e.classes.has(text):b)e.classes.add(text);
                else e.classes.delete(text);
            }
        }
        if(before!==e.classes.size)dirty(e);
    }
    // Constructors run while detached. The base .ctor initializes the
    // control, then game code can register listeners or create children.
    // Keep those very instances: fields, scheduled items, manipulators and
    // delegates may already refer to them before UXML adds its own children.
    function restoreElement(e,raw,parent,assign){
        if(!e?.children||!e?.classes||e.$type!==raw.type)
            throw Error('UXML element did not initialize its base control: '+raw.type);
        if(assign&&raw.factory&&raw.factory.type!==api+e.kind)
            throw Error('UXML base mismatch for '+raw.type+': '+e.kind);
        e.raw=raw;
        if(assign&&raw.factory){
            if(raw.name)styleId(raw.name);
            // These assignments belong to the native base element. Keep
            // constructor-installed callbacks and internal control objects.
            e.name=raw.name||'';
            for(const name of ['text','value','low','high','index','title','tooltip','usageHints','tabIndex','focusable','ignore','enabled'])
                if(raw[name]!==undefined)e[name]=raw[name];
            if(raw.choices)e.choices=raw.choices.slice();
            if(e.fieldLabel){
                if(raw.label!==undefined)setCaption(e,raw.label);
                if(raw.mixed!==undefined)setMixed(e,raw.mixed);
                if(e.enumOptions&&raw.enumType)initMenu(e,menuValue(raw.enumType,raw.selection),raw.includeObsolete);
            }
            if(raw.vector)e.image=S.decode(raw.vector);
            if(raw.sourceImage)e.initialImage=S.decode(raw.sourceImage);
            if(raw.uv)e.uv={x:raw.uv[0],y:raw.uv[1],width:raw.uv[2],height:raw.uv[3]};
            if(S.panelData)S.panelData.restore(e,raw);
            for(const [slot,saved] of raw.factory.set||[]){
                const value=S.decode(saved);
                if(typeof slot==='number')S.run(slot,[e,value]);
                else S.set(e,slot,value);
            }
        }
        if(assign&&raw.components)S.panelData.restoreParts(e,raw);
        e.parent=parent;e.panel=parent?.panel||null;
        if(!assign&&raw.name&&!e.name)e.name=raw.name;
        for(const name of raw.classes||[])e.classes.add(name);
        if(styles&&raw.sheets)for(const saved of raw.sheets){
            const sheet=S.decode(saved);
            if(sheet&&!e.sheets.includes(sheet))e.sheets.push(sheet);
        }
        // Merge the measured geometry for constructor-created children. A
        // clone made inside a constructor may itself contain authored UXML.
        // Do not synthesize missing C# children when player builds differ.
        const initial=e.children.slice();
        let next=0;
        for(const child of raw.children||[]){
            const current=initial[next];
            if(current?.$type===child.type&&(child.generated||child.name===current.name)){
                next++;
                restoreElement(current,child,e,false);
            }else if(!child.generated)e.children.push(element(child,e));
        }
        return e;
    }
    // Keep the presentation tree in the same hierarchy as the authored
    // labels. UQuery, style changes and ordinary child traversal must all
    // see the same VisualElement, including for a progress bar built in C#.
    const barClass='unity-progress-bar';
    function progressChildren(e,children){
        e.classes.add(barClass);
        const has=(n,s)=>n.classes?.includes(barClass+'__'+s);
        const part=(s,extra={})=>({classes:[barClass+'__'+s],ignore:true,position:1,...extra});
        const track=part('progress',{background:[.11,.59,.52,1]});
        const label=part('title',{type:api+'Label',text:e.title,align:4,fontSize:16});
        const shell=part('container',{name:barClass,children:[
            part('background',{background:[.13,.19,.27,1],children:[track,part('title-container',{children:[label]})]})
        ]});
        if(!children.some(c=>has(c,'container')))children=[shell,...children];
        return children;
    }
    function progressParts(e){
        const get=(parent,cls)=>parent?.children.find(c=>c.classes.has(barClass+'__'+cls));
        const shell=get(e,'container'),base=get(shell,'background'),fill=get(base,'progress');
        const caption=get(base,'title-container'),label=get(caption,'title');
        if(!fill||!label)return;
        e.progress={shell,base,fill,caption,label};
        shell.progressShell=base;caption.progressShell=label;base.progressOwner=e;
        label.text=e.title;
    }
    function progressLayout(e,w,h){
        if(e.progress)e.progress.shell.slot=[0,0,w,h];
        else if(e.progressShell)e.progressShell.slot=[0,0,w,h];
        else if(e.progressOwner){
            const bar=e.progressOwner,{fill,caption}=bar.progress;
            const span=bar.high-bar.low;
            const fraction=Math.abs(span)<1e-12?1:clamp((bar.value-bar.low)/span);
            const track=Math.max(0,Math.floor(w-2));
            const width=fraction*track;
            // Match AbstractProgressBar's two-pixel frame and subpixel
            // zero threshold, including a collapsed zero progress fill.
            fill.slot=[1,0,width<.1?0:width,h];
            caption.slot=[0,0,w,h];
        }
    }
    function element(raw={},parent=null,instance=null){
        // Headless layout previews intentionally load no executable game
        // code. Use the measured authored hierarchy, including children
        // captured from constructors, until a real player can hydrate it.
        if(S.adapter?.layoutOnly&&(raw.factory||raw.components))
            raw={...raw,type:raw.factory?.type||raw.type,factory:null,components:null};
        if(raw.factory&&!instance)return restoreElement(S.make(raw.type,raw.factory.ctor,[]),raw,parent,true);
        if(raw.name)styleId(raw.name);
        const type=raw.type||api+'VisualElement',kind=short(type);
        const e=Object.assign(instance||{},{$type:instance?.$type||type,kind,raw,name:raw.name||'',parent,panel:parent?.panel||null,
            classes:new StyleClasses(raw.classes||[]),children:[],enabled:raw.enabled!==false,ignore:!!raw.ignore,
            handlers:Object.create(null),text:raw.text||'',value:raw.value??0,
            low:raw.low??0,high:raw.high??1,choices:(raw.choices||[]).slice(),index:raw.index??0,
            style:Object.create(null),bounds:{x:0,y:0,width:0,height:0}});
        e.tabIndex=raw.tabIndex||0;
        if(kind==='Toggle'||kind==='RadioButton')e.toggleOnLabelClick=raw.toggleOnLabelClick!==false;
        e.focusable=raw.focusable??['Button','Toggle','Slider','SliderInt','MinMaxSlider','DropdownField','EnumField','TextField'].includes(kind);
        e.tooltip=raw.tooltip||'';e.usageHints=raw.usageHints||0;
        if(raw.vector)e.image=S.decode(raw.vector);
        if(raw.sourceImage)e.initialImage=S.decode(raw.sourceImage);
        if(raw.uv)e.uv={x:raw.uv[0],y:raw.uv[1],width:raw.uv[2],height:raw.uv[3]};
        if(kind==='ProgressBar'){e.high=raw.high??100;e.title=raw.title||''}
        if(lists&&(kind==='ListView'||kind==='TreeView'||kind==='MultiColumnListView'||kind==='MultiColumnTreeView'))lists.setup(e,raw);
        if(scrollers)scrollers.setup(e,raw);
        if(fields?.handles(kind))fields.setup(e,raw);
        if(kind==='Button')input.setButton(e,input.clickable(null));
        if(kind==='EnumField'){
            e.enumOptions=[];e.value=null;e.index=-1;
            if(raw.enumType)initMenu(e,menuValue(raw.enumType,raw.selection),raw.includeObsolete);
        }
        if(kind==='DropdownField')e.value=raw.value??e.choices[e.index]??'';
        if(styles)styles.init(e,raw);
        if(filters)filters.setup(e,raw);
        if(S.doc.panelMaterials)surfaces.setupMaterial(e,raw);
        if(clips)clips.install(e);
        e.style.$owner=e;
        e.resolved={$owner:e};
        e.transform={$owner:e};
        if(S.panelData)S.panelData.restore(e,raw);
        if(raw.components){buildField(e);return restoreElement(e,raw,parent,true)}
        const children=kind==='ProgressBar'?progressChildren(e,raw.children||[]):raw.children||[];
        function delegated(child){
            const item=element(child,e);
            item.logicalOwner=e;
            return item;
        }
        if(groups?.handles(kind)){
            buildField(e);
            groups.setup(e,children.map(delegated));
            return e;
        }
        if(panes?.handles(kind)){
            panes.setup(e,children.map(delegated));
            return e;
        }
        if(tabs?.handles(kind)){
            buildField(e);
            tabs.setup(e,children.map(delegated));
            return e;
        }
        e.children=children.map(child=>element(child,e));
        if(icons&&kind==='Button')icons.restore(e);
        if(kind==='ProgressBar')progressParts(e);
        buildField(e);
        return e;
    }
    function template(asset){
        const tree=asset?.layout?.root||{};
        const clone=element({...tree,type:api+'TemplateContainer',name:'',rect:[0,0,0,0],clone:true});
        clone.variants=asset?.variants;
        if(asset)visit(clone,e=>{if(e!==clone)e.sourceAsset=asset});
        return clone;
    }
    function addDocument(n,type){
        if(n.document)return null;
        const renderer=type===api+'PanelRenderer';
        const raw={renderer,enabled:true,pivotReferenceSize:0,position:0,
            generateAccessibilityHierarchy:true,placement:{width:1920,height:1080,pivot:0,mode:1}};
        n.raw={...n.raw,document:raw};
        attach(n,n.raw);
        hydrate(n);
        notifyPanel(n.document);
        refreshDocuments(n);
        return n.document;
    }
    function destroyDocument(c){
        const n=c.$node;
        if(!n||c!==n.document)return;
        c.$dying=true;
        const collider=c.panel?.collider;
        if(collider&&!collider.$dead)S.destroyObject(collider,true);
        S.panelSpace?.release(n);
        release(n);
        for(const key of Object.keys(n.components))if(n.components[key]===c)delete n.components[key];
        n.raw={...n.raw,document:null};
        c.$dead=true;
    }
    function resetDraw(c){
        const p=c.panel;
        if(!p.draw)return;
        S.dispose(p.draw);
        p.draw=null;p.shown=false;
        if(c.root)visit(c.root,e=>{
            leaveLayout(e);
            e.placement=null;e.node=e.knob=e.track=e.body=e.paint=null;
        });
    }
    function adaptPanel(c,settings){
        const p=c.panel,world=settings?.renderMode===1;
        if(world===!!c.space){
            if(world&&settings.pixelsPerUnit>0)c.space.pixels=settings.pixelsPerUnit;
            p.dirty=true;
            return;
        }
        // Screen panels share a compositing target, world panels use a
        // physical root and pick volume. Keep the public UXML tree intact.
        resetDraw(c);
        p.output=null;p.density=null;p.pixelWidth=p.pixelHeight=0;
        if(world){
            c.space={pixels:settings.pixelsPerUnit||100,...(c.placement||{mode:1,width:1920,height:1080,pivot:0})};
            p.width=(c.space.mode&&c.space.width)||c.layout?.width||p.width;
            p.height=(c.space.mode&&c.space.height)||c.layout?.height||p.height;
            pendingShapes.add(p);
        }else{
            const {width,height,pivot,mode}=c.space;
            c.placement={width,height,pivot,mode};
            c.space=null;
            pendingShapes.delete(p);
            if(p.collider&&!p.collider.$dead)S.destroyObject(p.collider,true);
            p.collider=null;
            p.width=c.layout?.width||width||p.width;
            p.height=c.layout?.height||height||p.height;
        }
        p.dirty=true;
    }
    function switchRendering(settings,mode){
        if(settings.renderMode===mode)return;
        const list=[...panels].map(p=>p.document).filter(d=>d.settings===settings);
        settings.renderMode=mode;
        for(const c of list){
            if(!c.panel||c.settings!==settings||c.$node.dead)continue;
            if(c.connected&&(c.renderer||!c.parentUI))depart(c);
            adaptPanel(c,settings);
            notifyPanel(c);
        }
    }
    function attach(n,raw){
        const key=api+(raw.document.renderer?'PanelRenderer':'UIDocument');
        const c=n.components[key]||S.attach(n,key);
        c.renderer=!!raw.document.renderer;
        c.$enabled=raw.document.enabled!==false;c.order=raw.document.order||0;n.document=c;
    }
    function hydrate(n){
        const c=n.document,raw=n.raw.document;
        c.asset=S.decode(raw.asset);c.settings=S.decode(raw.settings);
        const layout=raw.layout||c.asset?.layout||{},space=c.space=raw.space?{...raw.space}:null;
        const width=(space?.mode&&space.width)||layout.width||1080,height=(space?.mode&&space.height)||layout.height||720;
        c.sequence=++documentSequence;
        if(!c.renderer){
            c.parentUI=null;
            c.position=raw.position||0;
            c.pivotReferenceSize=raw.pivotReferenceSize??1;
            c.generateAccessibilityHierarchy=raw.generateAccessibilityHierarchy!==false;
            c.placement=raw.placement?{...raw.placement}:null;
        }
        if(c.renderer){
            c.connected=false;
            c.parentUI=S.decode(raw.parentUI)||null;
            c.position=raw.position||0;c.pivotReferenceSize=raw.pivotReferenceSize||0;
            c.trackScreenSpacePosition=!!raw.trackScreenSpacePosition;
            c.generateAccessibilityHierarchy=!!raw.generateAccessibilityHierarchy;
            c.screenSpaceOffset=raw.screenSpaceOffset?v2(...raw.screenSpaceOffset):v2();
        }
        const panel=c.panel={document:c,width,height,dirty:true,root:null,shown:false,draw:null};
        // World-space boxes are created by the first completed panel
        // layout. Awake / Start can still discover an authored collider.
        if(space&&S.doc.toolkit.styleVersion>=67)pendingShapes.add(panel);
        else panelShape(panel,false);
        panels.add(panel);
        bindTree(c,layout);
    }
    // Panel events are target-only. Notify each member of the subtree
    // once, even if a listener reparents a sibling during dispatch.
    function panelChange(e,attach){
        const panel=e.panel;
        if(!panel||attach&&!panel.document.connected)return;
        const name=attach?'AttachToPanel':'DetachFromPanel';
        const display=publicPanel(panel);
        const detail=attach?{originPanel:null,destinationPanel:display}:{originPanel:display,destinationPanel:null};
        const recipients=[];
        visit(e,z=>{
            if(groups){
                if(attach)groups.attach(z);
                else if(z.radioScope)groups.detach(z);
            }
            if(!attach&&textSelection)textSelection.detached(z);
            // The first style resolution belongs to the new attachment
            // even when the same selectors match after reinsertion.
            z.selectorCache=null;z.placement=null;
            if(attach&&z.focusState&&panel.focus?.focusedElement!==z)z.focusState=false;
            if(z.timers)for(const item of z.timers){
                if(attach)resetTimer(item);
                else scheduled.delete(item);
            }
            if(!attach&&clips)clips.release(z);
            panel.updates?.delete(z);
            if(attach&&z.styleMatches)z.styleMatches=null;
            if(z.handlers[name]?.length)recipients.push(z);
        });
        for(const z of recipients)if(z.panel===panel&&inTree(e,z)&&!z.sendingPanelChange){
            z.sendingPanelChange=true;
            try{emit(z,name,detail,false,true)}
            finally{z.sendingPanelChange=false}
        }
    }
    function release(n){
        const panel=n.document?.panel;
        if(!panel)return;
        const c=n.document;
        panels.delete(panel);
        c.parentUI?.childDocuments?.delete(c);
        unbindTree(c,true);
        n.document=null;
        if(c.childDocuments)for(const d of [...c.childDocuments])notifyPanel(d);
    }
    // Paths are local to a UXML document. A nested template contributes
    // another path segment, so two instances can reuse the same child ID.
    function referenceTable(target,source=target){
        const type=api+'VisualElementAssetReferenceTable',root={$type:type+'+DocumentNode',visualElement:target,children:new Map()};
        const table={$type:type,root};
        visit(source,e=>{
            const ids=e.raw.authoringPath;
            if(!ids?.length||ids.length===1&&ids[0]===0)return;
            let next=root;
            for(const id of ids){
                if(!next.children.has(id))next.children.set(id,{$type:type+'+ElementNode',children:new Map()});
                next.$type=type+'+DocumentNode';
                next=next.children.get(id);
            }
            next.visualElement=e;
        });
        return table;
    }
    function resolvePath(root,path,type){
        const ids=path?.ids;
        if(!root||!ids?.length)return null;
        let node=root;
        if(ids.length!==1||ids[0]!==0)for(const id of ids){
            node=node.children.get(id);
            if(!node)return null;
        }
        const e=node.visualElement;
        if(!e||e.released)return null;
        const t=short(type);
        return !t||t==='VisualElement'||e.kind===t||t==='TextElement'&&isText(e)||S.matches(e,type)?e:null;
    }
    function referenceCall(name,x,args,type){
        const [a,b,c]=args;
        if(name==='get_root')return x.root;
        if(name==='get_visualElement')return x.visualElement;
        if(name==='set_visualElement'){x.visualElement=a;return}
        if(name==='TryGetChild'){
            const child=x.children.get(a);
            S.write(b,child||null);return +!!child;
        }
        if(name==='TryGetReference'){
            const value=c?resolvePath(a,b,type):resolvePath(x.root,a,type);
            S.write(c||b,value);return +!!value;
        }
        if(name==='Dispose'||name==='ReleaseToPool'){
            x.root=null;x.visualElement=null;x.children?.clear();
        }
    }
    function resolveReference(r){
        const c=r.panelRenderer;
        if(!c?.panel?.references||r.value||r.unloading)return;
        const e=resolvePath(c.panel.references.root,r.authoringPath);
        if(!e)return;
        if(r.elementType&&!resolvePath(c.panel.references.root,r.authoringPath,r.elementType))
            throw S.exception('Wrong type for authored UI element','System.InvalidCastException');
        r.value=e;
        if(r.resolved)S.broadcast(r.resolved,[e]);
    }
    function unloadReference(r){
        if(!r.value||r.unloading)return;
        r.unloading=true;
        const previous=r.value;
        try{if(r.unloaded)S.broadcast(r.unloaded,[previous])}
        finally{r.value=null;r.unloading=false}
    }
    function samePath(a,b){
        const l=a?.ids||[],r=b?.ids||[];
        return l.length===r.length&&l.every((n,i)=>n===r[i]);
    }
    function pathHash(ids){
        if(!ids.length)return 0;
        if(ids.length===1)return ids[0];
        // Stable value identity across script contexts. HashCode seeds in
        // the Editor vary by process. Never persist these as object IDs.
        let h=0;
        for(const id of ids)h=Math.imul(h,397)^id;
        return h;
    }
    function pathCall(name,x,a,set){
        if(name==='.ctor'){
            if(a===null)throw S.exception('pathIds','System.ArgumentNullException');
            return set({$type:api+'AuthoringIdPath',$struct:true,ids:a||[]});
        }
        const path=x?.$box?x.value:x,ids=path?.ids||[];
        if(name==='get_path')return {$type:'System.ReadOnlySpan\x601',$struct:true,values:ids,first:0,length:ids.length};
        if(name==='ToString')return 'AuthoringIdPath ['+ids.join(',')+']';
        if(name==='GetHashCode')return pathHash(ids);
        const value=a?.$box?a.value:a;
        return +(value?.$type===api+'AuthoringIdPath'&&samePath(path,value));
    }
    function listenReference(r,enable){
        const c=r.panelRenderer;
        if(r.watching===enable)return;
        r.watching=enable;
        if(!c)return;
        if(enable){(c.references||(c.references=new Set())).add(r);resolveReference(r)}
        else c.references?.delete(r);
    }
    function elementReference(type,name,x,a,b,generic){
        if(name==='.ctor')return {$type:type,panelRenderer:a||null,elementType:generic,
            authoringPath:b||{$type:api+'AuthoringIdPath',$struct:true,ids:[]}};
        if(name==='get_panelRenderer')return x.panelRenderer;
        if(name==='get_authoringPath')return copy(x.authoringPath);
        if(name==='Equals')return +(!!a&&a.panelRenderer===x.panelRenderer&&samePath(a.authoringPath,x.authoringPath));
        if(name==='Dispose'){listenReference(x,false);unloadReference(x);return}
        if(name==='SetReference'){
            if(a===x.panelRenderer&&samePath(b,x.authoringPath))return;
            const was=x.watching;
            listenReference(x,false);x.authoringPath=copy(b);
            unloadReference(x);x.panelRenderer=a;
            if(was&&(x.resolved||x.unloaded))listenReference(x,true);
            return;
        }
        if(!a)throw S.exception('callback','System.ArgumentNullException');
        const remove=name.startsWith('Unregister'),key=name.includes('Unloaded')?'unloaded':'resolved';
        x[key]=S.combine(x[key],a,remove);
        if(!remove&&key==='resolved'&&x.value)S.broadcast(a,[x.value]);
        listenReference(x,!!(x.resolved||x.unloaded));
    }
    function setBuffer(e,name,a,b,c,param){
        if(name==='EnsureTextCapacity'){
            if(a<0)throw S.exception('capacity','System.ArgumentOutOfRangeException');
            if(e.panel&&a>(e.scratch?.length||0))e.scratch=new Uint16Array(a);
            return;
        }
        let value;
        if(name==='SetTextUtf8'){
            const decode=S.textConversion;
            value=decode('Encoding','GetString',decode('Encoding','get_UTF8',null,[]),[a],'span');
        }else if(param==='System.Single'||param==='System.Int32'){
            value=S.numbers.format(param,a,b);
        }else if(param==='System.Text.StringBuilder')value=a?.text||'';
        else{
            if(a==null)throw S.exception('sourceText','System.ArgumentNullException');
            const array=param==='System.Char[]',first=array?b:a.first||0,length=array?c:a.length,values=array?a:a.values;
            if(first<0||length<0||first+length>(a.source?.length??values?.length??0))
                throw S.exception('sourceText range','System.ArgumentOutOfRangeException');
            if(typeof a.source==='string')value=a.source.slice(first,first+length);
            else{
                if((e.panel||e.scratch)&&length>(e.scratch?.length||0))e.scratch=new Uint16Array(length);
                value='';
                for(let i=0;i<length;i+=1024){
                    S.step();
                    const chunk=values.slice(first+i,first+Math.min(length,i+1024));
                    if(e.scratch){
                        e.scratch.set(chunk,i);value+=String.fromCharCode(...e.scratch.subarray(i,i+chunk.length));
                    }else value+=String.fromCharCode(...chunk);
                }
            }
        }
        if(e.maxLength>=0&&value.length>e.maxLength){
            let end=e.maxLength;
            if(end&&value.charCodeAt(end-1)>>10===54&&value.charCodeAt(end)>>10===55)end--;
            value=value.slice(0,end);
        }
        return call(api+'TextElement','set_text',e,[value]);
    }
    function plainShadow(){
        return {$type:api+'TextShadow',$struct:true,color:color(0,0,0,0),offset:v2(),blurRadius:0};
    }
    function shadowValue(x){
        if(!x)return plainShadow();
        if(!Array.isArray(x.color))return x;
        return {$type:api+'TextShadow',$struct:true,color:color(...x.color),offset:v2(...x.offset),blurRadius:x.blurRadius};
    }
    function shadowCall(kind,name,x,a,b,param,set){
        const style=kind==='StyleTextShadow',unwrap=o=>o?.$box?o.value:o;
        x=unwrap(x);a=unwrap(a);b=unwrap(b);
        if(name==='.ctor'||name==='op_Implicit'){
            if(!style)return set(plainShadow());
            const keyword=param===api+'StyleKeyword';
            return set({$type:api+kind,$struct:true,$style:true,value:keyword?plainShadow():copy(a),keyword:keyword?a:0});
        }
        if(name==='get_value')return x.keyword?plainShadow():copy(x.value);
        if(name==='get_keyword')return x.keyword||0;
        if(name==='set_value'){x.value=copy(a);x.keyword=0;return}
        if(name==='set_keyword'){x.keyword=a;return}
        if(name==='ToString'){
            if(style&&x.keyword)return ['Undefined','Null','Auto','None','Initial'][x.keyword];
            const {color:c,offset:p,blurRadius:r}=style?x.value:x;
            return 'offset=('+p.x.toFixed(2)+', '+p.y.toFixed(2)+'), blurRadius='+r+', color=RGBA('+
                [c.r,c.g,c.b,c.a].map(t=>t.toFixed(3)).join(', ')+')';
        }
        if(name==='GetHashCode'){
            const {color:c,offset:p,blurRadius:r}=style?x.value:x;
            const buf=new Float32Array(1),bits=new Int32Array(buf.buffer);
            const h=v=>{buf[0]=v;return !v?0:bits[0]};
            const mix=(a,b)=>(Math.imul(a,-1521134295)+b)|0;
            const vector=h(p.x)^(h(p.y)<<2),rgba=h(c.r)^(h(c.g)<<2)^(h(c.b)>>2)^(h(c.a)>>1);
            const hash=mix(mix(mix(1500536833,vector),h(r)),rgba);
            return style?mix(mix(917506989,x.keyword||0),hash):hash;
        }
        if(name==='Equals'){b=a;a=x}
        const l=style?a?.value:a,r=style?b?.value:b;
        const same=!!(l?.color&&r?.color&&(!style||a.keyword===b.keyword)&&l.offset.x===r.offset.x&&l.offset.y===r.offset.y&&
            l.blurRadius===r.blurRadius&&['r','g','b','a'].every(k=>l.color[k]===r.color[k]));
        return +(name==='op_Inequality'?!same:same);
    }
    function prepareCaption(e,n,alpha){
        const s=e.style,r=e.raw;
        const line=s.unityTextOutlineColor??r.unityTextOutlineColor??clear,ink=Array.isArray(line)?color(...line):line;
        const width=Math.max(0,s.unityTextOutlineWidth??r.unityTextOutlineWidth??0);
        const shade=shadowValue(s.textShadow??r.textShadow),p=shade.offset,c=shade.color;
        const wrap=s.whiteSpace??r.whiteSpace??0;
        const settings=n.label.appearance,params=[wrap,width,ink.r,ink.g,ink.b,ink.a*alpha,p.x,p.y,c.r,c.g,c.b,c.a*alpha,shade.blurRadius];
        if((s.overflow??r.overflow)===1)params.push(1,s.textOverflow??r.textOverflow??0,s.unityTextOverflowPosition??r.unityTextOverflowPosition??0);
        if(!settings||params.length!==settings.length||params.some((v,i)=>v!==settings[i]))n.label.appearance=params;
        // The painted node inherits panel opacity separately. Retain the
        // author's colors so fading a panel never multiplies opacity twice.
        if(width&&ink.a>0||c.a>0){
            const old=n.label.glyphPaint;
            if(!old||old[5]!==ink.a||old[11]!==c.a||params.some((v,i)=>i<13&&i!==5&&i!==11&&old[i]!==v)){
                const raw=n.label.glyphPaint=params.slice(0,13);
                raw[5]=ink.a;raw[11]=c.a;
            }
        }else n.label.glyphPaint=null;
    }
    // Each document has a render subtree, but documents using the same
    // PanelSettings share a public root, focus owner and picking order.
    // Preserve the per-document layout, geometry and render callbacks.
    const displays=new Map();
    const publicPanel=p=>p?.display||p;
    let documentSequence=0;
    function sortDocuments(display){
        if(!display)return;
        const list=display.layers;
        list.sort((a,b)=>a.document.order-b.document.order||a.mountOrder-b.mountOrder);
        // IPanel.visualTree also owns elements with no UIDocument
        // (including GenericDropdownMenu). Keep their public parent,
        // render them above the last document and migrate that draw
        // state if the sorting order or the set of documents changes.
        const roots=display.root.children;
        const overlays=roots.filter(e=>e.parent===display.root&&e.panel?.root!==e);
        const host=list[list.length-1];
        for(const e of overlays){
            if(!host){remove(e);continue}
            if(e.panel===host)continue;
            if(e.node)S.dispose(e.node);
            visit(e,z=>{
                leaveLayout(z);z.panel=host;z.selectorCache=z.placement=null;
                z.node=z.knob=z.track=z.body=z.paint=null;
            });
            host.dirty=true;
        }
        roots.length=0;
        for(const p of list)roots.push(p.root);
        for(const e of overlays)if(e.parent===display.root)roots.push(e);
    }
    function makeDisplay(p){
        const layers=[],root=element({ignore:true,rect:[0,0,p.width,p.height]});
        const display=root.panel={
            root,layers,focus:input.controller(p),
            get document(){return layers[0]?.document},
            get width(){return layers[0]?.width||0},
            get height(){return layers[0]?.height||0},
            get density(){return layers[0]?.density||1},
            get extra(){return layers[0]?.extra},
            set extra(value){for(const layer of layers)layer.extra=value},
            get dirty(){return layers.some(x=>x.dirty||x.updates?.size||x.paintPending)},
            set dirty(value){for(const layer of layers)layer.dirty=value}
        };
        return display;
    }
    function updateDisplay(panel){
        const display=panel.display;
        if(!display||display.layers[0]!==panel)return;
        const {width,height}=panel,root=display.root;
        if(root.local&&root.local.width===width&&root.local.height===height)return;
        root.local=root.bounds={x:0,y:0,width,height};
        root.raw.rect=[0,0,width,height];
    }
    // A nested UIDocument contributes one logical root to its parent, not a
    // second camera layer. Keep its asset and component lifetime independent.
    // The host panel owns picking, focus, layout, scheduling and draw order.
    function ownerOf(c){
        for(let n=S.map[c.$node.parent];n;n=S.map[n.parent]){
            const d=n.document;
            if(d&&!d.renderer&&!n.dead)return d;
        }
        return null;
    }
    function sortInside(c){
        if(!c.root||!c.childDocuments?.size)return;
        const root=c.root;
        const elements=[...c.childDocuments].filter(d=>d.root?.parent===root)
            .sort((a,b)=>a.order-b.order||a.sequence-b.sequence).map(d=>d.root);
        if(!elements.length)return;
        const moving=new Set(elements);
        const author=root.children.filter(e=>!moving.has(e));
        author.splice(Math.min(author.length,c.insertAt),0,...elements);
        root.children.splice(0,root.children.length,...author);
        dirty(root);
    }
    function detachChildren(c){
        if(!c.childDocuments)return;
        for(const child of [...c.childDocuments]){
            if(!child.connected||child.parentUI!==c)continue;
            detachChildren(child);
            child.connected=false;
            if(child.root?.parent)remove(child.root);
        }
    }
    function adopt(c,parent){
        if(c.renderer||parent===c.parentUI)return;
        const root=c.root;
        if(c.connected){
            detachChildren(c);
            if(c.parentUI){
                c.connected=false;
                if(root.parent)remove(root);
            }else{
                depart(c);
                resetDraw(c);
                if(c.panel.collider)panelShape(c.panel,false);
                c.panel.shown=false;
            }
        }
        c.parentUI?.childDocuments?.delete(c);
        c.parentUI=parent;
        if(parent){
            if(!parent.childDocuments)parent.childDocuments=new Set();
            parent.childDocuments.add(c);
        }else if(root){
            // Leaving a nested tree restores the document's own render root.
            if(root.unmountedRaw){root.raw=root.unmountedRaw;root.unmountedRaw=null}
            if(root.style.position!==undefined)delete root.style.position;
            visit(root,e=>{
                e.panel=c.panel;
                if(e.list)lists.attach(e);
                if(scrollers)scrollers.attach(e);
                if(S.panelData)S.panelData.attach(e);
            });
            if(c.space)pendingShapes.add(c.panel);
        }
        c.panel.dirty=true;
    }
    // A transform change notifies the old and new parent documents.
    // Unity reapplies the root class before attaching their children,
    // clearing previous inline dimensions while preserving other styles.
    function resetChildSize(c){
        const e=c?.root;
        if(!e||!c.parentUI||c.renderer)return;
        delete e.style.width;delete e.style.height;
        dirty(e);
    }
    function refreshDocuments(n,previous){
        if(previous!==undefined){
            for(const owner of [previous?.document,S.map[n.parent]?.document]){
                if(owner?.childDocuments)for(const child of owner.childDocuments)resetChildSize(child);
            }
        }
        if(panels.size<2)return;
        for(const p of panels){
            const c=p.document;
            if(c.renderer||c.$node.dead)continue;
            for(let a=c.$node;a;a=S.map[a.parent])if(a===n){
                if(previous!==undefined)resetChildSize(c);
                notifyPanel(c);
                break;
            }
        }
    }
    function childrenChanged(c){
        if(c.childDocuments)for(const d of [...c.childDocuments])notifyPanel(d);
    }
    function attachChild(c){
        const parent=c.parentUI;
        if(!c.asset&&!c.root.raw.type&&c.root.raw.rect){
            c.root.unmountedRaw=c.root.raw;
            c.root.raw={auto:3};
        }
        c.root.style.position=c.position;
        c.connected=true;
        // insert dispatches AttachToPanel once to the whole subtree.
        insert(parent.root,c.root,parent.root.children.length);
        if(c.connected&&c.parentUI===parent)sortInside(parent);
        childrenChanged(c);
    }
    function mount(c){
        const p=c.panel;
        if(!c.settings||c.space||p.display)return;
        let display=displays.get(c.settings);
        if(!display)displays.set(c.settings,display=makeDisplay(p));
        p.display=display;p.focus=display.focus;p.presented=false;
        display.structureChanged=true;
        p.mountOrder??=++documentSequence;
        display.layers.push(p);
        p.root.parent=display.root;
        sortDocuments(display);
        updateDisplay(display.layers[0]);
    }
    function unmount(c){
        const p=c.panel,display=p.display;
        if(!display)return;
        p.display=null;p.focus=null;
        p.paintList?.clear();p.paintPending=false;
        display.structureChanged=true;
        if(p.root?.parent===display.root)p.root.parent=null;
        const i=display.layers.indexOf(p);
        if(i!==-1)display.layers.splice(i,1);
        sortDocuments(display);
        if(display.layers.length){
            updateDisplay(display.layers[0]);
        }else{
            displays.delete(c.settings);
            display.root.panel=null;
        }
    }
    function depart(c){
        const root=c.root;
        detachChildren(c);
        c.connected=false;
        panelChange(root,false);
        visit(root,e=>input.detach(e,true));
        unmount(c);
    }
    function pickDisplay(p,point,all){
        const display=publicPanel(p);
        if(!display.layers)return findAt(display,point,all);
        let hit=null;
        for(let i=display.layers.length-1;i>=0;i--){
            const layer=display.layers[i];
            if(!layer.document.connected)continue;
            const matches=all?[]:null;
            const target=findAt(layer,point,matches);
            if(!all&&target)return target;
            if(matches)for(const match of matches)all.push(match);
            if(!hit)hit=target;
        }
        return hit;
    }
    function connected(c){
        return !!(c?.panel&&c.$enabled&&!c.$node.dead&&S.active(c.$node)&&(!c.renderer||c.settings));
    }
    function notifyPanel(c){
        if(!c.panel||c.rebuilding)return;
        if(!c.renderer){
            const parent=ownerOf(c);
            if(parent!==c.parentUI)adopt(c,parent);
            if(parent){
                if(!parent.connected&&!parent.rebuilding&&connected(parent))notifyPanel(parent);
                if(c.settings!==parent.settings){
                    const before=c.settings;
                    c.settings=parent.settings;
                    changeTheme(c,before?.themeStyleSheet,c.settings?.themeStyleSheet);
                }
            }
        }
        const active=connected(c);
        if(!c.root&&active&&!c.renderer)bindTree(c,c.layout);
        if(!c.root)return;
        if(active&&c.parentUI&&!c.renderer&&!c.parentUI.connected)return;
        if(active===c.connected)return;
        if(!active){
            if(c.renderer)depart(c);
            else unbindTree(c,false);
            return;
        }
        if(!c.renderer&&c.parentUI)return attachChild(c);
        c.connected=true;
        mount(c);
        panelChange(c.root,true);
        if(!c.renderer){childrenChanged(c);return}
        const current=c.root;
        // References resolve before the first UI reload notification. Keep
        // a snapshot so a callback can remove itself or retarget a reference.
        if(c.references)for(const ref of [...c.references])if(ref.panelRenderer===c)resolveReference(ref);
        if(!connected(c)||c.root!==current)return;
        if(c.reload)S.broadcast(c.reload,[c,current]);
        if(c.versioned&&connected(c)&&c.root===current)S.broadcast(c.versioned,[c,current,c.version]);
    }
    function bindTree(c,layout){
        const panel=c.panel;
        c.connected=false;
        c.layout=layout;panel.defaults=layout.defaults;
        c.root=panel.root=element(layout.root||{rect:[0,0,panel.width,panel.height]});
        if(c.asset)visit(c.root,e=>{if(e!==c.root)e.sourceAsset=c.asset});
        if(!c.renderer){c.root.documentOwner=c;c.insertAt=c.root.children.length}
        if(c.renderer){
            c.root.renderer=c;
            c.version=(c.version||1)+1;
            if(c.asset)panel.references=referenceTable(c.root);
            if(c.root.sheets&&c.settings?.themeStyleSheet&&!c.root.sheets.includes(c.settings.themeStyleSheet))c.root.sheets.unshift(c.settings.themeStyleSheet);
        }
        visit(c.root,e=>{e.panel=panel;if(e.list)lists.attach(e);if(scrollers)scrollers.attach(e);if(S.panelData)S.panelData.attach(e)});
        panel.dirty=true;
    }
    function leaveLayout(e){
        // Keep layout readable on a detached element. Its next panel starts
        // a new layout history, even if the final rectangle is identical.
        if(e.panel){
            e.panel.geometry?.delete(e);
            e.panel.paintList?.delete(e);
            e.detachedLayout=true;
        }
    }
    function unbindTree(c,disposing){
        const panel=c.panel,root=panel.root;
        if(!root)return;
        detachChildren(c);
        let attached=c.connected;
        c.connected=false;
        if(!c.renderer){
            // A disabled document still owns references into its detached
            // tree. Destruction or a new asset releases that association.
            if(disposing||connected(c))root.documentOwner=null;
            if(c.parentUI&&root.parent){remove(root);attached=false}
        }
        if(c.renderer){
            if(c.references)for(const ref of [...c.references])if(ref.panelRenderer===c){
                unloadReference(ref);
                if(disposing)c.references.delete(ref);
            }
            panel.references=null;
            root.renderer=null;
        }
        if(attached)panelChange(root,false);
        for(const item of scheduled)if(item.e.panel===panel)scheduled.delete(item);
        visit(root,transitions.detach);
        if(filters)visit(root,filters.forget);
        visit(root,e=>{
            input.detach(e,!c.renderer);
            if(motion)motion.release(e);
            if(e.list)lists.detach(e);
            if(scrollers)scrollers.detach(e);
            if(S.panelData)S.panelData.detach(e);
            leaveLayout(e);
            e.released=!!c.renderer;e.scratch=null;e.selectorCache=null;e.placement=null;e.panel=null;e.node=e.knob=e.track=e.body=e.paint=null;
        });
        unmount(c);
        if(panel.draw)S.dispose(panel.draw);
        panel.draw=null;panel.focus=null;panel.shown=false;
        c.root=panel.root=null;
    }
    function replaceTree(c,asset,force=false){
        if(!force&&asset===c.asset)return;
        if(c.rebuilding){c.nextAsset=asset;return}
        c.rebuilding=true;
        try{
            unbindTree(c,false);
            c.asset=asset;
            const layout=asset?.layout||{},p=c.panel;
            p.width=(c.space?.mode&&c.space.width)||layout.width||p.width;
            p.height=(c.space?.mode&&c.space.height)||layout.height||p.height;
            bindTree(c,layout);
        }finally{c.rebuilding=false}
        if(c.nextAsset!==undefined){
            const next=c.nextAsset;
            delete c.nextAsset;
            if(next!==asset){replaceTree(c,next);return}
        }
        notifyPanel(c);
    }
    function changeTheme(c,before,after){
        const root=c.root;
        if(root?.sheets){
            const i=before?root.sheets.indexOf(before):-1;
            if(i!==-1)root.sheets.splice(i,1);
            if(after&&!root.sheets.includes(after))root.sheets.unshift(after);
            dirty(root);
        }
        if(c.panel)c.panel.dirty=true;
    }
    function renderCall(name,x,a,param){
        const k=name.slice(4);
        if(name==='FindPanelRenderer'){
            for(let e=a;e;e=e.parent)if(e.renderer)return e.renderer;
            return null;
        }
        if(name==='RegisterUIReloadCallback'||name==='UnregisterUIReloadCallback'){
            if(!a)throw S.exception('callback','System.ArgumentNullException');
            const versioned=param!==api+'PanelRenderer+UIReloadCallback';
            const key=versioned?'versioned':'reload',remove=name.startsWith('Unregister');
            x[key]=S.combine(x[key],a,remove);
            if(!remove&&x.connected)S.broadcast(a,versioned?[x,x.root,x.version]:[x,x.root]);
            return;
        }
        if(name==='set_visualTreeAsset')return replaceTree(x,a);
        if(name==='set_panelSettings'){
            if(!x.renderer&&x.parentUI)a=x.parentUI.settings;
            if(x.settings===a)return;
            const before=x.settings;
            if(x.connected)depart(x);
            x.settings=a;
            adaptPanel(x,a);
            x.panel.extra=null;
            changeTheme(x,before?.themeStyleSheet,a?.themeStyleSheet);
            notifyPanel(x);return;
        }
        if(name.startsWith('get_')){
            if(k==='panelSettings')return x.settings;
            if(k==='visualTreeAsset')return x.asset;
            const space=x.space||x.placement;
            if(k==='worldSpaceSize')return v2(space?.width??x.panel.width,space?.height??x.panel.height);
            if(k==='worldSpaceSizeMode')return space?.mode||0;
            if(k==='pivot')return space?.pivot||0;
            return copy(x[k]);
        }
        if(k==='worldSpaceSize'||k==='worldSpaceSizeMode'||k==='pivot'){
            const size=x.space||(x.placement||(x.placement={}));
            if(k==='worldSpaceSize'){size.width=a.x;size.height=a.y}
            else size[k==='worldSpaceSizeMode'?'mode':'pivot']=a;
            const layout=x.asset?.layout;
            x.panel.width=(size.mode&&size.width)||layout?.width||x.panel.width;
            x.panel.height=(size.mode&&size.height)||layout?.height||x.panel.height;
        }else x[k]=copy(a);
        x.panel.dirty=true;
    }
    function remove(e){
        if(!e.parent||e.removing)return;
        e.removing=true;
        const parent=e.parent;
        const index=parent.children.indexOf(e);
        if(index<0){e.removing=false;return}
        panelChange(e,false);
        const at=parent.children.indexOf(e);
        if(at===-1){e.removing=false;return}
        parent.children.splice(at,1);
        dirty(parent);
        if(e.node)S.dispose(e.node);
        visit(e,transitions.detach);
        if(filters)visit(e,filters.forget);
        visit(e,z=>{input.detach(z,true);if(motion)motion.release(z);if(z.list)lists.detach(z);if(scrollers)scrollers.detach(z);if(S.panelData)S.panelData.detach(z);leaveLayout(z);z.placement=null;z.panel=null;z.node=z.knob=z.track=z.body=z.paint=null});
        e.parent=e.logicalOwner=null;e.removing=false;
        if(tabs)tabs.removed(parent,e);
        if(groups&&parent.optionsOwner)groups.refresh(parent.optionsOwner,false);
    }
    // Store only delegated parents. Layout, selectors and Hierarchy use
    // the physical tree. VisualElement.parent returns the owner whose
    // Add/Insert delegated to a separate content container.
    const logicalParent=e=>e.logicalOwner?.content===e.parent&&e.parent?e.logicalOwner:e.parent;
    function insert(parent,e,index,owner=parent){
        if(e?.removing)throw S.exception('Reparenting an element while it detaches');
        if(!e||inTree(e,parent))throw S.exception('Cannot create a cycle in a visual tree');
        if(index<0||index>parent.children.length)throw S.exception('Child index out of bounds');
        remove(e);
        parent.children.splice(index,0,e);e.parent=parent;
        e.logicalOwner=owner===parent?null:owner;
        const display=parent.panel?.layers?parent.panel:null;
        const layer=display?display.layers[display.layers.length-1]:parent.panel;
        const theme=layer?.document?.asset?.theme;
        const variant=e.variants?.[theme];
        function apply(z,raw){
            if(!raw)return;
            z.raw=z===e?{...raw,clone:true}:raw;
            if(z.children.length===raw.children?.length)z.children.forEach((child,i)=>apply(child,raw.children[i]));
        }
        if(variant)apply(e,variant);
        visit(e,z=>{z.panel=layer;if(z.list&&z.panel)lists.attach(z);if(scrollers&&z.panel)scrollers.attach(z);if(S.panelData)S.panelData.attach(z)});
        e.dynamic=true;
        if(tabs)tabs.added(parent,e);
        if(parent.splitOwner&&parent.splitOwner.split.collapsed!==-1)
            panes.collapse(parent.splitOwner,parent.splitOwner.split.collapsed);
        if(e.parent!==parent)return;
        panelChange(e,true);
        dirty(parent);
    }
    const selectors=polyPanelQuery(S,api,short,enabled,read,styleText,scrollers,styles?.hasState);
    // Dropdowns are panel overlays. A child of the input would inherit its
    // overflow mask and any ScrollViews containing the original field.
    function dropdown(field,select){
        const panel=field.panel,root=panel?.root;
        if(!root||!field.node||!field.choices.length)return null;
        const anchor=bounds(field),area=bounds(root);
        const width=Math.min(panel.width,Math.max(1,anchor.width));
        const x=clamp(anchor.x,0,panel.width-width);
        const h=Math.max(18,anchor.height,(field.raw.fontSize||13)+6);
        const below=Math.max(0,panel.height-anchor.y-anchor.height),above=Math.max(0,anchor.y);
        const total=field.choices.length*h,up=total>below&&above>below;
        const height=Math.min(total,Math.max(Math.min(h,panel.height),up?above:below),panel.height);
        const y=clamp(up?anchor.y-height:anchor.y+anchor.height,0,panel.height-height);
        const popup=element({name:'unity-base-dropdown',classes:['unity-base-dropdown'],
            position:1,rect:[x-area.x,y-area.y,width,height],ignore:true});
        const view=element({type:api+'ScrollView',classes:['unity-base-dropdown__container-outer'],
            rect:[0,0,width,height],position:1,background:[.1,.12,.16,1]},popup);
        popup.children.push(view);
        const inner=Math.max(1,width-(total>height&&view.scrolling?14:0));
        const options=field.choices.slice();
        for(let index=0;index<options.length;index++){
            const checked=field.index===index;
            const item=element({type:api+'Button',classes:['unity-base-dropdown__item'],
                text:String(options[index]??''),fontSize:field.raw.fontSize||13,align:3,
                position:1,rect:[0,index*h,inner,h],background:checked?[.08,.35,.43,1]:[.1,.14,.2,1],
                color:white},view);
            item.dropdownSelect=()=>{
                if(popup.panel!==panel||field.panel!==panel)return;
                const current=field.choices;
                const i=current[index]===options[index]?index:current.indexOf(options[index]);
                select(i);
            };
            view.children.push(item);
        }
        if(height<total&&field.index>=0)view.pendingScroll=v2(0,clamp(h*(field.index+1)-height,0,total-height));
        insert(root,popup,root.children.length);
        return {
            contains(n){
                for(;n;n=S.map[n.parent])if(n.element&&inTree(popup,n.element))return true;
                return false;
            },
            close(){remove(popup)}
        };
    }
    function control(c,event,args){
        const e=c.element;
        if(e?.ownerBar)return scrollers.signal(e,event,args);
        if(e?.entry){
            if(event==='onEndEdit')fields.ended(e);
            return;
        }
        if(!e||!enabled(e))return;
        if(event==='onClick'){
            const choose=e.clickEvent?.defaultPrevented?null:e.dropdownSelect;
            input.activate(e);
            if(choose)choose();
        }
        if(event==='onValueChanged'&&groups&&(e.kind==='RadioButton'||e.kind==='Toggle')){
            if(groups.pointer(e))change(e,e.kind==='RadioButton'?1:args[0],true);
            c.value=e.value;
            return;
        }
        if(event==='onValueChanged')change(e,e.enumOptions?e.enumOptions[args[0]]:e.kind==='DropdownField'?e.choices[args[0]]:args[0],true);
    }
    // A field owns its validators. Mutations during a callback take effect
    // at the next write, and nested IgnoreValidation scopes restore the
    // previous state even when validation throws.
    function validate(e,value){
        const handlers=e.validators;
        if(e.skipValidation||!handlers?.length)return value;
        for(const callback of handlers.slice())value=S.broadcast(callback,[copy(value)]);
        return value;
    }
    function fieldInput(e,child){
        if(child&&child===e.fieldBody)return;
        remove(e.fieldBody);
        if(!child)child=element({type:api+'VisualElement'});
        child.classes.add('unity-base-field__input');
        child.focusable=true;
        e.fieldBody=child;
        insert(e,child,e.children.length);
    }
    function customValue(e,value,notify){
        const info=e.customField;
        const overrides=slot=>slot>=0&&S.overridden(slot,e);
        const invoke=(slot,...args)=>S.run(S.method(slot,e),[e,...args]);
        if(!notify){
            e.value=copy(validate(e,value));
            dirty(e,'repaint');
            if(e.mixed&&overrides(info.mixed))invoke(info.mixed);
            return;
        }
        if(!e.mixed&&(overrides(info.equals)?invoke(info.equals,copy(value)):S.boxes.equal(e.value,value)))return;
        const previousValue=copy(overrides(info.before)?invoke(info.before):e.value);
        if(overrides(info.setter))invoke(info.setter,copy(value));
        else customValue(e,value,false);
        setMixed(e,false);
        if(e.panel)emit(e,'Change',{previousValue,newValue:copy(e.value),valueType:info.type},true);
        S.panelData?.changed(e,'value');
    }
    function change(e,value,notify){
        if(groups&&(e.foldParent||e.kind==='Foldout'||e.kind==='RadioButton'||e.kind==='RadioButtonGroup'))
            return groups.assign(e,value,notify);
        if(e.options&&tabs)return tabs.assign(e,value,notify);
        if(e.customField)return customValue(e,value,notify);
        if(e.entry)return fields.set(e,value,notify);
        if(e.ownerBar&&e.kind==='Slider')return scrollers.set(e.ownerBar,value,notify);
        if(e.range)return ranges.set(e,value,notify);
        if(e.kind==='Toggle')value=+!!value;
        if(e.kind==='DropdownField')e.index=e.choices.indexOf(value);
        const old=e.value;
        if(e.enumOptions){
            if(S.boxes.equal(old,value)&&!e.mixed)return;
            e.index=e.enumOptions.findIndex(option=>S.boxes.equal(option,value));
        }else if(old===value&&!e.mixed)return;
        if(e.validators?.length){
            value=validate(e,value);
            if(e.enumOptions)e.index=e.enumOptions.findIndex(option=>S.boxes.equal(option,value));
            if(e.kind==='DropdownField')e.index=e.choices.indexOf(value);
        }
        if(e.mixed&&notify)setMixed(e,false);
        if(e.kind==='Toggle')e.checkedState=undefined;
        // A changed field requests fresh content even if the current
        // layout and its resolved styles have the same dimensions.
        e.repaint=true;
        e.value=value;dirty(e);
        if(notify){
            if(S.panelData)S.panelData.changed(e,'value');
            emit(e,'Change',{previousValue:old,newValue:value});
        }
    }
    // A listener can handle a picked descendant even when that child
    // has no listener of its own. Preserve the leaf as event.target
    // without adding a focusable button to the tab sequence.
    function pointerHandler(e){
        return !!(e.divider||e.helpLink?.linkHref||e.tabHit||e.tabStep||e.manipulators?.length)||Object.keys(e.handlers).some(name=>
            (name==='Click'||name==='Wheel'||name.startsWith('Pointer')||name.startsWith('Mouse'))&&e.handlers[name].length);
    }
    function inheritedPointer(e){
        for(let p=e.parent;p;p=p.parent)if(pointerHandler(p))return true;
        return false;
    }
    function refreshPointer(e){
        const n=e.node;
        if(!n)return;
        if(!e.entry&&!e.list&&!e.row&&!['Button','Toggle','RadioButton','DropdownField','EnumField','Slider','SliderInt','MinMaxSlider','ScrollView'].includes(e.kind))
            S.ui.target(n,!e.ignore&&(pointerHandler(e)||inheritedPointer(e)));
        for(const child of e.children)refreshPointer(child);
    }
    function opts(e){
        const type=e.entry?'InputField':{Button:'Button',Slider:'Slider',SliderInt:'Slider',MinMaxSlider:'Slider',Toggle:'Toggle',RadioButton:'Toggle',DropdownField:'Dropdown',EnumField:'Dropdown'}[e.kind];
        if(!type&&!e.row&&!pointerHandler(e))return null;
        const value=menu(e)?e.index:e.kind==='MinMaxSlider'?e.value.x:e.value;
        return {type:'UI.'+(type||'Button'),value,min:e.low,max:e.high,direction:e.raw.vertical?2:0,
            whole:e.kind==='SliderInt',options:menu(e)?e.choices:null,panel:unit.mesh,
            fade:.075,colors:[white,[.8,1,.92,1],[.55,.96,.77,1],[.55,.56,.6,.6],white]};
    }
    const rawPart=()=>({mesh:unit.mesh,color:clear,transparent:true,overlay:true});
    function draw(e,parent){
        const c=opts(e);
        // BaseField roots ignore picking in Unity. Their generated input
        // children own the hit. The portable control replaces those children.
        const field=c&&['UI.Slider','UI.Toggle','UI.Dropdown','UI.InputField'].includes(c.type);
        const raw={name:e.name||e.kind,parent:parent.id,layer:e.panel.document.space?e.panel.document.$node.layer:0,kind:'UI.Image',rect:[-.5,-.5,1,1],
            ui:{ray:!!c&&(!e.ignore||!!field||!!e.row)||!e.ignore&&inheritedPointer(e),base:[-.5,-.5,1,1],control:c,alignment:e.raw.align??4,plain:e.raw.plain,toolkit:true},
            parts:[rawPart()]};
        if(e.kind==='ScrollView'||e.list){
            raw.ui.mask={enabled:true};raw.ui.ray=true;
            raw.ui.scroll={bars:[0,0],movementType:2,inertia:true,decelerationRate:.135,elasticity:.1,scrollSensitivity:18};
        }
        if(e.parent?.fieldBody===e&&e.parent.entry)raw.ui.mask={enabled:true};
        if(isText(e)&&!e.fieldBody)raw.label={text:e.text,size:e.raw.fontSize||16,color:e.raw.color||white};
        const n=e.node=S.makeNode(raw);n.element=e;
        if(c){c.target=n.id;n.control.element=e}
        if(e.entry)fields.draw(e);
        if(n.scroll){
            const viewport=e.scrolling?scrollers.clip(e):n;
            const body=e.body=S.makeNode({name:'Content',parent:viewport.id,rect:[0,0,1,1],ui:{toolkit:true,pivot:[0,1]}});
            n.scroll.config.content=body.id;
        }
        S.ui.hydrate(n);
        if(e.range)ranges.draw(e,n);
        return n;
    }
    const whole=()=>({x:0,y:0,width:1,height:1});
    const imageKey=image=>image?.$type===api+'VectorImage'?'vectorImage':image?.$type==='Sprite'?'sprite':'image';
    const selected=e=>e.image===undefined?e.initialImage:e.image;
    function region(e){
        const img=selected(e),cur=e.uv||whole();
        if(!img||img.$type==='Sprite')return {x:0,y:0,width:0,height:0};
        const w=img.sourceWidth||img.width||0,h=img.sourceHeight||img.height||0;
        return {x:cur.x*w,y:(1-cur.y-cur.height)*h,width:cur.width*w,height:cur.height*h};
    }
    function setRegion(e,r){
        const img=selected(e);
        if(img?.$type==='Sprite'){S.adapter.log?.('Cannot set sourceRect on a sprite image');return}
        const w=img?.sourceWidth||img?.width,h=img?.sourceHeight||img?.height;
        e.uv=w&&h?{x:r.x/w,y:1-(r.height+r.y)/h,width:r.width/w,height:r.height/h}:whole();
        dirty(e);
    }
    function background(asset){
        if(asset?.$type===api+'Background'||asset?.sprite||asset?.vectorImage||asset?.renderTexture||asset?.texture&&!asset?.$asset)return asset;
        const b={$type:api+'Background',$struct:true};
        if(asset)b[asset.$type==='Sprite'?'sprite':asset.$type===api+'VectorImage'?'vectorImage':asset.$type==='RenderTexture'?'renderTexture':'texture']=asset;
        return b;
    }
    function graphic(e){
        const value=e.style.backgroundImage??e.image;
        if(value===undefined)return e.raw.graphic;
        if(!value)return null;
        if(value.$type===api+'VectorImage'||value.vectorImage)return null;
        const tex=value.$type==='Sprite'?value:value.texture||value.sprite||value.renderTexture||value;
        if(tex.$type==='Sprite')return {mesh:tex.quad??unit.mesh,texture:tex.texture};
        if(tex.id)return {mesh:unit.mesh,texture:tex.id};
        return null;
    }
    const sides=['Top','Right','Bottom','Left'],corners=['TopLeft','TopRight','BottomRight','BottomLeft'];
    const borderWidth=sides.map(k=>'border'+k+'Width'),borderColor=sides.map(k=>'border'+k+'Color');
    const borderRadius=corners.map(k=>'border'+k+'Radius');
    function edgeSize(e,key,w,h){
        const value=size(e.style[key]??e.raw[key],w,0);
        return Math.max(0,key.endsWith('Radius')?Math.min(value,Math.min(w,h)*.5):value);
    }
    function roundedEdge(e,part,w,h,alpha,graphic,shade){
        const n=e.node;
        const value=e.style.backgroundImage;
        const fill=surfaces&&!graphic&&(value==null?e.raw.gradient&&surfaces.gradient(e.raw.gradient):value.gradient);
        const gradient=fill?.stops?.length?fill:null;
        const shadow=surfaces&&(e.style.boxShadow||e.raw.boxShadow&&surfaces.shadow(e.raw.boxShadow));
        const drop=shadow?.color?.a>0&&(shadow.offset.x||shadow.offset.y||shadow.blurRadius||shadow.spreadRadius)?shadow:null;
        const styled=gradient||drop||borderRadius.some(k=>e.style[k]||e.raw[k])||borderWidth.some(k=>e.style[k]||e.raw[k]);
        function clearEdge(){
            if(!e.edge)return;
            e.edge=null;n.parts.length=1;part.picture=null;n.ui.painted=false;
        }
        if(!styled||!(w>0&&h>0)){clearEdge();return}
        const widths=borderWidth.map(k=>edgeWidth(e,k)),radii=borderRadius.map(k=>edgeSize(e,k,w,h));
        if(!gradient&&!drop&&widths.every(x=>!x)&&radii.every(x=>!x)){clearEdge();return}
        const colors=borderColor.map(k=>{const c=e.style[k]??e.raw[k]??clear;return Array.isArray(c)?c:ar(c)});
        const uv=part.uv||[1,1,0,0];
        const signature=[w,h,...widths,...radii,...colors.flat(),...uv,...n.rect];
        const tint=e.style.unityBackgroundImageTintColor||e.tint||e.raw.tint||white;
        if(gradient){
            signature.push('fill',...surfaces.signature(gradient),...shade,...(Array.isArray(tint)?tint:ar(tint)));
            part.color=color(1,1,1,alpha);
        }
        if(drop)signature.push('shadow',...surfaces.signature(drop));
        if(e.edge&&signature.length===e.edge.length&&signature.every((v,i)=>v===e.edge[i])){
            if(n.parts[1])n.parts[1].color.a=alpha;
            return;
        }
        const {outer,inner,which,t,r,b,l}=S.ui.outline(w,h,widths,radii);
        if(backgrounds)e.outline=outer;
        const base={stride:8,vertices:[],indices:[]},edge={stride:12,vertices:[],indices:[]};
        function vertex(batch,p,c){
            const x=p[0]-w*.5,y=h*.5-p[1],data=batch.vertices,i=data.length/batch.stride;
            const a=(x-n.rect[0])/(n.rect[2]||1),b=(y-n.rect[1])/(n.rect[3]||1);
            data.push(x,y,0,0,0,1,a*uv[0]+uv[2],b*uv[1]+uv[3]);
            if(c)data.push(c[0],c[1],c[2],c[3]);
            return i;
        }
        const tri=S.ui.triangle;
        if(gradient){
            base.stride=12;
            surfaces.fill({batch:base,vertex,tri},outer,gradient,w,h,shade,tint);
        }else{
            vertex(base,[w*.5,h*.5]);
            for(const p of outer)vertex(base,p);
        }
        if(drop)surfaces.shade({batch:edge,vertex,tri},drop.inset?inner:outer,w,h,radii,drop,[t,r,b,l]);
        for(let i=0;i<outer.length;i++){
            const j=(i+1)%outer.length,side=which[i],c=colors[side];
            if(!gradient)tri(base,0,i+1,j+1);
            if(widths[side]<=0||c[3]<=0)continue;
            const a=vertex(edge,outer[i],c),d=vertex(edge,outer[j],c),g=vertex(edge,inner[j],c),f=vertex(edge,inner[i],c);
            tri(edge,a,d,g);tri(edge,a,g,f);
        }
        n.ui.painted=true;e.edge=signature;part.picture=base;
        if(backgrounds)e.edgeBase=base;
        if(edge.indices.length)n.parts[1]={...rawPart(),color:color(1,1,1,alpha),picture:edge};
        else n.parts.length=1;
    }
    function clipping(e,n,w){
        if(!S.ui.clipping||e.body)return;
        const crop=(e.style.overflow??e.raw.overflow)===1;
        if(!crop&&!n.ui.mask)return;
        if(!n.ui.mask)S.ui.clipping.attach(n,n.ui);
        const m=n.ui.mask;
        m.component.$enabled=crop;
        const content=(e.style.unityOverflowClipBox??e.raw.unityOverflowClipBox)===1;
        const p=content?spacing(e,'padding',w):zeros;
        const edges=e.style,raw=e.raw;
        m.padding[0]=p[0]+(edges.borderLeftWidth??raw.borderLeftWidth??0);
        m.padding[1]=p[3]+(edges.borderBottomWidth??raw.borderBottomWidth??0);
        m.padding[2]=p[2]+(edges.borderRightWidth??raw.borderRightWidth??0);
        m.padding[3]=p[1]+(edges.borderTopWidth??raw.borderTopWidth??0);
    }
    function imageSize(tex){
        const a=tex?.texture||tex?.sprite||tex?.renderTexture||tex?.vectorImage||tex;
        if(a?.$type===api+'VectorImage'&&a.size)return [a.size.x,a.size.y];
        return a?.rect?.slice(2)||[a?.sourceWidth||a?.width||0,a?.sourceHeight||a?.height||0];
    }
    // Texture UVs are bottom-up. Retain one continuous mesh at the corner
    // seams and shrink opposing margins together on undersized controls.
    function slicedBackground(e,part,w,h,graphic){
        const n=e.node;
        const source=e.style.backgroundImage??e.image;
        const sides=['Left','Bottom','Right','Top'];
        const insets=sides.map(side=>Math.max(0,e.style['unitySlice'+side]??e.raw['unitySlice'+side]??0));
        const scale=Math.max(0,e.style.unitySliceScale??e.raw.unitySliceScale??1);
        const dims=source?imageSize(source):e.raw.imageSize;
        if(backgrounds&&graphic&&dims?.[0]&&dims[1]&&w>0&&h>0&&
            backgrounds.paint(e,part,w,h,dims,insets,scale,part.uv||[1,1,0,0])){
            e.slice=null;return;
        }
        if(e.tileStamp){
            e.tileStamp=null;n.ui.painted=!!e.edge;
            part.picture=e.edge?e.edgeBase:null;
        }
        if(e.edge){e.slice=null;return}
        if(!graphic||!dims?.[0]||!dims[1]||!w||!h||!scale||!insets.some(Boolean)){
            if(e.slice){part.picture=null;e.slice=null;n.ui.painted=false}
            return;
        }
        const uv=part.uv||[1,1,0,0];
        const stamp=[w,h,scale,...insets,...dims,...uv];
        if(e.slice&&stamp.every((v,i)=>v===e.slice[i]))return;
        const batch={stride:8,vertices:[],indices:[]};
        function band(len,px,l,r){
            const src=Math.min(1,px/(l+r||1)),dst=Math.min(scale,len/(l+r||1));
            return {p:[0,l*dst,len-r*dst,len],uv:[0,l*src/px,1-r*src/px,1]};
        }
        const x=band(w,dims[0],insets[0],insets[2]),y=band(h,dims[1],insets[1],insets[3]);
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){
            batch.vertices.push(x.p[i]-w*.5,y.p[j]-h*.5,0,0,0,1,x.uv[i]*uv[0]+uv[2],y.uv[j]*uv[1]+uv[3]);
            if(i&&j&&x.p[i]>x.p[i-1]&&y.p[j]>y.p[j-1]){
                const k=j*4+i;
                batch.indices.push(k-5,k-1,k,k-5,k,k-4);
            }
        }
        n.ui.painted=true;e.slice=stamp;part.picture=batch;
    }
    function paint(e,parent,w,h,alpha,order){
        const n=e.node||draw(e,parent),style=e.style,raw=e.raw;
        n.rect=[-w/2,-h/2,w,h];
        n.order=order;n.ui.order=order;
        if(filters)filters.place(e);
        const part=n.parts[0],bg=graphic(e);
        part.mesh=bg?.mesh??unit.mesh;part.texture=bg?.texture;
        if(e.kind==='Image'||bg||part.uv){
            const img=style.backgroundImage??e.image;
            const mode=e.kind==='Image'?e.scaleMode??raw.scaleMode??2:
                backgrounds&&(style.backgroundSize||raw.backgroundSize||style.backgroundPositionX||style.backgroundPositionY||
                    raw.backgroundPositionX||raw.backgroundPositionY||style.backgroundRepeat||raw.backgroundRepeat)?0:
                style.unityBackgroundScaleMode??raw.unityBackgroundScaleMode??0;
            const uv=e.uv||whole();
            const dims=!img&&raw.imageSize||imageSize(img);
            const iw=Math.abs(dims[0]*uv.width),ih=Math.abs(dims[1]*uv.height);
            let sx=1,sy=1;
            if(bg&&iw>0&&ih>0&&w>0&&h>0){
                if(mode===2){
                    const fit=Math.min(w/iw,h/ih),dw=iw*fit,dh=ih*fit;
                    n.rect=[-dw/2,-dh/2,dw,dh];
                }else if(mode===1){
                    const fill=Math.max(w/iw,h/ih);
                    sx=w/(iw*fill);sy=h/(ih*fill);
                }
            }
            const ox=uv.x+uv.width*(1-sx)*.5,oy=uv.y+uv.height*(1-sy)*.5;
            sx*=uv.width;sy*=uv.height;
            if(!part.uv||part.uv[0]!==sx||part.uv[1]!==sy||part.uv[2]!==ox||part.uv[3]!==oy)part.uv=[sx,sy,ox,oy];
        }
        let shade=bg?style.unityBackgroundImageTintColor||e.tint||raw.tint||white:style.backgroundColor||raw.background;
        if(e.row&&e.skin?.backgroundColor==null){
            if(e.row.over)shade=[.08,.54,.75,1];
            else if(e.row.dragging)shade=[.12,.39,.62,.75];
            else if(e.row.selected)shade=[.066,.35,.51,1];
            else if(!shade||!shade[3])shade=e.row.alternate?[.2,.28,.36,.48]:[.09,.14,.19,.4];
        }
        // A handler makes a plain element pickable. It must not add a
        // button backplate under transparent custom artwork.
        if(!shade)shade=['Button','DropdownField','EnumField','Toggle','RadioButton'].includes(e.kind)?[.13,.19,.27,1]:clear;
        if(!Array.isArray(shade))shade=ar(shade);
        part.color=color(shade[0],shade[1],shade[2],shade[3]*alpha);
        if(S.doc.panelMaterials)surfaces.paintMaterial(e,n,!!bg,shade,alpha,w,h);
        roundedEdge(e,part,w,h,alpha,bg,shade);
        if(e.edge&&!backgrounds)e.slice=null;
        else if(e.slice||bg||e.tileStamp)slicedBackground(e,part,w,h,bg);
        clipping(e,n,w);
        if(n.label){
            n.ui.alignment=style.unityTextAlign??raw.align??4;
            const source=style.color||raw.color||white,ink=Array.isArray(source)?source:ar(source);
            n.label.color=color(ink[0],ink[1],ink[2],ink[3]*alpha);
            n.label.size=dimensionStyle(e,'fontSize',true)||16;
            prepareCaption(e,n,alpha);
            if(surfaces){
                const f=style.unityFontDefinition;
                n.label.face=f?.font||f?.fontAsset?.panelSource||f?.fontAsset?.sourceFontFile||f?.fontAsset?.m_SourceFontFile||style.unityFont||
                    (!f&&style.unityFont===undefined&&S.typography?.fonts[raw.panelFont])||null;
                n.label.letterSpacing=dimensionStyle(e,'letterSpacing',true);
            }
            const fontStyle=style.unityFontStyleAndWeight??raw.fontStyle??0;
            n.label.weight=(fontStyle&1)?700:400;n.label.italic=!!(fontStyle&2);
            n.label.text=e.helpLink?(e.helpLink.linkText||e.helpLink.linkHref):menu(e)?menuText(e):e.kind==='Toggle'?(e.value?'✓  ':'○  ')+e.text:e.text;
            if(e.editOwner)fields.paintText(e,n,w,h,order);
            else{
                if(textSelection)textSelection.draw(e,n);
                if(metrics&&(e.kind==='Label'||e.kind==='TextElement'||e.kind==='Button'))metrics.draw(e,n.label,w,h);
            }
        }
        if(n.control){
            if(e.kind==='Slider'||e.kind==='SliderInt')n.control.direction=raw.vertical?2:0;
            n.control.interactable=enabled(e);n.control.min=e.low;n.control.max=e.high;
            n.control.value=e.entry?e.text:menu(e)?e.index:e.kind==='MinMaxSlider'?e.value.x:e.value;
            if(menu(e))n.control.options=e.choices;
        }
        if(e.fieldLabel)sizeField(e,w,h);
        if(e.entry)fields.paint(e,w,h,alpha,order);
        if(e.list)lists.frame(e,w,h,alpha,order);
        if(e.range)ranges.paint(e,n,w,h,alpha,order);
        return n;
    }
    // Preserve the measured Yoga result where possible. For branches with
    // inserted children, propagate the new intrinsic size up the layout and
    // redistribute the delta across siblings using their original flex grow.
    // New children have no measured positions. Break complete rows/columns
    // using the panel's available main axis, then apply justify and alignment.
    function scaled(e,x){
        const d=e.panel?.density;
        return d?Math.fround(Math.floor(Math.fround(x*d)+.5001)/d):x;
    }
    function edgeWidth(e,key){
        const d=e.panel?.density,t=number(e.style[key]??e.raw[key]??0);
        // A nonzero border takes at least one device pixel.
        return t>0?Math.max(d?Math.fround(1/d):0,scaled(e,t)):0;
    }
    function spacing(e,k,extent){
        const s=e.style,raw=e.raw[k]||zeros;
        if(e.boxCache)return edges.map((edge,i)=>scaled(e,size(e.boxCache[k+edge]??s[k+edge],extent??e.parent?.bounds.width??0,raw[i])));
        const a=s[k+'Left'],b=s[k+'Top'],c=s[k+'Right'],d=s[k+'Bottom'];
        if(a==null&&b==null&&c==null&&d==null)return raw;
        const width=extent??e.parent?.bounds.width??0;
        return [scaled(e,size(a,width,raw[0])),scaled(e,size(b,width,raw[1])),scaled(e,size(c,width,raw[2])),scaled(e,size(d,width,raw[3]))];
    }
    const edges=['Left','Top','Right','Bottom'];
    function contentInsets(e,width){
        const pad=spacing(e,'padding',width);
        return edges.map((side,i)=>{
            const key='border'+side+'Width';
            return pad[i]+edgeWidth(e,key);
        });
    }
    function gap(e,axis,dims){
        const key=axis?'rowGap':'columnGap';
        return Math.max(0,size(e.style[key]??e.raw[key],dims[axis],0));
    }
    function ratio(c){
        const value=c.style.aspectRatio??c.raw.aspectRatio;
        return value>0&&Number.isFinite(value)?value:0;
    }
    function automatic(c,axis){
        const value=c.style[axis?'height':'width'];
        if(value!=null)return value.keyword===2||value.unit===2;
        return c.raw.auto==null?!c.raw.rect?.[axis+2]:!!(c.raw.auto&(1<<axis));
    }
    const lower=['minWidth','minHeight'],upper=['maxWidth','maxHeight'];
    function constrained(e,axis,span,length){
        const min=size(e.style[lower[axis]]??e.raw[lower[axis]],span,0);
        const max=size(e.style[upper[axis]]??e.raw[upper[axis]],span,Infinity);
        return Math.max(0,min,Math.min(max,length));
    }
    function reverseAxis(p,i){
        const dir=p?.style.flexDirection??p?.raw.direction??0;
        return dir===(i?1:3);
    }
    function relativeInset(e,i,span){
        const a=e.raw.anchors;
        const near=i?'top':'left',far=i?'bottom':'right';
        const lead=size(e.style[near]??a?.[near],span,NaN);
        const trail=size(e.style[far]??a?.[far],span,NaN);
        if(Number.isFinite(trail)&&(!Number.isFinite(lead)||reverseAxis(e.parent,i)))return -trail;
        return Number.isFinite(lead)?lead:0;
    }
    // Resolved right and bottom refer to the layout engine's stored
    // trailing offsets. Only a reversed main axis recomputes that offset
    // from the unrounded border box. A forward axis retains the trailing
    // margin and relative displacement, even on an absolute child.
    function trailingInset(e,i,pw,ph){
        if(!e.parent||e.noLayout)return 0;
        const w=e.placement?.pw??pw,h=e.placement?.ph??ph;
        if(reverseAxis(e.parent,i)&&e.reverseInset!=null)return e.reverseInset;
        const pad=contentInsets(e.parent,e.parent.placement?.pw??pw);
        const span=Math.max(0,(i?h:w)-pad[i]-pad[i+2]);
        return spacing(e,'margin',Math.max(0,w-pad[0]-pad[2]))[i+2]+relativeInset(e,i,span);
    }
    // Yoga resolves absolute insets and percentage lengths inside the
    // parent's borders. Padding applies when neither edge is specified.
    // Keep authored pixel dimensions until a live style replaces them.
    function absoluteBox(e,pw,ph,w,h,x,y){
        const p=e.parent,style=e.style,a=e.raw.anchors||{},margin=spacing(e,'margin',pw);
        const side=i=>{
            const key='border'+edges[i]+'Width';
            return edgeWidth(p,key);
        };
        const result=[x,y,w,h],aspect=ratio(e),padding=contentInsets(e,pw);
        // Paired insets supply a definite dimension. An absolute box with
        // no definite axis starts from its measured content, not the
        // implicit width of the enclosing panel.
        const definite=i=>!automatic(e,i)||Number.isFinite(size(style[i?'top':'left']??a[i?'top':'left'],i?ph:pw,NaN))&&
            Number.isFinite(size(style[i?'bottom':'right']??a[i?'bottom':'right'],i?ph:pw,NaN));
        const derived=aspect&&definite(0)!==definite(1)?(definite(0)?1:0):-1;
        if(aspect&&!definite(0)&&!definite(1)&&!e.children.length&&!e.image&&!isText(e)){
            result[2]=e.raw.rect?.[2]||0;result[3]=e.raw.rect?.[3]||0;
        }
        for(let pass=0;pass<2;pass++){
            const i=derived===0?1-pass:pass;
            const total=i?ph:pw,near=side(i),far=side(i+2),span=Math.max(0,total-near-far);
            const start=i?'top':'left',end=i?'bottom':'right',dimension=i?'height':'width';
            const lead=size(style[start]??a[start],span,NaN),trail=size(style[end]??a[end],span,NaN);
            const specified=style[dimension]??a[dimension];
            const wanted=size(specified,span,NaN),m=margin[i]+margin[i+2];
            let length=result[i+2];
            if(i===derived)length=i?result[2]/aspect:result[3]*aspect;
            else if(Number.isFinite(wanted))length=wanted;
            else if(Number.isFinite(lead)&&Number.isFinite(trail)&&automatic(e,i)){
                const outer=span-lead-trail;
                const limit=size(style[upper[i]]??e.raw[upper[i]],span,Infinity);
                length=Math.min(limit,outer)-m;
            }
            length=result[i+2]=Math.max(padding[i]+padding[i+2],constrained(e,i,span,length));
            if(Number.isFinite(lead)&&(!Number.isFinite(trail)||!reverseAxis(p,i)))result[i]=near+lead+margin[i];
            else if(Number.isFinite(trail))result[i]=total-far-trail-margin[i+2]-length;
            else if((e.style.position??e.raw.position)===1&&(e.dynamic||e.raw.auto!=null)){
                const inner=contentInsets(p,pw),dir=p.style.flexDirection??p.raw.direction??0;
                const main=i===(dir>=2?0:1),reverse=main&&dir%2===1;
                const align=style.alignSelf||e.raw.self||p.style.alignItems||p.raw.alignItems||4;
                const justify=p.style.justifyContent??p.raw.justify??0;
                const center=main?justify===1:align===2;
                // An absolute item with neither inset uses the parent's
                // static position, including a reversed cross axis.
                const flipped=(p.style.flexWrap??p.raw.wrap)===2;
                const endAligned=main?(justify===2)!==reverse:(align===3)!==flipped;
                const free=total-inner[i]-inner[i+2]-length-m;
                result[i]=inner[i]+margin[i]+(center?free*.5:endAligned?free:0);
            }
        }
        return result;
    }
    function participates(e){
        const s=e.style;
        return s.aspectRatio!=null||e.raw.aspectRatio!=null||s.flexBasis!=null||s.flexGrow!=null||s.flexShrink!=null||
            s.minWidth!=null||s.maxWidth!=null||s.minHeight!=null||s.maxHeight!=null;
    }
    // Break lines at the hypothetical (clamped) size. Share the free span
    // using each base size, freezing items that hit minimums and maximums.
    // Revisit the remaining items so unused space goes to their siblings.
    function distribute(line,axis,span){
        const items=line.items,grow=line.size<span;
        let pool=span,weight=0,factors=0;
        for(const item of items){
            const {c,basis,m}=item;
            const factor=grow?c.style.flexGrow??c.raw.grow??0:c.style.flexShrink??c.raw.shrink??1;
            const target=item.length-m[axis]-m[axis+2];
            if(!(factor>0)||(grow?basis>target:basis<target)){
                pool-=item.length;continue;
            }
            pool-=basis+m[axis]+m[axis+2];
            item.factor=factor;
            factors+=factor;
            item.weight=grow?factor:factor*basis;
            weight+=item.weight;
        }
        const start=pool;
        for(let count=0;weight>1e-7&&count<=items.length;count++){
            const extra=factors<1&&Math.abs(start*factors)<Math.abs(pool)?start*factors:pool;
            let violation=0;
            for(const item of items)if(item.weight){
                const value=item.basis+extra*item.weight/weight;
                item.size=constrained(item.c,axis,span,value);
                item.violation=item.size-value;
                violation+=item.violation;
                item.length=item.size+item.m[axis]+item.m[axis+2];
            }
            if(Math.abs(violation)<1e-6)break;
            let changed=false;
            for(const item of items)if(item.weight&&item.violation*violation>0){
                pool+=item.basis-item.size;
                weight-=item.weight;
                factors-=item.factor;
                item.weight=0;
                changed=true;
            }
            if(!changed)break;
        }
        line.size=items.reduce((size,item)=>size+item.length,0);
    }
    function flexLines(e,flow,row,extent){
        const a=row?0:1,b=1-a,p=contentInsets(e,extent[0]);
        const spans=[Math.max(0,extent[0]-p[0]-p[2]),Math.max(0,extent[1]-p[1]-p[3])];
        const available=spans[a],between=gap(e,a,spans);
        const lines=[];
        let line;
        for(const c of flow){
            const r=c.raw.rect||zeros,m=spacing(c,'margin',spans[0]),delta=c.adjust||zeros;
            let dims=[size(c.style.width,spans[0],c.natural?.[0]??r[2]+delta[2]),size(c.style.height,spans[1],c.natural?.[1]??r[3]+delta[3])];
            if(e.optionFlow&&isText(c)&&!r[3]&&c.style.height==null)
                dims[1]=(c.raw.fontSize||16)*1.6+delta[3];
            if(metrics&&(c.kind==='Label'||c.kind==='TextElement'||c.kind==='Button')){
                const width=c.style.width==null?spans[0]-m[0]-m[2]:dims[0];
                const height=c.style.height==null?spans[1]-m[1]-m[3]:dims[1];
                dims=metrics.intrinsic(c,spans[0],spans[1],width,height,true)||dims;
            }
            const aspect=ratio(c);
            if(aspect&&automatic(c,a)){
                const align=c.style.alignSelf||c.raw.self||e.style.alignItems||e.raw.alignItems||4;
                // Stretch can supply the flex basis when both axes are auto.
                const automaticCross=automatic(c,b);
                if(!automaticCross||align===4){
                    const cross=automaticCross?spans[b]-m[b]-m[b+2]:dims[b];
                    dims[a]=constrained(c,b,spans[b],cross)*(row?aspect:1/aspect);
                }
            }
            const basis=Math.max(0,size(c.style.flexBasis,available,dims[a]));
            dims[a]=constrained(c,a,available,basis);
            if(aspect)dims[b]=dims[a]*(row?1/aspect:aspect);
            dims[b]=constrained(c,b,spans[b],dims[b]);
            const length=dims[a]+m[a]+m[a+2],breadth=dims[b]+m[b]+m[b+2];
            if(!line||(e.style.flexWrap??e.raw.wrap)&&available>0&&line.size+between+length>available+.01){
                line={size:0,cross:0,items:[]};lines.push(line);
            }
            if(line.items.length)line.size+=between;
            line.items.push({c,m,length,breadth,basis});line.size+=length;
            line.cross=Math.max(line.cross,breadth);
        }
        return lines;
    }
    function positionLines(e,row,w,h){
        let items=e.lines;
        const r=e.raw;
        if(!items&&e.children.length&&(e.style.position??r.position)===1&&!e.list&&!e.body&&
            (e.style.left!=null||e.style.right!=null||e.style.top!=null||e.style.bottom!=null||r.anchors)){
            items=e.children.filter(c=>(c.style.position??c.raw.position)!==1&&(c.style.display??c.raw.display)!==1);
        }
        if(!items?.length)return;
        const p=contentInsets(e,w),a=row?0:1,b=1-a,dims=[w,h];
        const lines=flexLines(e,items,row,dims);
        const span=dims[a]-p[a]-p[a+2],space=dims[b]-p[b]-p[b+2];
        const wrap=e.style.flexWrap??r.wrap;
        const inside=[w-p[0]-p[2],h-p[1]-p[3]];
        const between=gap(e,a,inside),across=gap(e,b,inside);
        const free=space-lines.reduce((n,l)=>n+l.cross,0)-across*Math.max(0,lines.length-1);
        const reverse=(e.style.flexDirection??r.direction??0)%2===1;
        const justify=e.style.justifyContent??r.justify??0;
        const align=e.style.alignContent??r.alignContent??1;
        let cross=p[b]+(!wrap?0:align===2?free*.5:align===3?free:0);
        const flipped=wrap===2;
        for(const line of lines){
            const n=line.items.length,reserved=between*(n-1);
            line.size-=reserved;
            distribute(line,a,Math.max(0,span-reserved));
            const slack=span-reserved-line.size;
            const step=slack<=0?0:justify===3&&n>1?slack/(n-1):justify===4?slack/n:justify===5?slack/(n+1):0;
            let pos=justify===1?slack*.5:justify===2?slack:justify===4?step*.5:justify===5?step:0;
            const breadth=!wrap?Math.max(0,space):align===4?line.cross+Math.max(0,free)/lines.length:line.cross;
            for(const {c,m,length,breadth:itemSize} of line.items){
                const slot=c.style.alignSelf||c.raw.self||e.style.alignItems||r.alignItems||4;
                const point=c.slot=[0,0];
                point[a+2]=Math.max(0,length-m[a]-m[a+2]);
                const aspect=ratio(c),stretch=slot===4&&automatic(c,b);
                // The final main-axis allocation overrides an explicit cross
                // size in normal flow. Absolute boxes resolve each axis above.
                const crossSize=aspect?point[a+2]*(row?1/aspect:aspect):
                    (stretch?breadth:itemSize)-m[b]-m[b+2];
                point[b+2]=constrained(c,b,space,crossSize);
                point[a]=p[a]+(reverse?span-pos-length:pos)+m[a];
                const used=aspect?point[b+2]+m[b]+m[b+2]:itemSize;
                // Multi-line centering works on the border box. When
                // wrapping in reverse, align each child against the far
                // content edge, including its own trailing margin.
                const front=flipped?m[b+2]:m[b];
                const shift=slot===2&&lines.length>1?(breadth-point[b+2])*.5:
                    front+(slot===2?.5:slot===3?1:0)*(breadth-used);
                if(lines.length>1)point.cross=b;
                point[b]=flipped?dims[b]-p[b+2]-(cross-p[b])-shift-point[b+2]+
                    (slot===2&&lines.length>1?m[b]-m[b+2]:0):cross+shift;
                pos+=length+step+between;
            }
            cross+=breadth+across;
        }
    }
    function rowHeight(item,width,estimate){
        const source=item.raw,rect=source.rect||zeros,style=item.style;
        const row=(style.flexDirection??source.direction??0)>=2;
        const pad=contentInsets(item,width),oldPad=source.padding||zeros;
        const between=gap(item,1,[width,rect[3]]);
        let count=0;
        let delta=pad[1]-oldPad[1],height=pad[1]+pad[3],cross=0;
        for(const child of item.children){
            const raw=child.raw,prior=raw.margin||zeros,original=raw.rect||zeros;
            const current=child.style;
            child.rowOffset=0;
            if((current.position??raw.position)===1)continue;
            const m=spacing(child,'margin',width);
            const size0=original[3],h=(current.display??raw.display)===1?0:
                constrained(child,1,rect[3],size(current.height,rect[3],size0+(child.adjust?.[3]||0)))+m[1]+m[3];
            if((current.display??raw.display)!==1&&count++&&!row)height+=between;
            if(!child.dynamic&&!item.lines){
                child.rowOffset=(row?0:delta)+(m[1]-prior[1]);
                if(!row)delta+=h-(size0+prior[1]+prior[3]);
            }
            if(row)cross=Math.max(cross,h);
            else height+=h;
        }
        const explicit=size(style.height,rect[3],0);
        if(explicit>0)return explicit;
        if(!item.children.length)return rect[3]||estimate;
        const measured=height+cross;
        return constrained(item,1,rect[3],measured||rect[3]||estimate);
    }
    // Keep Unity's measured positions for unchanged trees. Reconstruct the
    // occupied space when the displayed set changes or a template is bound
    // at a different width. Measure auto-sized children before placing the
    // parent. Fixed sizes, percentages and min/max constraints remain live.
    function boundFlow(e,flow,row,r){
        const a=row?0:1,b=1-a,p=contentInsets(e,r[2]);
        const span=[Math.max(0,r[2]-p[0]-p[2]),Math.max(0,r[3]-p[1]-p[3])];
        const lines=flexLines(e,flow,row,[r[2],r[3]]);
        let main=0,cross=gap(e,b,span)*Math.max(0,lines.length-1);
        for(const line of lines){main=Math.max(main,line.size);cross+=line.cross}
        const extent=row?[main,cross]:[cross,main];
        for(let i=0;i<2;i++){
            if(!automatic(e,i)||e.row||!e.parent||e.raw.clone)continue;
            const parent=e.parent,s=parent.style;
            const along=((s.flexDirection??parent.raw.direction??0)>=2?0:1)===i;
            const align=e.style.alignSelf||e.raw.self||s.alignItems||parent.raw.alignItems||4;
            if(along?(e.style.flexGrow??e.raw.grow??0)>0:align===4)continue;
            const wanted=extent[i]+p[i]+p[i+2];
            e.adjust[i+2]=constrained(e,i,parent.raw.rect?.[i+2]||0,wanted)-r[i+2];
        }
        e.lines=flow;
    }
    // An absolutely positioned runtime subtree has no baked UXML box.
    // Measure it bottom up before resolving stretch, offsets and scroll
    // limits. A percent without a containing size is indefinite in this
    // pass; resolve it once the outer box is known during placement.
    function shrinkSize(e,row,flow){
        const p=contentInsets(e,0),a=row?0:1,b=1-a;
        const dim=[0,0],extent=key=>key?.unit===1?undefined:key;
        if(flow.length){
            dim[a]=gap(e,a,[0,0])*(flow.length-1);
            for(const c of flow){
                const m=spacing(c,'margin',0);
                const r=c.raw.rect||zeros,delta=c.adjust||zeros;
                const measured=c.natural||[r[2]+delta[2],r[3]+delta[3]];
                for(let i=0;i<2;i++){
                    const key=i?'height':'width',style=c.style;
                    let value=size(extent(style[key]),0,measured[i]);
                    if(i===a)value=size(extent(style.flexBasis),0,value);
                    const min=size(extent(style[lower[i]]??c.raw[lower[i]]),0,0);
                    const max=size(extent(style[upper[i]]??c.raw[upper[i]]),0,Infinity);
                    const n=Math.max(min,Math.min(value,max))+m[i]+m[i+2];
                    if(i===a)dim[i]+=n;
                    else dim[i]=Math.max(dim[i],n);
                }
            }
        }else if(isText(e)){
            const txt=textSelection?.caption(e)??e.text??'';
            const natural=metrics?.measure(e,txt,0,0,0,0);
            if(Number.isFinite(natural?.x)&&Number.isFinite(natural?.y)){
                dim[0]=natural.x;dim[1]=natural.y;
            }else{
                const em=size(e.style.fontSize,0,e.raw.fontSize||16);
                const rows=String(txt).split('\n');
                for(const line of rows)dim[0]=Math.max(dim[0],line.length*em*.55);
                dim[1]=rows.length*em*1.25;
            }
        }
        for(let i=0;i<2;i++)dim[i]+=p[i]+p[i+2];
        e.natural=dim;
        if(!e.body&&flow.length)e.lines=flow;
        if((e.style.position??e.raw.position)===1||e.parent?.body){
            // A scroll view owns the vertical extent of its rows but
            // stretches them across the viewport on the horizontal axis.
            const both=(e.style.position??e.raw.position)===1;
            for(let i=0;i<2;i++)if(automatic(e,i)&&(both||i===(e.parent?.mode===1?0:1)))
                e.adjust[i+2]=dim[i]-(i&&isText(e)?(e.raw.fontSize||16)*1.6:0);
        }
    }
    function reflow(e,bound=false,shrink=false){
        const raw=e.raw,r=raw.rect||zeros,pad=spacing(e,'padding');
        const row=(e.style.flexDirection??raw.direction??0)>=2,main=row?0:1,cross=1-main;
        e.adjust=[0,0,0,0];e.slot=e.lines=null;
        const inGrid=grid&&(e.style.display??raw.display)===2;
        if(grid){e.gridFlow=null;e.gridMetrics=null}
        // UIElements.Image measures itself after receiving a texture. A
        // previously empty image can have one or both dimensions at zero.
        if(e.kind==='Image'&&e.image&&e.parent){
            const img=e.image,par=e.parent.raw,pr=par.rect||zeros,m=raw.margin||zeros,pp=par.padding||zeros;
            const portion=region(e);
            const dims=img.rect?.slice(2)||[Math.abs(portion.width),Math.abs(portion.height)];
            for(let k=0;k<2;k++)if(!r[k+2]&&dims[k]>0&&e.style[k?'height':'width']==null){
                const room=pr[k+2]-m[k]-m[k+2]-pp[k]-pp[k+2];
                e.adjust[k+2]=room>0?Math.min(room,dims[k]):dims[k];
            }
        }
        const wasMeasured=e.natural;
        e.natural=null;
        shrink=!!(e.dynamic&&!raw.rect&&!inGrid&&!e.row&&!e.list&&!e.fieldBody&&!e.optionFlow&&
            (shrink||e.documentOwner?.parentUI||(e.style.position??raw.position)===1&&(automatic(e,0)||automatic(e,1))));
        if(!inGrid&&!e.children.length){
            if(shrink&&isText(e))shrinkSize(e,row,[]);
            return;
        }
        const flow=[];
        bound=bound||!!e.row;
        let changed=false;
        for(const c of e.children){
            reflow(c,bound,shrink);
            const visible=(c.style.display??c.raw.display)!==1;
            if((c.style.position??c.raw.position??0)===1)continue;
            if(visible)flow.push(c);
            if(visible===(c.raw.display===1)||visible&&(c.adjust[2]||c.adjust[3]))changed=true;
        }
        if(shrink){
            shrinkSize(e,row,flow);
            return;
        }
        if(e.kind==='ScrollView'||e.list)return;
        if(!inGrid&&e.optionFlow){
            boundFlow(e,flow,row,r);
            return;
        }
        if(e.kind==='RadioButtonGroup'&&automatic(e,1)){
            e.adjust[3]=Math.max(0,e.fieldBody.adjust?.[3]||0)-r[3];
            return;
        }
        if(inGrid){
            e.gridFlow=flow;
            grid.compute(e,size(e.style.width,r[2],r[2]),size(e.style.height,r[3],r[3]),false);
            return;
        }
        if(!e.body&&!e.fieldBody&&((bound||changed)&&raw.auto!=null||
           flow.length&&[e.style.rowGap,e.style.columnGap].some(n=>n!=null&&n!==0))){
            boundFlow(e,flow,row,r);
            return;
        }
        if(!flow.length)return;
        const extent=[0,0],added=[0,0];
        let flexible=0,extra=0;
        for(const c of flow){
            const cr=c.raw.rect||zeros,m=spacing(c,'margin'),delta=c.adjust;
            if(c.dynamic){
                const dims=[size(c.style.width,r[2],cr[2]),size(c.style.height,r[3],cr[3])];
                added[main]+=dims[main]+m[main]+m[main+2];
                added[cross]=Math.max(added[cross],dims[cross]+m[cross]+m[cross+2]);
            }else{
                extent[cross]=Math.max(extent[cross],cr[cross+2]+m[cross]+m[cross+2]);
                extra+=delta[main+2];flexible+=c.style.flexGrow??c.raw.grow??0;
            }
        }
        const grow=e.style.flexGrow??raw.grow??0;
        if(((e.style.flexWrap??raw.wrap)||flow.some(participates))&&flow.every(c=>c.dynamic)&&!e.body){
            e.lines=flow;
            // A populated UXML template already reserves the line area.
            // After Clear and Instantiate, replace that area only once.
            if(r[main+2]>pad[main]+pad[main+2]+.5&&raw.children?.length){
                const lines=flexLines(e,flow,row,[r[2],r[3]]);
                if(raw.self&&raw.self!==4){
                    e.adjust[cross+2]=lines.reduce((sum,l)=>sum+l.cross,0)+pad[cross]+pad[cross+2]-r[cross+2];
                }
                return;
            }
        }
        if(grow&&!e.raw.clone){
            e.adjust[main+2]=added[main];
            e.adjust[cross+2]=Math.max(0,added[cross]-extent[cross]);
        }
        // A centered, initially empty auto-sized container has only its
        // measured padding. Its background must also enclose the new clones.
        for(const k of [0,1]){
            if(r[k+2]<=pad[k]+pad[k+2]+.5&&added[k]&&
                e.style[k?'height':'width']==null&&!e.raw.clone&&!e.dynamic)e.adjust[k+2]=added[k];
        }
        let shift=0;
        const available=extra+added[main]-e.adjust[main+2];
        for(const c of flow)if(!c.dynamic){
            const delta=c.adjust,cr=c.raw.rect||zeros;
            if(flexible&&available)delta[main+2]=Math.max(-cr[main+2],delta[main+2]-available*(c.style.flexGrow??c.raw.grow??0)/flexible);
            delta[main]+=shift;shift+=delta[main+2];
            const align=c.style.alignSelf||c.raw.self||e.style.alignItems||raw.alignItems||4;
            if(align===2)delta[cross]-=delta[cross+2]*.5;
            if(align===3)delta[cross]-=delta[cross+2];
        }
    }
    function alignPanel(panel){
        const c=panel.document,camera=S.map[S.doc.camera];
        const frame=S.cameras.screenPlane(camera,(camera?.projection?.near??.3)+.25);
        const sx=frame.width/panel.width,sy=frame.height/panel.height;
        const px=!views&&c.settings?.matchScreen?Math.pow(sx,1-c.settings.match)*Math.pow(sy,c.settings.match):Math.min(sx,sy);
        panel.draw.p=frame.p;panel.draw.q=frame.q;panel.draw.s=v(px,px,px);
    }
    // Keep authored colliders separate from the panel's generated shape.
    // Reusing the generated component preserves XRI's collider registration.
    function finishLayout(){
        for(const panel of pendingShapes){
            if(!panels.has(panel)){pendingShapes.delete(panel);continue}
            if(!panel.shown)continue;
            pendingShapes.delete(panel);
            panelShape(panel,true);panelExtents(panel);
        }
    }
    function panelShape(panel,visible){
        const c=panel.document,space=c.space;
        if(!space)return;
        const mode=c.settings?.colliderUpdateMode??(space.autoCollider?0:1);
        const generate=mode===0||mode===2;
        if(generate&&(!panel.collider||panel.collider.$dead)){
            const n=c.$node;
            panel.collider=S.addShape(n,{panelCollider:true,kind:'BoxCollider',enabled:false});
            if(n.target){
                if(!n.target.colliderIds.includes(n.id))n.target.colliderIds.push(n.id);
                const provider=n.target.provider||n.pokeProvider;
                if(provider&&!provider.pokeCollider)provider.pokeCollider=panel.collider;
            }
        }
        const col=panel.collider;
        if(!col)return;
        col.shape.enabled=col.$enabled=generate&&visible;
        col.shape.trigger=!!(c.settings?.colliderIsTrigger??space.isTrigger);
    }
    function panelExtents(panel){
        const c=panel.document,col=panel.collider,space=c.space;
        if(!panel.draw||!space)return;
        const collider=col&&c.settings?.colliderUpdateMode!==1;
        const fixed=!!collider&&c.settings?.colliderUpdateMode===2;
        const content=c.pivotReferenceSize===0;
        if(!content&&!collider)return;
        const px=1/space.pixels;
        const base=panel.draw.p;
        const w=panel.width*px*.5,h=panel.height*px*.5;
        let l=base.x-w,r=base.x+w,b=base.y-h,t=base.y+h,near=0,far=0;
        if(content||!fixed){
            // Include protruding descendants unless a clipping ancestor
            // constrains their bounds. Traverse transformed bends in 3D.
            function include(e){
                const n=e.node;
                if(!n||!n.active)return;
                const w=e.bounds.width*.5,h=e.bounds.height*.5;
                const shape=curves?.shape(e),points=shape&&curves.grid(shape);
                for(let i=0;i<(points?.length||4);i++){
                    let p=points?.[i]||v(i&1?w:-w,i&2?h:-h,0);
                    for(let a=n;a&&a!==c.$node;a=S.map[a.parent])
                        p=add(a.p,rotate(a.q,M.mul(a.s,p)));
                    l=Math.min(l,p.x);r=Math.max(r,p.x);b=Math.min(b,p.y);t=Math.max(t,p.y);
                    near=Math.min(near,p.z);far=Math.max(far,p.z);
                }
                if(!e.body&&!n.ui?.mask?.component.$enabled)
                    for(const child of e.children)include(child);
            }
            if(panel.root)include(panel.root);
        }
        if(content){
            const pivot=space.pivot;
            const x=[1,4,6].includes(pivot)?l:[3,5,8].includes(pivot)?r:(l+r)*.5;
            const y=pivot>=6?b:pivot>=1&&pivot<=3?t:(b+t)*.5;
            panel.draw.p=v(base.x-x,base.y-y,base.z);
            l-=x;r-=x;b-=y;t-=y;
        }
        if(!collider)return;
        if(fixed){
            const p=panel.draw.p;
            l=p.x-w;r=p.x+w;b=p.y-h;t=p.y+h;near=far=0;
        }
        col.shape.center=v((l+r)*.5,(t+b)*.5,(near+far)*.5);
        col.shape.size=v(r-l,t-b,Math.max(.0001,px*.1,far-near));
    }
    function layout(panel,partial=false){
        if(panel.collider||panel.document.space&&panel.document.pivotReferenceSize===0)panel.extentsDirty=true;
        const {width,height,document:c}=panel;
        let order;
        if(partial){
            const queued=panel.updates;
            panel.updates=null;
            // Measure before placing so a queued ancestor can draw all of
            // its descendants once, regardless of notification order.
            for(const [e,measure] of queued){
                const r=e.placement;
                if(e.panel!==panel||!r||r.epoch!==panel.epoch||!e.node){
                    panel.dirty=true;return;
                }
                if(measure){
                    const {slot,adjust}=e;
                    reflow(e,r.bound);
                    e.slot=slot;e.adjust=adjust;
                }
            }
            for(const e of queued.keys()){
                let p=e.parent;
                while(p&&!queued.has(p))p=p.parent;
                if(p)continue;
                const r=e.placement;
                order=r.order;
                place(e,r.parent,r.pw,r.ph,r.ox,r.oy,r.alpha,r.dx,r.dy,r.stretch);
                if(panel.dirty)return;
            }
            return;
        }
        panel.updates=null;
        panel.epoch={};
        const doc=S.doc,z=55/doc.scale;
        const px=c.space?1/c.space.pixels:doc.display?1:Math.min(z*.50/width,z*.62/height);
        if(!panel.draw){
            const orientation=vec(doc.rotation),origin=vec(doc.origin);
            panel.draw=S.makeNode({generated:true,panelProxy:true,overlaySurface:!c.space,parent:c.space?c.$node.id:0,layer:c.$node.layer,name:c.$node.name+' / Panel',p:ar(add(origin,rotate(orientation,v(0,0,z)))),
                q:ar(orientation),s:[px,px,px],ui:{canvas:true},spatialCanvas:true});
        }
        const position=vec(doc.origin),orientation=vec(doc.rotation);
        panel.draw.s=v(px,px,px);
        panel.draw.panelOutput=panel.output?c.settings:null;
        if(c.space){
            const pivot=c.space.pivot;
            const x=[1,4,6].includes(pivot)?.5:[3,5,8].includes(pivot)?-.5:0;
            const y=pivot>=6?.5:pivot>=1&&pivot<=3?-.5:0;
            panel.draw.p=v(x*width*px,y*height*px);panel.draw.q=q();
        }else if(panel.output)views.position(panel);
        else if(doc.display)alignPanel(panel);
        else{
            panel.draw.p=add(position,rotate(orientation,v(0,0,z)));
            panel.draw.q=orientation;
        }
        panel.dirty=false;
        const layers=panel.display?.layers;
        const roots=layers&&panel===layers[layers.length-1]&&panel.display.root.children.length>layers.length?
            panel.display.root.children.filter(e=>e.panel===panel):null;
        if(styles){
            if(roots)for(const e of roots)styles.tree(e);
            else styles.tree(c.root);
        }
        transitions.unpin(panel);
        if(roots)for(const e of roots)reflow(e);
        else reflow(c.root);
        order=(doc.display?10000000:10000)+Math.round(c.order)*1024+
            Math.round(c.settings?.sortingOrder||0)*65536;
        if(surfaces&&!roots)surfaces.stack(c.root,order+4);
        function changed(e,current){
            const old=e.detachedLayout?null:e.local;
            e.detachedLayout=false;
            e.local=current;
            if(old&&old.x===current.x&&old.y===current.y&&old.width===current.width&&old.height===current.height)return;
            // Rendering can itself advance the panel version. Layout work
            // completed *before* presenting belongs to the current frame.
            panel.layoutChanged=true;
            if(!e.handlers.GeometryChanged?.length)return;
            const queue=panel.geometry||(panel.geometry=new Map());
            if(!queue.has(e))queue.set(e,old||{x:0,y:0,width:0,height:0});
        }
        function place(e,parent,pw,ph,ox,oy,alpha,dx,dy,stretch=false){
            const raw=e.raw,style=e.style,rect=raw.rect||zeros;
            if((style.display??raw.display)===1){
                if(e.node?.on){
                    visit(e,item=>{
                        if(!item.local)return;
                        // Removing the box invalidates layout immediately,
                        // but a previously resolved transform keeps its
                        // local origin until the next transform change.
                        if(!item.noLayout)item.hiddenOffset=item.local;
                        changed(item,{x:0,y:0,width:0,height:0});
                        item.bounds={x:0,y:0,width:0,height:0};item.noLayout=true;
                    });
                    S.enable(e.node,false);visit(e,input.detach);
                    if(clips)visit(e,clips.release);
                }
                return;
            }
            if(clips)clips.layout(e);
            const hidden=visibility(e)===1;
            if(hidden)input.detach(e);
            // The epoch also invalidates hidden descendants and recycled
            // list rows that are skipped during a later full layout.
            if(e.parent){
                const last=e.placement||(e.placement={});
                last.epoch=panel.epoch;last.parent=parent;last.pw=pw;last.ph=ph;
                last.ox=ox;last.oy=oy;last.alpha=alpha;last.dx=dx;last.dy=dy;
                last.order=order;last.stretch=stretch;last.bound=!!e.row||!!e.parent.placement?.bound;
            }
            if(e.appliedFrame==null)e.appliedFrame=S.time.frameCount;
            const adjust=e.adjust||zeros;
            const anchors=(style.position??raw.position)===1?raw.anchors:null;
            // The virtualizer owns the top and height. The row still
            // stretches across the viewport *inside* its horizontal
            // margins. Resolve those again when a pooled item is rebound.
            const inset=e.row?.view.list.inset||zeros;
            const margin=e.row?spacing(e,'margin',pw):zeros;
            let w=e.row?Math.max(0,pw-(e.row.view.scrolling?.gutter||0)-inset[0]-inset[1]-margin[0]-margin[2]):e.slot?.[2]??constrained(e,0,pw,size(style.width??anchors?.width,pw,stretch?pw:(rect[2]||adjust[2]?rect[2]:pw)+adjust[2]));
            if(e.row&&e.row.view.list.horizontalScrollingEnabled)
                w=Math.max(w,constrained(e,0,pw,size(style.width??anchors?.width,pw,rect[2]||w)));
            let h=e.row?e.row.height:e.slot?.[3]??constrained(e,1,ph,size(style.height??anchors?.height,ph,stretch?ph:(rect[3]||(isText(e)||e.entry?(raw.fontSize||16)*1.6:0))+adjust[3]));
            if(metrics&&(e.kind==='Label'||e.kind==='TextElement'||e.kind==='Button')){
                const preferred=metrics.intrinsic(e,pw,ph,w,h);
                if(preferred){
                    w=constrained(e,0,pw,preferred[0]);h=constrained(e,1,ph,preferred[1]);
                }
            }
            const right=style.right??anchors?.right,bottom=style.bottom??anchors?.bottom;
            let x=dx+adjust[0],y=dy+adjust[1]+(e.rowOffset||0);
            if(e.row){x=inset[0]+margin[0];y=e.row.top+(e.row.dragOffset||0)}
            else if(style.left!=null||style.top!=null||right!=null||bottom!=null||anchors||
                (style.position??raw.position)===1&&(e.dynamic||raw.auto!=null)){
                // Runtime elements start relative. A baked rectangle
                // without position metadata is already in panel space.
                if((style.position??raw.position??(e.dynamic?0:1))===0&&e.parent&&e!==panel.root){
                    // A relative inset moves an element from its flex slot.
                    // Insets on an authored rect have already been applied.
                    const prior=e.slot||e.dynamic?zeros:raw.relativeOffset||zeros;
                    const sides=contentInsets(e.parent,e.parent.parent?.bounds.width??pw);
                    const width=Math.max(0,pw-sides[0]-sides[2]),height=Math.max(0,ph-sides[1]-sides[3]);
                    // Repositioning the final flex lines replaces the
                    // cross offset but keeps the main-axis displacement.
                    if(e.slot?.cross!==0&&(style.left!=null||right!=null))x+=relativeInset(e,0,width)-prior[0];
                    if(e.slot?.cross!==1&&(style.top!=null||bottom!=null))y+=relativeInset(e,1,height)-prior[1];
                }else if(e.parent&&e!==panel.root){
                    [x,y,w,h]=absoluteBox(e,pw,ph,w,h,x,y);
                }
            }
            // UI Toolkit rounds absolute edges on the panel's pixel grid.
            // Keep the unrounded flex allocation for children's percentages
            // and the rounded parent box for the render transform.
            const d=panel.density;
            const unroundedWidth=w,unroundedHeight=h;
            e.reverseInset=reverseAxis(e.parent,0)?pw-x-w:reverseAxis(e.parent,1)?ph-y-h:null;
            if(d&&e!==panel.root){
                const F=Math.fround,toPixel=n=>F(Math.round(F(n*d))/d);
                const ax=F((e.parent?.absoluteX||0)+x),ay=F((e.parent?.absoluteY||0)+y);
                e.absoluteX=ax;e.absoluteY=ay;
                const left=toPixel(ax),top=toPixel(ay);
                w=F(toPixel(F(ax+w))-left);h=F(toPixel(F(ay+h))-top);
                x=F(left-toPixel(e.parent?.absoluteX||0));y=F(top-toPixel(e.parent?.absoluteY||0));
            }
            const trans=style.translate,xform=raw.translate||zeros;
            const tx=trans?size(trans.x,w,0):xform[0],ty=trans?size(trans.y,h,0):xform[1];
            x+=tx;y+=ty;
            const opacity=alpha*clamp(number(style.opacity??raw.opacity??1));
            e.bounds={x:ox+x,y:oy+y,width:w,height:h};e.noLayout=false;e.hiddenOffset=null;
            changed(e,{x:x-tx,y:y-ty,width:w,height:h});
            const ink=hidden?0:opacity;
            order=e.stackOrder??order+4;
            const node=paint(e,parent,w,h,ink,order);
            node.visible=!hidden;
            if(node.control&&hidden)node.control.interactable=false;
            if(e.bar){scrollers.paint(e,w,h,ink,order+1);order+=4}
            if(painter){
                const image=style.backgroundImage??e.image;
                const vector=image?.$type===api+'VectorImage'?image:image?.vectorImage;
                // Input can force layout several times before LateUpdate.
                // Keep the latest geometry and invoke user painters only
                // when this frame's tree is ready for presentation.
                if(e.generate||curves&&panel.document.space){
                    (panel.paintList??=new Map()).set(e,[w,h,ink,order+1,vector]);
                }else{
                    panel.paintList?.delete(e);
                    if(e.paint||vector||painter.meshes||node.label?.face||node.label?.letterSpacing)
                        painter.render(e,w,h,ink,order+1,vector);
                }
            }
            e.invalidPaint=false;
            if(!e.generate&&!(curves&&panel.document.space))e.repaint=false;
            placeTransform(e,node,w,h,x,y,e.parent?.bounds.width??pw,e.parent?.bounds.height??ph,number(trans?.z??xform[2]));
            S.enable(node,!hidden||e.children.length>0);
            // Static list controls and the scrolling rows share a visual
            // tree, but only rows live beneath the clipped viewport.
            if(d&&!e.list&&!e.scrolling){
                w=unroundedWidth;h=unroundedHeight;
            }
            const innerHeight=e.list?lists.controls.measure(e,w,h,rowHeight):h;
            if(e.list&&lists.update(e,innerHeight))for(const item of e.children){
                if(styles)styles.tree(item);
                reflow(item);
            }
            if(e.list&&e.scrolling)e.scrolling.gutter=scrollers.gutter(e,w,innerHeight);
            if(e.list){
                const [left=0,right=0]=e.list.inset||zeros;
                lists.measureRows(e,rowHeight,Math.max(0,w-left-right-(e.scrolling?.gutter||0)));
            }
            const mode=e.mode??raw.mode??0;
            const row=e.body?mode===1:(style.flexDirection??raw.direction??0)>=2;
            const pad=spacing(e,'padding',w);
            if(e.gridFlow)grid.compute(e,w,h,true);
            else positionLines(e,row,w,h);
            if(e.fieldLabel){
                const width=e.captionPixels||0;
                e.fieldLabel.slot=[0,0,width,h];
                e.fieldBody.slot=[width,0,w-width,h];
            }
            if(e.list){lists.controls.arrange(e,w,h);if(e.list.multi)lists.columns.arrange(e,w)}
            if(tabs)tabs.layout(e,w,h);
            if(panes)panes.layout(e,w,h);
            if(e.progress||e.progressShell||e.progressOwner)progressLayout(e,w,h);
            let cursor=pad[row?0:1];
            for(const child of e.children){
                if(child.listPart==='foot'&&e.list?.collapsed)continue;
                const item=child.raw,r=item.rect||zeros,m=spacing(child,'margin',w);
                const flow=child.dynamic&&(child.style.position??item.position??0)!==1;
                const anchor=flow&&item.clone;
                const x0=child.slot?child.slot[0]:flow?(row?cursor:pad[0])+m[0]:r[0];
                const y0=child.slot?child.slot[1]:flow?(row?pad[1]:cursor)+m[1]:r[1];
                if(child.listPart)place(child,node,w,h,e.bounds.x,e.bounds.y,opacity,x0,y0);
                else place(child,e.body||node,w,innerHeight,e.bounds.x,e.bounds.y+(e.list?.top||0),opacity,x0,y0);
                if((child.style.display??item.display)!==1&&(child.style.position??item.position??0)!==1){
                    const base=child.local||zeros;
                    const extent=anchor&&!(row?base.width:base.height)?Math.max(0,...child.children.map(z=>row?z.bounds.width:z.bounds.height)):0;
                    cursor=Math.max(cursor,row?x0+(extent||base.width||0)+m[2]:y0+(extent||base.height||0)+m[3]);
                }
            }
            if(e.body){
                const t=e.body,scroll=node.scroll;
                scroll.horizontal=mode!==0;scroll.vertical=mode!==1;
                let cw=w,ch=Math.max(innerHeight,e.list?.bodyHeight||0);
                for(const child of e.children)if(!child.listPart&&child.node?.active&&child.local){
                    cw=Math.max(cw,child.local.x+child.local.width);
                    ch=Math.max(ch,child.local.y+child.local.height);
                }
                if(e.scrolling){
                    scrollers.layout(e,w,innerHeight,cw,ch,ink,order+1);
                    order+=4;
                    return;
                }
                t.rect=[-w*.5,h*.5-ch,cw,ch];
                const offset=e.pendingScroll||(!e.scrolled&&raw.scrollOffset?vec(raw.scrollOffset):v2(-t.p.x,t.p.y));
                t.p=v(scroll.horizontal?-clamp(offset.x,0,cw-w):0,scroll.vertical?clamp(offset.y,0,ch-h):0);
                e.pendingScroll=null;e.scrolled=true;
            }
        }
        if(roots)for(const e of roots){
            if(e.parent!==panel.display?.root||e.panel!==panel)continue;
            if(surfaces)surfaces.stack(e,order+4);
            place(e,panel.draw,width,height,0,0,1,0,0,e===c.root);
            if(surfaces)order=Math.max(order,e.stackEnd);
        }
        else place(c.root,panel.draw,width,height,0,0,1,0,0,true);
    }
    function refresh(present=false){
        if(scrollers)scrollers.tick();
        if(lists)lists.tick();
        for(const panel of panels){
            const c=panel.document;
            if(c.renderer&&c.root?.released&&connected(c))replaceTree(c,c.asset,true);
            notifyPanel(c);
            if(!c.renderer&&c.parentUI)continue;
            const visible=connected(c)&&!!c.root&&(!views||views.metrics(panel));
            if(visible&&panel.display)updateDisplay(panel);
            if(visible&&styles)styles.pointers(panel);
            if(visible){
                if(panel.dirty||panel.updates?.size)panel.paintPending=true;
                if(!present)panel.layoutChanged=false;
                // Geometry callbacks see the completed layout of the entire
                // tree. Defer their own layout edits to a new pass. Snapshot
                // rectangles in local panel units before visual transforms.
                for(let pass=0;pass<10;pass++){
                    if(!panel.dirty&&panel.updates?.size)layout(panel,true);
                    if(panel.dirty)layout(panel);
                    else if(!c.space&&!panel.output&&S.doc.display&&panel.draw)alignPanel(panel);
                    const queued=panel.geometry;
                    if(!queued?.size)break;
                    panel.geometry=null;
                    for(const [e,oldRect] of queued){
                        if(e.panel!==panel||e.detachedLayout||!e.handlers.GeometryChanged?.length||!e.local||!connected(c))continue;
                        const r=e.local;
                        if(r.x===oldRect.x&&r.y===oldRect.y&&r.width===oldRect.width&&r.height===oldRect.height)continue;
                        emit(e,'GeometryChanged',{oldRect,newRect:{...r}},false,true);
                    }
                    if(!connected(c)||!(panel.dirty||panel.updates?.size))break;
                    if(pass===9)S.adapter.log?.('UI Toolkit layout changed during ten consecutive geometry passes.');
                }
            }
            if(visible&&present){
                panel.paintPending=!!(panel.layoutChanged||panel.reordered);
                panel.reordered=panel.layoutChanged=false;
                if(panel.paintList?.size){
                    const pending=panel.paintList;
                    panel.paintList=null;
                    for(const [e,values] of pending){
                        if(e.panel===panel&&e.node?.on&&S.active(e.node))painter.render(e,...values);
                    }
                }
            }else if(!present)panel.layoutChanged=false;
            if(panel.draw&&panel.shown!==visible){
                S.enable(panel.draw,visible);
                if(!visible)visit(panel.root,input.detach);
            }
            if(panel.collider&&panel.shown!==visible)panelShape(panel,visible);
            if(visible&&panel.extentsDirty){panel.extentsDirty=false;panelExtents(panel)}
            panel.shown=visible;
            // Measuring the initial tree and resolving input layout do not
            // produce render data for the public panel or document roots.
            if(visible&&present&&panel.display){
                panel.presented=panel.display.presented=true;
                panel.display.structureChanged=false;
            }
            if(visible&&fields)fields.connect(panel.focus?.focusedElement);
        }
    }
    function read(e,k){
        const style=e.style,raw=e.raw;
        if(style[k]!==undefined)return k==='rotate'&&typeof style[k]==='number'?rotation(style[k]):style[k];
        if(k==='backgroundColor'||k==='color')return color(...(k==='color'?raw.color||white:raw.background||clear));
        if(k==='textShadow')return shadowValue(raw.textShadow);
        if(k==='unityTextOutlineColor')return color(...(raw.unityTextOutlineColor||clear));
        if(surfaces&&(k==='boxShadow'||k==='unityFontDefinition'||k==='unityFont'||k==='backgroundImage'))
            return surfaces.properties(e,k)??(k==='backgroundImage'?background():null);
        if(k==='backgroundImage')return raw.graphic||null;
        if(k==='flexWrap')return raw.wrap??0;
        if(k.startsWith('border')&&k.endsWith('Color'))return color(...(raw[k]||clear));
        if(k==='unityBackgroundImageTintColor')return color(...(raw.tint||white));
        if(k==='transformOrigin')return raw.origin?originValue(...raw.origin):originValue();
        if(k==='rotate')return raw.rotation==null?motionDefault('Rotate'):rotation(raw.rotation);
        if(k==='translate')return translation(...(raw.translate||zeros));
        if(k==='scale')return transform(e,'get_scale','scale');
        if(k==='visibility')return visibility(e);
        if(k==='opacity')return raw.opacity??1;
        if(k==='fontSize')return raw.fontSize||(!e.panel&&S.doc.toolkit?.styleVersion>=67?14:16);
        if(k==='unityTextGenerator')return raw.unityTextGenerator??(!e.panel&&S.doc.toolkit?.styleVersion>=67?1:0);
        if(k==='unityTextAlign')return raw.align??4;
        if(k==='width'||k==='height')return e.bounds[k];
        if(k==='left'||k==='top')return e.local?.[k==='left'?'x':'y']||0;
        if(k==='flexGrow')return raw.grow||0;
        if(k==='flexShrink')return raw.shrink??1;
        if(k==='unitySliceScale')return raw[k]??1;
        if(k==='flexDirection')return raw.direction||0;
        return raw[k]??0;
    }
    const write=transitions.write;
    const curves=S.doc.panelCurves?polyPanelCurves(M,S,worldMatrix,write):null;
    const filters=S.doc.panelFilters?polyPanelFilters(M,S,{dirty}):null;
    const backgrounds=S.doc.panelBackgrounds?polyPanelBackgrounds(M,S,{asLength,lengthValue,copy,write}):null;
    // UI Toolkit uses a panel clock in whole milliseconds, independent of
    // Time.timeScale. A newly attached item starts a fresh delay. Detaching
    // an element suspends the schedule without changing isActive.
    const nowMs=()=>Math.trunc(S.realtime()*1000+1e-7);
    function resetTimer(item){
        item.start=nowMs();
        item.generation++;
        scheduled.add(item);
    }
    function activate(item,active){
        if(active===item.active)return;
        item.active=active;
        const e=item.e;
        if(!active){
            scheduled.delete(item);
            e.timers?.delete(item);
            return;
        }
        (e.timers||(e.timers=new Set())).add(item);
        if(e.panel?.document.connected)resetTimer(item);
    }
    function schedule(e,fn){
        const item={$type:api+'IVisualElementScheduledItem',e,fn,delay:0,interval:0,
            start:nowMs(),active:false,generation:0,once:true,until:null,end:0};
        activate(item,true);
        return item;
    }
    function timerState(name,x,a,b){
        if(name==='get_now')return x.now||0;
        if(name==='get_start')return x.start||0;
        if(name==='get_deltaTime')return (x.now||0)-(x.start||0);
        if(name==='GetHashCode'){
            let value=540054806;
            for(const n of [x.start||0,x.now||0,(x.now||0)-(x.start||0)])
                value=(Math.imul(value,-1521134295)+(n^Math.floor(n/4294967296)))|0;
            return value;
        }
        if(name==='Equals'){b=a?.$box?a.value:a;a=x}
        const same=b?.$type===api+'TimerState'&&(a.start||0)===(b.start||0)&&(a.now||0)===(b.now||0);
        return +(name==='op_Inequality'?!same:same);
    }
    function timerCall(name,x,a){
        const value=a?.$i64?S.i64.value(a):a;
        switch(name){
            case 'get_element':return x.e;
            case 'Pause':return activate(x,false);
            case 'Resume':return activate(x,true);
            case 'get_isActive':return +x.active;
            case 'Every':x.interval=value;x.once=false;break;
            case 'ForDuration':x.end=x.start+value;break;
            case 'Until':x.until=a;x.once=false;break;
            case 'StartingIn':x.delay=value;break;
            case 'ExecuteLater':
                activate(x,true);
                x.start=nowMs();x.delay=value;return;
            default:throw Error('Unknown schedule operation '+name);
        }
        return x;
    }
    function timers(){
        if(!scheduled.size)return;
        // Keep updates transactional. Newly scheduled items (including a
        // paused item resumed by a peer) first execute on the next pass.
        const pending=Array.from(scheduled,item=>[item,item.generation]);
        for(const [item,version] of pending){
            if(!item.active||item.generation!==version||!scheduled.has(item)||!item.e.panel?.shown)continue;
            const now=nowMs();
            let stop=false;
            if(now-item.delay>=item.start){
                const start=item.start;
                S.broadcast(item.fn,[{$type:api+'TimerState',$struct:true,start,now,deltaTime:now-start}]);
                item.start=now;
                item.delay=item.interval;
                stop=item.once||!!(item.until&&S.broadcast(item.until,[]));
            }
            if(stop||item.end>0&&now>item.end)activate(item,false);
        }
    }
    function tick(){
        input.tick();
        if(motion)motion.tick();
        if(clips)clips.tick();
        timers();
        transitions.tick();
        refresh();
    }
    // A plain UIDocument has no authored hand rig. Show an aim ring on
    // the panel and originate the beam at measured fingertips, never at
    // a synthetic shoulder or an untracked hand.
    const cursors=[],authored=S.doc.nodes.some(n=>n.livePointer||n.interactor);
    function feedback(){
        if(!S.spatial||authored||!S.doc.toolkit.reticle)return;
        for(let i=1;i<=2;i++){
            const input=S.spatial.slots[i],slot=S.ui.slots[i];
            let cursor=cursors[i],point=null,panel=null;
            if(input.Tracked&&!input.Canceled){
                if(slot.hit?.n?.element){point=slot.hit.point;panel=slot.hit.n.element.panel}
                else for(const screen of panels){
                    if(!screen.shown||screen.output||screen.document.settings?.mapToPanel)continue;
                    const filter=screen.document.space&&(S.panelSpace?S.panelSpace.filter():S.doc.panelInput);
                    if(filter&&(!filter.enabled||!(filter.layers&(1<<screen.document.$node.layer))))continue;
                    const draw=S.world(screen.draw),normal=rotate(draw.q,v(0,0,1)),ray=input.Ray;
                    const den=M.dot(normal,ray.direction);
                    if(den<=.00001)continue;
                    const distance=M.dot(normal,sub(draw.p,ray.origin))/den;
                    if(distance<=0||filter&&distance>filter.range)continue;
                    const hit=add(ray.origin,scale(ray.direction,distance));
                    const at=S.project(screen.draw,hit,true);
                    if(Math.abs(at.x)>.5*screen.width||Math.abs(at.y)>.5*screen.height)continue;
                    point=hit;panel=screen;break;
                }
            }
            if(!point||!panel?.shown){
                if(cursor){S.enable(cursor.ring,false);S.enable(cursor.beam,false)}
                continue;
            }
            if(!cursor){
                const make=(name,mesh,order)=>S.makeNode({name,generated:true,order,tag:'Untagged',parts:[{...rawPart(),mesh}]});
                cursor=cursors[i]={ring:make('Panel aim '+i,S.doc.toolkit.reticle,29600),beam:make('Panel beam '+i,unit.mesh,29599)};
            }
            const {ring,beam}=cursor,scaleFactor=100/S.doc.scale;
            const pressed=slot.poke||!!slot.capture,over=!!slot.hover;
            const tint=pressed?color(1,.87,.26):slot.direct?color(.41,.83,1):over?color(.35,1,.76):color(.94,.96,1,.83);
            const diameter=(pressed?.007:over?.012:.009)*scaleFactor;
            const aim=slot.hit?.n?.element?.style.cursor;
            const shape=aim?.shape;
            ring.q=S.world(panel.draw).q;
            const icon=ring.parts[0],map=aim?.texture;
            if(map?.id){
                icon.mesh=unit.mesh;icon.texture=map.id;
                const [iw,ih]=imageSize(map),unitSize=diameter/Math.max(1,iw,ih);
                const hot=aim.hotspot||v2();
                ring.s=v(iw*unitSize,ih*unitSize,1);
                ring.p=add(point,rotate(ring.q,v((iw/2-hot.x)*unitSize,(hot.y-ih/2)*unitSize,0)));
                icon.color=pressed?tint:color(1,1,1);
            }else{
                icon.mesh=S.doc.toolkit.reticle;icon.texture=undefined;
                ring.p=point;
                const x=shape==='resize-horizontal',y=shape==='resize-vertical';
                ring.s=v(diameter*(x?1.4:y?.65:1),diameter*(y?1.4:x?.65:1),1);
                icon.color=tint;
            }
            S.enable(ring,shape!=='none');
            const tip=S.spatial.pose(i,10)?.position,thumb=S.spatial.pose(i,5)?.position;
            if(slot.direct||!tip){S.enable(beam,false);continue}
            const start=thumb?scale(add(tip,thumb),.5):tip,dir=sub(point,start),distance=M.len(dir);
            const toView=sub(vec(S.doc.origin),start),normal=M.cross(dir,M.cross(toView,dir));
            if(distance<.018*scaleFactor||M.len(normal)<1e-8){S.enable(beam,false);continue}
            beam.p=scale(add(start,point),.5);beam.q=M.look(scale(normal,-1),dir);
            beam.s=v(.0014*scaleFactor,distance,1);
            beam.parts[0].color=color(tint.r,tint.g,tint.b,over?.68:.4);S.enable(beam,true);
        }
    }
    // Panel coordinates use the top left in pixels, with +Y down. The
    // display plane can follow a camera or a world-space UIDocument, so stop
    // at the plane. Traverse each transform separately to preserve shear.
    // A hidden branch has no draw object. It still belongs to the
    // transform hierarchy, including between changing DisplayStyle and
    // the next layout pass. Build local transforms without enabling it.
    function transformNode(e,panel){
        if(e.node&&!e.noLayout)return e.node;
        if(!panel?.draw||!e.parent)return null;
        const {width:w,height:h}=e.bounds,parent=e.parent.bounds;
        const r=e.hiddenOffset||e.local,trans=e.style.translate,raw=e.raw.translate||zeros;
        const x=(r?.x||0)+(trans?size(trans.x,w,0):raw[0]);
        const y=(r?.y||0)+(trans?size(trans.y,h,0):raw[1]);
        const node={up:transformNode(e.parent,panel)||panel.draw};
        placeTransform(e,node,w,h,x,y,parent.width,parent.height,number(trans?.z??raw[2]));
        return node;
    }
    function point(e,x,y,inverse,local=false){
        const {width:w,height:h}=e.bounds,panel=e.panel;
        const node=transformNode(e,panel);
        if(!node||!panel?.draw){
            const r=local?e.local||e.bounds:e.bounds,d=inverse?-1:1;
            return v2(x+d*r.x,y+d*r.y);
        }
        const cp=panel.draw;
        if(local){
            const n=node;
            const p=add(n.p,rotate(n.q,M.mul(n.s,v(x-w/2,h/2-y))));
            return v2(p.x+(e.parent?.bounds.width??panel.width)/2,(e.parent?.bounds.height??panel.height)/2-p.y);
        }
        function through(n,p){
            if(!n||n===cp)return p;
            const parent=n.up||S.map[n.parent];
            if(inverse)return M.div(rotate(M.inv(n.q),sub(through(parent,p),n.p)),n.s);
            return through(parent,add(n.p,rotate(n.q,M.mul(n.s,p))));
        }
        const pw=panel.width/2,ph=panel.height/2;
        if(inverse){
            const p=through(node,v(x-pw,ph-y));
            return v2(w/2+p.x,h/2-p.y);
        }
        const p=through(node,v(x-w/2,h/2-y));
        return v2(pw+p.x,ph-p.y);
    }
    // Panel space is top-left, Y down. Keep the transformed columns
    // separate so a rotated child inside a non-uniform scale retains shear.
    function worldMatrix(e){
        const panel=e.panel,cp=panel?.draw;
        let x=v(1),y=v(0,-1),z=v(0,0,1);
        let origin;
        const node=transformNode(e,panel);
        if(!cp||!node)origin=v(e.bounds.x,-e.bounds.y);
        else{
            origin=v(-e.bounds.width/2,e.bounds.height/2);
            for(let n=node;n&&n!==cp;n=n.up||S.map[n.parent]){
                const step=a=>rotate(n.q,M.mul(n.s,a));
                origin=add(n.p,step(origin));
                x=step(x);y=step(y);z=step(z);
            }
            origin=add(origin,v(panel.width/2,-panel.height/2));
        }
        const col=(a,w=0)=>q(a.x,-a.y,a.z,w);
        return S.values.call('Matrix4x4','.ctor',null,[col(x),col(y),col(z),col(origin,1)]);
    }
    function coords(e,value,direction){
        const calc=(x,y)=>point(e,x,y,direction<0,direction===0);
        const {x,y,width:w,height:h}=value,a=calc(x,y);
        if(w===undefined)return a;
        const b=calc(x+w,y),c=calc(x,y+h),d=calc(x+w,y+h);
        const left=Math.min(a.x,b.x,c.x,d.x),top=Math.min(a.y,b.y,c.y,d.y);
        return {x:left,y:top,width:Math.max(a.x,b.x,c.x,d.x)-left,height:Math.max(a.y,b.y,c.y,d.y)-top};
    }
    function bounds(e,direction=1){
        return coords(e,{x:0,y:0,width:e.bounds.width,height:e.bounds.height},direction);
    }
    // Local coordinates start at the upper left, even for a curved
    // surface. A managed override may punch holes in the rectangle.
    function accepts(e,x,y){
        const id=S.doc.types?.$hitShapes?.[e.$type];
        return id==null||!!S.run(id,[e,v2(x,y)]);
    }
    function findAt(panel,pos,all=null){
        let found=null;
        function pick(e){
            if(!e.node||!S.active(e.node)||!e.node.s.x||!e.node.s.y)return;
            const p=coords(e,pos,-1);
            const hit=p.x>=0&&p.x<e.bounds.width&&p.y>=0&&p.y<e.bounds.height&&accepts(e,p.x,p.y);
            if(hit&&e.node.visible&&!e.ignore){found=e;if(all)all.push(e)}
            if(e.body&&!hit)return;
            const mask=e.node.ui?.mask;
            if(mask?.component.$enabled){
                const [l,b,r,t]=mask.padding;
                if(!hit||p.x<l||p.y<t||p.x>=e.bounds.width-r||p.y>=e.bounds.height-b)return;
            }
            for(const child of e.children)pick(child);
        }
        if(panel.root)pick(panel.root);
        const layers=panel.display?.layers;
        if(layers&&panel===layers[layers.length-1])
            for(const e of panel.display.root.children)if(e.panel===panel&&e!==panel.root)pick(e);
        if(all)all.reverse();return found;
    }
    // Shared callback definitions have identity. Registering one twice is
    // different from local RegisterCallback, which replaces the user data
    // of an existing subscription with the same delegate and phase.
    const definition=api+'EventCallbackDefinition';
    function eventDefinition(kind,x,name,args,generic,param,valueType,set){
        const [a,b,c]=args;
        if(kind==='EventArg')return {$type:api+'EventArg`1'};
        if(kind==='EventArg`1'){
            if(name==='Unregister')return +!!a.eventArgs?.delete(x);
            if(!a.eventArgs)a.eventArgs=new Map();
            if(a.eventArgs.has(x))throw S.exception('Event argument already registered','System.InvalidOperationException');
            a.eventArgs.set(x,M.copy(S.get(b)));
            return;
        }
        if(kind==='EventCallback'){
            const parameter=args.length===3?b:null;
            const self=param===api+'EventCallback`2'&&!parameter;
            const flags=parameter?c:b;
            const token={fn:a,event:key(generic),self,parameter,valueType,flags};
            return {$type:definition+(self?'`1':''),$struct:true,token};
        }
        if(name==='As'||name==='op_Implicit')return {$type:definition+'`1',$struct:true,token:(name==='As'?x:a).token};
        if(name==='.ctor'){
            const array=S.get(a);
            const defs=Array.isArray(array)?array:array.values.slice(array.first,array.first+array.length);
            return set({$type:api+kind,$struct:true,defs:defs.map(d=>d.token)});
        }
        const defs=x.defs||[x.token];
        if(name==='IsRegistered')return +(defs.length>0&&defs.every(token=>a.handlers[token.event]?.some(h=>h.token===token)));
        for(const token of defs){
            const {fn,event,self,parameter,flags}=token;
            const h=a.handlers[event]||(a.handlers[event]=[]);
            if(name==='Unregister'){
                const index=h.findIndex(entry=>entry.token===token);
                if(index!==-1)h.splice(index,1);
            }else{
                h.push({token,fn,trickle:!!(flags&1),includeDisabled:!!(flags&2),once:!!(flags&4),removable:!!(flags&8),
                    user:self||!!parameter,arg:self?a:null,parameter,valueType:token.valueType});
            }
        }
        interactive(a);
    }
    function events(e,event,fn,remove=false,trickle=false,user=false,arg=null,once=false,valueType=null,flags=0){
        const handlers=e.handlers[event]||(e.handlers[event]=[]);
        const index=handlers.findIndex(entry=>!entry.token&&fn.id===entry.fn.id&&fn.receiver===entry.fn.receiver&&entry.trickle===trickle&&entry.valueType===valueType);
        if(remove){if(index!==-1)handlers.splice(index,1)}
        else if(index<0)handlers.push({fn,trickle,user,arg,once:once||!!(flags&4),includeDisabled:!!(flags&2),removable:!!(flags&8),valueType});
        else if(user)handlers[index].arg=arg;
        interactive(e);
    }
    function interactive(e){
        const n=e.node;
        if(n){
            // Registering a listener on a parent must not recreate its
            // children, drop an active drag or re-run paint callbacks.
            const target=opts(e);
            if(target&&!n.control){
                target.target=n.id;
                n.ui.control=target;
                const c=S.ui.attachControl(n,target);
                c.target=n.id;c.element=e;
                S.ui.navigation?.hydrateControl(c,id=>id);
            }
            refreshPointer(e);
        }
        dirty(e);
    }
    function writeText(x,value,notify){
        const previousValue=x.caption??x.text??'';
        if((x.text??'')===value)return;
        x.text=value;
        if(textSelection)textSelection.changed(x);
        dirty(x,'text');
        if(notify){
            if(x.panel)emit(x,'Change',{previousValue,newValue:value,valueType:'System.String'},true);
            S.panelData?.changed(x,'text');
            S.panelData?.changed(x,'value');
        }
    }
    function call(type,name,target,args,generic,param,eventValue){
        const kind=short(type),receiver=S.get(target),[a,b,c,d]=args,k=name.slice(4),get=name.startsWith('get_');
        const x=receiver?.editOwner&&(kind==='ITextSelection'||kind==='ITextEdition')?receiver.editOwner:receiver;
        const set=value=>{if(target?.$ref)S.write(target,value);return value};
        if(name==='SendEvent'&&(kind==='IEventHandler'||kind==='CallbackEventHandler'||kind==='VisualElement'))return input.send(x,a);
        if(name==='GetPooled'||name==='.ctor'&&(/^(Pointer|Mouse)(Down|Move|Up|Cancel|Over|Out|Enter|Leave)Event$/.test(kind)||
            ['WheelEvent','NavigationMoveEvent','NavigationSubmitEvent','NavigationCancelEvent','ClickEvent','GeometryChangedEvent','ChangeEvent`1'].includes(kind))){
            const inherited=['EventBase`1','NavigationEventBase`1','KeyboardEventBase`1',
                'PointerEventBase`1','MouseEventBase`1'].includes(kind);
            const created=input.pooled(inherited?short(generic):kind,inherited?eventValue:generic,args);
            if(name==='.ctor'&&x)return Object.assign(x,created);
            return created;
        }
        if(kind==='EventBase`1'||kind==='NavigationEventBase`1'||kind==='KeyboardEventBase`1'||kind==='NavigationMoveEvent')
            return input.call(kind,name,x,args,param);
        if(kind==='UIAnimationClip'&&name==='.ctor')return {$asset:true,$clone:true,$type:type,length:0,tracks:[],name:''};
        if(grid?.types.has(kind))return grid.call(kind,name,x,a,b,param,set);
        if(surfaces?.types.has(kind))return surfaces.call(kind,name,x,a,b,param,set);
        if(kind==='UniqueStyleString')return unique(name,x,args,set);
        if(kind==='FillGradient'||kind==='VectorImage'||kind==='MeshGenerationContext'||kind==='MeshWriteData'||
            kind==='Painter2D'||kind==='Vertex'||kind==='UIMesh'||kind==='TempMeshAllocator'||kind==='MeshModificationContext'||
            kind==='DrawData'||kind==='DrawDataEnumerable'||kind==='DrawDataEnumerator')return painter.call(kind,name,x,args,set,generic);
        if(name==='AddMeshModifier'||name==='RemoveMeshModifier'||name==='ClearMeshModifiers')
            return painter.meshes.register(x,name,args,dirty);
        if(styles&&(name==='get_customStyle'||kind==='ICustomStyle'||kind==='CustomStyleProperty`1'))
            return styles.custom(kind,name,x,args,generic,param,eventValue,set);
        if(kind==='GeometryChangedEvent'&&get&&(k==='oldRect'||k==='newRect'))return {...x[k]};
        if(kind==='PanelChangedEventBase`1'||kind==='AttachToPanelEvent'||kind==='DetachFromPanelEvent')return x[k]??null;
        if(styles&&(name==='get_styleSheets'||kind==='VisualElementStyleSheetSet'))return styles.call(name,x,args);
        if(metrics&&(kind==='TextInputBaseField`1'&&(name==='MeasureTextSize'||name==='get_cursorPosition')||
           kind==='TextElement'&&(name==='MeasureTextSize'||name==='get_isElided')||
           kind==='ITextSelection'&&(name==='get_cursorPosition'||name==='GetCursorPositionFromStringIndex')))
            return metrics.call(x,name,args);
        if(textSelection?.handles(x,kind,name))return textSelection.call(x,name,args);
        if(motion&&(kind.startsWith('Experimental.')||kind==='IExperimentalFeatures'||name==='get_experimental'))
            return motion.call(kind,name,target,x,args,generic,param);
        if(kind==='Rotate'||kind==='Translate'||kind==='Scale'||kind==='StyleRotate'||kind==='StyleTranslate'||kind==='StyleScale')
            return motionMethod(kind,name,x,a,b,c,param,set);
        if(kind==='Angle'){
            const make=(value,unit)=>({$type:type,$struct:true,value,unit});
            const units=['Degrees','Gradians','Radians','Turns'],scale=[360,400,2*Math.PI,1];
            if(name==='.ctor'||name==='op_Implicit')return set(make(a,b||0));
            const unit=units.indexOf(name);
            if(unit>=0)return make(a,unit);
            if(get)return x[k];
            if(name.startsWith('set_')){x[k]=a;return}
            if(name==='ToString')return angleString(x);
            if(name==='GetHashCode')return angleHash(x);
            if(name.startsWith('To'))return Math.fround(x.value/scale[x.unit]*scale[units.indexOf(name.slice(2))]);
            const l=name==='Equals'?x:a,right=name==='Equals'?a:b,r=right?.$box?right.value:right;
            return +((r?.$type===type&&l.value===r.value&&l.unit===r.unit)===(name!=='op_Inequality'));
        }
        if(kind==='VisualElement+Hierarchy'){
            if(name==='Equals')return +(x===a);
            if(name.startsWith('op_'))return +((a===b)===(name==='op_Equality'));
        }
        if(kind==='PanelRenderer')return renderCall(name,x,a,param);
        if(kind==='AuthoringIdPath')return pathCall(name,x,a,set);
        if(kind==='TextElement'&&(name==='SetText'||name==='SetTextUtf8'||name==='EnsureTextCapacity'))return setBuffer(x,name,a,b,c,param);
        if(kind==='StyleTextShadow'||kind==='TextShadow')return shadowCall(kind,name,x,a,b,param,set);
        if(kind==='VisualElementReference'||kind==='VisualElementReference`1')return elementReference(type,name,x,a,b,generic);
        if(kind.startsWith('VisualElementAssetReferenceTable'))return referenceCall(name,x,args,generic);
        if(kind==='UIDocument'){
            if(name==='FindUIDocument'){
                for(let e=a;e;e=e.parent)if(e.documentOwner)return e.documentOwner;
                return null;
            }
            if(name==='get_parentUI')return x.parentUI;
            if(k==='position'||k==='pivotReferenceSize'||k==='generateAccessibilityHierarchy'){
                if(get)return k==='generateAccessibilityHierarchy'?+x[k]:x[k];
                if(x[k]!==a){
                    x[k]=a;
                    if(k==='position'&&x.parentUI&&x.root){
                        x.root.style.position=a;
                        dirty(x.root);
                    }
                    x.panel.dirty=true;
                }
                return;
            }
            if(name==='set_visualTreeAsset'||name==='set_panelSettings')return renderCall(name,x,a,param);
            if(name==='get_rootVisualElement')return x.root;
            if(name==='get_runtimePanel')return x.connected&&x.settings?publicPanel(x.root?.panel):null;
            if(name==='get_panelSettings')return x.settings;
            if(name==='get_visualTreeAsset')return x.asset;
            if(name==='get_sortingOrder')return x.order;
            if(name==='set_sortingOrder'){
                if(x.order!==a){
                    x.order=a;
                    if(x.parentUI)sortInside(x.parentUI);else sortDocuments(x.panel.display);
                    x.panel.dirty=x.panel.reordered=true;
                }
                return;
            }
            const space=x.space||x.placement;
            if(get){
                if(k==='worldSpaceSize')return v2(space?.width||x.panel.width,space?.height||x.panel.height);
                if(k==='worldSpaceSizeMode')return space?.mode||0;
                if(k==='pivot')return space?.pivot||0;
            }
            if(!space)return;
            if(k==='worldSpaceSize'){space.width=a.x;space.height=a.y}
            if(k==='worldSpaceSizeMode')space.mode=a;
            if(k==='pivot')space.pivot=a;
            if(!x.space)return;
            const layout=x.$node.raw.document.layout||x.asset?.layout;
            x.panel.width=(space.mode&&space.width)||layout?.width||x.panel.width;
            x.panel.height=(space.mode&&space.height)||layout?.height||x.panel.height;
            x.panel.dirty=true;return;
        }
        if(kind==='PanelSettings'){
            if(k==='renderMode')return get?x.renderMode||0:switchRendering(x,a);
            if(k==='colliderUpdateMode'||k==='colliderIsTrigger'){
                if(get)return +(x[k]??0);
                if(x[k]!==a){
                    x[k]=a;
                    for(const p of panels)if(p.document.settings===x&&p.document.space){
                        panelShape(p,p.shown);panelExtents(p);
                    }
                }
                return;
            }
            if(views&&k!=='themeStyleSheet'&&k!=='extraVertexChannels'){
                if(name==='SetScreenToPanelSpaceFunction'||name==='SetScreenToPanelSpaceFunction3D'){
                    x.mapToPanel=a;
                    return;
                }
                if(get)return views.get(x,k);
                return views.set(x,k,a);
            }
            if(get)return k==='referenceResolution'?vec(x.resolution):x[k]??(k==='themeStyleSheet'?null:0);
            if(k==='themeStyleSheet'||k==='extraVertexChannels'){
                const before=x[k];if(before===a)return;
                x[k]=a;
                for(const p of panels)if(p.document.settings===x){
                    if(k==='themeStyleSheet')changeTheme(p.document,before,a);
                    else{p.extra=null;p.dirty=true}
                }
                return;
            }
            if(k==='match'&&x.match!==a){
                x.match=clamp(a);
                for(const panel of panels)if(panel.document.settings===x)panel.dirty=true;
            }
            return;
        }
        if(kind==='VisualTreeAsset'){
            const tree=template(x);
            if(a?.children){
                const table=b&&!c?referenceTable(a,tree):null;
                const start=a.children.length,count=tree.children.length;
                for(const child of tree.children.slice())insert(a,child,a.children.length);
                if(c){S.write(b,start);S.write(c,count)}
                else if(b)S.write(b,table);
                return;
            }
            return tree;
        }
        if(kind.startsWith('UQuery'))return selectors(kind,name,x,args,generic);
        if(kind==='IStyle'||kind==='IResolvedStyle'){
            const owner=x.$owner;
            if(name==='Clear')return transitions.clear(owner,!!a);
            if(k==='unityCurvature')return curves.style(owner,get,kind==='IResolvedStyle',a);
            if(k==='unityTextAutoSize'){
                if(!get)return write(owner,k,a.m_Keyword?{keyword:a.m_Keyword}:copy(a.m_Value));
                const item=Object.prototype.hasOwnProperty.call(owner.style,k)?owner.style[k]:null;
                return {$type:api+'StyleTextAutoSize',$struct:true,
                    m_Value:item&&!item.keyword?copy(item):{$type:api+'TextAutoSize',$struct:true,
                        m_Mode:0,m_MinSize:lengthValue(),m_MaxSize:lengthValue()},
                    m_Keyword:item?item.keyword||0:1};
            }
            if(clips&&(k.startsWith('animation')||k==='unityAnimationClip'))
                return clips.style(owner,k,get,kind==='IResolvedStyle',a);
            if(filters&&(k==='filter'||k==='backdropFilter'))
                return filters.style(owner,k,kind==='IResolvedStyle',get,a);
            if(backgrounds&&backgrounds.type[k])return backgrounds.style(owner,k,kind==='IResolvedStyle',get,a);
            if(k==='unityMaterial'){
                if(get)return surfaces.readMaterial(owner,kind==='IResolvedStyle');
                const value=a?.m_Keyword?{keyword:a.m_Keyword}:copy(a?.m_Value??surfaces.material());
                return write(owner,k,value);
            }
            if(k==='translate'||k==='scale'||k==='rotate')return motionStyle(owner,k,get,kind==='IResolvedStyle',a);
            if(grid?.properties.has(k))return grid.style(owner,k,kind==='IResolvedStyle',get,a);
            if(get&&isLength(k))return dimensionStyle(owner,k,kind==='IResolvedStyle');
            if(get&&surfaces&&['boxShadow','unityFontDefinition','backgroundImage','unityFont','zIndex'].includes(k)){
                const resolved=kind==='IResolvedStyle';
                let value=resolved?read(owner,k):Object.prototype.hasOwnProperty.call(owner.style,k)?owner.style[k]:null;
                if(k==='zIndex'&&resolved&&owner.style.zIndex==null&&owner.raw.zIndex==null)value={keyword:2};
                const keyword=value==null?1:value.keyword||0;
                const type={boxShadow:'StyleBoxShadow',unityFontDefinition:'StyleFontDefinition',
                    backgroundImage:'StyleBackground',unityFont:'StyleFont',zIndex:'StyleInt'}[k];
                if(keyword)value=type==='StyleInt'?0:surfaces.emptyValue(type).value;
                if(resolved&&type!=='StyleInt')return copy(value);
                return {$type:api+type,$struct:true,$style:true,keyword,value:copy(value)};
            }
            if(get&&k==='textShadow'&&kind==='IStyle'){
                const value=owner.style.textShadow,inline=Object.prototype.hasOwnProperty.call(owner.style,k);
                return {$type:api+'StyleTextShadow',$style:true,$struct:true,value:inline&&value?copy(value):plainShadow(),keyword:inline&&value?0:1};
            }
            if(get&&k==='transformOrigin'){
                if(kind==='IResolvedStyle')return resolvedOrigin(owner);
                const pending=owner.transitions?.get(k),inline=Object.prototype.hasOwnProperty.call(owner.style,k);
                const val=pending?pending.target:inline?owner.style[k]:null;
                const keyword=pending?.clear||!val?1:val.keyword||0;
                return {$type:api+'StyleTransformOrigin',$struct:true,$style:true,keyword,value:keyword?originValue(0,0):originValue(val.x,val.y,val.z)};
            }
            if(get&&kind==='IResolvedStyle'&&k==='unityBackgroundScaleMode')
                return {$type:api+'StyleEnum`1',$struct:true,$style:true,value:read(owner,k),keyword:0};
            if(get&&kind==='IStyle'&&['cursor','unitySliceTop','unitySliceRight','unitySliceBottom','unitySliceLeft',
                'unitySliceScale','unitySliceType','overflow','unityTextGenerator','textOverflow','unityOverflowClipBox','unityTextOverflowPosition',
                'unityBackgroundScaleMode','backgroundImage'].includes(k)){
                const inline=Object.prototype.hasOwnProperty.call(owner.style,k);
                const v=inline?owner.style[k]:null;
                const empty=k==='backgroundImage'?background():k==='cursor'?{$type:api+'Cursor',hotspot:v2(),texture:null}:0;
                return {$struct:true,$style:true,keyword:v==null?1:v.keyword||0,value:v==null||v.keyword?empty:copy(v)};
            }
            if(get&&kind==='IResolvedStyle'&&borderWidth.includes(k))return edgeWidth(owner,k);
            if(get)return transitions.style(owner,k,kind==='IResolvedStyle');
            return write(owner,k,a?.$style?a.keyword?{keyword:a.keyword}:a.value:a);
        }
        if(kind==='TransformOrigin'||kind==='StyleTransformOrigin')return originMethod(kind,name,x,a,b,c,param,set);
        if(kind==='Length'||kind==='StyleLength')return dimension(kind,name,x,a,b,param,set);
        if(kind==='Cursor'){
            if(get)return k==='hotspot'?copy(x.hotspot||v2()):x[k]??null;
            if(name.startsWith('set_'))return set({...x,[k]:k==='hotspot'?copy(a):a});
        }
        if(kind==='Background'){
            if(get)return x[k]??null;
            if(name.startsWith('set_')){
                const value={...x,[k]:a};
                if(a)for(const other of ['sprite','texture','vectorImage','renderTexture'])if(other!==k)value[other]=null;
                return set(value);
            }
            return background(a);
        }
        if(transitions.types.has(kind))return transitions.call(kind,name,x,a,b,param,set);
        if(kind==='StyleEnum`1'||kind==='StyleFloat'||kind==='StyleInt'||kind==='StyleColor'){
            const tint=kind==='StyleColor';
            const zero=()=>tint?color(0,0,0,0):0;
            const wrap=(value,keyword)=>({$style:true,$struct:true,$type:type,value:copy(value),keyword});
            if(name==='.ctor'||name==='op_Implicit'){
                const keyword=param===api+'StyleKeyword';
                return set(wrap(keyword?zero():a,keyword?a:0));
            }
            if(name==='get_value')return x.keyword?zero():copy(x.value);
            if(name==='get_keyword')return x.keyword||0;
            if(name==='set_value')return set(wrap(a,0));
            if(name==='set_keyword')return set(wrap(x.value??zero(),a));
            if(name==='op_Equality'||name==='op_Inequality'){
                const same=a.keyword===b.keyword&&(tint?
                    ['r','g','b','a'].every(k=>a.value?.[k]===b.value?.[k]):a.value===b.value);
                return +(same===(name==='op_Equality'));
            }
        }
        if(kind.startsWith('Style')){
            if(name==='.ctor'||name==='op_Implicit'){
                const keyword=param===api+'StyleKeyword';
                if(kind==='StyleBackground'&&!keyword)return set({$type:type,$struct:true,$style:true,value:background(a),keyword:0});
                return set({$style:true,value:keyword?null:a,keyword:keyword?a:0});
            }
            if(name==='op_Equality'||name==='op_Inequality')return +((a.value===b.value&&a.keyword===b.keyword)===(name==='op_Equality'));
            if(get)return copy(x[k]);
            x[k]=copy(a);return;
        }
        if(kind==='ITransform')return transform(x.$owner,name,k,a);
        if(kind==='IRuntimePanel'){
            if(k==='panelSettings')return x.document.settings;
            if(get)return x.selectable||null;
            x.selectable=a;
            return;
        }
        if(kind==='IPanel'){
            if(k==='contextualMenuManager')return x.contextualMenuManager||null;
            if(k==='focusController')return input.controller(x);
            if(name==='Pick')return pickDisplay(x,a);
            if(name==='PickAll'){if(b)b.length=0;return pickDisplay(x,a,b)}
            if(k==='contextType')return 0;
            if(k==='extraVertexChannels'){
                if(get)return x.extra??x.document.settings?.extraVertexChannels??0;
                x.extra=a;x.dirty=true;return;
            }
            if(k==='isDirty')return +!!(x.dirty||x.updates?.size||x.structureChanged||x.paintPending);
            if(k==='scaledPixelsPerPoint')return x.density||1;
            return x.root;
        }
        if(name==='get_resourcesReleased')return +!!x.released;
        if(name==='ReleaseResources'){
            if(x.released)return;
            visit(x,e=>{e.released=true;if(e.parts)S.panelData.releaseParts(e);input.detach(e);if(motion)motion.release(e)});
            for(const item of scheduled)if(item.e.released)scheduled.delete(item);
            return;
        }
        if(kind==='RuntimePanelUtils'){
            const w=S.call('Screen','get_width',null,[]),h=S.call('Screen','get_height',null,[]);
            const map=(x,y)=>views&&!a.document?.space?views.screen(a,x,y):v2(x*a.width/w,y*a.height/h);
            // ScreenToPanel accepts a top-left origin. WorldToScreenPoint
            // uses Unity's lower-left origin, including for cameras with a
            // partial viewport. Flip the projected position exactly once.
            if(name==='ScreenToPanel')return map(b.x,b.y);
            const rectangle=name==='CameraTransformWorldToPanelRect',camera=rectangle?d:c;
            const project=p=>{
                const pixel=S.call('Camera','WorldToScreenPoint',camera,[p]);
                return map(pixel.x,h-pixel.y);
            };
            const start=project(b);
            if(!rectangle)return start;
            // Project both corners. Perspective, camera roll and an
            // off-axis projection all affect the signed result.
            const view=S.call('Camera','get_worldToCameraMatrix',camera,[]);
            const delta=S.values.call('Matrix4x4','MultiplyVector',view,[v(c.x,-c.y,0)]);
            const end=project(add(b,delta));
            return {x:start.x,y:start.y,width:end.x-start.x,height:end.y-start.y};
        }
        if(kind==='VisualElementExtensions'||kind==='VisualElementTransformExtensions'){
            if(name==='StretchToParentSize'){write(a,'width',{value:100,unit:1});write(a,'height',{value:100,unit:1});return}
            if(name==='AddManipulator'||name==='RemoveManipulator'){
                if(name==='AddManipulator'||a===input.getTarget(b))input.setTarget(b,name==='AddManipulator'?a:null);
                interactive(a);return;
            }
            if(name==='ChangeCoordinatesTo')return coords(b,coords(a,c,1),-1);
            return coords(a,b,name==='WorldToLocal'?-1:1);
        }
        // A virtual Focusable call still has to dispatch to Foldout's
        // override before the shared input handler.
        if(groups&&kind==='Focusable'&&x?.kind==='Foldout'&&name==='set_focusable')
            return groups.method(x,name,a);
        if(['PointerManipulator','MouseManipulator','ManipulatorActivationFilter','MouseEventBase`1','IMouseEvent',
            'Clickable','Manipulator','IManipulator','Focusable','FocusController','PointerCaptureHelper','MouseCaptureController','MouseCaptureEventBase`1','EventBase',
            'IKeyboardEvent','IPointerEvent','PointerEventBase`1','PointerCaptureEventBase`1','FocusEventBase`1','WheelEvent'].includes(kind)||
            kind==='VisualElement'&&['get_focusController','get_canGrabFocus','Focus'].includes(name))
            return input.call(kind,name,x,args,param);
        if(kind==='TimerState')return timerState(name,x,a,b);
        if(kind==='INotifyValueChangedExtensions'){events(a,'Change',b,name.startsWith('Unregister'),false,false,null,false,generic||null);return 1}
        if(kind==='EventCallback`1'||kind==='EventCallback`2'){
            if(name==='.ctor')return {id:b,receiver:a,args:kind.endsWith('2')?2:1};
            return S.broadcast(x,args);
        }
        if(kind==='EventCallback'||kind.startsWith('EventCallbackDefinition')||kind.startsWith('EventCallbackGroup')||kind==='EventArg'||kind==='EventArg`1')
            return eventDefinition(kind,x,name,args,generic,param,eventValue,set);
        if(kind==='CallbackEventHandler'){
            if(name==='UnregisterAllRemovableCallbacks'){
                for(const event of Object.keys(x.handlers))
                    x.handlers[event]=x.handlers[event].filter(v=>!v.removable);
                interactive(x);
                return;
            }
            const user=param===api+'EventCallback`2'&&name!=='UnregisterCallback';
            const flags=user?c:b;
            return events(x,key(generic),a,name==='UnregisterCallback',!!(flags&1),user,b,name==='RegisterCallbackOnce',eventValue,flags);
        }
        if(kind==='InputEvent')return x[k];
        if(kind==='BaseField`1+IgnoreValidationScope'&&name==='Dispose'){
            if(x?.field)x.field.skipValidation=x.previous;
            return;
        }
        if(groups&&name!=='.ctor'&&(
            groups.handles(kind)||((groups.handles(x?.kind)||x?.kind==='Toggle')&&
                (name==='get_toggleOnLabelClick'||name==='set_toggleOnLabelClick'||
                x.kind==='Foldout'&&name==='set_focusable'||x.kind==='RadioButton'&&(name==='get_text'||name==='set_text')))))
            return groups.method(x,name,a);
        if(panes&&name!=='.ctor'&&panes.handles(kind))return panes.call(x,name,a);
        if(tabs&&name!=='.ctor'&&x?.content){
            if(tabs.handles(kind)||x.options&&['get_value','set_value','SetValueWithoutNotify'].includes(name))
                return tabs.call(x,name,a,b);
            if(x.options&&name==='EqualsCurrentValue')return +tabs.same(x.value,a);
            if(x.options&&name==='UpdateMixedValueContent')return tabs.paintGroup(x);
        }
        if(kind==='BaseField`1'||kind==='AbstractBaseField'){
            switch(name){
                case 'add_onValidateValue':if(a)(x.validators||(x.validators=[])).push(a);return;
                case 'remove_onValidateValue':{
                    const idx=x.validators?.findIndex(fn=>S.delegateCall('op_Equality',null,[fn,a]))??-1;
                    if(idx>=0)x.validators.splice(idx,1);
                    return;
                }
                case 'get_rawValue':case 'GetValueBeforeChange':return copy(x.value);
                case 'set_rawValue':x.value=copy(a);return;
                case 'EqualsCurrentValue':return +S.boxes.equal(x.value,a);
                case 'get_isValidationIgnored':return +!!x.skipValidation;
                case 'ValidatedValue':return validate(x,a);
                case 'IgnoreValidation':{
                    const previous=!!x.skipValidation;
                    x.skipValidation=true;
                    return {$struct:true,$type:api+'BaseField`1+IgnoreValidationScope',field:x,previous};
                }
                case 'UpdateMixedValueContent':throw S.exception('Override UpdateMixedValueContent in a custom field','System.NotImplementedException');
            }
        }
        if(kind==='EnumField'){
            if(name==='Init')return initMenu(x,a,b);
            if(name==='get_text')return menuText(x);
        }
        // Button.text owns the caption. The explicit TextElement
        // interface can update the underlying display string independently.
        // Keep that distinction across both silent and notifying writes.
        const textTarget=kind==='TextElement'||kind==='Label'||kind==='Button'||
            kind==='INotifyValueChanged\x601'&&['TextElement','Label','Button'].includes(x?.kind);
        if(textTarget&&name!=='.ctor'){
            if(x.kind==='Button'){
                if(name==='get_iconImage')return icons.get(x);
                if(name==='set_iconImage')return icons.set(x,a);
                if(name==='get_text')return x.caption??x.text??'';
                if(icons&&name==='set_text')return icons.caption(x,a??'');
                if(name==='set_text')x.caption=a??'';
                else if(name==='set_value'||name==='SetValueWithoutNotify')x.caption??=x.text??'';
            }
            if(name==='get_value'||name==='get_text')return x.text??'';
            if(!x?.fieldOwner&&(name==='set_text'||name==='set_value'||name==='SetValueWithoutNotify')){
                return writeText(x,a??'',name!=='SetValueWithoutNotify');
            }
        }
        if(scrollers&&name!=='.ctor'){
            if(kind==='Scroller')return scrollers.barCall(x,name,a);
            if(kind==='ScrollView'&&name!=='get_contentContainer'&&name!=='ScrollTo')
                return scrollers.viewCall(x.scrollOwner||x,name,a);
            if(x?.ownerBar&&x.kind==='Slider'&&['get_lowValue','get_highValue','set_lowValue','set_highValue','set_direction'].includes(name))
                return scrollers.barCall(x.ownerBar,name,a);
        }
        if(x?.range&&(get||name.startsWith('set_'))&&
            (['range','inverted','fill','showInputField','lowLimit','highLimit','minValue','maxValue'].includes(k)||
            !get&&['lowValue','highValue','pageSize','direction'].includes(k)))return ranges.property(x,k,get,a);
        if(lists?.drag?.handles(kind))return lists.drag.call(kind,name,x,args,set);
        if(lists?.columns?.properties.has(kind))return lists.columns.call(kind,name,x,args);
        if(lists&&kind==='TreeViewItemData`1')return lists.trees.value(name,x,args,set);
        if(lists&&kind==='TreeViewExpansionChangedArgs'){
            if(get)return x[k];
            x[k]=a;
            if(target?.$ref)S.write(target,x);
            return;
        }
        if(lists&&name!=='.ctor'&&lists.handles(kind))return lists.call(x,name,args,generic,kind);
        if(x?.fieldLabel){
            if(name==='get_labelElement')return x.fieldLabel;
            if(name==='get_label')return x.fieldLabel.text;
            if(name==='set_label')return setCaption(x,a);
            if(name==='get_showMixedValue')return +!!x.mixed;
            if(name==='set_showMixedValue')return setMixed(x,a);
        }
        if(x?.fieldOwner&&(name==='set_text'||name==='set_value'||name==='SetValueWithoutNotify')){
            const owner=x.fieldOwner;
            if(x.text===a)return;
            const previousValue=x.text;
            x.text=owner.label=a||'';
            if(S.panelData)S.panelData.changed(x,'text');
            dirty(x);dirty(owner);
            if(x.panel&&name!=='SetValueWithoutNotify')emit(x,'Change',{previousValue,newValue:x.text},true);
            return;
        }
        if(x?.entry&&name!=='.ctor'&&(fields.handles(kind)||['ITextSelection','ITextEdition','TextInputBaseField`1',
            'TextValueField`1','INotifyValueChanged`1','BaseField`1'].includes(kind)))
            return fields.call(x,name,args);
        if(kind==='ChangeEvent`1'){
            if(get)return x[k];
            x.stopped=true;x.immediate=name==='StopImmediatePropagation';return;
        }
        if(kind==='IVisualElementScheduler')return schedule(x,a);
        if(kind==='IVisualElementScheduledItem')return timerCall(name,x,a);
        if(name==='.ctor'){
            const e=element({type},null,x);
            if(kind==='BaseField`1'){
                e.customField=generic;e.value=copy(generic.initial);
                e.focusable=true;e.ignore=true;
                if(b)fieldInput(e,b);
            }
            if(e.bar)scrollers.construct(e,args);
            if(e.entry){fields.construct(e,args);fields.mount(e)}
            if(e.fieldLabel){
                if(e.entry)setCaption(e,e.label);
                else if(typeof a==='string'&&(kind!=='DropdownField'||Array.isArray(b)))setCaption(e,a);
            }
            if(kind==='EnumField'){
                const value=args.length===2?b:a;
                if(value!=null)initMenu(e,value,false);
            }
            if(groups?.handles(kind))groups.construct(e,args);
            if(panes?.handles(kind))panes.construct(e,args);
            if(tabs&&e.content)tabs.construct(e,a,b);
            if(e.list)lists.construct(e,args);
            if(kind==='ScrollView')e.mode=a??0;
            if(kind==='Button'){
                const action=args.length===2?b:a;
                if(action)e.clickable.clicked=action;
                if(args.length===2)icons.set(e,a);
            }
            if(kind==='Label')e.text=a||'';
            if(e.range)ranges.construct(e,args);
            if(kind==='DropdownField'){
                const i=args.findIndex(Array.isArray);
                if(i!==-1){e.choices=args[i];e.index=typeof args[i+1]==='number'?args[i+1]:e.choices.indexOf(args[i+1]);e.value=e.choices[e.index]||''}
            }
            return e;
        }
        // Public hierarchy operations use the logical content container.
        // VisualElement.Hierarchy deliberately addresses the generated parts.
        const host=kind==='VisualElement+Hierarchy'?x:x?.content||x;
        switch(name){
            case 'get_generateVisualContent':return x.generate||null;
            case 'set_generateVisualContent':x.generate=a;x.repaint=true;dirty(x);return;
            case 'MarkDirtyRepaint':x.repaint=true;dirty(x,'repaint');return;
            case 'get_hierarchy':return x;
            case 'Sort':host.children.sort((l,r)=>S.broadcast(a,[l,r]));dirty(host);return;
            case 'PlaceInFront':case 'PlaceBehind':{
                if(!x.parent||a?.parent!==x.parent)throw S.exception('Expected sibling elements');
                if(x===a)return;
                const list=x.parent.children;
                list.splice(list.indexOf(x),1);list.splice(list.indexOf(a)+(name==='PlaceInFront'?1:0),0,x);
                dirty(x);return;
            }
            case 'get_style':return x.style;
            case 'get_resolvedStyle':return x.resolved;
            case 'get_transform':return x.transform;
            case 'get_parent':return kind==='VisualElement+Hierarchy'?x.parent:logicalParent(x);
            case 'get_panel':return x.panel?.document?.renderer&&!x.panel.document.connected?null:publicPanel(x.panel);
            case 'get_contentContainer':return x.list?null:x.content||x.scrollOwner||x;
            case 'get_schedule':return x;
            case 'get_childCount':return host.children.length;
            case 'get_Item':case 'ElementAt':return S.at(host.children,a);
            case 'IndexOf':return host.children.indexOf(a);
            case 'Children':return host.children.slice();
            case 'Contains':return +(a!==x&&inTree(x,a));
            case 'Add':return insert(host,a,host.children.length,x);
            case 'Insert':return insert(host,b,a,x);
            case 'Remove':if(a.parent===host)remove(a);return;
            case 'RemoveAt':return remove(S.at(host.children,a));
            case 'RemoveFromHierarchy':return remove(x);
            case 'Clear':for(const child of host.children.slice())remove(child);return;
            case 'BringToFront':case 'SendToBack':
                if(x.parent){
                    const siblings=x.parent.children;siblings.splice(siblings.indexOf(x),1);
                    if(name==='BringToFront')siblings.push(x);else siblings.unshift(x);dirty(x);
                }
                return;
            case 'GetFirstOfType':case 'GetFirstAncestorOfType':{
                for(let p=name==='GetFirstOfType'?x:x.parent;p;p=p.parent)
                    if(generic===api+'VisualElement'||short(generic)===p.kind||S.matches(p,generic))return p;
                return null;
            }
            case 'FindAncestorUserData':{
                for(let p=logicalParent(x);p;p=logicalParent(p))if(p.userData!=null)return p.userData;
                return null;
            }
            case 'FindCommonAncestor':{
                for(let p=x;p;p=p.parent)if(inTree(p,a))return p;
                return null;
            }
            case 'ContainsPoint':return +(a.x>=0&&a.y>=0&&a.x<x.bounds.width&&a.y<x.bounds.height);
            case 'set_enabledSelf':case 'SetEnabled':
                if(x.released)throw S.exception('Cannot change enabledSelf after resources have been released','System.InvalidOperationException');
                if(x.enabled===!!a)return;
                x.enabled=!!a;
                if(!x.enabled)visit(x,input.detach);
                S.panelData?.changed(x,'enabledSelf');
                dirty(x);return;
            case 'get_enabledSelf':return +x.enabled;
            case 'get_enabledInHierarchy':return +enabled(x);
            case 'get_layout':return copy(x.local||x.bounds);
            case 'get_worldBound':return bounds(x);
            case 'get_worldTransform':return worldMatrix(x);
            case 'get_scaledPixelsPerPoint':return x.panel?.density||1;
            case 'get_visualTreeAssetSource':return x.sourceAsset||null;
            // :root is scoped to the current style sheet during matching.
            // Neither the runtime panel nor a document owns it permanently.
            case 'get_hasRootPseudoState':return +!!x.rootPseudo;
            case 'get_hasActivePseudoState':return +styles.hasState(x,':active');
            case 'get_hasInactivePseudoState':return +styles.hasState(x,':inactive');
            case 'get_hasFocusPseudoState':return +styles.hasState(x,':focus');
            case 'get_hasHoverPseudoState':return +styles.hasState(x,':hover');
            case 'get_hasCheckedPseudoState':return +styles.hasState(x,':checked');
            case 'get_hasEnabledPseudoState':return +enabled(x);
            case 'get_hasDisabledPseudoState':return +!enabled(x);
            case 'SetActivePseudoState':x.activeState=!!a;dirty(x);return;
            case 'SetCheckedPseudoState':x.checkedState=!!a;dirty(x);return;
            case 'MarkDirtyStyles':dirty(x);return;
            case 'IsMarkedForRepaint':{
                const p=x.panel;
                const root=x===p?.root&&(p.layers||p.display);
                return +!!((root?!p.presented:!x.node)||x.repaint||x.invalidPaint);
            }
            case 'get_viewDataKey':return x.viewKey??x.raw.viewKey??null;
            case 'set_viewDataKey':x.viewKey=a;return;
            // The Play Mode tint is editor-only. In Unity's player this
            // property always reads true and writes do not dirty the view.
            case 'get_disablePlayModeTint':return 1;
            case 'set_disablePlayModeTint':return;
            case 'get_languageDirection':return x.languageDirection??x.raw.languageDirection??0;
            case 'set_languageDirection':x.languageDirection=a;dirty(x);S.panelData?.changed(x,k);return;
            case 'get_dataSourceType':return x.sourceType||null;
            case 'set_dataSourceType':x.sourceType=a;S.panelData?.changed(x,k);return;
            case 'Overlaps':return +(Math.min(a.x,a.x+a.width)<x.bounds.width&&Math.max(a.x,a.x+a.width)>0&&
                Math.min(a.y,a.y+a.height)<x.bounds.height&&Math.max(a.y,a.y+a.height)>0);
            case 'get_mode':return x.mode??x.raw.mode??0;
            case 'set_mode':x.mode=a;dirty(x);return;
            case 'get_scrollOffset':return x.pendingScroll?copy(x.pendingScroll):x.body?v2(-x.body.p.x,x.body.p.y):vec(x.raw.scrollOffset||[0,0]);
            case 'set_scrollOffset':x.pendingScroll=copy(a);dirty(x);return;
            case 'ScrollTo':{
                const owner=x.scrollOwner||x;
                if(!inTree(owner,a))throw S.exception('ScrollTo needs a child of this view');
                if(!owner.body||!a.node)return;
                const child=bounds(a),view=bounds(owner.scrolling?.viewport||owner);
                const axis=(start,size,beg,length)=>start<beg?start-beg:Math.max(0,start+size-beg-length);
                const p=v2(-owner.body.p.x+axis(child.x,child.width,view.x,view.width),
                    owner.body.p.y+axis(child.y,child.height,view.y,view.height));
                if(owner.scrolling)return scrollers.request(owner,p);
                owner.pendingScroll=p;dirty(owner);return;
            }
            case 'get_contentRect':{
                const r=x.bounds;
                const [l,t,rgt,b]=contentInsets(x,x.parent?.bounds.width??r.width);
                return {x:l,y:t,width:Math.max(0,r.width-l-rgt),height:Math.max(0,r.height-t-b)};
            }
            case 'get_localBound':return bounds(x,0);
            case 'get_visible':return +!read(x,'visibility');
            case 'set_visible':return write(x,'visibility',+!a);
            case 'get_pickingMode':return +x.ignore;
            case 'set_pickingMode':x.ignore=!!a;if(x.node)S.ui.target(x.node,!x.ignore&&(!!opts(x)||inheritedPointer(x)));dirty(x);return;
            case 'AddToClassList':case 'RemoveFromClassList':case 'ToggleInClassList':case 'EnableInClassList':
                return editClasses(x,name,args,param);
            case 'ClassListContains':return +x.classes.has(styleText(a));
            case 'ClearClassList':if(x.classes.size){x.classes.clear();dirty(x)}return;
            case 'GetClasses':return readClasses(x,false);
            case 'GetClassNames':return readClasses(x,true);
            case 'get_clickable':return x.clickable||null;
            case 'set_clickable':return input.setButton(x,a);
            case 'remove_clicked':case 'add_clicked':{
                if(!x.clickable)input.setButton(x,input.clickable(null));
                x.clickable.clicked=S.combine(x.clickable.clicked,a,name==='remove_clicked');return;
            }
            case 'get_value':return x.value;
            case 'set_value':case 'SetValueWithoutNotify':return change(x,a,name==='set_value');
            case 'get_pageSize':return x.pageSize??x.raw.pageSize??0;
            case 'set_pageSize':x.pageSize=a;return;
            case 'get_direction':return +!!x.raw.vertical;
            case 'set_direction':x.raw={...x.raw,vertical:a===1};dirty(x);return;
            case 'get_title':return x.progress?.label.text??x.title??'';
            case 'set_title':
                if(x.progress)x.progress.label.text=a??'';
                x.title=a??'';S.panelData?.changed(x,'title');dirty(x,'text');return;
            case 'get_lowValue':return x.low;
            case 'get_highValue':return x.high;
            case 'set_lowValue':case 'set_highValue':x[k==='lowValue'?'low':'high']=a;change(x,x.value,true);dirty(x);return;
            case 'set_index':return change(x,x.choices[a]??null,true);
            case 'get_scaleMode':return x.scaleMode??x.raw.scaleMode??2;
            case 'set_scaleMode':x.scaleMode=a;dirty(x);return;
            case 'get_tintColor':return x.tint||color(...(x.raw.tint||white));
            case 'set_tintColor':x.tint=copy(a);dirty(x);return;
            case 'set_vectorImage':case 'set_sprite':case 'set_image':
                if(a||imageKey(selected(x))===k)x.image=a;
                if(!selected(x))x.uv=null;
                dirty(x);return;
            case 'get_vectorImage':case 'get_sprite':case 'get_image':
                return imageKey(selected(x))===k?selected(x)||null:null;
            case 'get_uv':return {...(x.uv||whole())};
            case 'set_uv':x.uv={...a};dirty(x);return;
            case 'get_sourceRect':return region(x);
            case 'set_sourceRect':setRegion(x,a);return;
        }
        if(get)return x[k]??null;
        if(name.startsWith('set_')){
            if(x[k]===a)return;
            if(k==='name'&&a)styleId(a);
            x[k]=a;
            if(S.panelData)S.panelData.changed(x,k);
            dirty(x);return;
        }
        throw Error('Missing UI Toolkit binding '+type+'.'+name);
    }
    return {accepts,views,menuHost,dropdown,finishLayout,attach,hydrate,release,addDocument,destroyDocument,notifyPanel,refreshDocuments,refresh,tick,feedback,pointer,control,call,panels,input,fields,ranges,lists,motion,tabs,panes,groups,styles,clips,surfaces,backgrounds,filters,icons,metrics,curves,scrollers,slot,grid,styleKey};
}
