using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

namespace PolySpecs.Checks
{
    public sealed class ReaderProbe : MonoBehaviour, IXRInputValueReader<float>
    {
        public XRInputValueReader<float> direct,linked,custom;
        public XRInputValueReader<Vector2> axis;
        public XRInputButtonReader button;
        public bool manual,delegated,delayed,pressed,released;
        public float directValue,linkedValue,customValue;
        public int frames;

        float IXRInputValueReader<float>.ReadValue()=>.375f;
        bool IXRInputValueReader<float>.TryReadValue(out float value)
        {
            value=.375f;
            return true;
        }
        void OnEnable()
        {
            direct.EnableDirectActionIfModeUsed();
            linked.inputActionReference.action.Enable();
        }
        void OnDisable()
        {
            linked.inputActionReference.action.Disable();
            direct.DisableDirectActionIfModeUsed();
        }
        void Start()
        {
            manual=axis.TryReadValue(out var p)&&p==new Vector2(.25f,-.75f);
            delegated=custom.TryReadValue(out customValue)&&customValue==.375f;
            button.QueueManualState(true,.8f);
            delayed=!button.ReadIsPerformed();
        }
        void Update()
        {
            directValue=direct.ReadValue();linkedValue=linked.ReadValue();
            if(button.ReadWasPerformedThisFrame()){
                pressed=button.ReadIsPerformed()&&button.ReadValue()==.8f;
                button.QueueManualState(false,0);
            }
            if(button.ReadWasCompletedThisFrame())released=!button.ReadIsPerformed();
            if(++frames==6&&pressed&&released&&delayed&&manual&&delegated)
                Debug.Log("PolySpecs XRI readers PASS");
        }
    }
}
