using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.XR
{
    /// <summary>Show XRI hover and press feedback without moving the collider.
    /// Multiple hands share the hovered and selected state of the interactable.</summary>
    [DisallowMultipleComponent,AddComponentMenu("PolySpecs/XR/Focus Feedback")]
    public sealed class SpecsFocus : MonoBehaviour
    {
        public XRBaseInteractable target;
        public GameObject hoverArt,pressedArt;
        public TextMesh caption;
        public Color hoverTint=Color.white,pressedTint=new Color(1,.81f,.32f);
        [Range(.8f,1.25f)] public float hoverScale=1.09f,pressedScale=.94f;
        [Min(0),Tooltip("Keep brief presses visible for at least this many seconds.")] public float minimumPress=.125f;
        bool resting;
        Color original;
        Vector3 basis;
        float amount=1,remaining,entry,compression;
        /// <summary>Animated focus strength for secondary effects, from zero to one.</summary>
        public float FocusAmount=>entry;
        /// <summary>Animated contact strength, from zero to one.</summary>
        public float PressAmount=>compression;
        void OnEnable(){
            resting=false;
            if(caption){original=caption.color;basis=caption.transform.localScale;}
        }
        static void Show(GameObject obj,bool visible){
            if(obj&&obj.activeSelf!=visible)obj.SetActive(visible);
        }
        void OnDisable(){
            remaining=entry=compression=0;amount=1;
            Show(hoverArt,false);Show(pressedArt,false);
            if(caption){caption.color=original;caption.transform.localScale=basis;}
        }
        void LateUpdate(){
            bool selected=target&&target.isSelected;
            bool hover=target&&target.isHovered;
            // A large board can have many idle controls. Finish the exit once, then
            // leave transforms, text colour and scene dirtiness alone until the next contact.
            if(resting&&!selected&&!hover)return;
            resting=!selected&&!hover&&remaining==0&&entry==0&&compression==0&&amount==1;
            remaining=selected?minimumPress:Mathf.Max(0,remaining-Time.unscaledDeltaTime);
            bool active=selected||remaining>0;
            float step=Time.unscaledDeltaTime;
            entry=Mathf.MoveTowards(entry,hover||active?1:0,step*(hover?11:8));
            compression=Mathf.MoveTowards(compression,active?1:0,step*(active?16:10));
            Show(hoverArt,entry>0&&compression<=0);Show(pressedArt,compression>0);
            if(hoverArt)hoverArt.transform.localScale=new Vector3(.8f+.2f*entry,.65f+.35f*entry,1);
            if(pressedArt)pressedArt.transform.localScale=new Vector3(1-.08f*compression,1-.14f*compression,1);
            if(!caption)return;
            amount=Mathf.MoveTowards(amount,active?pressedScale:hover?hoverScale:1,Time.unscaledDeltaTime*2.5f);
            caption.transform.localScale=basis*amount;
            caption.color=active?pressedTint:hover?hoverTint:original;
        }
    }
}
