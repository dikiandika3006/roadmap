<?php

namespace App\Support;

use RuntimeException;
use ZipArchive;

/**
 * Membaca versionCode, versionName dan package dari AndroidManifest.xml (format biner AXML) di dalam APK.
 */
class ApkInfo
{
    private const ATTR_VERSION_CODE = 0x0101021B;

    private const ATTR_VERSION_NAME = 0x0101021C;

    /** @return array{package: string, version_code: int, version_name: string} */
    public static function read(string $path): array
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            throw new RuntimeException('File bukan APK yang valid.');
        }
        $xml = $zip->getFromName('AndroidManifest.xml');
        $zip->close();
        if ($xml === false) {
            throw new RuntimeException('AndroidManifest.xml tidak ditemukan di APK.');
        }

        return self::parse($xml);
    }

    /** @return array{package: string, version_code: int, version_name: string} */
    public static function parse(string $b): array
    {
        $u16 = fn (int $o) => unpack('v', $b, $o)[1];
        $u32 = fn (int $o) => unpack('V', $b, $o)[1];
        $len = strlen($b);
        if ($len < 8 || $u16(0) !== 0x0003) {
            throw new RuntimeException('Manifest APK tidak bisa dibaca.');
        }

        $strings = [];
        $resIds = [];
        $o = $u16(2);
        while ($o + 8 <= $len) {
            $type = $u16($o);
            $headerSize = $u16($o + 2);
            $size = $u32($o + 4);
            if ($size < 8 || $o + $size > $len) {
                break;
            }
            if ($type === 0x0001) {
                $strings = self::strings($b, $o, $u16, $u32);
            } elseif ($type === 0x0180) {
                for ($p = $o + $headerSize; $p + 4 <= $o + $size; $p += 4) {
                    $resIds[] = $u32($p);
                }
            } elseif ($type === 0x0102) {
                $ext = $o + $headerSize;
                $name = $strings[$u32($ext + 4)] ?? '';
                if ($name === 'manifest') {
                    $attrStart = $u16($ext + 8);
                    $attrSize = $u16($ext + 10);
                    $count = $u16($ext + 12);
                    $out = ['package' => '', 'version_code' => 0, 'version_name' => ''];
                    for ($i = 0; $i < $count; $i++) {
                        $a = $ext + $attrStart + $i * $attrSize;
                        $ni = $u32($a + 4);
                        $raw = $u32($a + 8);
                        $dataType = ord($b[$a + 15]);
                        $data = $u32($a + 16);
                        $attr = $strings[$ni] ?? '';
                        $id = $resIds[$ni] ?? 0;
                        $str = $raw !== 0xFFFFFFFF ? ($strings[$raw] ?? '') : ($dataType === 0x03 ? ($strings[$data] ?? '') : '');
                        if ($attr === 'versionCode' || $id === self::ATTR_VERSION_CODE) {
                            $out['version_code'] = $dataType >= 0x10 && $dataType <= 0x11 ? $data : (int) $str;
                        } elseif ($attr === 'versionName' || $id === self::ATTR_VERSION_NAME) {
                            $out['version_name'] = $str;
                        } elseif ($attr === 'package') {
                            $out['package'] = $str;
                        }
                    }
                    if ($out['version_code'] <= 0) {
                        throw new RuntimeException('versionCode tidak ditemukan di APK.');
                    }

                    return $out;
                }
            }
            $o += $size;
        }

        throw new RuntimeException('Manifest APK tidak bisa dibaca.');
    }

    private static function strings(string $b, int $o, callable $u16, callable $u32): array
    {
        $count = $u32($o + 8);
        $utf8 = ($u32($o + 16) & 0x100) !== 0;
        $start = $o + $u32($o + 20);
        $out = [];
        for ($i = 0; $i < $count; $i++) {
            $p = $start + $u32($o + $u16($o + 2) + $i * 4);
            if ($utf8) {
                $p += (ord($b[$p]) & 0x80) ? 2 : 1;           // panjang karakter
                $n = ord($b[$p]);
                if ($n & 0x80) {
                    $n = (($n & 0x7F) << 8) | ord($b[$p + 1]);
                    $p += 2;
                } else {
                    $p += 1;
                }
                $out[] = substr($b, $p, $n);
            } else {
                $n = $u16($p);
                if ($n & 0x8000) {
                    $n = (($n & 0x7FFF) << 16) | $u16($p + 2);
                    $p += 4;
                } else {
                    $p += 2;
                }
                $out[] = mb_convert_encoding(substr($b, $p, $n * 2), 'UTF-8', 'UTF-16LE');
            }
        }

        return $out;
    }
}
