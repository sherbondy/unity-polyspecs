using System;
using UnityEngine;
using UnityEngine.Video;

namespace PolySpecs.Checks
{
    public sealed class VideoProbe: MonoBehaviour
    {
        public VideoPlayer player;
        public Renderer surface;
        public long frame,count;
        public double now;
        public int shown,seeked,ready;
        public string clock;
        public bool bound;

        void Start()
        {
            var rt=new RenderTexture(176,96,0);
            var material=new Material(Shader.Find("Unlit/Texture"));
            material.mainTexture=rt;
            bound=rt.Create()&&rt.IsCreated();
            player.targetTexture=rt;
            surface.material=material;
            player.prepareCompleted+=Prepared;
            player.seekCompleted+=Sought;
            player.Play();
        }

        void Prepared(VideoPlayer _){ready++;}
        void Sought(VideoPlayer _){seeked++;}

        void Update()
        {
            frame=player.frame;
            count=(long)player.frameCount;
            now=player.time;
            var time=TimeSpan.FromSeconds(now);
            clock=string.Format("{0:D2}:{1:D2}",time.Minutes,time.Seconds);
            if(player.isPlaying&&player.isPrepared)shown++;
        }

        public void Seek()
        {
            player.Pause();
            player.frame=45;
        }

        public void Step()
        {
            player.StepForward();
        }

        public void Resume()
        {
            player.Play();
        }
    }
}
