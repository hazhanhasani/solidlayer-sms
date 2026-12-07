<?php
declare(strict_types=1);
$config=__DIR__.'/private/config.php';
if(!is_file($config)){require __DIR__.'/installer.php';exit;}
require __DIR__.'/app.php';
