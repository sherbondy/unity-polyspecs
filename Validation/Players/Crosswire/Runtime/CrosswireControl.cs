#if POLYSPECS_CROSSWIRE_PLAYER && UNITY_STANDALONE_OSX && !UNITY_EDITOR
// Deterministic *reference player* input only. Legacy Unity Input has no
// public method for injecting KeyCode transitions. The Lens uses the original
// UnityEngine.Input calls and receives keys through its ordinary input path.
internal static class Input
{
    static int Frame => CrosswireTrial.Frame;
    public static bool GetKey(UnityEngine.KeyCode key) => key switch
    {
        UnityEngine.KeyCode.RightArrow => Frame >= 12 && Frame < 45,
        UnityEngine.KeyCode.UpArrow => Frame >= 39 && Frame < 76,
        UnityEngine.KeyCode.LeftArrow => Frame >= 89 && Frame < 111,
        UnityEngine.KeyCode.DownArrow => Frame >= 111 && Frame < 125,
        _ => false
    };
    public static bool GetButton(string name) => name == "Jump" && (Frame == 5 || Frame == 24 || Frame == 105);
    public static bool GetButtonDown(string name) => GetButton(name);
}
#endif
