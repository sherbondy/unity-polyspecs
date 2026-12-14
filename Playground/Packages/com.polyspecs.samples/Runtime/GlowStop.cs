using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>A Glowbrook destination. Preview the route on hover and travel on click.</summary>
    public sealed class GlowStop : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler
    {
        public Glowbrook pond;
        public Button key;
        public int index;
        void OnEnable()=>key.onClick.AddListener(Visit);
        void OnDisable()=>key.onClick.RemoveListener(Visit);
        public void Visit()=>pond.Travel(index);
        public void OnPointerEnter(PointerEventData eventData)=>pond.Preview(index);
        public void OnPointerExit(PointerEventData eventData)=>pond.Leave(index);
    }
}
