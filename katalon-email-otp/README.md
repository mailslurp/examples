# Verify an emailed signup code with Katalon

In Katalon Studio, choose **File > Open Project** and select the folder containing **Email OTP.prj**. **Test Suites > Email confirmation** creates a ten-minute MailSlurp inbox, signs up at the MailSlurp playground, enters the delivered six-digit code and signs in with the same address and a new per-run password. It checks the recipient and subject before reading the code and finishes at the Welcome screen.

## Run in Studio

Set `MAILSLURP_API_KEY` in the environment of the Studio process. On macOS you can start the app's `Contents/MacOS/katalon` executable from a shell that already has the variable set. After activating Studio, open the project and run the suite with **Chrome (headless)**. If Chrome has updated since your Studio install, use **Tools > Update WebDrivers > Chrome** before running the suite. Studio 11.7.0's bundled ChromeDriver 156 needed an update for Chrome 158. Keep the key in the runner environment. The case creates its own recipient, and MailSlurp expires the inbox automatically.

The [test case script](Scripts/Email%20OTP%20signup/Script1796600000000.groovy) obtains Katalon's WebDriver and calls the [shared Groovy implementation](Keywords/qa/EmailOtpSignup.groovy). The implementation checks the completed login in a fresh browser. The playground displays a Welcome heading after successful sign-in.

## Run the same test without opening Studio

With Chrome, Maven and Java 17+ installed, set the same environment variable and run:

```sh
bash smoke/run.sh
```

To save just the signed-in app content, give the script an output filename, such as `bash smoke/run.sh /tmp/welcome.png`. This entry point runs the same Groovy implementation in headless Chrome through Selenium. It can be used independently of Katalon's project loader and cloud runner.

![Signed-in playground reached by the shared Groovy test](screenshots/confirmed-account.png)

## Run with Katalon True

Katalon True has a native **MailSlurp Inbox** secret type for cloud AI runs. The [two named-inbox cases](cloud/cases.md) use separate registrations and a final signed-in assertion. Studio and the standalone runner allocate inboxes dynamically. The cloud cases use inboxes you register in the project before execution.
