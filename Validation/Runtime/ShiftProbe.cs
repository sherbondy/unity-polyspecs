using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    public sealed class ShiftProbe : MonoBehaviour
    {
        public Camera view;
        public List<float> results;
        public int phase;
        int frames;
        RenderTexture target;
        Texture2D reader;
        public Texture2D Reader=>reader;

        public void Begin()
        {
            results=new List<float>();
            target=new RenderTexture(160,120,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            reader=new Texture2D(160,120,TextureFormat.RGBA32,false,true);
            view.targetTexture=target;
            view.orthographic=false;
            view.usePhysicalProperties=true;
            view.sensorSize=new Vector2(36,24);
            view.lensShift=new Vector2(.13f,-.096f);
            view.focalLength=27;
            view.gateFit=Camera.GateFitMode.Fill;
            view.Render();
            phase=1;
        }
        public void Advance()
        {
            var old=RenderTexture.active;
            RenderTexture.active=target;
            reader.ReadPixels(new Rect(0,0,160,120),0,0,false);
            RenderTexture.active=old;
            for(int j=0;j<7;j++)for(int i=0;i<9;i++){
                Color c=reader.GetPixel(8+18*i,6+18*j);
                results.Add(c.r);results.Add(c.g);results.Add(c.b);
            }
            if(phase==1){
                view.gateFit=Camera.GateFitMode.Overscan;view.lensShift=new Vector2(-.12f,.15f);
                view.Render();
            }
            if(phase==2){
                view.usePhysicalProperties=false;
                view.projectionMatrix=Matrix4x4.Frustum(-.17f,.24f,-.18f,.12f,.3f,30);
                view.Render();
            }
            if(phase==3){
                view.orthographic=true;
                view.projectionMatrix=Matrix4x4.Ortho(-2.1f,1.5f,-1.48f,1.1f,.3f,30);
                view.Render();
            }
            phase++;
        }
        public void Clean()
        {
            if(!target)return;
            if(view)view.targetTexture=null;
            target.Release();
            if(Application.isPlaying){Destroy(reader);Destroy(target);}
            else{DestroyImmediate(reader);DestroyImmediate(target);}
        }
        void Start()=>Begin();
        void Update()
        {
            if(phase>0&&phase<5&&++frames%11==0)Advance();
        }
        void OnDestroy()=>Clean();
    }
}
