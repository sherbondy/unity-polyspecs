function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,offset=0;
    return function(s,submit,entries){
        frame++;
        const ref=typepanelReference;
        if(frame<3||offset===ref.values.length)return;
        const p=s.find('Base camp').scripts[0],label=p.measure;
        if(p.checks!==9)throw Error('Wayfinding property checks '+p.checks);
        const set=(key,v)=>s.call('UI.Text','set_'+key,label,[v]);
        const get=key=>s.call('UI.Text','get_'+key,label,[]);
        for(let j=0;j<36&&offset<ref.values.length;j++){
            const i=offset/2,t=i%ref.texts.length,k=Math.floor(i/ref.texts.length);
            const style=k%4,size=ref.sizes[Math.floor(k/4)%ref.sizes.length],w=Math.floor(k/(4*ref.sizes.length));
            if(!t){
                set('horizontalOverflow',0);set('fontSize',size);set('fontStyle',style);set('lineSpacing',ref.gaps[w]);
                s.call('RectTransform','set_sizeDelta',label.$node.components.Transform,[{x:ref.widths[w],y:36}]);
            }
            set('text',ref.texts[t]);
            const width=get('preferredWidth'),height=get('preferredHeight');
            if(width!==ref.values[offset]||height!==ref.values[offset+1])
                throw Error('Unity label sizes '+[i,size,style,w,t,width,height,ref.values[offset],ref.values[offset+1]]);
            offset+=2;
        }
        if(offset===ref.values.length){
            if(entries){
                const h=entries[p.heading.$node.id].text,c=entries[p.counter.$node.id].text;
                const stroke=entries[p.bar.$node.id].visuals[0];
                if(!h.dropshadowSettings.enabled||h.horizontalAlignment!==HorizontalAlignment.Left||
                    !c.outlineSettings.enabled||!entries[p.caption.$node.id].text.italic)
                    throw Error('Lens text settings');
                if(!stroke.visual.enabled||stroke.clip.builder.getIndicesCount()!==12)
                    throw Error('Route shadow geometry');
            }
            print('[PolySpecs] Wayfinding layout, font and shadow checks with '+(offset/2)+' Unity labels PASS');
        }
    };
})();
