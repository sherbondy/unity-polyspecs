// Runtime USS. A scope adds its sheets to the parent cascade. Script
// assignments live on the style object, above the computed declarations.
// UXML inline properties stay on the measured element and block a rule.
function polyPanelStyles(M,S,dirty,enabled,transitions,emit,shadowValue){
    const inherited=['color','unityTextAlign','fontSize','unityFontStyleAndWeight','whiteSpace','unityTextOutlineColor','unityTextOutlineWidth','textShadow','cursor','unityFont','unityFontDefinition','unityTextGenerator','unityEditorTextRenderingMode','letterSpacing','wordSpacing','unityParagraphSpacing'];
    const slots=S.ui.slots;
    const sheetType='UIElements.VisualElementStyleSheetSet';
    const resolve=value=>value?.$asset===true?value:S.decode(value);
    const fail=msg=>{throw S.exception('Style sheets: '+msg)};
    function init(e,raw){
        e.skin=Object.create(null);
        e.style=Object.create(e.skin);
        e.customStyle={$type:'UIElements.ICustomStyle',element:e};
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
        if(name==='Add'||name==='Insert'||name==='Remove'||name==='Clear')e.selectorCache=null;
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
            // Explicit pseudo-state writes persist until an actual press or
            // release on this control. A held pointer is not a new press.
            const previous=states[2*i+1];
            if(previous!==active){
                if(previous)previous.activeState=undefined;
                if(active)active.activeState=undefined;
            }
            if(states[2*i]!==hover||previous!==active){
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
            case ':focus':return e.focusState??(e.panel?.focus?.focusedElement===e);
            case ':checked':return e.checkedState??!!(e.row?.selected||e.kind==='Toggle'&&e.value);
            case ':inactive':return !hasState(e,':active',scope);
            case ':hover':case ':active':{
                if(key===':active'&&e.activeState!==undefined)return e.activeState;
                if(key===':hover'&&e.hoverState!==undefined)return e.hoverState;
                const states=e.panel?.pointerStyles||[];
                for(let i=key===':hover'?0:1;i<states.length;i+=2)
                    for(let p=states[i];p;p=p.parent)if(p===e)return true;
                return false;
            }
        }
        return false;
    }
    // A hover or press can change an ancestor without affecting any
    // declaration on that branch. Record pseudo states actually consulted
    // by the matched compounds, including unsuccessful tests and imports.
    // Disabled state is inherited, so it always invalidates descendants.
    const states={':focus':2,':checked':4,':hover':8,':active':16,':inactive':16};
    function observed(e,key,scope){
        if(e.selectorCache)e.selectorCache.watch|=states[key]||0;
        return hasState(e,key,scope);
    }
    function test(e,parts,scope){
        let conditional=false;
        for(let i=1;i<parts.length;i++){
            const part=parts[i];
            switch(part[0]){
                case '#':if(e.name!==part.slice(1))return false;break;
                case '.':if(!e.classes.has(part.slice(1)))return false;break;
                case ':':conditional=true;break;
                default:if(e.kind!==part&&e.$type?.split('.').pop()!==part)return false;
            }
        }
        if(conditional)for(let i=1;i<parts.length;i++){
            const part=parts[i];
            if(part[0]===':'&&!observed(e,part,scope))return false;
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
        if(k==='cursor'&&typeof v==='string')return {shape:v};
        if(k==='color'||k.endsWith('Color'))return M.color(...v);
        if(k==='textShadow')return shadowValue(v);
        if(k==='scale')return M.vec(v);
        if(k==='boxShadow')return S.toolkit.surfaces?.shadow(v);
        if(k==='backgroundImage'&&!v.$type){
            const g=v.gradient&&S.toolkit.surfaces.gradient(v.gradient);
            return {$type:'UIElements.Background',$struct:true,gradient:g};
        }
        if(k==='unityFont'&&v?.$font!==undefined)return resolve(v);
        if(k==='unityFontDefinition'&&!v?.$type){
            // A theme can clear the inherited font without any authored
            // fonts or surface API calls to link the surface module.
            if(v==null&&!S.toolkit.surfaces)return {$type:'UIElements.FontDefinition',$struct:true,font:null,fontAsset:null};
            return S.toolkit.surfaces.font(resolve(v));
        }
        return v;
    }
    // Custom declarations are kept in Unity's token units. A var() holds
    // the name and an optional fallback token list. Resolve against the
    // current element, including variables from ancestors and @imports.
    // An element's ICustomStyle exposes only declarations matching it.
    function resolver(environment){
        const pending=new Set(),memo=new Map();
        function variable(name){
            if(pending.has(name)||pending.size>=128)return null;
            if(memo.has(name))return memo.get(name);
            const tokens=environment?.[name];
            if(!tokens)return null;
            pending.add(name);
            const result=read(tokens);
            pending.delete(name);
            memo.set(name,result);
            return result;
        }
        function read(tokens){
            let out;
            for(let i=0;i<tokens.length;i++){
                const token=tokens[i];
                if(token[0]===10&&Array.isArray(token[2])){
                    const list=read(token[2]);
                    if(!list)return null;
                    if(out||list!==token[2]){
                        if(!out)out=tokens.slice(0,i);
                        out.push([10,token[1],list]);
                    }
                }else if(token[0]===8){
                    const list=variable(token[1])||(token[2]&&read(token[2]));
                    if(!list)return null;
                    if(!out)out=tokens.slice(0,i);
                    if(out.length+list.length>100)return null;
                    for(const row of list)out.push(row);
                }else if(out)out.push(token);
                if(out&&out.length>100)return null;
            }
            return out||tokens;
        }
        return {variable,read};
    }
    function scalar(token){
        const [type,n,u]=token;
        if(type===2)return n;
        if(type!==3)return;
        switch(u){
            case 0:case 1:case 5:return n;
            case 2:return {value:n,unit:1};
            case 6:return n*.9;
            case 7:return n*180/Math.PI;
            case 8:return n*360;
        }
    }
    function transition(key,tokens,curves){
        const names=[],durations=[],delays=[],easing=[];
        let name=null,curve=null,duration=null,delay=null,length=0;
        for(let i=0;i<=tokens.length;i++){
            const row=tokens[i];
            if(row&&row[0]!==11){
                if(++length>4)return;
                const [type,item,unit]=row;
                if(type===3&&(unit===3||unit===4)){
                    const time={time:item,unit:unit-3};
                    if(!duration)duration=time;
                    else if(!delay)delay=time;
                    else return;
                }else if(type===7||type===1){
                    const timing=curves[item.toLowerCase().replace(/-/g,'')];
                    if(timing&&typeof timing==='string'){
                        if(curve)return;
                        curve=timing;
                    }else if(!name)name=item;
                    else return;
                }else return;
                continue;
            }
            if(!length||key!=='transition'&&length!==1||
                key==='transitionProperty'&&!name||key==='transitionTimingFunction'&&!curve||
                (key==='transitionDuration'||key==='transitionDelay')&&!duration)return;
            names.push(name||'all');
            durations.push(duration||{time:0,unit:0});
            delays.push((key==='transitionDelay'?duration:delay)||{time:0,unit:0});
            easing.push(curve||'Ease');
            name=curve=duration=delay=null;
            length=0;
        }
        const all={transitionProperty:names,transitionDuration:durations,transitionDelay:delays,transitionTimingFunction:easing};
        return key==='transition'?all:{[key]:all[key]};
    }
    function length(token){
        const [t,n]=token;
        if(t===1&&(n==='auto'||n==='none'))return {value:0,unit:n==='auto'?2:3};
        return scalar(token);
    }
    function flex(list){
        if(list.length===1&&list[0][0]===1){
            const n=list[0][1];
            if(n==='none'||n==='auto'||n==='initial')
                return {flexGrow:+(n==='auto'),flexShrink:+(n!=='none'),flexBasis:{value:0,unit:2}};
            return;
        }
        let grow,shrink,basis;
        for(const t of list){
            if(t[0]===2&&shrink===undefined){
                if(t[1]<0)return;
                if(grow===undefined)grow=t[1];else shrink=t[1];
            }else{
                if(basis!==undefined)return;
                basis=length(t);
                if(basis==null||basis.unit===3)return;
            }
        }
        return {flexGrow:grow??0,flexShrink:shrink??1,flexBasis:basis??{unit:1,value:0}};
    }
    function imageValue(row,panel){
        return resolve(row[2]&&panel?.density>1?row[2]:row[1]);
    }
    function computed(item,context,panel){
        if(!Array.isArray(item))return item;
        const [key,values,options]=item;
        const list=context.read(values);
        if(!list?.length)return;
        if(key.startsWith('transition'))return transition(key,list,options);
        if(key.startsWith('animation')||key==='unityAnimationClip')return S.toolkit.clips.sheet(key,list);
        if(key==='flex')return flex(list);
        if(key==='unityCurvature'&&S.toolkit.curves)return S.toolkit.curves.parse(list);
        if((key==='filter'||key==='backdropFilter')&&S.toolkit.filters)
            return S.toolkit.filters.parse(key,list);
        if(S.toolkit.backgrounds&&(key==='backgroundPosition'||key==='unitySliceType'||S.toolkit.backgrounds.type[key]))
            return S.toolkit.backgrounds.parse(key,list);
        if(key.startsWith('grid'))return S.toolkit.grid.parse(key,list);
        if(key==='boxShadow')return S.toolkit.surfaces.parseShadow(list,scalar);
        if(key==='zIndex'&&list.length===1){
            const z=list[0];
            if(z[0]===2&&Number.isInteger(z[1]))return {zIndex:z[1]};
            if(z[1]==='auto'||z[1]==='initial')return {zIndex:{keyword:2}};
            return;
        }
        if((key==='unityFontDefinition'||key==='unityFont')&&list.length===1){
            const row=list[0];
            if(row[0]!==6&&!['none','initial','unset'].includes(row[1]))return;
            const a=row[0]===6?imageValue(row,panel):null;
            if(key==='unityFont')return {unityFont:a};
            return {unityFontDefinition:a?.$type==='TextCore.Text.FontAsset'?
                S.toolkit.surfaces.font(null,a):S.toolkit.surfaces.font(a)};
        }
        if(key==='unityMaterial'&&list.length===1){
            const row=list[0];
            if(row[0]!==6&&!['none','initial','unset'].includes(row[1]))return;
            const source=row[0]===6?imageValue(row,panel):null;
            if(source&&source.$type!=='Material')return;
            return {unityMaterial:S.toolkit.surfaces.material(source)};
        }
        if(key==='backgroundImage'&&list.length===1){
            if(list[0][0]===10)return S.toolkit.surfaces.parse(list[0],scalar);
            const image={$type:'UIElements.Background',$struct:true};
            const row=list[0];
            if(row[0]===6){
                const a=imageValue(row,panel);
                if(!a)return;
                image[a.$type==='Sprite'?'sprite':a.$type==='UIElements.VectorImage'?'vectorImage':
                    a.$type==='RenderTexture'?'renderTexture':'texture']=a;
            }else if(row[0]!==1||!['initial','none'].includes(row[1]))return;
            return {backgroundImage:image};
        }
        if(key==='cursor'){
            const row=list[0];
            if(row[0]===7&&list.length===1)return {cursor:{shape:row[1]}};
            if(row[0]!==6||list.length!==3||!list.slice(1).every(t=>Number.isFinite(scalar(t))))return;
            return {cursor:{texture:imageValue(row,panel),hotspot:M.v2(scalar(list[1]),scalar(list[2]))}};
        }
        const [type,v,extra]=list[0];
        if(key==='borderWidth'||key==='borderColor'||key==='borderRadius'){
            if(list.length>4)return;
            const fields=key==='borderRadius'?['TopLeft','TopRight','BottomRight','BottomLeft']:['Top','Right','Bottom','Left'];
            const a=key==='borderColor'?list.map(([tag,value,rgba])=>tag===4?value:tag===7?rgba:null):list.map(scalar);
            if(a.some(v=>v==null||key==='borderWidth'&&!Number.isFinite(v)))return;
            const result={};
            for(let j=0;j<4;j++)result['border'+fields[j]+key.slice(6)]=a[j]??(j===3?a[1]:null)??a[0];
            return result;
        }
        if(key==='textShadow'||key==='unityTextOutline'){
            // USS accepts the color at either end of a shadow or outline.
            // Resolve the entire value at once after var() substitution.
            const outline=key==='unityTextOutline';
            const rgba=t=>t[0]===4?t[1]:t[0]===7?t[2]:null;
            const left=rgba(list[0]),right=list.length>1&&rgba(list[list.length-1]);
            if(left&&right)return;
            const tint=left||right||[0,0,0,0];
            const sizes=list.slice(left?1:0,right?-1:undefined).map(scalar);
            if(!sizes.every(Number.isFinite))return;
            if(outline){
                if(sizes.length>1)return;
                return {unityTextOutlineWidth:sizes[0]??0,unityTextOutlineColor:tint};
            }
            if(sizes.length!==2&&(sizes.length!==3||!left&&!right))return;
            return {textShadow:{offset:sizes.slice(0,2),color:tint,blurRadius:sizes[2]??0}};
        }
        if(key==='gap'){
            if(!list.length||list.length>2)return;
            const [rowGap,columnGap=rowGap]=list.map(scalar);
            if(rowGap!==undefined&&columnGap!==undefined)return {rowGap,columnGap};
            return;
        }
        if(key==='margin'||key==='padding'){
            if(list.length>4)return;
            const a=list.map(scalar);
            if(a.includes(undefined))return;
            return {[key+'Top']:a[0],[key+'Right']:a[1]??a[0],[key+'Bottom']:a[2]??a[0],[key+'Left']:a[3]??a[1]??a[0]};
        }
        if(key==='transformOrigin'){
            if(list.length>3)return;
            const percent=value=>({value,unit:1});
            let x,y,z=0;
            const length=t=>{
                const w=t[1];
                if(w==='left'||w==='top')return percent(0);
                if(w==='right'||w==='bottom')return percent(100);
                if(w==='center')return percent(50);
                const a=scalar(t);
                return typeof a==='number'?{value:a,unit:0}:a;
            };
            const vertical=w=>w==='top'||w==='bottom',horizontal=w=>w==='left'||w==='right';
            const one=list[0],two=list[1];
            if(vertical(one[1])||two&&horizontal(two[1])){
                if(horizontal(one[1])||two&&vertical(two[1]))return;
                y=length(one);x=two?length(two):percent(50);
            }else{
                x=length(one);y=two?length(two):percent(50);
            }
            if(list[2])z=scalar(list[2]);
            if(x&&y&&Number.isFinite(z))return {transformOrigin:{x,y,z}};
            return;
        }
        if(key==='scale'||key==='translate'){
            const a=list.map(scalar);
            if(a.length>3||a.includes(undefined))return;
            if(key==='scale')return a.every(Number.isFinite)?{scale:[a[0],a[1]??a[0],a[2]??1]}:null;
            return {translate:{x:a[0],y:a[1]??0,z:a[2]??0}};
        }
        if(list.length!==1)return;
        if(options){
            const n=typeof v==='string'&&options[v.toLowerCase().replace(/-/g,'')];
            return Number.isInteger(n)?{[key]:n}:null;
        }
        if(key==='color'||key.endsWith('Color')){
            const rgba=type===4?v:type===7?extra:null;
            return rgba?{[key]:rgba}:null;
        }
        const n=/^(?:flexBasis|(?:min|max)(?:Width|Height)|width|height|left|top|right|bottom)$/.test(key)?
            length(list[0]):scalar(list[0]);
        if(n===undefined)return;
        if(typeof n!=='number'&&['flexGrow','flexShrink','fontSize','unityTextOutlineWidth','opacity','rotate'].includes(key))return;
        return {[key]:n};
    }
    function styleText(row){
        const [tag,v,u]=row;
        if(tag===3)return String(v)+(['','px','%','s','ms','deg','grad','rad','turn'][u]||'');
        if(tag===4)return 'RGBA('+v.map(n=>n.toFixed(3)).join(', ')+')';
        if(tag===6)return resolve(v)?.name||'';
        return String(v);
    }
    function custom(kind,name,x,args,generic,param,enumValues,set){
        const [a,b]=args;
        if(name==='get_customStyle')return x.customStyle;
        if(kind==='ICustomStyle'){
            const type=generic||a?.valueType;
            const row=x.element.properties?.[a?.name]?.[0],tag=row?.[0],item=row?.[1],unit=row?.[2];
            let result,empty=null;
            if(type==='System.String'){
                if(row)result=styleText(row);
            }else if(type==='System.Single'||type==='System.Int32'){
                empty=0;
                if(tag===2)result=type==='System.Single'?item:item|0;
            }else if(type==='System.Boolean'){
                empty=0;
                if(tag===1)result=+(item==='true');
            }else if(type==='Color'){
                empty=M.color(0,0,0,0);
                if(tag===4)result=M.color(...item);
                if(tag===7&&unit)result=M.color(...unit);
            }else if(type==='UIElements.Length'){
                const make=(value,unit)=>({$type:type,$struct:true,value,unit});
                empty=make(0,0);
                if(tag===3&&unit<=2||tag===2)result=make(item,+(unit===2));
            }else if(enumValues){
                const make=value=>({$style:true,$struct:true,$type:'UIElements.StyleEnum`1',value,keyword:0});
                empty=make(0);
                const n=typeof item==='string'&&enumValues[item.toLowerCase().replace(/-/g,'')];
                if(Number.isInteger(n))result=make(n);
            }else if(tag===6){
                const image=imageValue(row,x.element.panel);
                if(image&&(S.matches(image,type)||image.$type===type))result=image;
            }
            S.write(b,result===undefined?empty:result);
            return +(result!==undefined);
        }
        if(name==='.ctor'){
            if(a&&!a.startsWith('--'))throw S.exception('Custom style names start with --','System.ArgumentException');
            return set({$type:'UIElements.CustomStyleProperty`1',$struct:true,valueType:generic,name:a??null});
        }
        if(name==='get_name')return x.name??null;
        if(name==='GetHashCode')return S.boxes.hash(x.name);
        const left=name==='Equals'?x:a,right=name==='Equals'?a:b;
        const value=right?.$box?right.value:right;
        const same=!!left&&!!value&&(left.name??null)===(value.name??null)&&
            (left.valueType||generic)===(value.valueType||generic);
        return +(name==='op_Inequality'?!same:same);
    }
    // A style sheet is an immutable asset. Index one mandatory token per
    // rightmost compound selector. Every candidate still checks all its
    // state and ancestor conditions, including the active import scope.
    const ruleTables=new WeakMap();
    function indexRules(rules){
        let table=ruleTables.get(rules);
        if(table&&table.count===rules.length)return table;
        table={count:rules.length,buckets:new Map()};
        for(let i=0;i<rules.length;i++){
            const rule=rules[i],tail=rule.parts[rule.parts.length-1];
            let key='';
            for(let j=1;j<tail.length;j++){
                const part=tail[j],kind=part[0];
                if(kind===':')continue;
                if(kind==='#'){key=part;break}
                if(kind==='.'||!key)key=part;
            }
            let bucket=table.buckets.get(key);
            if(!bucket)table.buckets.set(key,bucket=[]);
            bucket.push(i);
        }
        ruleTables.set(rules,table);
        return table;
    }
    function collect(e,sheet,scope,list,order){
        const entries=sheet.rules;
        function push(index){
            const rule=entries[index];
            if(matches(e,rule.parts,scope))
                list.push({props:sheet.declarations[rule.index],rank:rule.specificity,order,index});
        }
        if(entries.length<=8){
            for(let i=0;i<entries.length;i++)push(i);
            return;
        }
        const {buckets}=indexRules(entries);
        function append(key){
            const indices=buckets.get(key);
            if(indices)for(const index of indices)push(index);
        }
        append('');
        if(e.name)append('#'+e.name);
        if(e.kind)append(e.kind);
        if(e.$type){
            const type=e.$type.slice(e.$type.lastIndexOf('.')+1);
            if(type&&type!==e.kind)append(type);
        }
        for(const name of e.classes)append('.'+name);
    }
    function apply(e){
        const skin=e.skin;
        for(const k in skin)delete skin[k];
        // The snapshot has the original class values. Only differing
        // defaults are recorded, with authored inline declarations intact.
        // Runtime controls inherit the panel theme on attach. UXML already
        // includes these measurements, and must not receive a second inset.
        const defaults=e.dynamic&&!e.raw.rect?e.panel?.defaults?.[e.kind]:null;
        function applyDefaults(defaults){
            for(const k of Object.keys(defaults))if(k[0]!==':')skin[k]=value(k,defaults[k]);
            for(const key of [':focus',':hover',':active',':disabled']){
                const row=defaults[key];
                if(row&&observed(e,key,null))for(const k of Object.keys(row))skin[k]=value(k,row[k]);
            }
        }
        if(defaults)applyDefaults(defaults);
        if(e.dynamic&&!e.raw.rect&&S.doc.panelMenus)S.toolkit.menuHost.theme(e,applyDefaults);
        const base=e.raw.styleBase;
        if(base)for(const k of Object.keys(base))skin[k]=value(k,base[k]);
        let inline=e.raw.inline;
        if(inline&&e.inlineReset){
            inline=inline.filter(k=>!e.inlineReset.has(k));
            const baseline=e.raw.withoutInline?.styleBase;
            if(baseline)for(const key of e.inlineReset)if(key in baseline)skin[key]=value(key,baseline[key]);
        }
        const locked=k=>inline&&k!=='filter'&&k!=='backdropFilter'&&(inline.includes(k)||k.endsWith('Gap')&&inline.includes('gap')||k.startsWith('margin')&&inline.includes('margin')||
            k.startsWith('padding')&&inline.includes('padding')||
            k.startsWith('gridRow')&&inline.includes('gridRow')||k.startsWith('gridColumn')&&inline.includes('gridColumn')||k.startsWith('flex')&&inline.includes('flex')||
            k.startsWith('unityTextOutline')&&inline.includes('unityTextOutline')||
            k.startsWith('border')&&['Width','Color','Radius'].some(end=>k.endsWith(end)&&inline.includes('border'+end)));
        const parent=e.parent;
        if(parent)for(const k of inherited){
            const inheritedValue=parent.style[k]??(k==='unityTextGenerator'||k==='unityEditorTextRenderingMode'?parent.raw[k]:null);
            if(inheritedValue!=null&&!locked(k))skin[k]=inheritedValue;
        }
        // Text input is a nested control. Preserve the theme on the
        // generated input, viewport and editable text below the field.
        const owner=e.editOwner||e.editShell||(parent?.fieldBody===e&&parent.entry?parent:null);
        if(owner){
            const set=e.panel?.defaults;
            const key=owner.editMode===2?'Scroll':owner.editMode?'Multiline':owner.kind;
            const section=set?.['$input'+key]||set?.$inputTextField;
            const part=section?.[e.editOwner?'text':e.editShell?'shell':'input'];
            if(part){
                for(const k of Object.keys(part))skin[k]=value(k,part[k]);
                if(e.editShell)e.editGutter=section.gutter;
            }
        }
        const cascade=e.cascade=e.sheets.length?(parent?.cascade||[]).concat(e):parent?.cascade||[];
        const rules=[],seen=new Set();
        let count=0,order=0;
        function include(sheet,scope){
            if(seen.has(sheet)||++count>256)fail('Invalid or excessive sheet imports');
            seen.add(sheet);
            if(sheet.imports)for(const asset of sheet.imports)include(resolve(asset),scope);
            collect(e,sheet,scope,rules,order++);
            seen.delete(sheet);
        }
        // The snapshot includes the default theme's layout and colors,
        // but raw custom properties still need to cascade into live views.
        const doc=e.panel?.document,theme=doc?.settings?.themeStyleSheet;
        if(theme?.rules&&!doc.renderer&&!e.panel.root.sheets.includes(theme)){
            include(theme,e.panel.root);
            let used=0;
            for(const rule of rules){
                const vars=rule.props.$vars;
                if(vars){
                    rule.props={$vars:vars};
                    rules[used++]=rule;
                }
            }
            rules.length=used;
        }
        for(const scope of cascade)for(const sheet of scope.sheets)include(sheet,scope);
        rules.sort((a,b)=>a.rank-b.rank||a.order-b.order||a.index-b.index);
        const vars=parent?.variables||null;
        let environment=null;
        for(const {props} of rules)if(props.$vars){
            if(!environment)environment=Object.create(vars);
            for(const name in props.$vars)environment[name]=props.$vars[name];
        }
        e.variables=environment||vars;
        const context=environment||vars||rules.some(rule=>rule.props.$plan)?resolver(e.variables):null;
        const before=e.properties,properties=environment?Object.create(null):null;
        if(properties)for(const name of Object.keys(environment))properties[name]=context.variable(name);
        e.properties=properties;
        if(e.scrolling||e.scrollOwner){
            const unit=context?.variable('--unity-metrics-single_line-height')?.[0];
            e.scrollStep=unit?.[0]===3?unit[1]:undefined;
        }
        function assign(row){
            if(row)for(const k in row)if(k[0]!=='$'&&!locked(k))skin[k]=value(k,row[k]);
        }
        for(const {props} of rules){
            if(props.$plan)for(const item of props.$plan)assign(computed(item,context,e.panel));
            else assign(props);
        }
        if(e.kind==='Button'&&S.toolkit.icons&&(properties?.['--unity-image']||before?.['--unity-image'])){
            const row=properties?.['--unity-image']?.[0];
            const icon=row?.[0]===6?imageValue(row,e.panel):null;
            S.toolkit.icons.style(e,['Texture2D','Sprite','UIElements.VectorImage'].includes(icon?.$type)?icon:null);
        }
        if((properties||before)&&e.handlers.CustomStyleResolved?.length){
            const prior=e.styleMatches;
            const same=prior?.length===rules.length&&prior.every((p,i)=>p===rules[i].props);
            const changes=!same||!properties||!before||Object.keys(properties).some(k=>{
                const a=properties[k],b=before[k];
                return a!==b&&(!a||!b||a.length!==b.length||a.some((v,i)=>v!==b[i]));
            });
            e.styleMatches=rules.map(r=>r.props);
            if(changes)return true;
        }
    }
    // Selectors depend on the ancestor chain, local state and the ordered
    // sheet stack. A geometry or paint invalidation alone leaves them intact.
    // Revisions are local to this game, with no reference to a prior owner.
    let stamp=0;
    function status(e){
        let bits=(e.enabled===false?1:0)|(hasState(e,':focus')?2:0)|
            (hasState(e,':checked')?4:0);
        const pointers=e.panel?.pointerStyles;
        if(pointers)for(let i=0;i<pointers.length;i++){
            for(let n=pointers[i];n;n=n.parent)if(n===e){bits|=8<<(i&1);break}
        }
        if(e.hoverState!==undefined)bits=e.hoverState?bits|8:bits&~8;
        if(e.activeState!==undefined)bits=e.activeState?bits|16:bits&~16;
        return bits;
    }
    function reusable(e){
        const prior=e.selectorCache,parent=e.parent,version=parent?.styleRevision||0;
        // Listener identity and count are not selector inputs. Resolve when
        // the first observer attaches, but do not invalidate every descendant
        // when an observed container gains or loses another subscriber.
        const state=status(e),observing=!!e.handlers.CustomStyleResolved?.length,classes=e.classes.version;
        if(prior&&prior.version===version&&!((prior.state^state)&prior.watch)&&prior.name===e.name&&prior.kind===e.kind&&
           prior.raw===e.raw&&prior.classes===classes&&prior.observing===observing&&
           prior.sheets.length===e.sheets.length){
            let ok=true;
            for(let i=0;i<e.sheets.length;i++)if(prior.sheets[i]!==e.sheets[i]){ok=false;break}
            if(ok&&parent)for(let i=0;i<inherited.length;i++){
                if(prior.values[i]!==parent.style[inherited[i]]){ok=false;break}
            }
            if(ok){
                // Later children may start depending on previously unused
                // states during this very pass.
                prior.state=state;
                return true;
            }
        }
        e.styleRevision=++stamp;
        e.selectorCache={version,state,watch:1,name:e.name,kind:e.kind,raw:e.raw,classes,observing,
            sheets:e.sheets.slice(),values:parent?inherited.map(k=>parent.style[k]):null};
        return false;
    }
    function tree(e){
        if(!reusable(e)){
            const before=e.appliedFrame==null?null:{...e.skin};
            transitions.restore(e,before);
            e.inlineReset=null;
            const updated=apply(e);
            transitions.remeasure(e,before);
            transitions.cascade(e,before);
            transitions.pin(e);
            if(updated&&e.panel)emit(e,'CustomStyleResolved',{customStyle:e.customStyle},false,true);
        }
        for(const child of e.children.slice())if(child.parent===e)tree(child);
    }
    return {init,call,pointers,tree,custom,hasState,observed,apply};
}
