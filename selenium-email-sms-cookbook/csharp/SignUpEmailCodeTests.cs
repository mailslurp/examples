using mailslurp.Api;
using mailslurp.Model;
using NUnit.Framework;
using OpenQA.Selenium;

namespace SeleniumEmailSmsCookbook;

/// <summary>Recipe: sign up, read the emailed verification code and enter it.</summary>
public class SignUpEmailCodeTests : NorthwindTest
{
    // <gen>selenium_csharp_sign_up_code
    [TestCase("Ada Lovelace")]
    [TestCase("Grace Hopper")]
    [TestCase("Katherine Johnson")]
    public void SignUpAndConfirmTheEmailedCode(string name)
    {
        var since = App.SignUp(name, Inbox.EmailAddress, Northwind.NewPassword());

        var email = Mail.WaitForEmail("Verify your email", since);
        var code = Messages.ExtractCode(email.Body, "verification code is");

        App.SubmitEmailCode(code);
        App.WaitForUrl(Northwind.Account);
        Assert.That(App.Text(Northwind.TestId("account-email")), Is.EqualTo(Inbox.EmailAddress));
        Assert.That(App.Text(By.CssSelector("dd .status-on")), Is.EqualTo("Verified"));
    }
    // </gen>

    // <gen>selenium_csharp_server_side_code
    [Test]
    public void MailSlurpExtractsTheSameCodeWhenToldItsLength()
    {
        var since = App.SignUp("Mary Jackson", Inbox.EmailAddress, Northwind.NewPassword());
        var email = Mail.WaitForEmail("Verify your email", since);

        // Server-side extraction: give it the length you expect, so "5 minutes" can't compete with the code.
        var result = new EmailControllerApi(MailSlurp.Config.Value)
            .GetEmailCodes(email.Id, new ExtractCodesOptions(minLength: 6, maxLength: 6));
        Assert.That(result.Found, Is.True);
        Assert.That(result.Code, Is.EqualTo(Messages.ExtractCode(email.Body, "verification code is")));
    }
    // </gen>
}
