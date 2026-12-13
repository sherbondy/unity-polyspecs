using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.UI;
using PolySpecs.XR;

namespace PolySpecs.Arcade
{
    /// <summary>Two independent native XR Poke Interactors, a world-space Canvas,
    /// filtered 3D targets and an XR Hands landmark monitor.</summary>
    public sealed class HandLab : MonoBehaviour
    {
        public SpecsHandVisual left,right;
        public XRPokeInteractor leftPoke,rightPoke;
        public XRSimpleInteractable reset,gate;
        public Button pad;
        public Toggle wires,estimates,skin;
        public GameObject leftSkin,rightSkin;
        public Slider thickness;
        public Text leftLabel,rightLabel,action,level,feedback;
        public TextMesh gateLabel;
        public int taps,entered,exited;
        float last;
        string focus="";
        void OnEnable()
        {
            pad.onClick.AddListener(Tap);
            reset.selectEntered.AddListener(Restart);
            gate.selectEntered.AddListener(ChangeRight);
            leftPoke.uiHoverEntered.AddListener(Enter);
            rightPoke.uiHoverEntered.AddListener(Enter);
            leftPoke.uiHoverExited.AddListener(Exit);
            rightPoke.uiHoverExited.AddListener(Exit);
        }
        void OnDisable()
        {
            pad.onClick.RemoveListener(Tap);
            reset.selectEntered.RemoveListener(Restart);
            gate.selectEntered.RemoveListener(ChangeRight);
            leftPoke.uiHoverEntered.RemoveListener(Enter);
            rightPoke.uiHoverEntered.RemoveListener(Enter);
            leftPoke.uiHoverExited.RemoveListener(Exit);
            rightPoke.uiHoverExited.RemoveListener(Exit);
        }
        void Enter(UIHoverEventArgs args)
        {
            entered++;
            if(args.uiObject)focus=args.uiObject.name;
        }
        void Exit(UIHoverEventArgs args)
        {
            exited++;
            if(args.uiObject&&args.uiObject.name==focus)focus="";
        }
        void Tap(){taps++;last=1.15f;}
        void ChangeRight(SelectEnterEventArgs args)
        {
            rightPoke.enableUIInteraction=!rightPoke.enableUIInteraction;
        }
        void Restart(SelectEnterEventArgs args)
        {
            taps=0;last=0;focus="";
            estimates.isOn=true;wires.isOn=true;thickness.value=1;
            if(skin)skin.isOn=true;
            rightPoke.enableUIInteraction=true;
        }
        static string Joints(string title,SpecsHandVisual hand)
        {
            int valid=hand.TrackedCount,inferred=hand.EstimatedCount;
            return valid==0?title+"   /   waiting":title+"   "+(valid-inferred).ToString()+" + "+inferred.ToString();
        }
        void LateUpdate()
        {
            leftLabel.text=Joints("L",left);
            rightLabel.text=Joints("R",right);
            bool showSkin=skin&&skin.isOn;
            if(leftSkin&&leftSkin.activeSelf!=showSkin)leftSkin.SetActive(showSkin);
            if(rightSkin&&rightSkin.activeSelf!=showSkin)rightSkin.SetActive(showSkin);
            left.showJoints=right.showJoints=!showSkin||wires.isOn;
            left.showBones=right.showBones=wires.isOn;
            left.showEstimates=right.showEstimates=estimates.isOn;
            left.thickness=right.thickness=thickness.value;
            level.text="Weight   "+Mathf.RoundToInt(thickness.value*100).ToString()+"%";
            action.text=taps==0?"Poke to count":"Pokes    "+taps.ToString();
            gateLabel.text=rightPoke.enableUIInteraction?"Right UI   ON":"Right UI   OFF";
            last=Mathf.Max(0,last-Time.unscaledDeltaTime);
            feedback.text=last>0?"Contact registered":focus!=""?"Hover   /   "+focus:
                rightPoke.enableUIInteraction?"Reach forward with one index finger":"Right hand uses 3D controls only";
        }
    }
}
