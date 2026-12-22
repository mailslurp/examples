using NUnit.Framework;

namespace SeleniumEmailSmsCookbook;

/// <summary>Offline checks for the code and link helpers. No browser, no API key.</summary>
public class MessagesTests
{
    const string Origin = "http://localhost:4330";

    [Test]
    public void TakesTheLabelledCodeAmongOtherNumbers() => Assert.That(
        Messages.ExtractCode("<p>Your verification code is <strong>482913</strong>. It expires in 10 minutes.</p><p>Order 123456</p>", "verification code is"),
        Is.EqualTo("482913"));

    [Test]
    public void TagsBecomeSpacesSoACodeNeverJoinsTheNextWord() =>
        Assert.That(Messages.MessageText("<td>482913</td><td>Expires</td>"), Is.EqualTo("482913 Expires"));

    [Test]
    public void RefusesToGuessBetweenTwoUnlabelledCodes() =>
        Assert.Throws<InvalidOperationException>(() => Messages.ExtractCode("<p>111111</p><p>222222</p>", "verification code is"));

    [Test]
    public void PicksTheVerifyLinkAmongDuplicates() => Assert.That(
        Messages.PickLink([$"{Origin}/", $"{Origin}/api/auth/magic-link/verify?token=abc", $"{Origin}/api/auth/magic-link/verify?token=abc"], Origin, "/api/auth/magic-link/verify").ToString(),
        Is.EqualTo($"{Origin}/api/auth/magic-link/verify?token=abc"));

    [Test]
    public void RefusesALinkToAnotherHost() => Assert.That(
        () => Messages.PickLink(["https://evil.example/api/auth/magic-link/verify?token=abc"], Origin, "/api/auth/magic-link/verify"),
        Throws.InvalidOperationException.With.Message.StartsWith("Link points at https://evil.example, expected"));
}
