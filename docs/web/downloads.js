// Read only the selected file. The page includes its release's digests so
// verification also works from a locally served copy of the manual.
const zone=document.querySelector('[data-verify-files]');
if(zone&&globalThis.crypto?.subtle){
    const rows=JSON.parse(zone.dataset.verifyFiles);
    const fileInput=zone.querySelector('input'),result=zone.querySelector('output');
    zone.hidden=false;
    let run=0;
    function say(message,status=''){
        result.textContent=message;
        result.dataset.status=status;
    }
    async function verify(files){
        const current=++run;
        if(files.length!==1)return say('Choose one Arcade, SDK or package file.','retry');
        const file=files[0];
        const candidates=rows.filter(row=>row[1]===file.size);
        if(!candidates.length)return say('The size differs from every file in this release. Check the version or download it again.','retry');
        say('Checking '+file.name+'…');
        try{
            const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
            if(current!==run)return;
            const hex=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
            const exact=candidates.find(row=>row[2]===hex);
            if(exact)say('Verified · '+exact[0],'verified');
            else say('The SHA-256 digest differs. Download the file again before installing.','retry');
        }catch{
            if(current===run)say('Unable to read the file. Try the manual check below.','retry');
        }
    }
    fileInput.addEventListener('change',()=>{
        if(fileInput.files.length)verify(Array.from(fileInput.files));
        fileInput.value='';
    });
    zone.addEventListener('dragover',e=>{
        if(!e.dataTransfer.types.includes('Files'))return;
        e.preventDefault();e.dataTransfer.dropEffect='copy';zone.classList.add('dl-over');
    });
    zone.addEventListener('dragleave',e=>{
        if(!zone.contains(e.relatedTarget))zone.classList.remove('dl-over');
    });
    zone.addEventListener('drop',e=>{
        e.preventDefault();zone.classList.remove('dl-over');verify(Array.from(e.dataTransfer.files));
    });
}
