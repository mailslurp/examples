// Cucumber-JS configuration: run the features, load the support code and step definitions, print
// each step as it runs and write an HTML report to reports/cucumber.html.
const common = {
  paths: ["features/**/*.feature"],
  import: ["features/support/**/*.js", "features/step_definitions/**/*.js"],
  format: ["pretty", "html:reports/cucumber.html"],
};

// The default run leaves out the @sms scenario, which needs a phone number in your MailSlurp account
// and sends a real text. Run it with: npx cucumber-js --profile sms
export default { ...common, tags: "not @sms" };
export const sms = { ...common, tags: "@sms" };
