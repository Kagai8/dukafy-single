<?php

namespace App\Mail;

use App\Models\CompanySetting;
use App\Models\PurchaseOrder;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The purchase order as the supplier receives it: a short summary in the body
 * with the exact same PDF the Print button produces attached.
 *
 * Sending stays synchronous on purpose — this stack runs no queue worker, so
 * queued mail would never leave. The transport is whatever the environment
 * configures (Mailpit in development, an SMTP relay such as Resend in
 * production); the sender identity comes from the company profile.
 */
class PurchaseOrderMail extends Mailable
{
    public function __construct(
        public PurchaseOrder $purchaseOrder,
        public ?CompanySetting $company = null,
    ) {
        $this->company ??= CompanySetting::active();
    }

    public function envelope(): Envelope
    {
        $fromAddress = $this->company?->mail_from_address ?: config('mail.from.address');
        $fromName = $this->company?->mail_from_name
            ?: ($this->company?->name ?? config('mail.from.name'));

        $replyTo = $this->company?->mail_reply_to ?: $this->company?->email;

        return new Envelope(
            from: $fromAddress ? new Address($fromAddress, $fromName) : null,
            replyTo: $replyTo ? [new Address($replyTo)] : [],
            subject: 'Purchase order '.$this->purchaseOrder->po_number
                .($this->company?->name ? ' · '.$this->company->name : ''),
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'mail.purchase-order',
            with: [
                'purchaseOrder' => $this->purchaseOrder,
                'company' => $this->company,
            ],
        );
    }

    /**
     * @return array<int, Attachment>
     */
    public function attachments(): array
    {
        return [
            Attachment::fromData(
                fn () => $this->pdfContents(),
                "PO_{$this->purchaseOrder->po_number}.pdf",
            )->withMime('application/pdf'),
        ];
    }

    protected function pdfContents(): string
    {
        return Pdf::loadView('purchase-orders.single-pdf', [
            'purchaseOrder' => $this->purchaseOrder,
            'company' => $this->company,
        ])->setPaper('a4', 'portrait')->output();
    }
}
