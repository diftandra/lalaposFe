export type tabelDashboard = {
  sales_header_code: string;
  order_date: string | Date;
  customer_name: string;
  total: number;
};

export type Alert = {
  packing: string;
  stock: number;
  brand_name: string;
  product_desc: string;
  product_code: string;
};

export interface DashboardKpis {
  periodDays: number;
  todayOrders: number;
  todaySales: number;
  todayRefunds: number;
  todayNetSales: number;
  todayAvgBasket: number;
  yesterdayOrders: number;
  yesterdaySales: number;
  todayVsYesterdayPct: number | null;
  periodOrders: number;
  periodSales: number;
  periodRefunds: number;
  periodNetSales: number;
  periodAvgBasket: number;
  prevPeriodSales: number;
  periodGrowthPct: number | null;
  monthOrders: number;
  monthSales: number;
  lowStockCount: number;
  canViewProfit: boolean;
  periodCogs: number | null;
  periodGrossProfit: number | null;
  periodMarginPct: number | null;
}

export interface DailySalesPoint {
  date: string;
  label: string;
  grossSales: number;
  refundTotal: number;
  netSales: number;
  orderCount: number;
}

export interface TopProductItem {
  productCode: string;
  brandName: string;
  productDesc: string;
  unitAmount: string;
  totalQty: number;
  revenue: number;
  orderCount: number;
}

export interface PaymentBreakdownItem {
  method: string;
  orderCount: number;
  totalAmount: number;
  sharePct: number;
}

export interface PeakHourItem {
  hour: number;
  label: string;
  orderCount: number;
  totalSales: number;
}

export interface RecentOrderItem {
  salesHeaderCode: string;
  customerName: string;
  orderDate: string;
  grandTotal: number;
  paymentMethod: string;
}

export interface DashboardSummary {
  kpis: DashboardKpis;
  dailyTrend: DailySalesPoint[];
  topProductsByRevenue: TopProductItem[];
  topProductsByQty: TopProductItem[];
  paymentBreakdown: PaymentBreakdownItem[];
  peakHours: PeakHourItem[];
  recentOrders: RecentOrderItem[];
}
