using mailslurp.Api;
using mailslurp.Client;
using mailslurp.Model;
using NUnit.Framework;

namespace SeleniumEmailSmsCookbook;

public static class MailSlurp
{
    // <gen>selenium_csharp_client
    /// <summary>One configuration for the whole run; the API classes built from it are cheap.</summary>
    public static readonly Lazy<Configuration> Config = new(() =>
    {
        var apiKey = Environment.GetEnvironmentVariable("MAILSLURP_API_KEY");
        if (string.IsNullOrEmpty(apiKey)) throw new InvalidOperationException("Set MAILSLURP_API_KEY (a repository secret in CI).");
        var config = new Configuration();
        config.ApiKey.Add("x-api-key", apiKey);
        // Longer than the longest email wait, so a 60-second server-side wait isn't cut off by the HTTP client.
        config.Timeout = TimeSpan.FromSeconds(90);
        return config;
    });
    // </gen>

    static readonly HttpClient Http = new();

    /// <summary>Remove a virtual authenticator. Version 17.5.0 of the .NET client has no method for this
    /// yet, so it calls the REST endpoint directly.</summary>
    public static void DeleteTotpDevice(Guid id)
    {
        using var request = new HttpRequestMessage(System.Net.Http.HttpMethod.Delete, $"{Config.Value.BasePath}/mfa/totp/device/{id}");
        request.Headers.Add("x-api-key", Config.Value.ApiKey["x-api-key"]);
        Http.Send(request).EnsureSuccessStatusCode();
    }
}

/// <summary>Email waits for one test's inbox.</summary>
public class Mail(InboxDto inbox, Timings timings)
{
    /// <summary>Match the timeout to your app: a code that arrives after it has expired is a failure, not a slow pass.</summary>
    static readonly long EmailTimeoutMs = long.Parse(NorthwindApp.Env("EMAIL_TIMEOUT_MS", "60000"));

    // <gen>selenium_csharp_wait_for_email
    /// <summary>The first unread email to this test's inbox, received after <paramref name="since"/>,
    /// whose subject contains <paramref name="subject"/>. MailSlurp holds the request open until it
    /// arrives, so the test needs no sleep and no polling loop.</summary>
    public Email WaitForEmail(string subject, DateTime since)
    {
        var started = DateTime.UtcNow;
        Email email;
        try
        {
            email = new WaitForControllerApi(MailSlurp.Config.Value).WaitForMatchingFirstEmail(
                inbox.Id,
                new MatchOptions(matches: [new MatchOption(MatchOption.FieldEnum.SUBJECT, MatchOption.ShouldEnum.CONTAIN, subject)]),
                timeout: EmailTimeoutMs,
                unreadOnly: true,
                since: since);
        }
        catch (ApiException e) when (e.ErrorCode == 408) // nothing matching arrived in time
        {
            throw new AssertionException($"No email with \"{subject}\" in the subject reached the test inbox within {EmailTimeoutMs} ms");
        }
        Assert.That(email.To, Does.Contain(inbox.EmailAddress), "sent to this test's address");
        timings.RecordWait("email", subject, (DateTime.UtcNow - started).TotalMilliseconds, (email.CreatedAt - since).TotalMilliseconds);
        return email;
    }
    // </gen>
}
