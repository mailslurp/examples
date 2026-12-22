using System.Net;
using System.Text.RegularExpressions;

namespace SeleniumEmailSmsCookbook;

/// <summary>Read codes and links out of messages. The same rules as the Java and Python helpers.</summary>
public static partial class Messages
{
    // <gen>selenium_csharp_extract_code
    /// <summary>HTML to readable text. Tags become spaces so a code never runs into the next word.</summary>
    public static string MessageText(string body)
    {
        body = Regex.Replace(body, @"<(style|script|head|title)\b[\s\S]*?</\1>", " ", RegexOptions.IgnoreCase);
        body = Regex.Replace(body, "<[^>]+>", " ");
        return Regex.Replace(WebUtility.HtmlDecode(body), @"\s+", " ").Trim();
    }

    /// <summary>Exactly one code: the number after the label, else one standalone number. Never a guess.</summary>
    public static string ExtractCode(string message, string label, int digits = 6)
    {
        var text = MessageText(message);
        var labelled = Regex.Matches(text, $@"{label}\s*[:#]?\s*(\d{{{digits}}})(?!\d)", RegexOptions.IgnoreCase)
            .Select(m => m.Groups[1].Value).Distinct().ToList();
        if (labelled.Count == 1) return labelled[0];
        var standalone = Regex.Matches(text, $@"(?<![\w.,/-])\d{{{digits}}}(?![\w/-]|[.,]\d)")
            .Select(m => m.Value).Distinct().ToList();
        if (standalone.Count == 1) return standalone[0];
        throw new InvalidOperationException($"Expected one {digits}-digit code, found {Math.Max(labelled.Count, standalone.Count)} candidates");
    }
    // </gen>

    // <gen>selenium_csharp_pick_link
    /// <summary>The one link whose path matches, refused unless it points at the expected origin.</summary>
    public static Uri PickLink(IEnumerable<string> links, string expectedOrigin, string pathPattern)
    {
        var matches = links.Distinct().Select(link => new Uri(link)).Where(uri => Regex.IsMatch(uri.AbsolutePath, pathPattern)).ToList();
        if (matches.Count != 1) throw new InvalidOperationException($"Expected one link matching {pathPattern}, found {matches.Count}");
        var origin = matches[0].GetLeftPart(UriPartial.Authority);
        if (origin != expectedOrigin) throw new InvalidOperationException($"Link points at {origin}, expected {expectedOrigin}");
        return matches[0];
    }
    // </gen>
}
