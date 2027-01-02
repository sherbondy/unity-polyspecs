// World-space uGUI subset. Use Unity's captured RectTransforms and operate
// controls in local space. A pointer captures its press until release or loss.
function polyUI(M,S){
    const {v,v2,vec,copy,color,dot,rotate,inv,sub,add,scale,clamp,div}=M;
    const graphics=new Set(),rayTargets=new Set(),controls=[],interactors=[],slots=[{},{},{}];
    function outline(w,h,widths,radii){
        // Walk the perimeter clockwise in the panel's top-down coordinates.
        // The inner ellipse is inset independently on each axis. Duplicate
        // the seam vertices to avoid interpolating adjacent border colors.
        const sx=Math.min(1,w/(widths[1]+widths[3])),sy=Math.min(1,h/(widths[0]+widths[2]));
        const [t,r,b,l]=[widths[0]*sy,widths[1]*sx,widths[2]*sy,widths[3]*sx];
        const outer=[],inner=[],which=[];
        function corner(k,cx,cy,dx,dy){
            const radius=radii[k],rx=Math.max(0,radius-dx),ry=Math.max(0,radius-dy);
            const count=radius?2*Math.max(1,Math.min(24,Math.ceil(Math.sqrt(radius)*.8))):0;
            for(let j=0;j<=count;j++){
                const angle=Math.PI*.5*(k-2+(count?j/count:0)),x=Math.cos(angle),y=Math.sin(angle);
                outer.push([cx*(w-2*radius)+radius+radius*x,cy*(h-2*radius)+radius+radius*y]);
                inner.push([cx?(w-r-rx)+rx*x:l+rx+rx*x,cy?(h-b-ry)+ry*y:t+ry+ry*y]);
                which.push(j===count||j>=count*.5?k:(k+3)%4);
            }
        }
        corner(0,0,0,l,t);corner(1,1,0,r,t);corner(2,1,1,r,b);corner(3,0,1,l,b);
        return {outer,inner,which,t,r,b,l};
    }
    function triangle(batch,i,j,k){
        const a=batch.vertices,s=batch.stride,p=i*s,q=j*s,r=k*s;
        const cross=(a[q]-a[p])*(a[r+1]-a[p+1])-(a[q+1]-a[p+1])*(a[r]-a[p]);
        if(cross< -1e-9)batch.indices.push(i,j,k);
        else if(cross>1e-9)batch.indices.push(i,k,j);
    }
    function visibility(n,on){
        if(n.components['UI.CanvasScaler'])S.canvasSpace.scaleActive(n,on);
        const c=n.control;
        if(on&&c&&!c.config.derived&&!c.$awake){c.$awake=true;awakeControl(c)}
        masks?.mark();
        if(choices){
            choices.visibility(n);
            if(menu?.owner===n.control&&n.control&&(!on||!n.control.$enabled))hide();
        }
        if(n.ui.ray===undefined)return;
        if(on)graphics.add(n);else graphics.delete(n);
        if(on&&n.ui.ray)rayTargets.add(n);else rayTargets.delete(n);
    }
    function target(n,on){
        if(!n?.ui||n.ui.ray===!!on)return;
        n.ui.ray=!!on;
        if(on&&S.active(n))rayTargets.add(n);else rayTargets.delete(n);
    }
    let menu=null,order=0,lastRay=null;
    const at=id=>S.map[id];
    const text=S.doc.keyboard&&typeof polyTextInput!=='undefined'?polyTextInput(S,usable):null;
    const raycasters=S.doc.uiRays?polyRaycasters(M,S,rayTargets,picturesForRay):null;
    const navigation=typeof polyNavigation==='function'?polyNavigation(M,S,controls,slots,usable,text):null;
    const xr=S.doc.types?.$xrUI?polyXRUI(M,S,slots,navigation):null;
    const scrolling=S.doc.scroll&&typeof polyScroll!=='undefined'?polyScroll(M,S,local,project,set,update):null;
    const clipping=S.doc.clip&&typeof polyClipping!=='undefined'?polyClipping(M,S,local,graphics):null;
    const masks=(S.doc.canvasMasks||S.doc.canvasOrder)&&typeof polyCanvasMasks==='function'?polyCanvasMasks(S):null;
    const pictures=S.doc.pictures&&typeof polyPictures==='function'?polyPictures(M,S):null;
    const choices=S.doc.choices&&typeof polyChoices==='function'?polyChoices(M,S,controls,fade,pictures):null;
    function image(n,initial=false){
        const u=n.ui,p=n.parts?.[0];
        if(!p||initial&&u.swapQuad!==undefined)return;
        if(u.swapQuad!==undefined)p.mesh=u.swapQuad;
        const sprite=S.visual.sprites[u.overrideSprite??u.sprite];
        p.texture=sprite?.texture||null;
        p.uv=sprite?.uv||null;
        p.transparent=true;
    }
    const tints=['normalColor','highlightedColor','pressedColor','disabledColor','selectedColor'];
    function colorBlock(c){
        const k=c?.config.multiplier??1;
        const cfg=c?.config;
        const block={$struct:true,$type:'UI.ColorBlock',colorMultiplier:k,fadeDuration:cfg?.fade??.1};
        const defaults=[255,245,200,200,245];
        tints.forEach((key,i)=>{
            const d=defaults[i]/255,t=cfg?.colors?.[i];
            block[key]=cfg?.unscaled?color(...cfg.unscaled[i]):t?color(...t.map(x=>x/(k||1))):color(d,d,d,i===3?128/255:1);
        });
        return block;
    }
    const swapKeys=[null,'highlightedSprite','pressedSprite','disabledSprite','selectedSprite'];
    const triggerKeys=['normalTrigger','highlightedTrigger','pressedTrigger','disabledTrigger','selectedTrigger'];
    function triggers(names){
        const obj={$type:'UI.AnimationTriggers'};
        const defaults=['Normal','Highlighted','Pressed','Disabled','Selected'];
        triggerKeys.forEach((key,i)=>obj[key]=(names||defaults)[i]);
        return obj;
    }
    function spriteState(c){
        const state=S.zero('UI.SpriteState');
        for(let i=1;i<swapKeys.length;i++)state[swapKeys[i]]=S.visual.sprites[c.config.swaps?.[i]]||null;
        return state;
    }
    function mode(c){return c.config.transition??(c.config.colors?1:0)}
    // Selection is independent of hover. Releasing one hand preserves
    // another hand's press. Disabling the component clears the visual,
    // while an intact non-interactable control enters its disabled state.
    function transition(c,instant=false,force=false){
        const kind=mode(c);
        if(!kind)return;
        const n=at(c.target);
        if(kind!==3&&(!n||!n.ui))return;
        const clear=!c.$enabled||!S.active(c.$node);
        if(clear){c.submitUntil=0;c.selectionEvent=null;c.pointerOver=c.pointerDown=false}
        const state=clear?-1:!usable(c)?3:
            c.pointerDown||c.submitUntil>S.time.unscaledTime||slots.some(p=>p.capture===c)?2:
            (c.selectionEvent??navigation?.selected(c))&&(kind!==1||!c.config.colors||c.config.colors[4])?4:
            c.pointerOver||slots.some(p=>p.hover===c)||text&&text.focused(c)?1:0;
        if(!force&&c.colorState===state&&c.tintTarget===n&&c.lastMode===kind)return;
        instant=instant||c.colorState==null||c.colorState<0||clear;
        c.colorState=state;c.tintTarget=n;c.lastMode=kind;
        if(kind===1){
            const palette=c.config.colors;
            const to=clear?white:palette?.[state]||M.ar(colorBlock(c)[tints[state]]);
            fade(n,to,instant?0:c.config.fade??.1,true);
        }else if(kind===2){
            const id=state>0?c.config.swaps?.[state]:-1;
            pictures?.assign(n,S.visual.sprites[id],true);
        }else if(kind===3){
            const anim=c.$node.components.Animator;
            if(!anim?.$enabled||!S.animation||!anim.parameters||!S.active(c.$node))return;
            const names=c.animationTriggers||(c.animationTriggers=triggers(c.config.triggers));
            const selected=names[triggerKeys[Math.max(state,0)]];
            if(!selected)return;
            for(const key of triggerKeys)if(names[key])S.animation.call('Animator','ResetTrigger',anim,[names[key]]);
            S.animation.call('Animator','SetTrigger',anim,[selected]);
        }
    }
    function attach(n,raw){
        if(raw.interactor&&!raw.interactor.socket)interactors.push(n.pointer);
        if(navigation)navigation.attach(n,raw);
        if(raycasters)raycasters.attach(n,raw);
        if(!raw.ui)return;
        const u=n.ui=Object.assign({},raw.ui);
        if(n.paint?.material&&raw.ui.ray!==undefined){
            u.graphicMaterial=n.paint.material;
            u.materials=[n.paint.material];
        }
        n.rect=(raw.rect||[0,0,0,0]).slice();
        u.base=raw.ui.base||raw.rect;u.original=raw.rect;
        u.size=vec(u.size||[n.rect[2],n.rect[3]]);u.anchor=vec(u.anchor||[0,0]);
        u.pivot=vec(u.pivot||[.5,.5]);u.offset=sub(n.p,u.anchor);
        if(S.layout)S.layout.attach(n);
        u.order=++order;
        if(u.scroll&&scrolling)scrolling.attach(n,u.scroll);
        if(u.mask&&clipping)clipping.attach(n,u);
        if(masks)masks.attach(n);
        if(u.canvas)S.attach(n,'Canvas').$enabled=u.enabled!==false;
        if(u.scaler)S.canvasSpace.attachScaler(n,u.scaler);
        if(u.group){
            u.group=Object.assign({},u.group);
            S.attach(n,'CanvasGroup').$enabled=u.group.enabled!==false;
        }
        if(u.allowOff!==undefined){
            S.attach(n,'UI.ToggleGroup');
            choices?.group(n);
        }
        if((u.ray!==undefined||u.renderer)&&!n.components.CanvasRenderer)S.attach(n,'CanvasRenderer');
        if(S.typography)S.typography.attach(n,u);
        if(u.customGraphic||u.meshGraphic){u.dirty=true;u.ink=color(...u.ink)}
        if(u.ray!==undefined){
            if(n.components[n.kind])n.components[n.kind].$enabled=n.visible;
        }
        if(u.sprite!==undefined&&u.shape===undefined)image(n,true);
        if(u.control)attachControl(n,u.control);
    }
    const controlTypes=new Set(['UI.Selectable','UI.Button','UI.Toggle','UI.ToggleGroup',
        'UI.Slider','UI.Scrollbar','UI.ScrollRect','UI.Dropdown','UI.InputField']);
    const controlType=type=>controlTypes.has(type);
    // Use the scene loader's component state for AddComponent too. Only
    // initialize the new control. Rehydrating the node would reset existing
    // listeners and remap unrelated runtime references a second time.
    // Selectable.Awake fills an empty target once, including graphics
    // added between AddComponent and the first activation. A managed
    // override chooses whether (and when) to call the base method.
    function awakeControl(c){
        const n=c.$node;
        if(!S.component(at(c.target),'UI.Graphic')&&S.component(n,'UI.Graphic'))c.target=n.id;
    }
    function createControl(n,type,derived){
        const u=n.ui,identity=id=>id;
        if(type==='UI.ToggleGroup'){
            u.allowOff=false;
            const g=S.attach(n,type);
            choices.group(n);
            return g;
        }
        if(type==='UI.ScrollRect'){
            u.scroll={content:0,viewport:0,bars:[0,0],horizontal:true,vertical:true,
                movementType:1,elasticity:.1,inertia:true,decelerationRate:.135,scrollSensitivity:1};
            scrolling.attach(n,u.scroll);
            scrolling.hydrate(n.scroll,identity);
            return n.scroll;
        }
        if(n.control)return null;
        const d={type,derived,target:0,transition:1,fade:.1};
        switch(type){
            case 'UI.Toggle':Object.assign(d,{value:0,graphic:0,group:0,toggleTransition:1});break;
            case 'UI.Slider':case 'UI.Scrollbar':
                Object.assign(d,{value:0,min:0,max:1,drive:true,whole:false,handle:0,fill:0,
                    size:type==='UI.Scrollbar'?.2:0,steps:0,track:n.id});
                break;
            case 'UI.Dropdown':Object.assign(d,{options:[],value:0,caption:0,fadeSpeed:.15});break;
            case 'UI.InputField':
                d.edit={label:0,placeholder:0,text:'',limit:0,readOnly:false,validation:'None',
                    line:'SingleLine',layout:'Text',mask:'',selectAll:true};
                break;
        }
        const c=attachControl(n,d);
        u.control=c.config;
        navigation?.hydrateControl(c,identity);
        hydrateControl(n,c,identity);
        if(!derived&&S.active(n)){c.$awake=true;awakeControl(c)}
        transition(c,true,true);
        return c;
    }
    function attachControl(n,d){
        const c=n.control=S.attach(n,d.type);
        c.config={...d};c.rawValue=d.value;c.$enabled=d.enabled!==false;c.interactable=d.interactable!==false;
        c.value=d.value;c.min=d.min;c.max=d.max;c.whole=d.whole;c.direction=d.direction||0;
        c.size=d.size||0;c.events=Object.create(null);c.options=d.options||null;
        if(d.type==='UI.Toggle')c.onValueChanged={$type:'UI.Toggle+ToggleEvent',signals:c.events,key:'onValueChanged'};
        controls.push(c);
        return c;
    }
    // Instantiate serializes the component as it is now. Copy persistent
    // settings and references and let hydrate wire them to the new subtree.
    // Captures, animation state, runtime listeners, fades and generated
    // mesh buffers are owned by one instance and never cross this boundary.
    function snapshot(n,raw){
        const u=n.ui,c=n.control;
        if(!u||u.toolkit)return;
        const d=raw.ui={...n.raw.ui,base:u.base,anchor:[n.p.x-u.offset.x,n.p.y-u.offset.y],
            size:M.ar(u.size),pivot:M.ar(u.pivot)};
        raw.visible=n.visible;raw.rect=n.rect.slice();
        if(S.typography)S.typography.snapshot(u,d);
        if(u.customGraphic||u.meshGraphic)d.ink=M.ar(u.ink);
        const fields=(out,source,keys)=>{
            for(const key of keys)if(source[key]!==undefined)out[key]=source[key];
        };
        fields(d,u,['ray','hitPadding','maskable','plain','alignment','sprite','shape','fill','fillMethod',
            'fillOrigin','clockwise','fillCenter','aspect','spriteMesh','multiplier','intrinsic','allowOff',
            'sorting','layerID','layerValue','overrideSorting','screen','screenCamera','targetDisplay','vertexGamma','sortingGrid','resizeMode','pixelPerfect','pixelOverride','referencePixels','distance','scaleFactor','eventCamera']);
        if(n.label){
            const {displayColor,...label}=n.label;
            raw.label={...label,color:M.ar(label.color)};
        }
        if(u.shape!==undefined){
            // overrideSprite and alphaHitTestMinimumThreshold aren't serialized.
            delete d.overrideSprite;delete d.alphaThreshold;
            const p=raw.parts?.[0];
            if(p&&(p.picture||u.rebuild||u.overrideSprite!=null||d.sprite!==n.raw.ui.sprite)){
                delete p.picture;d.rebuild=true;
                p.texture=S.visual.sprites[d.sprite]?.texture||null;
            }
        }
        if(u.canvas)d.enabled=n.components.Canvas.$enabled;
        if(n.components['UI.CanvasScaler'])d.scaler=S.canvasSpace.snapshotScaler(n.components['UI.CanvasScaler']);
        if(u.group)d.group={...u.group,enabled:n.components.CanvasGroup.$enabled};
        if(u.allowOff!==undefined){d.allowOff=u.allowOff;d.groupEnabled=n.components['UI.ToggleGroup'].$enabled}
        if(u.mask)d.mask={...d.mask,padding:u.mask.padding.slice(),softness:u.mask.softness.slice(),show:u.mask.show,enabled:u.mask.component.$enabled};
        if(S.layout){
            d.anchorMin=M.ar(u.anchorMin);d.anchorMax=M.ar(u.anchorMax);
            if(n.layout){
                d.layout={};
                for(const [role,component] of Object.entries(n.layout)){
                    const config=d.layout[role]={enabled:component.$enabled};
                    for(const k of Object.keys(u.layout[role])){
                        if(k==='enabled')continue;
                        const value=component[k];
                        config[k]=k==='padding'?[value.left,value.right,value.top,value.bottom]:
                            value?.x!==undefined?M.ar(value):value;
                    }
                }
            }
        }
        if(n.scroll){
            const s=n.scroll;
            d.scroll={...s.config,enabled:s.$enabled,bars:s.bars.slice(),spacing:s.spacing.slice(),visibility:s.visibility.slice()};
            d.scroll.viewport=s.explicitViewport||0;
            fields(d.scroll,s,['content','horizontal','vertical','inertia','elasticity',
                'decelerationRate','movementType','scrollSensitivity']);
        }
        if(!c)return;
        const spec=d.control={...c.config,enabled:c.$enabled,interactable:c.interactable};
        fields(spec,c,['min','max','value','whole','direction','size','target','track','group',
            'handle','fill','caption','toggleTransition','template','item','itemText','itemImage',
            'captionImage','placeholder','multiple','fadeSpeed']);
        // A cleared checkmark overrides the authored reference when the
        // Toggle is cloned. Serialized controls remap IDs inside the clone.
        if(c.$type==='UI.Toggle')spec.graphic=c.graphic?.$node?.id??c.graphic??0;
        if(c.edit)spec.edit={...c.edit,text:c.value};
        if(c.nav)spec.nav={mode:c.nav.mode,wrap:c.nav.wrapAround,links:['Left','Up','Right','Down']
            .map(key=>c.nav['selectOn'+key]?.$node?.id||0)};
        if(c.animationTriggers)spec.triggers=triggerKeys.map(key=>c.animationTriggers[key]);
        if(c.choice&&c.options)spec.options=c.options.map(o=>({text:o.text,sprite:o.image?.index,
            color:o.color?M.ar(o.color):null}));
    }
    function listeners(c,remap){
        for(const key of Object.keys(c.config.events||{})){
            c.events[key]=S.listeners(c.config.events[key],remap);
        }
    }
    function hydrate(n,remap){
        const map=id=>remap&&remap[id]||id;
        if(n.ui?.eventCamera)n.ui.eventCamera=map(n.ui.eventCamera);
        if(navigation)navigation.hydrate(n,map);
        if(n.scroll){listeners(n.scroll,remap);scrolling.hydrate(n.scroll,map)}
        if(n.control)hydrateControl(n,n.control,map,remap);
    }
    function hydrateControl(n,c,map,remap){
        for(const key of ['target','track','group','handle','fill','graphic','caption'])c[key]=map(c.config[key]);
        listeners(c,remap);
        if(c.config.derived)c.derived=S.component(n,c.config.derived);
        if(text&&c.config.edit)text.setup(c,map);
        if(choices&&!n.element&&!n.ui.toolkit)choices.setup(c,map);
        update(c);
    }
    function parentControl(n){
        while(n){
            if(n.control)return n.control;
            if(n.ui?.menuRoot)return null;
            // EventTrigger implements all pointer interfaces, even when
            // a particular event has no configured listeners.
            if(n.triggers?.some(c=>c.$enabled))return null;
            n=at(n.parent);
        }
        return null;
    }
    function allowed(n,key){
        let ignore=false;
        for(let p=n;p;p=at(p.parent)){
            if(!p.ui)continue;
            if(p.ui.menuClosed&&key==='blocks')return false;
            if(p.ui.canvas&&!p.components.Canvas.$enabled)return false;
            const group=p.ui.group;
            if(!ignore&&group&&p.components.CanvasGroup.$enabled){
                if(!group[key])return false;
                if(group.ignore)ignore=true;
            }
            if(p.ui.overrideSorting&&key==='blocks')break;
        }
        return true;
    }
    function usable(c){return !!(c&&c.$enabled&&c.interactable&&S.active(c.$node)&&allowed(c.$node,'interact'))}
    function slider(c){return c.$type==='UI.Slider'||c.$type==='UI.Scrollbar'}
    function normalized(c){return c.max>c.min?clamp((c.value-c.min)/(c.max-c.min)):0}
    function resize(n,axis,amount){
        const u=n.ui;
        n.rect[axis==='x'?2:3]=amount;
        n.rect[axis==='x'?0:1]=-u.pivot[axis]*amount;
    }
    function update(c){
        if(c.choice)return choices.update(c);
        if(c.$type==='UI.Toggle'){
            const check=at(c.graphic);
            if(check&&check.ui)check.ui.checked=!!c.value;
        }else if(slider(c)){
            const vertical=c.direction>=2,k=vertical?'y':'x',axis=vertical?1:0,reverse=(c.direction&1)!==0;
            const t=normalized(c),amount=reverse?1-t:t;
            const handle=at(c.handle),fill=at(c.fill),track=at(c.track)||c.$node;
            if(!track.rect)return;
            if(c.config.drive&&S.layout){
                S.layout.disown(c);
                const drive=(item,lo,hi)=>{
                    S.layout.own(c,item);
                    S.layout.anchors(item,1-axis,0,1);
                    S.layout.anchors(item,axis,lo,hi);
                };
                if(handle?.ui){
                    const lo=amount*(1-c.size);
                    drive(handle,lo,lo+c.size);
                }
                if(fill?.ui){
                    if(fill.ui.shape===3){
                        fill.ui.fill=t;drive(fill,0,1);
                    }else drive(fill,reverse?1-t:0,reverse?1:t);
                }
                return;
            }
            if(handle&&handle.ui){
                const r=track.rect;
                if(c.$type==='UI.Scrollbar')resize(handle,k,r[axis+2]*c.size);
                const ratio=c.size*.5+amount*(1-c.size);
                handle.p[k]=r[axis]+r[axis+2]*ratio;
            }
            if(fill&&fill.ui){
                if(fill.ui.shape===3||fill.ui.shape===undefined&&fill.ui.fillMethod!==undefined)fill.ui.fill=t;
                else{
                    const r=at(fill.parent)?.rect||track.rect,span=r[axis+2]*t;
                    resize(fill,k,span);
                    fill.p[k]=r[axis]+(reverse?r[axis+2]-span:0)+fill.ui.pivot[k]*span;
                }
            }
        }else if(c.options){
            const label=at(c.caption);
            if(label&&label.label)label.label.text=c.options[c.value]||'';
        }
    }
    function set(c,value,notify=true,fromScroll=false){
        if(c.choice)return c.options?choices.set(c,value,notify):choices.flip(c,value,notify);
        const old=c.value;
        if(c.$type==='UI.Toggle'){
            value=+!!value;
            if(c.group){
                const peers=controls.filter(t=>t!==c&&t.group===c.group&&t.$type==='UI.Toggle'&&S.active(t.$node));
                if(!value&&!at(c.group)?.ui?.allowOff&&!peers.some(p=>p.value))return;
                if(value)for(const peer of peers)if(peer.value){
                    peer.value=0;update(peer);if(notify)S.signal(peer,'onValueChanged',[0]);
                }
            }
        }else if(slider(c)){
            if(c.$type==='UI.Slider')value=clamp(value,c.min,c.max);
            c.rawValue=value;
            if(c.whole)value=M.scalar('Round',[value]);
            if(c.config.steps>1)value=M.scalar('Round',[value*(c.config.steps-1)])/(c.config.steps-1);
        }else if(c.options)value=clamp(Math.floor(value),0,Math.max(0,c.options.length-1));
        if(old===value)return;
        c.value=value;update(c);
        if(c.scroll&&!fromScroll&&notify)scrolling.setAxis(c.scroll,c.axis,value);
        if(notify)S.signal(c,'onValueChanged',[value]);
    }
    function hide(){
        if(!menu)return;
        const old=menu;menu=null;
        if(old.popup)old.popup.close();
        else if(old.root)choices.close(old);
        else for(const n of old.rows)S.dispose(n);
    }
    function show(c){
        if(!usable(c)||!c.options.length||menu?.owner===c)return;
        hide();
        if(c.element&&S.toolkit){
            const popup=S.toolkit.dropdown(c.element,index=>{
                if(!popup||menu?.popup!==popup)return;
                hide();
                if(index>=0&&usable(c))set(c,index);
            });
            if(popup){menu={owner:c,popup};return}
        }
        if(c.choice){
            menu=choices.open(c);
            if(menu)return;
        }
        const n=c.$node,r=n.rect,h=r[3],base=c.config.panel;
        menu={owner:c,rows:[]};
        for(let i=0;i<c.options.length;i++){
            const item=S.makeNode({name:'Option '+i,parent:n.id,layer:n.layer,p:[0,-h*(i+1),-.02],kind:'UI.Image',
                order:25000+i*2,rect:r.slice(),ui:{ray:true,base:n.ui.toolkit?[-.5,-.5,1,1]:undefined,control:{type:'UI.Option'}},
                parts:[{mesh:base,transparent:true,color:i===c.value?[.08,.35,.43,1]:[.1,.14,.2,1]}],
                label:{text:c.choice?c.options[i]?.text||'':c.options[i],size:Math.abs(h)*.41,color:[1,1,1,1]}});
            hydrate(item);
            item.control.owner=c;item.control.index=i;menu.rows.push(item);
        }
    }
    function click(c){
        if(!usable(c))return;
        if(c.edit){
            if(navigation)navigation.select(c);
            if(!navigation||c.edit.shouldActivateOnSelect===false)text.open(c);
        }
        else if(c.$type==='UI.Button'){
            // A derived OnPointerClick has already run via EventSystem. Its
            // base call controls if and when the ordinary onClick fires.
            if(S.doc.types?.[c.config.derived]?.OnPointerClick==null)S.signal(c,'onClick');
        }
        else if(c.owner){
            const owner=c.owner;
            if(owner.choice&&menu?.root){
                if(choices.pick(menu,c))hide();
            }else{hide();set(owner,c.index)}
        }else if(c.$type==='UI.Toggle')set(c,!c.value);
        else if(c.options){if(menu&&menu.owner===c)hide();else show(c)}
    }
    // Build a dual basis from the actual surface. Inverting TRS from
    // lossyScale loses shear, and localScale.z may be zero on a valid UI quad.
    // Keep this snapshot only while all local and ancestor transforms match.
    function hitPlane(n,w){
        const cached=n.hitPlane;
        if(cached&&cached.world===w)return cached;
        let normal=rotate(w.q,v(0,0,1)),x,y;
        if(w.nonuniform){
            const a=S.project(n,v(1,0,0),false,true),b=S.project(n,v(0,1,0),false,true);
            const area=M.cross(a,b),squared=dot(area,area);
            if(!(squared>0))return n.hitPlane={world:w,empty:true};
            x=scale(M.cross(b,area),1/squared);
            y=scale(M.cross(area,a),1/squared);
            normal=scale(area,(dot(area,normal)<0?-1:1)/Math.sqrt(squared));
        }else{
            if(!w.s.x)return n.hitPlane={world:w,empty:true};
            x=rotate(w.q,v(1/w.s.x,0,0));y=rotate(w.q,v(0,1/w.s.y,0));
        }
        return n.hitPlane={world:w,normal,x,y};
    }
    function local(n,point){
        const w=S.world(n),plane=hitPlane(n,w);
        if(plane.empty)return v(Infinity,Infinity,0);
        const p=sub(point,w.p);
        return v(dot(p,plane.x),dot(p,plane.y),dot(p,plane.normal));
    }
    function project(n,ray,tip){
        const doc=n.element&&panelOf(n);
        if(!tip&&doc?.settings?.mapToPanel&&!doc.space&&S.toolkit?.views)
            return S.toolkit.views.project(doc.panel,ray);
        const w=S.world(n),plane=hitPlane(n,w);
        if(plane.empty)return null;
        const normal=plane.normal;
        const bend=n.element&&S.toolkit?.curves?.pick(n,tip||ray.origin,tip?normal:ray.direction,!!tip);
        if(bend)return {point:bend.flat,depth:bend.depth,signed:bend.signed,normal};
        // Captured drags keep projecting onto the panel outside its bounds.
        if(tip){
            const d=dot(normal,sub(w.p,tip));
            return {point:add(tip,scale(normal,d)),depth:Math.abs(d),signed:d,normal};
        }
        const denominator=dot(ray.direction,normal);
        if(denominator<=.00001)return null;
        const d=dot(normal,sub(w.p,ray.origin))/denominator;
        return d<0?null:{point:add(ray.origin,scale(ray.direction,d)),depth:d};
    }
    const panelOf=n=>(n.element||n.control?.owner?.$node.element)?.panel?.document;
    function trackedCanvas(n){
        const panel=panelOf(n);
        if(panel?.space&&S.doc.xr?.toolkit!==false&&panel.$node.target)return true;
        for(let t=n;t;t=at(t.parent)){
            if(t.ui&&t.ui.canvas){
                if(t.ui.screen)return false;
                if(t.raycaster)return t.raycaster.$enabled&&t.components.Canvas?.$enabled!==false&&!t.raycaster.$dead;
                if(t.raw.trackedRaycaster!==undefined)return t.raw.trackedRaycaster;
                if(t.raw.spatialCanvas)return true;
            }
        }
        return false;
    }
    // A tracked-device graphic raycaster belongs to its canvas. It can be
    // added to a nested popup at runtime and must keep its own filters.
    function trackedOwner(n){
        for(let t=n;t;t=at(t.parent)){
            if(t.raycaster)return t.raycaster;
            if(t.ui?.screen||t.ui?.canvas&&t.ui.overrideSorting)return null;
        }
        return null;
    }
    function blockedByCaster(c,ray,distance,boxes){
        if(distance<=0||!c.blockingMask)return false;
        if(c.checkFor3DOcclusion&&S.physics.raycast(ray,distance,c.blockingMask,c.raycastTriggerInteraction,boxes))return true;
        return !!(c.checkFor2DOcclusion&&S.queries2D?.call('Physics2D','GetRayIntersectionAll',null,[ray,distance,c.blockingMask],0).length);
    }
    function trackedResults(c,data,out){
        const raycast=c.$record&&S.doc.types?.[c.$type]?.$Raycast;
        // Overlay coordinates are in pixels, with no plane in tracking
        // space. Let XRI end an existing poke when a canvas becomes an
        // overlay. Other casters still see the original pointer mask.
        const overlay=c.$node.ui?.screen&&!c.$node.ui.screenCamera;
        if(raycast!=null){
            if(!c.$enabled||!S.active(c.$node))return;
            if(!overlay){S.run(raycast,[c,data,out]);return}
            const key='<layerMask>k__BackingField',mask=data?.[key];
            if(mask==null)return;
            data[key]=0;
            try{S.run(raycast,[c,data,out])}
            finally{data[key]=mask}
            return;
        }
        if(overlay)return;
        const points=data?.rayPoints||data?.['<rayPoints>k__BackingField'];
        if(!points||points.length<2||!c.$enabled||!S.active(c.$node))return;
        const contact=xr?.projected(data);
        if(contact!=null){
            if(!contact||contact.caster!==c)return;
            const cam=raycasters.camera(c),n=contact.n;
            const xy=S.canvasSpace.pointer(n,contact.point,cam);
            out.push({...S.zero('EventSystems.RaycastResult'),module:c,gameObject:n.components.GameObject,
                distance:contact.depth,index:out.length,depth:raycasters.depth(n),
                screenPosition:xy?v2(xy.x,xy.y):v2(),worldPosition:copy(contact.point),
                worldNormal:contact.normal?scale(contact.normal,-1):rotate(S.world(n).q,v(0,0,-1)),
                sortingLayer:c.$node.ui.layerID||0,sortingOrder:c.$node.ui.sort||0});
            out.$version=(out.$version||0)+1;
            data['<rayHitIndex>k__BackingField']=contact.endpoint||1;
            return;
        }
        const mask=data.layerMask??data['<layerMask>k__BackingField']??-1,cam=raycasters.camera(c);
        let travel=0;
        S.readSpace(()=>{
            for(let i=1;i<points.length;i++){
                const origin=points[i-1],line=sub(points[i],origin),distance=M.len(line);
                if(!(distance>1e-7))continue;
                const segment={origin,direction:scale(line,1/distance)},rows=[];
                intersect(segment,null,distance,mask,true,c,rows);
                rows.sort((a,b)=>b.n.ui.order-a.n.ui.order||a.depth-b.depth);
                for(const h of rows){
                    const xy=S.canvasSpace.pointer(h.n,h.point,cam);
                    out.push({...S.zero('EventSystems.RaycastResult'),module:c,gameObject:h.n.components.GameObject,
                        distance:travel+h.depth,index:out.length,depth:raycasters.depth(h.n),
                        screenPosition:xy?v2(xy.x,xy.y):v2(),worldPosition:h.point,worldNormal:scale(h.normal,-1),
                        sortingLayer:c.$node.ui.layerID||0,sortingOrder:c.$node.ui.sort||0});
                }
                if(rows.length){
                    out.$version=(out.$version||0)+1;
                    if(data.rayPoints)data.rayHitIndex=i;else data['<rayHitIndex>k__BackingField']=i;
                    return;
                }
                if(blockedByCaster(c,segment,distance))return;
                travel+=distance;
            }
        });
    }
    function picturesForRay(t,x,y){
        return !pictures||!S.doc.alphaHits||!(t.ui?.alphaThreshold>0)||!t.visible||pictures.hit(t,x,y);
    }
    function hit(ray,tip,range,mask,trackedOnly=false){
        return S.readSpace(()=>intersect(ray,tip,range,mask,trackedOnly));
    }
    function intersect(ray,tip,range,mask,trackedOnly,only=null,rows=null){
        let best=null;
        const views=S.toolkit?.views;
        if(views&&!tip&&!trackedOnly&&!only){
            best=views.pick(ray,range,mask);
            if(best){
                best.control=parentControl(best.n);
                if(!allowed(best.n,'blocks'))best=null;
            }
        }
        const origin=tip||ray.origin,direction=ray?.direction;
        for(const n of rayTargets){
            if(!n.ui.ray||!n.visible||n.ui.cull||!(mask&(1<<n.layer)))continue;
            // The proxy geometry of an offscreen document exists only for
            // its camera. Pick the displayed surface in panel coordinates.
            if(views){
                const doc=panelOf(n);
                if(doc?.panel.output||!doc?.space&&doc?.settings?.mapToPanel||n.ui.toolkit&&!doc&&views.owner(n))continue;
            }
            if(ray?.overlayOnly!=null&&ray.overlayOnly!==S.cameras.isOverlay(n))continue;
            const w=S.world(n),plane=hitPlane(n,w);
            if(plane.empty)continue;
            const k=plane.normal;
            const denominator=tip?1:direction.x*k.x+direction.y*k.y+direction.z*k.z;
            const bend=n.element?S.toolkit?.curves?.pick(n,origin,tip?k:direction,!!tip):undefined;
            if(bend===null||!bend&&Math.abs(denominator)<=.00001)continue;
            const ox=origin.x-w.p.x,oy=origin.y-w.p.y,oz=origin.z-w.p.z;
            const d=bend?.signed??-(ox*k.x+oy*k.y+oz*k.z)/denominator;
            if(!tip&&d<0)continue;
            const depth=tip?Math.abs(d):d;
            if(!Number.isFinite(depth)||depth>range+.00001||!rows&&best&&depth>best.depth+.00001)continue;
            const axis=tip?k:direction;
            const px=ox+d*axis.x,py=oy+d*axis.y,pz=oz+d*axis.z;
            const r=n.rect,pad=n.ui.hitPadding;
            // Boundaries are inclusive. Allow only roundoff in local units.
            const x=plane.x,lx=bend?.lx??x.x*px+x.y*py+x.z*pz,ex=1e-9*(1+Math.abs(r[2]));
            const outsideX=lx<r[0]+(pad?pad[0]:0)-ex||lx>r[0]+r[2]-(pad?pad[2]:0)+ex;
            if(outsideX&&!n.onScreen)continue;
            const y=plane.y,ly=bend?.ly??y.x*px+y.y*py+y.z*pz,ey=1e-9*(1+Math.abs(r[3]));
            if((outsideX||ly<r[1]+(pad?pad[1]:0)-ey||ly>r[1]+r[3]-(pad?pad[3]:0)+ey)&&
                !(n.onScreen&&S.actions.onScreen.extended(n,lx,ly)))continue;
            // Most graphics miss. Canvas groups, event ownership and nested
            // mask checks only affect a point inside the padded rectangle.
            if(!allowed(n,'blocks')||trackedOnly&&!trackedCanvas(n))continue;
            const caster=trackedOwner(n);
            if(only&&caster!==only)continue;
            if(caster&&(!caster.$enabled||caster.$dead||caster.$node.components.Canvas?.$enabled===false))continue;
            if(denominator<0&&(!caster||caster.ignoreReversedGraphics))continue;
            if(caster&&!tip&&blockedByCaster(caster,ray,depth-.0001))continue;
            const doc=panelOf(n);
            const filter=doc?.space&&(S.panelSpace?S.panelSpace.filter():S.doc.panelInput);
            if(filter&&(!filter.enabled||!(filter.layers&(1<<doc.$node.layer))||depth>filter.range))continue;
            const point=bend?.point??v(w.p.x+px,w.p.y+py,w.p.z+pz);
            const layoutPoint=bend?.flat??point;
            if(clipping&&!clipping.contains(n,layoutPoint))continue;
            if(n.element&&!S.toolkit.accepts(n.element,lx+n.element.bounds.width*.5,n.element.bounds.height*.5-ly))continue;
            if(pictures&&S.doc.alphaHits){
                let valid=true;
                for(let t=n;t;t=at(t.parent)){
                    if(t.ui?.alphaThreshold>0&&t.visible){
                        const q=t===n?null:local(t,layoutPoint);
                        if(!pictures.hit(t,t===n?lx:q.x,t===n?ly:q.y)){valid=false;break}
                    }
                    if(t.ui?.canvas&&t.ui.overrideSorting)break;
                }
                if(!valid)continue;
            }
            if(menu&&n.control?.owner!==menu.owner&&parentControl(n)!==menu.owner&&
                !menu.popup?.contains(n)&&!(menu.root&&choices.contains(menu,n)))continue;
            if(rows)rows.push({n,depth,point,normal:k});
            if(!best||depth<best.depth-.00001||Math.abs(depth-best.depth)<.00001&&n.ui.order>best.n.ui.order)
                best={n,depth,point,caster,layoutPoint:bend?.flat,signed:tip?d:undefined,normal:tip?copy(k):undefined,control:parentControl(n)};
        }
        if(best?.panelPoint)best.depth=best.panelDepth;
        return best;
    }
    // A grabbed handle keeps its offset from the contact. Resolve the offset
    // in handle space, but the travel in its parent's space. Both script
    // callbacks and tracked pointers use the same conversion to values.
    function grab(c,point){
        const thumb=at(c.handle),r=thumb?.rect;
        if(!point||!r||point.x<r[0]||point.y<r[1]||point.x>r[0]+r[2]||point.y>r[1]+r[3])return null;
        return c.$type==='UI.Scrollbar'?v2(point.x-r[0]-r[2]*.5,point.y-r[1]-r[3]*.5):v2(point.x,point.y);
    }
    function slide(c,r,p,offset){
        const i=c.direction>=2?1:0,k=i?'y':'x';
        let travel=r[i+2],along=p[k]-r[i]-(offset?.[k]||0);
        if(c.$type==='UI.Scrollbar'){
            along-=travel*c.size*.5;
            travel*=1-c.size;
        }
        if(!(travel>0))return;
        let t=clamp(along/travel);
        if(c.direction&1)t=1-t;
        set(c,c.min+t*(c.max-c.min));
    }
    function drag(c,ray,tip,pointer,down){
        const track=at(c.track)||c.$node;
        const pos=project(track,ray,tip);if(!pos)return;
        const p=local(track,pos.point),axis=c.direction>=2?1:0,r=track.rect;
        if(c.element?.range&&!c.element.ownerBar){
            let t=clamp(((axis?p.y:p.x)-r[axis])/Math.max(.00001,r[axis+2]));
            if(c.size)t=clamp((t-c.size*.5)/Math.max(.00001,1-c.size));
            if(c.direction&1)t=1-t;
            return S.toolkit.ranges.drag(c.element,t,pointer,down,r[axis+2]);
        }
        if(down){
            const thumb=at(c.handle),start=thumb&&project(thumb,ray,tip);
            pointer.grab=grab(c,start&&local(thumb,start.point));
            if(pointer.grab)return;
        }
        slide(c,r,p,pointer.grab);
    }
    function eventCamera(data,press){
        const cast=(press?data.pointerPressRaycast:data.pointerCurrentRaycast)?.module;
        if(cast?.$caster)return raycasters.camera(cast);
        return cast?.eventCamera??(press?data.pressEventCamera:data.enterEventCamera)??null;
    }
    function moveThumb(c,screen,cam){
        const parent=at(at(c.handle)?.parent||at(c.fill)?.parent);
        if(!parent?.rect||!screen)return;
        const hit=S.canvasSpace.intersect(parent,screen,cam);
        if(hit)slide(c,parent.rect,hit.local,c.grab);
    }
    function hold(c){
        const {screen,cam}=c.repeat;
        const thumb=at(c.handle);
        if(!thumb||!usable(c)){c.repeat=null;return}
        if(!grab(c,S.canvasSpace.intersect(thumb,screen,cam)?.local))moveThumb(c,screen,cam);
    }
    function rangeEvent(c,name,x,data){
        const bar=c.$type==='UI.Scrollbar';
        if(name==='OnInitializePotentialDrag'){data.useDragThreshold=0;return}
        if(name==='OnPointerUp'){
            c.repeat=null;
            return call('UI.Selectable',name,x,[data]);
        }
        if(name==='OnBeginDrag')c.repeat=null;
        if(!usable(c)||data.button)return;
        const cam=eventCamera(data,true);
        if(name==='OnDrag')return moveThumb(c,data.position,cam);
        const screen=data.pointerPressRaycast?.screenPosition||data.position;
        const enter=eventCamera(data,false);
        if(name==='OnPointerDown'){
            call('UI.Selectable',name,x,[data]);
            c.grab=null;
            if(bar){
                c.repeat={screen:copy(screen),cam:enter};
                return hold(c);
            }
        }
        const thumb=at(c.handle);
        c.grab=thumb&&grab(c,S.canvasSpace.intersect(thumb,screen,enter)?.local);
        if(c.grab&&cam!==enter){
            const hit=S.canvasSpace.intersect(thumb,screen,cam);
            c.grab=hit&&(bar?v2(hit.local.x-thumb.rect[0]-.5*thumb.rect[2],
                hit.local.y-thumb.rect[1]-.5*thumb.rect[3]):hit.local);
        }else if(!c.grab&&!bar)moveThumb(c,data.position,cam);
    }
    const gameObject=n=>S.component(n,'GameObject');
    // Enter/exit bubble through the ancestor chain. Down/up and drag are
    // captured by the nearest receiver, including non-Selectable graphics.
    function path(n){
        const list=[];
        for(let t=n;t;t=at(t.parent))list.push(t);
        return list;
    }
    function handler(nodes,name,control=false){
        return nodes.find(n=>n.onScreen&&S.actions.onScreen.handler(n,name)||control&&(n.control||n.element&&n.ui?.ray)||name==='OnDrag'&&n.control?.$type==='UI.InputField'||n.triggers?.some(c=>c.$enabled)||n.scripts.some(s=>s.$enabled&&S.doc.types?.[s.$type]?.[name]!==undefined))||null;
    }
    function route(n,name,data){
        if(!n||n.dead)return;
        if(n.onScreen&&!data.button)S.actions.onScreen.route(n,name,data);
        if(!data.button&&n.control?.$type==='UI.InputField'&&
           (name==='OnPointerDown'||name==='OnBeginDrag'||name==='OnDrag'||name==='OnEndDrag'))
            text.call(n.control,name,data);
        if(!n.dead)S.hook(n,name,[data]);
    }
    // ExecuteEvents already resolved the handler list, including
    // inherited interfaces. Dispatch to that one component. Broadcasting
    // to the entire object here would call every attached listener twice.
    function execute(x,name,data){
        const n=x?.$node;
        if(!n||n.dead||x.$dead)return;
        if(n.triggers?.includes(x))return S.signal(x,name,[data]);
        if(n.onScreen?.includes(x)&&!data?.button)return S.actions.onScreen.route(n,name,data);
        if(n.scroll===x&&scrolling){
            if(name==='OnScroll')return call('EventSystems.IScrollHandler',name,x,[data]);
            if(data.button)return;
            if(name==='OnInitializePotentialDrag'){x.velocity=v2();return}
            const p=x.dragSource??={};
            if(name==='OnEndDrag'){if(p.id===data.pointerId)scrolling.end(p,false);return}
            if(name==='OnDrag'&&(!p.scroll||p.id!==data.pointerId))return;
            const points=data.rayPoints||data['<rayPoints>k__BackingField'];
            const i=data.rayHitIndex||data['<rayHitIndex>k__BackingField']||1;
            const camera=data.pointerPressRaycast?.module;
            const ray=points?.[i]?{origin:points[i-1],direction:M.unit(sub(points[i],points[i-1]))}:
                S.canvasSpace.ray(camera&&raycasters.camera(camera),data.position);
            if(name==='OnBeginDrag'&&!p.scroll){
                p.id=data.pointerId;scrolling.begin(p,x,ray,null);
            }else if(name==='OnDrag')scrolling.drag(p,ray,null);
            return;
        }
        const method=S.doc.types?.[x.$type]?.[name];
        if(method!=null&&x.$record)return S.run(method,[x,data]);
        const c=n.control;
        if(!c||x!==c&&x!==c.derived)return;
        if(['OnPointerEnter','OnPointerExit','OnPointerDown','OnPointerUp','OnMove','OnSelect','OnDeselect'].includes(name)){
            call('UI.Selectable',name,c,[data]);
            if(name!=='OnPointerDown'&&name!=='OnPointerUp'&&!c.edit)return;
        }
        if(c.edit)return text.call(c,name,data);
        if(slider(c)){
            if(['OnInitializePotentialDrag','OnBeginDrag','OnDrag','OnPointerDown','OnPointerUp'].includes(name))
                return rangeEvent(c,name,c,data);
            return;
        }
        if(name==='OnPointerClick'||name==='OnSubmit'||name==='OnCancel'&&c.options)
            return call(c.$type,name,c,[data]);
    }
    function pointerMove(n,data){
        if(n.scripts.some(c=>c.$enabled&&S.doc.types?.[c.$type]?.OnPointerMove!=null))
            route(n,'OnPointerMove',data);
    }
    function hoverPath(p,next){
        const old=p.path||[],data=p.data;
        if(data.delta&&(data.delta.x||data.delta.y))for(const n of old)pointerMove(n,data);
        if(old[0]===next[0])return;
        if(S.toolkit)S.toolkit.input.hover(old.find(n=>n.element)?.element,next.find(n=>n.element)?.element,data);
        for(const n of old)if(!next.includes(n))route(n,'OnPointerExit',data);
        data.pointerEnter=gameObject(next[0]);
        for(const n of next)if(!old.includes(n)){
            route(n,'OnPointerEnter',data);
            pointerMove(n,data);
        }
        p.path=next;
    }
    function clearPress(p,canceled,clicked=false,standalone=false){
        const data=p.data;
        if(!data)return;
        if(canceled)data.eligibleForClick=0;
        if(p.scroll)scrolling.end(p,canceled);
        const press=p.press,drag=p.drag,owner=p.clickOwner;
        p.press=p.drag=p.clickOwner=null;
        route(press,'OnPointerUp',data);
        if(clicked)route(owner,'OnPointerClick',data);
        else p.capture=null;
        // StandaloneInputModule sends both events on an eligible same-target
        // drag. InputSystemUIInputModule and XRUIInputModule choose one.
        if(!canceled&&data.dragging&&drag&&(!clicked||standalone))
            route(handler(p.path||[],'OnDrop'),'OnDrop',data);
        data.eligibleForClick=0;
        if(data.pointerPress)data.lastPress=data.pointerPress;
        data.pointerPress=data.rawPointerPress=null;
        if(standalone)data.pointerClick=null;
        if(data.dragging)route(drag,'OnEndDrag',data);
        data.pointerDrag=null;data.dragging=0;
    }
    function cancel(p){
        if(p.buttons){
            for(const button of p.buttons)if(button)clearPress(button,true);
            p.buttons=null;
        }
        if(p.data){
            if(S.toolkit)S.toolkit.input.cancel(p.data);
            clearPress(p,true);hoverPath(p,[]);
            navigation?.modules?.recycle(navigation.input(),p.data);
        }
        p.hit=p.hover=p.capture=p.prevTip=p.data=p.owner=p.armed=p.clickOwner=p.last=null;
        p.direct=p.held=p.poke=false;
    }
    // Native tracked UI Toolkit devices arrive from InputForUI. They use
    // the same event path and control logic as other panel pointers, with
    // independent capture even when two interactors share one hand.
    function trackedPanel(p,id,result,ray,event){
        const n=result.pickedElement?.node;
        const c=n&&parentControl(n);
        const hit=n?{n,control:c,point:result.point,layoutPoint:result.$layoutPoint,depth:result.distance}:null;
        const down=event.type===3&&event.button===1&&!p.held;
        const up=event.type===4&&event.button===1&&p.held;
        p.hit=hit;p.hover=usable(c)?c:null;
        if(down){
            p.held=true;p.capture=p.hover;
            if(text&&(c||text.panelFocused))text.blurExcept(c);
        }
        if(up)p.held=false;
        if(p.capture&&!usable(p.capture))p.capture=null;
        if(p.held&&p.capture&&slider(p.capture))drag(p.capture,ray,null,p,down);
        dispatchPointer(p,id-22,{$trackedPanel:id,scrollDelta:event.type===2?event.scroll:null},hit,down,up,ray,null);
        if(up){
            const prev=p.capture;p.capture=null;p.range=null;p.grab=null;
            if(prev&&prev===p.hover&&!p.data?.$preventClick)click(prev);
        }
    }
    function dispatchPointer(p,index,input,hit,down,up,ray,tip,button=0){
        const module=!input.$trackedPanel&&navigation?.modules&&navigation.input();
        const cached=!p.data&&module&&navigation.modules.acquire(module,input);
        const data=p.data||(p.data=Object.assign(cached||{},{$type:'EventSystems.PointerEventData',button,pointerId:index,
            pressPosition:v2(),scrollDelta:v2(),clickCount:0,clickTime:0,dragging:0,eligibleForClick:0,
            pointerEnter:null,pointerPress:null,pointerDrag:null,rawPointerPress:null,pointerClick:cached?.pointerClick??null,lastPress:cached?.lastPress??null,
            pointerPressRaycast:{gameObject:null,worldPosition:v(),worldNormal:v(),screenPosition:v2(),distance:0}}));
        const next=path(hit?.n),cam=at(S.doc.camera),space=S.canvasSpace;
        if(module)navigation.modules.event(module,data,index,input);
        const plane=hit?.n||p.drag;
        const point=hit?.point||space&&p.drag&&(ray||tip)&&project(p.drag,ray,tip)?.point;
        data.enterEventCamera=hit&&space?space.eventCamera(hit.n):null;
        const projected=point&&space?space.pointer(plane,point,hit?data.enterEventCamera:data.pressEventCamera):
            hit&&cam?S.call('Camera','WorldToScreenPoint',S.component(cam,'Camera'),[hit.point]):null;
        const xy=projected?v2(projected.x,projected.y):input.Viewport?
            v2(input.Viewport.x*S.call('Screen','get_width',null,[]),input.Viewport.y*S.call('Screen','get_height',null,[])):data.position||v2();
        data.delta=data.position?v2(xy.x-data.position.x,xy.y-data.position.y):v2();
        data.position=xy;data.used=0;
        if(index&&ray){
            data.rayPoints=[ray.origin,add(ray.origin,scale(ray.direction,ray.length||p.owner?.config.distance||12))];
            data.layerMask=p.owner?.config.mask??-5;
        }else data.rayPoints=null;
        data.pointerCurrentRaycast={$type:'EventSystems.RaycastResult',$struct:true,
            module:hit?hit.caster||{$type:'EventSystems.BaseRaycaster',eventCamera:data.enterEventCamera}:null,
            gameObject:gameObject(hit?.n),worldPosition:hit?.point||v(),
            worldNormal:hit?rotate(S.world(hit.n).q,v(0,0,-1)):v(),distance:hit?.depth||0,screenPosition:xy};
        const scroll=p.owner?.uiScrollInput&&S.readers?S.readers.read(p.owner.uiScrollInput,'ReadValue'):null;
        const speed=S.doc.xr?.trackedScrollDeltaMultiplier??5;
        data.scrollDelta=input.$trackedPanel?input.scrollDelta||v2():scroll?v2(scroll.x*speed,scroll.y*speed):
            !index&&navigation?.modules?navigation.modules.scroll(navigation.module())||v2():v2();
        const toolkit=button?null:S.toolkit?.input;
        if(toolkit){
            // uGUI pointer ids can pack both the device and touch number.
            // UI Toolkit uses its own compact id space for panel capture.
            data.$panelSlot=index;
            // screenDirect describes contact, not the pointing device.
            // Switching a projected hand from a ray to a poke must keep
            // its tracked ID and cannot take the first touchscreen ID.
            const hand=index===1||index===2;
            data.$viewport=!hand&&!input.$trackedPanel&&!p.owner&&!tip&&input.Viewport||null;
            if(input.$trackedPanel){data.$panelId=input.$trackedPanel;data.$trackedPanel=true}
            else if(module&&!p.owner&&(module.pointerBehavior===1||!hand||!S.panel))
                data.$panelId=module.pointerBehavior===1?0:data.uiToolkitPointerId;
            else if(hand)data.$panelId=22+index;
            else data.$panelId=input.screenDirect?1+(input.touchIndex??Math.max(0,index-3)):0;
            const collection=S.toolkit.lists?.drag;
            const cap=toolkit.capture(data.$panelId)||collection?.owner(data.$panelId);
            const receiver=cap||hit?.n?.element;
            data.$world=cap&&(!hit?.panelPoint||cap.panel!==hit.n.element?.panel)?
                project(cap.node,ray,tip)?.point:hit?.panelPoint||hit?.layoutPoint||hit?.point;
            data.$direct=p.direct;data.$pressure=input.Strength??(p.held?1:0);
            data.$preventClick=false;
            if(receiver)toolkit.move(receiver,data);
            if(collection?.active(data.$panelId)){
                data.eligibleForClick=0;data.$preventClick=true;p.capture=null;
                if(p.scroll)scrolling.end(p,true);
            }
        }
        if(button){
            // All buttons use one hover path, but Unity gives each button
            // its own press target, click sequence and drag capture.
            data.pointerEnter=gameObject(next[0]);
            data.scrollDelta=v2();
            p.path=next;
        }else hoverPath(p,next);
        if(data.scrollDelta.x||data.scrollDelta.y){
            const taken=toolkit&&toolkit.wheel(next.find(n=>n.element)?.element,data,
                module&&!p.owner?module.scrollDeltaPerTick??1:1);
            const first=!taken&&next.find(n=>scrolling?.ready(n.scroll)||handler([n],'OnScroll'));
            if(first){
                route(first,'OnScroll',data);
                if(first.scroll)scrolling.wheel(first.scroll,data.scrollDelta);
            }
        }
        if(down){
            const clickTarget=handler(next,'OnPointerClick',true);
            p.press=handler(next,'OnPointerDown',true)||clickTarget;
            p.clickOwner=clickTarget;p.drag=handler(next,'OnDrag');
            if(!button&&scrolling&&!(p.capture&&slider(p.capture))){
                const viewport=next.find(n=>n.scroll&&scrolling.ready(n.scroll));
                if(viewport&&(!p.drag||next.indexOf(viewport)<=next.indexOf(p.drag))){
                    scrolling.begin(p,viewport.scroll,ray,tip);
                    if(p.scroll)p.drag=viewport;
                }
            }
            const now=S.time.unscaledTime;
            p.same=!!p.press&&p.press===p.last&&now-data.clickTime<=.3;
            data.pressPosition=xy;data.pointerPressRaycast=data.pointerCurrentRaycast;
            data.pressEventCamera=data.enterEventCamera;
            data.delta=v2();data.useDragThreshold=1;data.dragging=0;data.eligibleForClick=1;
            if(navigation)navigation.press(next,data);
            route(p.press,'OnPointerDown',data);
            // InputSystem counts completed clicks. StandaloneInputModule
            // counts the press immediately, before a drag can cancel it.
            if(input.pointerType){
                if(!p.same){data.clickCount=0;data.clickTime=0}
            }else{
                data.clickCount=p.same?data.clickCount+1:1;data.clickTime=now;
            }
            p.last=p.press;
            data.lastPress=data.pointerPress;
            data.pointerPress=gameObject(p.press);data.pointerClick=gameObject(clickTarget);
            data.rawPointerPress=gameObject(next[0]);data.pointerDrag=gameObject(p.drag);
            route(p.drag,'OnInitializePotentialDrag',data);
        }
        if(p.scroll&&p.scroll.c.$node!==p.drag)scrolling.end(p,true);
        if(p.drag&&!down&&!up&&!S.toolkit?.lists?.drag?.owner(data.$panelId)&&!(input.pointerType===1&&S.screen.lockState===1)&&(data.delta.x||data.delta.y||p.scroll)){
            if(!data.dragging&&(!data.useDragThreshold||(p.scroll?.chain?
                scrolling.panelThreshold(p,ray,tip):M.len(sub(data.position,data.pressPosition))>=(navigation?.threshold(data)??5)))){
                route(p.drag,'OnBeginDrag',data);
                data.dragging=1;
                if(p.press!==p.drag){
                    route(p.press,'OnPointerUp',data);p.press=null;
                    data.lastPress=data.pointerPress;data.pointerPress=data.rawPointerPress=null;data.eligibleForClick=0;
                }
                if(p.scroll){data.eligibleForClick=0;p.capture=null}
            }
            if(data.dragging){
                if(p.scroll)scrolling.drag(p,ray,tip);
                route(p.drag,'OnDrag',data);
            }
        }
        if(up){
            const owner=p.clickOwner;
            const cap=toolkit?.capture(data.$panelId);
            if(cap&&!p.press?.element)toolkit.pointer(cap,'OnPointerUp',data);
            const clicked=owner&&data.eligibleForClick&&owner===handler(next,'OnPointerClick',true);
            if(clicked&&input.pointerType){
                data.clickCount=p.same?data.clickCount+1:1;
                data.clickTime=S.time.unscaledTime;
            }
            clearPress(p,false,clicked,!input.pointerType&&!p.owner&&!S.doc.xr?.uiInput);
            if(toolkit)toolkit.end(data.$panelId);
            if(!input.pointerType)data.pointerClick=null;
        }
    }
    function auxiliary(p,index,input,hit,ray,button,held,pressed){
        if(!pressed&&!held&&!p.buttons?.[button]?.held)return;
        if(!p.buttons)p.buttons=[];
        const state=p.buttons[button]||(p.buttons[button]={});
        const down=!state.held&&(held||pressed);
        const up=(state.held||down)&&!held;
        state.held=held;
        dispatchPointer(state,index,input,hit,down,up,ray,null,button);
    }
    // Reserve synthetic keyboard/gamepad fallbacks on press. A Toggle
    // should still receive the pointer event, without translating that
    // same press to e.g. Space. Explicit Input System bindings stay live.
    function panelPress(x,y,ray){
        if(!S.doc.display||!rayTargets.size||!ray)return false;
        if(S.cameras.separateOverlay()){
            const hud=S.cameras.screenRay(x,y,true);
            if(hud){
                hud.overlayOnly=true;
                const target=hit(hud,null,12,-5);
                if(target)return !!target.control;
            }
            if(ray.overlayOnly)return false;
            ray={...ray,overlayOnly:false};
        }
        return !!hit(ray,null,12,-5)?.control;
    }
    function sample(index,input){
        const p=slots[index];
        if(!input||!input.Tracked||input.Canceled){cancel(p);return}
        const pair=interactors.filter(x=>x&&x.config.source===index);
        const candidates=S.rig?S.rig.uiOrder(pair):pair;
        const active=candidates.filter(x=>S.active(x.$node)&&x.$enabled&&x.config.ui!==false&&(!xr||xr.allowed(x))&&
            (!x.config.nearFar||S.rig?.far(x)));
        if(candidates.length&&(!active.length||!xr&&S.doc.xr?.uiInput===false||candidates.some(x=>x.selected&&!x.panelTarget&&x.config.blockUI!==false))){cancel(p);return}
        let ray=input.Ray;
        const joint=!input.actionRay&&index>0&&index<=2&&S.spatial?.pose(index,10);
        const tip=joint?joint.position:null;
        // A near hit wins over a ray for the same hand. The active pointer owns
        // the press until release, even if the fingertip leaves the button.
        let a=null,near=null;
        if(tip)for(const item of active){
            const cfg=item.config;
            // NearFarInteractor sends a UI ray. Only its sibling poke
            // interactor should press the canvas with a fingertip.
            if(cfg.nearFar||cfg.mode===2||(p.capture||p.scroll)&&p.owner!==item)continue;
            const h=hit(ray,tip,cfg.nativePoke?cfg.depth:cfg.radius??.035,cfg.mask??-5,!!cfg.nativePoke);
            if(h&&(!near||h.depth<near.depth)){a=item;near=h}
        }
        if(!candidates.length&&tip)near=hit(ray,tip,.035,-5);
        if(!a)a=(p.capture||p.scroll)&&active.includes(p.owner)?p.owner:active.find(x=>x.config.mode===0||x.config.mode===2)||active[0];
        if(a!==p.owner&&p.owner)cancel(p);
        p.owner=a;
        if(a&&S.rig&&(a.rayOrigin||a.assisted))ray=S.rig.slotFor(a)?.Ray||ray;
        const cfg=a?a.config:{},mask=cfg.mask??-5;
        // Event-camera rays extend from near to far, even for an
        // orthographic canvas at a large planeDistance. Preserve the
        // reach of tracked rays with an explicit interactor.
        const reach=r=>cfg.distance||(a?12:r.maxDistance??12);
        let candidate=near||null;
        if(ray&&input.Viewport&&S.toolkit?.views)ray={...ray,panelViewport:input.Viewport};
        if(!near&&cfg.mode!==1&&cfg.mode!==3&&input.Viewport&&S.cameras.separateOverlay()){
            // A HUD spans the display once. Its plane is expressed in the
            // primary camera's coordinates, even over a different viewport.
            const hud=S.cameras.screenRay(input.Viewport.x,input.Viewport.y,true);
            if(hud){
                hud.overlayOnly=true;
                candidate=hit(hud,null,reach(hud),mask);
                if(candidate||p.capture&&S.cameras.isOverlay(p.capture.$node))ray=hud;
                else if(!ray.overlayOnly)ray={...ray,overlayOnly:false};
            }
        }
        if(!candidate&&!ray?.overlayOnly&&cfg.mode!==1&&cfg.mode!==3){
            const curve=cfg.lineType&&S.rig?S.rig.paths.path(a,ray):null;
            const boxes=curve?S.physics.all():null;
            const chords=curve?curve.segments:[{...ray,length:reach(ray),index:1,start:0}];
            for(const chord of chords){
                if(chord.length<1e-7)continue;
                candidate=hit(chord,null,chord.length,mask);
                if(!candidate&&!curve)break;
                // Test each chord in order. A nearer wall blocks every later
                // segment. A UIDocument can own its own focus collider.
                const doc=candidate&&panelOf(candidate.n);
                const owner=doc?.space&&S.doc.xr?.toolkit!==false&&doc.$node.target?doc.$node:null;
                const span=candidate?candidate.depth-.0001:chord.length;
                const blocked=span>0&&!candidate?.caster&&!candidate?.panelPoint&&(owner?S.physics.cast(chord,span,mask,2,false,-Infinity,Infinity,boxes).some(h=>h.collider.$node!==owner):
                    S.physics.raycast(chord,span,mask,2,boxes));
                if(blocked){candidate=null;break}
                if(candidate){
                    ray=chord;candidate.endpoint=chord.index;candidate.travel=chord.start+candidate.depth;
                    break;
                }
            }
        }
        // XRI dispatches tracked panels through InputForUI. Leave uGUI
        // and hand-only scenes on their usual path.
        if((cfg.managedPoke||cfg.managedRay)&&candidate&&S.panelSpace?.managed()){
            const panel=panelOf(candidate.n);
            if(panel?.space&&panel.$node.target)candidate=near=null;
        }
        const target=candidate&&candidate.control;
        let poke=!!(near&&(cfg.poke!==false||cfg.mode===3)&&near.depth<=(cfg.pokeRadius??.008)*(p.poke?1.45:1));
        if(cfg.nativePoke){
            // XRI's tracked raycaster uses a forward approach followed by
            // crossing 2.5 percent of the poke depth from the graphic plane.
            // A slider thumb moves under the finger during the drag. Track the
            // parent control across changes to its topmost graphic.
            const surface=near&&(near.control?.$node||near.n);
            if(!near||p.armed!==surface)p.armed=null;
            if(near&&p.prevTip&&dot(near.normal,sub(tip,p.prevTip))>1e-6&&
                dot(near.normal,sub(near.point,p.prevTip))>0)p.armed=surface;
            poke=!!(near&&p.armed===surface&&near.signed<cfg.depth*.025);
            if(p.poke&&!poke)p.armed=null;
        }
        if(p.scroll?.direct&&p.poke)poke=scrolling.contact(p,tip,cfg);
        p.prevTip=tip;
        const selection=a&&a.selectGesture?a.selectGesture.recognized:a?.buttons?.ui??input.Held;
        const held=!!(cfg.select!==false&&(poke||cfg.mode!==3&&selection));
        const down=cfg.select!==false&&!p.held&&(held||!a?.selectGesture&&(a?.buttons?.down??input.Down)&&cfg.mode!==3);
        const up=(p.held||down)&&!held;
        const owner=candidate&&panelOf(candidate.n);
        if(owner?.space&&owner.$node.target&&S.doc.xr?.toolkit!==false)candidate.panelTarget=owner.$node.target;
        p.hit=candidate;p.hover=usable(target)?target:null;p.direct=!!near||input.screenDirect;
        p.held=held;p.poke=poke||!!input.screenDirect&&held;
        if(down){
            if(text&&(target||text.panelFocused))text.blurExcept(target);
            if(menu&&target!==menu.owner&&target?.owner!==menu.owner&&
                !menu.popup?.contains(candidate?.n)&&!(menu.root&&choices.contains(menu,candidate?.n)))hide();
            p.capture=p.hover;
        }
        if(p.capture&&!usable(p.capture))p.capture=null;
        if(xr?.isTracked(a)){
            xr.prepare(a,ray,tip,held);
            // UIInputModule dispatches the button and drag callbacks in
            // script order. Keep the hover and pressed state for XRI.
            if(up)p.capture=null;
            return;
        }
        if((down||held)&&p.capture&&slider(p.capture))drag(p.capture,ray,near?tip:null,p,down);
        // The XRI module synthesizes an immediate up after down for eligible
        // click controls. Sliders, scrollbars and drag handlers keep capture.
        const immediate=down&&cfg.clickDown&&p.capture&&
            (p.capture.edit||p.capture.options||['UI.Button','UI.Toggle','UI.Option'].includes(p.capture.$type));
        const release=immediate||up;
        dispatchPointer(p,index,input,candidate,down,release,ray,near||p.scroll?.direct?tip:null);
        if(release){
            const prev=p.capture;p.capture=null;p.range=null;p.grab=null;
            if(prev&&p.hover===prev&&!p.data?.$preventClick)click(prev);
        }
        if(input.pointerType===1||input.RightHeld||input.RightDown||input.MiddleHeld||input.MiddleDown||p.buttons){
            auxiliary(p,index,input,candidate,ray,1,input.RightHeld,input.RightDown);
            auxiliary(p,index,input,candidate,ray,2,input.MiddleHeld,input.MiddleDown);
        }
    }
    // Slots 0, 1 and 2 are the primary pointer and tracked hands. Other
    // Lens contacts must retain independent hover, press and drag owners.
    // Project each contact from its own viewport point, never the most
    // recent primary ray. Handle a release and slot reuse in the same tick.
    const touchQueue=[],touchPositions=new Map();
    function contact(slot,x,y,held,canceled,id,index,primary,pressure,device){
        if(!Number.isInteger(slot)||slot!==0&&slot<3||slot>12&&!device||!Number.isFinite(x)||!Number.isFinite(y))return;
        if(touchQueue.length>=256&&held)return;
        touchQueue.push({slot,x,y,held,canceled,id,index,primary,pressure,device});
    }
    function touches(){
        const module=navigation?.modules&&navigation.input();
        if(!touchQueue.length&&!touchPositions.size)return;
        const cam=at(S.doc.camera);
        function dispatch(t){
            const {slot,x,y,held,canceled}=t;
            // A mouse-only action map still owns the compatibility pointer.
            if(slot===0){
                if(!module){touchPositions.delete(slot);return}
                if(!t.input&&!touchPositions.has(slot))return;
            }
            while(slots.length<=slot)slots.push({});
            const p=slots[slot];
            if(module&&(t.ended||canceled||!graphics.size||!cam))navigation.modules.forget(module,t);
            if(module&&t.ended){
                touchPositions.delete(slot);
                cancel(p);
                return;
            }
            if(!canceled&&cam&&graphics.size){
                if(module){
                    const input=t.frame==null?t.input:navigation.modules.contact(module,t,cam);
                    if(!navigation.modules.allowed(module,slot)){
                        navigation.modules.forget(module,t);
                        cancel(p);touchPositions.delete(slot);
                        return;
                    }
                    if(input&&p.data&&p.data.touchId!==input.touchId)cancel(p);
                    sample(slot,navigation.modules.routed(module,input));
                }else{
                    const ray=S.doc.display?S.cameras.screenRay(x,y):S.call('Camera','ViewportPointToRay',S.component(cam,'Camera'),[v(x,y,0)]);
                    if(!ray){cancel(p);touchPositions.delete(slot);return}
                    sample(slot,{Tracked:true,Held:held,Down:held&&!p.held,Ray:ray,Viewport:v2(x,y),screenDirect:true,touchIndex:t.index,Strength:t.pressure});
                }
            }
            // InputSystemUIInputModule retains the raycast until the frame
            // following release. Cancellation never generates a click.
            if(!held&&!module||canceled||!cam||!graphics.size){touchPositions.delete(slot);cancel(p)}
            else {t.frame=S.time.frameCount;t.ended=!held;touchPositions.set(slot,t)}
        }
        const count=touchQueue.length;
        for(let i=0;i<count;i++)dispatch(touchQueue[i]);
        if(count)touchQueue.splice(0,count);
        for(const t of touchPositions.values())if(t.frame!==S.time.frameCount)dispatch(t);
    }
    function tick(){
        if(navigation)navigation.check(true);
        xr?.check();
        if(text)text.tick();
        for(const c of controls)if(c.repeat)hold(c);
        if(!graphics.size){touches();for(const p of slots)if(p.hit||p.capture||p.owner)cancel(p);return}
        if(menu&&!usable(menu.owner))hide();
        const module=navigation?.modules&&navigation.input();
        if(module){
            const cam=at(S.doc.camera),api=navigation.modules;
            // Resolve every finger against its own position and press
            // bindings. The action value alone is shared by all pointers.
            let firstTouch=touchPositions.has(0);
            if(cam)for(const t of touchQueue)if(!t.canceled){
                t.input=api.contact(module,t,cam);
                if(t.slot===0&&t.input)firstTouch=true;
            }
            if(!firstTouch)api.claim(module,0,api.primary(module,S.spatial?.slots[0],cam));
            if(S.spatial)for(let i=1;i<3;i++){
                const owns=interactors.some(x=>x?.config.source===i);
                api.claim(module,i,api.tracked(module,S.spatial.slots[i],i,owns));
            }
            for(const t of touchQueue)if(t.input)api.claim(module,t.slot,t.input,true);
            api.routeButtons(module);
            for(let i=firstTouch?1:0;i<(S.spatial?3:1);i++)
                sample(i,api.allowed(module,i)?api.routed(module,module.previousPointers[i]):null);
        }else if(S.spatial)for(let i=0;i<3;i++)sample(i,S.spatial.slots[i]);
        else{
            const cam=at(S.doc.camera);
            if(cam||lastRay){
                const pos=S.input.point;
                const ray=lastRay||(S.doc.display?S.cameras.screenRay(pos.x,pos.y):S.call('Camera','ViewportPointToRay',S.component(cam,'Camera'),[v(pos.x,pos.y,0)]));
                sample(0,ray?{Tracked:true,Held:S.input.held,Down:S.input.down,Ray:ray,Viewport:pos}:null);
            }
        }
        touches();
    }
    const white=[1,1,1,1],fades=new Set();
    let paintPass=0;
    // Group opacity is independent of Graphic.color and of the renderer
    // tint. Share it between siblings for one read-only canvas refresh.
    function hierarchy(n){
        if(!n)return 1;
        if(n.paintPass===paintPass)return n.paintAlpha;
        const u=n.ui,group=u?.group,enabled=group&&n.components.CanvasGroup.$enabled;
        const parent=at(n.parent);
        let opacity=hierarchy(parent);
        if(clipping)n.clipAncestor=u?.overrideSorting?null:parent?.ui?.mask?.component.$enabled?parent:
            parent?.ui?.overrideSorting?null:parent?.clipAncestor;
        if(opacity<0||u?.canvas&&!n.components.Canvas.$enabled)opacity=-1;
        else if(enabled)opacity=group.ignore?group.alpha:group.alpha*opacity;
        if(opacity>0&&u?.menuAlpha!==undefined)opacity*=u.menuAlpha;
        n.paintPass=paintPass;
        return n.paintAlpha=opacity;
    }
    function inherited(n){
        let value=1;
        for(let p=n;p;p=at(p.parent)){
            const g=p.ui?.group;
            if(g&&p.components.CanvasGroup.$enabled){
                value*=g.alpha;
                if(g.ignore)break;
            }
        }
        return value;
    }
    // Unity 6.7's TweenManager subscribes on the first timed tween.
    // ForceUpdateCanvases invokes that same listener, even twice in a frame.
    let tweenListener=false;
    function advanceTints(){
        for(const n of fades)animateTint(n);
    }
    function animateTint(n){
        const u=n.ui,f=u.transition;
        if(!f||n.dead||!S.active(n)){
            fades.delete(n);u.transition=null;return;
        }
        const F=Math.fround;
        f.elapsed=F(f.elapsed+F(f.unscaled?S.time.unscaledDeltaTime:S.time.deltaTime));
        const end=f.elapsed>=f.duration,t=end?1:F(f.elapsed*f.inverse);
        u.tint=end?f.to:f.from.map((x,i)=>x===f.to[i]?x:F(x+(f.to[i]-x)*t));
        if(end){u.transition=null;fades.delete(n)}
    }
    function fade(n,to,duration,unscaled,compare=to){
        const u=n.ui,from=u.tint||white;
        if(from.every((v,i)=>v===compare[i])){
            u.transition=null;fades.delete(n);return;
        }
        duration=Math.fround(duration);
        if(!(duration>0)||!S.active(n)){
            u.tint=to;u.transition=null;fades.delete(n);return;
        }
        if(S.canvasUpdates&&!tweenListener){
            tweenListener=true;
            S.canvasUpdates.event('add_willRenderCanvases',null,
                [{id:{},receiver:null,args:0,$nativeDelegate:advanceTints}]);
        }
        u.transition={from,to,duration,inverse:Math.fround(1/duration),elapsed:0,unscaled};
        fades.add(n);
    }
    function tintGraphic(item,tint,alpha){
        const raw=item.color,prior=item.displayColor;
        const r=raw.r*tint[0],g=raw.g*tint[1],b=raw.b*tint[2],a=raw.a*alpha;
        if(!prior||prior.r!==r||prior.g!==g||prior.b!==b||prior.a!==a)item.displayColor=color(r,g,b,a);
    }
    function display(n){
        const u=n.ui,r=n.rect,base=u.base||r,tint=u.tint||white;
        if(u.legacy)S.typography.style(n);
        const opacity=hierarchy(n);
        let alpha=u.checked===false||u.cull?0:tint[3]*Math.max(0,opacity);
        if(u.customGraphic||u.canvasGeometry||u.painted||n.parts&&pictures&&pictures.render(n)){
            const d=u.draw||(u.draw=[]);
            d[0]=d[1]=1;d[2]=d[3]=0;d[4]=alpha;
        }else if(n.parts){
            const dx=u.shape===undefined&&u.fillMethod===0&&u.fillOrigin===1?r[2]*(1-u.fill):0;
            const dy=u.shape===undefined&&u.fillMethod===1&&u.fillOrigin===1?r[3]*(1-u.fill):0;
            const sx=r[2]*(u.shape===undefined&&u.fillMethod===0?u.fill:1)/(base[2]||1);
            const sy=r[3]*(u.shape===undefined&&u.fillMethod===1?u.fill:1)/(base[3]||1);
            const d=u.draw||(u.draw=[]);
            d[0]=sx;d[1]=sy;d[2]=r[0]-base[0]*sx+dx;d[3]=r[1]-base[1]*sy+dy;d[4]=alpha;
        }
        if(u.clipRect&&!u.cull&&!u.canvasGeometry&&S.canvasUpdates&&n.parts?.length)
            S.canvasUpdates.submitted(n);
        if(clipping&&!clipping.display(n)){
            alpha=0;
            if(u.draw)u.draw[4]=0;
        }
        if(n.label)tintGraphic(n.label,tint,alpha);
        if(u.editing)tintGraphic(u.editing,tint,alpha);
        if(n.parts)for(const part of n.parts)tintGraphic(part,tint,alpha);
        if(n.parts&&u.effects)S.typography.paint(n,tint,alpha);
    }
    function refresh(initial=false){
        S.canvasSpace?.refreshScalers();
        if(choices)choices.refresh();
        if(!initial&&!S.canvasUpdates)advanceTints();
        if(S.canvasUpdates&&!initial)S.canvasUpdates.flush();
        else if(S.layout)S.layout.flush();
        if(clipping&&!S.canvasUpdates&&!initial)clipping.refresh();
        if(navigation)navigation.check();
        if(text)text.check();
        if(scrolling)scrolling.layout();
        if(text)text.selectionMesh();
        for(const c of controls)transition(c);
        if(S.graphicMeshes)for(const n of graphics)if(n.ui.customGraphic&&n.visible)S.graphicMeshes.render(n);
        if(masks)masks.prepare();
        paintPass++;
        S.readSpace(displayAll);
    }
    function displayAll(){
        for(const n of graphics)if(n.visible)display(n);
    }
    function dispose(n){
        if(S.canvasUpdates)S.canvasUpdates.dispose(n);
        if(choices)choices.dispose(n);
        if(clipping)clipping.dispose(n);
        if(masks)masks.dispose(n);
        if(navigation)navigation.dispose(n);
        if(raycasters)raycasters.dispose(n);
        if(n.scroll){
            for(const p of slots)if(p.scroll?.c===n.scroll)cancel(p);
            scrolling.dispose(n.scroll);
        }
        if(n.control){
            if(text)text.dispose(n.control);
            controls.splice(controls.indexOf(n.control),1);
            if(menu&&menu.owner===n.control)hide();
            for(const p of slots)if(p.hover===n.control||p.capture===n.control)cancel(p);
        }
        graphics.delete(n);rayTargets.delete(n);fades.delete(n);
        const i=interactors.indexOf(n.pointer);if(i!==-1)interactors.splice(i,1);
    }
    const eventNames={
        'UI.Button':{onClick:'ButtonClickedEvent'},
        'UI.Dropdown':{onValueChanged:'DropdownEvent'},
        'UI.Scrollbar':{onValueChanged:'ScrollEvent'},
        'UI.ScrollRect':{onValueChanged:'ScrollRectEvent'},
        'UI.Slider':{onValueChanged:'SliderEvent'},
        'UI.Toggle':{onValueChanged:'ToggleEvent'},
        'UI.InputField':{onValueChanged:'OnChangeEvent',onSubmit:'SubmitEvent',onEndEdit:'EndEditEvent'}
    };
    function call(type,name,x,args){
        const n=x&&x.$node,u=n&&n.ui,c=n&&n.control,a=args[0];
        if(eventNames[type]&&(name.startsWith('get_on')||name.startsWith('set_on'))){
            const key=name.endsWith('_onValueChange')?'onValueChanged':name.slice(4);
            const kind=eventNames[type][key];
            if(kind){
                const owner=type==='UI.ScrollRect'?n.scroll:c;
                if(name.startsWith('set_')){owner[key]=a;return}
                if(owner[key]===undefined)owner[key]={$type:type+'+'+kind,signals:owner.events,key};
                return owner[key];
            }
        }
        if(type==='UI.ToggleGroup')return choices.groupCall(x,name,args);
        if(type.endsWith('+OptionData')||type.endsWith('+OptionDataList'))return choices.record(type,name,x,args);
        if(c?.choice){
            if(type==='UI.Toggle'&&['get_group','set_group','OnSubmit','OnPointerClick'].includes(name))return choices.toggle(c,name,a);
            if(c.options&&type===c.$type){
                if(name==='get_IsExpanded')return +!!(c.expanded||menu?.owner===c);
                if(name==='Show'||name==='OnSubmit'||name==='OnPointerClick')return show(c);
                if(name==='Hide'||name==='OnCancel'){if(menu?.owner===c)hide();return}
                if(!['get_value','set_value','SetValueWithoutNotify','get_onValueChanged'].includes(name))return choices.dropdown(c,name,a);
            }
        }
        if(name==='get_mainTexture'&&type==='UI.Graphic'){
            // A managed override calling base.mainTexture asks for the
            // Graphics default, never the last image it uploaded itself.
            return S.visual.texture(!n.ui?.customGraphic&&n.parts?.[0]?.texture||S.doc.builtins?.whiteTexture);
        }
        if(pictures&&(type==='UI.Image'||type==='UI.RawImage'||name==='SetNativeSize'&&n.parts))return pictures.call(n,name,args);
        if(type==='CanvasRenderer'){
            const tint=u.tint||white;
            switch(name){
                case 'get_cull':return +!!u.cull;
                case 'set_cull':u.cull=!!a;return;
                case 'GetColor':return color(tint[0],tint[1],tint[2],tint[3]);
                case 'SetColor':u.tint=args.length===4?args.slice():M.ar(a);return;
                case 'GetAlpha':return tint[3];
                case 'SetAlpha':u.tint=[tint[0],tint[1],tint[2],a];return;
                case 'GetInheritedAlpha':return inherited(n);
                default:return S.canvasUpdates.renderer(name,x,args);
            }
        }
        if(type==='UI.Graphic'||type==='UI.MaskableGraphic'){
            if(name==='RecalculateClipping'||name==='RecalculateMasking')return clipping?.api(type,name,x,args);
            if(name==='get_canvasRenderer')return n.components.CanvasRenderer||null;
            if(name==='GetPixelAdjustedRect')return S.canvasSpace?S.canvasSpace.pixelRect(n):{x:n.rect[0],y:n.rect[1],width:n.rect[2],height:n.rect[3]};
            if(name==='CrossFadeColor'||name==='CrossFadeAlpha'){
                const current=u.tint||white,alpha=name==='CrossFadeAlpha'||args[3];
                const rgb=name==='CrossFadeColor'&&(args.length<5||args[4]);
                if(!alpha&&!rgb)return;
                const to=rgb?M.ar(a):current.slice();
                to[3]=alpha?(name==='CrossFadeAlpha'?a:a.a):current[3];
                fade(n,to,args[1],args[2],name==='CrossFadeAlpha'?[0,0,0,a]:M.ar(a));
                return;
            }
            if(name==='get_canvas'){
                for(let p=n;p;p=at(p.parent))if(p.ui?.canvas&&p.components.Canvas.$enabled)return p.components.Canvas;
                return null;
            }
            if(name==='get_raycastTarget')return +!!u.ray;
            if(name==='set_raycastTarget')return target(n,a);
            if(name==='get_raycastPadding')return u.hitPadding?vec(u.hitPadding):M.q(0,0,0,0);
            if(name==='set_raycastPadding'){u.hitPadding=[a.x,a.y,a.z,a.w];return}
            if(name==='get_maskable')return +(u.maskable!==false);
            if(name==='set_maskable'){
                if((u.maskable!==false)!==!!a){
                    u.maskable=!!a;masks?.mark();
                    S.canvasUpdates?.dirty(x,'SetMaterialDirty');
                }
                return;
            }
        }
        if(type==='UI.AnimationTriggers'||type==='UI.SpriteState'){
            if(name==='.ctor')return triggers();
            if(name==='Equals')return +(!!a&&swapKeys.slice(1).every(k=>x[k]===a[k]));
            const k=name.slice(4);
            if(name.startsWith('get_'))return x[k]??null;
            x[k]=a;return;
        }
        if(type==='UI.ColorBlock'){
            if(name==='get_defaultColorBlock')return colorBlock(null);
            const key=name.slice(4);
            if(name.startsWith('get_'))return copy(x[key]);
            x[key]=copy(a);return;
        }
        if(type==='UI.Selectable'&&name==='Awake')return awakeControl(c);
        if(name==='get_targetGraphic'||name==='get_image')return S.component(at(c.target),name==='get_image'?'UI.Image':'UI.Graphic');
        if(name==='set_targetGraphic'||name==='set_image'){
            c.target=a?.$node?.id||0;transition(c);return;
        }
        if(name==='get_animator')return n.components.Animator||null;
        if(name==='get_transition')return mode(c);
        if(name==='set_transition'){
            if(a!==mode(c)){c.config.transition=a;transition(c,false,true)}
            return;
        }
        if(name==='get_animationTriggers')return c.animationTriggers||(c.animationTriggers=triggers(c.config.triggers));
        if(name==='set_animationTriggers'){c.animationTriggers=a;transition(c,false,true);return}
        if(name==='get_spriteState')return spriteState(c);
        if(name==='set_spriteState'){
            c.config.swaps=swapKeys.map(k=>a[k]?.index??-1);
            transition(c,false,true);return;
        }
        if(name==='get_colors')return colorBlock(c);
        if(name==='set_colors'){
            c.config.fade=a.fadeDuration;c.config.multiplier=a.colorMultiplier;
            c.config.unscaled=tints.map(key=>M.ar(a[key]));
            c.config.colors=c.config.unscaled.map(t=>t.map(v=>v*a.colorMultiplier));
            transition(c,false,true);return;
        }
        if(type==='EventSystems.IScrollHandler'&&name==='OnScroll'){
            if(!x)throw S.exception('Scroll handler is null','System.NullReferenceException');
            if(n.scroll===x&&scrolling?.ready(x))scrolling.wheel(x,a.scrollDelta);
            return;
        }
        if(type==='UI.Selectable'&&name.startsWith('On')){
            if(!c)return;
            if(name==='OnTransformParentChanged'||name==='OnCanvasGroupChanged'){
                navigation?.check();text?.check();
                return transition(c);
            }
            if(name==='OnEnable'||name==='OnDisable'){
                c.$enabled=name==='OnEnable';
                return transition(c,true,true);
            }
            if(name==='OnMove')return navigation?.call(type,name,x,args);
            if(name==='OnSelect'||name==='OnDeselect')c.selectionEvent=name==='OnSelect';
            if(name==='OnPointerEnter'||name==='OnPointerExit')c.pointerOver=name==='OnPointerEnter';
            if((name==='OnPointerDown'||name==='OnPointerUp')&&!a?.button){
                c.pointerDown=name==='OnPointerDown';
                if(a)xr?.press(c,a,c.pointerDown);
                if(c.pointerDown&&c.nav?.mode&&usable(c))navigation?.select(c,a,false);
            }
            transition(c);return;
        }
        if(type==='UI.Button'&&(name==='OnPointerClick'||name==='OnSubmit')){
            if(!c||!usable(c)||name==='OnPointerClick'&&a?.button)return;
            S.signal(c,'onClick');
            if(name==='OnSubmit'&&!n.dead&&usable(c)){
                c.submitUntil=S.time.unscaledTime+Math.max(1e-6,c.config.fade??.1);
                transition(c,false,true);
            }
            return;
        }
        if(type==='UI.Image'&&name.endsWith('prite')){
            const key=name.slice(4);
            if(name.startsWith('get_'))return S.visual.sprites[u[key]??u.sprite]||null;
            u[key]=a?a.index:key==='sprite'?-1:null;
            image(n);return;
        }
        if(type==='UI.ScrollRect')return scrolling.call(x,name,a);
        if(type==='UI.RectMask2D'||type==='UI.Mask')return clipping.api(type,name,x,args);
        if(type==='RectTransform'){
            const r=n.rect;
            if(name==='get_rect')return {x:r[0],y:r[1],width:r[2],height:r[3]};
            if(name==='get_pivot')return copy(u.pivot);
            if(name==='get_anchoredPosition')return v2(n.p.x-u.offset.x,n.p.y-u.offset.y);
            if(name==='get_sizeDelta')return copy(u.size);
            if(name==='set_anchoredPosition'){n.p.x=u.offset.x+a.x;n.p.y=u.offset.y+a.y;return}
            if(name==='set_sizeDelta'){
                resize(n,'x',r[2]+a.x-u.size.x);resize(n,'y',r[3]+a.y-u.size.y);
                u.size=copy(a);return;
            }
        }
        if(type==='CanvasGroup'){
            const key={alpha:'alpha',blocksRaycasts:'blocks',interactable:'interact',ignoreParentGroups:'ignore'}[name.slice(4)];
            if(name.startsWith('get_'))return +u.group[key];
            u.group[key]=key==='alpha'?clamp(a):!!a;return;
        }
        if(name==='get_rectTransform')return S.component(n,'Transform');
        if(navigation&&(name==='Select'||name==='ActivateInputField')){
            navigation.select(c);
            if(name==='ActivateInputField'&&c?.edit?.shouldActivateOnSelect===false)text.open(c);
            return;
        }
        if(c&&c.edit&&(type===c.$type||name==='Select'))return text.call(c,name,a);
        if(name==='Select'){if(text&&c)text.blurExcept(c);return}
        if(name==='get_fillAmount')return u.fill;
        if(name==='set_fillAmount'){u.fill=clamp(a);return}
        if(name==='get_onClick'||name==='get_onValueChanged')return {signals:c.events,key:name.slice(4)};
        if(name==='get_interactable')return +c.interactable;
        if(name==='set_interactable'){
            c.interactable=!!a;if(navigation)navigation.check();if(text)text.check();transition(c);return;
        }
        if(name==='IsInteractable')return +usable(c);
        if(c&&slider(c)){
            if(name.startsWith('FindSelectableOn')||name==='OnMove')return navigation.call(type,name,x,args);
            if(name==='OnInitializePotentialDrag'||name==='OnBeginDrag'||name==='OnDrag'||
                name==='OnPointerDown'||name==='OnPointerUp')return rangeEvent(c,name,x,a);
            if(name==='get_numberOfSteps')return c.config.steps||0;
            if(name==='set_numberOfSteps'){c.config.steps=a;set(c,c.rawValue??c.value);update(c);return}
            if(name==='SetDirection'){
                const old=c.direction;c.direction=a;
                if(args[1]){
                    const rt=n.components.Transform;
                    if((old^a)&2)S.canvasSpace.call('RectTransformUtility','FlipLayoutAxes',null,[rt,true,true]);
                    if((old^a)&1)S.canvasSpace.call('RectTransformUtility','FlipLayoutOnAxis',null,[rt,a>>1,true,true]);
                }
                update(c);return;
            }
            if(name.endsWith('_handleRect')||name.endsWith('_fillRect')){
                const key=name.endsWith('_fillRect')?'fill':'handle';
                if(name.startsWith('get_'))return S.component(at(c[key]),'RectTransform');
                c[key]=a?.$node?.id||0;
                c.track=at(c.handle)?.parent||at(c.fill)?.parent||n.id;
                update(c);return;
            }
        }
        if(name==='get_isOn'||name==='get_value')return c.value;
        if(name==='get_normalizedValue')return normalized(c);
        if(name==='set_normalizedValue')return set(c,c.min+a*(c.max-c.min));
        if(name==='set_isOn'||name==='set_value')return set(c,a);
        if(name==='SetValueWithoutNotify'||name==='SetIsOnWithoutNotify')return set(c,a,false);
        if(name==='Show')return show(c);
        if(name==='Hide')return hide();
        if(name==='RefreshShownValue')return update(c);
        const field={minValue:'min',maxValue:'max',wholeNumbers:'whole',size:'size',direction:'direction'}[name.slice(4)];
        if(field){
            if(name.startsWith('get_'))return +c[field];
            c[field]=field==='size'?clamp(a):a;
            if(field!=='size'&&field!=='direction')set(c,c.value);
            update(c);return;
        }
        throw Error('Unsupported Canvas API '+type+'.'+name);
    }
    return {xr,execute,trackedPanel,awakeControl,cancel,outline,triangle,panelPress,text,contact,attach,attachControl,controlType,createControl,hydrate,snapshot,tick,refresh,visibility,pictures,masks,clipping,transition,target,call,dispose,slots,hit,trackedResults,navigation,raycasters,reset:()=>{touchQueue.length=0;touchPositions.clear();slots.forEach(cancel);S.panelSpace?.reset();if(text)text.reset();S.softInput?.reset()},close:()=>{if(text)text.reset(true);S.softInput?.reset()},ray:data=>{lastRay=data}};
}
