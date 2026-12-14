// Build into a sibling folder. A failed build leaves the old manual available
// and a successful one keeps only the new site.
import {existsSync,lstatSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';

function ownOutput(path){
    if(!lstatSync(path).isDirectory()||existsSync(join(path,'.keep')))return false;
    const downloads=join(path,'downloads');
    if(!existsSync(downloads)||!lstatSync(downloads).isDirectory())return false;
    const file=join(downloads,'packages.json');
    if(!existsSync(file)||!lstatSync(file).isFile())return false;
    const data=JSON.parse(readFileSync(file,'utf8'));
    return data.version&&data.bundle==='polyspecs-'+data.version+'.zip'&&
        data.packages?.[0]?.name==='com.polyspecs.bridge';
}

export function stageManual(folder){
    const output=join(folder,'dist');
    if(!lstatSync(folder).isDirectory()||existsSync(output)&&!ownOutput(output))
        throw Error('Unexpected documentation directory. Keep source files outside docs/dist.');
    const stage=mkdtempSync(join(folder,'.site-build-'));
    const next=join(stage,'next'),previous=join(stage,'previous');
    const abort=()=>{
        // Never discard the last successful manual if the swap was interrupted.
        if(existsSync(previous)){
            if(existsSync(output))return;
            renameSync(previous,output);
        }
        rmSync(stage,{recursive:true,force:true});
    };
    process.once('exit',abort);
    const publish=()=>{
        if(!ownOutput(next)||!lstatSync(join(next,'index.html')).isFile())
            throw Error('Incomplete manual');
        if(existsSync(output)){
            if(!ownOutput(output))throw Error('Documentation output changed during the build');
            renameSync(output,previous);
        }
        try{renameSync(next,output)}
        catch(error){abort();throw error}
        process.off('exit',abort);
        rmSync(stage,{recursive:true,force:true});
    };
    return {path:next,publish,abort:()=>{process.off('exit',abort);abort()}};
}
