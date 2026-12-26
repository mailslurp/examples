<?php

namespace App;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

final class Sandbox
{
    public static function api(string $path, string $method = 'GET', array $data = []): array
    {
        $key = getenv('MAILSLURP_API_KEY') ?: throw new RuntimeException('Set MAILSLURP_API_KEY');
        $response = Http::baseUrl('https://api.mailslurp.com')->withoutRedirecting()
            ->withHeaders(['x-api-key' => $key])->timeout(40)
            ->send($method, $path, $data ? ['json' => $data] : []);
        if (!$response->successful()) {
            throw new RuntimeException('Sandbox API returned HTTP '.$response->status());
        }
        return $response->json() ?? [];
    }

    // Build from the scoped login on every worker attempt. Never inherit MAIL_URL or a fallback.
    public static function transport(string $expectedInbox, array $login): array
    {
        $credential = $login['credential'] ?? [];
        $id = $credential['id'] ?? '';
        if (!Str::isUuid($expectedInbox) || ($credential['inboxId'] ?? null) !== $expectedInbox ||
            !Str::isUuid($id) || ($credential['username'] ?? '') !== 'mscap_'.$id ||
            ($credential['host'] ?? '') !== 'mailslurp.mx' ||
            !in_array($credential['port'] ?? null, [465, 2465], true) || empty($login['password'])) {
            throw new RuntimeException('Expected a dedicated capture login for this inbox');
        }

        return [
            'transport' => 'smtp', 'scheme' => 'smtps', 'host' => 'mailslurp.mx',
            'port' => $credential['port'], 'username' => $credential['username'],
            'password' => $login['password'], 'timeout' => 12,
        ];
    }

    public static function run(callable $test): void
    {
        $name = 'laravel-'.Str::uuid();
        $box = self::api('/inboxes/withOptions', 'POST', [
            'name' => $name, 'virtualInbox' => true, 'expiresIn' => 3600000,
        ]);
        $id = $box['id'] ?? '';
        if (!Str::isUuid($id) || ($box['name'] ?? '') !== $name || ($box['virtualInbox'] ?? false) !== true) {
            throw new RuntimeException('Expected a new virtual inbox');
        }
        $path = "/inboxes/$id/smtp-capture-credentials";
        try {
            $login = self::api("$path?label=$name", 'POST');
            self::transport($id, $login);
            try {
                $test($id, $login);
            } finally {
                self::api($path.'/'.$login['credential']['id'], 'DELETE');
            }
        } finally {
            self::api("/inboxes/$id", 'DELETE');
        }
    }

    public static function capturedHtml(string $inboxId, string $to, string $since): string
    {
        $filters = compact('to', 'since') + ['subjectContains' => ResetJob::SUBJECT, 'timeout' => 25000];
        $sent = self::api("/inboxes/$inboxId/sent/wait-for-captured?".http_build_query($filters));
        $id = $sent['id'] ?? '';
        if (!Str::isUuid($id) || $sent['inboxId'] !== $inboxId || $sent['virtualSend'] !== true ||
            $sent['transport'] !== 'PUBLIC_EMAIL' || $sent['to'] !== [$to] || $sent['subject'] !== ResetJob::SUBJECT ||
            new \DateTimeImmutable($sent['createdAt']) < new \DateTimeImmutable($since)) {
            throw new RuntimeException('Unexpected capture');
        }
        $query = http_build_query(compact('inboxId', 'since') + ['recipient' => $to, 'capturedOnly' => 'true', 'size' => 2]);
        $matches = self::api('/sent/search?'.$query);
        if (array_column($matches['content'], 'id') !== [$id]) {
            throw new RuntimeException('Expected one matching reset after retry');
        }
        return self::api("/sent/$id/raw/json")['content'];
    }
}
