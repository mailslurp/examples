import org.openqa.selenium.chrome.ChromeDriver
import org.openqa.selenium.chrome.ChromeOptions
import org.openqa.selenium.By
import org.openqa.selenium.OutputType
import qa.EmailOtpSignup

def options = new ChromeOptions().addArguments('--headless=new', '--window-size=1000,720')
def browser = new ChromeDriver(options)
try {
    EmailOtpSignup.verify(browser, System.getenv('MAILSLURP_API_KEY'))
    if (args) {
        def result = browser.findElement(By.xpath("//h1[normalize-space()='Welcome']/parent::*"))
        new File(args[0]).bytes = result.getScreenshotAs(OutputType.BYTES)
    }
    println 'PASS: verified delivery, confirmed the account and reached Welcome.'
} finally {
    browser.quit()
}
