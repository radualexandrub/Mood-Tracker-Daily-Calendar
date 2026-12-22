import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { Modal } from './modal';

@Component({
  selector: 'app-apps-from-author-dialog',
  imports: [Modal],
  templateUrl: './apps-from-author.html',
  styleUrl: './apps-from-author.css',
})
export class AppsFromAuthorDialog {
  private readonly dialogRef = inject(DialogRef);

  protected close(): void {
    this.dialogRef.close();
  }
}
