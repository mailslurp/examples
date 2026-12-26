<?php

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;

require __DIR__.'/../vendor/autoload.php';

foreach (['bootstrap/cache', 'storage/framework/views'] as $dir) {
    $path = dirname(__DIR__).'/'.$dir;
    if (!is_dir($path)) {
        mkdir($path, 0700, true);
    }
}
$app = Application::configure(basePath: dirname(__DIR__))->withExceptions()->create();
$app->make(Kernel::class)->bootstrap();

config([
    'app.key' => 'base64:'.base64_encode(random_bytes(32)),
    'database.default' => 'sqlite',
    'database.connections.sqlite' => ['driver' => 'sqlite', 'database' => ':memory:'],
    'auth.providers.users.model' => User::class,
    'cache.default' => 'array',
    'logging.default' => 'null',
    'queue.default' => 'database',
    'queue.failed.driver' => null,
    'mail.default' => 'array',
]);

Schema::create('jobs', function (Blueprint $table) {
    $table->id();
    $table->string('queue')->index();
    $table->longText('payload');
    $table->unsignedTinyInteger('attempts');
    $table->unsignedInteger('reserved_at')->nullable();
    $table->unsignedInteger('available_at');
    $table->unsignedInteger('created_at');
});
Schema::create('password_reset_tokens', function (Blueprint $table) {
    $table->string('email')->primary();
    $table->string('token');
    $table->timestamp('created_at')->nullable();
});
