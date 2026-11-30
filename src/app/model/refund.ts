export type RefundReason = 'KEDALUWARSA' | 'RUSAK' | 'SALAH_BELI' | 'LAINNYA';

export interface RefundReasonOption {
  value: RefundReason;
  label: string;
  defaultRestock: boolean;
}

export const REFUND_REASONS: RefundReasonOption[] = [
  { value: 'KEDALUWARSA', label: 'Kedaluwarsa (Expired)', defaultRestock: false },
  { value: 'RUSAK', label: 'Barang Rusak / Cacat', defaultRestock: false },
  { value: 'SALAH_BELI', label: 'Salah Beli (Barang Baik)', defaultRestock: true },
  { value: 'LAINNYA', label: 'Lainnya', defaultRestock: false },
];

export function refundReasonLabel(code?: string): string {
  const found = REFUND_REASONS.find(r => r.value === code);
  return found ? found.label : (code || '-');
}

export function defaultRestockForReason(reason: RefundReason): boolean {
  const found = REFUND_REASONS.find(r => r.value === reason);
  return found ? found.defaultRestock : false;
}

export interface RefundSalesSummary {
  salesHeaderCode: string;
  customerName: string;
  orderDate: string;
  grandTotal: number;
  refundedTotal: number;
  refundCount: number;
  refundStatus: 'NONE' | 'PARTIAL' | 'FULL';
}

export interface RefundableItem {
  salesDetailCode: number;
  productCode: string;
  productBrandCode: string;
  brandName: string;
  productDesc: string;
  unitAmountCode: string;
  unitAmount: string;
  productSellPrice: number;
  discount: number;
  lineTotal: number;
  unitNetPrice: number;
  soldQty: number;
  refundedQty: number;
  remainingQty: number;
}

export interface RefundRecordItem {
  salesDetailCode: number;
  productCode: string;
  brandName: string;
  productDesc: string;
  unitAmountCode: string;
  unitAmount: string;
  productSellPrice: number;
  qtyRefund: number;
  refundSubtotal: number;
  reason: RefundReason;
  restock: boolean;
}

export interface RefundRecord {
  refundCode: string;
  salesHeaderCode: string;
  customerName: string;
  refundDate: string;
  totalRefund: number;
  reason: RefundReason;
  notes: string;
  processedBy: string;
  items: RefundRecordItem[];
}

export interface RefundDetailResponse {
  header: {
    salesHeaderCode: string;
    customerName: string;
    orderDate: string;
    grandTotal: number;
    refundedTotal: number;
    refundStatus: 'NONE' | 'PARTIAL' | 'FULL';
  };
  items: RefundableItem[];
  refunds: RefundRecord[];
}

export interface RefundCreatePayload {
  salesHeaderCode: string;
  reason: RefundReason;
  notes: string;
  items: Array<{
    salesDetailCode: number;
    qtyRefund: number;
    reason: RefundReason;
    restock: boolean;
  }>;
}
