package com.mailslurp.examples.selenium;

import java.net.MalformedURLException;
import java.net.URI;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.remote.RemoteWebDriver;

/** One browser per test. Locally Selenium Manager finds or downloads the matching driver. */
final class Browsers {
    private Browsers() {}

    // <gen>selenium_java_browser
    static WebDriver chrome() throws MalformedURLException {
        ChromeOptions options = new ChromeOptions();
        if (!"false".equals(System.getenv("HEADLESS"))) options.addArguments("--headless=new");
        options.addArguments("--window-size=1280,900");

        // Point the same tests at a Selenium Grid (or a cloud grid) with SELENIUM_REMOTE_URL.
        String grid = System.getenv("SELENIUM_REMOTE_URL");
        if (grid != null && !grid.isBlank()) return new RemoteWebDriver(URI.create(grid).toURL(), options);
        return new ChromeDriver(options); // Selenium Manager resolves chromedriver for the installed Chrome
    }
    // </gen>
}
