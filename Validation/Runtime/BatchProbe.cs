using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Measurements
{
    public sealed class BatchProbe : MonoBehaviour
    {
        public Mesh mesh;
        public Material paint;
        public Renderer model;
        public Camera panel;
        public int phase,hits;
        MaterialPropertyBlock block;
        CommandBuffer buffer;
        Matrix4x4[] instances;
        List<Matrix4x4> list, shifted;
        static Matrix4x4 At(float x,float y)=>Matrix4x4.TRS(new Vector3(x,y,0),Quaternion.identity,Vector3.one*.7f);
        void Start()
        {
            block=new MaterialPropertyBlock();
            paint.enableInstancing=true;
            var count=panel.commandBufferCount;
            buffer=new CommandBuffer();
            buffer.name="Lower row";
            block.SetColor("_BaseColor",Color.yellow);
            buffer.DrawMesh(mesh,At(-2,-1),paint,0,0,block);
            block.SetColor("_BaseColor",Color.cyan);
            buffer.DrawMesh(mesh,At(-1,-1),paint,0,0,block);
            block.Clear();
            buffer.DrawRenderer(model,paint,0,0);
            instances=new[]{At(1,-1),At(2,-1)};
            block.SetVectorArray("_BaseColor",new[]{new Vector4(1,0,1,1),new Vector4(1,0,0,1)});
            buffer.DrawMeshInstanced(mesh,0,paint,0,instances,2,block);
            instances[0]=At(0,1);
            instances[1]=At(1,1);
            list=new List<Matrix4x4>(instances);
            shifted=new List<Matrix4x4>{At(-1,-1),instances[0],instances[1]};
            block.Clear();
            panel.AddCommandBuffer(CameraEvent.AfterForwardOpaque,buffer);
            // GetCommandBuffers returns a fresh wrapper around the
            // registered native recording. Verify identity and sharing.
            var entries=panel.GetCommandBuffers(CameraEvent.AfterForwardOpaque);
            if(panel.commandBufferCount==count+1&&entries.Length==1&&
                entries[0]!=buffer&&entries[0].name=="Lower row"){
                entries[0].name="Registered row";
                if(buffer.name=="Registered row")hits++;
            }
            phase=1;
        }
        int steps;
        void Update()
        {
            if(++steps<20){
                block.Clear();block.SetColor("_BaseColor",Color.red);
                Graphics.DrawMesh(mesh,new Vector3(-2,1,0),Quaternion.identity,paint,0,panel,0,block);
                block.SetColor("_BaseColor",Color.green);
                Graphics.DrawMesh(mesh,At(-1,1),paint,0,panel,0,block);
                block.Clear();
                block.SetVectorArray("_BaseColor",new[]{new Vector4(0,0,1,1),new Vector4(1,1,0,1)});
                if(steps<6)Graphics.DrawMeshInstanced(mesh,0,paint,instances,2,block);
                else if(steps<12)Graphics.DrawMeshInstanced(mesh,0,paint,list,block);
                else{
                    var batch=new RenderParams(paint){layer=0,camera=panel,matProps=block};
                    Graphics.RenderMeshInstanced(batch,mesh,0,shifted,2,1);
                }
                block.Clear();block.SetColor("_BaseColor",Color.magenta);
                var args=new RenderParams(paint){layer=0,camera=panel,matProps=block};
                var matrix=At(2,1);
                Graphics.RenderMesh(args,mesh,0,matrix);
                block.Clear();
            }else if(steps==20){
                phase=2;
            }else if(steps==35){
                panel.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque,buffer);
                if(panel.GetCommandBuffers(CameraEvent.AfterForwardOpaque).Length==0)hits++;
                phase=3;
            }
        }
        void OnDestroy()
        {
            if(buffer!=null){
                if(panel)panel.RemoveCommandBuffer(CameraEvent.AfterForwardOpaque,buffer);
                buffer.Release();
            }
        }
    }
}
