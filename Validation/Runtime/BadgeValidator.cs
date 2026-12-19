using TMPro;
using UnityEngine;

namespace PolySpecs.Checks
{
    // The validator owns both the accepted characters and their insertion.
    // Restoring either ref argument incorrectly corrupts later keystrokes.
    public sealed class BadgeValidator : TMP_InputValidator
    {
        public string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        public int visits, accepted;

        public override char Validate(ref string text, ref int pos, char ch)
        {
            visits++;
            ch = char.ToUpperInvariant(ch);
            if (pos < 0 || pos > text.Length || alphabet.IndexOf(ch) < 0)
                return '\0';
            text = text.Insert(pos++, ch.ToString());
            accepted++;
            return ch;
        }
    }
}
