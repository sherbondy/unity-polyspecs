using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using PolySpecs.XR;

namespace PolySpecs.Measurements
{
    public sealed class FocusReadout:MonoBehaviour
    {
        public XRInteractionManager manager;
        public XRInteractionGroup lg,rg;
        public SpecsInteractor left,right;
        public XRSimpleInteractable a,b;
        public FocusInteractableUpdater updater;
        public int gained,lost,entered,exited,first,last,canceled,matched;
        public int action,request;
        void Update(){Act(request);}
        public int[] values=new int[28];

        void OnEnable()
        {
            manager.focusGained+=Gain;manager.focusLost+=Lose;
            a.focusEntered.AddListener(Enter);a.focusExited.AddListener(Exit);
            a.firstFocusEntered.AddListener(First);a.lastFocusExited.AddListener(Last);
        }
        void OnDisable()
        {
            manager.focusGained-=Gain;manager.focusLost-=Lose;
            a.focusEntered.RemoveListener(Enter);a.focusExited.RemoveListener(Exit);
            a.firstFocusEntered.RemoveListener(First);a.lastFocusExited.RemoveListener(Last);
        }
        void Gain(FocusEnterEventArgs e)
        {
            gained++;
            if(e.manager==manager&&e.interactableObject==manager.lastFocused&&
                e.interactionGroup.focusInteractor==e.interactorObject)matched++;
        }
        void Lose(FocusExitEventArgs e){lost++;if(e.isCanceled)canceled++;}
        void First(FocusEnterEventArgs e){first++;}
        void Last(FocusExitEventArgs e){last++;}
        void Enter(FocusEnterEventArgs e){entered++;}
        void Exit(FocusExitEventArgs e){exited++;}
        int Target(IXRFocusInteractable value){return value==a?1:value==b?2:0;}
        int Hand(IXRInteractionGroup g){return g==lg?1:g==rg?2:0;}
        int Is(bool state){return state?1:0;}
        public void Act(int code)
        {
            if(action==code)return;
            action=code;
            if(code==1)updater.RandomizeFocusedInteractablesMesh();
            if(code==2)manager.FocusCancel(rg,b);
            if(code==3)b.focusMode=InteractableFocusMode.None;
            if(code==4)b.focusMode=InteractableFocusMode.Single;
            if(code==5)manager.FocusEnter(left,a);
            if(code==6)manager.FocusEnter(right,a);
            if(code==7)manager.CancelInteractableFocus(a);
            if(code==8)manager.FocusEnter(left,b);
            if(code==9)manager.FocusExit(lg,b);
        }
        public void LateUpdate()
        {
            values[0]=Target(lg.focusInteractable);values[1]=Target(rg.focusInteractable);
            values[2]=Is(a.isFocused);values[3]=Is(b.isFocused);
            values[4]=a.interactionGroupsFocusing.Count;values[5]=b.interactionGroupsFocusing.Count;
            values[6]=Hand(a.firstInteractionGroupFocusing);values[7]=Hand(a.GetOldestInteractorFocusing());
            values[8]=Target(manager.lastFocused);
            values[9]=Is(lg.focusInteractor==left);values[10]=Is(rg.focusInteractor==right);
            values[11]=gained;values[12]=lost;values[13]=canceled;
            values[14]=first;values[15]=entered;values[16]=last;values[17]=exited;values[18]=matched;
            values[19]=Is(a.isSelected);values[20]=Is(b.isSelected);
            values[21]=Is(manager.CanFocus(left,a));values[22]=Is(manager.IsFocusPossible(right,b));
            values[23]=Is(b.canFocus);values[24]=(int)b.focusMode;
            values[25]=Is(a.GetComponent<MeshCollider>().sharedMesh==updater.focusMeshes[0]);
            values[26]=Is(a.GetComponent<MeshFilter>().sharedMesh==updater.focusMeshes[0]);
            values[27]=Is(b.GetComponent<MeshCollider>().sharedMesh==updater.focusMeshes[0]);
        }
    }
}
