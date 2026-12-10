'use client';

import { useState } from 'react';
import {
  autoMapCsvHeaders,
  parseCsv,
  type CsvMapping,
  type CsvProductField,
  type CsvProductRow,
} from '@/lib/commerce-intelligence/csv-import';

type PreviewResponse = {
  validRows: CsvProductRow[];
  invalidRows: Array<{ rowNumber: number; errors: string[] }>;
  duplicateRows: Array<{ rowNumber: number; name: string; existingName: string }>;
  summary: { total: number; valid: number; invalid: number; duplicates: number };
};

type ImportResponse = {
  successful: number;
  skipped: number;
  failed: number;
  invalid: number;
  errors: Array<{ rowNumber: number; name: string; error: string }>;
};

const fieldOptions: Array<{ value: CsvProductField | ''; label: string }> = [
  { value: '', label: 'Do not import' },
  { value: 'name', label: 'Product name' },
  { value: 'sku', label: 'SKU' },
  { value: 'category', label: 'Category' },
  { value: 'description', label: 'Description' },
  { value: 'brand', label: 'Brand' },
  { value: 'costPrice', label: 'Cost price' },
  { value: 'sellingPrice', label: 'Selling price' },
  { value: 'currency', label: 'Currency' },
  { value: 'supplier', label: 'Supplier' },
  { value: 'productUrl', label: 'Product URL' },
  { value: 'imageUrl', label: 'Image URL' },
  { value: 'specifications', label: 'Specifications JSON' },
];

export default function CsvProductImport() {
  const [csvText, setCsvText] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<CsvMapping>({});
  const [duplicateHandling, setDuplicateHandling] = useState<'skip' | 'update'>('skip');
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [report, setReport] = useState<ImportResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function readFile(file: File | undefined) {
    setError('');
    setPreview(null);
    setReport(null);
    if (!file) {
      setCsvText('');
      setHeaders([]);
      setMapping({});
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      setCsvText(text);
      setHeaders(parsed.headers);
      setMapping(autoMapCsvHeaders(parsed.headers));
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : 'CSV could not be read.');
    }
  }

  async function request(action: 'preview' | 'import') {
    setBusy(true);
    setError('');
    if (action === 'preview') setReport(null);
    try {
      const response = await fetch('/api/commerce-intelligence/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, csvText, mapping, duplicateHandling }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'CSV import failed.');
      if (action === 'preview') {
        setPreview(result as PreviewResponse);
      } else {
        setReport(result as ImportResponse);
        setPreview(null);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'CSV import failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="commerce-form commerce-form-layout">
      <label>
        CSV file
        <input
          accept=".csv,text/csv"
          name="csv"
          onChange={(event) => readFile(event.target.files?.[0])}
          type="file"
        />
      </label>
      {headers.length > 0 && (
        <>
          <p className="commerce-form-note">
            Map each CSV column to a product field. Product name is required.
          </p>
          {headers.map((header) => (
            <label key={header}>
              {header}
              <select
                value={mapping[header] || ''}
                onChange={(event) =>
                  setMapping((current) => ({
                    ...current,
                    [header]: event.target.value as CsvProductField | '',
                  }))
                }
              >
                {fieldOptions.map((option) => (
                  <option key={option.value || 'none'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Duplicate handling
            <select
              value={duplicateHandling}
              onChange={(event) => setDuplicateHandling(event.target.value as 'skip' | 'update')}
            >
              <option value="skip">Skip duplicate products</option>
              <option value="update">Update existing products with mapped non-empty fields</option>
            </select>
          </label>
          <button
            className="commerce-secondary"
            disabled={!csvText || busy}
            onClick={() => request('preview')}
            type="button"
          >
            Preview import
          </button>
        </>
      )}
      {error && <div className="commerce-alert">{error}</div>}
      {preview && (
        <div className="commerce-form-note">
          <strong>
            Preview: {preview.summary.valid} valid, {preview.summary.invalid} invalid,{' '}
            {preview.summary.duplicates} duplicates
          </strong>
          {preview.validRows.slice(0, 5).map((row) => (
            <p key={`${row.rowNumber}-${row.name}`}>
              Row {row.rowNumber}: {row.name}
              {row.category ? ` · ${row.category}` : ''}
            </p>
          ))}
          {preview.invalidRows.map((row) => (
            <p key={row.rowNumber}>
              Row {row.rowNumber}: {row.errors.join(' ')}
            </p>
          ))}
          {preview.duplicateRows.map((row) => (
            <p key={row.rowNumber}>
              Row {row.rowNumber}: duplicate of {row.existingName}
            </p>
          ))}
          <button
            className="commerce-primary"
            disabled={busy || preview.summary.valid === 0}
            onClick={() => request('import')}
            type="button"
          >
            Confirm and import
          </button>
        </div>
      )}
      {report && (
        <div className="commerce-alert commerce-success">
          Imported {report.successful}; skipped {report.skipped}; failed {report.failed}; invalid{' '}
          {report.invalid}.
          {report.errors.map((item) => (
            <p key={`${item.rowNumber}-${item.name}`}>
              Row {item.rowNumber} {item.name}: {item.error}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
