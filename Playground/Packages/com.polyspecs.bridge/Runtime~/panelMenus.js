// Internal panel state consumed by the installed UI Toolkit menu classes.
// Item order, callbacks, status, selection and dismissal run as managed code.
function polyPanelMenus(M,S,{input,styles,read,dirty,enabled,publicPanel}){
    const {v2}=M;
    const fontId=font=>font?S.entityId(font):S.zero('EntityId');
    function states(e){
        return +styles.hasState(e,':active') | (+styles.hasState(e,':hover')<<1) |
            (+styles.hasState(e,':checked')<<3) | (+!enabled(e)<<5) |
            (+styles.hasState(e,':focus')<<6) | (+!!e.rootPseudo<<7);
    }
    function setStates(e,mask){
        const bits=states(e)^mask;
        if(!bits)return;
        if(bits&1)e.activeState=!!(mask&1);
        if(bits&2)e.hoverState=!!(mask&2);
        if(bits&8)e.checkedState=!!(mask&8);
        if(bits&64)e.focusState=!!(mask&64);
        if(bits&128)e.rootPseudo=!!(mask&128);
        dirty(e);
    }
    function root(e){
        if(!e)return null;
        while(e.parent)e=e.parent;
        return e;
    }
    function owner(e){
        for(let p=e;p;p=p.parent){
            const d=p.panel?.document;
            if(d&&d.panel?.root===p)return d;
        }
        return e?.panel?.document||null;
    }
    const factories=new Map();
    function fresh(kind){
        const evt=input.pooled(kind.slice('UIElements.'.length),null,[]);
        evt.mousePosition=v2();evt.localMousePosition=v2();evt.mouseDelta=v2();
        evt.clickCount=evt.pressedButtons=evt.button=0;
        return evt;
    }
    function call(name,target,args,kind){
        const e=S.get(target),a=S.get(args[0]);
        switch(name){
            case 'SetCreateFunction':factories.set(kind,a);return;
            case 'GetPooled':{
                const f=factories.get(kind);
                const ev=f?S.broadcast(f,[]):fresh(kind);
                if(a)ev.triggerEventId=a.eventId;
                return ev;
            }
            case '.ctor':Object.assign(e,fresh(kind));return;
            case 'PostDispatch':
                if(e.sourcePointerEvent){
                    const p=e.sourcePointerEvent;
                    if(e.stopped)p.stopped=true;
                    if(e.immediate)p.immediate=true;
                    if(e.processedByFocusController)p.processedByFocusController=true;
                }
                e.processed=true;return;
            case 'Acquire':e.retained=(e.retained||0)+1;return;
            case 'set_elementTarget':e.target=a;return;
            case 'set_modifiers':case 'set_mouseDelta':case 'set_button':case 'set_clickCount':case 'set_localMousePosition':
                e[name.slice(4)]=M.copy(a);return;
            case 'set_mousePosition':e.mousePosition=e.originalMousePosition=M.copy(a);return;
            case 'get_elementPanel':return publicPanel(e.panel)||null;
            case 'get_contextualMenuManager':return e.contextualMenuManager||null;
            case 'get_isOSXContextualMenuPlatform':return false;
            case 'get_isPointerDown':case 'get_isPointerUp':
                return +(e.button>=0&&!!(e.pressedButtons&(1<<e.button))===(name==='get_isPointerDown'));
            case 'ReleaseAllButtons':input.releaseButtons(a);return;
            case 'get_elementTarget':return e.target||null;
            case 'GetRoot':return publicPanel(e.panel)?.root||root(e);
            case 'FindRootPanelComponent':return owner(a);
            case 'get_panelSettings':return e.settings||null;
            case 'PreventCompatibilityMouseEvents':return input.preventMouse(a,args[1]);
            case 'get_pseudoStates':return states(e);
            case 'set_pseudoStates':return setStates(e,a);
            case 'get_layoutSize':{
                if(!e.local)return v2(NaN,NaN);
                const r=e.local;
                return v2(r.width,r.height);
            }
            case 'get_isVerticalScrollDisplayed':{
                const bar=e.scrolling?.bars[1];
                return +(!!bar&&!bar.raw.display&&bar.bounds.height>0);
            }
            case 'get_computedStyle':return S.ref([e],0);
            case 'get_width':{
                const w=read(e,'width');
                return typeof w==='number'?{value:w,unit:0}:w??{value:0,unit:2};
            }
            case 'get_fontSize':return read(e,'fontSize');
            case 'get_unityFont':return fontId(read(e,'unityFont'));
            case 'get_unityFontDefinition':{
                const value=read(e,'unityFontDefinition');
                return fontId(value?.font||value?.fontAsset||null);
            }
            case 'From':{
                const f=S.resources.call('EntityIdToObject',a);
                return {$type:'UIElements.FontDefinition',$struct:true,
                    font:f?.$type==='Font'?f:null,fontAsset:f?.$type==='TextCore.Text.FontAsset'?f:null};
            }
            case 'OnDropdownMenuOpened':case 'OnDropdownMenuClosed':
                // A standalone host has no Unity screen reader service.
                // Deliver only to a host that has opted into the event.
                return S.adapter.accessibilityMenu?.(a,name==='OnDropdownMenuOpened');
        }
        throw Error('Unknown panel menu operation '+name);
    }
    // Built-in menu USS classes are created dynamically by Unity. They
    // have no baked UXML rect. Captured panel styles override these base
    // rules. Author sheets and inline values still win the cascade.
    const row='unity-base-dropdown',part=row+'__';
    const base={
        [row]:{position:1},
        [part+'container-outer']:{position:1,backgroundColor:[.115,.12,.14,1],paddingLeft:2,paddingRight:2,
            paddingTop:2,paddingBottom:2,borderTopLeftRadius:4,borderTopRightRadius:4,borderBottomLeftRadius:4,borderBottomRightRadius:4},
        [part+'container-inner']:{flexGrow:1,flexShrink:1},
        [part+'item']:{flexShrink:0,minHeight:26,paddingTop:3,paddingBottom:3,
            ':hover':{backgroundColor:[.12,.34,.58,1]},':active':{backgroundColor:[.1,.29,.45,1]},':disabled':{opacity:.55}},
        [part+'item-content']:{flexDirection:2,alignItems:2,flexGrow:1},
        [part+'label']:{flexGrow:1,unityTextAlign:3,marginRight:12,color:[.94,.95,.97,1]},
        [part+'checkmark']:{width:12,height:12,marginLeft:6,marginRight:6},
        [part+'separator']:{height:1,marginTop:4,marginBottom:4,marginLeft:4,marginRight:4,backgroundColor:[.28,.29,.31,1]}
    };
    function theme(e,apply){
        const captured=e.panel?.defaults?.$menu;
        for(const name of e.classes){
            if(!Object.prototype.hasOwnProperty.call(base,name))continue;
            const item=name===part+'item'?e:e.parent?.parent;
            apply(base[name]);
            const theme=captured?.[name];
            if(theme){
                apply(theme);
                if(item)for(const state of [':hover',':active',':checked',':disabled'])
                    if(theme[state]&&styles.observed(item,state))apply(theme[state]);
            }
            if(name===part+'checkmark'&&item&&styles.observed(item,':checked')){
                // Retain a visible check even when a host has no editor
                // icon texture. A USS background can supply the icon.
                apply(theme?.[':checked']?.backgroundColor?theme[':checked']:{backgroundColor:[.7,.87,1,1],borderTopLeftRadius:6,borderTopRightRadius:6,
                    borderBottomLeftRadius:6,borderBottomRightRadius:6});
            }
        }
    }
    call.theme=theme;
    return call;
}
