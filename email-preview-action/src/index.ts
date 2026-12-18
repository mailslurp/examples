// Entry point for the GitHub Action and the command line tool. GitHub sets INPUT_* variables for an
// action's inputs, so their presence means the action is running.
//
// From the command line: node dist/index.cjs [files, folders or globs] [options]; see --help.
import { runAction } from './action.ts';
import { runCli } from './cli.ts';

const isAction = process.env['INPUT_API-KEY'] !== undefined;

(isAction ? runAction(process.env) : runCli(process.argv.slice(2), process.env)).then(
  code => process.exit(code),
  async error => {
    // mailslurp-client throws the HTTP Response for API errors.
    const message = error instanceof Response
      ? `MailSlurp API error ${error.status}: ${await error.text()}`
      : error instanceof Error ? error.message : String(error);
    console.error(isAction ? `::error::${message}` : message);
    process.exit(isAction ? 1 : 3);
  },
);
