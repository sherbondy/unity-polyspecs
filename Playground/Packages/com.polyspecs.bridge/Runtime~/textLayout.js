// Supply TextCore with one layout for cursor movement, hit testing and
// height. The editing algorithms themselves come from Unity's assemblies.
function polyTextLayout(M,S,view){
    const {v2,clamp,copy}=M;
    const ZW='\u200b';
    const extra=new Set(['b','i','u','s','color','size','font','alpha','mark','sub','sup','voffset']);
    const pad=(s,vert)=>vert?s.padding.top+s.padding.bottom:s.padding.left+s.padding.right;
    const place=(style,r,w,h)=>v2(r.x+style.padding.left+style.contentOffset.x+
        (style.alignment%3)*(r.width-pad(style,false)-w)*.5,
        r.y+style.padding.top+style.contentOffset.y+
        Math.floor(style.alignment/3)*(r.height-pad(style,true)-h)*.5);
    const coverage=S.doc.textLayout;
    function glyphCode(font,code){
        // A missing glyph changes what TextInfo.Substring returns. The
        // ranges of the underlying input string remain UTF-16 offsets.
        if(code<32||code===0xad||code===0xfeff||code>=0x200b&&code<=0x200f||
            code>=0x2028&&code<=0x202e||code>=0xfe00&&code<=0xfe0f)return code;
        if(font?.manual)return font.manual.has(String.fromCodePoint(code))?code:0x25a1;
        const ranges=coverage.fonts?.[font?.id]??coverage.default;
        if(!ranges||hasGlyph(ranges,code)||coverage.fallback&&hasGlyph(coverage.fallback,code))return code;
        return 0x25a1;
    }
    function hasGlyph(ranges,code){
        let a=0,b=ranges.length>>1;
        while(a<b){
            const i=(a+b)>>1;
            if(code<ranges[i*2])b=i;
            else if(code>ranges[i*2+1])a=i+1;
            else return true;
        }
        return false;
    }
    function layout(style,r,text){
        const font=style.font??view.font();
        const info={$type:'TextCore.Text.TextInfo',textElementInfo:[],lineInfo:[],linkInfo:[]};
        const glyphs=info.textElementInfo,rows=info.lineInfo,links=info.linkInfo;
        const advance=view.fontStep(style),height=view.lineHeight(style);
        const limit=style.wordWrap&&r.width>0?r.width:Infinity;
        const at=(x,n)=>Math.abs(x-n)<1e-5;
        let link=null;
        for(let index=0;index<text.length;){
            let ch=text.codePointAt(index),n=ch>65535?2:1;
            if(ch===60&&style.richText){
                const end=text.indexOf('>',index+1);
                if(end>=0&&end-index<2048){
                    const tag=text.slice(index+1,end),key=/^\/?([a-z]+)/i.exec(tag)?.[1].toLowerCase();
                    const hit=/^(link\s*=|a\s+href\s*=)\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))\s*$/i.exec(tag);
                    if(hit){
                        const value=hit[2]??hit[3]??hit[4];
                        link={id:value,href:key==='a',first:glyphs.length,last:glyphs.length-1};
                        links.push(link);
                    }else if(/^\/(a|link)$/i.test(tag))link=null;
                    else if(/^br\s*\/?$/i.test(tag)){ch=10;n=end-index+1}
                    else if(!extra.has(key)){
                        glyphs.push(glyph(ch,index,n,advance));index+=n;continue;
                    }
                    if(ch===60){index=end+1;continue}
                }
            }
            if(ch===13&&text.charCodeAt(index+1)===10){ch=10;n=2}
            const width=ch===10||ch===13||ch===8203||ch>=768&&ch<=879||ch>=65024&&ch<=65039?0:
                view.advance?view.advance(style,ch,text.codePointAt(index+n)):ch===9?advance*4:advance;
            glyphs.push(glyph(ch,index,n,width));
            if(link)link.last=glyphs.length-1;
            index+=n;
        }
        function glyph(character,index,stringLength,width){
            return {$type:'TextCore.Text.TextElementInfo',$struct:true,character:glyphCode(font,character),index,stringLength,width};
        }
        // Line limits are inclusive and measured in glyphs. TextCore also
        // keeps UTF-16 spans, so a supplementary character is a single stop.
        let start=0,widest=0;
        while(start<glyphs.length){
            let end=start,x=0,space=-1;
            while(end<glyphs.length){
                const g=glyphs[end];
                if(g.character===10||g.character===13){end++;break}
                if(end>start&&x+g.width>limit&&!at(x+g.width,limit)){
                    if(space>=start)end=space+1;
                    break;
                }
                x+=g.width;
                if(g.character===32||g.character===9)space=end;
                end++;
            }
            x=0;
            for(let i=start;i<end;i++){
                const g=glyphs[i];
                g.lineNumber=rows.length;g.origin=x;
                if(g.character===9)g.width=advance*4-x%(advance*4);
                g.xAdvance=x+=g.width;
            }
            rows.push({$struct:true,$type:'TextCore.Text.LineInfo',firstCharacterIndex:start,
                lastCharacterIndex:end-1,characterCount:end-start,width:x,lineHeight:height});
            widest=Math.max(widest,x);start=end;
        }
        Object.assign(info,{characterCount:glyphs.length,lineCount:rows.length,linkCount:links.length});
        const preferred=v2(widest,rows.length*height);
        const handle={$type:'IMGUITextHandle',style,info,preferred,text,height,rect:copy(r)};
        return handle;
    }
    function position(t,p){
        const rows=t.info.lineInfo,items=t.info.textElementInfo;
        if(!rows.length)return 0;
        const y=clamp(Math.floor(p.y/t.height),0,rows.length-1),row=rows[y];
        const offset=(t.preferred.x-row.width)*(t.style.alignment%3)*.5;
        for(let i=row.firstCharacterIndex;i<=row.lastCharacterIndex;i++){
            const c=items[i];
            if(p.x-offset<(c.origin+c.xAdvance)*.5||!c.width&&c.character===10)return i;
        }
        const end=row.lastCharacterIndex;
        return end<items.length-1?end:Math.min(end+1,items.length-(t.text.endsWith(ZW)?1:0));
    }
    function rectangles(t,box){
        const result=[],info=t.info;
        const origin=place(t.style,box,t.preferred.x,t.preferred.y);
        for(const link of info.linkInfo){
            let i=link.first;
            while(i<=link.last){
                const glyph=info.textElementInfo[i],row=info.lineInfo[glyph.lineNumber];
                const last=Math.min(link.last,row.lastCharacterIndex);
                const x=origin.x+glyph.origin+(t.preferred.x-row.width)*(t.style.alignment%3)*.5;
                result.push({link,x,y:origin.y+glyph.lineNumber*t.height,
                    width:info.textElementInfo[last].xAdvance-glyph.origin,height:t.height});
                i=last+1;
            }
        }
        return result;
    }
    function linkAt(t,p,out,href){
        const r=t.rect,s=t.style;
        const box={x:0,y:0,width:r.width+pad(s,false),height:r.height+pad(s,true)};
        for(const item of rectangles(t,box)){
            if(p.x<item.x||p.y<item.y||p.x>=item.x+item.width||p.y>=item.y+item.height)continue;
            const v=item.link;
            if(href&&(!v.href||!/^[a-z][a-z0-9+.\-]*:[^\s]+$/i.test(v.id)))break;
            S.write(out,v.href&&!href?'href="'+v.id+'"':v.id);return 1;
        }
        S.write(out,'');return 0;
    }
    return function(type,name,target,args){
        const [a,b,c]=args,t=S.get(target);
        if(type==='GUIContent'){
            if(name==='SetTextWithoutNotify'){t.text=a??'';return}
            if(name==='get_textWithWhitespace')return (t.text||'')+ZW;
            if(name.endsWith('_OnTextChanged')){
                t.changed=S.combine(t.changed,a,name.startsWith('remove_'));return;
            }
        }
        if(type==='GUIStyle'){
            if(name==='Internal_GetTextRectOffset')return place(t,a,c.x,c.y);
            if(name==='set_Internal_clipOffset'){t.clipOffset=copy(a);return}
            if(name==='GetPreferredSize'){
                const r={...b,width:Math.max(0,b.width-pad(t,false))};
                return layout(t,r,a||'').preferred;
            }
            if(name==='GetHyperlinkRects')return rectangles(a,b).map(({x,y,width,height})=>({x,y,width,height}));
        }
        if(type==='IMGUITextHandle'){
            if(name==='IsAdvancedTextEnabled')return 0;
            if(name==='GetTextHandle')return layout(a,b,c??'');
            if(name==='HasClickedOnLink'||name==='HasClickedOnHREF')return linkAt(t,a,b,name.endsWith('HREF'));
        }
        if(type==='TextHandle'){
            switch(name){
                case 'AddToPermanentCache':case 'AddToPermanentCacheAndGenerateMesh':
                    // Each handle owns a strong reference to its complete layout.
                    t.cached=t.info;return;
                case 'get_IsPlaceholder':case 'get_useAdvancedText':return 0;
                case 'get_TextInfoNode':
                    if(!t.info)return null;
                    return t.node??={value:t.info};
                case 'get_textInfo':return t.info;
                case 'get_characterCount':return t.info.characterCount;
                case 'get_preferredSize':return copy(t.preferred);
                case 'GetCursorIndexFromPosition':return position(t,a);
                case 'PointsToPixels':return copy(a);
            }
        }
        if(type==='ITextSelectionSource'){
            // IMGUI stores a string in TextSelectingUtilities. A UI Toolkit
            // manipulator reads the live element each time as a UTF-16 span.
            const element=t.m_TextElement;
            if(!element)throw S.exception('Missing text selection source');
            return S.spans('System.ReadOnlySpan`1','op_Implicit',null,[element.text??''],'System.Char');
        }
        if(type==='StytemCopyBuffer')return S.imgui.call('GUIUtility',name,null,args);
        if(type==='GUIClip')return view.point(a);
        if(type==='GUIUtility')return S.softInput.call(name,null,args);
        throw Error('Unsupported text operation '+type+'.'+name);
    };
}
