using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>Photograph three birds with a second Unity camera. The album contains only rendered game art.</summary>
    public sealed class FieldNotes : MonoBehaviour
    {
        public Camera viewfinder;
        public RawImage monitor;
        public RawImage[] prints;
        public Transform[] birds;
        public FieldSubject[] subjects;
        public GameObject reticle;
        public Button shutter, wide, reset;
        public Text prompt, score, resetLabel;
        public Image flash;
        public int focus, hover, count;
        public bool ready, complete;
        RenderTexture[] album;
        RenderTexture live;
        Vector3 start;
        float clock, blend, fromSize, delay, exposure;
        const float WideSize=3.375f, PortraitSize=1.42f;
        const string Instruction="Choose a bird to zoom in";

        void OnEnable()
        {
            shutter.onClick.AddListener(Shoot);
            wide.onClick.AddListener(ZoomOut);
            reset.onClick.AddListener(Restart);
            live=new RenderTexture(640,360,16,RenderTextureFormat.ARGB32);
            live.Create();
            viewfinder.targetTexture=live;
            viewfinder.enabled=true;
            viewfinder.aspect=16f/9f;
            monitor.texture=live;
            album=new RenderTexture[prints.Length];
            Restart();
        }
        void ClearAlbum()
        {
            for(int i=0;i<prints.Length;i++){
                prints[i].enabled=false;
                prints[i].texture=null;
                if(!album[i])continue;
                album[i].Release();
                Destroy(album[i]);
                album[i]=null;
            }
        }
        void OnDisable()
        {
            shutter.onClick.RemoveListener(Shoot);
            wide.onClick.RemoveListener(ZoomOut);
            reset.onClick.RemoveListener(Restart);
            ClearAlbum();
            viewfinder.enabled=false;
            viewfinder.targetTexture=null;
            monitor.texture=null;
            live.Release();
            Destroy(live);
        }
        public void Restart()
        {
            ClearAlbum();
            clock=delay=exposure=0;
            flash.enabled=false;
            count=0;
            ready=complete=false;
            score.text="0 / 3";
            resetLabel.text="Reset";
            viewfinder.transform.position=Vector3.back*10;
            viewfinder.orthographicSize=WideSize;
            SetFocus(-1);
            blend=1;
            PlaceSubjects();
        }
        public void Preview(int index)
        {
            if(focus>=0||complete||index<0||index>=birds.Length||album[index])return;
            hover=index;
            prompt.text="Focus on "+birds[index].name;
        }
        public void Leave(int index)
        {
            if(hover!=index)return;
            hover=-1;
            if(focus<0&&!complete)prompt.text=Instruction;
        }
        public void Focus(int index)
        {
            if(focus>=0||complete||index<0||index>=birds.Length||album[index])return;
            SetFocus(index);
        }
        public void ZoomOut()
        {
            if(focus>=0)SetFocus(-1);
        }
        void SetFocus(int index)
        {
            start=viewfinder.transform.position;
            fromSize=viewfinder.orthographicSize;
            hover=-1;
            focus=index;
            blend=delay=0;
            ready=false;
            wide.interactable=focus>=0;
            shutter.interactable=false;
            reticle.SetActive(focus>=0);
            for(int i=0;i<subjects.Length;i++)
                subjects[i].gameObject.SetActive(false);
            prompt.text=complete?"All three portraits saved":focus<0?Instruction:"Focusing on "+birds[focus].name;
        }
        public void Shoot()
        {
            if(!ready||focus<0||album[focus])return;
            var print=new RenderTexture(256,144,0,RenderTextureFormat.ARGB32);
            print.Create();
            // Preserve a completed frame, then restore the caller's active surface.
            var previous=RenderTexture.active;
            Graphics.Blit(live,print);
            RenderTexture.active=previous;
            album[focus]=print;
            prints[focus].texture=print;
            prints[focus].enabled=true;
            count++;
            score.text=count+" / 3";
            complete=count==birds.Length;
            if(complete)resetLabel.text="Again";
            exposure=1;
            flash.enabled=true;
            SetFocus(-1);
        }
        void PlaceSubjects()
        {
            for(int i=0;i<subjects.Length;i++){
                if(album[i])continue;
                var subject=subjects[i];
                var p=viewfinder.WorldToViewportPoint(birds[i].position);
                subject.frame.anchoredPosition=new Vector2((p.x-.5f)*1152,(p.y-.5f)*648);
                if(!subject.gameObject.activeSelf)subject.gameObject.SetActive(true);
            }
        }
        void Update()
        {
            float dt=Mathf.Min(Time.deltaTime,.08f);
            clock+=dt;
            if(exposure>0){
                exposure=Mathf.Max(0,exposure-dt*4);
                flash.color=new Color(1,1,.95f,.78f*exposure);
                if(exposure<=0)flash.enabled=false;
            }
            for(int i=0;i<birds.Length;i++){
                float a=clock*(2.1f+.35f*i)+i*1.83f;
                birds[i].localPosition=Vector3.up*(.055f+.055f*Mathf.Sin(a));
                birds[i].localEulerAngles=new Vector3(0,13*Mathf.Sin(a*.51f),4*Mathf.Cos(a));
            }
            if(blend<1){
                blend=Mathf.Min(1,blend+dt*2.35f);
                float k=blend*blend*(3-2*blend);
                Vector3 center=Vector3.back*10;
                if(focus>=0){
                    var p=birds[focus].parent.position;
                    center.x=p.x;
                    center.y=p.y+.08f;
                }
                viewfinder.transform.position=Vector3.Lerp(start,center,k);
                viewfinder.orthographicSize=Mathf.Lerp(fromSize,focus>=0?PortraitSize:WideSize,k);
                return;
            }
            if(focus<0){
                if(!complete)PlaceSubjects();
            }else if(!ready){
                // Leave time for the completed close-up to reach the render target.
                delay+=dt;
                if(delay>=.12f){
                    ready=true;
                    prompt.text=birds[focus].name+" in focus";
                    shutter.interactable=true;
                }
            }
        }
    }
}
