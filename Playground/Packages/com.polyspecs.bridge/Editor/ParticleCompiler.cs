using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        JToken ParticleValue(object item){
            data["particleApi"]=data["particles"]=data["curves"]=true;
            if(item is PS.Burst burst)return new JObject{{"$burst",Bursts(burst)}};
            if(item is PS.MinMaxCurve range)return new JObject{{"$range",Range(range)}};
            if(item is PS.MinMaxGradient ink)return new JObject{{"$paint",Tints(ink)}};
            var p=(PS.Particle)item;
            var c=p.startColor;
            return new JObject{{"$particle",new JArray(V(p.position),V(p.velocity),V(p.animatedVelocity),
                ParticleNumber(p.remainingLifetime),ParticleNumber(p.startLifetime),new JArray(c.r,c.g,c.b,c.a),p.randomSeed,V(p.startSize3D),
                V(p.rotation3D),V(p.angularVelocity3D),V(p.axisOfRotation))}};
        }
        // An infinite lifetime is a supported way to keep a particle alive until
        // Clear or a manual kill. Keep the scene JSON finite and preserve the
        // exact numeric value when MainModule or GetParticles reads it back.
        static JToken ParticleNumber(float value)=>float.IsInfinity(value)
            ?(JToken)new JObject{{"$infinite",value>0?1:-1}}:new JValue(value);
        static JToken Range(PS.MinMaxCurve c)
        {
            if(c.mode==ParticleSystemCurveMode.Constant)return ParticleNumber(c.constant);
            if(c.mode==ParticleSystemCurveMode.TwoConstants)return new JArray(ParticleNumber(c.constantMin),ParticleNumber(c.constantMax));
            var raw=new JObject{{"factor",ParticleNumber(c.curveMultiplier)}};
            if(c.mode==ParticleSystemCurveMode.TwoCurves){
                raw["min"]=CurveData.Curve(c.curveMin);
                raw["max"]=CurveData.Curve(c.curveMax);
            }else raw["max"]=CurveData.Curve(c.curve);
            return raw;
        }
        static JToken Tints(PS.MinMaxGradient c)
        {
            switch(c.mode){
                case ParticleSystemGradientMode.Color:return V(c.color);
                case ParticleSystemGradientMode.TwoColors:return new JObject{{"a",V(c.colorMin)},{"b",V(c.colorMax)}};
                case ParticleSystemGradientMode.TwoGradients:return new JObject{{"a",CurveData.Ramp(c.gradientMin)},{"b",CurveData.Ramp(c.gradientMax)}};
                default:return new JObject{{"a",CurveData.Ramp(c.gradient)},{"random",c.mode==ParticleSystemGradientMode.RandomColor}};
            }
        }
        static JObject Bursts(PS.Burst b)=>new JObject{{"at",b.time},{"count",Range(b.count)},{"cycles",b.cycleCount},
            {"every",b.repeatInterval},{"probability",b.probability}};
        static bool Nonzero(PS.MinMaxCurve range)=>range.mode!=ParticleSystemCurveMode.Constant||range.constant!=0;
        readonly List<(JObject emitter,PS system)> disabledNoise=new List<(JObject,PS)>();
        bool noiseNotice;
        void ParticleNoise(JObject emitter,PS system)
        {
            var n=system.noise;
            emitter["noise"]=new JObject{
                {"enabled",n.enabled},{"separateAxes",n.separateAxes},{"quality",(int)n.quality},
                {"strengthX",Range(n.strengthX)},{"strengthY",Range(n.strengthY)},{"strengthZ",Range(n.strengthZ)},
                {"frequency",n.frequency},{"damping",n.damping},{"scrollSpeed",Range(n.scrollSpeed)},
                {"octaveCount",n.octaveCount},{"octaveMultiplier",n.octaveMultiplier},{"octaveScale",n.octaveScale},
                {"remapEnabled",n.remapEnabled},{"remapX",Range(n.remapX)},{"remapY",Range(n.remapY)},{"remapZ",Range(n.remapZ)},
                {"positionAmount",Range(n.positionAmount)},{"rotationAmount",Range(n.rotationAmount)},{"sizeAmount",Range(n.sizeAmount)}};
            data["turbulence"]=true;
            if(!noiseNotice){
                report.Warn("PS173",system.name,"Particle noise uses a portable curl field. Compare the motion visually. Individual trajectories can differ from Unity.");
                noiseNotice=true;
            }
        }
        void LinkedEmitters(JObject em,PS system,string path)
        {
            var links=system.subEmitters;
            if(!links.enabled&&links.subEmittersCount==0)return;
            data["particleLinks"]=true;
            var rows=new JArray();
            for(int i=0;i<links.subEmittersCount;i++){
                var child=links.GetSubEmitterSystem(i);
                int id=child?Id(child.transform):0;
                if(id!=0&&(child==system||!child.transform.IsChildOf(system.transform))){
                    report.Error("PS142",path,"A sub-emitter must be a separate descendant Particle System.");
                    id=0;
                }
                if(id==0)report.Warn("PS142",path,"Sub-emitter slot "+i+" has no Particle System in this export.");
                rows.Add(new JObject{
                    {"id",id},{"type",(int)links.GetSubEmitterType(i)},{"flags",(int)links.GetSubEmitterProperties(i)},
                    {"chance",links.GetSubEmitterEmitProbability(i)}
                });
            }
            em["subEmitters"]=new JObject{{"enabled",links.enabled},{"slots",rows}};
        }

        void ParticleField(JObject node, ParticleSystemForceField field)
        {
            data["particles"]=data["particleFields"]=data["curves"]=true;
            var cfg=new JObject{
                {"enabled",field.enabled},{"shape",(int)field.shape},
                {"startRange",field.startRange},{"endRange",field.endRange},{"length",field.length},
                {"gravityFocus",field.gravityFocus},{"rotationRandomness",V(field.rotationRandomness)},
                {"multiplyDragByParticleSize",field.multiplyDragByParticleSize},
                {"multiplyDragByParticleVelocity",field.multiplyDragByParticleVelocity},
                {"directionX",Range(field.directionX)},{"directionY",Range(field.directionY)},
                {"directionZ",Range(field.directionZ)},{"gravity",Range(field.gravity)},
                {"rotationSpeed",Range(field.rotationSpeed)},{"rotationAttraction",Range(field.rotationAttraction)},
                {"drag",Range(field.drag)},{"vectorFieldSpeed",Range(field.vectorFieldSpeed)},
                {"vectorFieldAttraction",Range(field.vectorFieldAttraction)}};
            if(field.vectorField)cfg["vectorField"]=VolumeReference(field.vectorField);
            node["field"]=cfg;
        }

        void ParticleForces(JObject em,PS system)
        {
            data["particleFields"]=true;
            var module=system.externalForces;
            var influences=new JArray();
            for(int i=0;i<module.influenceCount;i++){
                var field=module.GetInfluence(i);
                influences.Add(field?Id(field.transform):0);
            }
            em["external"]=new JObject{{"enabled",module.enabled},
                {"multiplierCurve",Range(module.multiplierCurve)},{"influenceMask",module.influenceMask.value},
                {"influenceFilter",(int)module.influenceFilter},{"influences",influences}};
        }

        void ParticleLights(JObject em,PS system,string path)
        {
            data["particleFields"]=true;
            var module=system.lights;
            int light=module.light?(int)Reference(module.light,path)["$id"]:0;
            em["lights"]=new JObject{{"enabled",module.enabled},{"light",light},
                {"ratio",module.ratio},{"useRandomDistribution",module.useRandomDistribution},
                {"useParticleColor",module.useParticleColor},{"sizeAffectsRange",module.sizeAffectsRange},
                {"alphaAffectsIntensity",module.alphaAffectsIntensity},{"maxLights",module.maxLights},
                {"range",Range(module.range)},{"intensity",Range(module.intensity)}};
        }

        void Particles(JObject node,PS system,ParticleSystemRenderer renderer,string path)
        {
            data["curves"]=true;
            data["particles"]=true;
            data["particleStep"]=Time.maximumParticleDeltaTime;
            var m=system.main;var e=system.emission;var shape=system.shape;
            var em=new JObject{
                {"duration",m.duration},{"loop",m.loop},{"auto",m.playOnAwake},{"prewarm",m.prewarm},
                {"delay",Range(m.startDelay)},{"life",Range(m.startLifetime)},{"speed",Range(m.startSpeed)},
                {"size",Range(m.startSizeX)},{"spin",Range(m.startRotationZ)},{"flip",m.flipRotation},
                {"tint",Tints(m.startColor)},{"gravity",Range(m.gravityModifier)},{"speedScale",m.simulationSpeed},
                {"world",m.simulationSpace==ParticleSystemSimulationSpace.World},{"scale",m.scalingMode.ToString()},
                {"unscaled",m.useUnscaledTime},{"capacity",Mathf.Clamp(m.maxParticles,1,1024)},{"stop",m.stopAction.ToString()},
                {"seed",system.useAutoRandomSeed?0:system.randomSeed},{"emitting",e.enabled},
                {"rate",Range(e.rateOverTime)},{"distance",Range(e.rateOverDistance)},
                {"bursts",new JArray(Enumerable.Range(0,e.burstCount).Select(i=>Bursts(e.GetBurst(i))))}
            };
            if(!live){
                moduleSources.Add((node,em,system,path));
                em["cullingMode"]=(int)m.cullingMode;
                if(renderer&&m.cullingMode!=ParticleSystemCullingMode.AlwaysSimulate&&
                    (m.loop||m.cullingMode!=ParticleSystemCullingMode.Automatic))
                    data["particleCull"]=true;
            }
            if(m.gravitySource==ParticleSystemGravitySource.Physics2D)em["gravity2"]=true;
            if(m.emitterVelocityMode==ParticleSystemEmitterVelocityMode.Custom){
                em["motion"]=V(m.emitterVelocity);
            }
            if(m.emitterVelocityMode!=ParticleSystemEmitterVelocityMode.Rigidbody)em["motionMode"]=(int)m.emitterVelocityMode;
            if(m.startSize3D){
                em["size3D"]=true;em["height"]=Range(m.startSizeY);em["depth"]=Range(m.startSizeZ);
            }
            if(m.startRotation3D){
                em["rotate3D"]=true;em["spinX"]=Range(m.startRotationX);em["spinY"]=Range(m.startRotationY);
            }
            var gaps=new List<string>();
            if(m.maxParticles>1024)gaps.Add("capacity over 1024");
            if(m.customSimulationSpace)em["customSpace"]=Id(m.customSimulationSpace);
            if(m.simulationSpace==ParticleSystemSimulationSpace.Custom){
                em["custom"]=true;
                if(!m.customSimulationSpace||em.Value<int>("customSpace")==0)
                    gaps.Add("custom simulation transform outside the export, using local axes");
            }
            if(system.customData.enabled)ParticleCustomData(em,system);
            if(m.ringBufferMode!=ParticleSystemRingBufferMode.Disabled){
                em["ringBufferMode"]=(int)m.ringBufferMode;
                em["ringBufferLoopRange"]=V(m.ringBufferLoopRange);
            }
            if(shape.enabled){
                var type=shape.shapeType.ToString();
                em["shape"]=ParticleShape(shape);
                if(!new[]{"Sphere","SphereShell","Hemisphere","HemisphereShell","Box","BoxShell","BoxEdge","Circle","CircleEdge","Cone","ConeShell","ConeVolume","ConeVolumeShell","Rectangle","SingleSidedEdge","Donut",
                    "Mesh","MeshRenderer","SkinnedMeshRenderer","Sprite","SpriteRenderer"}.Contains(type))
                    gaps.Add(type+" shape");
                if(shape.texture&&!shape.texture.isReadable)gaps.Add("shape texture needs Read/Write enabled");
            }
            var cl=system.colorOverLifetime;if(cl.enabled)em["colorLife"]=Tints(cl.color);
            var sl=system.sizeOverLifetime;
            if(sl.enabled){
                em["sizeLife"]=Range(sl.separateAxes?sl.x:sl.size);
                if(sl.separateAxes){em["heightLife"]=Range(sl.y);em["depthLife"]=Range(sl.z);}
            }
            var rl=system.rotationOverLifetime;
            if(rl.enabled){
                em["rotationLife"]=Range(rl.z);
                if(rl.separateAxes){em["tiltX"]=Range(rl.x);em["tiltY"]=Range(rl.y);}
            }
            ParticleMotion(em,system,system.velocityOverLifetime.enabled,system.forceOverLifetime.enabled);
            if(!live){
                if(system.noise.enabled)ParticleNoise(em,system);
                else disabledNoise.Add((em,system));
            }
            ParticleContacts(em,system,gaps);
            if(live&&system.trails.enabled)gaps.Add("trails reconstructed from streamed particle positions");
            if(Standalone)LinkedEmitters(em,system,path);
            if(Standalone&&(system.lights.enabled||system.lights.light)){
                ParticleLights(em,system,path);
                if(system.lights.enabled)gaps.Add("particle lights use the forward light budget");
            }
            var limit=system.limitVelocityOverLifetime;
            if(limit.enabled){
                em["limit"]=new JObject{
                    {"enabled",true},{"axes",limit.separateAxes},{"world",limit.space==ParticleSystemSimulationSpace.World},
                    {"dampen",limit.dampen},{"speed",Range(limit.limit)},{"drag",Range(limit.drag)},
                    {"bySize",limit.multiplyDragByParticleSize},{"bySpeed",limit.multiplyDragByParticleVelocity}};
                if(limit.separateAxes)em["limit"]["each"]=new JArray(Range(limit.limitX),Range(limit.limitY),Range(limit.limitZ));
            }
            var inherited=system.inheritVelocity;
            if(inherited.enabled&&m.simulationSpace==ParticleSystemSimulationSpace.World){
                em["inherit"]=new JObject{{"enabled",true},{"mode",(int)inherited.mode},{"curve",Range(inherited.curve)}};
                if(m.emitterVelocityMode==ParticleSystemEmitterVelocityMode.Rigidbody&&!system.GetComponentInParent<Rigidbody>()&&!system.GetComponentInParent<Rigidbody2D>())
                    em["motionMode"]=(int)ParticleSystemEmitterVelocityMode.Transform;
            }
            if(Standalone&&system.externalForces.enabled){
                ParticleForces(em,system);
                gaps.Add("external force integration and field falloff");
            }
            var colorSpeed=system.colorBySpeed;
            if(colorSpeed.enabled)em["colorSpeed"]=new JObject{{"range",V(colorSpeed.range)},{"tint",Tints(colorSpeed.color)}};
            var sizeSpeed=system.sizeBySpeed;
            if(sizeSpeed.enabled)em["sizeSpeed"]=new JObject{{"range",V(sizeSpeed.range)},
                {"x",Range(sizeSpeed.x)},{"y",Range(sizeSpeed.separateAxes?sizeSpeed.y:sizeSpeed.x)},
                {"z",Range(sizeSpeed.separateAxes?sizeSpeed.z:sizeSpeed.x)},{"separateAxes",sizeSpeed.separateAxes}};
            var rotateSpeed=system.rotationBySpeed;
            if(rotateSpeed.enabled)em["rotationSpeed"]=new JObject{{"range",V(rotateSpeed.range)},
                {"x",Range(rotateSpeed.x)},{"y",Range(rotateSpeed.y)},{"z",Range(rotateSpeed.z)},{"separateAxes",rotateSpeed.separateAxes}};
            var lifetime=system.lifetimeByEmitterSpeed;
            if(lifetime.enabled)em["lifeSpeed"]=new JObject{{"range",V(lifetime.range)},{"curve",Range(lifetime.curve)}};
            var mat=renderer?renderer.sharedMaterial:null;
            Texture texture=null;Color tint=Color.white;
            if(mat){
                foreach(string key in new[]{"_BaseMap","_MainTex","_BaseTex"})if(mat.HasProperty(key)&&(texture=mat.GetTexture(key)))break;
                foreach(string key in new[]{"_BaseColor","_Color","_TintColor"})if(mat.HasProperty(key)){tint=mat.GetColor(key);break;}
                if(node["paint"]!=null)tint=Color.white;
                else if(mat.shader&&mat.shader.name.StartsWith("Shader Graphs/"))gaps.Add("custom shader");
            }
            var atlas=system.textureSheetAnimation;
            var frames=new JArray();
            var image=new JObject{{"texture",texture?assets.TextureId(texture):null},{"uv",new JArray(0,0,1,1)}};
            if(atlas.enabled){
                AtlasSettings(em,atlas);
                if(atlas.timeMode==ParticleSystemAnimationTimeMode.FPS)em["fps"]=atlas.fps;
                if(atlas.timeMode==ParticleSystemAnimationTimeMode.Speed)em["sheetRange"]=V(atlas.speedRange);
                if(atlas.mode==ParticleSystemAnimationMode.Sprites){
                    for(int j=0;j<atlas.spriteCount;j++){
                        var s=atlas.GetSprite(j);
                        if(!s){gaps.Add("missing frame");continue;}
                        var uv=UnityEngine.Sprites.DataUtility.GetOuterUV(s);
                        frames.Add(new JObject{{"texture",assets.TextureId(s.texture)},{"uv",new JArray(uv.x,uv.y,uv.z,uv.w)}});
                    }
                }
                else{
                    em["tiles"]=new JArray(atlas.numTilesX,atlas.numTilesY);
                    if(atlas.animation==ParticleSystemAnimationType.SingleRow)
                        em["row"]=atlas.rowMode==ParticleSystemAnimationRowMode.Random?-1:
                            atlas.rowMode==ParticleSystemAnimationRowMode.MeshIndex?-2:atlas.rowIndex;
                }
            }
            if(frames.Count==0)frames.Add(image);
            else em["image"]=image;
            em["frames"]=frames;
            if(renderer){
                em["align"]=renderer.alignment.ToString();
                em["mode"]=renderer.renderMode.ToString();
                em["pivot"]=V(renderer.pivot);
                if(renderer.normalDirection!=1)em["normalDirection"]=renderer.normalDirection;
                if(!renderer.allowRoll)em["allowRoll"]=false;
                if(!renderer.applyActiveColorSpace)em["applyActiveColorSpace"]=false;
                if(renderer.cameraVelocityScale!=0){
                    em["cameraVelocityScale"]=renderer.cameraVelocityScale;
                    if(Standalone)scripts.RequireViewHistory();
                }
                if(!renderer.enableGPUInstancing)em["enableGPUInstancing"]=false;
                if(renderer.minParticleSize!=0)em["minParticleSize"]=renderer.minParticleSize;
                if(renderer.maxParticleSize!=.5f)em["maxParticleSize"]=renderer.maxParticleSize;
                if(renderer.shadowBias!=0)em["shadowBias"]=renderer.shadowBias;
                if(renderer.sortingFudge!=0)em["sortingFudge"]=renderer.sortingFudge;
                if(renderer.maskInteraction!=SpriteMaskInteraction.None){
                    SortingCatalog();
                    data["spriteMasks"]=true;
                    node["maskInteraction"]=(int)renderer.maskInteraction;
                }
                ParticleStreams(em,renderer,false);
                if(em.Value<bool>("customStreams")&&((JArray)em["streams"]).Any(x=>(int)x>4))
                    gaps.Add("extra vertex channels are available to BakeMesh, not custom GPU shaders");
                if(renderer.flip!=Vector3.zero)em["flipUV"]=V(renderer.flip);
                if(renderer.sortMode!=ParticleSystemSortMode.None)em["particleSort"]=(int)renderer.sortMode;
                if(renderer.renderMode==ParticleSystemRenderMode.Mesh)ParticleModels(em,renderer,gaps);
                else if(renderer.renderMode==ParticleSystemRenderMode.Stretch){
                    em["stretch"]=StretchSettings(renderer);
                    if(!Standalone&&renderer.cameraVelocityScale!=0)gaps.Add("stretch from editor camera motion");
                }
                else if(renderer.renderMode!=ParticleSystemRenderMode.Billboard&&renderer.renderMode!=ParticleSystemRenderMode.HorizontalBillboard&&
                   renderer.renderMode!=ParticleSystemRenderMode.VerticalBillboard&&renderer.renderMode!=ParticleSystemRenderMode.None)
                    gaps.Add(renderer.renderMode+" drawn as billboards");
            }
            if(live)em["live"]=ParticleSnapshot(system,new PS.Particle[Math.Min(256,m.maxParticles)]);
            node["kind"]="ParticleSystemRenderer";
            node["parts"]=new JArray(new JObject{{"color",V(tint)},{"transparent",true}});
            node["particles"]=em;
            if(system.trails.enabled)ParticleTrails(node,em,system,renderer,path);
            if(gaps.Count>0)report.Warn("PS142",path,"Particle approximations: "+string.Join(", ",gaps.Distinct())+".");
        }
        // In Play Mode Unity simulates all particle modules. Send the visible
        // results and their ages so the Lens can select the corresponding UVs.
        internal static JArray ParticleSnapshot(PS p,PS.Particle[] buffer)
        {
            int count=p.GetParticles(buffer);
            var result=new JArray();
            var renderer=p.GetComponent<ParticleSystemRenderer>();
            bool model=renderer&&renderer.renderMode==ParticleSystemRenderMode.Mesh;
            bool extra=model||renderer&&renderer.renderMode==ParticleSystemRenderMode.Stretch||
                p.main.startRotation3D||p.rotationOverLifetime.separateAxes||p.rotationBySpeed.separateAxes||
                p.textureSheetAnimation.enabled&&p.textureSheetAnimation.timeMode==ParticleSystemAnimationTimeMode.Speed;
            for(int i=0;i<count;i++){
                var item=buffer[i];var point=item.position;
                var size=item.GetCurrentSize3D(p);var c=item.GetCurrentColor(p);
                var row=new JArray(point.x,point.y,point.z,size.x,size.y,item.rotation*Mathf.Deg2Rad,
                    c.r,c.g,c.b,c.a,float.IsPositiveInfinity(item.startLifetime)?0:item.startLifetime-item.remainingLifetime,
                    ParticleNumber(item.startLifetime),item.randomSeed);
                if(extra){
                    var angles=item.rotation3D*Mathf.Deg2Rad;
                    var speed=item.totalVelocity;
                    row.Add(size.z);row.Add(angles.x);row.Add(angles.y);
                    row.Add(speed.x);row.Add(speed.y);row.Add(speed.z);
                    row.Add(model?item.GetMeshIndex(p):0);
                }
                result.Add(row);
            }
            return result;
        }
    }
}
