#if POLYSPECS_STARLANE_PLAYER && UNITY_STANDALONE_OSX && !UNITY_EDITOR
// Deterministic *reference player* input only. Legacy Unity Input has no
// public method for injecting KeyCode transitions. The Lens uses the original
// UnityEngine.Input calls and receives keys through its ordinary input path.
internal static class Input
{
    public static bool GetButton(string name) => name=="Fire1" && StarlaneTrial.Firing;
    public static bool GetKeyDown(UnityEngine.KeyCode key) => false;
    public static float GetAxis(string name) => 0;
}
#endif
