using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class CanvasSpaceChecks
    {
        [UnityTest]
        public IEnumerator CameraAndLocalDragBeyondGraphic()
        {
            var root = new GameObject("Pointer surface", typeof(RectTransform), typeof(Canvas), typeof(GraphicRaycaster));
            var view = new GameObject("Pointer view").AddComponent<Camera>();
            GameObject events = null;
            try
            {
                if (!EventSystem.current) events = new GameObject("Pointer events", typeof(EventSystem));
                view.enabled = false;
                view.transform.position = Vector3.back * 2;
                view.nearClipPlane = .25f;
                var canvas = root.GetComponent<Canvas>();
                canvas.renderMode = RenderMode.WorldSpace;
                canvas.worldCamera = view;
                canvas.sortingOrder = 7;
                root.transform.localScale = Vector3.one * .003f;
                ((RectTransform)root.transform).sizeDelta = new Vector2(560,320);
                var image = new GameObject("Board", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
                image.transform.SetParent(root.transform, false);
                image.rectTransform.sizeDelta = new Vector2(140,90);
                var probe = image.gameObject.AddComponent<CanvasSpaceProbe>();
                probe.view = view;
                probe.canvas = canvas;
                probe.target = image.rectTransform;
                var dot = new GameObject("Marker", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
                dot.transform.SetParent(image.transform,false);
                dot.raycastTarget = false;
                probe.marker = dot.rectTransform;
                probe.marker.sizeDelta = new Vector2(20,10);
                probe.marker.anchoredPosition = new Vector2(14,9);
                yield return null;
                Canvas.ForceUpdateCanvases();
                Assert.That(probe.checks,Is.EqualTo(14));
                var board = image.gameObject;
                var e = new PointerEventData(EventSystem.current);
                var raycaster = root.GetComponent<GraphicRaycaster>();
                var hits = new List<RaycastResult>();
                void Aim(float x)
                {
                    var point = probe.target.TransformPoint(new Vector3(x,x*.2f,0));
                    e.position = RectTransformUtility.WorldToScreenPoint(view,point);
                    hits.Clear();
                    raycaster.Raycast(e,hits);
                    e.pointerCurrentRaycast = hits.Count > 0 ? hits[0] : default;
                }
                Aim(0);
                Assert.That(e.pointerCurrentRaycast.gameObject,Is.EqualTo(board));
                e.pointerPressRaycast = e.pointerCurrentRaycast;
                ExecuteEvents.Execute(board,e,ExecuteEvents.pointerDownHandler);
                ExecuteEvents.Execute(board,e,ExecuteEvents.initializePotentialDrag);
                Assert.That(e.useDragThreshold,Is.False);
                Aim(30);
                ExecuteEvents.Execute(board,e,ExecuteEvents.beginDragHandler);
                ExecuteEvents.Execute(board,e,ExecuteEvents.dragHandler);
                Aim(110);
                Assert.That(e.enterEventCamera,Is.Null);
                Assert.That(e.pressEventCamera,Is.EqualTo(view));
                ExecuteEvents.Execute(board,e,ExecuteEvents.dragHandler);
                ExecuteEvents.Execute(board,e,ExecuteEvents.endDragHandler);
                Assert.That(probe.presses,Is.EqualTo(1));
                Assert.That(probe.starts,Is.EqualTo(1));
                Assert.That(probe.moves,Is.EqualTo(2));
                Assert.That(probe.ends,Is.EqualTo(1));
                Assert.That(Vector2.Distance(probe.marker.anchoredPosition,new Vector2(110,22)),Is.LessThan(.001f));
            }
            finally
            {
                if (events) Object.Destroy(events);
                Object.Destroy(view.gameObject);
                Object.Destroy(root);
            }
        }
    }
}
