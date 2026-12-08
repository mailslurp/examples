package qa

import groovy.json.JsonSlurper
import org.openqa.selenium.By
import org.openqa.selenium.WebDriver
import org.openqa.selenium.support.ui.ExpectedConditions
import org.openqa.selenium.support.ui.WebDriverWait

import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant

class EmailOtpSignup {
    private static final String API = 'https://api.mailslurp.com'

    private static Map request(HttpClient client, String key, String path, String method) {
        def request = HttpRequest.newBuilder(URI.create(API + path))
            .timeout(Duration.ofSeconds(75))
            .header('x-api-key', key)
            .method(method, HttpRequest.BodyPublishers.noBody()).build()
        def response = client.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != 200 && response.statusCode() != 201) {
            throw new IllegalStateException("MailSlurp returned HTTP ${response.statusCode()} for ${path.split('\\?')[0]}")
        }
        return new JsonSlurper().parseText(response.body()) as Map
    }

    static void verify(WebDriver browser, String key) {
        if (!key) throw new IllegalArgumentException('Set MAILSLURP_API_KEY on the test runner.')
        def client = HttpClient.newHttpClient()
        def inbox = request(client, key, '/inboxes?expiresIn=600000', 'POST')
        def password = 'Qa!9' + UUID.randomUUID().toString()
        def wait = new WebDriverWait(browser, Duration.ofSeconds(30))
        def field = { String css -> wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector(css))) }

        browser.get('https://playground.mailslurp.com/')
        field('[data-test="sign-in-create-account-link"]').click()
        field('input[name=email]').sendKeys(inbox.emailAddress as String)
        field('input[name=password]').sendKeys(password)

        def since = URLEncoder.encode(Instant.now().toString(), 'UTF-8')
        field('[data-test="sign-up-create-account-button"]').click()
        def email = request(client, key, "/waitForLatestEmail?inboxId=${inbox.id}&since=${since}&timeout=60000", 'GET')
        if (!email.to.contains(inbox.emailAddress) || !email.subject.toLowerCase(Locale.ROOT).contains('confirm your email')) {
            throw new IllegalStateException('Unexpected verification email recipient or subject.')
        }
        def matches = (email.body =~ /(?i)verification code is\s+(\d{6})\b/)
        if (matches.count != 1) throw new IllegalStateException('Expected one verification code in the delivered email.')
        field('[data-test="confirm-sign-up-confirmation-code-input"]').sendKeys(matches[0][1] as String)
        field('[data-test="confirm-sign-up-confirm-button"]').click()

        field('[data-test="username-input"]').sendKeys(inbox.emailAddress as String)
        field('[data-test="sign-in-password-input"]').sendKeys(password)
        field('[data-test="sign-in-sign-in-button"]').click()
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Welcome']")))
    }
}
