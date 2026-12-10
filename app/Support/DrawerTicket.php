<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Short-lived HMAC ticket the till hands to the local bridge. The bridge runs
 * beside the browser, so it cannot share the Laravel session; the signed
 * payload proves the app issued the open for this branch and sale.
 *
 * Format: v1.<base64url payload>.<base64url HMAC-SHA256>
 */
final class DrawerTicket
{
    public const VERSION = 'v1';

    public const TTL = 60;

    public static function issue(
        string $secret,
        int $branchId,
        int $userId,
        ?int $saleId = null,
        ?string $receiptNumber = null,
        ?int $ttl = null,
        string $transport = 'simulator',
        ?string $device = null,
        int $baud = 9600,
    ): string {
        $payload = self::encode(json_encode([
            'v' => 1,
            'bid' => $branchId,
            'uid' => $userId,
            'sid' => $saleId,
            'rcp' => $receiptNumber,
            'tr' => $transport,
            'dev' => $device,
            'baud' => $baud,
            'exp' => time() + ($ttl ?? self::TTL),
            'nonce' => Str::random(16),
        ], JSON_UNESCAPED_SLASHES));

        $signed = self::VERSION.'.'.$payload;

        return $signed.'.'.self::encode(hash_hmac('sha256', $signed, $secret, true));
    }

    /**
     * Signed charge request for the local ECR bridge. The amount travels in
     * minor units so the bridge never has to parse money as a float.
     */
    public static function issueEcr(
        string $secret,
        int $branchId,
        int $userId,
        int $amountCents,
        string $reference,
        ?string $terminalId = null,
        string $mode = 'simulated',
        ?int $ttl = null,
    ): string {
        $payload = self::encode(json_encode([
            'v' => 1,
            'typ' => 'ecr',
            'bid' => $branchId,
            'uid' => $userId,
            'amt' => $amountCents,
            'cur' => 'KES',
            'ref' => $reference,
            'term' => $terminalId,
            'mode' => $mode === 'live' ? 'live' : 'simulated',
            'exp' => time() + ($ttl ?? self::TTL),
            'nonce' => Str::random(16),
        ], JSON_UNESCAPED_SLASHES));

        $signed = self::VERSION.'.'.$payload;

        return $signed.'.'.self::encode(hash_hmac('sha256', $signed, $secret, true));
    }

    /**
     * @return array<string, mixed>
     */
    public static function verify(string $secret, string $ticket, ?int $branchId = null, ?int $now = null): array
    {
        $parts = explode('.', $ticket);

        if (count($parts) !== 3 || $parts[0] !== self::VERSION) {
            throw new \RuntimeException('Ticket is malformed.');
        }

        $expected = self::encode(hash_hmac('sha256', $parts[0].'.'.$parts[1], $secret, true));

        if (! hash_equals($expected, $parts[2])) {
            throw new \RuntimeException('Ticket signature is invalid.');
        }

        $claims = json_decode(self::decode($parts[1]), true);

        if (! is_array($claims) || ($claims['v'] ?? null) !== 1) {
            throw new \RuntimeException('Ticket payload is invalid.');
        }

        if ((int) ($claims['exp'] ?? 0) < ($now ?? time())) {
            throw new \RuntimeException('Ticket has expired.');
        }

        if ($branchId !== null && (int) ($claims['bid'] ?? 0) !== $branchId) {
            throw new \RuntimeException('Ticket belongs to another branch.');
        }

        return $claims;
    }

    private static function encode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private static function decode(string $value): string
    {
        return (string) base64_decode(strtr($value, '-_', '+/'), true);
    }
}
