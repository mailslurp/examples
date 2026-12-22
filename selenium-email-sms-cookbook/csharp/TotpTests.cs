using mailslurp.Api;
using mailslurp.Model;
using NUnit.Framework;
using OpenQA.Selenium;

namespace SeleniumEmailSmsCookbook;

/// <summary>Recipe: enrol an authenticator app, then sign in with a code from a MailSlurp virtual authenticator.</summary>
public class TotpTests : NorthwindTest
{
    // <gen>selenium_csharp_totp_fresh_code
    /// <summary>A code with at least 10 seconds left, and never the code just used: many servers accept each once.</summary>
    static string FreshCode(MFAControllerApi mfa, Guid deviceId, string? previous = null)
    {
        var next = mfa.GetTotpDeviceCode(deviceId, minSecondsUntilExpire: 10);
        if (previous != null && next.Code == previous && next.ExpiresAt is { } expiresAt)
        {
            var untilNextStep = expiresAt.ToUniversalTime() - DateTime.UtcNow + TimeSpan.FromMilliseconds(500);
            if (untilNextStep > TimeSpan.Zero) Thread.Sleep(untilNextStep);
            next = mfa.GetTotpDeviceCode(deviceId, minSecondsUntilExpire: 10);
        }
        return next.Code;
    }
    // </gen>

    // <gen>selenium_csharp_totp
    [Test]
    public void EnrolAnAuthenticatorAndSignInWithTotp()
    {
        var password = App.CreateVerifiedAccount(Mail, Inbox.EmailAddress, "Katherine Johnson");

        App.Open("/account/two-factor");
        Driver.FindElement(By.Id("password")).SendKeys(password);
        App.Submit("Continue");
        // The enrolment page shows a QR code and the same otpauth:// link as text.
        var otpAuthUrl = Wait.Until(d => d.FindElement(By.Id("totp-uri")).GetDomProperty("value"));
        Assert.That(otpAuthUrl, Does.StartWith("otpauth://totp/"));

        var mfa = new MFAControllerApi(MailSlurp.Config.Value);
        var device = mfa.CreateTotpDeviceForOtpAuthUrl(new CreateTotpDeviceOtpAuthUrlOptions(otpAuthUrl: otpAuthUrl));
        try
        {
            var enrolCode = FreshCode(mfa, device.Id);
            Driver.FindElement(By.Id("code")).SendKeys(enrolCode);
            App.Submit("Turn on two-factor");
            App.WaitForText(Northwind.TestId("two-factor-status"), "On");

            App.SignOut();
            App.SignIn(Inbox.EmailAddress, password);
            App.WaitForText(Northwind.Heading, "Two-factor authentication");

            var started = DateTime.UtcNow;
            var signInCode = FreshCode(mfa, device.Id, previous: enrolCode);
            Timings.RecordWait("totp", "next totp step", (DateTime.UtcNow - started).TotalMilliseconds, null);
            Driver.FindElement(By.Id("code")).SendKeys(signInCode);
            App.Submit("Verify");
            App.WaitForUrl(Northwind.Account);
        }
        finally
        {
            MailSlurp.DeleteTotpDevice(device.Id);
        }
    }
    // </gen>
}
