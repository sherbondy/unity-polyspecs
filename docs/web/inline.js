import {polyFixedValues} from 'polyspecs:inline';

const panel=document.querySelector('[data-byte-lab]');
if(panel){
    const pick=k=>panel.querySelector('[data-'+k+']');
    const input=pick('input'),storage=pick('storage');
    const api=polyFixedValues({copy:x=>x},{get:x=>x,exception:message=>new Error(message)});
    const number=n=>n.toLocaleString('en');
    function draw(){
        const kind='FixedString'+storage.value+'Bytes',type='Unity.Collections.'+kind;
        const capacity=api.call(type,'get_UTF8MaxLengthInBytes',null,[],'');
        const result=api.zero(type,capacity,0,1);
        const error=api.call('Unity.Collections.FixedStringMethods','CopyFromTruncated',null,[result,input.value],'');
        const contents=api.decode(result.values),stored=result.values.length;
        const bytes=new TextEncoder().encode(input.value);
        pick('size').textContent=number(stored)+' / '+number(capacity)+' bytes';
        pick('kind').textContent=kind;
        pick('meter').style.width=(100*stored/capacity)+'%';
        panel.classList.toggle('truncated',!!error);
        const cells=document.createDocumentFragment();
        const cellsNeeded=capacity+bytes.length-stored;
        const stop=Math.min(cellsNeeded,64);
        const begin=Math.max(0,Math.min(stored+8,cellsNeeded)-stop);
        for(let i=begin;i<begin+stop;i++){
            const cell=document.createElement('span');
            const status=i<stored?'kept':i<capacity?'free':'omitted';
            cell.className=status;
            cell.textContent=status==='free'?'·':bytes[i-(i>=capacity?capacity-stored:0)]?.toString(16).padStart(2,'0').toUpperCase()||'·';
            cells.append(cell);
        }
        pick('bytes').replaceChildren(cells);
        pick('contents').textContent=contents||'Empty string';
        pick('result').textContent=error?'Truncation':'None';
        const count=bytes.length-stored;
        pick('description').textContent=number(bytes.length)+' input bytes. '+
            (count?number(count)+' omitted. ':'All text fits. ')+number(capacity-stored)+' bytes free.'+
            (cellsNeeded>stop?' Showing '+number(stop)+' cells near the end of the stored text.':'');
    }
    for(const e of panel.querySelectorAll('[data-example]'))e.onclick=()=>{
        input.value=e.dataset.example;
        input.scrollTop=0;
        storage.value='32';
        draw();
    };
    input.oninput=storage.onchange=draw;
    draw();
}
