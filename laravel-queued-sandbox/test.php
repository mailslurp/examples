<?php

use App\ResetJob;
use App\Sandbox;
use Illuminate\Foundation\Auth\User;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Queue\Events\JobFailed;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;

require __DIR__.'/bootstrap/app.php';

function check(bool $ok, string $failure): void
{
    if (!$ok) {
        throw new RuntimeException($failure);
    }
}

function workOnce(): void
{
    Artisan::call('queue:work', [
        'connection' => 'database', '--once' => true, '--tries' => 2, '--sleep' => 0,
    ]);
}

function testStaleWorker(): void
{
    $id = (string) Str::uuid();
    $inboxId = (string) Str::uuid();
    $login = [
        'credential' => compact('id', 'inboxId') + ['username' => 'mscap_'.$id, 'host' => 'mailslurp.mx', 'port' => 465],
        'password' => 'dummy',
    ];
    Sandbox::transport($inboxId, $login);
    $failure = null;
    Event::listen(JobFailed::class, function ($event) use (&$failure) {
        $failure = $event->exception;
    });
    ResetJob::dispatch($inboxId, 'stale@example.test');
    workOnce();
    $login['credential']['inboxId'] = (string) Str::uuid();
    config(['sandbox.offline' => false, 'sandbox.login' => $login]);
    workOnce();
    check($failure?->getMessage() === 'Expected a dedicated capture login for this inbox'
        && !DB::table('jobs')->exists() && !DB::table('password_reset_tokens')->exists(),
        'Worker did not reject the stale inbox before creating a token');
}

function testReset(string $inboxId, ?array $login): void
{
    $offline = $login === null;
    if (!$offline) {
        Sandbox::transport($inboxId, $login);
    }
    config(['sandbox.offline' => $offline, 'sandbox.login' => $login]);
    $messages = [];
    Event::listen(MessageSent::class, function ($event) use (&$messages) {
        $messages[] = $event->message;
    });

    $to = 'alex+'.Str::uuid().'@example.test';
    $since = now()->toISOString();
    ResetJob::dispatch($inboxId, $to);
    $queued = DB::table('jobs')->sole();
    check(!str_contains($queued->payload, 'mscap_') && !str_contains($queued->payload, 'token='),
        'Queue payload contains private material');
    workOnce();
    check(DB::table('jobs')->sole()->attempts === 1 && !$messages && !DB::table('password_reset_tokens')->exists(),
        'First attempt should release before generating a token or mailing');
    workOnce();
    check(!DB::table('jobs')->exists() && count($messages) === 1, 'Expected one message after two attempts');
    $message = $messages[0];
    check($message->getTo()[0]->getAddress() === $to && $message->getSubject() === ResetJob::SUBJECT,
        'Wrong recipient or subject');
    $html = $offline ? $message->getHtmlBody() : Sandbox::capturedHtml($inboxId, $to, $since);

    $dom = new DOMDocument();
    $dom->loadHTML($html, LIBXML_NONET);
    $links = $dom->getElementsByTagName('a');
    check($links->length === 1, 'Expected a single link');
    [$base, $query] = explode('?', $links->item(0)->getAttribute('href'), 2);
    check($base === ResetJob::RESET, 'Unexpected reset destination');
    parse_str($query, $params);
    $user = new User();
    $user->email = $to;
    $broker = Password::broker();
    check($params['email'] === $to && $broker->tokenExists($user, $params['token']), 'Invalid reset token');
    $broker->deleteToken($user);
    check(!$broker->tokenExists($user, $params['token']), 'Deleted token still accepted');
}

function testTransport(): void
{
    $id = (string) Str::uuid();
    $inboxId = (string) Str::uuid();
    $credential = compact('id', 'inboxId') + ['username' => 'mscap_'.$id, 'host' => 'mailslurp.mx', 'port' => 465];
    $settings = fn ($override, $password = 'dummy') => Sandbox::transport($inboxId,
        ['credential' => $override + $credential, 'password' => $password]);
    check($settings([])['scheme'] === 'smtps', 'Expected implicit TLS');
    foreach ([['username' => 'account'], ['host' => 'smtp.example.test'], ['port' => 25],
              ['inboxId' => (string) Str::uuid()], ['id' => (string) Str::uuid()], []] as $invalid) {
        try {
            $settings($invalid, $invalid ? 'dummy' : '');
        } catch (RuntimeException) {
            continue;
        }
        throw new RuntimeException('Unsafe SMTP configuration accepted');
    }
}

try {
    testTransport();
    if ($argc === 2 && $argv[1] === '--live') {
        Sandbox::run('testReset');
        echo "Live SMTP capture verified and resources removed.\n";
    } elseif ($argc === 1) {
        testStaleWorker();
        testReset((string) Str::uuid(), null);
        echo "Offline array transport verified.\n";
    } else {
        throw new RuntimeException('Usage: php test.php [--live]');
    }
    echo "PASS: two attempts, one reset, valid token, invalid after deletion.\n";
} catch (Throwable $error) {
    // Avoid exception traces with credentials, message bodies or reset tokens in CI logs.
    $detail = get_class($error) === RuntimeException::class ? $error->getMessage() : get_class($error);
    fwrite(STDERR, 'Failed at '.basename($error->getFile()).':'.$error->getLine().' '.$detail.PHP_EOL);
    exit(1);
}
