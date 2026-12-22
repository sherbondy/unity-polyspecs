#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_WHEEL_PLAYER
using System;
using System.IO;
using System.Linq;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;

// Desktop-only observer. The game needs the same uGUI migration on both targets.
// Send navigation commands into the original action methods. Lens input
// starts one level earlier, using KeyDown and the original Update method.
[DefaultExecutionOrder(-300)]
public sealed class WheelReference : MonoBehaviour
{
    CarouselController wheel;
    string file;
    int frames,errors;
    static readonly int[] watch={6,11,14,18,26,30,35,39,43,52,59,69,74,81,90,101,107,113,126,133,145,152,163,170,182,192};
    static readonly int[] events={9,28,36,54,71,76,85,103,108,128,147,165,184};
    static readonly int[] turn={-1,0,1,1,0,0,1,0,-1,-1,-1,-1,0};
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        var p=new DirectoryInfo(Application.dataPath);
        while(p!=null&&p.Name!="Wheel.app")p=p.Parent;
        if(p==null||p.Parent==null||!p.Parent.FullName.Contains("/.work/Unity67/Carousel/Builds/Carousel-")){
            Application.Quit(4);return;
        }
        var observer=new GameObject("Wheel observer").AddComponent<WheelReference>();
        observer.file=Path.Combine(p.Parent.FullName,"wheel.ndjson");
        if(File.Exists(observer.file)){Application.Quit(5);return;}
        observer.wheel=GameObject.Find("CarouselController").GetComponent<CarouselController>();
        Time.captureFramerate=30;
        Application.targetFrameRate=60;
        Application.logMessageReceived+=observer.Record;
    }
    void Record(string line,string stack,LogType kind){
        if(kind==LogType.Exception||kind==LogType.Error||kind==LogType.Assert)errors++;
    }
    int Read(string key)=>(int)typeof(CarouselController).GetField(key,System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic).GetValue(wheel);
    void Update(){
        ++frames;
        if(frames>watch.Last()+2){Application.Quit(10);return;}
        int i=Array.IndexOf(events,frames);
        if(i<0)return;
        if(turn[i]!=0)wheel.SendMessage("RotateCarousel",turn[i]);
        else if(Read("currentCardID")!=Read("activatedCardID"))wheel.SendMessage("ActivateCurrentCard");
    }
    static int Fingerprint(string s){
        unchecked{
            uint h=2166136261;
            foreach(char c in s??"")h=(h^c)*16777619;
            return (int)h;
        }
    }
    static int[] Snapshot(CarouselController w){
        var p=w.profilePanelUI;
        var button=w.activatePanelUI.activateDisplayText;
        var rotation=w.carouselRootTransform.localRotation*Vector3.forward;
        var a=new List<int>();
        a.Add(Fingerprint(p.profileDisplayName.text));
        a.Add(Fingerprint(p.profileDescriptionText.text));
        a.Add(Fingerprint(p.profileDisplayIcon.sprite?.name));
        a.Add(Fingerprint(button.text));
        Color32 c=button.color;
        a.Add(c.r);a.Add(c.g);a.Add(c.b);a.Add(c.a);
        foreach(var s in p.skillDisplays){
            a.Add(Fingerprint(s.skillDisplayName.text));
            a.Add(Fingerprint(s.skillDisplayIcon.sprite?.name));
        }
        foreach(var card in w.carouselCardBehaviours){
            a.Add(card.cardDisplaysToHideAndShow.Count(x=>x.activeSelf));
            var medal=card.medalDisplayUI;
            a.Add(medal.activateContinuousParticleSystem.isPlaying?1:0);
        }
        a.Add(Mathf.RoundToInt(rotation.x*10000));
        a.Add(Mathf.RoundToInt(rotation.y*10000));
        a.Add(Mathf.RoundToInt(rotation.z*10000));
        return a.ToArray();
    }
    void LateUpdate(){
        if(Array.IndexOf(watch,frames)<0)return;
        try{
            var row=new List<int>{frames,Read("currentCardID"),Read("activatedCardID")};
            row.AddRange(Snapshot(wheel));
            File.AppendAllText(file,"["+string.Join(",",row)+"]\n");
            if(frames==watch.Last()){
                Debug.Log("Wheel recorded "+watch.Length+" frames and "+errors+" errors");
                Application.Quit(errors==0?0:6);
            }
        }catch(Exception ex){Debug.LogException(ex);Application.Quit(8);}
    }
}
#endif
