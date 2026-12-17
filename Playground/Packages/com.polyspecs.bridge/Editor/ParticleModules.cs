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
        readonly List<(JObject emitter,PS system)> moduleSources=new List<(JObject,PS)>();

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
                {"radius",shape.radius},{"thickness",shape.radiusThickness},{"donut",shape.donutRadius},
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

        static void AtlasSettings(JObject em,PS.TextureSheetAnimationModule atlas)
        {
            em["sheet"]=new JObject{
                {"enabled",atlas.enabled},{"time",(int)atlas.timeMode},{"mode",(int)atlas.mode},
                {"animation",(int)atlas.animation},{"rowMode",(int)atlas.rowMode},{"rowIndex",atlas.rowIndex},
                {"fps",atlas.fps},{"range",V(atlas.speedRange)},{"x",atlas.numTilesX},{"y",atlas.numTilesY}
            };
            em["cycles"]=atlas.cycleCount;
            em["startFrame"]=Range(atlas.startFrame);
            em["frame"]=Range(atlas.frameOverTime);
        }

        static JObject StretchSettings(ParticleSystemRenderer r)=>new JObject{
            {"length",r.lengthScale},{"velocity",r.velocityScale},{"free",r.freeformStretching},{"rotate",r.rotateWithStretchDirection}
        };

        void ScriptedParticleModules(string program)
        {
            if(scripts.UsesEmitterSources)data["surfaceEmission"]=true;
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
            foreach(var (em,ps) in moduleSources){
                var m=ps.main;
                if(Uses("Main")){
                    em["height"]=Range(m.startSizeY);em["depth"]=Range(m.startSizeZ);
                    em["size3D"]=m.startSize3D;
                    em["spinX"]=Range(m.startRotationX);em["spinY"]=Range(m.startRotationY);
                    em["rotate3D"]=m.startRotation3D;
                    em["ringBufferLoopRange"]=V(m.ringBufferLoopRange);
                }
                if(Uses("Shape")&&(!ps.shape.enabled||scripts.UsesEmitterSources))em["shape"]=ParticleShape(ps.shape);
                ParticleMotion(em,ps,Uses("VelocityOverLifetime")&&!ps.velocityOverLifetime.enabled,
                    Uses("ForceOverLifetime")&&!ps.forceOverLifetime.enabled);
                if(Uses("TextureSheetAnimation"))AtlasSettings(em,ps.textureSheetAnimation);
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
                if(renderer&&ps.TryGetComponent(out ParticleSystemRenderer r))
                    em["stretchOptions"]=StretchSettings(r);
            }
        }
    }
}
