import { AfterViewInit, Component, ElementRef, Inject, OnInit, QueryList, ViewChildren } from '@angular/core';
import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

export type PaymentMethod = 'TUNAI' | 'QRIS' | 'TRANSFER';

export interface PaymentLine {
  paymentMethod: PaymentMethod;
  amount: number;
  notes?: string;
}

export interface PaymentDialogResult {
  pembayaran: number;
  kembalian: number;
  remainingAmount: number;
  paymentMethod: string;
  paymentStatus: 'LUNAS' | 'SEBAGIAN';
  allowPartial: boolean;
  paymentNotes?: string;
  payments: PaymentLine[];
}

@Component({
  selector: 'app-dialog-payment',
  templateUrl: './dialog-payment.component.html',
  styleUrls: ['./dialog-payment.component.css']
})
export class DialogPaymentComponent implements OnInit, AfterViewInit {

  readonly methods: Array<{ value: PaymentMethod; label: string }> = [
    { value: 'TUNAI', label: 'Tunai' },
    { value: 'QRIS', label: 'QRIS' },
    { value: 'TRANSFER', label: 'Transfer' }
  ];

  readonly total: number;
  readonly originalTotal: number | null;
  readonly alreadyPaid: number;
  readonly isSettlement: boolean;
  readonly allowPartialOption: boolean;
  readonly title: string;

  private readonly quickAmountsCache = new Map<number, number[]>();

  @ViewChildren('amountInput') amountInputs!: QueryList<ElementRef<HTMLInputElement>>;

  formGroup = new FormGroup({
    payments: new FormArray([]),
    allowPartial: new FormControl(false),
    paymentNotes: new FormControl('')
  });

  constructor(
    private dialog: MatDialogRef<DialogPaymentComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any
  ) {
    this.total = Math.max(0, Number(data?.total || 0));
    this.isSettlement = data?.mode === 'settlement';
    this.originalTotal = data?.originalTotal != null ? Number(data.originalTotal) : null;
    this.alreadyPaid = Number(data?.alreadyPaid || 0);
    this.allowPartialOption = data?.allowPartialOption !== false;
    this.title = data?.title || (this.isSettlement ? 'Bayar Sisa Tagihan' : 'Pembayaran');

    const initialMethod: PaymentMethod = this.normalizeMethod(data?.paymentMethod);
    const initialAmount = initialMethod !== 'TUNAI' ? this.total : null;
    this.addPaymentRow(initialMethod, initialAmount, false);
  }

  ngOnInit(): void {}

  ngAfterViewInit(): void {
    setTimeout(() => this.focusInput(0));
  }

  get paymentsArray(): FormArray {
    return this.formGroup.get('payments') as FormArray;
  }

  get paymentGroups(): FormGroup[] {
    return this.paymentsArray.controls as FormGroup[];
  }

  get allowPartial(): boolean {
    return !!this.formGroup.get('allowPartial')?.value;
  }

  get totalPaid(): number {
    return this.paymentGroups.reduce((sum, g) => {
      const val = Number(g.get('amount')?.value);
      return sum + (!Number.isNaN(val) && val > 0 ? val : 0);
    }, 0);
  }

  get remainingToPay(): number {
    return Math.max(0, this.total - this.totalPaid);
  }

  get changeAmount(): number {
    return Math.max(0, this.totalPaid - this.total);
  }

  get isPartialPayment(): boolean {
    return this.allowPartial && this.totalPaid > 0 && this.totalPaid < this.total;
  }

  get hasAnyInvalidRow(): boolean {
    return this.paymentGroups.some(g => {
      const val = Number(g.get('amount')?.value);
      return Number.isNaN(val) || val <= 0;
    });
  }

  get canSubmit(): boolean {
    if (this.paymentGroups.length === 0 || this.hasAnyInvalidRow) {
      return false;
    }
    if (this.total <= 0) {
      return true;
    }
    if (this.allowPartial) {
      return this.totalPaid > 0;
    }
    return this.totalPaid >= this.total;
  }

  get submitLabel(): string {
    if (this.isSettlement) {
      return this.isPartialPayment ? 'Simpan Cicilan' : 'Lunasi Sekarang';
    }
    return this.isPartialPayment ? 'Simpan Sebagian & Cetak' : 'Bayar & Cetak';
  }

  methodOf(index: number): PaymentMethod {
    return (this.paymentGroups[index]?.get('paymentMethod')?.value || 'TUNAI') as PaymentMethod;
  }

  setMethod(index: number, method: PaymentMethod): void {
    const group = this.paymentGroups[index];
    if (!group) {
      return;
    }
    group.get('paymentMethod')?.setValue(method);
    const currentVal = Number(group.get('amount')?.value || 0);
    if (method !== 'TUNAI' && currentVal <= 0) {
      const rem = this.remainingForRow(index);
      if (rem > 0) {
        group.get('amount')?.setValue(rem);
      }
    }
    setTimeout(() => this.focusInput(index));
  }

  /** Remaining balance needed from row `index` assuming other rows stay as-is. */
  remainingForRow(index: number): number {
    let otherSum = 0;
    this.paymentGroups.forEach((g, idx) => {
      if (idx !== index) {
        const val = Number(g.get('amount')?.value);
        if (!Number.isNaN(val) && val > 0) {
          otherSum += val;
        }
      }
    });
    return Math.max(0, this.total - otherSum);
  }

  quickAmountsForRow(index: number): number[] {
    const target = this.remainingForRow(index);
    const key = target > 0 ? target : this.total;
    let cached = this.quickAmountsCache.get(key);
    if (!cached) {
      cached = this.buildQuickAmounts(key);
      this.quickAmountsCache.set(key, cached);
    }
    return cached;
  }

  selectRowAmount(index: number, amount: number): void {
    const group = this.paymentGroups[index];
    if (!group) {
      return;
    }
    group.get('amount')?.setValue(amount);
    this.focusInput(index);
  }

  fillRowRemaining(index: number): void {
    const rem = this.remainingForRow(index);
    this.selectRowAmount(index, rem);
  }

  addPaymentRow(method?: PaymentMethod, initialAmount?: number | null, focusNew = true): void {
    if (this.paymentGroups.length >= 5) {
      return;
    }
    const chosenMethod = method || this.pickNextMethod();
    const defaultAmt = initialAmount !== undefined
      ? initialAmount
      : (this.remainingToPay > 0 ? this.remainingToPay : null);

    const group = new FormGroup({
      paymentMethod: new FormControl(chosenMethod, Validators.required),
      amount: new FormControl(defaultAmt, [Validators.required, Validators.min(1)])
    });
    this.paymentsArray.push(group);

    if (focusNew) {
      const newIdx = this.paymentGroups.length - 1;
      setTimeout(() => this.focusInput(newIdx));
    }
  }

  removePaymentRow(index: number): void {
    if (this.paymentGroups.length <= 1) {
      return;
    }
    this.paymentsArray.removeAt(index);
  }

  cetak(): void {
    if (!this.canSubmit) {
      return;
    }
    const notesRaw = (this.formGroup.get('paymentNotes')?.value || '').toString().trim();
    const payments: PaymentLine[] = this.paymentGroups.map(g => ({
      paymentMethod: this.normalizeMethod(g.get('paymentMethod')?.value),
      amount: Number(g.get('amount')?.value),
      ...(notesRaw ? { notes: notesRaw } : {})
    }));

    const distinctMethods = Array.from(new Set(payments.map(p => p.paymentMethod)));
    const totalPaid = this.totalPaid;
    const change = this.changeAmount;
    const remaining = this.remainingToPay;
    const status: 'LUNAS' | 'SEBAGIAN' = remaining > 0 ? 'SEBAGIAN' : 'LUNAS';

    const result: PaymentDialogResult = {
      pembayaran: totalPaid,
      kembalian: change,
      remainingAmount: remaining,
      paymentMethod: distinctMethods.join(' + '),
      paymentStatus: status,
      allowPartial: this.allowPartial,
      paymentNotes: notesRaw || undefined,
      payments
    };
    this.dialog.close(result);
  }

  onNoClick(): void {
    this.dialog.close();
  }

  private pickNextMethod(): PaymentMethod {
    const used = new Set(this.paymentGroups.map(g => this.normalizeMethod(g.get('paymentMethod')?.value)));
    for (const m of this.methods) {
      if (!used.has(m.value)) {
        return m.value;
      }
    }
    return 'TUNAI';
  }

  private focusInput(index: number): void {
    const list = this.amountInputs?.toArray();
    const el = list && list[index]?.nativeElement;
    if (el) {
      el.focus();
      el.select();
    }
  }

  private normalizeMethod(raw?: string): PaymentMethod {
    const upper = (raw || '').toUpperCase();
    if (upper === 'QRIS' || upper === 'TRANSFER') {
      return upper;
    }
    return 'TUNAI';
  }

  /** Builds up to 4 convenient cash bill presets strictly greater than target. */
  private buildQuickAmounts(target: number): number[] {
    if (target <= 0) {
      return [10000, 20000, 50000, 100000];
    }
    const candidates = new Set<number>();
    const steps = [5000, 10000, 20000, 50000, 100000];
    for (const step of steps) {
      const rounded = Math.ceil(target / step) * step;
      if (rounded > target) {
        candidates.add(rounded);
      }
    }
    for (const bill of [10000, 20000, 50000, 100000, 200000, 500000]) {
      if (bill > target) {
        candidates.add(bill);
      }
    }
    return Array.from(candidates).sort((a, b) => a - b).slice(0, 4);
  }
}
