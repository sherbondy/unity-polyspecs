// UI Toolkit adapter. Serialized UXML geometry comes from a measured Unity
// panel. Dynamic visual elements reuse the same hit testing, capture, depth
// checks and feedback paths as uGUI. Pixels are local to the panel.
function polyToolkit(M,S){
    const {v,v2,q,copy,ar,vec,scale,add,sub,rotate,clamp,color}=M;
    const panels=new Set(),scheduled=new Set();
    const api='UIElements.',unit=S.doc.toolkit.graphic;
    const white=[1,1,1,1],clear=[0,0,0,0],zeros=[0,0,0,0];
    const painter=S.doc.painter?polyPainter(M,S,unit):null;
    const number=value=>typeof value==='number'?value:(value?.value??0);
    const size=(value,extent,fallback)=>value==null||value.keyword?fallback:value.unit===1?value.value*extent*.01:number(value);
    const short=type=>type?.startsWith(api)?type.slice(api.length):type;
    const isText=e=>['TextElement','Label','Button','Toggle','DropdownField'].includes(e.kind);
    const key=type=>short(type)?.replace(/Event(?:\x601)?$/,'');
    const inTree=(a,b)=>{for(let p=b;p;p=p.parent)if(p===a)return true;return false};
    const enabled=e=>e&&e.enabled!==false&&(!e.parent||enabled(e.parent));
    const dirty=e=>{if(e?.panel)e.panel.dirty=true};
    const input=polyPanelEvents(M,S,enabled,dirty,bounds);
    const {emit,pointer}=input;
    const transitions=polyPanelTransitions(M,S,read,dirty,emit,angle=>degrees(angle));
    const styles=S.doc.styleSheets?polyPanelStyles(M,S,dirty,enabled,transitions):null;
    const motion=S.doc.panelMotion?polyPanelMotion(M,S,read,dirty):null;
    const fields=S.doc.editFields?polyTextFields(M,S,input,dirty,enabled,unit):null;
    const lists=S.doc.lists?polyListViews(M,S,element,template,insert,remove,dirty,enabled,unit):null;
    const scrollers=S.doc.scrollers?polyPanelScrollers(M,S,element,draw,dirty,enabled,emit,input):null;
    const degrees=angle=>typeof angle==='number'?angle:
        (angle?.value||0)*[1,.9,180/Math.PI,360][angle?.unit||0];
    const angleOf=d=>({$type:api+'Angle',$struct:true,value:d,unit:0});
    function rotation(a,axis){
        if(a?.$type===api+'Rotate')return copy(a);
        const out=S.zero(api+'Rotate');
        if(a?.w!==undefined){
            const r=M.qnorm(a),length=Math.sqrt(r.x*r.x+r.y*r.y+r.z*r.z);
            out.angle=angleOf(length>1e-7?2*Math.atan2(length,r.w)*M.deg:0);
            out.axis=length>1e-7?v(r.x/length,r.y/length,r.z/length):v(1,0,0);
        }else{
            out.angle=a?.unit!=null?copy(a):angleOf(a||0);
            out.axis=axis?copy(axis):v(0,0,1);
        }
        return out;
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
        else e.style.translate={$type:api+'Translate',x:{value:value.x,unit:0},y:{value:value.y,unit:0},z:value.z};
        dirty(e);
    }
    function visit(e,fn){fn(e);for(const child of e.children)visit(child,fn)}
    // BaseField owns a stable label even while it is detached. Keep the
    // caption in the visual tree so UQuery, styles and bindings can reach it.
    const blankCaption='unity-base-field--no-label';
    const familyOf=e=>e.entry?'text-field':e.kind==='Toggle'?'toggle':e.kind==='DropdownField'?'popup-field':
        e.kind==='Slider'?'slider':e.kind==='SliderInt'?'slider-int':'';
    function buildField(e){
        const family=familyOf(e);
        if(!family)return;
        const slider=family.startsWith('slider');
        const kinds=['base-field'];
        if(family==='popup-field')kinds.push('base-popup-field');
        if(e.entry)kinds.push('base-text-field');
        if(slider)kinds.push('base-slider');
        kinds.push(family);
        for(const name of kinds)e.classes.add('unity-'+name);
        const labels=e.raw.labelClasses||['unity-label','unity-text-element',...kinds.map(n=>'unity-'+n+'__label')];
        if(slider&&!e.raw.labelClasses)labels.push('unity-base-field__label--with-dragger');
        const label=e.fieldLabel=element({type:api+'Label',position:1,ignore:true,align:3,classes:labels,
            fontSize:e.raw.captionSize||e.raw.fontSize,color:e.raw.captionColor||e.raw.color});
        label.fieldOwner=e;
        // The field owns the control and its events. The child reserves the
        // input rectangle and draws the selected choice or toggle legend.
        const caption=family==='popup-field'||family==='toggle';
        const body=e.fieldBody=element({type:api+(caption?'TextElement':'VisualElement'),
            position:1,ignore:true,classes:kinds.map(n=>'unity-'+n+'__input'),fontSize:e.raw.fontSize,color:e.raw.color},e);
        e.children.unshift(body);
        label.text=e.label=e.raw.label||'';
        if(e.label){
            e.classes.delete(blankCaption);label.parent=e;label.panel=e.panel;
            e.children.unshift(label);
        }else e.classes.add(blankCaption);
        if(e.raw.mixed)setMixed(e,true);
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
        if(e.kind==='DropdownField')body.text=e.mixed?'—':String(e.value??'');
    }
    function element(raw={},parent=null,instance=null){
        const type=raw.type||api+'VisualElement',kind=short(type);
        const e=Object.assign(instance||{},{$type:instance?.$type||type,kind,raw,name:raw.name||'',parent,panel:parent?.panel||null,
            classes:new Set(raw.classes||[]),children:[],enabled:raw.enabled!==false,ignore:!!raw.ignore,
            handlers:Object.create(null),text:raw.text||'',value:raw.value??0,
            low:raw.low??0,high:raw.high??1,choices:(raw.choices||[]).slice(),index:raw.index??0,
            style:Object.create(null),bounds:{x:0,y:0,width:0,height:0}});
        e.tabIndex=raw.tabIndex||0;
        e.focusable=raw.focusable??['Button','Toggle','Slider','SliderInt','DropdownField','TextField'].includes(kind);
        e.tooltip=raw.tooltip||'';e.usageHints=raw.usageHints||0;
        if(kind==='ProgressBar'){e.high=raw.high??100;e.title=raw.title||''}
        if(kind==='ListView'&&lists)lists.setup(e,raw);
        if(scrollers)scrollers.setup(e,raw);
        if(fields?.handles(kind))fields.setup(e,raw);
        if(kind==='Button')input.setButton(e,input.clickable(null));
        if(kind==='DropdownField')e.value=raw.value??e.choices[e.index]??'';
        if(styles)styles.init(e,raw);
        e.style.$owner=e;
        e.resolved={$owner:e};
        e.transform={$owner:e};
        if(S.panelData)S.panelData.restore(e,raw);
        e.children=(raw.children||[]).map(child=>element(child,e));
        buildField(e);
        return e;
    }
    function template(asset){
        const tree=asset?.layout?.root||{};
        const clone=element({...tree,type:api+'TemplateContainer',name:'',rect:[0,0,0,0],clone:true});
        clone.variants=asset?.variants;
        return clone;
    }
    function attach(n,raw){
        const c=S.attach(n,api+'UIDocument');
        c.$enabled=raw.document.enabled!==false;c.order=raw.document.order||0;n.document=c;
    }
    function hydrate(n){
        const c=n.document,raw=n.raw.document;
        c.asset=S.decode(raw.asset);c.settings=S.decode(raw.settings);
        const layout=raw.layout||c.asset?.layout||{},space=c.space=raw.space?{...raw.space}:null;
        const width=(space?.mode&&space.width)||layout.width||1080,height=(space?.mode&&space.height)||layout.height||720;
        c.root=element(layout.root||{rect:[0,0,width,height]});
        const panel=c.panel={document:c,width,height,dirty:true,root:c.root,shown:false,draw:null};
        if(space?.autoCollider){
            panel.collider=S.addShape(n,{panelCollider:true,kind:'BoxCollider',trigger:!!space.isTrigger,enabled:false});
            if(n.target){
                if(!n.target.colliderIds.includes(n.id))n.target.colliderIds.push(n.id);
                const provider=n.target.provider||n.pokeProvider;
                if(provider&&!provider.pokeCollider)provider.pokeCollider=panel.collider;
            }
        }
        visit(c.root,e=>{e.panel=panel;if(e.list)lists.attach(e);if(scrollers)scrollers.attach(e);if(S.panelData)S.panelData.attach(e)});
        panels.add(panel);
    }
    function release(n){
        const panel=n.document?.panel;
        if(!panel)return;
        panels.delete(panel);
        for(const item of scheduled)if(item.e.panel===panel)scheduled.delete(item);
        visit(panel.root,transitions.detach);
        visit(panel.root,e=>{input.detach(e);if(motion)motion.release(e);if(e.list)lists.detach(e);if(scrollers)scrollers.detach(e);if(S.panelData)S.panelData.detach(e);e.panel=null});
        if(panel.draw)S.dispose(panel.draw);
    }
    function remove(e){
        if(!e.parent||e.removing)return;
        e.removing=true;
        const parent=e.parent;
        const index=parent.children.indexOf(e);
        if(index<0){e.removing=false;return}
        parent.children.splice(index,1);
        dirty(parent);
        if(e.node)S.dispose(e.node);
        visit(e,transitions.detach);
        visit(e,z=>{input.detach(z);if(motion)motion.release(z);if(z.list)lists.detach(z);if(scrollers)scrollers.detach(z);if(S.panelData)S.panelData.detach(z);z.panel=null;z.node=z.knob=z.track=z.body=z.paint=null});
        e.parent=null;e.removing=false;
    }
    function insert(parent,e,index){
        if(!e||inTree(e,parent))throw S.exception('Cannot create a cycle in a visual tree');
        if(index<0||index>parent.children.length)throw S.exception('Child index out of bounds');
        remove(e);
        parent.children.splice(index,0,e);e.parent=parent;
        const theme=parent.panel?.document?.asset?.theme;
        const variant=e.variants?.[theme];
        function apply(z,raw){
            if(!raw)return;
            z.raw=z===e?{...raw,clone:true}:raw;
            if(z.children.length===raw.children?.length)z.children.forEach((child,i)=>apply(child,raw.children[i]));
        }
        if(variant)apply(e,variant);
        visit(e,z=>{z.panel=parent.panel;if(z.list&&z.panel)lists.attach(z);if(scrollers&&z.panel)scrollers.attach(z);if(S.panelData)S.panelData.attach(z)});
        e.dynamic=true;
        dirty(parent);
    }
    function query(base,type,name,classes){
        const result=[],wanted=short(type);
        const filter=Array.isArray(classes)?classes:classes?[classes]:[];
        const match=e=>{
            if(name&&name!==e.name)return;
            if(wanted&&wanted!=='VisualElement'&&wanted!==e.kind&&!S.matches(e,type)&&!(wanted==='TextElement'&&isText(e)))return;
            if(filter.every(c=>!c||e.classes.has(c)))result.push(e);
        };
        visit(base,e=>{
            match(e);
            if(scrollers&&(e.bar||e.scrolling||e.scrollOwner)){
                for(const z of scrollers.controls(e.scrollOwner||e))if(z!==e)match(z);
            }
        });
        return result;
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
            if(e.row&&!e.clickEvent?.defaultPrevented)lists.activate(e);
            input.activate(e);
        }
        if(event==='onValueChanged')change(e,e.kind==='DropdownField'?e.choices[args[0]]:args[0],true);
    }
    function change(e,value,notify){
        if(e.entry)return fields.set(e,value,notify);
        if(e.ownerBar&&e.kind==='Slider')return scrollers.set(e.ownerBar,value,notify);
        if(e.kind==='Slider'||e.kind==='SliderInt'){
            value=clamp(value,Math.min(e.low,e.high),Math.max(e.low,e.high));
            if(e.kind==='SliderInt')value=M.scalar('Round',[value]);
        }
        if(e.kind==='Toggle')value=+!!value;
        if(e.kind==='DropdownField')e.index=e.choices.indexOf(value);
        const old=e.value;if(old===value&&!e.mixed)return;
        if(e.mixed)setMixed(e,false);
        e.value=value;dirty(e);
        if(notify){
            if(S.panelData)S.panelData.changed(e,'value');
            emit(e,'Change',{previousValue:old,newValue:value});
        }
    }
    function opts(e){
        const type=e.entry?'InputField':{Button:'Button',Slider:'Slider',SliderInt:'Slider',Toggle:'Toggle',DropdownField:'Dropdown'}[e.kind];
        if(!type&&!e.row&&!e.manipulators?.length&&!Object.keys(e.handlers).some(name=>
            (name==='Click'||name.startsWith('Pointer'))&&e.handlers[name].length))return null;
        const value=e.kind==='DropdownField'?e.index:e.value;
        return {type:'UI.'+(type||'Button'),value,min:e.low,max:e.high,direction:e.raw.vertical?2:0,
            whole:e.kind==='SliderInt',options:e.kind==='DropdownField'?e.choices:null,panel:unit.mesh,
            fade:.075,colors:[white,[.8,1,.92,1],[.55,.96,.77,1],[.55,.56,.6,.6],white]};
    }
    const rawPart=()=>({mesh:unit.mesh,color:clear,transparent:true,overlay:true});
    function draw(e,parent){
        const c=opts(e);
        // BaseField roots ignore picking in Unity. Their generated input
        // children own the hit. The portable control replaces those children.
        const field=c&&['UI.Slider','UI.Toggle','UI.Dropdown','UI.InputField'].includes(c.type);
        const raw={name:e.name||e.kind,parent:parent.id,layer:e.panel.document.space?e.panel.document.$node.layer:0,kind:'UI.Image',rect:[-.5,-.5,1,1],
            ui:{ray:!!c&&(!e.ignore||!!field||!!e.row),base:[-.5,-.5,1,1],control:c,alignment:e.raw.align??4,plain:e.raw.plain,toolkit:true},
            parts:[rawPart()]};
        if(e.kind==='ScrollView'||e.list){
            raw.ui.mask={enabled:true};raw.ui.ray=true;
            raw.ui.scroll={bars:[0,0],movementType:2,inertia:true,decelerationRate:.135,elasticity:.1,scrollSensitivity:18};
        }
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
        if(e.kind==='ProgressBar'){
            const bar=(name,label=false)=>S.makeNode({name,parent:n.id,kind:'UI.Image',rect:[-.5,-.5,1,1],
                ui:{ray:false,base:[-.5,-.5,1,1],alignment:4,toolkit:true},parts:[rawPart()],
                label:label?{text:e.title,size:16,color:white}:null});
            e.track=bar('Progress');e.knob=bar('Title',true);
        }
        if(e.kind==='Slider'||e.kind==='SliderInt'){
            const child=(name,tint)=>S.makeNode({name,parent:n.id,kind:'UI.Image',rect:[-.5,-.5,1,1],ui:{ray:false,base:[-.5,-.5,1,1],toolkit:true},
                parts:[{...rawPart(),color:tint}]});
            e.track=child('Track',[.28,.37,.46,1]);
            e.knob=child('Handle',[.3,.96,.76,1]);
        }
        return n;
    }
    function graphic(e){
        const value=e.style.backgroundImage??e.image;
        if(value===undefined)return e.raw.graphic;
        if(!value)return null;
        const tex=value.$type==='Sprite'?value:value.texture||value.sprite||value;
        if(tex.$type==='Sprite')return {mesh:tex.quad??unit.mesh,texture:tex.texture};
        if(tex.id)return {mesh:unit.mesh,texture:tex.id};
        return null;
    }
    function paint(e,parent,w,h,alpha,order){
        const n=e.node||draw(e,parent),style=e.style,raw=e.raw;
        n.rect=[-w/2,-h/2,w,h];
        n.order=order;n.ui.order=order;
        const part=n.parts[0],bg=graphic(e);
        part.mesh=bg?.mesh??unit.mesh;part.texture=bg?.texture;
        if(e.kind==='Image'){
            const img=e.image,mode=e.scaleMode??raw.scaleMode??2;
            const [iw,ih]=img?.rect?.slice(2)||(!img&&raw.imageSize)||[img?.sourceWidth||img?.width,img?.sourceHeight||img?.height];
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
            if(!part.uv||part.uv[0]!==sx||part.uv[1]!==sy)part.uv=[sx,sy,(1-sx)*.5,(1-sy)*.5];
        }
        let shade=bg?style.unityBackgroundImageTintColor||e.tint||raw.tint||white:style.backgroundColor||raw.background;
        if(e.row&&e.skin?.backgroundColor==null){
            if(e.row.selected)shade=[.066,.35,.51,1];
            else if(!shade||!shade[3])shade=e.row.alternate?[.2,.28,.36,.48]:[.09,.14,.19,.4];
        }
        // A handler makes a plain element pickable. It must not add a
        // button backplate under transparent custom artwork.
        if(!shade)shade=['Button','ProgressBar','DropdownField','Toggle'].includes(e.kind)?[.13,.19,.27,1]:clear;
        if(!Array.isArray(shade))shade=ar(shade);
        part.color=color(shade[0],shade[1],shade[2],shade[3]*alpha);
        if(n.label){
            n.ui.alignment=style.unityTextAlign??raw.align??4;
            const source=style.color||raw.color||white,ink=Array.isArray(source)?source:ar(source);
            n.label.color=color(ink[0],ink[1],ink[2],ink[3]*alpha);
            n.label.size=number(style.fontSize??raw.fontSize)||16;
            const fontStyle=style.unityFontStyleAndWeight??raw.fontStyle??0;
            n.label.weight=(fontStyle&1)?700:400;n.label.italic=!!(fontStyle&2);
            n.label.text=e.kind==='DropdownField'?String(e.value??''):e.kind==='Toggle'?(e.value?'✓  ':'○  ')+e.text:e.text;
        }
        if(n.control){
            if(e.kind==='Slider'||e.kind==='SliderInt')n.control.direction=raw.vertical?2:0;
            n.control.interactable=enabled(e);n.control.min=e.low;n.control.max=e.high;
            n.control.value=e.entry?e.text:e.kind==='DropdownField'?e.index:e.value;
            if(e.kind==='DropdownField')n.control.options=e.choices;
        }
        if(e.fieldLabel)sizeField(e,w,h);
        if(e.entry)fields.paint(e,w,h,alpha,order);
        if(e.list)lists.frame(e,w,h,alpha,order);
        if(e.kind==='ProgressBar'){
            const amount=e.high===e.low?0:clamp((e.value-e.low)/(e.high-e.low));
            e.track.rect=[-w/2,-h/2,w*amount,h];
            e.track.order=order+1;e.track.parts[0].color=color(.11,.59,.52,alpha);
            e.knob.rect=[-w/2,-h/2,w,h];e.knob.order=order+2;
            e.knob.label.text=e.title;
            const ink=style.color||raw.color||white;
            const rgba=Array.isArray(ink)?ink:ar(ink);
            e.knob.label.color=color(rgba[0],rgba[1],rgba[2],rgba[3]*alpha);
            e.knob.label.size=number(style.fontSize??raw.fontSize)||16;
        }else if(e.knob){
            const t=e.high===e.low?0:clamp((e.value-e.low)/(e.high-e.low));
            const start=e.captionPixels||0,span=w-start;
            const k=Math.min(span,h)*.65,thick=Math.max(k*.18,1);
            const [tw,th]=raw.vertical?[thick,h]:[span,thick];
            e.track.p=v(start*.5,0);
            if(n.control)n.control.track=e.track.id;
            e.track.rect=[-tw/2,-th/2,tw,th];e.track.order=order+1;
            e.knob.rect=[-k/2,-k/2,k,k];e.knob.order=order+2;
            e.knob.p=raw.vertical?v(start*.5,(t-.5)*h):v(start*.5+(t-.5)*span,0);
            S.enable(e.knob,!e.mixed&&span>0);
            e.knob.parts[0].color.a=e.track.parts[0].color.a=alpha;
        }
        return n;
    }
    // Preserve the measured Yoga result where possible. For branches with
    // inserted children, propagate the new intrinsic size up the layout and
    // redistribute the delta across siblings using their original flex grow.
    // New children have no measured positions. Break complete rows/columns
    // using the panel's available main axis, then apply justify and alignment.
    function spacing(e,k,extent){
        const s=e.style,raw=e.raw[k]||zeros;
        const a=s[k+'Left'],b=s[k+'Top'],c=s[k+'Right'],d=s[k+'Bottom'];
        if(a==null&&b==null&&c==null&&d==null)return raw;
        const width=extent??e.parent?.bounds.width??0;
        return [size(a,width,raw[0]),size(b,width,raw[1]),size(c,width,raw[2]),size(d,width,raw[3])];
    }
    function flexLines(e,flow,row,extent){
        const a=row?0:1,b=1-a,p=spacing(e,'padding',extent[0]);
        const available=Math.max(0,extent[a]-p[a]-p[a+2]);
        const lines=[];
        let line;
        for(const c of flow){
            const r=c.raw.rect||zeros,m=spacing(c,'margin'),delta=c.adjust||zeros;
            const dims=[size(c.style.width,extent[0],r[2]+delta[2]),size(c.style.height,extent[1],r[3]+delta[3])];
            const length=dims[a]+m[a]+m[a+2],breadth=dims[b]+m[b]+m[b+2];
            if(!line||e.raw.wrap&&available>0&&line.size+length>available+.01){
                line={size:0,cross:0,items:[]};lines.push(line);
            }
            line.items.push({c,m,length,breadth});line.size+=length;
            line.cross=Math.max(line.cross,breadth);
        }
        return lines;
    }
    function positionLines(e,row,w,h){
        if(!e.lines)return;
        const r=e.raw,p=spacing(e,'padding',w),a=row?0:1,b=1-a,dims=[w,h];
        const lines=flexLines(e,e.lines,row,dims);
        const span=dims[a]-p[a]-p[a+2],space=dims[b]-p[b]-p[b+2];
        const free=space-lines.reduce((n,l)=>n+l.cross,0);
        const reverse=(e.style.flexDirection??r.direction??0)%2===1;
        const justify=e.style.justifyContent??r.justify??0;
        const align=r.alignContent??1;
        let cross=p[b]+(align===2?free*.5:align===3?free:0);
        if(r.wrap===2)lines.reverse();
        for(const line of lines){
            const n=line.items.length,gap=span-line.size;
            const step=justify===3&&n>1?gap/(n-1):justify===4?gap/n:justify===5?gap/(n+1):0;
            let pos=justify===1?gap*.5:justify===2?gap:justify===4?step*.5:justify===5?step:0;
            const breadth=align===4?line.cross+Math.max(0,free)/lines.length:line.cross;
            for(const {c,m,length,breadth:itemSize} of line.items){
                const slot=c.style.alignSelf||c.raw.self||e.style.alignItems||r.alignItems||4;
                const point=c.slot=[0,0];
                point[a]=p[a]+(reverse?span-pos-length:pos)+m[a];
                point[b]=cross+m[b]+(slot===2?.5:slot===3?1:0)*(breadth-itemSize);
                pos+=length+step;
            }
            cross+=breadth;
        }
    }
    function reflow(e){
        const raw=e.raw,r=raw.rect||zeros,pad=spacing(e,'padding');
        const row=(e.style.flexDirection??raw.direction??0)>=2,main=row?0:1,cross=1-main;
        e.adjust=[0,0,0,0];e.slot=e.lines=null;
        // UIElements.Image measures itself after receiving a texture. A
        // previously empty image can have one or both dimensions at zero.
        if(e.kind==='Image'&&e.image&&e.parent){
            const img=e.image,par=e.parent.raw,pr=par.rect||zeros,m=raw.margin||zeros,pp=par.padding||zeros;
            const dims=img.rect?.slice(2)||[img.sourceWidth||img.width,img.sourceHeight||img.height];
            for(let k=0;k<2;k++)if(!r[k+2]&&dims[k]>0&&e.style[k?'height':'width']==null){
                const room=pr[k+2]-m[k]-m[k+2]-pp[k]-pp[k+2];
                e.adjust[k+2]=room>0?Math.min(room,dims[k]):dims[k];
            }
        }
        if(!e.children.length)return;
        const flow=[];
        for(const c of e.children){
            reflow(c);
            if((c.style.display??c.raw.display)!==1&&(c.style.position??c.raw.position??0)!==1)flow.push(c);
        }
        if(e.kind==='ScrollView'||e.list||!flow.length)return;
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
        if(raw.wrap&&flow.every(c=>c.dynamic)&&!e.body){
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
    function layout(panel){
        const {width,height,document:c}=panel;
        const doc=S.doc,z=doc.display?(S.map[doc.camera]?.projection?.near||.3)+.25:55/doc.scale;
        const sx=doc.ortho*2*doc.aspect/width,sy=doc.ortho*2/height;
        const px=c.space?1/c.space.pixels:doc.display?(c.settings?.matchScreen?Math.pow(sx,1-c.settings.match)*Math.pow(sy,c.settings.match):Math.min(sx,sy)):Math.min(z*.50/width,z*.62/height);
        if(!panel.draw){
            const orientation=vec(doc.rotation),origin=vec(doc.origin);
            panel.draw=S.makeNode({generated:true,panelProxy:true,parent:c.space?c.$node.id:0,layer:c.$node.layer,name:c.$node.name+' / Panel',p:ar(add(origin,rotate(orientation,v(0,0,z)))),
                q:ar(orientation),s:[px,px,px],ui:{canvas:true},spatialCanvas:true});
        }
        const position=vec(doc.origin),orientation=vec(doc.rotation);
        panel.draw.s=v(px,px,px);
        if(c.space){
            const pivot=c.space.pivot;
            const x=[1,4,6].includes(pivot)?.5:[3,5,8].includes(pivot)?-.5:0;
            const y=pivot>=6?.5:pivot>=1&&pivot<=3?-.5:0;
            panel.draw.p=v(x*width*px,y*height*px);panel.draw.q=q();
            // UI Toolkit maps planar graphics to a thin box in document
            // coordinates. Follow panel pivot and scale once at layout.
            if(panel.collider){
                panel.collider.shape.center=copy(panel.draw.p);
                panel.collider.shape.size=v(width*px,height*px,Math.max(.0001,px*.1));
            }
        }else{
            panel.draw.p=add(position,rotate(orientation,v(0,0,z)));
            panel.draw.q=orientation;
        }
        panel.dirty=false;
        if(styles)styles.tree(c.root);
        reflow(c.root);
        let order=(doc.display?10000000:10000)+Math.round(c.order)*1024;
        function place(e,parent,pw,ph,ox,oy,alpha,dx,dy,stretch=false){
            const raw=e.raw,style=e.style,rect=raw.rect||zeros;
            const hidden=(style.display??raw.display)===1||(style.visibility??raw.visibility)===1;
            if(hidden){if(e.node){S.enable(e.node,false);visit(e,input.detach)}return}
            if(e.appliedFrame==null)e.appliedFrame=S.time.frameCount;
            const adjust=e.adjust||zeros;
            const w=e.row?pw-(e.row.view.scrolling?.gutter||0):e.slot?.[2]??Math.max(0,size(style.width,pw,stretch?pw:(rect[2]||adjust[2]?rect[2]:pw)+adjust[2]));
            const h=e.row?e.row.height:e.slot?.[3]??Math.max(0,size(style.height,ph,stretch?ph:(rect[3]||(isText(e)||e.entry?(raw.fontSize||16)*1.6:0))+adjust[3]));
            const trans=style.translate,xform=raw.translate||zeros;
            const tx=trans?size(trans.x,w,0):xform[0],ty=trans?size(trans.y,h,0):xform[1];
            const x=e.row?tx:size(style.left,pw,style.right!=null?pw-w-size(style.right,pw,0):dx+adjust[0])+tx;
            const y=e.row?e.row.top+ty:size(style.top,ph,style.bottom!=null?ph-h-size(style.bottom,ph,0):dy+adjust[1])+ty;
            const opacity=alpha*clamp(number(style.opacity??raw.opacity??1));
            e.bounds={x:ox+x,y:oy+y,width:w,height:h};e.local={x:x-tx,y:y-ty,width:w,height:h};
            const node=paint(e,parent,w,h,opacity,order+=4);
            if(e.bar){scrollers.paint(e,w,h,opacity,order+1);order+=4}
            if(painter&&(e.generate||e.paint))painter.render(e,w,h,opacity,order+1);
            node.p=v(x+w*.5-pw*.5,ph*.5-y-h*.5,number(trans?.z??xform[2]));
            const zoom=style.scale??raw.scale??[1,1,1],a=Array.isArray(zoom)?zoom:ar(zoom);
            node.s=v(a[0],a[1],1);
            const rot=panelRotation(e);
            node.q=q(-rot.x,rot.y,-rot.z,rot.w);
            S.enable(node,true);
            if(e.list&&lists.update(e,h)&&styles)for(const item of e.children)styles.tree(item);
            if(e.list&&e.scrolling)e.scrolling.gutter=scrollers.gutter(e,w,h);
            const mode=e.mode??raw.mode??0;
            const row=e.body?mode===1:(style.flexDirection??raw.direction??0)>=2;
            const pad=spacing(e,'padding',w);
            positionLines(e,row,w,h);
            if(e.fieldLabel){
                const width=e.captionPixels||0;
                e.fieldLabel.slot=[0,0,width,h];
                e.fieldBody.slot=[width,0,w-width,h];
            }
            let cursor=pad[row?0:1];
            for(const child of e.children){
                const item=child.raw,r=item.rect||zeros,m=spacing(child,'margin',w);
                const flow=child.dynamic&&(child.style.position??item.position??0)!==1;
                const anchor=flow&&item.clone;
                const x0=child.slot?child.slot[0]:flow?(row?cursor:pad[0])+m[0]:r[0];
                const y0=child.slot?child.slot[1]:flow?(row?pad[1]:cursor)+m[1]:r[1];
                place(child,e.body||node,w,h,e.bounds.x,e.bounds.y,opacity,x0,y0);
                if((child.style.display??item.display)!==1&&(child.style.position??item.position??0)!==1){
                    const base=child.local||zeros;
                    const extent=anchor&&!(row?base.width:base.height)?Math.max(0,...child.children.map(z=>row?z.bounds.width:z.bounds.height)):0;
                    cursor=Math.max(cursor,row?x0+(extent||base.width||0)+m[2]:y0+(extent||base.height||0)+m[3]);
                }
            }
            if(e.body){
                const t=e.body,scroll=node.scroll;
                scroll.horizontal=mode!==0;scroll.vertical=mode!==1;
                let cw=w,ch=Math.max(h,e.list?.bodyHeight||0);
                for(const child of e.children)if(child.node?.active&&child.local){
                    cw=Math.max(cw,child.local.x+child.local.width);
                    ch=Math.max(ch,child.local.y+child.local.height);
                }
                if(e.scrolling){
                    scrollers.layout(e,w,h,cw,ch,opacity,order+1);
                    order+=4;
                    return;
                }
                t.rect=[-w*.5,h*.5-ch,cw,ch];
                const offset=e.pendingScroll||(!e.scrolled&&raw.scrollOffset?vec(raw.scrollOffset):v2(-t.p.x,t.p.y));
                t.p=v(scroll.horizontal?-clamp(offset.x,0,cw-w):0,scroll.vertical?clamp(offset.y,0,ch-h):0);
                e.pendingScroll=null;e.scrolled=true;
            }
        }
        place(c.root,panel.draw,width,height,0,0,1,0,0,true);
    }
    function refresh(){
        if(scrollers)scrollers.tick();
        if(lists)lists.tick();
        for(const panel of panels){
            const c=panel.document,visible=!!(c.$enabled&&S.active(c.$node));
            if(visible&&styles)styles.pointers(panel);
            if(visible&&panel.dirty)layout(panel);
            else if(visible&&!c.space&&S.doc.display&&panel.draw){
                const camera=S.map[S.doc.camera];
                if(camera){
                    const w=S.world(camera);
                    panel.draw.p=add(w.p,rotate(w.q,v(0,0,camera.projection.near+.25)));
                    panel.draw.q=copy(w.q);
                }
            }
            if(panel.draw&&panel.shown!==visible){
                S.enable(panel.draw,visible);
                if(!visible)visit(panel.root,input.detach);
            }
            if(panel.collider&&panel.shown!==visible)panel.collider.shape.enabled=panel.collider.$enabled=visible;
            panel.shown=visible;
            if(visible&&fields)fields.connect(panel.focus?.focusedElement);
        }
    }
    function read(e,k){
        const style=e.style,raw=e.raw;
        if(style[k]!==undefined)return k==='rotate'&&typeof style[k]==='number'?rotation(style[k]):style[k];
        if(k==='backgroundColor'||k==='color')return color(...(k==='color'?raw.color||white:raw.background||clear));
        if(k==='backgroundImage')return raw.graphic||null;
        if(k==='unityBackgroundImageTintColor')return color(...(raw.tint||white));
        if(k==='rotate')return rotation(raw.rotation||0);
        if(k==='translate')return {x:{value:raw.translate?.[0]||0,unit:0},y:{value:raw.translate?.[1]||0,unit:0},z:0};
        if(k==='scale')return transform(e,'get_scale','scale');
        if(k==='opacity')return raw.opacity??1;
        if(k==='fontSize')return raw.fontSize||16;
        if(k==='unityTextAlign')return raw.align??4;
        if(k==='width'||k==='height')return e.bounds[k];
        if(k==='left'||k==='top')return e.local?.[k==='left'?'x':'y']||0;
        if(k==='flexGrow')return raw.grow||0;
        if(k==='flexDirection')return raw.direction||0;
        return raw[k]??0;
    }
    const write=transitions.write;
    function schedule(e,fn){
        const item={e,fn,at:S.time.unscaledTime,active:true};scheduled.add(item);return item;
    }
    function tick(){
        input.tick();
        if(motion)motion.tick();
        const now=S.time.unscaledTime;
        for(const item of Array.from(scheduled)){
            if(!item.active||item.at>now||!item.e.panel?.shown)continue;
            if((item.end!=null&&now>=item.end)||(item.until&&S.broadcast(item.until,[]))){item.active=false;scheduled.delete(item);continue}
            if(item.interval!=null)item.at=now+item.interval;else{item.active=false;scheduled.delete(item)}
            const stamp=Math.floor(now*1000);
            S.broadcast(item.fn,[{$type:api+'TimerState',now:stamp,deltaTime:stamp-(item.previous??stamp)}]);
            item.previous=stamp;
        }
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
                    if(!screen.shown)continue;
                    const filter=screen.document.space&&S.doc.panelInput;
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
            ring.p=point;ring.q=S.world(panel.draw).q;ring.s=v(diameter,diameter,1);ring.parts[0].color=tint;S.enable(ring,true);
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
    function bounds(e){
        const r={...e.bounds};
        for(let child=e,p=e.parent;p;child=p,p=p.parent)if(p.body&&!child.fixedInView){r.x+=p.body.p.x;r.y-=p.body.p.y}
        return r;
    }
    function coords(e,value,direction){
        const t=bounds(e),x=value.x+direction*t.x,y=value.y+direction*t.y;
        return value.width===undefined?v2(x,y):{x,y,width:value.width,height:value.height};
    }
    function findAt(panel,pos){
        let found=null;
        visit(panel.root,e=>{
            const r=bounds(e);
            for(let q=e.parent;q;q=q.parent)if(q.body){
                const v=bounds(q);
                if(pos.x<v.x||pos.y<v.y||pos.x>v.x+v.width||pos.y>v.y+v.height)return;
            }
            if(!e.ignore&&e.node&&S.active(e.node)&&pos.x>=r.x&&pos.x<r.x+r.width&&pos.y>=r.y&&pos.y<r.y+r.height)found=e;
        });
        return found;
    }
    function events(e,event,fn,remove=false,trickle=false,user=false,arg=null,once=false,valueType=null){
        const handlers=e.handlers[event]||(e.handlers[event]=[]);
        const index=handlers.findIndex(entry=>fn.id===entry.fn.id&&fn.receiver===entry.fn.receiver&&entry.trickle===trickle&&entry.valueType===valueType);
        if(remove){if(index!==-1)handlers.splice(index,1)}
        else if(index<0)handlers.push({fn,trickle,user,arg,once,valueType});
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
            }
            if(!e.entry&&!e.list&&!e.row&&!['Button','Toggle','DropdownField','Slider','SliderInt','ScrollView'].includes(e.kind))
                S.ui.target(n,!!target&&!e.ignore);
        }
        dirty(e);
    }
    function call(type,name,target,args,generic,param,eventValue){
        const kind=short(type),x=S.get(target),[a,b,c,d]=args,k=name.slice(4),get=name.startsWith('get_');
        const set=value=>{if(target?.$ref)S.write(target,value);return value};
        if(kind==='MeshGenerationContext'||kind==='MeshWriteData'||kind==='Painter2D')return painter.call(kind,name,x,args);
        if(styles&&(name==='get_styleSheets'||kind==='VisualElementStyleSheetSet'))return styles.call(name,x,args);
        if(motion&&(kind.startsWith('Experimental.')||kind==='IExperimentalFeatures'||name==='get_experimental'))
            return motion.call(kind,name,target,x,args,generic,param);
        if(kind==='Rotate'){
            if(name==='None')return rotation(0);
            if(name==='.ctor')return set(rotation(a,b));
            if(get)return copy(x.angle);
            if(name==='set_angle'){x.angle=copy(a);return}
            if(name==='Equals')return +(degrees(x.angle)===degrees(a?.angle)&&x.axis.x===a?.axis.x&&x.axis.y===a?.axis.y&&x.axis.z===a?.axis.z);
            if(name==='ToString')return degrees(x.angle)+'deg ('+ar(x.axis).map(v=>v.toFixed(2)).join(', ')+')';
        }
        if(kind==='Angle'){
            const make=(value,unit)=>({$type:type,$struct:true,value,unit});
            const units=['Degrees','Gradians','Radians','Turns'],scale=[360,400,2*Math.PI,1];
            if(name==='.ctor'||name==='op_Implicit')return set(make(a,b||0));
            const unit=units.indexOf(name);
            if(unit>=0)return make(a,unit);
            if(get)return x[k];
            if(name.startsWith('set_')){x[k]=a;return}
            if(name==='ToString')return x.value+['deg','grad','rad','turn'][x.unit];
            if(name.startsWith('To'))return Math.fround(x.value/scale[x.unit]*scale[units.indexOf(name.slice(2))]);
            const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
            return +((l.value===r?.value&&l.unit===r?.unit)===(name!=='op_Inequality'));
        }
        if(kind==='VisualElement+Hierarchy'){
            if(name==='Equals')return +(x===a);
            if(name.startsWith('op_'))return +((a===b)===(name==='op_Equality'));
        }
        if(kind==='UIDocument'){
            if(name==='get_rootVisualElement')return x.root;
            if(name==='get_panelSettings')return x.settings;
            if(name==='get_visualTreeAsset')return x.asset;
            if(name==='get_sortingOrder')return x.order;
            if(name==='set_sortingOrder'){x.order=a;x.panel.dirty=true;return}
            const space=x.space;
            if(get){
                if(k==='worldSpaceSize')return v2(space?.width||x.panel.width,space?.height||x.panel.height);
                if(k==='worldSpaceSizeMode')return space?.mode||0;
                if(k==='pivot')return space?.pivot||0;
            }
            if(!space)return;
            if(k==='worldSpaceSize'){space.width=a.x;space.height=a.y}
            if(k==='worldSpaceSizeMode')space.mode=a;
            if(k==='pivot')space.pivot=a;
            const layout=x.$node.raw.document.layout||x.asset?.layout;
            x.panel.width=(space.mode&&space.width)||layout?.width||x.panel.width;
            x.panel.height=(space.mode&&space.height)||layout?.height||x.panel.height;
            x.panel.dirty=true;return;
        }
        if(kind==='PanelSettings'){
            if(get)return k==='referenceResolution'?vec(x.resolution):x[k];
            if(k==='match'&&x.match!==a){
                x.match=clamp(a);
                for(const panel of panels)if(panel.document.settings===x)panel.dirty=true;
            }
            return;
        }
        if(kind==='VisualTreeAsset'){
            const tree=template(x);
            if(a?.children){for(const child of tree.children.slice())insert(a,child,a.children.length);return}
            return tree;
        }
        if(kind==='UQueryExtensions'){
            const result=query(a,generic,b,c);
            return name==='Q'?result[0]||null:{result};
        }
        if(kind.startsWith('UQuery')){
            if(name==='op_Implicit')return a.result[0]||null;
            const list=x.result;
            if(name==='ToList'){if(a){for(const item of list)a.push(item);return}return list.slice()}
            if(name==='Build')return x;
            if(name==='ForEach'){for(const item of list)S.broadcast(a,[item]);return}
            return list[name==='AtIndex'?a:name==='Last'?list.length-1:0]||null;
        }
        if(kind==='IStyle'||kind==='IResolvedStyle'){
            const owner=x.$owner;
            if(get)return transitions.style(owner,k,kind==='IResolvedStyle');
            return write(owner,k,a?.$style?a.keyword?{keyword:a.keyword}:a.value:a);
        }
        if(kind==='Length'){
            if(name==='Percent')return {value:a,unit:1};
            if(name==='.ctor'||name==='op_Implicit')return set({$type:type,value:a,unit:b||0});
            if(get)return x[k];
            x[k]=a;return;
        }
        if(kind==='Translate'||kind==='Scale'){
            if(name==='.ctor')return set(kind==='Scale'?{$type:type,value:copy(a)}:{$type:type,x:a,y:b,z:c||0});
            return copy(x[k]);
        }
        if(kind==='Background')return get?x[k]:{[name==='FromSprite'?'sprite':'texture']:a};
        if(transitions.types.has(kind))return transitions.call(kind,name,x,a,b,param,set);
        if(kind.startsWith('Style')){
            if(name==='.ctor'||name==='op_Implicit'){
                const keyword=param===api+'StyleKeyword';
                if(kind==='StyleRotate'&&!keyword)return set({$style:true,value:rotation(a),keyword:0});
                return set({$style:true,value:keyword?null:kind==='StyleScale'&&a?.value?a.value:a,keyword:keyword?a:0});
            }
            if(name==='op_Equality'||name==='op_Inequality')return +((a.value===b.value&&a.keyword===b.keyword)===(name==='op_Equality'));
            if(get)return copy(x[k]);
            x[k]=copy(a);return;
        }
        if(kind==='ITransform')return transform(x.$owner,name,k,a);
        if(kind==='IPanel')return name==='Pick'?findAt(x,a):x.root;
        if(kind==='RuntimePanelUtils'){
            const xy=name==='ScreenToPanel'?b:S.call('Camera','WorldToScreenPoint',c,[b]);
            return v2(xy.x*a.width/S.call('Screen','get_width',null,[]),xy.y*a.height/S.call('Screen','get_height',null,[]));
        }
        if(kind==='VisualElementExtensions'||kind==='VisualElementTransformExtensions'){
            if(name==='StretchToParentSize'){write(a,'width',{value:100,unit:1});write(a,'height',{value:100,unit:1});return}
            if(name==='AddManipulator'||name==='RemoveManipulator'){
                if(name==='AddManipulator'||a===b.target)input.setTarget(b,name==='AddManipulator'?a:null);
                interactive(a);return;
            }
            if(name==='ChangeCoordinatesTo')return coords(b,coords(a,c,1),-1);
            return coords(a,b,name==='WorldToLocal'?-1:1);
        }
        if(['Clickable','Manipulator','IManipulator','Focusable','FocusController','PointerCaptureHelper','EventBase',
            'IPointerEvent','PointerEventBase`1','PointerCaptureEventBase`1','FocusEventBase`1','TimerState'].includes(kind)||
            kind==='VisualElement'&&['get_focusController','get_canGrabFocus','Focus'].includes(name))
            return input.call(kind,name,x,args,param);
        if(kind==='INotifyValueChangedExtensions'){events(a,'Change',b,name.startsWith('Unregister'));return 1}
        if(kind==='EventCallback`1'||kind==='EventCallback`2'){
            if(name==='.ctor')return {id:b,receiver:a,args:kind.endsWith('2')?2:1};
            return S.broadcast(x,args);
        }
        if(kind==='CallbackEventHandler'){
            const user=param===api+'EventCallback`2'&&name!=='UnregisterCallback';
            return events(x,key(generic),a,name==='UnregisterCallback',!!(user?c:b),user,b,name==='RegisterCallbackOnce',eventValue);
        }
        if(kind==='InputEvent')return x[k];
        if(kind==='TextElement'&&name==='set_text'&&!x?.fieldOwner){
            const previousValue=x.text;
            if(previousValue===a)return;
            x.text=a;
            if(S.panelData)S.panelData.changed(x,'text');
            dirty(x);
            if(x.panel)emit(x,'Change',{previousValue,newValue:a},true);
            return;
        }
        if(scrollers&&name!=='.ctor'){
            if(kind==='Scroller')return scrollers.barCall(x,name,a);
            if(kind==='ScrollView'&&name!=='get_contentContainer'&&name!=='ScrollTo')
                return scrollers.viewCall(x.scrollOwner||x,name,a);
            if(x?.ownerBar&&x.kind==='Slider'&&['get_lowValue','get_highValue','set_lowValue','set_highValue','set_direction'].includes(name))
                return scrollers.barCall(x.ownerBar,name,a);
        }
        if(lists&&name!=='.ctor'&&lists.handles(kind))return lists.call(x,name,args);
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
        if(kind==='IVisualElementScheduledItem'){
            const now=S.time.unscaledTime;
            switch(name){
                case 'Pause':x.active=false;scheduled.delete(x);return;
                case 'Resume':x.active=true;x.at=now;scheduled.add(x);return;
                case 'get_isActive':return +x.active;
                case 'Every':x.interval=a*.001;break;
                case 'ForDuration':x.end=now+a*.001;break;
                case 'Until':x.until=a;break;
                case 'ExecuteLater':case 'StartingIn':x.at=now+a*.001;x.active=true;scheduled.add(x);break;
            }
            return x;
        }
        if(name==='.ctor'){
            const e=element({type},null,x);
            if(e.bar)scrollers.construct(e,args);
            if(e.entry)fields.construct(e,args);
            if(e.fieldLabel){
                if(e.entry)setCaption(e,e.label);
                else if(typeof a==='string'&&(kind!=='DropdownField'||Array.isArray(b)))setCaption(e,a);
            }
            if(e.list)lists.construct(e,args);
            if(kind==='ScrollView')e.mode=a??0;
            if(kind==='Button'&&a)e.clickable.clicked=a;
            if(kind==='Label')e.text=a||'';
            if(kind==='Slider'||kind==='SliderInt'){
                const i=typeof a==='string'||a===null?1:0;
                e.low=args[i]??0;e.high=args[i+1]??10;e.value=e.low;
                e.raw.vertical=args[i+2]===1;e.pageSize=args[i+3]??0;
            }
            if(kind==='DropdownField'){
                const i=args.findIndex(Array.isArray);
                if(i!==-1){e.choices=args[i];e.index=typeof args[i+1]==='number'?args[i+1]:e.choices.indexOf(args[i+1]);e.value=e.choices[e.index]||''}
            }
            return e;
        }
        switch(name){
            case 'get_generateVisualContent':return x.generate||null;
            case 'set_generateVisualContent':x.generate=a;x.repaint=true;dirty(x);return;
            case 'MarkDirtyRepaint':x.repaint=true;dirty(x);return;
            case 'get_hierarchy':return x;
            case 'Sort':x.children.sort((l,r)=>S.broadcast(a,[l,r]));dirty(x);return;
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
            case 'get_parent':return x.parent;
            case 'get_panel':return x.panel;
            case 'get_contentContainer':return x.list?null:x.scrollOwner||x;
            case 'get_schedule':return x;
            case 'get_childCount':return x.children.length;
            case 'get_Item':case 'ElementAt':return S.at(x.children,a);
            case 'IndexOf':return x.children.indexOf(a);
            case 'Children':return x.children.slice();
            case 'Contains':return +inTree(x,a);
            case 'Add':return insert(x,a,x.children.length);
            case 'Insert':return insert(x,b,a);
            case 'Remove':if(a.parent===x)remove(a);return;
            case 'RemoveAt':return remove(S.at(x.children,a));
            case 'RemoveFromHierarchy':return remove(x);
            case 'Clear':for(const child of x.children.slice())remove(child);return;
            case 'BringToFront':case 'SendToBack':
                if(x.parent){
                    const siblings=x.parent.children;siblings.splice(siblings.indexOf(x),1);
                    if(name==='BringToFront')siblings.push(x);else siblings.unshift(x);dirty(x);
                }
                return;
            case 'GetFirstAncestorOfType':{
                for(let p=x.parent;p;p=p.parent)
                    if(generic===api+'VisualElement'||short(generic)===p.kind||S.matches(p,generic))return p;
                return null;
            }
            case 'FindAncestorUserData':{
                for(let p=x.parent;p;p=p.parent)if(p.userData!=null)return p.userData;
                return null;
            }
            case 'FindCommonAncestor':{
                for(let p=x;p;p=p.parent)if(inTree(p,a))return p;
                return null;
            }
            case 'ContainsPoint':return +(a.x>=0&&a.y>=0&&a.x<x.bounds.width&&a.y<x.bounds.height);
            case 'set_enabledSelf':case 'SetEnabled':x.enabled=!!a;if(!x.enabled)visit(x,input.detach);dirty(x);return;
            case 'get_enabledSelf':return +x.enabled;
            case 'get_enabledInHierarchy':return +enabled(x);
            case 'get_layout':return copy(x.local||x.bounds);
            case 'get_worldBound':return bounds(x);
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
                const pad=x.raw.padding||zeros,r=x.bounds;
                const [l,t,rgt,b]=['Left','Top','Right','Bottom'].map((k,i)=>size(x.style['padding'+k],r.width,pad[i]));
                return {x:l,y:t,width:Math.max(0,r.width-l-rgt),height:Math.max(0,r.height-t-b)};
            }
            case 'get_localBound':return {...x.bounds,x:0,y:0};
            case 'get_visible':return +!read(x,'visibility');
            case 'set_visible':return write(x,'visibility',+!a);
            case 'get_pickingMode':return +x.ignore;
            case 'set_pickingMode':x.ignore=!!a;if(x.node)S.ui.target(x.node,!!x.node.control&&!x.ignore);dirty(x);return;
            case 'AddToClassList':case 'RemoveFromClassList':case 'ToggleInClassList':case 'EnableInClassList':{
                const add=name==='AddToClassList'||name==='ToggleInClassList'&&!x.classes.has(a)||name==='EnableInClassList'&&b;
                if(add)x.classes.add(a);else x.classes.delete(a);
                dirty(x);return;
            }
            case 'ClassListContains':return +x.classes.has(a);
            case 'ClearClassList':x.classes.clear();dirty(x);return;
            case 'GetClasses':return Array.from(x.classes);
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
            case 'get_lowValue':return x.low;
            case 'get_highValue':return x.high;
            case 'set_lowValue':case 'set_highValue':x[k==='lowValue'?'low':'high']=a;change(x,x.value,true);dirty(x);return;
            case 'set_index':return change(x,x.choices[a]??null,true);
            case 'get_scaleMode':return x.scaleMode??x.raw.scaleMode??2;
            case 'set_scaleMode':x.scaleMode=a;dirty(x);return;
            case 'get_tintColor':return x.tint||color(...(x.raw.tint||white));
            case 'set_tintColor':x.tint=copy(a);dirty(x);return;
            case 'set_sprite':case 'set_image':x.image=a;dirty(x);return;
            case 'get_sprite':case 'get_image':return x.image||null;
        }
        if(get)return x[k]??null;
        if(name.startsWith('set_')){
            if(x[k]===a)return;
            x[k]=a;
            if(S.panelData)S.panelData.changed(x,k);
            dirty(x);return;
        }
        throw Error('Missing UI Toolkit binding '+type+'.'+name);
    }
    return {attach,hydrate,release,refresh,tick,feedback,pointer,control,call,panels,input,fields,lists,motion,styles};
}
