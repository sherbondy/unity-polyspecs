using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    public static class ConfettiSetup
    {
        public static Mesh Fold()
        {
            var mesh=new Mesh{name="Folded paper"};
            mesh.vertices=new[]{
                new Vector3(-.5f,-.5f,0),new Vector3(.5f,-.5f,0),new Vector3(.5f,.5f,0),
                new Vector3(-.5f,.5f,0),new Vector3(0,0,-.5f)};
            mesh.uv=new[]{Vector2.zero,Vector2.right,Vector2.one,Vector2.up,new Vector2(.5f,.5f)};
            mesh.triangles=new[]{0,4,1,1,4,2,2,4,3,3,4,0};
            mesh.colors32=new[]{new Color32(115,115,115,255),new Color32(170,170,170,255),
                new Color32(235,235,235,255),new Color32(215,215,215,255),new Color32(255,255,255,255)};
            mesh.RecalculateBounds();mesh.RecalculateNormals();return mesh;
        }

        public static PS Emitter(string name,Mesh shape,Material material)
        {
            var ps=new GameObject(name).AddComponent<PS>();
            ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
            ps.useAutoRandomSeed=false;ps.randomSeed=409;
            var m=ps.main;
            m.loop=true;m.playOnAwake=false;m.duration=1;m.startLifetime=1;m.startSpeed=0;
            m.startSize3D=true;m.startSizeX=.1f;m.startSizeY=.2f;m.startSizeZ=.3f;
            m.startRotation3D=true;m.maxParticles=50;
            m.scalingMode=ParticleSystemScalingMode.Hierarchy;
            var form=ps.shape;form.enabled=false;
            var e=ps.emission;e.enabled=false;
            var collision=ps.collision;
            collision.enabled=true;collision.type=ParticleSystemCollisionType.World;
            collision.mode=ParticleSystemCollisionMode.Collision3D;collision.collidesWith=1<<27;
            collision.radiusScale=.5f;collision.colliderForce=0;collision.minKillSpeed=0;collision.maxKillSpeed=1000;
            collision.bounce=.4f;collision.dampen=.2f;collision.lifetimeLoss=.1f;
            var r=ps.GetComponent<ParticleSystemRenderer>();
            r.renderMode=ParticleSystemRenderMode.Mesh;r.alignment=ParticleSystemRenderSpace.Local;
            r.sharedMaterial=material;r.mesh=shape;
            return ps;
        }
    }
}
