<?php

namespace App\Support;

/**
 * Kapan kode terakhir di-deploy (dibaca dari folder .git yang dibuat deploy Git Hostinger).
 */
class DeployInfo
{
    public static function get(): ?array
    {
        $git = base_path('.git');
        $commit = null;
        $time = 0;

        if (is_dir($git)) {
            $head = trim((string) @file_get_contents($git.'/HEAD'));
            if (str_starts_with($head, 'ref: ')) {
                $ref = substr($head, 5);
                $commit = trim((string) @file_get_contents($git.'/'.$ref)) ?: null;
                if (! $commit && preg_match('/^([0-9a-f]{40}) '.preg_quote($ref, '/').'$/m', (string) @file_get_contents($git.'/packed-refs'), $m)) {
                    $commit = $m[1];
                }
            } elseif (preg_match('/^[0-9a-f]{40}$/', $head)) {
                $commit = $head;
            }
            foreach (['FETCH_HEAD', 'ORIG_HEAD', 'HEAD', 'index'] as $f) {
                $time = max($time, @filemtime($git.'/'.$f) ?: 0);
            }
        }
        $time = $time ?: (@filemtime(base_path('routes/web.php')) ?: 0);

        return $time ? [
            'time' => date(DATE_ATOM, $time),
            'commit' => $commit ? substr($commit, 0, 7) : null,
        ] : null;
    }
}
