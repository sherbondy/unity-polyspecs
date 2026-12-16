using DG.Tweening;
using UnityEngine;
using UnityEngine.Audio;

// Animate nested rich text, a score above 2^63 and a named mixer
// parameter together. Only the parameter is evaluated. No audio is played.
public sealed class TickerTrial : PackageTrial
{
    const string caption="<color=#88ddff>Arc <b>12</b></color> + <i>PERFECT</i>";
    const ulong first=0x90123456789abcdeUL;
    const ulong last=first+0x123456UL;
    public AudioMixer mixer;
    public string gain;
    ulong score=first;
    string label="<b>Go</b>";
    int frame,loops;
    Sequence sequence;
    void Start(){
        try{
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
            Check(mixer.SetFloat(gain,-8),"mixer control");
            sequence=DOTween.Sequence().SetUpdate(UpdateType.Manual).SetLoops(2,LoopType.Yoyo)
                .OnStepComplete(()=>++loops);
            sequence.Append(DOTween.To(()=>label,x=>label=x,caption,.5f)
                .SetOptions(true,ScrambleMode.None).SetEase(Ease.Linear));
            sequence.Join(DOTween.To(()=>score,x=>score=x,last,.5f).SetEase(Ease.InOutQuad));
            sequence.Join(mixer.DOSetFloat(gain,-32,.5f).SetEase(Ease.Linear));
            Sample();
        }catch(System.Exception e){failure=e.Message;complete=true;}
    }
    void Sample(){
        Check(mixer.GetFloat(gain,out var value),"mixer read");
        Record(value);Record(loops);
        for(int j=0;j<4;j++)Record((ushort)(score>>(j*16)));
        Check(label.Length<81,"caption length");
        Record(label.Length);
        for(int j=0;j<80;j++)Record(j<label.Length?label[j]:0);
    }
    void Update(){
        if(complete)return;
        try{
            DOTween.ManualUpdate(1f/32,1f/32);
            Sample();
            if(++frame==16){
                Check(label==caption,"caption");
                Check(score==last,"score");
                Check(loops==1,"turn");
            }
            if(frame<32)return;
            Check(loops==2&&label=="<b>Go</b>"&&score==first,"rewind");
            Check(mixer.ClearFloat(gain),"restore");
            Finish();
        }catch(System.Exception e){failure=e.Message;complete=true;}
    }
    void OnDestroy(){sequence?.Kill();}
}
