import com.kms.katalon.core.webui.driver.DriverFactory
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI
import qa.EmailOtpSignup

WebUI.openBrowser('')
try {
    EmailOtpSignup.verify(DriverFactory.getWebDriver(), System.getenv('MAILSLURP_API_KEY'))
} finally {
    WebUI.closeBrowser()
}
