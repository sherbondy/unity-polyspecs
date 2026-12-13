using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Park the electric buggy at each checkpoint. The two suspension joints supply all wheel drive and braking.</summary>
    public sealed class DuskRally : MonoBehaviour
    {
        public Rigidbody2D chassis, front, rear;
        public WheelJoint2D frontAxle, rearAxle;
        public EdgeCollider2D road;
        public Transform[] stops;
        public GameObject[] lamps, stamps, modeLights;
        public Transform progress, pointer;
        public TextMesh prompt, timeLabel, score, driveLabel;
        public XRSimpleInteractable reverse, brake, drive, reset;
        public Vector2 home;
        public float wheelBase = .92f;
        public float clearance = .23f;
        public float motorSpeed = 440;
        public float parkingRadius = .56f;
        public float dwell = .36f;
        public int station, direction, best;
        public bool started, finished, inZone;
        public float clock, parked;
        int lastTick = -1, lastPrompt = -1;

        void OnEnable()
        {
            drive.selectEntered.AddListener(Forward);
            brake.selectEntered.AddListener(Stop);
            reverse.selectEntered.AddListener(Back);
            reset.selectEntered.AddListener(ResetRun);
        }

        void OnDisable()
        {
            drive.selectEntered.RemoveListener(Forward);
            brake.selectEntered.RemoveListener(Stop);
            reverse.selectEntered.RemoveListener(Back);
            reset.selectEntered.RemoveListener(ResetRun);
        }

        void Start()
        {
            best = PlayerPrefs.GetInt("rally.tenths", 0);
            Restart();
        }

        void Forward(SelectEnterEventArgs e) { if (finished) Restart(); else SetDrive(1); }
        void Stop(SelectEnterEventArgs e) => SetDrive(0);
        void Back(SelectEnterEventArgs e) => SetDrive(-1);
        void ResetRun(SelectEnterEventArgs e) => Restart();

        static void Place(Rigidbody2D body, Vector2 point)
        {
            body.position = point;
            body.rotation = 0;
            body.linearVelocity = Vector2.zero;
            body.angularVelocity = 0;
            body.WakeUp();
        }

        /// <summary>Return to the start line without erasing the local record.</summary>
        public void Restart()
        {
            station = 0;
            started = finished = inZone = false;
            clock = parked = 0;
            lastTick = lastPrompt = -1;
            Place(chassis, home);
            Place(front, home + new Vector2(wheelBase * .5f, -clearance));
            Place(rear, home + new Vector2(-wheelBase * .5f, -clearance));
            SetDrive(0);
            driveLabel.text = "Drive";
            ShowRoute();
            ShowTime(0);
            UpdatePrompt();
        }

        /// <summary>Use 1 for forward, -1 for reverse or 0 to brake. A tap latches until the next command.</summary>
        public void SetDrive(int gear)
        {
            if (finished) return;
            direction = Mathf.Clamp(gear, -1, 1);
            if (direction != 0) started = true;
            for (int i = 0; i < modeLights.Length; i++)
                modeLights[i].SetActive(i == direction + 1);
            var motor = frontAxle.motor;
            motor.motorSpeed = direction > 0 ? -motorSpeed : direction < 0 ? motorSpeed * .72f : 0;
            motor.maxMotorTorque = direction == 0 ? 2.35f : 1.4f;
            frontAxle.motor = motor;
            rearAxle.motor = motor;
            chassis.WakeUp(); front.WakeUp(); rear.WakeUp();
        }

        void ShowRoute()
        {
            for (int i = 0; i < stops.Length; i++)
            {
                lamps[i].SetActive(i == station);
                stamps[i].SetActive(i < station);
            }
            score.text = station + " / " + stops.Length;
            pointer.gameObject.SetActive(!finished);
            if (!finished) pointer.position = stops[station].position + new Vector3(0, 1.92f, -.06f);
            progress.gameObject.SetActive(false);
            if (!finished) progress.position = stops[station].position + new Vector3(0, -.24f, -.08f);
        }

        static string Duration(int ticks) => (ticks / 10) + "." + (ticks % 10) + " s";
        void ShowTime(int ticks)
        {
            if (ticks == lastTick) return;
            lastTick = ticks;
            timeLabel.text = Duration(ticks);
        }

        void UpdatePrompt()
        {
            int next = !started ? 0 : inZone ? (direction == 0 ? 1 : 2) :
                chassis.position.x > stops[station].position.x ? 3 : 4;
            if (lastPrompt == next) return;
            lastPrompt = next;
            prompt.text = next == 0 ? (best > 0 ? "Tap Drive   /   Best " + Duration(best) : "Tap Drive to start") :
                next == 1 ? "Hold still" :
                next == 2 ? "Brake now" : next == 3 ? "Reverse to the marker" : "Stop on the lit strip";
        }

        void FinishRun()
        {
            SetDrive(0);
            finished = true;
            int ticks = Mathf.CeilToInt(clock * 10);
            if (best == 0 || ticks < best)
            {
                best = ticks;
                PlayerPrefs.SetInt("rally.tenths", best);
                prompt.text = "New best time";
            }
            else prompt.text = "Best  " + Duration(best);
            ShowTime(ticks);
            driveLabel.text = "Again";
        }

        void FixedUpdate()
        {
            if (!started || finished) return;
            clock += Time.fixedDeltaTime;
            var target = stops[station].position;
            float gap = Mathf.Abs(chassis.position.x - target.x);
            inZone = gap <= parkingRadius && Mathf.Abs(chassis.position.y - target.y) < .85f;
            bool settled = direction == 0 && inZone && chassis.linearVelocity.sqrMagnitude < .018f &&
                front.IsTouching(road) && rear.IsTouching(road);
            parked = settled ? parked + Time.fixedDeltaTime : 0;
            progress.gameObject.SetActive(parked > 0);
            if (parked > 0) progress.localScale = new Vector3(1.12f * Mathf.Clamp01(parked / dwell), .065f, .035f);
            if (parked >= dwell)
            {
                parked = 0;
                inZone = false;
                station++;
                if (station == stops.Length) FinishRun();
                ShowRoute();
            }
            if (!finished)
            {
                UpdatePrompt();
                ShowTime(Mathf.FloorToInt(clock * 10));
            }
        }

        void Update()
        {
            if (finished) return;
            var p = stops[station].position;
            pointer.position = p + new Vector3(0, 1.94f + .065f * Mathf.Sin(Time.time * 4), -.06f);
        }
    }
}
