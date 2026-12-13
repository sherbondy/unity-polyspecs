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
            if(item is PS.MinMaxCurve range)return new JObject{{"$range",Range(range)}};
            if(item is PS.MinMaxGradient ink)return new JObject{{"$paint",Tints(ink)}};
            var p=(PS.Particle)item;
            var c=p.startColor;
            return new JObject{{"$particle",new JArray(V(p.position),V(p.velocity),V(p.animatedVelocity),
                p.remainingLifetime,p.startLifetime,new JArray(c.r,c.g,c.b,c.a),p.randomSeed,V(p.startSize3D),
                V(p.rotation3D),V(p.angularVelocity3D))}};
        }
        static JToken Range(PS.MinMaxCurve c)
        {
            if(c.mode==ParticleSystemCurveMode.Constant)return c.constant;
            if(c.mode==ParticleSystemCurveMode.TwoConstants)return new JArray(c.constantMin,c.constantMax);
            var raw=new JObject{{"factor",c.curveMultiplier}};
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
            if(m.startSize3D)em["height"]=Range(m.startSizeY);
            var gaps=new List<string>();
            if(m.maxParticles>1024)gaps.Add("capacity over 1024");
            if(m.startRotation3D)gaps.Add("3D rotation");
            if(m.simulationSpace==ParticleSystemSimulationSpace.Custom)gaps.Add("custom space");
            if(m.ringBufferMode!=ParticleSystemRingBufferMode.Disabled)gaps.Add("ring buffer");
            if(shape.enabled){
                var type=shape.shapeType.ToString();
                em["shape"]=new JObject{{"type",type},{"scale",V(shape.scale)},{"offset",V(shape.position)},
                    {"rotation",V(Quaternion.Euler(shape.rotation))},{"radius",shape.radius},{"thickness",shape.radiusThickness},
                    {"arc",shape.arc*Mathf.Deg2Rad},{"angle",shape.angle*Mathf.Deg2Rad},{"length",shape.length},
                    {"random",shape.randomDirectionAmount},{"spherical",shape.sphericalDirectionAmount}};
                if(!new[]{"Sphere","Hemisphere","Box","Circle","Cone","ConeVolume","Rectangle","SingleSidedEdge","Donut"}.Contains(type))
                    gaps.Add(type+" shape");
                if(shape.shapeType==ParticleSystemShapeType.Donut)em["shape"]["donut"]=shape.donutRadius;
                if(shape.arcMode!=ParticleSystemShapeMultiModeValue.Random||shape.alignToDirection||shape.randomPositionAmount>0)gaps.Add("shape distribution");
            }
            var cl=system.colorOverLifetime;if(cl.enabled)em["colorLife"]=Tints(cl.color);
            var sl=system.sizeOverLifetime;
            if(sl.enabled){
                em["sizeLife"]=Range(sl.separateAxes?sl.x:sl.size);
                if(sl.separateAxes)em["heightLife"]=Range(sl.y);
            }
            var rl=system.rotationOverLifetime;
            if(rl.enabled){em["rotationLife"]=Range(rl.z);if(rl.separateAxes)gaps.Add("X/Y rotation");}
            var vl=system.velocityOverLifetime;
            if(vl.enabled){
                em["velocity"]=new JArray(Range(vl.x),Range(vl.y),Range(vl.z));
                em["velocityWorld"]=vl.space==ParticleSystemSimulationSpace.World;
                em["radial"]=Range(vl.radial);em["modifier"]=Range(vl.speedModifier);
                if(Nonzero(vl.orbitalX)||Nonzero(vl.orbitalY)||Nonzero(vl.orbitalZ))gaps.Add("orbital velocity");
            }
            var fl=system.forceOverLifetime;
            if(fl.enabled){
                em["force"]=new JArray(Range(fl.x),Range(fl.y),Range(fl.z));
                em["forceWorld"]=fl.space==ParticleSystemSimulationSpace.World;
            }
            if(!live){
                if(system.noise.enabled)ParticleNoise(em,system);
                else disabledNoise.Add((em,system));
            }
            if(system.collision.enabled||system.trigger.enabled)gaps.Add("particle collisions");
            if(system.trails.enabled)gaps.Add("trails");
            if(system.subEmitters.enabled)gaps.Add("sub-emitters");
            if(system.lights.enabled)gaps.Add("lights");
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
                if(m.emitterVelocityMode!=ParticleSystemEmitterVelocityMode.Transform)
                    gaps.Add("emitter velocity from transform");
            }
            if(system.externalForces.enabled)gaps.Add("external force fields");
            if(system.colorBySpeed.enabled||system.sizeBySpeed.enabled||system.rotationBySpeed.enabled||system.lifetimeByEmitterSpeed.enabled)
                gaps.Add("speed-dependent modules");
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
            if(atlas.enabled){
                em["cycles"]=atlas.cycleCount;
                em["startFrame"]=Range(atlas.startFrame);
                em["frame"]=Range(atlas.frameOverTime);
                if(atlas.timeMode==ParticleSystemAnimationTimeMode.FPS)em["fps"]=atlas.fps;
                if(atlas.timeMode==ParticleSystemAnimationTimeMode.Speed)gaps.Add("sheet speed");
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
                        em["row"]=atlas.rowMode==ParticleSystemAnimationRowMode.Random?-1:atlas.rowIndex;
                }
            }
            if(frames.Count==0)frames.Add(new JObject{{"texture",texture?assets.TextureId(texture):null},{"uv",new JArray(0,0,1,1)}});
            em["frames"]=frames;
            if(renderer){
                em["align"]=renderer.alignment.ToString();
                em["mode"]=renderer.renderMode.ToString();
                em["pivot"]=V(renderer.pivot);
                if(renderer.renderMode!=ParticleSystemRenderMode.Billboard&&renderer.renderMode!=ParticleSystemRenderMode.HorizontalBillboard&&
                   renderer.renderMode!=ParticleSystemRenderMode.VerticalBillboard&&renderer.renderMode!=ParticleSystemRenderMode.None)
                    gaps.Add(renderer.renderMode+" drawn as billboards");
            }
            if(live)em["live"]=ParticleSnapshot(system,new PS.Particle[Math.Min(256,m.maxParticles)]);
            node["kind"]="ParticleSystemRenderer";
            node["parts"]=new JArray(new JObject{{"color",V(tint)},{"transparent",true}});
            node["particles"]=em;
            if(gaps.Count>0)report.Warn("PS142",path,"Particle approximations: "+string.Join(", ",gaps.Distinct())+".");
        }
        // In Play Mode Unity simulates all particle modules. Send the visible
        // results and their ages so the Lens can select the corresponding UVs.
        internal static JArray ParticleSnapshot(PS p,PS.Particle[] buffer)
        {
            int count=p.GetParticles(buffer);
            var result=new JArray();
            for(int i=0;i<count;i++){
                var item=buffer[i];var point=item.position;
                var size=item.GetCurrentSize3D(p);var c=item.GetCurrentColor(p);
                result.Add(new JArray(point.x,point.y,point.z,size.x,size.y,item.rotation*Mathf.Deg2Rad,
                    c.r,c.g,c.b,c.a,item.startLifetime-item.remainingLifetime,item.startLifetime,item.randomSeed));
            }
            return result;
        }
    }
}
