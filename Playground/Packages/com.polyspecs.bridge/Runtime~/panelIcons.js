// Button keeps its public caption separately from TextElement.value. An
// icon turns that caption into a real child. Keep both generated children
// stable on updates so UQuery, event handlers and inline styles survive.
function polyPanelIcons(M,S,api,element,insert,remove,dirty,background,writeText){
    const withIcon='unity-button--with-icon',only=withIcon+'-only',mark='unity-button__image';
    const selected=b=>b?.texture||b?.sprite||b?.renderTexture||b?.vectorImage||null;
    function restore(e){
        if(!e.classes.has(withIcon)&&!e.raw.buttonIcon)return;
        const i=e.children.findIndex(c=>c.kind==='Image'&&c.classes.has(mark));
        if(i<0||e.children[i+1]?.kind!=='TextElement')return;
        e.iconPart=e.children[i];
        e.titlePart=e.children[i+1];
        e.caption=e.text;e.text=e.raw.displayText??'';
        if(e.raw.buttonIcon)e.inlineIcon=background(S.decode(e.raw.buttonIcon));
        if(e.raw.buttonGradient)e.inlineIcon={...background(null),gradient:S.toolkit.surfaces.gradient(e.raw.buttonGradient)};
    }
    function iconOnly(e,active){
        if(e.classes.has(only)===active)return;
        if(active)e.classes.add(only);else e.classes.delete(only);
        dirty(e);
    }
    function caption(e,value){
        e.caption=value;
        iconOnly(e,!!e.inlineIcon&&!value);
        if(e.titlePart){
            writeText(e,'',true);
            writeText(e.titlePart,value,true);
        }else writeText(e,value,true);
    }
    function image(e,asset,gradient){
        if(!asset&&!gradient){
            if(e.iconPart){
                remove(e.iconPart);
                e.iconPart=null;
                e.classes.delete(withIcon);
                e.classes.delete(only);
                dirty(e);
            }
            if(e.titlePart){
                const prior=e.titlePart.text;
                remove(e.titlePart);
                e.titlePart=null;
                caption(e,prior);
            }
            return;
        }
        if(!e.iconPart){
            const picture=e.iconPart=element({type:api+'Image'});
            picture.classes.add(mark);
            insert(e,picture,e.children.length);
            e.classes.add(withIcon);
        }
        if(!e.titlePart){
            const label=e.titlePart=element({type:api+'TextElement'});
            label.text=e.caption??e.text;
            e.caption=label.text;
            writeText(e,'',true);
            insert(e,label,e.children.length);
        }
        e.iconPart.image=asset;
        if(!asset)e.iconPart.uv=null;
        dirty(e.iconPart);
        iconOnly(e,!e.caption);
    }
    function style(e,asset){
        e.sheetIcon=asset;
        if(e.inlineIcon||!asset&&!e.iconPart)return;
        if(asset&&e.iconPart&&(e.iconPart.image===undefined?e.iconPart.initialImage:e.iconPart.image)===asset)return;
        image(e,asset,false);
        if(asset)S.panelData?.changed(e,'iconImage');
    }
    function set(e,value){
        const asset=selected(value),gradient=value?.gradient?.stops?.length;
        if(!gradient&&asset===selected(e.inlineIcon)&&(!e.inlineIcon||asset))return;
        e.inlineIcon=asset||gradient?M.copy(value):null;
        if(e.inlineIcon)image(e,asset,gradient);
        else style(e,e.sheetIcon||null);
        S.panelData?.changed(e,'iconImage');
    }
    const get=e=>e.inlineIcon?M.copy(e.inlineIcon):background(null);
    return {restore,caption,get,set,style};
}
