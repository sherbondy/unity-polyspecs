function mountGrid(root){
    const one=k=>root.querySelector('[data-card-'+k+']'),all=k=>root.querySelectorAll('[data-card-'+k+']');
    const [player,lens]=JSON.parse(root.dataset.cardLab);
    let mode=0,index=1;
    const element=(tag,attrs,label)=>{
        const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
        for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
        if(label)node.textContent=label;
        return node;
    };
    function render(){
        const chart=one('map');
        const {tracks,cards}=lens[mode];
        const key='ABCDE'[index];
        chart.replaceChildren();
        let x=0;
        for(const w of tracks){
            chart.append(element('rect',{class:'card-col',x,y:0,width:w,height:240,rx:4}));
            chart.append(element('text',{class:'card-column',x:x+w/2,y:-7},w+' pt'));
            x+=w+6;
        }
        cards.forEach(([x,y,w,h],i)=>{
            const group=element('g',{'data-chosen':i===index});
            group.append(element('rect',{x,y,width:w,height:h,rx:5}));
            group.append(element('text',{x:x+w/2,y:y+h/2+5},'ABCDE'[i]));
            group.addEventListener('click',()=>{index=i;render()});
            chart.append(group);
        });
        const a=player[mode].cards[index],b=cards[index];
        const line=([x,y,w,h])=>w+' × '+h+' at '+x+', '+y;
        const diff=Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
        chart.setAttribute('aria-label','Column widths '+tracks.join(', ')+'. Card '+key+', '+line(b));
        one('name').textContent='Card '+key;
        one('player').textContent=line(a);
        one('lens').textContent=line(b);
        one('diff').textContent=diff+' pt';
        one('note').textContent=mode?
            'D is centered in the last column. B ends at grid line 3 and spans the first two columns.':
            'A and B span two columns. C spans two rows and fills the space beside them.';
        for(const button of all('view'))button.setAttribute('aria-pressed',Number(button.dataset.cardView)===mode);
        for(const button of all('key'))button.setAttribute('aria-pressed',Number(button.dataset.cardKey)===index);
    }
    for(const button of all('view'))button.addEventListener('click',()=>{mode=Number(button.dataset.cardView);render()});
    for(const button of all('key'))button.addEventListener('click',()=>{index=Number(button.dataset.cardKey);render()});
    render();
}
for(const lab of document.querySelectorAll('[data-card-lab]'))mountGrid(lab);
