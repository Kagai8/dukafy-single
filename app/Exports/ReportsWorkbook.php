<?php

namespace App\Exports;

use Maatwebsite\Excel\Concerns\WithMultipleSheets;

class ReportsWorkbook implements WithMultipleSheets
{
    public function __construct(private readonly array $payload) {}

    public function sheets(): array
    {
        $sheets = [$this->summarySheet()];

        foreach ($this->payload['tables'] ?? [] as $table) {
            $rows = [[$table['title']], []];

            $headers = array_map(fn ($column) => $column['label'], $table['columns']);
            $rows[] = $headers;

            foreach ($table['rows'] as $row) {
                $line = [];
                foreach ($table['columns'] as $column) {
                    $value = $row[$column['key']] ?? null;

                    if (is_numeric($value) && ($column['format'] ?? '') !== 'date') {
                        $value = round((float) $value, 3);
                    }

                    $line[] = $value;
                }
                $rows[] = $line;
            }

            $sheets[] = new ReportSheet($table['title'], $rows);
        }

        return $sheets;
    }

    private function summarySheet(): ReportSheet
    {
        $rows = [
            [$this->payload['title'] ?? 'Report'],
            ['Period', $this->payload['period_label'] ?? ''],
            [],
            ['Metric', 'Value', 'Note'],
        ];

        foreach ($this->payload['cards'] ?? [] as $card) {
            $rows[] = [$card['label'], $card['value'], $card['hint'] ?? ''];
        }

        return new ReportSheet('Summary', $rows);
    }
}
