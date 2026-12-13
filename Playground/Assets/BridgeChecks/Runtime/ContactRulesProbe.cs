using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ContactRulesProbe : MonoBehaviour
    {
        public Collider2D sensor, block;
        public ImpactProbe discrete, continuous;
        public int checks, steps;
        public bool trace;

        public void Drive()
        {
            var a = sensor.gameObject.layer;
            var b = block.gameObject.layer;
            switch (steps)
            {
                case 0:
                    if (!Physics2D.GetIgnoreCollision(sensor, block) && sensor.isTrigger) checks++;
                    break;
                case 1:
                    if (sensor.IsTouching(block)) checks++;
                    sensor.excludeLayers = 1 << b;
                    break;
                case 2:
                    if (!sensor.IsTouching(block) && (sensor.contactMask.value & (1 << b)) == 0) checks++;
                    block.includeLayers = 1 << a;
                    break;
                case 3:
                    if (!block.IsTouching(sensor)) checks++;
                    block.layerOverridePriority = 4;
                    break;
                case 4:
                    if (block.IsTouching(sensor)) checks++;
                    block.includeLayers = 0;
                    sensor.excludeLayers = 0;
                    block.attachedRigidbody.excludeLayers = 1 << a;
                    break;
                case 5:
                    if (!block.IsTouching(sensor)) checks++;
                    block.attachedRigidbody.excludeLayers = 0;
                    Physics2D.IgnoreLayerCollision(a, b);
                    break;
                case 6:
                    if (Physics2D.GetIgnoreLayerCollision(b, a) && !block.IsTouching(sensor)) checks++;
                    sensor.attachedRigidbody.includeLayers = 1 << b;
                    break;
                case 7:
                    if (block.IsTouching(sensor)) checks++;
                    sensor.attachedRigidbody.includeLayers = 0;
                    Physics2D.SetLayerCollisionMask(b, Physics2D.GetLayerCollisionMask(b) | (1 << a));
                    break;
                case 8:
                    if (block.IsTouching(sensor) && !Physics2D.GetIgnoreLayerCollision(a, b)) checks++;
                    Physics2D.IgnoreCollision(block, sensor);
                    break;
                case 9:
                    if (Physics2D.GetIgnoreCollision(sensor, block) && !sensor.IsTouching(block)) checks++;
                    Physics2D.IgnoreCollision(sensor, block, false);
                    break;
                case 10:
                    if (sensor.IsTouching(block)) checks++;
                    sensor.contactCaptureLayers = 0;
                    break;
                case 11:
                    if (!block.IsTouching(sensor) && !sensor.IsTouching(block)) checks++;
                    sensor.contactCaptureLayers = ~0;
                    break;
                case 12:
                    if (sensor.IsTouching(block)) checks++;
                    break;
                case 20:
                    if (trace)
                    {
                        if (discrete.enters == 1 && discrete.points == 1 && Mathf.Abs(discrete.impulse - 2.52733f) < .001f) checks++;
                        if (continuous.enters == 1 && continuous.points == 1 && Mathf.Abs(continuous.impulse - 2.34796f) < .001f) checks++;
                        if (Mathf.Abs(continuous.atPoint.y - 3.41035f) < .001f && continuous.incoming == continuous.atPoint) checks++;
                        if (continuous.normal.y > .99f && continuous.friction > .39f && continuous.separation < -.014f) checks++;
                        LensBridge.Send("impact.result", checks.ToString());
                    }
                    break;
            }
            steps++;
        }
        void FixedUpdate() => Drive();
    }
}
