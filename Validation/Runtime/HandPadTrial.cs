using System;
using UnityEngine;

// Default Unity 6 Input Manager. Reset and neutral readings run in Unity
// Play Mode. The Simulator then supplies a hand, mouse, keyboard and two
// gamepads to the exported callbacks. No input is injected by this class.
public sealed class HandPadTrial : MonoBehaviour
{
    public int checks, steps, startChecks;
    public string summary;
    public bool sample;
    public string serializedAxis = "Jump";

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("HandPad check " + checks + " in step " + steps);
        checks++;
    }

    void Close(float a, float b) => Check(Mathf.Abs(a - b) < .0001f);

    public void Neutral()
    {
        Input.ResetInputAxes();
        Close(Input.GetAxis("Horizontal"), 0);
        Close(Input.GetAxisRaw("Vertical"), 0);
        Close(Input.GetAxis("Mouse X"), 0);
        Close(Input.GetAxisRaw("Mouse Y"), 0);
        Check(!Input.GetButton("Jump"));
        Check(!Input.GetButtonDown("Fire1"));
        Check(!Input.GetButtonUp("Cancel"));
        Check(!Input.GetKey(KeyCode.Space));
        Check(!Input.GetKey("escape"));
        Check(!Input.GetMouseButtonDown(0));
        Check(!Input.anyKey);
        Check(!Input.anyKeyDown);
        startChecks = checks;
        summary = "HandPad neutral";
    }

    void Start() => Neutral();

    void Update()
    {
        if (!sample) return;
        switch (++steps)
        {
            case 1:
                Check(Input.GetButtonDown("Jump") && Input.GetButton(serializedAxis));
                Check(Input.GetKeyDown(KeyCode.Space) && Input.GetKey("space"));
                Check(Input.anyKeyDown && Input.anyKey);
                Check(!Input.GetButtonDown("Fire1") && !Input.GetButton("Cancel"));
                Close(Input.GetAxis("Vertical"), .65f);
                break;
            case 2:
                Check(!Input.GetButtonDown("Jump") && Input.GetButton("Jump"));
                Check(!Input.GetMouseButton(0));
                Check(!Input.GetKeyDown("space") && Input.GetKey(KeyCode.Space));
                Close(Input.GetAxisRaw("Vertical"), .65f);
                break;
            case 3:
                Check(Input.GetButtonUp("Jump") && !Input.GetButton("Jump"));
                Check(Input.GetKeyUp("space") && Input.GetKeyUp(KeyCode.Space));
                Check(!Input.GetButton("Fire1") && !Input.GetButton("Cancel"));
                Close(Input.GetAxis("Vertical"), 0);
                break;
            case 4:
                Check(Input.GetMouseButtonDown(0) && Input.GetMouseButton(0));
                Check(Input.GetButtonDown("Fire1") && Input.GetButton("Fire1"));
                Check(!Input.GetKey(KeyCode.Space) && !Input.GetButton("Jump"));
                Check(!Input.GetButtonDown("Cancel"));
                break;
            case 5:
                Check(Input.GetMouseButtonUp(0) && Input.GetButtonUp("Fire1"));
                Check(!Input.GetMouseButton(0) && !Input.GetButton("Fire1"));
                Close(Input.GetAxis("Mouse X"), 3);
                Close(Input.GetAxis("Mouse Y"), -2);
                break;
            case 6:
                Check(Input.GetButtonDown("Cancel") && Input.GetKey(KeyCode.Escape));
                Check(!Input.GetButton("Jump") && !Input.GetButton("Fire1"));
                Check(Input.GetMouseButtonDown(1) && Input.GetMouseButtonUp(1));
                Check(Input.GetButtonDown("Fire2") && Input.GetButtonUp("Fire2"));
                Close(Input.GetAxis("Mouse ScrollWheel"), .5f);
                break;
            case 7:
                Check(Input.GetKeyUp(KeyCode.Escape) && Input.GetButtonUp("Cancel"));
                Check(Input.GetKey("d") && Input.GetKeyDown(KeyCode.D));
                Close(Input.GetAxisRaw("Horizontal"), 1);
                Close(Input.GetAxis("Horizontal"), .1f);
                break;
            case 8:
                Close(Input.GetAxis("Horizontal"), .2f);
                Check(Input.GetKey("d") && !Input.GetKeyDown(KeyCode.D));
                break;
            case 9:
                Close(Input.GetAxis("Horizontal"), -.1f);
                Check(Input.GetKeyUp(KeyCode.D) && Input.GetKeyDown("a"));
                break;
            case 10:
                Close(Input.GetAxis("Horizontal"), .75f);
                Close(Input.GetAxis("Vertical"), -.45f);
                Check(Input.GetJoystickNames().Length == 2);
                Check(Input.GetJoystickNames()[1] == "Second");
                Check(Input.GetKeyDown(KeyCode.Joystick2Button3) && Input.GetButton("Jump"));
                Check(Input.GetKey("joystick button 0") && Input.GetButton("Fire1"));
                break;
            case 11:
                Check(Input.GetKeyUp("joystick 2 button 3") && Input.GetButtonUp("Jump"));
                Check(Input.GetButtonUp("Fire1") && !Input.GetButton("Fire1"));
                Close(Input.GetAxisRaw("Horizontal"), 0);
                Close(Input.GetAxisRaw("Vertical"), 0);
                summary = "HandPad PASS";
                break;
        }
    }
}
