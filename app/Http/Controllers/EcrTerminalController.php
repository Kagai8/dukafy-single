<?php

namespace App\Http\Controllers;

use App\Models\BranchDrawerSetting;
use App\Models\BranchPaymentSetting;
use App\Support\DrawerTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class EcrTerminalController extends Controller
{
    /**
     * Sign one charge for the local ECR bridge. The POS browser hands the
     * ticket to the bridge on the till, so the hosted app never needs to
     * reach the shop network and the bridge never needs an app session.
     */
    public function ticket(Request $request): JsonResponse
    {
        $user = Auth::user();
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01', 'max:10000000'],
        ]);

        $setting = BranchPaymentSetting::query()
            ->where('branch_id', $user->branch_id)
            ->where('method', 'card')
            ->first();

        if (! $setting || ! $setting->isEcr()) {
            return response()->json(['enabled' => false]);
        }

        if (! $setting->is_active) {
            return response()->json([
                'enabled' => false,
                'error' => 'Card payments are switched off at this branch.',
            ]);
        }

        $bridgeUrl = trim((string) $setting->configValue('bridge_url'));

        if ($bridgeUrl === '') {
            return response()->json([
                'enabled' => true,
                'error' => 'Add the bridge URL in Payment Settings first.',
            ], 422);
        }

        $reference = 'ECR-'.strtoupper(Str::random(10));

        // The bridge secret lives with the branch drawer settings; the same
        // local agent serves the drawer and the card terminal.
        $bridge = BranchDrawerSetting::query()->firstOrCreate([
            'branch_id' => $user->branch_id,
        ]);

        return response()->json([
            'enabled' => true,
            'ticket' => DrawerTicket::issueEcr(
                $bridge->secret,
                (int) $user->branch_id,
                (int) $user->id,
                (int) round(((float) $data['amount']) * 100),
                $reference,
                $setting->configValue('terminal_id'),
                (string) $setting->configValue('auth_mode', 'simulated'),
            ),
            'bridge_url' => $bridgeUrl,
            'charge_url' => rtrim($bridgeUrl, '/').'/ecr/charge',
            'reference' => $reference,
            'expires_in' => DrawerTicket::TTL,
        ]);
    }
}
