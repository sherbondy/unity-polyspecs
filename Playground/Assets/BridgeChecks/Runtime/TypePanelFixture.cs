using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public static class TypePanelFixture
    {
        public static TypePanelProbe Create()
        {
            var rig=new GameObject("Base camp");
            var camera=new GameObject("Eye").AddComponent<Camera>();
            camera.transform.SetParent(rig.transform,false);
            camera.tag="MainCamera";
            camera.transform.position=Vector3.back*1.6f;
            var menu=new GameObject("Wayfinding",typeof(RectTransform),typeof(Canvas));
            menu.transform.SetParent(rig.transform,false);
            menu.GetComponent<RectTransform>().sizeDelta=new Vector2(460,166);
            menu.transform.localScale=Vector3.one*.00168f;
            var canvas=menu.GetComponent<Canvas>();
            canvas.worldCamera=camera;
            canvas.renderMode=RenderMode.WorldSpace;
            var p=rig.AddComponent<TypePanelProbe>();
            p.face=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            GameObject Rect(string name,int x,int y,int w,int h)
            {
                var go=new GameObject(name,typeof(RectTransform),typeof(CanvasRenderer));
                var r=(RectTransform)go.transform;
                r.SetParent(menu.transform,false);
                r.sizeDelta=new Vector2(w,h);r.anchoredPosition=new Vector2(x,y);
                return go;
            }
            Text Label(string name,int x,int y,int w,int h,int size,TextAnchor a,Color color)
            {
                var t=Rect(name,x,y,w,h).AddComponent<Text>();
                t.font=p.face;t.fontSize=size;t.alignment=a;t.color=color;t.raycastTarget=false;
                t.horizontalOverflow=HorizontalWrapMode.Overflow;t.verticalOverflow=VerticalWrapMode.Overflow;
                return t;
            }
            var aqua=new Color(.44f,1,.83f);
            var card=Rect("Card",0,0,448,154).AddComponent<Image>();
            card.color=new Color(.05f,.12f,.25f,.96f);
            var stripe=Rect("Route",0,-46,378,6).AddComponent<Image>();
            stripe.color=aqua;p.bar=stripe.gameObject.AddComponent<Shadow>();
            p.heading=Label("Heading",-58,29,264,56,22,TextAnchor.MiddleCenter,Color.white);
            p.shade=p.heading.gameObject.AddComponent<Shadow>();
            p.caption=Label("Caption",-38,-13,304,30,16,TextAnchor.MiddleLeft,aqua);
            p.counter=Label("Counter",134,28,108,48,16,TextAnchor.MiddleRight,new Color(1,.86f,.46f));
            p.counter.horizontalOverflow=HorizontalWrapMode.Wrap;p.counter.verticalOverflow=VerticalWrapMode.Truncate;
            p.stroke=p.counter.gameObject.AddComponent<Outline>();
            p.measure=Label("Sizing",0,0,82,36,20,TextAnchor.MiddleCenter,Color.clear);
            return p;
        }
    }
}
