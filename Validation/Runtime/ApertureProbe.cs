using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    public sealed class ApertureProbe : MonoBehaviour
    {
        public Camera view;
        public Renderer liveMonitor,frozenMonitor;
        public Transform nearTile;
        public List<float> results;
        public int phase;
        int tick;
        RenderTexture live,frozen;
        Texture2D sampler;
        void Start()=>Begin();
        public void Begin()
        {
            results=new List<float>();
            live=new RenderTexture(128,96,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            live.filterMode=FilterMode.Point;
            frozen=new RenderTexture(128,96,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            frozen.filterMode=FilterMode.Point;
            sampler=new Texture2D(128,96,TextureFormat.RGBA32,false,true);
            liveMonitor.sharedMaterial.mainTexture=live;
            frozenMonitor.sharedMaterial.mainTexture=frozen;
            view.targetTexture=live;
            view.Render();
            phase=1;
        }
        void Sample(RenderTexture source)
        {
            var old=RenderTexture.active;
            RenderTexture.active=source;
            sampler.ReadPixels(new Rect(0,0,128,96),0,0,false);
            RenderTexture.active=old;
            for(int j=0;j<5;j++)for(int i=0;i<7;i++){
                Color c=sampler.GetPixel(16+16*i,16+16*j);
                results.Add(c.r);results.Add(c.g);results.Add(c.b);
            }
        }
        public void Advance()
        {
            if(phase==1){
                Sample(live);
                var old=RenderTexture.active;
                Graphics.Blit(live,frozen);
                RenderTexture.active=old;
                nearTile.localPosition=new Vector3(1,0,-.4f);
                view.cullingMask|=1<<28;
                view.Render();
            }else if(phase==2){
                Sample(live);Sample(frozen);
                view.orthographic=false;view.fieldOfView=46;
                view.transform.position=new Vector3(.35f,0,-4.5f);
                view.cullingMask=1<<29;
                view.enabled=true;
                if(!Application.isPlaying)view.Render();
            }else if(phase==3){
                Sample(live);Sample(frozen);
                view.enabled=false;
            }
            phase++;
        }
        void Update()
        {
            if(phase>0&&phase<4&&++tick%12==0)Advance();
        }
        public void Clean()
        {
            if(!live&&!frozen&&!sampler)return;
            if(view)view.targetTexture=null;
            if(liveMonitor)liveMonitor.sharedMaterial.mainTexture=null;
            if(frozenMonitor)frozenMonitor.sharedMaterial.mainTexture=null;
            if(live)live.Release();
            if(frozen)frozen.Release();
            if(Application.isPlaying){Destroy(live);Destroy(frozen);Destroy(sampler);}
            else{DestroyImmediate(live);DestroyImmediate(frozen);DestroyImmediate(sampler);}
        }
        void OnDestroy()=>Clean();
    }
}
