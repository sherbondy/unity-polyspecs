// Reproduce the two C# migrations required to open the pinned validation
// projects in Unity 6.7. This tool is independent of the PolySpecs packages.
// Always operate on disposable, closed project copies.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,realpathSync,statSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const digest=b=>createHash('sha256').update(b).digest('hex');
const hashFile=f=>digest(readFileSync(f));
const files={
    Stations:'Assets/XRI_Examples/SocketInteractors/Scripts/KeyLockSystem/Keychain.cs',
    Warriors:'Assets/RenderPipeline/RenderPasses/KawaseBlur.cs'
};

function graph(source){
    const imports='using UnityEngine.Rendering.Universal;';
    const first=source.indexOf('        string profilerTag;');
    const last=source.indexOf('\n    }\n\n    CustomRenderPass scriptablePass;',first);
    assert(first>0&&last>first);
    const renderer=`        public override void RecordRenderGraph(RenderGraph graph, ContextContainer frame)
        {
            var data = frame.Get<UniversalResourceData>();
            if (blurMaterial == null || data.isActiveTargetBackBuffer) return;
            var src = data.activeColorTexture;
            var full = graph.GetTextureDesc(src);
            full.clearBuffer = false;
            full.depthBufferBits = DepthBits.None;
            full.msaaSamples = MSAASamples.None;
            var reduced = full;
            var divisor = Mathf.Max(1, downsample);
            reduced.width = Mathf.Max(1, full.width / divisor);
            reduced.height = Mathf.Max(1, full.height / divisor);
            reduced.colorFormat = UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm;
            int count = Mathf.Max(passes, 2);
            for (int i = 0; i < count; i++)
            {
                bool last = i == count - 1;
                var desc = last && copyToFramebuffer ? full : reduced;
                desc.name = "Blur stage " + i;
                var dst = graph.CreateTexture(desc);
                var properties = new MaterialPropertyBlock();
                properties.SetFloat("_offset", i == 0 ? 1.5f : 0.5f + i);
                var blit = new RenderGraphUtils.BlitMaterialParameters(src, dst, blurMaterial, 0,
                    properties, RenderGraphUtils.FullScreenGeometryType.Mesh, Shader.PropertyToID("_MainTex"));
                if (!last || copyToFramebuffer)
                    graph.AddBlitPass(blit, desc.name);
                else
                {
                    using var builder = graph.AddBlitPass(blit, desc.name, true);
                    builder.SetGlobalTextureAfterPass(dst, Shader.PropertyToID(targetName));
                }
                src = dst;
            }
            if (copyToFramebuffer) data.cameraColor = src;
        }`;
    return (source.slice(0,first)+renderer+source.slice(last))
        .replace(imports,imports+'\nusing UnityEngine.Rendering.RenderGraphModule;\nusing UnityEngine.Rendering.RenderGraphModule.Util;')
        .replace('new CustomRenderPass("KawaseBlur")','new CustomRenderPass')
        .replace('blurMaterial = settings.blurMaterial,','requiresIntermediateTexture = true,\n            blurMaterial = settings.blurMaterial,')
        .replace('        //scriptablePass.Setup(renderer.cameraColorTargetHandle);\n','');
}

export function migratedSource(name,source){
    assert(Object.hasOwn(files,name));
    const file=files[name];
    const lock=JSON.parse(readFileSync('Validation/'+name.toLowerCase()+'.lock.json'));
    if(digest(source)===lock.migrations[file])return source;
    assert.equal(digest(source),lock.files[file],'Use an unmodified copy of '+file+' at '+lock.commit);
    const next=name==='Stations'?source.replaceAll('HashSet<int>','HashSet<EntityId>').replaceAll('GetInstanceID()','GetEntityId()'):graph(source);
    assert.equal(digest(next),lock.migrations[file],'Unexpected migration result for '+file);
    return next;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [name,mode,...rest]=process.argv.slice(2);
    assert(Object.hasOwn(files,name)&&[undefined,'--apply'].includes(mode)&&!rest.length,
        'Use node tools/upgrade-fixture.mjs Stations|Warriors [--apply]');
    const lab=resolve('.work/Unity67',name);
    const file=join(lab,files[name]);
    assert.equal(realpathSync(file),file);
    assert(statSync(file).isFile());
    const original=readFileSync(file,'utf8');
    const next=migratedSource(name,original);
    if(next===original)console.log(name,'already matches the 6.7 reference');
    else if(!mode)console.log(name,'verified original and proposed migration. Repeat with --apply on the private copy.');
    else{
        assert(!existsSync(join(lab,'Temp/UnityLockfile')),'Close the project first');
        const temp=file+'.upgrade';
        writeFileSync(temp,next,{flag:'wx',mode:statSync(file).mode});
        assert.equal(hashFile(file),digest(original),'Source changed during preparation');
        assert.equal(hashFile(temp),digest(next));
        renameSync(temp,file);
        console.log(name,'migrated',files[name],hashFile(file));
    }
}
