<?php

namespace App\Http\Controllers;

use App\Models\BranchDrawerSetting;
use App\Models\DrawerOpen;
use App\Models\Payment;
use App\Models\PosSale;
use App\Support\DrawerTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DrawerController extends Controller
{
    /**
     * Hand the till a signed, 60-second ticket for one completed sale.
     */
    public function ticket(Request $request): JsonResponse
    {
        $user = Auth::user();
        $data = $request->validate(['sale_id' => ['required', 'integer']]);

        $setting = BranchDrawerSetting::query()
            ->where('branch_id', $user->branch_id)
            ->first();

        if (! $setting?->enabled) {
            return response()->json(['enabled' => false]);
        }

        $sale = PosSale::query()
            ->where('branch_id', $user->branch_id)
            ->find($data['sale_id']);

        if (! $sale) {
            return response()->json(['enabled' => true, 'error' => 'That sale does not belong to this branch.'], 404);
        }

        if ($sale->status !== 'completed') {
            return response()->json(['enabled' => true, 'error' => 'Only completed sales can open the drawer.'], 422);
        }

        if ($sale->created_at?->lt(now()->subMinutes(30))) {
            return response()->json(['enabled' => true, 'error' => 'The drawer can only be opened while the sale is fresh.'], 422);
        }

        if ($setting->trigger === 'cash' && ! $this->hasCashPayment($sale)) {
            return response()->json(['enabled' => true, 'error' => 'This branch opens the drawer for cash sales only.'], 422);
        }

        return response()->json($this->issue($setting, $user->id, $sale));
    }

    /**
     * The till reports what the local bridge said. Best effort; the sale is
     * already saved when this arrives.
     */
    public function result(Request $request): JsonResponse
    {
        $data = $request->validate([
            'audit_id' => ['required', 'integer'],
            'result' => ['required', 'in:opened,failed'],
            'detail' => ['nullable', 'string', 'max:255'],
        ]);

        $user = Auth::user();

        $audit = DrawerOpen::query()
            ->where('branch_id', $user->branch_id)
            ->find($data['audit_id']);

        if (! $audit || $audit->result !== 'issued') {
            return response()->json(['updated' => false], 200);
        }

        if ($audit->created_at?->lt(now()->subMinutes(10))) {
            return response()->json(['updated' => false], 200);
        }

        $audit->update([
            'result' => $data['result'],
            'detail' => $data['detail'] ?? null,
            'completed_at' => now(),
        ]);

        if ($audit->trigger === 'test') {
            BranchDrawerSetting::query()
                ->where('branch_id', $user->branch_id)
                ->update([
                    'last_tested_at' => now(),
                    'last_test_status' => $data['result'] === 'opened' ? 'ok' : 'failed',
                ]);
        }

        return response()->json(['updated' => true]);
    }

    /**
     * Trial ticket from the settings page; nothing is tied to a sale.
     */
    public function test(): JsonResponse
    {
        $user = Auth::user();
        $setting = $this->settingForBranch((int) $user->branch_id);

        return response()->json($this->issue($setting, $user->id, null, 'test'));
    }

    public function revealSecret(): JsonResponse
    {
        $setting = BranchDrawerSetting::query()
            ->where('branch_id', Auth::user()->branch_id)
            ->first();

        if (! $setting) {
            return response()->json(['secret' => null], 404);
        }

        return response()->json(['secret' => $setting->secret]);
    }

    public function regenerateSecret(): JsonResponse
    {
        $setting = $this->settingForBranch((int) Auth::user()->branch_id);
        $setting->update(['secret' => Str::random(48)]);

        return response()->json(['secret' => $setting->secret]);
    }

    public function updateSettings(Request $request)
    {
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'trigger' => ['required', 'in:all,cash'],
            'bridge_url' => ['required', 'url:http,https', 'max:255'],
            'transport' => ['required', 'in:simulator,os,tcp,serial'],
            'device' => ['nullable', 'string', 'max:120'],
            'baud' => ['nullable', 'integer', 'min:1200', 'max:115200'],
        ]);

        $device = trim((string) ($data['device'] ?? ''));

        if ($data['transport'] !== 'simulator' && $device === '') {
            throw ValidationException::withMessages([
                'device' => 'Pick the printer or port the bridge should open.',
            ]);
        }

        if ($data['transport'] === 'tcp' && ! preg_match('/^[A-Za-z0-9._-]+:\d{1,5}$/', $device)) {
            throw ValidationException::withMessages([
                'device' => 'Use the printer address as host:port, for example 192.168.1.50:9100.',
            ]);
        }

        if ($data['transport'] === 'serial' && ! preg_match('#^(/dev/[A-Za-z0-9._/-]+|COM\d{1,3})$#i', $device)) {
            throw ValidationException::withMessages([
                'device' => 'Use the serial device path, for example /dev/ttyUSB0 or COM3.',
            ]);
        }

        if ($data['transport'] === 'os' && ! preg_match('/^[A-Za-z0-9 ._()\-]{1,120}$/', $device)) {
            throw ValidationException::withMessages([
                'device' => 'The print queue name contains characters the bridge will not accept.',
            ]);
        }

        $data['device'] = $data['transport'] === 'simulator' ? null : $device;
        $data['baud'] = $data['transport'] === 'serial' ? (int) ($data['baud'] ?? 9600) : 9600;

        $setting = $this->settingForBranch((int) Auth::user()->branch_id);
        $setting->update($data);

        return back()->with(
            'success',
            $data['enabled']
                ? 'Cash drawer enabled for '.($data['trigger'] === 'cash' ? 'cash sales' : 'all sales').'.'
                : 'Cash drawer turned off.'
        );
    }

    private function settingForBranch(int $branchId): BranchDrawerSetting
    {
        return BranchDrawerSetting::query()->firstOrCreate(['branch_id' => $branchId]);
    }

    /**
     * @return array<string, mixed>
     */
    private function issue(BranchDrawerSetting $setting, int $userId, ?PosSale $sale, string $trigger = 'sale'): array
    {
        $isTest = $trigger === 'test';

        $audit = DrawerOpen::create([
            'branch_id' => $setting->branch_id,
            'user_id' => $userId,
            'pos_sale_id' => $sale?->id,
            'receipt_number' => $sale?->receipt_number,
            'trigger' => $isTest ? 'test' : $setting->trigger,
            'result' => 'issued',
            'issued_at' => now(),
        ]);

        return [
            'enabled' => true,
            'ticket' => DrawerTicket::issue(
                $setting->secret,
                (int) $setting->branch_id,
                $userId,
                $sale?->id,
                $sale?->receipt_number,
                null,
                $setting->transport,
                $setting->device,
                (int) $setting->baud,
            ),
            'bridge_url' => $setting->bridge_url,
            'open_url' => $setting->openEndpoint(),
            'audit_id' => $audit->id,
            'expires_in' => DrawerTicket::TTL,
        ];
    }

    private function hasCashPayment(PosSale $sale): bool
    {
        return Payment::query()
            ->where('payable_type', PosSale::class)
            ->where('payable_id', $sale->id)
            ->where('status', 'completed')
            ->where('method', 'cash')
            ->exists();
    }
}
