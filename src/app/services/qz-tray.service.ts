import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import * as qz from 'qz-tray';
import { environment } from 'src/environments/environment';

export interface SalesReceiptItem {
  name: string;
  qty: number;
  unit: string;
  price: number;
  discount: number;
  total: number;
}

export interface SalesReceiptPayment {
  paymentMethod: string;
  amount: number;
}

export interface SalesReceipt {
  salesHeaderCode?: string;
  customerName: string;
  orderDate: string;
  items: SalesReceiptItem[];
  grandTotal: number;
  payment: number;
  change: number;
  paymentMethod?: string;
  paymentStatus?: string;
  remainingAmount?: number;
  payments?: SalesReceiptPayment[];
}

export interface RefundReceiptItem {
  name: string;
  qty: number;
  unit: string;
  subtotal: number;
  reason: string;
  restock: boolean;
}

export interface RefundReceipt {
  refundCode: string;
  salesHeaderCode: string;
  customerName: string;
  refundDate: string;
  processedBy: string;
  notes?: string;
  items: RefundReceiptItem[];
  totalRefund: number;
}

export type ReceiptPrintMode = 'graphic' | 'raw';

export const RECEIPT_FONT_FAMILY = `'Atkinson Hyperlegible', 'Verdana', 'Tahoma', 'DejaVu Sans', sans-serif`;
export const RECEIPT_PRINT_MODE_KEY = 'receiptPrintMode';
export const RECEIPT_TRAILING_LINES_KEY = 'receiptTrailingLines';
export const DEFAULT_TRAILING_LINES = 14;

@Injectable({
  providedIn: 'root'
})
export class QzTrayService {
  private connecting: Promise<void> | null = null;
  private fontLoadPromise: Promise<void> | null = null;

  constructor(private http: HttpClient) {
    // Signed requests: QZ Tray trusts the site and stops showing the "Untrusted website" prompt.
    // Public certificate is served from assets; the private key stays on the backend (/lala-pos/qz/sign).
    qz.security.setCertificatePromise((resolve: any, reject: any) => {
      this.http.get('assets/qz/digital-certificate.txt', { responseType: 'text' })
        .subscribe(cert => {
          // nginx falls back to index.html when the file is missing from the build
          if (cert.includes('-----BEGIN CERTIFICATE-----')) {
            resolve(cert);
          } else {
            console.error('QZ certificate not found in build (assets/qz/digital-certificate.txt)');
            reject('QZ certificate not found');
          }
        }, reject);
    });
    qz.security.setSignatureAlgorithm('SHA512');
    qz.security.setSignaturePromise((toSign: string) => (resolve: any, reject: any) => {
      const headers = new HttpHeaders({ 'Content-Type': 'text/plain' });
      this.http.post(environment.urlHost + '/lala-pos/qz/sign', toSign, { headers, responseType: 'text' })
        .subscribe(resolve, reject);
    });
  }

  /**
   * Connect to QZ Tray application (reuses the open connection)
   */
  async connect(): Promise<void> {
    if (qz.websocket.isActive()) {
      return;
    }
    if (!this.connecting) {
      this.connecting = qz.websocket.connect()
        .then(() => console.log('QZ Tray connected successfully'))
        .finally(() => this.connecting = null);
    }
    try {
      await this.connecting;
    } catch (error) {
      console.error('Failed to connect to QZ Tray:', error);
      throw new Error('QZ Tray tidak aktif. Pastikan aplikasi QZ Tray sudah berjalan.');
    }
  }

  /**
   * Disconnect from QZ Tray
   */
  async disconnect(): Promise<void> {
    if (!qz.websocket.isActive()) {
      return;
    }

    try {
      await qz.websocket.disconnect();
      console.log('QZ Tray disconnected');
    } catch (error) {
      console.error('Failed to disconnect from QZ Tray:', error);
    }
  }

  /**
   * Get list of available printers
   */
  async getPrinters(): Promise<string[]> {
    await this.connect();
    try {
      const printers = await qz.printers.find();
      console.log('Available printers:', printers);
      return printers;
    } catch (error) {
      console.error('Failed to get printers:', error);
      throw error;
    }
  }

  /**
   * Get default printer
   */
  async getDefaultPrinter(): Promise<string> {
    await this.connect();
    try {
      const printer = await qz.printers.getDefault();
      console.log('Default printer:', printer);
      return printer;
    } catch (error) {
      console.error('Failed to get default printer:', error);
      throw error;
    }
  }

  /**
   * Print raw data (ESC/POS commands or mixed raw + raster image objects)
   */
  async printRaw(printerName: string, data: any[]): Promise<void> {
    await this.connect();

    const config = qz.configs.create(printerName);

    try {
      await qz.print(config, data);
      console.log('Print job sent successfully');
    } catch (error) {
      console.error('Failed to print:', error);
      throw error;
    }
  }

  getReceiptPrintMode(): ReceiptPrintMode {
    const saved = localStorage.getItem(RECEIPT_PRINT_MODE_KEY);
    return saved === 'raw' ? 'raw' : 'graphic';
  }

  setReceiptPrintMode(mode: ReceiptPrintMode): void {
    localStorage.setItem(RECEIPT_PRINT_MODE_KEY, mode);
  }

  getTrailingLines(): number {
    const raw = parseInt(localStorage.getItem(RECEIPT_TRAILING_LINES_KEY) || '', 10);
    if (!Number.isFinite(raw) || raw < 4 || raw > 30) {
      return DEFAULT_TRAILING_LINES;
    }
    return raw;
  }

  setTrailingLines(lines: number): void {
    const clamped = Math.max(4, Math.min(30, Math.round(Number(lines) || DEFAULT_TRAILING_LINES)));
    localStorage.setItem(RECEIPT_TRAILING_LINES_KEY, String(clamped));
  }

  /** Ensures the bundled Atkinson Hyperlegible font is loaded before drawing onto canvas. */
  private ensureReceiptFontLoaded(): Promise<void> {
    if (!this.fontLoadPromise) {
      this.fontLoadPromise = (async () => {
        try {
          const fonts: any = (document as any).fonts;
          if (fonts && typeof fonts.load === 'function') {
            await Promise.race([
              Promise.all([
                fonts.load('400 22px "Atkinson Hyperlegible"'),
                fonts.load('700 22px "Atkinson Hyperlegible"'),
                fonts.load('700 38px "Atkinson Hyperlegible"')
              ]),
              new Promise(resolve => setTimeout(resolve, 1500))
            ]);
          }
        } catch {
          // Fallback to system sans-serif stack if document.fonts is unavailable
        }
      })();
    }
    return this.fontLoadPromise;
  }

  /** Wraps text into lines that fit within maxWidth on the given 2D canvas context. */
  private wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const clean = (text || '').trim();
    if (!clean) {
      return [''];
    }
    const words = clean.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
        }
        // Handle a single token longer than maxWidth
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) {
      lines.push(current);
    }
    return lines;
  }

  /** Converts anti-aliased canvas pixels into crisp 1-bit monochrome (black/white) for sharp thermal output. */
  private binarizeCanvas(ctx: CanvasRenderingContext2D, width: number, height: number, threshold: number = 155): void {
    const img = ctx.getImageData(0, 0, width, height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum < threshold ? 0 : 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  /**
   * Renders a sales receipt at native 80mm thermal resolution (576px @ 203 DPI)
   * using Atkinson Hyperlegible for clear distinction between 0, 6, 8, and 9.
   */
  async renderSalesReceiptDataUrl(receipt: SalesReceipt, includePreviewWhitespace: boolean = false): Promise<string> {
    await this.ensureReceiptFontLoaded();
    const W = 576;
    const M = 12;
    const CW = W - M * 2;
    const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID');

    type DrawOp =
      | { kind: 'center'; text: string; font: string; lineHeight: number }
      | { kind: 'left'; text: string; font: string; lineHeight: number }
      | { kind: 'pair'; left: string; right: string; font: string; lineHeight: number }
      | { kind: 'divider'; padY: number }
      | { kind: 'space'; px: number };

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = W;
    measureCanvas.height = 10;
    const mctx = measureCanvas.getContext('2d')!;

    const ops: DrawOp[] = [];
    const pushWrappedLeft = (text: string, font: string, lineHeight: number) => {
      mctx.font = font;
      for (const ln of this.wrapCanvasText(mctx, text, CW)) {
        ops.push({ kind: 'left', text: ln, font, lineHeight });
      }
    };

    const FONT_TITLE = `700 38px ${RECEIPT_FONT_FAMILY}`;
    const FONT_ADDR = `400 20px ${RECEIPT_FONT_FAMILY}`;
    const FONT_META = `400 22px ${RECEIPT_FONT_FAMILY}`;
    const FONT_META_BOLD = `700 22px ${RECEIPT_FONT_FAMILY}`;
    const FONT_ITEM_NAME = `700 23px ${RECEIPT_FONT_FAMILY}`;
    const FONT_ITEM_VAL = `400 23px ${RECEIPT_FONT_FAMILY}`;
    const FONT_SUB = `400 21px ${RECEIPT_FONT_FAMILY}`;
    const FONT_TOTAL = `700 28px ${RECEIPT_FONT_FAMILY}`;
    const FONT_SUMMARY = `700 23px ${RECEIPT_FONT_FAMILY}`;
    const FONT_FOOTER = `400 20px ${RECEIPT_FONT_FAMILY}`;

    ops.push({ kind: 'space', px: 8 });
    ops.push({ kind: 'center', text: 'TOKO LALA', font: FONT_TITLE, lineHeight: 46 });
    ops.push({ kind: 'center', text: 'Ruko Permata Pamoyanan Jl. RE Soemantadiredja', font: FONT_ADDR, lineHeight: 26 });
    ops.push({ kind: 'center', text: 'No. 19, Kel Pamoyanan Kec Bogor Selatan', font: FONT_ADDR, lineHeight: 26 });
    ops.push({ kind: 'center', text: '0815-8664-0019', font: FONT_ADDR, lineHeight: 26 });
    ops.push({ kind: 'space', px: 12 });

    pushWrappedLeft('Client: ' + (receipt.customerName || '-'), FONT_META_BOLD, 30);
    ops.push({ kind: 'left', text: receipt.orderDate || '', font: FONT_META, lineHeight: 28 });
    if (receipt.salesHeaderCode) {
      ops.push({ kind: 'left', text: receipt.salesHeaderCode, font: FONT_META_BOLD, lineHeight: 30 });
    }
    ops.push({ kind: 'divider', padY: 12 });

    receipt.items.forEach((item, idx) => {
      pushWrappedLeft(item.name || '-', FONT_ITEM_NAME, 30);
      ops.push({
        kind: 'pair',
        left: `${Number(item.qty)} ${item.unit || ''} x ${fmt(item.price)}`,
        right: fmt(item.total),
        font: FONT_ITEM_VAL,
        lineHeight: 30
      });
      if (Number(item.discount) > 0) {
        ops.push({
          kind: 'pair',
          left: 'Diskon',
          right: '(' + fmt(item.discount) + ')',
          font: FONT_SUB,
          lineHeight: 26
        });
      }
      if (idx < receipt.items.length - 1) {
        ops.push({ kind: 'space', px: 6 });
      }
    });

    ops.push({ kind: 'divider', padY: 14 });
    ops.push({ kind: 'pair', left: 'TOTAL', right: fmt(receipt.grandTotal), font: FONT_TOTAL, lineHeight: 38 });
    ops.push({ kind: 'space', px: 6 });

    if (receipt.payments && receipt.payments.length > 1) {
      ops.push({ kind: 'left', text: 'RINCIAN PEMBAYARAN', font: FONT_SUMMARY, lineHeight: 30 });
      receipt.payments.forEach(p => {
        ops.push({
          kind: 'pair',
          left: '  ' + (p.paymentMethod || 'TUNAI'),
          right: fmt(p.amount),
          font: FONT_ITEM_VAL,
          lineHeight: 28
        });
      });
      ops.push({ kind: 'space', px: 4 });
    } else {
      ops.push({
        kind: 'pair',
        left: 'METODE',
        right: receipt.paymentMethod || 'TUNAI',
        font: FONT_SUMMARY,
        lineHeight: 30
      });
    }
    ops.push({ kind: 'pair', left: 'TOTAL BAYAR', right: fmt(receipt.payment), font: FONT_SUMMARY, lineHeight: 32 });
    if (receipt.remainingAmount && Number(receipt.remainingAmount) > 0) {
      ops.push({ kind: 'pair', left: 'STATUS', right: receipt.paymentStatus || 'SEBAGIAN', font: FONT_SUMMARY, lineHeight: 30 });
      ops.push({ kind: 'pair', left: 'SISA BAYAR', right: fmt(receipt.remainingAmount), font: FONT_SUMMARY, lineHeight: 32 });
    } else {
      ops.push({ kind: 'pair', left: 'KEMBALIAN', right: fmt(receipt.change), font: FONT_SUMMARY, lineHeight: 32 });
    }

    ops.push({ kind: 'divider', padY: 14 });
    ops.push({ kind: 'center', text: 'TERIMA KASIH TELAH BERBELANJA', font: FONT_FOOTER, lineHeight: 26 });
    ops.push({ kind: 'center', text: 'KLAIM MAX 1x24 JAM', font: FONT_FOOTER, lineHeight: 26 });
    ops.push({ kind: 'center', text: 'HARAP PERIKSA KEMBALI BARANG ANDA', font: FONT_FOOTER, lineHeight: 26 });

    if (includePreviewWhitespace) {
      // Visual representation of the extra trailing whitespace reserved for handwritten notes
      const noteSpacePx = Math.max(48, (this.getTrailingLines() - 4) * 22);
      ops.push({ kind: 'space', px: noteSpacePx });
    } else {
      ops.push({ kind: 'space', px: 12 });
    }

    let totalHeight = 0;
    for (const op of ops) {
      if (op.kind === 'space') {
        totalHeight += op.px;
      } else if (op.kind === 'divider') {
        totalHeight += op.padY * 2 + 2;
      } else {
        totalHeight += op.lineHeight;
      }
    }
    // Round up to multiple of 24px (ESC * 24-dot band alignment)
    const H = Math.ceil(totalHeight / 24) * 24;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = 0;
    for (const op of ops) {
      if (op.kind === 'space') {
        y += op.px;
      } else if (op.kind === 'divider') {
        y += op.padY;
        ctx.save();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(M, y);
        ctx.lineTo(W - M, y);
        ctx.stroke();
        ctx.restore();
        y += op.padY + 2;
      } else if (op.kind === 'center') {
        ctx.font = op.font;
        ctx.textAlign = 'center';
        ctx.fillText(op.text, W / 2, y);
        y += op.lineHeight;
      } else if (op.kind === 'left') {
        ctx.font = op.font;
        ctx.textAlign = 'left';
        ctx.fillText(op.text, M, y);
        y += op.lineHeight;
      } else if (op.kind === 'pair') {
        ctx.font = op.font;
        ctx.textAlign = 'left';
        ctx.fillText(op.left, M, y);
        ctx.textAlign = 'right';
        ctx.fillText(op.right, W - M, y);
        y += op.lineHeight;
      }
    }

    if (!includePreviewWhitespace) {
      this.binarizeCanvas(ctx, W, H);
    }
    return canvas.toDataURL('image/png');
  }

  /** Renders a refund slip at 576px width with Atkinson Hyperlegible font. */
  async renderRefundReceiptDataUrl(receipt: RefundReceipt): Promise<string> {
    await this.ensureReceiptFontLoaded();
    const W = 576;
    const M = 12;
    const CW = W - M * 2;
    const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID');

    type DrawOp =
      | { kind: 'center'; text: string; font: string; lineHeight: number }
      | { kind: 'left'; text: string; font: string; lineHeight: number }
      | { kind: 'pair'; left: string; right: string; font: string; lineHeight: number }
      | { kind: 'divider'; padY: number }
      | { kind: 'space'; px: number };

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = W;
    measureCanvas.height = 10;
    const mctx = measureCanvas.getContext('2d')!;

    const ops: DrawOp[] = [];
    const pushWrappedLeft = (text: string, font: string, lineHeight: number) => {
      mctx.font = font;
      for (const ln of this.wrapCanvasText(mctx, text, CW)) {
        ops.push({ kind: 'left', text: ln, font, lineHeight });
      }
    };

    const FONT_TITLE = `700 38px ${RECEIPT_FONT_FAMILY}`;
    const FONT_SUBTITLE = `700 24px ${RECEIPT_FONT_FAMILY}`;
    const FONT_META = `400 22px ${RECEIPT_FONT_FAMILY}`;
    const FONT_ITEM_NAME = `700 23px ${RECEIPT_FONT_FAMILY}`;
    const FONT_ITEM_VAL = `400 23px ${RECEIPT_FONT_FAMILY}`;
    const FONT_SUB = `400 20px ${RECEIPT_FONT_FAMILY}`;
    const FONT_TOTAL = `700 26px ${RECEIPT_FONT_FAMILY}`;

    ops.push({ kind: 'space', px: 8 });
    ops.push({ kind: 'center', text: 'TOKO LALA', font: FONT_TITLE, lineHeight: 46 });
    ops.push({ kind: 'center', text: 'BUKTI REFUND / RETUR', font: FONT_SUBTITLE, lineHeight: 32 });
    ops.push({ kind: 'space', px: 10 });

    pushWrappedLeft('No. Refund : ' + (receipt.refundCode || '-'), FONT_META, 28);
    pushWrappedLeft('No. Bon    : ' + (receipt.salesHeaderCode || '-'), FONT_META, 28);
    pushWrappedLeft('Pembeli    : ' + (receipt.customerName || '-'), FONT_META, 28);
    pushWrappedLeft('Tanggal    : ' + (receipt.refundDate || '-'), FONT_META, 28);
    pushWrappedLeft('Petugas    : ' + (receipt.processedBy || '-'), FONT_META, 28);
    ops.push({ kind: 'divider', padY: 12 });

    receipt.items.forEach((item, idx) => {
      pushWrappedLeft(item.name || '-', FONT_ITEM_NAME, 30);
      ops.push({
        kind: 'pair',
        left: `${Number(item.qty)} ${item.unit || ''} [${item.reason}]`,
        right: fmt(item.subtotal),
        font: FONT_ITEM_VAL,
        lineHeight: 30
      });
      ops.push({
        kind: 'left',
        text: item.restock ? '  * Dikembalikan ke stok' : '  * Tidak dikembalikan ke stok',
        font: FONT_SUB,
        lineHeight: 26
      });
      if (idx < receipt.items.length - 1) {
        ops.push({ kind: 'space', px: 6 });
      }
    });

    if (receipt.notes) {
      ops.push({ kind: 'divider', padY: 10 });
      pushWrappedLeft('Catatan: ' + receipt.notes.substring(0, 120), FONT_META, 28);
    }

    ops.push({ kind: 'divider', padY: 12 });
    ops.push({ kind: 'pair', left: 'TOTAL REFUND', right: 'Rp ' + fmt(receipt.totalRefund), font: FONT_TOTAL, lineHeight: 36 });
    ops.push({ kind: 'divider', padY: 12 });
    ops.push({ kind: 'center', text: 'SIMPAN SEBAGAI BUKTI REFUND', font: FONT_SUB, lineHeight: 26 });
    ops.push({ kind: 'space', px: 12 });

    let totalHeight = 0;
    for (const op of ops) {
      totalHeight += op.kind === 'space' ? op.px : (op.kind === 'divider' ? op.padY * 2 + 2 : op.lineHeight);
    }
    const H = Math.ceil(totalHeight / 24) * 24;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = 0;
    for (const op of ops) {
      if (op.kind === 'space') {
        y += op.px;
      } else if (op.kind === 'divider') {
        y += op.padY;
        ctx.save();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(M, y);
        ctx.lineTo(W - M, y);
        ctx.stroke();
        ctx.restore();
        y += op.padY + 2;
      } else if (op.kind === 'center') {
        ctx.font = op.font;
        ctx.textAlign = 'center';
        ctx.fillText(op.text, W / 2, y);
        y += op.lineHeight;
      } else if (op.kind === 'left') {
        ctx.font = op.font;
        ctx.textAlign = 'left';
        ctx.fillText(op.text, M, y);
        y += op.lineHeight;
      } else if (op.kind === 'pair') {
        ctx.font = op.font;
        ctx.textAlign = 'left';
        ctx.fillText(op.left, M, y);
        ctx.textAlign = 'right';
        ctx.fillText(op.right, W - M, y);
        y += op.lineHeight;
      }
    }

    this.binarizeCanvas(ctx, W, H);
    return canvas.toDataURL('image/png');
  }

  /** Sends a rendered base64 PNG receipt to an ESC/POS thermal printer with trailing notes whitespace + cut. */
  private async printRasterReceipt(printerName: string, dataUrl: string): Promise<void> {
    const ESC = '\x1B';
    const GS = '\x1D';
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const trailingLines = this.getTrailingLines();

    const payload: any[] = [
      ESC + '@',
      ESC + 'a' + '\x01',
      {
        type: 'raw',
        format: 'image',
        flavor: 'base64',
        data: base64,
        options: {
          language: 'ESCPOS',
          dotDensity: 'double'
        }
      },
      '\n'.repeat(trailingLines),
      GS + 'V' + '\x00'
    ];
    await this.printRaw(printerName, payload);
  }

  /**
   * Print text receipt
   */
  async printReceipt(printerName: string, lines: string[]): Promise<void> {
    const data = lines.map(line => line + '\n');
    await this.printRaw(printerName, data);
  }

  /**
   * Print ESC/POS receipt with formatting
   */
  async printEscPos(printerName: string, content: {
    header?: string[];
    items: Array<{ name: string; qty: number; price: number; total: number }>;
    footer?: string[];
    total: number;
  }): Promise<void> {
    await this.connect();

    const ESC = '\x1B';
    const GS = '\x1D';
    
    const commands: string[] = [];

    // Initialize printer
    commands.push(ESC + '@'); // Initialize

    // Header
    if (content.header) {
      commands.push(ESC + 'a' + '\x01'); // Center align
      commands.push(ESC + '!' + '\x30'); // Double size
      content.header.forEach(line => {
        commands.push(line + '\n');
      });
      commands.push(ESC + '!' + '\x00'); // Normal size
      commands.push('\n');
    }

    // Items
    commands.push(ESC + 'a' + '\x00'); // Left align
    commands.push('-'.repeat(48) + '\n');
    
    content.items.forEach(item => {
      const name = item.name.substring(0, 20).padEnd(20);
      const qty = item.qty.toString().padStart(3);
      const price = item.price.toLocaleString('id-ID').padStart(10);
      const total = item.total.toLocaleString('id-ID').padStart(12);
      commands.push(`${name} ${qty} ${price} ${total}\n`);
    });

    commands.push('-'.repeat(48) + '\n');

    // Total
    commands.push(ESC + '!' + '\x10'); // Bold
    const totalLine = 'TOTAL'.padEnd(35) + content.total.toLocaleString('id-ID').padStart(12);
    commands.push(totalLine + '\n');
    commands.push(ESC + '!' + '\x00'); // Normal
    commands.push('\n');

    // Footer
    if (content.footer) {
      commands.push(ESC + 'a' + '\x01'); // Center align
      content.footer.forEach(line => {
        commands.push(line + '\n');
      });
    }

    // Cut paper
    commands.push('\n\n\n');
    commands.push(GS + 'V' + '\x00'); // Full cut

    const config = qz.configs.create(printerName);

    try {
      await qz.print(config, commands);
      console.log('Receipt printed successfully');
    } catch (error) {
      console.error('Failed to print receipt:', error);
      throw error;
    }
  }

  /**
   * Printer from localStorage, or the system default printer (saved for next time)
   */
  async resolvePrinter(): Promise<string> {
    let printerName = localStorage.getItem('selectedPrinter');
    if (!printerName) {
      printerName = await this.getDefaultPrinter();
      localStorage.setItem('selectedPrinter', printerName);
    }
    return printerName;
  }

  /**
   * Print a sales receipt (80mm). Uses crisp Atkinson Hyperlegible raster font by default
   * so digits like 0, 6, 8, and 9 are unmistakable, plus trailing whitespace for handwritten notes.
   */
  async printSalesReceipt(printerName: string, receipt: SalesReceipt): Promise<void> {
    if (this.getReceiptPrintMode() === 'graphic') {
      const dataUrl = await this.renderSalesReceiptDataUrl(receipt, false);
      await this.printRasterReceipt(printerName, dataUrl);
      return;
    }

    const W = 48;
    const ESC = '\x1B';
    const GS = '\x1D';
    const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID');
    const separator = '-'.repeat(W) + '\n';
    const leftRight = (left: string, right: string) =>
      left + ' '.repeat(Math.max(1, W - left.length - right.length)) + right + '\n';

    const c: string[] = [];
    c.push(ESC + '@');
    c.push(ESC + 'a' + '\x01');
    c.push(ESC + '!' + '\x30', 'TOKO LALA\n', ESC + '!' + '\x00');
    c.push('Ruko Permata Pamoyanan Jl. RE Soemantadiredja\n');
    c.push('No. 19, Kel Pamoyanan Kec Bogor Selatan\n');
    c.push('0815-8664-0019\n\n');

    c.push(ESC + 'a' + '\x00');
    c.push('Client: ' + (receipt.customerName || '-') + '\n');
    c.push(receipt.orderDate + '\n');
    if (receipt.salesHeaderCode) {
      c.push(receipt.salesHeaderCode + '\n');
    }
    c.push(separator);

    receipt.items.forEach(item => {
      c.push((item.name || '').substring(0, W) + '\n');
      c.push(leftRight(`${Number(item.qty)} ${item.unit || ''} x ${fmt(item.price)}`, fmt(item.total)));
      if (Number(item.discount) > 0) {
        c.push(leftRight('Diskon', '(' + fmt(item.discount) + ')'));
      }
    });

    c.push(separator);
    c.push(ESC + 'E' + '\x01');
    c.push(leftRight('TOTAL', fmt(receipt.grandTotal)));
    if (receipt.payments && receipt.payments.length > 1) {
      c.push('RINCIAN PEMBAYARAN\n');
      c.push(ESC + 'E' + '\x00');
      receipt.payments.forEach(p => {
        c.push(leftRight('  ' + (p.paymentMethod || 'TUNAI'), fmt(p.amount)));
      });
      c.push(ESC + 'E' + '\x01');
    } else {
      c.push(leftRight('METODE', receipt.paymentMethod || 'TUNAI'));
    }
    c.push(leftRight('TOTAL BAYAR', fmt(receipt.payment)));
    if (receipt.remainingAmount && Number(receipt.remainingAmount) > 0) {
      c.push(leftRight('STATUS', receipt.paymentStatus || 'SEBAGIAN'));
      c.push(leftRight('SISA BAYAR', fmt(receipt.remainingAmount)));
    } else {
      c.push(leftRight('KEMBALIAN', fmt(receipt.change)));
    }
    c.push(ESC + 'E' + '\x00');
    c.push(separator);

    c.push(ESC + 'a' + '\x01');
    c.push('TERIMA KASIH TELAH BERBELANJA\n');
    c.push('KLAIM MAX 1x24 JAM\n');
    c.push('HARAP PERIKSA KEMBALI BARANG ANDA\n');
    c.push('\n'.repeat(this.getTrailingLines()));
    c.push(GS + 'V' + '\x00');

    await this.printRaw(printerName, c);
  }

  /**
   * Print a refund / return slip (80mm)
   */
  async printRefundReceipt(printerName: string, receipt: RefundReceipt): Promise<void> {
    if (this.getReceiptPrintMode() === 'graphic') {
      const dataUrl = await this.renderRefundReceiptDataUrl(receipt);
      await this.printRasterReceipt(printerName, dataUrl);
      return;
    }

    const W = 48;
    const ESC = '\x1B';
    const GS = '\x1D';
    const fmt = (n: number) => Number(n || 0).toLocaleString('id-ID');
    const separator = '-'.repeat(W) + '\n';
    const leftRight = (left: string, right: string) =>
      left + ' '.repeat(Math.max(1, W - left.length - right.length)) + right + '\n';

    const c: string[] = [];
    c.push(ESC + '@');
    c.push(ESC + 'a' + '\x01');
    c.push(ESC + '!' + '\x30', 'TOKO LALA\n', ESC + '!' + '\x00');
    c.push(ESC + 'E' + '\x01', 'BUKTI REFUND / RETUR\n', ESC + 'E' + '\x00');
    c.push('\n');

    c.push(ESC + 'a' + '\x00');
    c.push('No. Refund : ' + receipt.refundCode + '\n');
    c.push('No. Bon    : ' + receipt.salesHeaderCode + '\n');
    c.push('Pembeli    : ' + (receipt.customerName || '-') + '\n');
    c.push('Tanggal    : ' + receipt.refundDate + '\n');
    c.push('Petugas    : ' + (receipt.processedBy || '-') + '\n');
    c.push(separator);

    receipt.items.forEach(item => {
      c.push((item.name || '').substring(0, W) + '\n');
      const left = `${Number(item.qty)} ${item.unit || ''} [${item.reason}]`;
      c.push(leftRight(left.substring(0, 34), fmt(item.subtotal)));
      c.push((item.restock ? '  * Dikembalikan ke stok' : '  * Tidak dikembalikan ke stok') + '\n');
    });

    if (receipt.notes) {
      c.push(separator);
      c.push('Catatan: ' + receipt.notes.substring(0, 120) + '\n');
    }

    c.push(separator);
    c.push(ESC + 'E' + '\x01');
    c.push(leftRight('TOTAL REFUND', 'Rp ' + fmt(receipt.totalRefund)));
    c.push(ESC + 'E' + '\x00');
    c.push(separator);
    c.push(ESC + 'a' + '\x01');
    c.push('SIMPAN SEBAGAI BUKTI REFUND\n');
    c.push('\n'.repeat(this.getTrailingLines()));
    c.push(GS + 'V' + '\x00');

    await this.printRaw(printerName, c);
  }

  /**
   * Check if QZ Tray is active
   */
  async isActive(): Promise<boolean> {
    try {
      // Keep the connection open so the next print doesn't reconnect (and re-prompt)
      await this.connect();
      return true;
    } catch (error) {
      return false;
    }
  }
}
