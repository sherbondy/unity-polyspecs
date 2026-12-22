using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

public sealed class InterlockTrial : HallTrial
{
    public XRInteractionManager manager;
    public XRSimpleInteractable button;
    public XRRayInteractor wand;
    public AccessRule world,hand,lockout;
    sealed class Pass : IXRSelectFilter
    {
        public bool canProcess=>true;
        public IXRFilterList<IXRSelectFilter> chain;
        public IXRSelectFilter next;
        public bool removed;
        public int calls,queued;
        public bool Process(IXRSelectInteractor p,IXRSelectInteractable x){
            calls++;
            if(chain!=null){
                removed=chain.Remove(this);
                chain.Add(next);
                queued=chain.count;
            }
            return true;
        }
    }
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        manager=new GameObject("Game").AddComponent<XRInteractionManager>();
        var key=new GameObject("Launch");
        key.transform.position=new Vector3(0,1,3);
        key.AddComponent<BoxCollider>();
        button=key.AddComponent<XRSimpleInteractable>();button.interactionManager=manager;
        wand=new GameObject("Wand").AddComponent<XRRayInteractor>();
        wand.transform.position=Vector3.right*9;wand.interactionManager=manager;
        AccessRule Rule(string title)=>new GameObject(title).AddComponent<AccessRule>();
        world=Rule("Lobby phase");hand=Rule("Player turn");lockout=Rule("Cooldown");
        lockout.allowSelect=false;
        manager.startingHoverFilters.Add(world);
        manager.startingSelectFilters.Add(world);
        wand.startingHoverFilters.Add(hand);
        wand.startingSelectFilters.Add(hand);
        button.startingHoverFilters.Add(lockout);
        button.startingSelectFilters.Add(lockout);
        button.startingInteractionStrengthFilters.Add(hand);
        button.startingInteractionStrengthFilters.Add(lockout);
    }
#endif
    void CheckPath(bool hover,bool select){
        world.visits=world.attempts=hand.visits=hand.attempts=lockout.visits=lockout.attempts=0;
        bool a=manager.IsHoverPossible(wand,button),b=manager.IsSelectPossible(wand,button);
        Add(a);Add(b);Add(world.visits);Add(hand.visits);Add(lockout.visits);
        Add(world.attempts);Add(hand.attempts);Add(lockout.attempts);
        Check(a==hover&&b==select);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            var chain=button.selectFilters;
            switch(phase){
                case 0:
                    Check(manager.startingSelectFilters.Count==1&&manager.startingHoverFilters.Count==1);
                    Check(wand.startingHoverFilters[0]==hand&&wand.startingSelectFilters[0]==hand);
                    Check(button.startingSelectFilters.Count==1&&button.startingInteractionStrengthFilters.Count==2);
                    Check(button.startingHoverFilters[0]==lockout);
                    Check(manager.hoverFilters.count==1&&wand.selectFilters.count==1);
                    CheckPath(true,false);
                    Check(lockout.attempts==1);
                    world.allowHover=false;hand.allowSelect=false;
                    CheckPath(false,false);
                    Check(hand.visits==0&&lockout.visits==0&&lockout.attempts==0);
                    world.allowHover=true;
                    hand.enabled=false;lockout.allowSelect=true;
                    CheckPath(true,true);Check(hand.visits==0&&hand.attempts==0);
                    break;
                case 1:
                    hand.enabled=true;hand.allowSelect=true;
                    chain.Clear();
                    Check(chain.count==0&&button.startingSelectFilters.Count==1);
                    var next=new Pass();
                    var first=new Pass{chain=chain,next=next};
                    chain.Add(first);chain.Add(first);chain.Add(lockout);
                    Check(chain.count==2);
                    CheckPath(true,true);
                    Check(first.calls==1&&next.calls==0&&first.removed&&first.queued==2);
                    CheckPath(true,true);
                    Check(first.calls==1&&next.calls==1);
                    Check(ReferenceEquals(chain.GetAt(0),lockout)&&chain.GetAt(1)==next);
                    chain.MoveTo(next,0);
                    var copy=new List<IXRSelectFilter>{first};chain.GetAll(copy);
                    Check(copy.Count==2&&copy[0]==next&&ReferenceEquals(copy[1],lockout));
                    Check(chain.Remove(next)&&!chain.Remove(next));Add(chain.count);
                    break;
                case 2:
                    Check(ReferenceEquals(manager.selectFilters.GetAt(0),world));
                    hand.allowHover=false;
                    Check(!((IXRHoverInteractor)wand).CanHover(button));
                    Check(((IXRHoverInteractable)button).IsHoverableBy(wand));
                    Check(((IXRSelectInteractor)wand).CanSelect(button));
                    lockout.allowSelect=false;
                    Check(!((IXRSelectInteractable)button).IsSelectableBy(wand));
                    CheckPath(false,false);
                    var strength=button.interactionStrengthFilters;
                    Check(strength.count==2);hand.scale=.4f;lockout.bias=.12f;
                    float value=.8f;
                    for(int i=0;i<strength.count;i++)value=strength.GetAt(i).Process(wand,button,value);
                    Add(value);Check(Mathf.Abs(value-.44f)<.00001f);
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
