using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.U2D;

namespace PolySpecs.Checks
{
    // Exercise public Unity methods from translated C#, including the
    // element type erased by EncodeArray and a bounded ReadOnlySpan.
    public sealed class SpritePressTrial : MonoBehaviour
    {
        public SpriteRenderer left,right;
        public Texture2D source,atlas;
        public Sprite stamp,copy;
        public int checks,changes,frame,stage;
        public int[] measurements=new int[160];
        public int used;
        public bool complete;
        public string failure;

        void Check(bool ok,string reason)
        {
            if(!ok)throw new InvalidOperationException(reason);
            checks++;
        }
        void Measure(int value){measurements[used++]=value;}
        void Measure(Rect area)
        {
            Measure(Mathf.RoundToInt(area.x*1024));Measure(Mathf.RoundToInt(area.y*1024));
            Measure(Mathf.RoundToInt(area.width*1024));Measure(Mathf.RoundToInt(area.height*1024));
        }
        void Changed(SpriteRenderer changed)
        {
            Check(changed==left,"Sprite callback owner");
            changes++;
        }

        void Start()
        {
            try{Draw();}
            catch(Exception ex){failure=ex.Message;}
        }
        void Draw()
        {
            stage=1;
            source=new Texture2D(16,16,TextureFormat.RGBA32,false,false);
            var rows=new Color32[256];
            for(int y=0;y<16;y++)for(int x=0;x<16;x++)
                rows[16*y+x]=x<8?new Color32(24,179,(byte)(y+40),255):new Color32(251,208,39,255);
            source.SetPixels32(rows);source.Apply(false);
            var png=source.EncodeToPNG();
            var wire=new byte[png.Length+8];
            Array.Copy(png,0,wire,5,png.Length);
            var temp=new Texture2D(2,2);
            Check(ImageConversion.LoadImage(temp,new ReadOnlySpan<byte>(wire,5,png.Length),false),"PNG span load");
            Measure((int)temp.format);Measure(temp.mipmapCount);
            Check(temp.width==16&&temp.height==16,"PNG dimensions");
            var got=temp.GetPixels32();
            for(int i=0;i<got.Length;i++)
                if(got[i].r!=rows[i].r||got[i].g!=rows[i].g||got[i].b!=rows[i].b||got[i].a!=rows[i].a)
                    throw new InvalidOperationException("PNG color or orientation");
            Measure(got[240].b);
            var jpeg=source.EncodeToJPG(92);
            Check(jpeg[0]==255&&jpeg[1]==216&&temp.LoadImage(jpeg)&&temp.width==16&&temp.height==16,"JPEG round trip");
            Measure((int)temp.format);
            var tga=source.EncodeToTGA();
            Check(tga.Length>18&&tga[12]==16&&tga[14]==16,"TGA size");
            Measure(tga[16]);
            stage=2;
            var hdr=new Texture2D(4,4,TextureFormat.RGBAFloat,false,true);
            hdr.SetPixel(0,1,new Color(2.5f,.25f,.5f,1));hdr.Apply(false);
            var exr=hdr.EncodeToEXR(Texture2D.EXRFlags.OutputAsFloat|Texture2D.EXRFlags.CompressZIP);
            Check(exr[0]==118&&exr[1]==47&&temp.LoadImage(exr),"EXR round trip");
            Check(Mathf.Abs(temp.GetPixel(0,1).r-2.5f)<.001f,"EXR range");Measure((int)temp.format);
            Destroy(hdr);
            var layout=GraphicsFormat.R8G8B8A8_UNorm;
            var stride=ImageConversion.EncodeArrayToPNG(rows,layout,12,15,64);
            Check(temp.LoadImage(stride)&&temp.width==12&&temp.height==15&&temp.GetPixels32()[14*12].b==54,"Array row stride");
            using(var buffer=ImageConversion.EncodeNativeArrayToPNG(source.GetPixelData<byte>(0),layout,12,15,64)){
                Check(buffer.Length>8&&buffer[0]==137,"Native array ownership");
                Check(temp.LoadImage(buffer.ToArray()),"Native array PNG");
            }
            Check(temp.LoadImage(png),"Aligned base level");
            temp.Compress(true);
            Measure((int)temp.format);
            Measure(temp.GetRawTextureData().Length);
            Destroy(temp);
            stage=3;
            var rects=new List<Rect>();
            Check(Texture2D.GenerateAtlas(new[]{new Vector2(16,16),new Vector2(8,8)},1,32,rects)&&rects.Count==2,"GenerateAtlas");
            foreach(var area in rects)Measure(area);
            var red=new Texture2D(8,8,TextureFormat.RGBA32,false,false);
            var fill=new Color32[64];
            for(int i=0;i<fill.Length;i++)fill[i]=new Color32(239,34,72,255);
            red.SetPixels32(fill);red.Apply(false);
            atlas=new Texture2D(2,2,TextureFormat.RGBA32,false,false);
            var packs=atlas.PackTextures(new[]{source,red,source},1,64,false);
            Check(packs.Length==3&&packs[0]==packs[2],"Atlas input identity");
            Measure(atlas.width);Measure(atlas.height);
            foreach(var area in packs)Measure(area);
            var region=packs[0];
            Check(atlas.GetPixel((int)(atlas.width*packs[1].center.x),(int)(atlas.height*packs[1].center.y)).r>.8f,"Atlas sampling");
            stage=4;
            var whole=new Rect(region.x*atlas.width,region.y*atlas.height,region.width*atlas.width,region.height*atlas.height);
            stamp=Sprite.Create(atlas,whole,new Vector2(.5f,.5f),16,0,SpriteMeshType.FullRect,Vector4.zero,true,
                new[]{new SecondarySpriteTexture{name="_Detail",texture=source}});
            Check(stamp.texture==atlas&&stamp.pixelsPerUnit==16,"Primary texture");
            var layers=new SecondarySpriteTexture[1];
            Check(stamp.GetSecondaryTextureCount()==1&&stamp.GetSecondaryTextures(layers)==1&&
                layers[0].name=="_Detail"&&layers[0].texture==source,"Secondary texture");
            Check(stamp.triangles.Length==6&&stamp.vertices.Length==4&&stamp.uv.Length==4,"Sprite topology");
            Measure(stamp.textureRect);Measure((int)stamp.packingMode);
            left.RegisterSpriteChangeCallback(Changed);
            left.sprite=stamp;left.sprite=stamp;
            left.UnregisterSpriteChangeCallback(Changed);
            Check(changes==1,"SpriteChanged once");
            Measure(stamp.GetPhysicsOutlineCount());
            var shape=new List<Vector2[]>{new[]{new Vector2(-.4f,.4f),new Vector2(.4f,.4f),new Vector2(0,-.4f)}};
            stamp.OverridePhysicsOutline(shape);
            var points=new List<Vector2>();
            Check(stamp.GetPhysicsOutlineCount()==1&&stamp.GetPhysicsOutlinePointCount(0)==3,"Physics outline count");
            Check(stamp.GetPhysicsOutline(0,points)==3&&stamp.GetPhysicsOutline(0).Length==3,"Span outline");
            Measure(Mathf.RoundToInt(stamp.GetPhysicsOutline(0)[1].x*1000));
            // The list setter takes pixels from the bottom left of the rect.
            // Both read surfaces report coordinates relative to the pivot.
            var legacy=new List<Vector2[]>{new[]{new Vector2(1,2),new Vector2(3,13),new Vector2(12,1)}};
#pragma warning disable CS0618
            stamp.OverridePhysicsShape(legacy);
            Check(stamp.GetPhysicsShape(0,points)==3,"Legacy outline");
#pragma warning restore CS0618
            Measure(Mathf.RoundToInt(points[1].x*1600));
            Measure(Mathf.RoundToInt(stamp.GetPhysicsOutline(0)[1].y*1600));
            stage=5;
            var channel=stamp.AddBlendShape("Wave");
            Check(channel==0&&stamp.GetBlendShapeIndex("Wave")==channel&&stamp.GetBlendShapeName(0)=="Wave","Channel");
            var block=new NativeArray<SpriteBlendShapeVertex>(2,Allocator.Temp);
            try{
                block[0]=new SpriteBlendShapeVertex{index=0,vertex=new Vector3(0,.28f,0)};
                block[1]=new SpriteBlendShapeVertex{index=1,vertex=new Vector3(.12f,-.19f,0)};
                Check(stamp.AddBlendShapeFrame(channel,50,block)==0,"First frame");
                Check(stamp.AddBlendShapeFrame(channel,100,block)==1,"Second frame");
                block[0]=new SpriteBlendShapeVertex{index=0,vertex=new Vector3(0,.42f,0),tangent=new Vector3(.1f,.2f,0)};
                stamp.UpdateBlendShapeFrame(channel,1,block);
                stamp.GetBlendShapeFrame(channel,0,block);
                Check(Mathf.Abs(block[0].vertex.y-.28f)<.0001f,"Frame readback");
                Check(stamp.GetBlendShapeFrameVertexCount(0,1)==2&&stamp.GetBlendShapeFrameWeight(0,1)==100,"Frame metadata");
            }finally{block.Dispose();}
            stage=6;
            using(var data=stamp.GetBlendShapeBuffer()){
                Check(data.stride==40&&data.count==4,"Per-shape layout");
                var word=new float[40];data.GetData(word);
                Measure(Mathf.RoundToInt(word[22]*1000));
            }
            using(var data=stamp.GetBlendShapeBuffer(BlendShapeBufferLayout.PerVertex)){
                Check(data.stride==4&&data.count==45,"Per-vertex layout");
                var word=new uint[data.count];data.GetData(word);
                for(int i=0;i<5;i++)Measure((int)word[i]);
            }
            copy=Instantiate(stamp);
            right.sprite=copy;
            Check(copy.blendShapeCount==1&&copy.GetBlendShapeFrameCount(0)==2,"Clone");
            copy.ClearBlendShapes();
            Check(stamp.blendShapeCount==1&&copy.blendShapeCount==0,"Clone independence");
            copy.OverrideGeometry(new[]{new Vector2(0,0),new Vector2(8,16),new Vector2(16,0)},new ushort[]{0,1,2});
            Check(copy.vertices.Length==3&&copy.triangles.Length==3,"Custom triangle");
            Measure(Mathf.RoundToInt(copy.vertices[1].y*1000));
            Measure(Mathf.RoundToInt(copy.uv[1].x*1000));
            Measure(Mathf.RoundToInt(copy.bounds.size.x*1000));
            CheckStreams();
            Destroy(red);
            stage=7;
        }

        void CheckStreams()
        {
            var sprite=Sprite.Create(atlas,new Rect(0,0,16,16),new Vector2(.5f,.5f),16,0,SpriteMeshType.FullRect);
            try{
                Check(sprite.HasVertexAttribute(VertexAttribute.TexCoord0)&&!sprite.HasVertexAttribute(VertexAttribute.Color),"Initial channels");
                var uv=sprite.GetVertexAttribute<Vector2>(VertexAttribute.TexCoord0);
                Check(uv.Length==sprite.GetVertexCount()&&uv.Length==4&&sprite.GetIndices().Length==6,"Initial native buffers");
                Measure(uv.Stride);
                var a=new BoneWeight{weight0=.625f,weight1=.375f,boneIndex0=1,boneIndex1=0};
                var b=a;b.weight1+=1e-6f;
                Check(a==b&&!a.Equals(b),"Weight comparisons");
                Measure(a.GetHashCode());
                var root=new SpriteBone{name="Root",parentId=-1,length=.85f,rotation=Quaternion.identity};
                var tip=new SpriteBone{name="Tip",parentId=0,length=.6f,position=new Vector3(.2f,.4f,.5f),
                    rotation=Quaternion.identity,guid="f31b3e9b93404701b870a751064d700b",color=new Color32(1,2,4,255)};
                sprite.SetBones(new[]{root,tip});
                var bones=sprite.GetBones();
                bones[0].name="Copy";
                Check(bones.Length==2&&sprite.GetBones()[0].name=="Root"&&bones[1].guid==tip.guid&&bones[1].parentId==0,"Bone copies");
                Measure(Mathf.RoundToInt(bones[1].position.z*1000));Measure(bones[1].color.b);
                using(var poses=new NativeArray<Matrix4x4>(new[]{Matrix4x4.identity,Matrix4x4.Translate(new Vector3(.3f,-.27f,.5f))},Allocator.Temp))
                    sprite.SetBindPoses(poses);
                Check(sprite.GetBindPoses().Length==2,"Bind poses");
                Measure(Mathf.RoundToInt(sprite.GetBindPoses()[1].m13*1000));
                using(var weights=new NativeArray<BoneWeight>(new[]{a,a,a,a},Allocator.Temp))
                    sprite.SetVertexAttribute(VertexAttribute.BlendWeight,weights);
                using(var normalsBuffer=new NativeArray<Vector3>(4,Allocator.Temp)){
                    var normals=normalsBuffer;
                    for(int i=0;i<4;i++)normals[i]=Vector3.back;
                    sprite.SetVertexAttribute(VertexAttribute.Normal,normals);
                }
                using(var tangentsBuffer=new NativeArray<Vector4>(4,Allocator.Temp)){
                    var tangents=tangentsBuffer;
                    for(int i=0;i<4;i++)tangents[i]=new Vector4(1,0,0,-1);
                    sprite.SetVertexAttribute(VertexAttribute.Tangent,tangents);
                }
                using(var extraBuffer=new NativeArray<Vector2>(4,Allocator.Temp)){
                    var extra=extraBuffer;
                    extra[2]=new Vector2(.125f,.375f);
                    for(int i=1;i<8;i++)sprite.SetVertexAttribute(VertexAttribute.TexCoord0+i,extra);
                }
                var skin=sprite.GetVertexAttribute<BoneWeight>(VertexAttribute.BlendWeight);
                Check(skin[1].Equals(a)&&sprite.HasVertexAttribute(VertexAttribute.BlendIndices),"Weights and indices");
                Check(sprite.GetVertexAttribute<Vector3>(VertexAttribute.Normal)[3].z==-1&&
                    sprite.GetVertexAttribute<Vector4>(VertexAttribute.Tangent)[1].w==-1,"Normal and tangent");
                Measure(Mathf.RoundToInt(sprite.GetVertexAttribute<Vector2>(VertexAttribute.TexCoord7)[2].y*1000));
                Measure(skin.Stride);
                Measure(sprite.GetVertexAttribute<Vector3>(VertexAttribute.Position).Stride);
                sprite.SetVertexCount(4);
                Check(sprite.GetVertexAttribute<Vector3>(VertexAttribute.Normal)[2]==Vector3.zero,"Reset vertex streams");
                Check(sprite.GetBones().Length==2&&sprite.GetBindPoses().Length==2,"Retain skeleton");
                right.SetShaderUserValue(0xf2351968u);
                Check(right.GetShaderUserValue()==0xf2351968u&&left.GetShaderUserValue()==0,"Renderer data");
                right.SetShaderUserValue(0);
                right.DeactivateDeformableBuffer();
            }finally{Destroy(sprite);}
        }

        void Stretch()
        {
            // Change a live SpriteRenderer after it has already drawn a
            // triangle. Replace its indices and three independent streams.
            copy.SetVertexCount(4);
            using(var indices=new NativeArray<ushort>(new ushort[]{0,1,2,2,1,3},Allocator.Temp))
                copy.SetIndices(indices);
            using(var pointsBuffer=new NativeArray<Vector3>(new[]{new Vector3(-.28f,.44f,0),new Vector3(.48f,.30f,0),
                    new Vector3(-.48f,-.47f,0),new Vector3(.3f,-.42f,0)},Allocator.Temp)){
                var points=pointsBuffer;
                copy.SetVertexAttribute(VertexAttribute.Position,points);
                var auto=copy.uv;
                Measure(Mathf.RoundToInt(auto[0].x*1000));Measure(Mathf.RoundToInt(auto[2].y*1000));
                using(var mapBuffer=new NativeArray<Vector2>(stamp.uv,Allocator.Temp)){
                    var map=mapBuffer;
                    map[1]=new Vector2(.89f,.95f);
                    copy.SetVertexAttribute(VertexAttribute.TexCoord0,map);
                    points[1]=new Vector3(.43f,.31f,.01f);
                    copy.SetVertexAttribute(VertexAttribute.Position,points);
                    Check(copy.GetVertexAttribute<Vector2>(VertexAttribute.TexCoord0)[1]==map[1],"Explicit UVs");
                }
            }
            using(var colors=new NativeArray<Color32>(new[]{new Color32(255,0,0,255),new Color32(0,255,0,255),
                    new Color32(0,0,255,255),new Color32(170,70,100,255)},Allocator.Temp))
                copy.SetVertexAttribute(VertexAttribute.Color,colors);
            var corners=copy.GetVertexAttribute<Vector3>(VertexAttribute.Position);
            var tint=copy.GetVertexAttribute<Color32>(VertexAttribute.Color);
            Check(corners.Length==4&&copy.GetIndices()[5]==3&&tint[3].r==170,"Native edits");
            Check(copy.triangles.Length==6&&copy.vertices[1].x==corners[1].x,"Shared geometry");
            Measure(Mathf.RoundToInt(corners[1].z*10000));
            Measure(tint.Stride);
            Measure(Mathf.RoundToInt(copy.bounds.size.x*1000));
        }

        void Update()
        {
            if(failure!=null&&failure.Length>0||complete||stage!=7)return;
            frame++;
            int step=frame%60;
            float weight=step<=30?step*3f:(60-step)*3f;
            left.SetBlendShapeWeight(0,weight);
            if(frame==1||frame==15||frame==30||frame==60)Measure(Mathf.RoundToInt(left.GetBlendShapeWeight(0)));
            if(frame==68){
                Stretch();
                left.flipX=true;
                right.color=new Color(.62f,.81f,.41f,1);
            }else if(frame==86){
                atlas.filterMode=FilterMode.Point;
                atlas.wrapModeU=TextureWrapMode.Clamp;
                atlas.wrapModeV=TextureWrapMode.Repeat;
                left.flipX=false;
                Measure((int)atlas.filterMode);
                Measure((int)atlas.wrapModeU);
                Measure((int)atlas.wrapModeV);
            }else if(frame==105){
                atlas.filterMode=FilterMode.Bilinear;
                right.color=Color.white;
                Measure((int)atlas.filterMode);
            }
            if(frame==360)complete=true;
        }
    }
}
