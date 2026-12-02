// src/app/modals/import-dialog.ts: Dialog for importing JSON exported by this app
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { Modal } from './modal';
import {
  ImportError, ImportMode, MAX_IMPORT_BYTES, ParsedImport, parseCsvImport, parseImport,
} from '../tracker';

/** Returned by Import only; Cancel, X and Escape close without a value. */
export interface ImportDialogResult extends ParsedImport {
  mode: ImportMode;
  sharedMonth?: number;
}

export interface ImportDialogData {
  shared?: ParsedImport;
  sharedMonth?: number | null;
}

@Component({
  selector: 'app-import-dialog',
  imports: [Modal],
  templateUrl: './import-dialog.html',
  styleUrl: './import-dialog.css',
})
export class ImportDialog {
  private readonly dialogRef = inject<DialogRef<ImportDialogResult>>(DialogRef);
  readonly data = inject<ImportDialogData | null>(DIALOG_DATA, { optional: true });

  readonly importMode = signal<ImportMode>('add');
  readonly parsed = signal<ParsedImport | null>(this.data?.shared ?? null);
  readonly fileName = signal('');
  readonly error = signal('');
  readonly sharedPreview = this.data?.shared?.years.map(year => ({
    year: year.year,
    count: Object.keys(year.days).length,
    rows: Object.entries(year.days).sort(([a], [b]) => a.localeCompare(b)).map(([iso, entry]) => ({
      iso,
      mood: entry.mood,
      themes: entry.themes,
      tasks: entry.tasks.map(task => task.text),
    })),
  })) ?? [];

  setMode(mode: ImportMode): void {
    this.importMode.set(mode);
  }

  /** Reads and validates the selected file before the user submits the import. */
  async onFileChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.parsed.set(null);
    this.error.set('');
    this.fileName.set(file?.name ?? '');
    if (!file) return;

    try {
      if (file.size > MAX_IMPORT_BYTES) {
        throw new ImportError(`The file is too large (maximum ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`);
      }
      const text = await file.text();
      const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';
      this.parsed.set(isCsv ? parseCsvImport(text) : parseImport(text));
    } catch (error) {
      this.error.set(error instanceof ImportError ? error.message : 'The file could not be read.');
    }
  }

  submit(): void {
    const parsed = this.parsed();
    if (!parsed) {
      this.error.set(this.error() || 'Choose a JSON or CSV file to import.');
      return;
    }
    this.dialogRef.close({
      ...parsed,
      mode: this.importMode(),
      sharedMonth: this.data?.sharedMonth ?? undefined,
    });
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
