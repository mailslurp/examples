<?php

require __DIR__ . '/vendor/autoload.php';

use Illuminate\Events\Dispatcher;
use Illuminate\Filesystem\Filesystem;
use Illuminate\View\Compilers\BladeCompiler;
use Illuminate\View\Engines\CompilerEngine;
use Illuminate\View\Engines\EngineResolver;
use Illuminate\View\Factory;
use Illuminate\View\FileViewFinder;

// In a Laravel app, view('receipt', $data)->render() uses the app's existing factory.
$files = new Filesystem();
$files->ensureDirectoryExists(__DIR__ . '/out/cache');
$engines = new EngineResolver();
$engines->register('blade', fn () => new CompilerEngine(new BladeCompiler($files, __DIR__ . '/out/cache'), $files));
$views = new Factory($engines, new FileViewFinder($files, [__DIR__ . '/views']), new Dispatcher());
$data = ['customer' => 'Alex & Sam', 'order' => '1042', 'total' => '$42.00'];
$html = $views->make('receipt', $data)->render();
if ($files->put(__DIR__ . '/out/receipt.html', $html) === false) {
    throw new RuntimeException('Could not save the receipt');
}
