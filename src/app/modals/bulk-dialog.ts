// src/app/modals/bulk-dialog.ts: Dialog for setting themes on several selected days
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { Modal } from './modal';
import { MoodFace } from '../mood-face';
import { BulkThemeMode, MAX_THEMES, MOODS, Mood, THEMES } from '../tracker';

export interface BulkDialogData {
  count: number;
}

/** Returned by Apply only; Cancel, X and Escape return nothing. */
export interface BulkEditResult {
  mode: BulkThemeMode;
  themes: string[];
  mood?: Mood;
}

@Component({
  selector: 'app-bulk-dialog',
  imports: [Modal, MoodFace],
  templateUrl: './bulk-dialog.html',
  styleUrl: './bulk-dialog.css',
})
export class BulkDialog {
  private readonly dialogRef = inject<DialogRef<BulkEditResult>>(DialogRef);
  private readonly data = inject<BulkDialogData>(DIALOG_DATA);

  readonly heading = `Bulk edit ${this.data.count} ${this.data.count === 1 ? 'day' : 'days'}`;
  readonly moods = MOODS;
  readonly themeOptions = THEMES;
  readonly maxThemes = MAX_THEMES;
  readonly mode = signal<BulkThemeMode>('add');
  readonly themes = signal<string[]>([]);
  readonly mood = signal<Mood | null>(null);
  readonly canSubmit = computed(() =>
    this.mood() !== null || this.mode() === 'replace' || this.themes().length > 0);

  setMode(mode: BulkThemeMode): void {
    this.mode.set(mode);
  }

  toggleMood(mood: Mood): void {
    this.mood.update(current => current === mood ? null : mood);
  }

  toggleTheme(theme: string): void {
    this.themes.update(current => {
      if (current.includes(theme)) return current.filter(value => value !== theme);
      return current.length < MAX_THEMES ? [...current, theme] : current;
    });
  }

  isThemeDisabled(theme: string): boolean {
    return !this.themes().includes(theme) && this.themes().length >= MAX_THEMES;
  }

  submit(): void {
    if (!this.canSubmit()) return;
    const mood = this.mood();
    this.dialogRef.close({
      mode: this.mode(),
      themes: this.themes(),
      ...(mood ? { mood } : {}),
    });
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
