using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

namespace PolySpecs.Checks
{
    public static class PointerDeckFixture
    {
        public static PointerDeckProbe Create()
        {
            var stage=new GameObject("Pointer deck").AddComponent<PointerDeckProbe>();
            GameObject Child(string name,Transform root)
            {
                var go=new GameObject(name);
                go.transform.SetParent(root,false);return go;
            }
            RectTransform Rect(string name,Transform root,float width,float height)
            {
                var r=(RectTransform)new GameObject(name,typeof(RectTransform)).transform;
                r.SetParent(root,false);r.sizeDelta=new Vector2(width,height);return r;
            }
            stage.system=Child("Events",stage.transform).AddComponent<EventSystem>();
            stage.eye=Child("Camera",stage.transform).AddComponent<Camera>();
            stage.eye.tag="MainCamera";
            stage.eye.transform.position=Vector3.back*2;
            stage.eye.orthographic=true;
            stage.eye.orthographicSize=1;
            stage.eye.gameObject.AddComponent<PolyScreen>();
            stage.solid=stage.eye.gameObject.AddComponent<PhysicsRaycaster>();
            stage.flat=stage.eye.gameObject.AddComponent<Physics2DRaycaster>();
            stage.box=Child("Block",stage.transform);
            stage.box.transform.position=Vector3.back*.8f;
            stage.box.AddComponent<BoxCollider>().size=Vector3.one*.2f;
            stage.tile=Child("Tile",stage.transform);
            stage.tile.transform.position=Vector3.back*.4f;
            stage.tile.AddComponent<BoxCollider2D>().size=Vector2.one*.24f;
            var root=Rect("Panel",stage.transform,360,150);
            var canvas=root.gameObject.AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;
            canvas.worldCamera=stage.eye;
            root.localScale=.004f*Vector3.one;
            stage.front=root.gameObject.AddComponent<GraphicRaycaster>();
            stage.front.blockingMask=~0;
            stage.background=Rect("Background",root,294,116).gameObject.AddComponent<Image>();
            stage.background.color=new Color(.07f,.18f,.25f,1);
            var window=Rect("Window",root,140,90);
            stage.window=window.gameObject.AddComponent<RectMask2D>();
            stage.blocker=window.gameObject.AddComponent<CanvasGroup>();
            stage.ribbon=Rect("Ribbon",window,238,72).gameObject.AddComponent<RibbonGraphic>();
            stage.ribbon.color=new Color(.15f,1,.63f,1);
            return stage;
        }
    }
}
