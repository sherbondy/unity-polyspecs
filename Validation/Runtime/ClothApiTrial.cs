using System.Collections.Generic;
using UnityEngine;

// Query and edit the real serialized component, including value copies,
// property limits, virtual particles, collision filters and fading.
public sealed class ClothApiTrial : MonoBehaviour
{
    public Cloth cloth, capsule, sphere;
    public int step, count;
    public float[] samples=new float[1536];
    void Push(float n) { samples[count++]=n; }
    void Push(bool p) { Push(p?1:0); }
    void Point(Vector3 p) { Push(p.x); Push(p.y); Push(p.z); }
    void Settings()
    {
        var c=cloth;
        Push(c.sleepThreshold);Push(c.bendingStiffness);Push(c.stretchingStiffness);Push(c.damping);
        Point(c.externalAcceleration);Point(c.randomAcceleration);
        Push(c.useGravity);Push(c.enabled);Push(c.friction);Push(c.collisionMassScale);
        Push(c.enableContinuousCollision);Push(c.useVirtualParticles);
        Push(c.worldVelocityScale);Push(c.worldAccelerationScale);
        Push(c.clothSolverFrequency);Push(c.useTethers);Push(c.stiffnessFrequency);
        Push(c.selfCollisionDistance);Push(c.selfCollisionStiffness);
        Point(Physics.clothGravity);Push(Physics.interCollisionDistance);Push(Physics.interCollisionStiffness);
        Push(Physics.interCollisionSettingsToggle);
    }
    void Start()
    {
        var c=cloth;
        Settings();
        Push(c.GetComponent<Cloth>()==c);Push(c.GetComponent<SkinnedMeshRenderer>()!=null);
        var caps=capsule.capsuleColliders;
        Push(caps.Length);Push(c.capsuleColliders.Length);
        c.capsuleColliders=caps;
        Push(c.capsuleColliders[0]==caps[0]);
        caps[0]=null;Push(c.capsuleColliders[0]!=null);
        c.capsuleColliders=new CapsuleCollider[0];
        var src=sphere.sphereColliders;
        Push(src.Length);
        var a=src[0].first;
        var b=src[0].second;
        var p=new ClothSphereColliderPair(a);
        Push(p.first==a);Push(p.second==null);
        p.second=b;p.first=b;p.first=a;
        Push(p.first==a);Push(p.second==b);
        c.sphereColliders=new[]{p};
        var pair=c.sphereColliders;
        Push(pair.Length);Push(pair[0].second==b);
        pair[0].second=null;
        Push(c.sphereColliders[0].second==b);
        c.sphereColliders=new[]{new ClothSphereColliderPair(a,b)};
        Push(c.sphereColliders[0].first==a);
        c.sphereColliders=new ClothSphereColliderPair[0];

        c.sleepThreshold=-.1f;c.stretchingStiffness=1.15f;c.bendingStiffness=-.2f;
        c.damping=1.1f;c.friction=-1;c.useGravity=false;
        c.externalAcceleration=new Vector3(1,3,5);
        c.randomAcceleration=new Vector3(2,4,6);
        c.collisionMassScale=-.1f;c.enableContinuousCollision=true;c.useVirtualParticles=2;
        c.worldVelocityScale=-.1f;c.worldAccelerationScale=1.1f;
        c.clothSolverFrequency=0;c.useTethers=false;c.stiffnessFrequency=.5f;
        c.selfCollisionDistance=-.2f;c.selfCollisionStiffness=1.1f;
        Physics.clothGravity=new Vector3(1,-7,2);
        Physics.interCollisionDistance=.035f;Physics.interCollisionStiffness=.45f;
        Physics.interCollisionSettingsToggle=true;
        Settings();
        c.sleepThreshold=0;c.stretchingStiffness=.94f;c.bendingStiffness=.2f;
        c.damping=.15f;c.friction=.33f;c.useGravity=true;
        c.externalAcceleration=new Vector3(.5f,0,2);c.randomAcceleration=Vector3.zero;
        c.collisionMassScale=.8f;c.enableContinuousCollision=false;c.useVirtualParticles=0;
        c.worldVelocityScale=.33f;c.worldAccelerationScale=.75f;
        c.clothSolverFrequency=100;c.useTethers=true;c.stiffnessFrequency=30;
        c.selfCollisionDistance=.012f;c.selfCollisionStiffness=.9f;
        Physics.clothGravity=new Vector3(0,-9.81f,0);
        Physics.interCollisionSettingsToggle=false;
        Settings();

        var data=c.coefficients;
        Push(data.Length);
        Push(data[0].maxDistance);Push(data[74].maxDistance);
        var entry=new ClothSkinningCoefficient{maxDistance=.12f,collisionSphereDistance=float.MaxValue};
        data[74]=entry;
        Push(c.coefficients[74].maxDistance);
        c.coefficients=data;
        data[74].maxDistance=.65f;
        Push(c.coefficients[74].maxDistance);
        Push(c.coefficients[74].collisionSphereDistance==float.MaxValue);

        var list=new List<uint>{7,8};
        c.GetSelfAndInterCollisionIndices(list);
        Push(list.Count);
        c.SetSelfAndInterCollisionIndices(new List<uint>{41,23,71,79,113});
        c.GetSelfAndInterCollisionIndices(list);
        Push(list.Count);foreach(var k in list)Push(k);
        var weights=new List<Vector3>{Vector3.right};
        c.GetVirtualParticleWeights(weights);
        Push(weights.Count);foreach(var w in weights)Point(w);
        c.GetVirtualParticleIndices(list);Push(list.Count);
        c.SetVirtualParticleWeights(new List<Vector3>{new Vector3(.25f,.25f,.5f)});
        c.SetVirtualParticleIndices(new List<uint>{0,1,13,0});
        c.useVirtualParticles=1;
        c.GetVirtualParticleIndices(list);
        Push(list.Count);foreach(var k in list)Push(k);
        c.GetVirtualParticleWeights(weights);
        Push(weights.Count);foreach(var w in weights)Point(w);
        c.ClearTransformMotion();
    }

    Cloth duplicate;
    GameObject copied;
    void CheckClone()
    {
        var c=cloth;
        if(step==49){
            // Prefab-like duplication should pick up live edits, retain
            // external references and remap colliders owned by the copy.
            var c0=capsule.capsuleColliders[0];
            capsule.damping=.36f;
            capsule.externalAcceleration=new Vector3(1,-2,3);
            capsule.sphereColliders=sphere.sphereColliders;
            var a=capsule.coefficients;
            a[49].maxDistance=.09f;
            capsule.coefficients=a;
            capsule.SetSelfAndInterCollisionIndices(new List<uint>{24,51});
            duplicate=Instantiate(capsule);
            copied=duplicate.gameObject;
            Push(duplicate!=capsule);Push(copied!=capsule.gameObject);
            Push(duplicate.capsuleColliders.Length);
            Push(duplicate.capsuleColliders[0]!=c0);
            Push(duplicate.capsuleColliders[0].transform.parent==copied.transform);
            Push(duplicate.sphereColliders[0].second==sphere.sphereColliders[0].second);
            Push(duplicate.damping);
            Point(duplicate.externalAcceleration);
            Push(duplicate.coefficients[49].maxDistance);
            var indices=new List<uint>();
            duplicate.GetSelfAndInterCollisionIndices(indices);
            Push(indices.Count);foreach(var i in indices)Push(i);
            a[49].maxDistance=.2f;
            duplicate.coefficients=a;
            duplicate.damping=0;
            Push(capsule.damping);Push(capsule.coefficients[49].maxDistance);
            duplicate.transform.localPosition+=Vector3.up*.5f;
        }
        if(step==52){
            Push(duplicate.vertices.Length);Push(duplicate.normals.Length);
            Destroy(duplicate);
        }
        if(step==54){
            Push(duplicate==null);
            Push(copied.GetComponent<Cloth>()==null);
            Push(copied.activeInHierarchy);
            Push(copied.GetComponent<SkinnedMeshRenderer>().enabled);
            var copy=Instantiate(copied);
            Push(copy.GetComponent<Cloth>()==null);
            Push(copy.GetComponent<SkinnedMeshRenderer>().enabled);
            Destroy(copied);
            Destroy(copy);
        }
        if(step==60)Push(copied==null);
    }

    void Update()
    {
        step++;CheckClone();
        var c=cloth;
        if(step==6)c.enabled=false;
        if(step==10)c.enabled=true;
        if(step==18)c.SetEnabledFading(false,.1f);
        if(step==29)c.SetEnabledFading(true,.1f);
        if(step==40)c.SetEnabledFading(false);
        if(step==74)c.SetEnabledFading(true);
        if(step==76)c.ClearTransformMotion();
        if(step==103)c.SetSelfAndInterCollisionIndices(new List<uint>());
        if(step>110)return;
        Push(c.enabled);
        Push(c.vertices.Length);Push(c.normals.Length);
    }
}
