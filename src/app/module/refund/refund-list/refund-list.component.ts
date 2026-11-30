import { DatePipe } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { Router } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { REFUND_REASONS, RefundRecord, RefundSalesSummary, refundReasonLabel } from 'src/app/model/refund';
import { RestService } from 'src/app/service/rest/rest.service';
import { QzTrayService, RefundReceipt } from 'src/app/services/qz-tray.service';

@Component({
  selector: 'app-refund-list',
  templateUrl: './refund-list.component.html',
  styleUrls: ['./refund-list.component.css']
})
export class RefundListComponent implements OnInit, OnDestroy {

  activeTab: 'sales' | 'history' = 'sales';
  readonly reasons = REFUND_REASONS;
  readonly reasonLabel = refundReasonLabel;

  // Tab 1: Sales list
  salesDisplayedColumns = ['salesHeaderCode', 'customerName', 'orderDate', 'grandTotal', 'refundedTotal', 'refundStatus', 'actn'];
  salesData: RefundSalesSummary[] = [];
  salesTotal: number = 0;
  salesPageIndex: number = 0;
  salesPageSize: number = 10;
  salesSortDir: string = 'desc';
  salesSortCol: string = 'order_date';
  loadingSales: boolean = false;

  salesFilterForm = new FormGroup({
    search: new FormControl(''),
    startDate: new FormControl(''),
    endDate: new FormControl('')
  });

  // Tab 2: Refund history
  historyData: RefundRecord[] = [];
  historyTotal: number = 0;
  historyPageIndex: number = 0;
  historyPageSize: number = 10;
  loadingHistory: boolean = false;

  historyFilterForm = new FormGroup({
    search: new FormControl(''),
    reason: new FormControl(''),
    startDate: new FormControl(''),
    endDate: new FormControl('')
  });

  printNotice: { type: 'success' | 'error'; text: string } | undefined;

  private salesSearch$ = new Subject<string>();
  private historySearch$ = new Subject<string>();
  private subs: Subscription[] = [];

  private readonly sortMap: Record<string, string> = {
    salesHeaderCode: 'sales_header_code',
    customerName: 'customer_name',
    orderDate: 'order_date',
    grandTotal: 'grand_total'
  };

  constructor(
    private rest: RestService,
    private router: Router,
    private datePipe: DatePipe,
    private qzTray: QzTrayService
  ) {}

  ngOnInit(): void {
    this.subs.push(
      this.salesSearch$.pipe(debounceTime(450), distinctUntilChanged()).subscribe(() => {
        this.salesPageIndex = 0;
        this.loadSales();
      }),
      this.historySearch$.pipe(debounceTime(450), distinctUntilChanged()).subscribe(() => {
        this.historyPageIndex = 0;
        this.loadHistory();
      })
    );
    this.loadSales();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  switchTab(tab: 'sales' | 'history') {
    this.activeTab = tab;
    this.printNotice = undefined;
    if (tab === 'sales') {
      this.loadSales();
    } else {
      this.loadHistory();
    }
  }

  onSalesSearchInput() {
    this.salesSearch$.next(this.salesFilterForm.get('search')?.value || '');
  }

  onSalesFilterChange() {
    this.salesPageIndex = 0;
    this.loadSales();
  }

  resetSalesFilter() {
    this.salesFilterForm.reset({ search: '', startDate: '', endDate: '' });
    this.salesPageIndex = 0;
    this.loadSales();
  }

  onSalesPage(event: PageEvent) {
    this.salesPageIndex = event.pageIndex;
    this.salesPageSize = event.pageSize;
    this.loadSales();
  }

  onSalesSort(event: Sort) {
    this.salesSortDir = event.direction || 'desc';
    this.salesSortCol = this.sortMap[event.active] || 'order_date';
    this.salesPageIndex = 0;
    this.loadSales();
  }

  loadSales() {
    this.loadingSales = true;
    const { search, startDate, endDate } = this.salesFilterForm.value;
    this.rest.getRefundSales(
      search || '',
      startDate || '',
      endDate || '',
      this.salesPageIndex,
      this.salesPageSize,
      this.salesSortDir,
      this.salesSortCol
    ).subscribe(event => {
      if (event.type === HttpEventType.Response) {
        this.loadingSales = false;
        if (event.ok && event.body) {
          const data = Object(event.body)['data'];
          this.salesData = data?.content || [];
          this.salesTotal = data?.totalElements || 0;
        }
      }
    }, () => {
      this.loadingSales = false;
    });
  }

  openRefundDetail(salesHeaderCode: string) {
    this.router.navigate(['refund/detail', salesHeaderCode]);
  }

  onHistorySearchInput() {
    this.historySearch$.next(this.historyFilterForm.get('search')?.value || '');
  }

  onHistoryFilterChange() {
    this.historyPageIndex = 0;
    this.loadHistory();
  }

  resetHistoryFilter() {
    this.historyFilterForm.reset({ search: '', reason: '', startDate: '', endDate: '' });
    this.historyPageIndex = 0;
    this.loadHistory();
  }

  onHistoryPage(event: PageEvent) {
    this.historyPageIndex = event.pageIndex;
    this.historyPageSize = event.pageSize;
    this.loadHistory();
  }

  loadHistory() {
    this.loadingHistory = true;
    const { search, reason, startDate, endDate } = this.historyFilterForm.value;
    this.rest.getRefundHistory(
      search || '',
      reason || '',
      startDate || '',
      endDate || '',
      this.historyPageIndex,
      this.historyPageSize
    ).subscribe(event => {
      if (event.type === HttpEventType.Response) {
        this.loadingHistory = false;
        if (event.ok && event.body) {
          const data = Object(event.body)['data'];
          this.historyData = data?.content || [];
          this.historyTotal = data?.totalElements || 0;
        }
      }
    }, () => {
      this.loadingHistory = false;
    });
  }

  async printRefundSlip(record: RefundRecord) {
    this.printNotice = undefined;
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
      this.printNotice = { type: 'success', text: 'Bukti refund ' + record.refundCode + ' berhasil dicetak.' };
    } catch (err: any) {
      this.printNotice = { type: 'error', text: 'Gagal cetak bukti refund: ' + (err?.message || err) };
    }
  }
}
