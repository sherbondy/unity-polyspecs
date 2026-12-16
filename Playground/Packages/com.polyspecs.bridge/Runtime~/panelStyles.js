// Runtime USS. A scope adds its sheets to the parent cascade. Script
// assignments live on the style object, above the computed declarations.
// UXML inline properties stay on the measured element and block a rule.
function polyPanelStyles(M,S,dirty,enabled,transitions){
    const inherited=['color','unityTextAlign','fontSize','unityFontStyleAndWeight'];
    const slots=S.ui.slots;
    const sheetType='UIElements.VisualElementStyleSheetSet';
    const resolve=value=>value?.$asset===true?value:S.decode(value);
    const fail=msg=>{throw S.exception('Style sheets: '+msg)};
    function init(e,raw){
        e.skin=Object.create(null);
        e.style=Object.create(e.skin);
        e.styleSet={$type:sheetType,$struct:true,element:e};
        e.sheets=(raw.sheets||[]).map(resolve).filter(Boolean);
        if(!raw.classes){
            if(['Label','Button','TextElement'].includes(e.kind))e.classes.add('unity-text-element');
            if(e.kind==='Label')e.classes.add('unity-label');
            if(e.kind==='Button')e.classes.add('unity-button');
        }
    }
    function call(name,x,args){
        const [a,b]=args;
        if(name==='get_styleSheets')return x.styleSet;
        if(name.startsWith('op_'))return +((a.element===b.element)===(name==='op_Equality'));
        const e=x.element,items=e.sheets;
        const sheet=name==='Insert'?b:a;
        const i=items.indexOf(sheet);
        switch(name){
            case 'get_count':return items.length;
            case 'get_Item':return S.at(items,a);
            case 'Equals':return +(e===a?.element);
            case 'Contains':return +(i>=0);
            case 'Add':case 'Insert':
                if(!sheet?.rules)fail('Assign a bundled StyleSheet');
                if(i>=0)return;
                if(name==='Insert'&&(a<0||a>items.length))fail('Invalid insertion index');
                items.splice(name==='Insert'?a:items.length,0,sheet);
                dirty(e);return;
            case 'Remove':
                if(i<0)return 0;
                items.splice(i,1);
                dirty(e);return 1;
            case 'Clear':items.length=0;dirty(e);return;
        }
        fail(name);
    }
    function pointers(panel){
        const states=panel.pointerStyles||(panel.pointerStyles=[]);
        const owner=(node)=>node?.element?.panel===panel?node.element:null;
        for(let i=0;i<slots.length;i++){
            const slot=slots[i],hover=owner(slot.hit?.n),active=owner(slot.capture?.$node);
            if(states[2*i]!==hover||states[2*i+1]!==active){
                states[2*i]=hover;states[2*i+1]=active;panel.dirty=true;
            }
        }
        if(panel.focus?.focusedElement!==panel.styleFocus){
            panel.styleFocus=panel.focus?.focusedElement;panel.dirty=true;
        }
    }
    function hasState(e,key,scope){
        switch(key){
            case ':root':return e===scope;
            case ':enabled':return enabled(e);
            case ':disabled':return !enabled(e);
            case ':focus':return e.panel.focus?.focusedElement===e;
            case ':checked':return !!(e.row?.selected||e.kind==='Toggle'&&e.value);
            case ':inactive':return !hasState(e,':active',scope);
            case ':hover':case ':active':{
                const states=e.panel.pointerStyles||[];
                for(let i=key===':hover'?0:1;i<states.length;i+=2)
                    for(let p=states[i];p;p=p.parent)if(p===e)return true;
                return false;
            }
        }
        return false;
    }
    function test(e,parts,scope){
        for(let i=1;i<parts.length;i++){
            const part=parts[i];
            switch(part[0]){
                case '#':if(e.name!==part.slice(1))return false;break;
                case '.':if(!e.classes.has(part.slice(1)))return false;break;
                case ':':if(!hasState(e,part,scope))return false;break;
                default:if(e.kind!==part&&e.$type?.split('.').pop()!==part)return false;
            }
        }
        return true;
    }
    function matches(e,parts,scope){
        let index=parts.length-1;
        if(!test(e,parts[index],scope))return false;
        if(!index)return true;
        // A descendant can have several matching ancestors. Keep viable
        // paths until the child combinators resolve them without backtracking.
        let candidates=[e];
        while(index>0){
            const direct=parts[index][0]===1;
            const next=parts[--index],seen=new Set();
            const current=[];
            for(const child of candidates){
                for(let p=child.parent;p;p=p.parent){
                    if(seen.has(p))break;
                    seen.add(p);
                    if(test(p,next,scope)){
                        if(!index)return true;
                        current.push(p);
                    }
                    if(direct)break;
                }
            }
            if(!current.length)return false;
            candidates=current;
        }
        return true;
    }
    function value(k,v){
        if(k==='color'||k.endsWith('Color'))return M.color(...v);
        if(k==='scale')return M.vec(v);
        return v;
    }
    function apply(e){
        const skin=e.skin;
        for(const k in skin)delete skin[k];
        const inline=e.raw.inline;
        const locked=k=>inline&&(inline.includes(k)||k.startsWith('margin')&&inline.includes('margin')||
            k.startsWith('padding')&&inline.includes('padding')||k.startsWith('flex')&&inline.includes('flex'));
        const parent=e.parent;
        if(parent)for(const k of inherited)if(parent.style[k]!=null&&!locked(k))skin[k]=parent.style[k];
        const cascade=e.cascade=e.sheets.length?(parent?.cascade||[]).concat(e):parent?.cascade||[];
        if(!cascade.length)return;
        const scores=Object.create(null);
        const seen=new Set();
        let count=0;
        function include(sheet,scope){
            if(seen.has(sheet)||++count>256)fail('Invalid or excessive sheet imports');
            seen.add(sheet);
            if(sheet.imports)for(const asset of sheet.imports)include(resolve(asset),scope);
            for(const rule of sheet.rules){
                if(!matches(e,rule.parts,scope))continue;
                const props=sheet.declarations[rule.index];
                for(const k in props){
                    if(scores[k]>rule.specificity||locked(k))continue;
                    skin[k]=value(k,props[k]);
                    scores[k]=rule.specificity;
                }
            }
            seen.delete(sheet);
        }
        for(const scope of cascade)for(const sheet of scope.sheets)include(sheet,scope);
    }
    function tree(e){
        const before=e.appliedFrame==null?null:{...e.skin};
        apply(e);
        transitions.cascade(e,before);
        for(const child of e.children)tree(child);
    }
    return {init,call,pointers,tree};
}
