using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Only keep dormant settings if the compiled program can read or
        // enable the module. Unity remembers them across an enabled toggle.
        readonly List<(JObject node,JObject emitter,PS system,string path)> moduleSources=new List<(JObject,JObject,PS,string)>();

        static void ParticleMotion(JObject em,PS system,bool velocity,bool force)
        {
            if(velocity){
                var v=system.velocityOverLifetime;
                em["velocity"]=new JArray(Range(v.x),Range(v.y),Range(v.z));
                em["velocityWorld"]=v.space==ParticleSystemSimulationSpace.World;
                em["velocityOn"]=v.enabled;
                em["radial"]=Range(v.radial);em["modifier"]=Range(v.speedModifier);
                if(!v.enabled||Nonzero(v.orbitalX)||Nonzero(v.orbitalY)||Nonzero(v.orbitalZ))
                    em["orbit"]=new JArray(Range(v.orbitalX),Range(v.orbitalY),Range(v.orbitalZ));
                if(!v.enabled||Nonzero(v.orbitalOffsetX)||Nonzero(v.orbitalOffsetY)||Nonzero(v.orbitalOffsetZ))
                    em["orbitCenter"]=new JArray(Range(v.orbitalOffsetX),Range(v.orbitalOffsetY),Range(v.orbitalOffsetZ));
            }
            if(force){
                var f=system.forceOverLifetime;
                em["force"]=new JArray(Range(f.x),Range(f.y),Range(f.z));
                em["forceWorld"]=f.space==ParticleSystemSimulationSpace.World;
                em["forceOn"]=f.enabled;
                em["forceRandom"]=f.randomized;
            }
        }

        JObject ParticleShape(PS.ShapeModule shape)
        {
            var row=new JObject{
                {"type",shape.shapeType.ToString()},{"enabled",shape.enabled},
                {"scale",V(shape.scale)},{"offset",V(shape.position)},{"rotation",V(Quaternion.Euler(shape.rotation))},
                {"rotationDegrees",V(shape.rotation)},
                {"boxThickness",V(shape.boxThickness)},{"radius",shape.radius},{"thickness",shape.radiusThickness},{"donut",shape.donutRadius},
                {"arc",shape.arc*Mathf.Deg2Rad},{"angle",shape.angle*Mathf.Deg2Rad},{"length",shape.length},
                {"random",shape.randomDirectionAmount},{"spherical",shape.sphericalDirectionAmount},
                {"scatter",shape.randomPositionAmount},{"align",shape.alignToDirection},
                {"arcMode",(int)shape.arcMode},{"arcSpread",shape.arcSpread},{"arcSpeed",Range(shape.arcSpeed)},
                {"radiusMode",(int)shape.radiusMode},{"radiusSpread",shape.radiusSpread},{"radiusSpeed",Range(shape.radiusSpeed)}
            };
            if(!Standalone)return row;
            bool mesh=shape.shapeType is ParticleSystemShapeType.Mesh or ParticleSystemShapeType.MeshRenderer or
                ParticleSystemShapeType.SkinnedMeshRenderer or ParticleSystemShapeType.Sprite or ParticleSystemShapeType.SpriteRenderer;
            if(mesh||shape.mesh||shape.meshRenderer||shape.skinnedMeshRenderer||shape.sprite||shape.spriteRenderer||scripts.UsesEmitterSources){
                data["surfaceEmission"]=true;
                row["meshShapeType"]=(int)shape.meshShapeType;
                row["meshSpawnMode"]=(int)shape.meshSpawnMode;
                row["meshSpawnSpeed"]=Range(shape.meshSpawnSpeed);
                row["meshSpawnSpread"]=shape.meshSpawnSpread;
                row["meshMaterialIndex"]=shape.meshMaterialIndex;
                row["useMeshMaterialIndex"]=shape.useMeshMaterialIndex;
                row["useMeshColors"]=shape.useMeshColors;
                row["normalOffset"]=shape.normalOffset;
                if(shape.mesh)row["mesh"]=new JObject{{"$mesh",EditableId(shape.mesh,shape.mesh.name)}};
                if(shape.sprite)row["sprite"]=new JObject{{"$sprite",assets.SpriteId(shape.sprite)}};
                if(shape.meshRenderer)row["meshRenderer"]=Id(shape.meshRenderer.transform);
                if(shape.skinnedMeshRenderer)row["skinnedMeshRenderer"]=Id(shape.skinnedMeshRenderer.transform);
                if(shape.spriteRenderer)row["spriteRenderer"]=Id(shape.spriteRenderer.transform);
            }
            if(shape.texture||scripts.UsesEmitterSources){
                row["textureClipChannel"]=(int)shape.textureClipChannel;
                row["textureClipThreshold"]=shape.textureClipThreshold;
                row["textureColorAffectsParticles"]=shape.textureColorAffectsParticles;
                row["textureAlphaAffectsParticles"]=shape.textureAlphaAffectsParticles;
                row["textureBilinearFiltering"]=shape.textureBilinearFiltering;
                row["textureUVChannel"]=shape.textureUVChannel;
                if(shape.texture&&shape.texture.isReadable){
                    data["surfaceEmission"]=data["pixels"]=true;
                    row["texture"]=new JObject{{"$texture",assets.TextureId(shape.texture)}};
                }
            }
            return row;
        }

        void ParticleSprites(JObject em,PS ps)
        {
            var atlas=ps.textureSheetAnimation;
            AtlasSettings(em,atlas);
            var slots=new JArray();
            var frames=new JArray();
            for(int i=0;i<atlas.spriteCount;i++){
                var sprite=atlas.GetSprite(i);
                int id=assets.SpriteId(sprite);
                slots.Add(id);
                if(id<0)continue;
                var uv=UnityEngine.Sprites.DataUtility.GetOuterUV(sprite);
                var coords=new JArray(uv.x,uv.y,uv.z,uv.w);
                assets.sprites[id]["particleUV"]=coords;
                frames.Add(new JObject{{"texture",assets.TextureId(sprite.texture)},{"uv",coords}});
            }
            em["sheet"]["slots"]=slots;
            if(atlas.mode==ParticleSystemAnimationMode.Sprites&&frames.Count>0)em["frames"]=frames;
        }

        static void AtlasSettings(JObject em,PS.TextureSheetAnimationModule atlas)
        {
            em["sheet"]=new JObject{
                {"enabled",atlas.enabled},{"time",(int)atlas.timeMode},{"mode",(int)atlas.mode},
                {"animation",(int)atlas.animation},{"rowMode",(int)atlas.rowMode},{"rowIndex",atlas.rowIndex},
                {"uvChannelMask",(int)atlas.uvChannelMask},{"fps",atlas.fps},{"range",V(atlas.speedRange)},{"x",atlas.numTilesX},{"y",atlas.numTilesY}
            };
            em["cycles"]=atlas.cycleCount;
            em["startFrame"]=Range(atlas.startFrame);
            em["frame"]=Range(atlas.frameOverTime);
        }

        static JObject StretchSettings(ParticleSystemRenderer r)=>new JObject{
            {"length",r.lengthScale},{"velocity",r.velocityScale},{"free",r.freeformStretching},{"rotate",r.rotateWithStretchDirection}
        };

        void ParticleCustomData(JObject em,PS ps)
        {
            var custom=ps.customData;
            em["customEnabled"]=custom.enabled;
            var channels=new JArray();
            foreach(var key in new[]{ParticleSystemCustomData.Custom1,ParticleSystemCustomData.Custom2}){
                var values=new JArray();
                for(int i=0;i<4;i++)values.Add(Range(custom.GetVector(key,i)));
                channels.Add(new JObject{
                    {"mode",(int)custom.GetMode(key)},{"count",custom.GetVectorComponentCount(key)},
                    {"values",values},{"color",Tints(custom.GetColor(key))}
                });
            }
            em["customChannels"]=channels;
        }

        static void ParticleStreams(JObject raw,ParticleSystemRenderer renderer,bool tail)
        {
            var streams=new List<ParticleSystemVertexStream>();
            if(tail)renderer.GetActiveTrailVertexStreams(streams);
            else renderer.GetActiveVertexStreams(streams);
            // Explicitly choosing the standard list also changes how Unity
            // generates trail tangents. Preserve the inspector toggle.
            using var state=new UnityEditor.SerializedObject(renderer);
            var flag=state.FindProperty(tail?"m_UseCustomTrailVertexStreams":"m_UseCustomVertexStreams");
            bool custom=flag?.boolValue??(streams.Count!=4||!streams.TrueForAll(x=>x==ParticleSystemVertexStream.Position||
                x==ParticleSystemVertexStream.Normal||x==ParticleSystemVertexStream.Color||x==ParticleSystemVertexStream.UV));
            if(tail||custom)raw["streams"]=new JArray(streams.ConvertAll(x=>(int)x));
            if(custom)raw["customStreams"]=true;
        }

        void ParticleTrails(JObject node,JObject em,PS ps,ParticleSystemRenderer renderer,string path)
        {
            data["particleTrails"]=true;
            var t=ps.trails;
            var raw=new JObject{
                {"enabled",t.enabled},{"mode",(int)t.mode},{"ratio",t.ratio},{"lifetime",Range(t.lifetime)},
                {"minVertexDistance",t.minVertexDistance},{"textureMode",(int)t.textureMode},{"textureScale",V(t.textureScale)},
                {"worldSpace",t.worldSpace},{"dieWithParticles",t.dieWithParticles},{"sizeAffectsWidth",t.sizeAffectsWidth},
                {"sizeAffectsLifetime",t.sizeAffectsLifetime},{"inheritParticleColor",t.inheritParticleColor},
                {"colorOverLifetime",Tints(t.colorOverLifetime)},{"widthOverTrail",Range(t.widthOverTrail)},
                {"colorOverTrail",Tints(t.colorOverTrail)},{"generateLightingData",t.generateLightingData},
                {"ribbonCount",t.ribbonCount},{"shadowBias",t.shadowBias},
                {"splitSubEmitterRibbons",t.splitSubEmitterRibbons},{"attachRibbonsToTransform",t.attachRibbonsToTransform}
            };
            em["trails"]=raw;
            if(!renderer)return;
            ParticleStreams(raw,renderer,true);
            var material=renderer.trailMaterial;
            if(!material){
                if(t.enabled)report.Warn("PS142",path,"Assign a trail material in the Particle System Renderer. Trails without a material have no visible surface.");
                return;
            }
            var surface=assets.Surface(material,path,true);
            surface["transparent"]=true;
            ((JArray)node["parts"]).Add(surface);
            if(t.enabled&&(surface.Value<bool>("lit")||surface["blend"]!=null))
                report.Warn("PS142",path,"Check the particle trail material. The Lens draws its texture and vertex colors with transparent unlit blending.");
        }

        void ScriptedParticleModules(string program)
        {
            if(scripts.Creates("ParticleSystemForceField")||program.Contains("ParticleSystemForceField")||
                program.Contains("ParticleSystem+ExternalForcesModule")||program.Contains("ParticleSystem+LightsModule")||
                program.Contains("\"get_externalForces\"")||program.Contains("\"get_lights\""))data["particleFields"]=true;
            if(scripts.UsesEmitterSources)data["surfaceEmission"]=true;
            if(program.Contains("ParticleSystem+TriggerModule")||program.Contains("\"get_trigger\"")||
                program.Contains("TriggerParticles"))data["particleTriggers"]=true;
            if(program.Contains("ParticleSystem+SubEmittersModule")||program.Contains("\"get_subEmitters\"")||
                program.Contains("\"TriggerSubEmitter\""))data["particleLinks"]=true;
            bool trail=program.Contains("ParticleSystem+Trail")||program.Contains("\"get_trails\"")||program.Contains("\"GetTrails\"")||
                program.Contains("\"SetTrails\"")||program.Contains("SetParticlesAndTrails")||program.Contains("trailMaterial")||
                program.Contains("VertexStreams")||program.Contains("BakeTrailsMesh")||program.Contains("BakeTrailsTexture")||
                (program.Contains("\"ParticleSystemRenderer\"")&&(program.Contains("\"BakeMesh\"")||program.Contains("\"BakeTexture\"")));
            if(trail)data["particleTrails"]=true;
            bool models=program.Contains("\"ParticleSystemRenderer\"")&&
                (program.Contains("\"get_mesh\"")||program.Contains("\"set_mesh\"")||
                 program.Contains("Meshes\"")||program.Contains("MeshWeightings\"")||
                 program.Contains("meshDistribution\"")||program.Contains("meshCount\"")||
                 program.Contains("\"set_renderMode\""));
            if(models)data["particleModels"]=true;
            if(moduleSources.Count==0)return;
            // All emitters share the same reachable program. Inspect each
            // module once, including those dormant on every authored system.
            var modules=new Dictionary<string,bool>(System.StringComparer.Ordinal);
            bool Uses(string module)
            {
                if(modules.TryGetValue(module,out bool used))return used;
                return modules[module]=program.Contains("ParticleSystem+"+module+"Module")||
                    program.Contains("\"get_"+char.ToLowerInvariant(module[0])+module.Substring(1)+"\"");
            }
            bool renderer=program.Contains("\"ParticleSystemRenderer\"");
            foreach(var (node,em,ps,path) in moduleSources){
                if(trail&&em["trails"]==null)ParticleTrails(node,em,ps,ps.GetComponent<ParticleSystemRenderer>(),path);
                var m=ps.main;
                if(Uses("ExternalForces")&&em["external"]==null)ParticleForces(em,ps);
                if(Uses("Lights")&&em["lights"]==null)ParticleLights(em,ps,path);
                if(Uses("CustomData")&&em["customChannels"]==null)ParticleCustomData(em,ps);
                if(Uses("Collision")||Uses("Trigger")){
                    // A script can enable a module after startup. Preserve
                    // configured planes, trigger filters and collision data.
                    var gaps=new List<string>();
                    ParticleContacts(em,ps,gaps,Uses("Collision"),Uses("Trigger"));
                    if(gaps.Count>0)report.Warn("PS142",path,"Particle approximations: "+string.Join(", ",gaps)+".");
                }
                if(Uses("Main")||program.Contains("\"get_startRotation3D\"")||program.Contains("\"set_startRotation3D\"")){
                    em["height"]=Range(m.startSizeY);em["depth"]=Range(m.startSizeZ);
                    em["size3D"]=m.startSize3D;
                    em["spinX"]=Range(m.startRotationX);em["spinY"]=Range(m.startRotationY);
                    em["rotate3D"]=m.startRotation3D;
                    em["ringBufferLoopRange"]=V(m.ringBufferLoopRange);
                }
                if(Uses("Shape")&&(!ps.shape.enabled||scripts.UsesEmitterSources))em["shape"]=ParticleShape(ps.shape);
                ParticleMotion(em,ps,Uses("VelocityOverLifetime")&&!ps.velocityOverLifetime.enabled,
                    Uses("ForceOverLifetime")&&!ps.forceOverLifetime.enabled);
                if(Uses("TextureSheetAnimation"))ParticleSprites(em,ps);
                if(Uses("SizeOverLifetime")){
                    var size=ps.sizeOverLifetime;
                    em["sizeOn"]=size.enabled;em["sizeAxes"]=size.separateAxes;
                    em["sizeLife"]=Range(size.x);em["heightLife"]=Range(size.y);em["depthLife"]=Range(size.z);
                }
                if(Uses("RotationOverLifetime")){
                    var spin=ps.rotationOverLifetime;
                    em["rotationOn"]=spin.enabled;em["rotationAxes"]=spin.separateAxes;
                    em["rotationLife"]=Range(spin.z);em["tiltX"]=Range(spin.x);em["tiltY"]=Range(spin.y);
                }
                if(Uses("ColorOverLifetime")){
                    em["colorOn"]=ps.colorOverLifetime.enabled;em["colorLife"]=Tints(ps.colorOverLifetime.color);
                }
                if(Uses("ColorBySpeed")){
                    var color=ps.colorBySpeed;
                    em["colorSpeed"]=new JObject{{"enabled",color.enabled},{"range",V(color.range)},{"tint",Tints(color.color)}};
                }
                if(Uses("SizeBySpeed")){
                    var size=ps.sizeBySpeed;
                    em["sizeSpeed"]=new JObject{{"enabled",size.enabled},{"range",V(size.range)},{"separateAxes",size.separateAxes},
                        {"x",Range(size.x)},{"y",Range(size.y)},{"z",Range(size.z)}};
                }
                if(Uses("RotationBySpeed")){
                    var spin=ps.rotationBySpeed;
                    em["rotationSpeed"]=new JObject{{"enabled",spin.enabled},{"range",V(spin.range)},{"separateAxes",spin.separateAxes},
                        {"x",Range(spin.x)},{"y",Range(spin.y)},{"z",Range(spin.z)}};
                }
                if(Uses("LifetimeByEmitterSpeed")){
                    var life=ps.lifetimeByEmitterSpeed;
                    em["lifeSpeed"]=new JObject{{"enabled",life.enabled},{"range",V(life.range)},{"curve",Range(life.curve)}};
                }
                if(Uses("InheritVelocity")){
                    var inherited=ps.inheritVelocity;
                    em["inherit"]=new JObject{{"enabled",inherited.enabled},{"mode",(int)inherited.mode},{"curve",Range(inherited.curve)}};
                }
                if(Uses("LimitVelocityOverLifetime")){
                    var limit=ps.limitVelocityOverLifetime;
                    em["limit"]=new JObject{
                        {"enabled",limit.enabled},{"axes",limit.separateAxes},{"world",limit.space==ParticleSystemSimulationSpace.World},
                        {"dampen",limit.dampen},{"speed",Range(limit.limit)},{"drag",Range(limit.drag)},
                        {"bySize",limit.multiplyDragByParticleSize},{"bySpeed",limit.multiplyDragByParticleVelocity},
                        {"each",new JArray(Range(limit.limitX),Range(limit.limitY),Range(limit.limitZ))}};
                }
                if(renderer&&ps.TryGetComponent(out ParticleSystemRenderer r)){
                    em["stretchOptions"]=StretchSettings(r);
                    if(models){
                        em["weighted"]=r.meshDistribution==ParticleSystemMeshDistribution.NonUniformRandom;
                        var meshes=new Mesh[r.meshCount];
                        var weights=new float[meshes.Length];
                        var all=new JArray();
                        if(meshes.Length>0){
                            int count=r.GetMeshes(meshes),length=r.GetMeshWeightings(weights);
                            for(int i=0;i<count;i++){
                                var raw=new JObject{{"weight",i<length?weights[i]:1f}};
                                if(meshes[i])raw["source"]=new JObject{{"$mesh",EditableId(meshes[i],path)}};
                                all.Add(raw);
                            }
                        }
                        em["models"]=all;
                    }
                }
            }
        }
    }
}
