import { DatePipe } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { DialogComponent } from 'src/app/component/dialog/dialog.component';
import {
  defaultRestockForReason,
  REFUND_REASONS,
  RefundableItem,
  RefundCreatePayload,
  RefundDetailResponse,
  RefundReason,
  RefundRecord,
  refundReasonLabel
} from 'src/app/model/refund';
import { RestService } from 'src/app/service/rest/rest.service';
import { QzTrayService, RefundReceipt } from 'src/app/services/qz-tray.service';

interface RefundLineState {
  item: RefundableItem;
  selected: boolean;
  qtyRefund: number;
  reason: RefundReason;
  restock: boolean;
}

@Component({
  selector: 'app-refund-detail',
  templateUrl: './refund-detail.component.html',
  styleUrls: ['./refund-detail.component.css']
})
export class RefundDetailComponent implements OnInit {

  salesHeaderCode: string = '';
  header: RefundDetailResponse['header'] | undefined;
  lines: RefundLineState[] = [];
  priorRefunds: RefundRecord[] = [];

  readonly reasons = REFUND_REASONS;
  readonly reasonLabel = refundReasonLabel;

  defaultReason: RefundReason = 'KEDALUWARSA';
  notes: string = '';
  loading: boolean = false;
  submitting: boolean = false;
  feedback: { type: 'success' | 'warning' | 'error'; text: string } | undefined;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private rest: RestService,
    private matDialog: MatDialog,
    private datePipe: DatePipe,
    private qzTray: QzTrayService
  ) {}

  ngOnInit(): void {
    this.route.params.subscribe(params => {
      this.salesHeaderCode = params['id'];
      if (this.salesHeaderCode) {
        this.loadDetail();
      }
    });
  }

  loadDetail() {
    this.loading = true;
    this.feedback = undefined;
    this.rest.getRefundSalesDetail(this.salesHeaderCode).subscribe(event => {
      if (event.type === HttpEventType.Response) {
        this.loading = false;
        if (event.ok && event.body) {
          const out: RefundDetailResponse = Object(event.body)['output_schema'];
          if (!out || !out.header) {
            this.feedback = { type: 'error', text: 'Transaksi tidak ditemukan.' };
            return;
          }
          this.header = out.header;
          this.priorRefunds = out.refunds || [];
          const defaultRestock = defaultRestockForReason(this.defaultReason);
          this.lines = (out.items || []).map(item => ({
            item,
            selected: false,
            qtyRefund: item.remainingQty > 0 ? Math.min(1, item.remainingQty) : 0,
            reason: this.defaultReason,
            restock: defaultRestock
          }));
        }
      }
    }, err => {
      this.loading = false;
      this.feedback = { type: 'error', text: 'Gagal memuat detail transaksi: ' + (err?.message || 'Cek koneksi') };
    });
  }

  get selectableLines(): RefundLineState[] {
    return this.lines.filter(l => l.item.remainingQty > 0);
  }

  get selectedLines(): RefundLineState[] {
    return this.lines.filter(l => l.selected && l.item.remainingQty > 0 && l.qtyRefund > 0);
  }

  get allSelected(): boolean {
    const avail = this.selectableLines;
    return avail.length > 0 && avail.every(l => l.selected);
  }

  toggleSelectAll(checked: boolean) {
    for (const line of this.selectableLines) {
      line.selected = checked;
      if (checked && line.qtyRefund <= 0) {
        line.qtyRefund = Math.min(1, line.item.remainingQty);
      }
    }
  }

  toggleLine(line: RefundLineState, checked: boolean) {
    if (line.item.remainingQty <= 0) {
      return;
    }
    line.selected = checked;
    if (checked && line.qtyRefund <= 0) {
      line.qtyRefund = Math.min(1, line.item.remainingQty);
    }
  }

  onDefaultReasonChange(reason: RefundReason) {
    this.defaultReason = reason;
    const autoRestock = defaultRestockForReason(reason);
    for (const line of this.selectableLines) {
      line.reason = reason;
      line.restock = autoRestock;
    }
  }

  onLineReasonChange(line: RefundLineState, reason: RefundReason) {
    line.reason = reason;
    line.restock = defaultRestockForReason(reason);
  }

  stepQty(line: RefundLineState, delta: number) {
    if (line.item.remainingQty <= 0) {
      return;
    }
    const next = Math.max(1, Math.min(line.item.remainingQty, (Number(line.qtyRefund) || 0) + delta));
    line.qtyRefund = next;
    line.selected = true;
  }

  commitQty(line: RefundLineState, input: HTMLInputElement) {
    const raw = (input.value || '').trim();
    const parsed = Number(raw);
    if (!raw || Number.isNaN(parsed) || parsed <= 0) {
      line.qtyRefund = Math.min(1, line.item.remainingQty);
      input.value = String(line.qtyRefund);
      return;
    }
    const clamped = Math.min(line.item.remainingQty, parsed);
    line.qtyRefund = clamped;
    input.value = String(clamped);
    line.selected = true;
  }

  onQtyEnter(event: Event, line: RefundLineState, input: HTMLInputElement) {
    if (event instanceof KeyboardEvent && event.isComposing) {
      return;
    }
    event.preventDefault();
    this.commitQty(line, input);
    input.blur();
  }

  lineRefundAmount(line: RefundLineState): number {
    if (!line.selected || line.qtyRefund <= 0) {
      return 0;
    }
    const it = line.item;
    if (line.qtyRefund === it.soldQty && it.refundedQty === 0) {
      return Number(it.lineTotal || 0);
    }
    if (it.soldQty > 0) {
      return Math.round((Number(it.lineTotal || 0) * line.qtyRefund) / it.soldQty);
    }
    return Math.round(Number(it.productSellPrice || 0) * line.qtyRefund);
  }

  get totalRefundAmount(): number {
    return this.selectedLines.reduce((sum, l) => sum + this.lineRefundAmount(l), 0);
  }

  get restockCount(): number {
    return this.selectedLines.filter(l => l.restock).length;
  }

  get nonRestockCount(): number {
    return this.selectedLines.filter(l => !l.restock).length;
  }

  confirmSubmit() {
    const chosen = this.selectedLines;
    if (chosen.length === 0 || this.submitting) {
      return;
    }
    const totalFmt = 'Rp ' + this.totalRefundAmount.toLocaleString('id-ID');
    const summaryLines = [
      `Proses refund untuk ${chosen.length} barang pada bon ${this.salesHeaderCode}?`,
      `Total uang kembali: ${totalFmt}`,
      this.restockCount > 0 ? `• ${this.restockCount} item dikembalikan ke stok jual` : '',
      this.nonRestockCount > 0 ? `• ${this.nonRestockCount} item TIDAK dikembalikan ke stok (rusak/expired)` : ''
    ].filter(Boolean).join('\n');

    const dialog = this.matDialog.open(DialogComponent, {
      width: '440px',
      maxWidth: '95vw',
      data: {
        question: summaryLines,
        yesStr: 'Ya, Proses Refund',
        noStr: 'Batal'
      }
    });

    dialog.afterClosed().subscribe(confirmed => {
      if (confirmed) {
        this.submitRefund();
      }
    });
  }

  private submitRefund() {
    const chosen = this.selectedLines;
    const payload: RefundCreatePayload = {
      salesHeaderCode: this.salesHeaderCode,
      reason: this.defaultReason,
      notes: (this.notes || '').trim(),
      items: chosen.map(l => ({
        salesDetailCode: l.item.salesDetailCode,
        qtyRefund: l.qtyRefund,
        reason: l.reason,
        restock: l.restock
      }))
    };

    this.submitting = true;
    this.feedback = undefined;
    this.rest.postCreateRefund(JSON.stringify(payload)).subscribe(event => {
      if (event.type === HttpEventType.Response) {
        this.submitting = false;
        const body = event.body ? Object(event.body) : null;
        if (event.ok && body && body['output_schema'] && typeof body['output_schema'] === 'object') {
          const created: RefundRecord = body['output_schema'];
          this.notes = '';
          this.loadDetail();
          this.feedback = {
            type: 'success',
            text: `Refund ${created.refundCode} berhasil disimpan (Total Rp ${Number(created.totalRefund).toLocaleString('id-ID')}).`
          };
          this.offerPrintSlip(created);
        } else {
          const msg = (body && typeof body['output_schema'] === 'string')
            ? body['output_schema']
            : 'Gagal memproses refund.';
          this.feedback = { type: 'error', text: msg };
        }
      }
    }, err => {
      this.submitting = false;
      const errBody = err?.error;
      const msg = (errBody && typeof errBody['output_schema'] === 'string')
        ? errBody['output_schema']
        : (err?.message || 'Gagal memproses refund.');
      this.feedback = { type: 'error', text: msg };
    });
  }

  private offerPrintSlip(record: RefundRecord) {
    const dialog = this.matDialog.open(DialogComponent, {
      width: '420px',
      maxWidth: '95vw',
      data: {
        question: `Refund ${record.refundCode} berhasil!\nTotal uang kembali: Rp ${Number(record.totalRefund).toLocaleString('id-ID')}\n\nCetak bukti refund sekarang?`,
        yesStr: 'Cetak Bukti',
        noStr: 'Tutup'
      }
    });
    dialog.afterClosed().subscribe(shouldPrint => {
      if (shouldPrint) {
        this.printRefundSlip(record);
      }
    });
  }

  async printRefundSlip(record: RefundRecord) {
    const receipt: RefundReceipt = {
      refundCode: record.refundCode,
      salesHeaderCode: record.salesHeaderCode,
      customerName: record.customerName,
      refundDate: this.datePipe.transform(record.refundDate, 'dd MMM yyyy HH:mm:ss') || '',
      processedBy: record.processedBy || '-',
      notes: record.notes,
      totalRefund: record.totalRefund,
      items: (record.items || []).map(it => ({
        name: `${it.brandName || ''} ${it.productDesc || ''}`.trim(),
        qty: Number(it.qtyRefund),
        unit: it.unitAmount || '',
        subtotal: Number(it.refundSubtotal),
        reason: refundReasonLabel(it.reason),
        restock: !!it.restock
      }))
    };
    try {
      const printerName = await this.qzTray.resolvePrinter();
      await this.qzTray.printRefundReceipt(printerName, receipt);
      this.feedback = { type: 'success', text: 'Bukti refund ' + record.refundCode + ' berhasil dicetak.' };
    } catch (err: any) {
      this.feedback = { type: 'warning', text: 'Refund tersimpan, tetapi cetak gagal: ' + (err?.message || err) };
    }
  }

  goBack() {
    this.router.navigate(['refund']);
  }
}
