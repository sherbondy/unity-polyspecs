using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class PlaneRayProbe : MonoBehaviour
    {
        public BoxCollider2D near, far;
        public EdgeCollider2D rail;
        public Rigidbody2D assembly;
        public int checks;
        public bool trace;

        void Start()
        {
            var scene = gameObject.scene.GetPhysicsScene2D();
            if (scene == Physics2D.defaultPhysicsScene && scene.IsValid() && !scene.IsEmpty()) checks++;
            var ray = new Ray(Vector3.zero, new Vector3(.25f, 0, 1));
            var hits = new List<RaycastHit2D>();
            var array = new RaycastHit2D[1];
            if (scene.GetRayIntersection(ray, 20, hits, ~0) == 2 && hits[0].collider == near && hits[1].collider == far) checks++;
            var hit = Physics2D.GetRayIntersection(ray);
            if (hit && Mathf.Abs(hit.distance - 3.09233f) < .0001f && Mathf.Abs(hit.fraction - hit.distance) < .0001f) checks++;
            if (hit.normal == Vector2.left && Mathf.Abs(hit.point.x - .75f) < .0001f && Mathf.Abs(hit.centroid.x - .5f) < .0001f) checks++;
            if (Physics2D.GetRayIntersectionAll(ray, 4).Length == 1) checks++;
            if (scene.GetRayIntersection(ray, 20, array, ~0) == 1 && array[0].collider == near) checks++;
            if (Physics2D.GetRayIntersection(ray, 20, hits, ~0) == 2 && hits[0].CompareTo(hits[1]) < 0) checks++;
            var copy = hits[0];
            copy.fraction = 1;
            copy.distance = 42;
            if (hits[0].fraction < .2f && hits[0].distance < 4 && copy.distance == 42) checks++;
            var filter = new ContactFilter2D();
            filter.SetLayerMask(1 << 8);
            if (scene.Raycast(Vector2.zero, Vector2.right, 3, filter, hits) == 1 && hits[0].collider == near) checks++;
            if (scene.CircleCast(Vector2.zero, .1f, Vector2.right, 2, array, 1 << 9) == 1 && array[0].collider == far) checks++;
            if (scene.OverlapPoint(Vector2.right, filter) == near) checks++;
            var overlaps = new List<Collider2D>();
            if (scene.OverlapBox(Vector2.right, Vector2.one, 10, filter, overlaps) == 1 && overlaps[0] == near) checks++;
            if (scene.Linecast(Vector2.zero, Vector2.right * 3, 1 << 9).collider == far) checks++;
            var group = new PhysicsShapeGroup2D();
            if (assembly.GetShapes(group) == 3 && group.shapeCount == 3) checks++;
            if (assembly.localToWorldMatrix.MultiplyPoint3x4(Vector3.zero) == new Vector3(8, 0, 0)) checks++;
            var bounds = new List<Bounds>();
            var combined = rail.GetShapeBounds(bounds, true, false);
            if (bounds.Count == 1 && Mathf.Abs(combined.size.x - 2.2f) < .0001f) checks++;
            if (rail.GetShapes(group) == 1 && group.GetShape(0).useAdjacentStart &&
                Vector2.Distance(group.GetShape(0).adjacentStart, new Vector2(-2, 0)) < .0001f) checks++;
            var original = rail.GetShapeHash();
            rail.edgeRadius = .18f;
            if (rail.GetShapeHash() != original) checks++;
            rail.edgeRadius = .1f;
            if (rail.GetShapeHash() == original && rail.errorState == ColliderErrorState2D.None) checks++;
            if (trace) LensBridge.Send("depth.result", checks.ToString());
        }
    }
}
