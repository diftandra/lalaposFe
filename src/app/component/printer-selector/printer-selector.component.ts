import { Component, OnInit } from '@angular/core';
import { QzTrayService, ReceiptPrintMode, SalesReceipt } from 'src/app/services/qz-tray.service';

@Component({
  selector: 'app-printer-selector',
  templateUrl: './printer-selector.component.html',
  styleUrls: ['./printer-selector.component.css']
})
export class PrinterSelectorComponent implements OnInit {
  printers: string[] = [];
  selectedPrinter: string = '';
  isQzActive: boolean = false;
  loading: boolean = true;
  printMode: ReceiptPrintMode = 'graphic';
  trailingLines: number = 14;
  previewDataUrl: string = '';

  constructor(private qzTray: QzTrayService) {}

  async ngOnInit() {
    this.printMode = this.qzTray.getReceiptPrintMode();
    this.trailingLines = this.qzTray.getTrailingLines();
    await this.updatePreview();
    await this.loadPrinters();
  }

  private sampleReceipt(): SalesReceipt {
    return {
      salesHeaderCode: 'INV-2026-0008690',
      customerName: 'Test Print (0689)',
      orderDate: new Date().toLocaleString('id-ID'),
      items: [
        { name: 'Contoh Produk A 680ml', qty: 6, unit: 'BKS', price: 14800, discount: 0, total: 88800 },
        { name: 'Contoh Produk B 90gr', qty: 2, unit: 'PAK', price: 9950, discount: 0, total: 19900 }
      ],
      grandTotal: 108700,
      payment: 150000,
      change: 41300,
      paymentMethod: 'TUNAI'
    };
  }

  async updatePreview() {
    this.previewDataUrl = await this.qzTray.renderSalesReceiptDataUrl(this.sampleReceipt(), true);
  }

  onPrintModeChange() {
    this.qzTray.setReceiptPrintMode(this.printMode);
    this.updatePreview();
  }

  onTrailingLinesChange() {
    this.qzTray.setTrailingLines(this.trailingLines);
    this.trailingLines = this.qzTray.getTrailingLines();
    this.updatePreview();
  }

  async loadPrinters() {
    this.loading = true;
    try {
      // Check if QZ Tray is active
      this.isQzActive = await this.qzTray.isActive();
      
      if (!this.isQzActive) {
        alert('QZ Tray tidak aktif.\n\nSilakan:\n1. Install QZ Tray dari https://qz.io/download/\n2. Jalankan aplikasi QZ Tray (cek system tray)\n3. Refresh halaman ini');
        this.loading = false;
        return;
      }

      // Get list of printers
      this.printers = await this.qzTray.getPrinters();
      
      // Load saved printer or use default
      const saved = localStorage.getItem('selectedPrinter');
      if (saved && this.printers.includes(saved)) {
        this.selectedPrinter = saved;
      } else if (this.printers.length > 0) {
        this.selectedPrinter = await this.qzTray.getDefaultPrinter();
        this.savePrinter();
      }
      
      this.loading = false;
    } catch (error: any) {
      console.error('Error loading printers:', error);
      alert('Gagal mengakses printer: ' + error.message);
      this.loading = false;
    }
  }

  savePrinter() {
    if (this.selectedPrinter) {
      localStorage.setItem('selectedPrinter', this.selectedPrinter);
      alert('Printer tersimpan: ' + this.selectedPrinter);
    }
  }

  async testPrint() {
    if (!this.selectedPrinter) {
      alert('Pilih printer terlebih dahulu');
      return;
    }

    try {
      await this.qzTray.printSalesReceipt(this.selectedPrinter, this.sampleReceipt());
      alert('Test print berhasil!');
    } catch (error: any) {
      alert('Test print gagal: ' + error.message);
    }
  }

  async refreshPrinters() {
    await this.loadPrinters();
  }
}
