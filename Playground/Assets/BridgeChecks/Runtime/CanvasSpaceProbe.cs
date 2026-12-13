using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class CanvasSpaceProbe : MonoBehaviour, IBeginDragHandler, IDragHandler,
        IEndDragHandler, IPointerDownHandler, IInitializePotentialDragHandler
    {
        public RectTransform target, marker;
        public Canvas canvas;
        public Camera view;
        public int checks, presses, starts, moves, ends;
        public Vector2 dragPoint;

        void Start()
        {
            if (canvas.isRootCanvas && canvas.rootCanvas == canvas && canvas.worldCamera == view &&
                canvas.renderMode == RenderMode.WorldSpace) checks++;
            if (canvas.scaleFactor == 1 && canvas.referencePixelsPerUnit == 100 &&
                !canvas.pixelPerfect && canvas.sortingOrder == 7) checks++;
            var p = target.TransformPoint(new Vector3(16, -13, 0));
            var xy = RectTransformUtility.WorldToScreenPoint(view, p);
            if (RectTransformUtility.RectangleContainsScreenPoint(target, xy, view)) checks++;
            if (!RectTransformUtility.RectangleContainsScreenPoint(target, xy, view, new Vector4(0,0,60,0))) checks++;
            if (RectTransformUtility.ScreenPointToLocalPointInRectangle(target, xy, view, out var local) &&
                Vector2.Distance(new Vector2(16, -13), local) < .001f) checks++;
            if (RectTransformUtility.ScreenPointToWorldPointInRectangle(target, xy, view, out var world) &&
                Vector3.Distance(p, world) < .0001f) checks++;
            var outside = RectTransformUtility.WorldToScreenPoint(view, target.TransformPoint(new Vector3(-90,0,0)));
            if (RectTransformUtility.ScreenPointToLocalPointInRectangle(target, outside, view, out local) &&
                local.x < -89 && !RectTransformUtility.RectangleContainsScreenPoint(target, outside, view)) checks++;
            var ray = RectTransformUtility.ScreenPointToRay(view, xy);
            if (Mathf.Abs(ray.origin.z + 2 - view.nearClipPlane) < .0001f && ray.direction.z > .9f) checks++;
            var fallback = RectTransformUtility.ScreenPointToRay(null, new Vector2(9, 7));
            if (fallback.origin == new Vector3(9, 7, -100) && fallback.direction == Vector3.forward) checks++;
            if (RectTransformUtility.PixelAdjustPoint(local, target, canvas) == local &&
                RectTransformUtility.PixelAdjustRect(target, canvas).size == target.rect.size) checks++;
            var bounds = RectTransformUtility.CalculateRelativeRectTransformBounds(target, marker);
            if (Vector3.Distance(bounds.center, new Vector3(14,9,0)) < .0001f &&
                Vector3.Distance(bounds.size, new Vector3(20,10,0)) < .0001f) checks++;
            var viewport = view.ScreenToViewportPoint(new Vector3(xy.x,xy.y,2));
            var pixel = view.ViewportToScreenPoint(viewport);
            if (Mathf.Abs(pixel.x-xy.x) < .001f && Mathf.Abs(pixel.y-xy.y) < .001f && pixel.z == 2) checks++;
            RectTransformUtility.FlipLayoutOnAxis(marker, 0, false, false);
            if (marker.anchoredPosition == new Vector2(-14,9)) checks++;
            RectTransformUtility.FlipLayoutAxes(marker, false, false);
            if (marker.anchoredPosition == new Vector2(9,-14) && marker.sizeDelta == new Vector2(10,20)) checks++;
            RectTransformUtility.FlipLayoutAxes(marker, false, false);
            RectTransformUtility.FlipLayoutOnAxis(marker, 0, false, false);
        }

        public void OnPointerDown(PointerEventData data)
        {
            if (data.enterEventCamera == view && data.pressEventCamera == view) presses++;
        }

        public void OnInitializePotentialDrag(PointerEventData data) => data.useDragThreshold = false;
        public void OnBeginDrag(PointerEventData data) => starts++;
        public void OnEndDrag(PointerEventData data) => ends++;
        public void OnDrag(PointerEventData data)
        {
            if (data.pressEventCamera != view || !RectTransformUtility.ScreenPointToLocalPointInRectangle(
                target, data.position, data.pressEventCamera, out var pt)) return;
            moves++;
            dragPoint = pt;
            marker.anchoredPosition = pt;
        }
    }
}
