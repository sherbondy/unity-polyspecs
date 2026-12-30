// UI Toolkit's standard generator navigates rendered characters. The
// underlying keyboard edits UTF-16 offsets. Keep that mapping at the edge
// so a cursor cannot split a surrogate when the field is edited in place.
function polyPanelSelection(M,S,dirty,fields){
    const {color,clamp,copy}=M;
    const cache=new WeakMap();
    function state(e){
        if(e.entry)return e.entry;
        let d=cache.get(e);
        if(!d){
            d={isSelectable:false,cursorIndex:0,selectIndex:0,selectAllOnFocus:false,selectAllOnMouseUp:false,
                doubleClickSelectsWord:true,tripleClickSelectsLine:true,displayTooltipWhenElided:true,
                enableRichText:!e.raw.plain,parseEscapeSequences:false,emojiFallbackSupport:true,
                selectionColor:color(.239,.502,.875,.65),cursorColor:color(.706,.706,.706,1),
                ...e.raw.textOptions};
            cache.set(e,d);
        }
        return d;
    }
    const label=e=>e.kind==='Label'||e.kind==='TextElement'||e.kind==='Button';
    const advanced=e=>(e.style.unityTextGenerator??e.raw.unityTextGenerator)===1;
    function caption(e,d){
        // Advanced shaping reads the text buffer directly. The optional
        // rendered string only replaces Standard generator content.
        const source=advanced(e)||d.override===undefined?e.text:d.override;
        if(!d.parseEscapeSequences||!source.includes('\\'))return source;
        return source.replace(/\\(\\|n|r|t|u[\da-fA-F]{4}|U[\da-fA-F]{8})/g,(raw,k)=>{
            if(k.length===1)return k==='n'?'\n':k==='r'?'\r':k==='t'?'\t':'\\';
            const cp=parseInt(k.slice(1),16);
            return cp<=0x10ffff?String.fromCodePoint(cp):raw;
        });
    }
    function parsed(e,d){
        if(e.entry)return e.text;
        const text=caption(e,d);
        if(!d.enableRichText||!text.includes('<'))return text;
        let literal=false;
        return text.replace(/<([^\n<>]+)>/g,(raw,tag)=>{
            const key=tag.split(/[= ]/,1)[0].toLowerCase();
            if(key==='/noparse'){literal=false;return ''}
            if(literal)return raw;
            if(key==='noparse'){literal=true;return ''}
            if(key==='br'||key==='br/')return '\n';
            if(key==='sprite')return '\ufffc';
            if(key==='nbsp')return '\u00a0';
            if(key==='zwsp')return '\u200b';
            return /^\/?(?:b|i|u|s|strikethrough|sub|sup|size|color|font|cspace|mspace|voffset|alpha|align|link|mark|indent|line-indent|line-height|nobr|smallcaps|uppercase|lowercase|allcaps|style|space|width|margin|rotate|gradient|font-weight|#[0-9a-f]{3,8})$/.test(key)?'':raw;
        });
    }
    function mapping(e,d){
        const mode=advanced(e),text=mode?e.text:parsed(e,d);
        if(d.map?.text===text&&d.map.mode===mode)return d.map;
        const offsets=[],letters=[];
        for(let i=0;i<text.length;){
            const cp=text.codePointAt(i);
            offsets.push(i);letters.push(cp);i+=cp>65535?2:1;
        }
        offsets.push(text.length);
        const length=mode?text.length:letters.length;
        const bound=i=>clamp(i,0,length);
        const from=i=>{
            if(mode||!e.entry||offsets.length===text.length+1)return bound(i);
            let lo=0,hi=letters.length;
            while(lo<hi){
                const mid=(lo+hi+1)>>>1;
                if(offsets[mid]<=i)lo=mid;else hi=mid-1;
            }
            return lo;
        };
        const to=i=>!mode&&e.entry?offsets[bound(i)]:bound(i);
        return d.map={mode,text,length,letters,from,to};
    }
    // Standard TextSelectingUtilities classifies apostrophes with letters,
    // groups punctuation separately, and treats line breaks as their own run.
    function move(map,name,cursor,anchor){
        const {length:n,text,letters,mode}=map;
        const low=Math.min(cursor,anchor),high=Math.max(cursor,anchor);
        if(mode){
            const b=map.bounds??=polyTextBoundaries(S,text);
            if(name==='MoveForward')return low===high?b.right(high):high;
            if(name==='MoveBackward')return low===high?b.left(low):low;
            if(name==='MoveWordForward')return b.nextWord(high);
            if(name==='MoveWordBackward')return b.previousWord(low);
            if(name==='MoveToStartOfNextWord')return low===high?b.nextWord(high):high;
            if(name==='MoveToEndOfPreviousWord')return low===high?b.previousWord(low):low;
        }
        const at=i=>mode?text.charCodeAt(i):letters[i];
        const kind=i=>{
            const cp=at(i)&65535;
            if(cp===10)return 4;
            const cat=polyTextCategory(S.doc.categories,cp);
            if(cat>=11&&cat<=13||cp>=9&&cp<=13||cp===133)return 3;
            return cp===39||cat<=4||cat===8?0:1;
        };
        let p;
        switch(name){
            case 'MoveForward':return low===high?Math.min(high+1,n):high;
            case 'MoveBackward':return low===high?Math.max(low-1,0):low;
            case 'MoveToParagraphStart':
                p=low;while(p>0&&at(p-1)!==10)p--;return p;
            case 'MoveToParagraphEnd':
                p=high;while(p<n&&at(p)!==10)p++;return p;
            case 'MoveWordForward':
                p=high;while(p<n&&kind(p)!==0)p++;
                while(p<n&&kind(p)===0)p++;return p;
            case 'MoveWordBackward':
                p=low;while(p>0&&kind(p-1)!==0)p--;
                while(p>0&&kind(p-1)===0)p--;return p;
            case 'MoveToEndOfPreviousWord':{
                if(low!==high||!low)return low;
                p=low-1;
                while(p>0&&at(p)===32)p--;
                const c=kind(p);
                if(c!==3)while(p>0&&kind(p-1)===c)p--;
                return p;
            }
            case 'MoveToStartOfNextWord':{
                if(low!==high||high>=n)return high;
                p=high;
                const c=kind(p);
                if(c!==3)while(p<n&&kind(p)===c)p++;
                else if(at(p)===9||at(p)===10)return p+1;
                if(at(p)===32)while(p<n&&kind(p)===3)p++;
                return p;
            }
        }
        throw S.exception('Unsupported text navigation '+name);
    }
    function handles(e,kind,name){
        if(!e||!e.entry&&!label(e))return false;
        if(kind==='ITextSelection'||kind==='ITextElementExperimentalFeatures')return true;
        if(kind==='TextElement')return /^([gs]et_(selection|enableRichText|emojiFallbackSupport|parseEscapeSequences|displayTooltipWhenElided|parsedText)|MarkDirtyText)$/.test(name);
        return e.entry&&/^([gs]et_(cursorIndex|selectIndex|cursorColor|selectionColor|doubleClickSelectsWord|tripleClickSelectsLine|isSelectable|emojiFallbackSupport)|SelectAll|SelectRange|SelectNone|HasSelection)$/.test(name);
    }
    function call(e,name,args){
        const d=state(e),[a,b]=args;
        const enabled=d.isSelectable&&(e.entry||e.focusable);
        const field=name.slice(4);
        if(name==='get_selection')return e;
        if(name==='MarkDirtyText'){dirty(e,'text');return}
        if(name==='SetRenderedText'){d.override=a??undefined;dirty(e,'text');return}
        if(name==='get_parsedText'){
            if(!e.panel||!d.ready)throw S.exception('TextElement needs a panel update','System.InvalidOperationException');
            if(!advanced(e))throw S.exception('Use the Advanced text generator for parsedText','System.NotImplementedException');
            return parsed(e,d);
        }
        if(name==='get_isSelectable')return +!!enabled;
        if(name==='set_isSelectable'){
            if(d.isSelectable===!!a)return;
            d.isSelectable=!!a;
            if(!e.entry){
                e.focusable=!!a;
                if(a)e.classes.add('unity-text-element--selectable');
                else e.classes.delete('unity-text-element--selectable');
            }
            dirty(e);S.panelData?.changed(e,field);
            return;
        }
        if(name.startsWith('get_')||name.startsWith('set_')){
            if(field!=='cursorIndex'&&field!=='selectIndex'){
                if(!Object.prototype.hasOwnProperty.call(d,field))throw S.exception('Unknown text field '+field);
                const flag=typeof d[field]==='boolean';
                if(name.startsWith('get_'))return flag?+d[field]:copy(d[field]);
                d[field]=flag?!!a:copy(a);
                dirty(e,'text');S.panelData?.changed(e,field);
                return;
            }
        }
        if(!enabled){
            if(name==='get_cursorIndex'||name==='get_selectIndex')return -1;
            if(name==='HasSelection')return 0;
            return;
        }
        const map=mapping(e,d),cursor=map.from(d.cursorIndex),anchor=map.from(d.selectIndex);
        function range(i,j=i){
            if(e.entry)fields.range(e,map.to(i),map.to(j),true,map.mode);
            else{
                d.cursorIndex=map.to(i);d.selectIndex=map.to(j);
                dirty(e,'repaint');
            }
        }
        switch(name){
            case 'get_cursorIndex':return cursor;
            case 'get_selectIndex':return anchor;
            case 'HasSelection':return +(cursor!==anchor);
            case 'SelectAll':return range(0,map.length);
            case 'SelectNone':return range(cursor);
            case 'SelectRange':return range(a,b);
            case 'set_cursorIndex':return range(a,anchor);
            case 'set_selectIndex':return range(cursor,a);
        }
        return range(move(map,name,cursor,anchor));
    }
    function draw(e,node){
        if(!label(e))return;
        const d=state(e);
        d.ready=true;
        node.ui.plain=!d.enableRichText;
        node.label.richText=d.enableRichText;
        node.label.text=caption(e,d);
    }
    function changed(e){
        const d=cache.get(e);
        if(d){d.override=undefined;d.map=null}
    }
    function detached(e){
        const d=cache.get(e);
        if(d)d.ready=false;
    }
    return {handles,call,draw,changed,detached,
        caption:e=>e.entry?e.text:caption(e,state(e)),rich:e=>!e.entry&&state(e).enableRichText};
}
