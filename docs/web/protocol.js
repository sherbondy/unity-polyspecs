// All reads come from the static comparison. No network request is issued.
for(const panel of document.querySelectorAll('[data-protocol]')){
    const rows=JSON.parse(panel.dataset.protocol);
    const notes={
        final:'The response includes two X-Line fields. The header keeps its value when the trailer arrives. X-Dup combines two trailers.',
        empty:'The 200 response carries a body and no trailers. GetResponseTrailers() returns null. The X-Line header is still available.',
        redirect:'A 307 leads to the final response. X-Stale from the redirect is absent. Only the last response supplies trailers.',
        reject:'A 422 produces ProtocolError. The final body and its trailers are still readable, including in the completion callback.',
        body:'The game sends three binary bytes with PUT. The server echoes the bytes in the body and returns the upload length in X-Size.'
    };
    function draw(index){
        const [u,l]=rows[index];
        for(const button of panel.querySelectorAll('[data-case]'))
            button.setAttribute('aria-pressed',String(Number(button.dataset.case)===index));
        const write=(key,value)=>panel.querySelector('[data-'+key+']').textContent=value??'null';
        write('route',(u.id==='body'?'PUT':'GET')+' /trailers/'+u.id);
        write('code',u.status+' · '+(u.result===3?'ProtocolError':'Success'));
        panel.querySelector('[data-code]').classList.toggle('wire-error',u.result===3);
        write('header',u.header);
        write('trailer',u.trailer);
        write('size',u.size+' bytes');
        write('comment',notes[u.id]);
        for(const [column,values] of [['unity',u],['lens',l]])
            for(const cell of panel.querySelectorAll('[data-'+column+']'))
                cell.textContent=String(values[cell.dataset[column]]);
    }
    for(const button of panel.querySelectorAll('[data-case]'))
        button.addEventListener('click',()=>draw(Number(button.dataset.case)));
    draw(0);
    panel.hidden=false;
}
