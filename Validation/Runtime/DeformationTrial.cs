#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Rendering;

// Use the same scripts and serialized mesh in the desktop player and Lens.
// Measure actual vertex channels, pose bounds and source topology on each side.
public sealed class DeformationTrial : MonoBehaviour
{
    public SkinnedMeshRenderer model;
    public Transform first,second;
    public bool complete;
    [NonSerialized] public string failure;
    public int checks,count;
    public float[] samples=new float[8192];
    int phase;
    Mesh source,result,copy;
    SkinnedMeshRenderer instance;

    void Check(bool value){
        if(!value)throw new Exception("deformation check "+checks);
        checks++;
    }
    void Record(float x){samples[count++]=x;}
    void Record(Vector3 p){Record(p.x);Record(p.y);Record(p.z);}
    void Bake(SkinnedMeshRenderer skin,bool compensate,bool implicitScale=false)
    {
        if(implicitScale)skin.BakeMesh(result);else skin.BakeMesh(result,compensate);
        Check(result.vertexCount==4&&result.blendShapeCount==0&&result.bindposeCount==0);
        Check(result.subMeshCount==2&&result.name=="Snapshot");
        var p=result.vertices;
        var n=result.normals;
        var t=result.tangents;
        var colors=result.colors;
        var uv=result.uv;
        if(p.Length!=4||n.Length!=4||t.Length!=4||colors.Length!=4||uv.Length!=4)
            Debug.LogError("Baked channels "+p.Length+" "+n.Length+" "+t.Length+" "+colors.Length+" "+uv.Length);
        Check(p.Length==4&&n.Length==4&&t.Length==4&&colors.Length==4&&uv.Length==4);
        for(int i=0;i<4;i++){
            Record(p[i]);Record(n[i]);Record((Vector3)t[i]);Record(t[i].w);
            Record(colors[i].r);Record(colors[i].g);Record(colors[i].b);Record(colors[i].a);
            Record(uv[i].x);Record(uv[i].y);
        }
        Record(result.bounds.center);Record(result.bounds.size);
        foreach(int index in result.triangles)Record(index);
    }
    void Both(){
        Bake(model,false);Bake(model,true);
    }
    void ReadAsset(){
        source=model.sharedMesh;
        result=new Mesh{name="Snapshot"};
        Check(model.bones.Length==2&&model.rootBone==first);
        Check(source.GetBlendShapeName(0)=="Twist"&&source.vertexCount==4);
        var poses=new List<Matrix4x4>();
        var weights=new List<BoneWeight>();
        source.GetBindposes(poses);
        source.GetBoneWeights(weights);
        Check(poses.Count==2&&weights.Count==4);
        for(int i=0;i<2;i++){
            Record(poses[i].MultiplyPoint3x4(new Vector3(1,-2,.75f)));
            Record(source.bindposes[i].MultiplyVector(Vector3.up));
        }
        for(int i=0;i<4;i++){
            Record(weights[i].boneIndex0);Record(weights[i].weight0);
            Record(weights[i].boneIndex1);Record(weights[i].weight1);
        }
        var p=new Vector3[4];
        var n=new Vector3[4];
        var t=new Vector3[4];
        source.GetBlendShapeFrameVertices(0,0,p,n,t);
        for(int i=0;i<4;i++){Record(p[i]);Record(n[i]);Record(t[i]);}
        p[0]=Vector3.zero;
        source.GetBlendShapeFrameVertices(0,0,p,null,null);
        Check(p[0].y==1);
        Bake(model,false,true);
        Both();
    }
    void Replace(){
        copy=Instantiate(source);
        copy.ClearBlendShapes();
        copy.bindposes=source.bindposes;
        copy.boneWeights=source.boneWeights;
        var delta=new[]{Vector3.right,Vector3.up,Vector3.forward,Vector3.left};
        copy.AddBlendShapeFrame("Lift",50,delta,null,null);
        delta[0]=Vector3.right*3;
        copy.AddBlendShapeFrame("Lift",100,delta,null,null);
        model.sharedMesh=copy;
        model.bones=new[]{first,second};
        model.rootBone=second;
        model.SetBlendShapeWeight(0,75);
        model.updateWhenOffscreen=true;
        Check(model.bones[1]==second&&model.rootBone==second&&model.updateWhenOffscreen);
        Check(copy.GetBlendShapeFrameCount(0)==2&&source.GetBlendShapeName(0)=="Twist");
        Both();
    }
    void Spawn(){
        var actor=new GameObject("Instance");
        actor.transform.position=new Vector3(1,-2,0);
        instance=actor.AddComponent<SkinnedMeshRenderer>();
        instance.sharedMesh=source;
        instance.bones=new[]{first,second};
        instance.rootBone=first;
        instance.SetBlendShapeWeight(0,25);
        Check(instance.GetBlendShapeWeight(0)==25&&model.GetBlendShapeWeight(0)==75);
        Bake(instance,false);Bake(instance,true);
        instance.sharedMesh=null;
        Check(instance.sharedMesh==null);
    }
    void Stream(GraphicsBuffer data,bool words){
        using(data){
            Record((int)data.target);Record(data.count);Record(data.stride);
            int size=data.count*data.stride/4;
            if(words){
                var bits=new uint[size];
                data.GetData(bits);
                for(int i=0;i<bits.Length;i++){
                    Record(bits[i]&65535);
                    Record(bits[i]>>16);
                }
            }else{
                var values=new float[size];
                data.GetData(values);
                foreach(float value in values)Record(value);
            }
        }
    }
    void BlendStreams(Mesh mesh){
        Record((int)mesh.skinWeightBufferLayout);
        var r=mesh.GetBlendShapeBufferRange(0);
        Record(r.startIndex);Record(r.endIndex);
        Stream(mesh.GetBlendShapeBuffer(),false);
        Stream(mesh.GetBlendShapeBuffer(BlendShapeBufferLayout.PerVertex),false);
        Stream(mesh.GetBoneWeightBuffer(SkinWeights.OneBone),true);
        Stream(mesh.GetBoneWeightBuffer(SkinWeights.TwoBones),false);
        Stream(mesh.GetBoneWeightBuffer(SkinWeights.FourBones),false);
    }
    void CheckLayers(){
        var names=RenderingLayerMask.GetDefinedRenderingLayerNames();
        var values=RenderingLayerMask.GetDefinedRenderingLayerValues();
        Record(RenderingLayerMask.defaultRenderingLayerMask.value);
        Record(RenderingLayerMask.GetRenderingLayerCount());
        Record(RenderingLayerMask.GetLastDefinedRenderingLayerIndex());
        var all=RenderingLayerMask.GetDefinedRenderingLayersCombinedMaskValue();
        Check(names.Length==RenderingLayerMask.GetDefinedRenderingLayerCount()&&names.Length==values.Length);
        Check(RenderingLayerMask.GetMask(names)==all);
        ReadOnlySpan<string> view=names;
        Check(RenderingLayerMask.GetMask(view)==all);
        for(int i=0;i<names.Length;i++){
            int index=RenderingLayerMask.NameToRenderingLayer(names[i]);
            Check(RenderingLayerMask.RenderingLayerToName(index)==names[i]);
            Check(RenderingLayerMask.GetMask(names[i])==(uint)values[i]);
            Record(index);
        }
        RenderingLayerMask m=unchecked((int)0x80000003);
        int low=m;
        Check(low<0&&m.value==0x80000003u);
        m.value=0x80000001u;
        uint selected=m;
        model.renderingLayerMask=selected;
        RenderingLayerMask fromRenderer=model.renderingLayerMask;
        Check(fromRenderer.value==selected&&selected==0x80000001u);
        model.renderingLayerMask=RenderingLayerMask.defaultRenderingLayerMask;
    }
    void Detached(){
        var mesh=Instantiate(source);
        try{
            var rows=new BoneWeight[mesh.vertexCount];
            for(int i=0;i<rows.Length;i++)rows[i].weight0=1;
            mesh.bindposes=new[]{Matrix4x4.identity};
            mesh.boneWeights=rows;
            model.sharedMesh=mesh;
            model.bones=Array.Empty<Transform>();
            model.rootBone=null;
            Check(model.bones.Length==0&&mesh.bindposeCount==1);
            model.SetBlendShapeWeight(0,0);Both();
            model.SetBlendShapeWeight(0,50);Both();

            // An unrigged shape renderer can use an authored local box.
            var box=new Bounds(new Vector3(1,2,3),new Vector3(9,8,7));
            model.updateWhenOffscreen=false;model.localBounds=box;
            Both();
            mesh.boneWeights=Array.Empty<BoneWeight>();
            mesh.bindposes=Array.Empty<Matrix4x4>();
            Check(mesh.bindposeCount==0&&mesh.blendShapeCount==1);
            model.sharedMesh=mesh;
            model.SetBlendShapeWeight(0,25);Both();
            model.ResetLocalBounds();Both();
            model.sharedMesh=source;
            model.bones=new[]{first,second};
            model.rootBone=first;
            model.SetBlendShapeWeight(0,0);
        }finally{Destroy(mesh);}
    }
    void TypedWrites(){
        // Three stream layouts exercise the compact and fixed-stride
        // vertex channels. One write changes only the middle vertex.
        for(int width=1;width<=4;width*=2){
            var m=new Mesh{name="Stream"};
            var list=new List<VertexAttributeDescriptor>();
            list.Add(new VertexAttributeDescriptor(VertexAttribute.Position));
            if(width>1)list.Add(new VertexAttributeDescriptor(VertexAttribute.BlendWeight,VertexAttributeFormat.Float32,width,1));
            list.Add(new VertexAttributeDescriptor(VertexAttribute.BlendIndices,VertexAttributeFormat.UInt32,width,1));
            var layout=list.ToArray();
            m.SetVertexBufferParams(3,layout);
            m.SetVertexBufferData(new[]{Vector3.up,Vector3.zero,Vector3.right},0,0,3);
            m.bindposes=new[]{Matrix4x4.identity,Matrix4x4.identity,Matrix4x4.identity,Matrix4x4.identity};
            var stride=width==1?1:width*2;
            var data=new int[stride*3];
            for(int j=0;j<3;j++){
                int k=j*stride;
                if(width==4){
                    data[k++]=0x3f000000;data[k++]=0x3ec00000;
                    data[k++]=0x3e000000;data[k++]=0;
                }
                if(width==2){data[k++]=0x3f400000;data[k++]=0x3e800000;}
                for(int i=0;i<width;i++)data[k++]=(j+i)%4;
            }
            m.SetVertexBufferData(data,0,0,data.Length,1);
            if(width==1)data[1]=3;
            else{
                data[stride]=0x3e800000;
                data[stride+1]=width==2?0x3f400000:0x3f200000;
            }
            m.SetVertexBufferData(data,stride,stride,stride,1);
            Inspect(m,width);
            var batch=Mesh.AllocateWritableMeshData(1);
            var part=batch[0];
            part.SetVertexBufferParams(3,layout);
            part.SetIndexBufferParams(0,IndexFormat.UInt16);
            var stream=part.GetVertexData<int>(1);
            for(int i=0;i<stream.Length;i++)stream[i]=data[i];
            Mesh.ApplyAndDisposeWritableMeshData(batch,m);
            Check(m.bindposeCount==0);
            Inspect(m,width);
            Destroy(m);
        }
    }
    void Inspect(Mesh m,int layout){
        Record((int)m.skinWeightBufferLayout);
        Record(m.bindposeCount);
        var counts=m.GetBonesPerVertex();
        var weights=m.GetAllBoneWeights();
        Check(counts.Length==3&&weights.Length==(layout==4?9:3*layout));
        var old=m.boneWeights;
        for(int i=0;i<3;i++){
            Record(counts[i]);
            Record(old[i].boneIndex0);Record(old[i].boneIndex1);Record(old[i].boneIndex2);Record(old[i].boneIndex3);
            Record(old[i].weight0);Record(old[i].weight1);Record(old[i].weight2);Record(old[i].weight3);
        }
        for(int i=0;i<weights.Length;i++){Record(weights[i].boneIndex);Record(weights[i].weight);}
        Stream(m.GetVertexBuffer(1),true);
    }
    void NativeWeights(){
        BlendStreams(source);
        var counts=source.GetBonesPerVertex();
        var all=source.GetAllBoneWeights();
        var bind=source.GetBindposes();
        Check(counts.Length==4&&all.Length==6&&bind.Length==2);
        for(int i=0;i<counts.Length;i++)Record(counts[i]);
        for(int i=0;i<all.Length;i++){Record(all[i].boneIndex);Record(all[i].weight);}
        Check(!result.GetBonesPerVertex().IsCreated&&!result.GetAllBoneWeights().IsCreated);
        Check(result.GetBindposes().Length==0);
        var tmp=Instantiate(source);
        tmp.SetBindposes(bind);tmp.SetBoneWeights(counts,all);
        Check(tmp.bindposeCount==2&&tmp.GetAllBoneWeights().Length==6);
        model.sharedMesh=tmp;
        model.SetBlendShapeWeight(0,25);
        Both();
        var joints=new Transform[6];
        var poses=new NativeArray<Matrix4x4>(6,Allocator.Temp);
        for(int i=0;i<6;i++){
            var t=new GameObject("Actuator").transform;
            t.SetParent(transform,false);
            t.localPosition=new Vector3(i*.1f,1-i*.25f,-i*.6f);
            t.localRotation=Quaternion.Euler(i*10,i*7,i*25);
            poses[i]=Matrix4x4.Translate(new Vector3(i%2,1,1-.5f*i));
            joints[i]=t;
        }
        var cardinality=new NativeArray<byte>(new byte[]{6,2,4,1},Allocator.Temp);
        var influence=new NativeArray<BoneWeight1>(13,Allocator.Temp);
        var input=new float[]{.27f,.23f,.19f,.13f,.11f,.07f,.9f,.1f,.55f,.27f,.18f,0,1};
        int index=0;
        for(int i=0;i<4;i++){
            for(int j=0;j<cardinality[i];j++){
                influence[index]=new BoneWeight1{weight=input[index],boneIndex=5-j};
                index++;
            }
        }
        Check(influence[0].Equals(influence[0])&&influence[0]!=influence[1]);
        Check(influence[1]==influence[1]&&influence[3].GetHashCode()==(influence[3].weight.GetHashCode()^2));
        tmp.SetBindposes(poses);
        tmp.SetBoneWeights(cardinality,influence);
        poses.Dispose();cardinality.Dispose();influence.Dispose();
        model.bones=joints;
        model.rootBone=transform;
        var packed=tmp.GetAllBoneWeights();
        var entries=tmp.GetBonesPerVertex();
        var transforms=tmp.GetBindposes();
        Check(packed.IsCreated&&packed.Length==12&&entries.Length==4&&transforms.Length==6);
        var legacy=tmp.boneWeights;
        for(int i=0;i<4;i++){
            Record(entries[i]);
            Record(legacy[i].weight0);Record(legacy[i].weight1);Record(legacy[i].weight2);Record(legacy[i].weight3);
            Record(legacy[i].boneIndex0);
        }
        for(int i=0;i<packed.Length;i++){Record(packed[i].boneIndex);Record(packed[i].weight);}
        for(int i=0;i<transforms.Length;i++)Record(transforms[i].MultiplyPoint3x4(Vector3.up));
        model.quality=SkinQuality.Bone1;Both();
        model.quality=SkinQuality.Bone2;Both();
        model.quality=SkinQuality.Bone4;Both();
        model.quality=SkinQuality.Auto;Both();
        BlendStreams(tmp);
        Stream(tmp.GetBoneWeightBuffer(SkinWeights.Unlimited),true);
        var channel=tmp.GetVertexAttributeStream(VertexAttribute.BlendIndices);
        Record(channel);
        Stream(tmp.GetVertexBuffer(channel),true);
        tmp.Clear();
        Record(tmp.bindposeCount);
        Record((int)tmp.skinWeightBufferLayout);
        Check(!tmp.GetAllBoneWeights().IsCreated&&tmp.GetBonesPerVertex().Length==0);
        model.sharedMesh=source;
        model.bones=new[]{first,second};model.rootBone=first;
        for(int i=0;i<6;i++)Destroy(joints[i].gameObject);
        Destroy(tmp);
    }
    void ReadDraw(){
        // Query the last submitted render. The scene has no motion-vector
        // pass, so both views must describe the same positions.
        if(phase==0){
            Record((int)model.vertexBufferTarget);
            Record(model.skinnedMotionVectors?1:0);
            Record(model.forceMatrixRecalculationPerRender?1:0);
            Record(model.GetShaderUserValue());
            model.SetShaderUserValue(81);
            model.vertexBufferTarget|=GraphicsBuffer.Target.Raw;
            model.forceMatrixRecalculationPerRender=true;
            Check(model.GetShaderUserValue()==81&&model.forceMatrixRecalculationPerRender);
            return;
        }
        Check(model.GetShaderUserValue()==81&&model.vertexBufferTarget==(GraphicsBuffer.Target.Vertex|GraphicsBuffer.Target.Raw));
        using(var current=model.GetVertexBuffer())
        using(var previous=model.GetPreviousVertexBuffer()){
            Check(current!=null&&previous!=null&&current.count==4&&current.stride==40);
            Check(previous.count==current.count&&previous.stride==current.stride);
            Record((int)current.target);Record((int)previous.target);
            var a=new float[40];var b=new float[40];
            current.GetData(a);previous.GetData(b);
            for(int i=0;i<40;i++){Record(a[i]);Record(b[i]);}
        }
        if(phase==5)model.skinnedMotionVectors=false;
        if(phase==7)model.skinnedMotionVectors=true;
        Record(model.skinnedMotionVectors?1:0);
    }
    void Step(){
        ReadDraw();
        switch(phase++){
            case 0:ReadAsset();break;
            case 1:
                transform.localScale=new Vector3(1.5f,2,3);
                transform.position=new Vector3(4,-1,7);
                Both();break;
            case 2:model.transform.localScale=new Vector3(2,.5f,2);Both();break;
            case 3:
                first.localRotation=Quaternion.Euler(0,35,18);
                second.localRotation=Quaternion.Euler(-20,5,73);
                second.localScale=new Vector3(1.6f,.8f,1.25f);
                Both();break;
            case 4:model.transform.localRotation=Quaternion.Euler(67,22,10);Both();break;
            case 5:model.rootBone=null;Both();break;
            case 6:model.quality=SkinQuality.Bone1;Check(model.quality==SkinQuality.Bone1);Both();break;
            case 7:model.quality=SkinQuality.Bone4;model.SetBlendShapeWeight(0,50);Both();break;
            case 8:transform.localScale=new Vector3(-1,1,1);Both();break;
            case 9:Replace();break;
            case 10:Spawn();break;
            case 11:
                model.sharedMesh=source;
                model.SetBlendShapeWeight(0,0);
                Both();
                break;
            case 12:
                NativeWeights();TypedWrites();CheckLayers();Detached();
                Destroy(result);Destroy(copy);Destroy(instance.gameObject);
                complete=true;break;
        }
    }
    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{Step();}
        catch(Exception e){failure=e.Message;Debug.LogError(failure);}
    }
}
#endif
