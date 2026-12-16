using System;
using DG.Tweening;
using UnityEngine;

// The library drives three kinematic bodies, with Unity and the Lens both
// stepping their normal 2D world at the same explicit interval.
public sealed class HopsTrial : PackageTrial
{
    public Rigidbody2D slider,jumper,runner;
    SimulationMode2D previous;
    const float step=1f/64;
    int events,frame;
    Sequence group;
    void Start()
    {
        previous=Physics2D.simulationMode;
        try{
            Physics2D.simulationMode=SimulationMode2D.Script;
            Physics2D.SyncTransforms();
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
            group=DOTween.Sequence().SetUpdate(UpdateType.Manual).SetLoops(2,LoopType.Yoyo)
                .OnStepComplete(()=>++events);
            group.Append(slider.DOMove(new Vector2(.65f,.2f),.5f).SetEase(Ease.InOutSine));
            group.Join(slider.DORotate(70,.5f).SetEase(Ease.InOutQuad));
            group.Join(jumper.DOJump(new Vector2(.6f,-.2f),.15f,2,.5f).SetEase(Ease.Linear));
            var route=new[]{new Vector2(-.25f,.48f),new Vector2(.11f,.31f),
                new Vector2(.31f,.42f),new Vector2(.71f,.38f)};
            group.Join(runner.DOPath(route,.5f,PathType.CatmullRom,PathMode.TopDown2D,20).SetEase(Ease.Linear));
            Sample();
        }catch(Exception e){failure=e.Message;complete=true;}
    }
    void Body(Rigidbody2D body)
    {
        var p=body.position;
        Record(p.x);Record(p.y);Record(body.rotation);
        Position(body.transform.position);
        var travel=body.linearVelocity;
        Record(travel.x);Record(travel.y);Record(body.angularVelocity);
    }
    void Sample(){
        Body(slider);Body(jumper);Body(runner);Record(events);
    }
    void Update()
    {
        if(complete)return;
        try{
            DOTween.ManualUpdate(step,step);
            Check(Physics2D.Simulate(step),"manual simulation");
            Sample();
            ++frame;
            if(frame==32){
                Check(events==1,"first loop");
                Check((slider.position-new Vector2(.65f,.2f)).magnitude<.0001f,"arrival");
                Check(Mathf.Abs(slider.rotation-70)<.001f,"heading");
                Check((runner.position-new Vector2(.71f,.38f)).magnitude<.0001f,"path end");
            }
            if(frame<64)return;
            Check(events==2,"rewind");
            Check((slider.position-new Vector2(-.65f,0)).magnitude<.0001f,"home");
            Check(Mathf.Abs(slider.rotation)<.001f,"initial angle");
            Check((runner.position-new Vector2(-.6f,.38f)).magnitude<.0001f,"path start");
            Finish();
        }catch(Exception e){failure=e.Message;complete=true;}
    }
    void OnDestroy(){
        group?.Kill();
        Physics2D.simulationMode=previous;
    }
}
