using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class TimeStepProbe : MonoBehaviour
    {
        public Rigidbody2D weight, motor, slider, resting;
        public GameObject mount;
        public int checks;
        public bool trace;

        void Start()
        {
            var world = Physics2D.defaultPhysicsScene;
            Physics2D.simulationMode = SimulationMode2D.Script;
            Physics2D.minSubStepFPS = 50;
            Physics2D.maxSubStepCount = 3;
            Physics2D.useSubStepping = true;
            Physics2D.useSubStepContacts = true;
            Physics2D.timeToSleep = .05f;
            if (Physics2D.useSubStepping && Physics2D.useSubStepContacts && Physics2D.maxSubStepCount == 3) checks++;
            var before = Physics2D.defaultContactOffset;
            Physics2D.defaultContactOffset = .08f;
            var box = mount.AddComponent<BoxCollider2D>();
            Physics2D.defaultContactOffset = before;
            var list = new List<Bounds>();
            if (Mathf.Abs(box.GetShapeBounds(list, true, false).size.x - 1.16f) < .0001f) checks++;
            motor.AddForce(Vector2.right * 10);
            slider.MovePosition(new Vector2(1, 6));
            slider.MoveRotation(45);
            if (world.Simulate(.08f)) checks++;
            if (world.subStepCount == 3 && Mathf.Abs(world.subStepLostTime - .02f) < .00001f) checks++;
            if (Mathf.Abs(weight.position.y + .023544f) < .00001f) checks++;
            if (Mathf.Abs(motor.position.x - .024f) < .00001f && Mathf.Abs(motor.linearVelocityX - .6f) < .00001f) checks++;
            if (Vector2.Distance(slider.position, new Vector2(1, 6)) < .0001f && Mathf.Abs(slider.rotation - 45) < .0001f) checks++;
            if (resting.IsSleeping()) checks++;
            Physics2D.useSubStepping = false;
            Physics2D.maxTranslationSpeed = .25f;
            Physics2D.maxRotationSpeed = 12;
            motor.linearVelocityX = 30;
            motor.angularVelocity = 1000;
            if (Physics2D.Simulate(.02f)) checks++;
            if (world.subStepCount == 1 && world.subStepLostTime == 0) checks++;
            if (Mathf.Abs(motor.position.x - .274f) < .0001f && Mathf.Abs(motor.rotation - 12) < .0001f) checks++;
            if (trace) LensBridge.Send("substep.result", checks.ToString());
        }
    }
}
