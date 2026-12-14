using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>A moving focus bracket that accepts click, ray and fingertip events.</summary>
    public sealed class FieldSubject : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler
    {
        public FieldNotes journal;
        public Button key;
        public RectTransform frame;
        public int index;
        void OnEnable()=>key.onClick.AddListener(Choose);
        void OnDisable()=>key.onClick.RemoveListener(Choose);
        public void Choose()=>journal.Focus(index);
        public void OnPointerEnter(PointerEventData eventData)=>journal.Preview(index);
        public void OnPointerExit(PointerEventData eventData)=>journal.Leave(index);
    }
}
