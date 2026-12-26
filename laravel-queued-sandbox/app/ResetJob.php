<?php

namespace App;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Auth\User;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;

final class ResetJob implements ShouldQueue
{
    use Queueable;

    public const SUBJECT = 'Reset your password';
    public const RESET = 'https://staging.example.test/reset-password';

    public function __construct(public string $inboxId, public string $to) {}

    public function handle(): void
    {
        // Simulate a temporary dependency outage before handing anything to SMTP.
        if ($this->attempts() === 1) {
            $this->release(0);
            return;
        }

        $mailer = Mail::build(config('sandbox.offline')
            ? ['transport' => 'array']
            : Sandbox::transport($this->inboxId, config('sandbox.login')));
        $user = new User();
        $user->email = $this->to;
        $token = Password::broker()->createToken($user);
        $url = self::RESET.'?'.http_build_query(['email' => $this->to, 'token' => $token]);

        $mailer->html('<p>Forgot your password?</p><a href="'.e($url).'">Reset password</a>',
            fn ($mail) => $mail->from('accounts@example.test')->to($this->to)->subject(self::SUBJECT));
    }
}
