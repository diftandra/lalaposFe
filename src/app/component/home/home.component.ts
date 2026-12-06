import { HttpEventType } from '@angular/common/http';
import { Component, HostListener, OnInit, ViewChild } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { Router } from '@angular/router';
import { DialogComponent } from 'src/app/component/dialog/dialog.component';
import {
  Alert,
  DailySalesPoint,
  DashboardKpis,
  DashboardSummary,
  PaymentBreakdownItem,
  PeakHourItem,
  RecentOrderItem,
  TopProductItem
} from 'src/app/model/dashboard';
import { AuthService } from 'src/app/service/auth.service';
import { HELD_ORDERS_KEY, HeldOrder, HeldOrdersService } from 'src/app/service/held-orders.service';
import { RestService } from 'src/app/service/rest/rest.service';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit {
  sysDate = new Date();
  displayedColumns: string[] = ['product_code', 'brand_name', 'product_desc', 'packing', 'stock', 'actn'];
  dataTabel: Alert[] = [];
  dataSource = new MatTableDataSource<Alert>(this.dataTabel);

  readonly periodOptions: number[] = [7, 14, 30];
  selectedDays: number = 7;
  topMode: 'revenue' | 'qty' = 'revenue';

  loadingSummary: boolean = false;
  summary: DashboardSummary | undefined;
  kpis: DashboardKpis | undefined;
  dailyTrend: DailySalesPoint[] = [];
  hoveredDay: DailySalesPoint | undefined;
  topByRevenue: TopProductItem[] = [];
  topByQty: TopProductItem[] = [];
  paymentBreakdown: PaymentBreakdownItem[] = [];
  peakHours: PeakHourItem[] = [];
  recentOrders: RecentOrderItem[] = [];
  heldOrders: HeldOrder[] = [];
  showHeldOrders: boolean = true;

  // Role-based quick actions derived from menu permissions
  canInputOrder: boolean = false;
  canInputStock: boolean = false;
  canViewOrders: boolean = false;
  canViewReport: boolean = false;

  @ViewChild(MatSort) sort: MatSort | any;
  @ViewChild(MatPaginator) paginator: MatPaginator | any;

  constructor(
    private rest: RestService,
    private router: Router,
    private authS: AuthService,
    private heldOrdersService: HeldOrdersService,
    private matDialog: MatDialog
  ) {}

  ngOnInit(): void {
    const menus = this.authS.getMenu() || [];
    this.canInputOrder = menus.includes('MN005');
    this.canInputStock = menus.includes('MN002');
    this.canViewOrders = menus.includes('MN006');
    this.canViewReport = menus.includes('MN008');

    this.refreshHeldOrders();
    this.loadSummary(this.selectedDays);
    this.getProductAlert();
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent) {
    if (!event.key || event.key === HELD_ORDERS_KEY) {
      this.refreshHeldOrders();
    }
  }

  refreshHeldOrders() {
    this.heldOrders = this.heldOrdersService.load();
  }

  get totalHeldAmount(): number {
    return this.heldOrders.reduce((sum, h) => sum + Number(h.grandTotal || 0), 0);
  }

  get totalHeldItems(): number {
    return this.heldOrders.reduce((sum, h) => sum + (h.items?.length || 0), 0);
  }

  heldPreviewText(held: HeldOrder): string {
    const items = held.items || [];
    if (!items.length) {
      return '';
    }
    const shown = items.slice(0, 2).map(it => {
      const name = ((it.merkName || '') + ' ' + (it.product_desc || '')).trim();
      return `${name} x${it.product_amount}`;
    });
    const more = items.length > 2 ? ` (+${items.length - 2} lainnya)` : '';
    return shown.join(', ') + more;
  }

  resumeHeldOrder(held: HeldOrder) {
    this.heldOrdersService.setPendingResumeId(held.id);
    this.router.navigate(['order/input-order']);
  }

  removeHeldOrder(held: HeldOrder) {
    const dialog = this.matDialog.open(DialogComponent, {
      width: '360px',
      data: {
        question: `Hapus order tertahan atas nama "${held.customerName || 'Umum'}" (${held.items?.length || 0} item)?`,
        yesStr: 'Hapus',
        noStr: 'Batal'
      }
    });
    dialog.afterClosed().subscribe(res => {
      if (res?.data === 'YES') {
        this.heldOrders = this.heldOrdersService.remove(held.id);
      }
    });
  }

  selectPeriod(days: number) {
    if (this.selectedDays === days && this.summary) {
      return;
    }
    this.selectedDays = days;
    this.loadSummary(days);
  }

  loadSummary(days: number) {
    this.loadingSummary = true;
    this.rest.getDashboardSummary(days).subscribe(event => {
      if (event.type === HttpEventType.Response) {
        this.loadingSummary = false;
        if (event.ok && event.body) {
          const out: DashboardSummary = Object(event.body)['output_schema'];
          if (!out) {
            return;
          }
          this.summary = out;
          this.kpis = out.kpis;
          this.dailyTrend = out.dailyTrend || [];
          this.topByRevenue = out.topProductsByRevenue || [];
          this.topByQty = out.topProductsByQty || [];
          this.paymentBreakdown = out.paymentBreakdown || [];
          this.peakHours = out.peakHours || [];
          this.recentOrders = out.recentOrders || [];
          this.hoveredDay = this.pickDefaultHighlightedDay(this.dailyTrend);
        }
      }
    }, () => {
      this.loadingSummary = false;
    });
  }

  getProductAlert() {
    this.rest.getDashboardProductAlert().subscribe(event => {
      if (event.type === HttpEventType.Response && event.body && event.ok) {
        this.dataTabel = Object(event.body)['output_schema'] || [];
        this.dataSource = new MatTableDataSource(this.dataTabel);
        this.dataSource.paginator = this.paginator;
        this.dataSource.sort = this.sort;
      }
    });
  }

  // --- Chart helpers (pure inline SVG, 0 dependencies) ---

  get maxDailyValue(): number {
    let max = 0;
    for (const d of this.dailyTrend) {
      const v = Math.max(Number(d.grossSales || 0), Number(d.netSales || 0));
      if (v > max) {
        max = v;
      }
    }
    return max > 0 ? max : 100000;
  }

  barHeightPx(value: number, maxPx: number = 160): number {
    if (!value || value <= 0) {
      return 3;
    }
    return Math.max(8, Math.round((value / this.maxDailyValue) * maxPx));
  }

  showXLabel(index: number): boolean {
    const n = this.dailyTrend.length;
    if (n <= 7) {
      return true;
    }
    if (n <= 14) {
      return index % 2 === 0 || index === n - 1;
    }
    return index % 5 === 0 || index === n - 1;
  }

  formatCompactRp(value: number): string {
    const abs = Math.abs(value || 0);
    if (abs >= 1_000_000_000) {
      return 'Rp ' + (value / 1_000_000_000).toFixed(1).replace('.', ',') + 'M';
    }
    if (abs >= 1_000_000) {
      return 'Rp ' + (value / 1_000_000).toFixed(1).replace('.', ',') + 'jt';
    }
    if (abs >= 1_000) {
      return 'Rp ' + Math.round(value / 1_000) + 'rb';
    }
    return 'Rp ' + Math.round(value);
  }

  // --- Top Products helpers ---

  get activeTopProducts(): TopProductItem[] {
    return this.topMode === 'revenue' ? this.topByRevenue : this.topByQty;
  }

  topProductBarPct(item: TopProductItem): number {
    const list = this.activeTopProducts;
    if (!list.length) {
      return 0;
    }
    const maxVal = Math.max(
      ...list.map(p => this.topMode === 'revenue' ? Number(p.revenue || 0) : Number(p.totalQty || 0))
    );
    if (maxVal <= 0) {
      return 0;
    }
    const val = this.topMode === 'revenue' ? Number(item.revenue || 0) : Number(item.totalQty || 0);
    return Math.max(6, Math.round((val / maxVal) * 100));
  }

  // --- Peak Hours helpers ---

  get maxHourlyOrders(): number {
    let max = 0;
    for (const h of this.peakHours) {
      if (h.orderCount > max) {
        max = h.orderCount;
      }
    }
    return max;
  }

  get busiestHour(): PeakHourItem | undefined {
    let best: PeakHourItem | undefined;
    for (const h of this.peakHours) {
      if (h.orderCount > 0 && (!best || h.orderCount > best.orderCount)) {
        best = h;
      }
    }
    return best;
  }

  hourBarHeightPx(count: number, maxPx: number = 96): number {
    if (!count || this.maxHourlyOrders <= 0) {
      return 3;
    }
    return Math.max(8, Math.round((count / this.maxHourlyOrders) * maxPx));
  }

  paymentColorClass(method: string): string {
    switch ((method || '').toUpperCase()) {
      case 'QRIS':
        return 'bg-info';
      case 'TRANSFER':
        return 'bg-secondary';
      default:
        return 'bg-primary';
    }
  }

  // --- Navigation & Quick Actions ---

  goTo(path: string) {
    this.router.navigate([path]);
  }

  openOrder(salesHeaderCode: string) {
    this.router.navigate(['order/review-order', salesHeaderCode]);
  }

  restockProduct(productCode: string) {
    if (this.canInputStock) {
      this.router.navigate(['/stock', productCode]);
    }
  }

  scrollToLowStock() {
    const el = document.getElementById('low-stock-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private pickDefaultHighlightedDay(days: DailySalesPoint[]): DailySalesPoint | undefined {
    if (!days.length) {
      return undefined;
    }
    // Prefer today if it has sales; otherwise highlight the most recent day with sales (or today).
    const today = days[days.length - 1];
    if (today.orderCount > 0) {
      return today;
    }
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].orderCount > 0) {
        return days[i];
      }
    }
    return today;
  }
}
