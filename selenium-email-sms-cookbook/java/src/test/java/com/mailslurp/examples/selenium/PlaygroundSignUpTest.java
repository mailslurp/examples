package com.mailslurp.examples.selenium;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.openqa.selenium.support.ui.ExpectedConditions.elementToBeClickable;
import static org.openqa.selenium.support.ui.ExpectedConditions.visibilityOfElementLocated;

import com.mailslurp.models.Email;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.json.Json;
import org.junit.jupiter.api.Test;

/**
 * Recipe: a real third-party sender. MailSlurp's Playground is a demo app whose sign-up is handled by
 * Amazon Cognito, so the confirmation email comes from AWS, not from code in this repository. The test
 * confirms the account with that code, signs in, and deletes the user so nothing is left behind.
 */
class PlaygroundSignUpTest extends NorthwindTest {
    static final String PLAYGROUND = "https://playground.mailslurp.com";

    static By dataTest(String id) {
        return By.cssSelector("[data-test='" + id + "']");
    }

    // <gen>selenium_java_playground
    @Test
    void confirmACognitoSignUpWithTheEmailedCode() throws Exception {
        String password = "Pg-" + UUID.randomUUID();
        driver.get(PLAYGROUND);
        wait.until(elementToBeClickable(dataTest("sign-in-create-account-link"))).click();
        wait.until(visibilityOfElementLocated(By.name("email"))).sendKeys(inbox.getEmailAddress());
        driver.findElement(By.name("password")).sendKeys(password);
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        driver.findElement(dataTest("sign-up-create-account-button")).click();

        // The single-page app swaps in the code form; the browser wait covers that, the API wait the email.
        By codeField = dataTest("confirm-sign-up-confirmation-code-input");
        wait.until(visibilityOfElementLocated(codeField));
        Email email = mail.waitForEmail("confirm your email", since);
        driver.findElement(codeField).sendKeys(Messages.extractCode(email.getBody(), "code is"));
        driver.findElement(dataTest("confirm-sign-up-confirm-button")).click();

        wait.until(visibilityOfElementLocated(dataTest("username-input"))).sendKeys(inbox.getEmailAddress());
        driver.findElement(dataTest("sign-in-password-input")).sendKeys(password);
        driver.findElement(dataTest("sign-in-sign-in-button")).click();
        wait.until(visibilityOfElementLocated(dataTest("greetings-nav")));

        deleteSignedInUser(driver);
    }
    // </gen>

    /** Cognito's DeleteUser call, with the access token the playground stored at sign-in. */
    static void deleteSignedInUser(WebDriver driver) throws Exception {
        String accessToken = (String) ((JavascriptExecutor) driver).executeScript(
                "const k = Object.keys(localStorage).find(k => k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));"
                        + "return k ? localStorage.getItem(k) : null;");
        assertNotNull(accessToken, "No signed-in playground session to delete");
        String payload = new String(Base64.getUrlDecoder().decode(accessToken.split("\\.")[1]), StandardCharsets.UTF_8);
        Map<String, Object> claims = new Json().toType(payload, Json.MAP_TYPE);
        URI issuer = URI.create((String) claims.get("iss"));
        HttpRequest deleteUser = HttpRequest.newBuilder(URI.create(issuer.getScheme() + "://" + issuer.getHost() + "/"))
                .header("content-type", "application/x-amz-json-1.1")
                .header("x-amz-target", "AWSCognitoIdentityProviderService.DeleteUser")
                .POST(HttpRequest.BodyPublishers.ofString(new Json().toJson(Map.of("AccessToken", accessToken))))
                .build();
        HttpResponse<String> response = HttpClient.newHttpClient().send(deleteUser, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), "DeleteUser failed: " + response.body());
    }
}
