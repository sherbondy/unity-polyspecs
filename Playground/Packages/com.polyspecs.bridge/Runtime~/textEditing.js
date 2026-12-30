function polyTextCategory(categories,cp){
    let a=0,b=categories.length;
    while(a+1<b){
        const m=(a+b)>>>1;
        if((categories[m]>>>5)<=cp)a=m;else b=m;
    }
    return categories[a]&31;
}

// Logical indices are UTF-16 offsets. A cursor may cross several code units
// in one step. Keep the offset map separate from the visual ordering of glyphs.
function polyTextBoundaries(S,input){
    const categories=S.doc.categories;
    const category=cp=>polyTextCategory(categories,cp);
    const clusters=[],tokens=[],words=[];
    const at=new Int32Array(input.length+1);
    let previous=-1,flags=0;
    const regional=cp=>cp>=0x1f1e6&&cp<=0x1f1ff;
    const ideographic=cp=>cp>=0x3400&&cp<=0x9fff||cp>=0x20000&&cp<=0x323af;
    const medial=cp=>cp===39||cp===0x2019||cp===0x5f;
    for(let i=0;i<input.length;){
        const cp=input.codePointAt(i),n=cp>=65536?2:1,k=category(cp);
        const hard=cp===10||cp===13||cp===0x2028||cp===0x2029;
        const blank=cp===9||k===11;
        const join=previous===13&&cp===10||!hard&&previous>=0&&previous!==10&&previous!==13&&
            (k>=5&&k<=7||cp===0x200d||previous===0x200d||cp>=0x1f3fb&&cp<=0x1f3ff||
             cp>=0xe0020&&cp<=0xe007f||regional(cp)&&flags%2===1);
        const last=clusters[clusters.length-1];
        if(join&&last)last.end=i+n;
        else clusters.push({start:i,end:i+n,cp,hard,blank,word:k<5||k>=8&&k<=10});
        flags=regional(cp)?flags+1:0;
        at.fill(clusters.length-1,i,i+n);
        previous=cp;i+=n;
    }
    at[input.length]=clusters.length;
    for(let i=0;i<clusters.length;i++){
        const c=clusters[i],prev=clusters[i-1],next=clusters[i+1];
        const number=x=>x&&category(x.cp)===8;
        if(prev?.word&&next?.word){
            if(medial(c.cp)||number(prev)&&number(next)&&[46,44,0x66b,0x66c].includes(c.cp))c.word=true;
            else if(c.cp===46||c.cp===58)c.link=!number(prev)&&!number(next);
        }
        const last=tokens[tokens.length-1];
        // Movement stops at hard breaks, tabs and punctuation. Selection
        // can still include leading whitespace across those stops.
        const merge=last&&(c.word&&last.word&&!ideographic(c.cp)&&!ideographic(prev.cp)||
            c.blank&&last.blank&&c.cp!==9&&prev.cp!==9);
        if(merge)last.end=c.end;
        else{
            const spaces=c.blank||c.hard;
            const token={start:c.start,end:c.end,word:c.word,blank:c.blank,hard:c.hard,link:c.link,
                skip:c.blank||c.cp===13,spaceStart:spaces&&(last?.blank||last?.hard)?last.spaceStart:c.start};
            tokens.push(token);
        }
        c.token=tokens.length-1;
    }
    for(let i=0;i<tokens.length;i++){
        const t=tokens[i];
        if(!t.word)continue;
        const previous=tokens[i-1];
        if(previous?.link&&words.length)words[words.length-1].end=t.end;
        else words.push({start:t.start,end:t.end});
    }
    const length=input.length,clamp=i=>Math.min(length,Math.max(0,i));
    const left=i=>i<=0?0:clusters[at[clamp(i)-1]].start;
    const right=i=>i>=length?length:clusters[at[clamp(i)]].end;
    function token(i){
        if(!length)return {start:0,end:0};
        return tokens[clusters[at[Math.min(length-1,clamp(i))]].token];
    }
    function word(i){
        const t=token(i);
        if(t.hard||t.blank)return {start:t.spaceStart,end:t.end};
        if(t.start>0&&t.start===i&&(t.link||token(i-1).link))return {start:token(i-1).start,end:t.end};
        return t;
    }
    function previousWord(i){
        if(i<=0)return 0;
        let t=token(i-1);
        if(t.skip&&t.start>0)t=token(t.start-1);
        return t.start;
    }
    function nextWord(i){
        if(i>=length)return length;
        const t=token(i);
        return t.end<length&&token(t.end).skip?token(t.end).end:t.end;
    }
    return {input,length,clusters,tokens,at,words,clamp,left,right,token,word,previousWord,nextWord};
}
// TextCore's selection and editing APIs share an editing state with the
// generation handle. GetText is the editable source, not the rich-text run.
function polyTextEditing(M,S,chars){
    const {v2}=M;
    function initial(){
        return {$type:'TextCore.Text.TextEditingStateData',$struct:true,
            cursorIndex:0,selectIndex:0,iAltCursorPos:-1,dblClickInitPosStart:0,dblClickInitPosEnd:0,
            dblClickSnap:0,cursorIndexSavedState:-1,previewCompositionLength:0,
            revealCursor:false,hasHorizontalCursorPos:false,justSelected:false,mouseDragSelectsWholeWords:false};
    }
    function apply(item,name,args){
        const state=item.state??=initial();
        const [handle,b,c,d]=args;
        const layout=item.layout;
        const content=item.input??'';
        const bounds=item.bounds??=polyTextBoundaries(S,content);
        const {clamp,left,right,previousWord,nextWord,length}=bounds;
        const pos=state.cursorIndex,anchor=state.selectIndex;
        const low=Math.min(pos,anchor),high=Math.max(pos,anchor);
        function change(i,j=i,text){
            i=Math.max(0,Math.min(i,text?.length??length));
            j=Math.max(0,Math.min(j,text?.length??length));
            const flags=(i!==pos?1:0)|(j!==anchor?2:0);
            state.cursorIndex=i;state.selectIndex=j;
            if(text===undefined||text===content)return flags;
            item.input=text;item.bounds=null;
            return flags|8;
        }
        function remove(first,last,insert=''){
            const text=content.slice(0,first)+insert+content.slice(last);
            return change(first+insert.length,first+insert.length,text);
        }
        const lines=layout?.lines||[];
        const stops=layout?.carets||[];
        const cursor=i=>stops[Math.max(0,Math.min(stops.length-1,i))]||{x:0,y:0,row:0};
        const line=i=>lines[cursor(i).row]||{start:0,end:length,height:0};
        // On a wrapped line, the logical position at the wrap is owned by
        // the following line. Each row keeps a separate terminal caret.
        function findX(row,x){
            let selected=row.start,distance=Infinity;
            for(const [index,cx] of row.stops){
                const d=Math.abs(cx-x);
                if(d<distance){selected=index;distance=d}
            }
            return selected;
        }
        function hit(p){
            if(!lines.length)return 0;
            for(const l of lines)if(p.y<l.top+l.height)return findX(l,p.x);
            return findX(lines[lines.length-1],p.x);
        }
        function vertical(i,dir,page){
            const a=cursor(i),y=page?Math.abs(page):0;
            if(!lines.length)return dir<0?0:length;
            let r=a.row+dir;
            if(y)while(r>=0&&r<lines.length&&Math.abs(lines[r].top-lines[a.row].top)<y){
                const q=r+dir;
                if(q<0||q>=lines.length||Math.abs(lines[q].top-lines[a.row].top)>y)break;
                r=q;
            }
            if(r<0)return 0;
            if(r>=lines.length)return length;
            return findX(lines[r],a.x);
        }
        // Hard line and paragraph operations work on the source string.
        // Graphical line operations use the wrapped glyphs instead.
        const startOf=i=>i<=0?0:content.lastIndexOf('\n',i-1)+1;
        function endOf(i,includeBreak=false){
            const at=content.indexOf('\n',i);
            return at<0?length:at+Number(includeBreak);
        }
        function clearCursor(){
            state.hasHorizontalCursorPos=false;
            state.iAltCursorPos=-1;
        }
        function reveal(value){
            if(!!state.revealCursor===!!value)return 0;
            state.revealCursor=!!value;
            return 1;
        }
        function drag(to){
            if(!state.mouseDragSelectsWholeWords)return change(to,anchor);
            const a=state.dblClickInitPosStart,b=state.dblClickInitPosEnd;
            if(state.dblClickSnap===1){
                if(to<a)return change(pos,startOf(to));
                if(to>=b)return change(endOf(to),anchor);
                return change(b,a);
            }
            if(to<=a)return change(previousWord(to),b);
            if(to>=b)return change(nextWord(Math.max(0,to-1)),a);
            return change(a,b);
        }
        function highlights(start,end){
            if(start>end)[start,end]=[end,start];
            const rects=[];
            for(const l of lines){
                if(start>=l.after||end<=l.start)continue;
                const parts=[];
                for(const cell of l.cells){
                    if(cell.end<=start||cell.start>=end||cell.x===cell.right)continue;
                    parts.push([Math.min(cell.x,cell.right),Math.max(cell.x,cell.right)]);
                }
                parts.sort((a,b)=>a[0]-b[0]);
                let prev=null;
                for(const [x,right] of parts){
                    if(prev&&x<=prev.x+prev.width)prev.width=Math.max(prev.width,right-prev.x);
                    else{
                        prev={x,y:l.top,width:right-x,height:l.height};
                        rects.push(prev);
                    }
                }
            }
            return rects;
        }
        switch(name){
            case 'GetState':S.write(b,{...state});return;
            case 'SetState':item.state={...S.get(b)};return;
            case 'GetText':return content;
            case 'SetText':{
                const text=chars(b);
                if(text===content)return 0;
                item.input=text;item.bounds=null;
                return 1;
            }
            case 'ReplaceSelection':return remove(low,high,chars(b));
            case 'DeleteSelection':return remove(low,high);
            case 'DeleteWordBack':return remove(low===high?previousWord(low):low,high);
            case 'DeleteWordForward':return remove(low,low===high?nextWord(high):high);
            case 'DeleteLineBack':return remove(low===high?startOf(low):low,high);
            case 'Cut':
                if(pos===anchor)return 0;
                S.clipboard=content.slice(low,high);
                return remove(low,high);
            case 'OnBlur':return change(pos)|(reveal(false)?4:0);
            case 'GetRevealCursor':return +!!state.revealCursor;
            case 'SetRevealCursor':return reveal(b);
            case 'GetIAltCursorPos':return state.iAltCursorPos;
            case 'SetIAltCursorPos':state.iAltCursorPos=b;return;
            case 'ClearCursorPos':clearCursor();return;
            case 'GetHasHorizontalCursorPos':return +!!state.hasHorizontalCursorPos;
            case 'SetHasHorizontalCursorPos':state.hasHorizontalCursorPos=!!b;return;
            case 'GetDblClickSnap':return state.dblClickSnap;
            case 'SetDblClickSnap':state.dblClickSnap=b;return;
            case 'MouseDragSelectsWholeWords':
                state.mouseDragSelectsWholeWords=!!b;
                if(b){state.dblClickInitPosStart=low;state.dblClickInitPosEnd=high}
                return;
            case 'MoveCursorToPosition':return c?change(pos,hit(b)):change(hit(b));
            case 'IsOverSelection':{const p=hit(b);return +(p>low&&p<high)}
            case 'MoveAltCursorToPosition':state.iAltCursorPos=hit(b);return;
            case 'SelectToPosition':return drag(hit(b));
            case 'MoveSelectionToAltCursor':{
                if(pos===anchor||state.iAltCursorPos<0)return 0;
                const to=clamp(state.iAltCursorPos);
                const inserted=content.slice(0,to)+content.slice(low,high)+content.slice(to);
                const shift=to<pos?high-low:0;
                clearCursor();
                return 8|change(to,to,inserted.slice(0,low+shift)+inserted.slice(high+shift));
            }
            case 'EnableCursorPreviewState':
                if(state.cursorIndexSavedState===-1){
                    state.cursorIndexSavedState=pos;
                    state.previewCompositionLength=b;
                    state.cursorIndex=state.selectIndex=pos+b;
                }
                return;
            case 'RestoreCursorState':
                if(state.cursorIndexSavedState!==-1){
                    state.cursorIndex=state.selectIndex=state.cursorIndexSavedState;
                    state.cursorIndexSavedState=-1;
                    state.previewCompositionLength=0;
                }
                return;
            case 'Backspace':return remove(low===high?left(low):low,high);
            case 'Delete':return remove(low,low===high?right(high):high);
            case 'GetCursorIndex':case 'GetCursorIndexNoValidation':return pos;
            case 'GetSelectIndex':case 'GetSelectIndexNoValidation':return anchor;
            case 'SetCursorIndex':return +!!(change(b,anchor)&1);
            case 'SetSelectIndex':return +!!(change(pos,b)&2);
            case 'GetSelectedText':return content.slice(low,high);
            case 'GetHasSelection':return +(pos!==anchor);
            case 'GetCharacterHeightFromIndex':return line(b).height;
            case 'GetCursorLogicalIndexFromPosition':return hit(b);
            case 'GetCursorPositionFromCursorIndex':
            case 'GetCursorPositionFromLogicalIndex':{
                const a=cursor(b??pos);
                return v2(a.x,a.y);
            }
            case 'GetHighlightRectangles':return highlights(b,c);
            case 'PreviousCodePointIndex':return left(b);
            case 'NextCodePointIndex':return right(b);
            case 'GetStartOfNextWord':return nextWord(b);
            case 'GetEndOfPreviousWord':return previousWord(b);
            case 'GetValidPointIndex':return b>0?right(left(clamp(b))):0;
            case 'ComputeWordBounds':{
                const word=bounds.token(b);
                S.write(c,word.hard||word.blank?-1:bounds.word(b).start);
                S.write(d,word.end);
                return;
            }
            case 'GetGlyphIndex':return bounds.at[clamp(b)];
            case 'GetLineNumber':return cursor(b).row;
            case 'GetFirstCharacterIndexOnLine':return line(b).start;
            case 'GetLastCharacterIndexOnLine':return b>=length?length:left(line(b).after??length);
            case 'MoveLineStart':return change(startOf(Math.min(pos,length-1)));
            case 'MoveLineEnd':return change(endOf(pos));
            case 'MoveParagraphForward':return change(endOf(pos,true));
            case 'MoveParagraphBackward':return change(startOf(pos-1));
            case 'MoveToStartOfNextWord':return change(low===high?nextWord(pos):high);
            case 'MoveToEndOfPreviousWord':return change(low===high?previousWord(pos):low);
            case 'SelectToStartOfNextWord':return change(nextWord(pos),anchor);
            case 'SelectToEndOfPreviousWord':return change(previousWord(pos),anchor);
            case 'SelectParagraphForward':case 'SelectToNextParagraph':return change(endOf(pos,true),anchor);
            case 'SelectParagraphBackward':case 'SelectToPreviousParagraph':return change(startOf(pos-1),anchor);
            case 'SelectToStartOfParagraph':return change(startOf(Math.min(pos,length-1)),anchor);
            case 'SelectToEndOfParagraph':return change(endOf(pos),anchor);
            case 'SelectCurrentParagraph':return change(endOf(Math.max(0,pos-1),true),startOf(Math.min(length-1,anchor)));
            case 'ExpandSelectGraphicalLineStart':return change(line(low).start,high);
            case 'ExpandSelectGraphicalLineEnd':return change(line(high).end,low);
            case 'SelectAll':return change(0,length);
            case 'SelectNone':return change(pos);
            case 'SelectCurrentWord':{
                const {start,end}=bounds.word(pos);
                clearCursor();
                state.justSelected=true;
                return pos<anchor?change(start,end):change(end,start);
            }
        }
        const select=name.startsWith('Select');
        const action=name.slice(select?6:4);
        let to;
        switch(action){
            case 'Left':to=!select&&low!==high?low:left(pos);break;
            case 'Right':to=!select&&low!==high?high:right(pos);break;
            case 'WordLeft':to=previousWord(select?pos:low);break;
            case 'WordRight':to=nextWord(select?pos:high);break;
            case 'TextStart':to=0;break;
            case 'TextEnd':to=length;break;
            case 'GraphicalLineStart':to=line(select?pos:low).start;break;
            case 'GraphicalLineEnd':to=line(select?pos:high).end;break;
            case 'Up':to=vertical(select?pos:high,-1);break;
            case 'Down':to=vertical(select?pos:low,1);break;
            case 'PageUp':to=vertical(select?pos:low,-1,b);break;
            case 'PageDown':to=vertical(select?pos:high,1,b);break;
            default:throw S.exception('Unknown TextCore edit '+name,'System.NotSupportedException');
        }
        return change(to,select?anchor:to);
    }
    return apply;
}
