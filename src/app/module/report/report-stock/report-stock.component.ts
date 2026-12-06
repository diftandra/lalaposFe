import { DatePipe } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Component, OnInit, ViewChild } from '@angular/core';
import { FormGroup, FormControl } from '@angular/forms';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatTableDataSource } from '@angular/material/table';
import { ReportStock } from 'src/app/model/report';
import { RestService } from 'src/app/service/rest/rest.service';

@Component({
  selector: 'app-report-stock',
  templateUrl: './report-stock.component.html',
  styleUrls: ['./report-stock.component.css']
})
export class ReportStockComponent implements OnInit {
  displayedColumns = ['product_entry_date', 'product_code', 'brand_name', 'product_desc', 'stock', 'packing', 'sisa_stock', 'packing2', 'base_price', 'supplier_name', 'modal', 'purchase_status'];

  dataTable: ReportStock[] = [];
  dataSource = new MatTableDataSource(this.dataTable)
  @ViewChild(MatPaginator) paginator: MatPaginator | any;

  formGroup = new FormGroup({
    sDate: new FormControl(''),
    eDate: new FormControl('')
  })
  length = 0;

  constructor(private rest: RestService, private datePipe: DatePipe) {
    const today = this.datePipe.transform(new Date(), 'yyyy-MM-dd') || '';
    this.formGroup.patchValue({ sDate: today, eDate: today });
  }
  get hasDateFilter(): boolean {
    return !!(this.formGroup.get('sDate')?.value || this.formGroup.get('eDate')?.value);
  }

  ngAfterViewInit(): void {
    this.paginator?.page.subscribe((event: PageEvent) => {
      const sDate = this.datePipe.transform(this.formGroup.get('sDate')?.value, 'yyyy-MM-dd') || undefined;
      const eDate = this.datePipe.transform(this.formGroup.get('eDate')?.value, 'yyyy-MM-dd') || undefined;
      this.getData(sDate, eDate, event.pageIndex, event.pageSize);
    });
  }

  ngOnInit(): void {
    this.dateChange();
  }
  dateChange() {
    if (this.paginator) {
      this.paginator.firstPage();
    }
    const sDate = this.datePipe.transform(this.formGroup.get('sDate')?.value, 'yyyy-MM-dd') || undefined;
    const eDate = this.datePipe.transform(this.formGroup.get('eDate')?.value, 'yyyy-MM-dd') || undefined;
    this.getData(sDate, eDate, 0, this.paginator?.pageSize);
  }
  clearDateFilter() {
    this.formGroup.patchValue({ sDate: '', eDate: '' });
    this.dateChange();
  }
  setTodayFilter() {
    const today = this.datePipe.transform(new Date(), 'yyyy-MM-dd') || '';
    this.formGroup.patchValue({ sDate: today, eDate: today });
    this.dateChange();
  }
  getData(sDate?: string, eDate?: string, currentPage?: number, pageSize?: number, sortDir?: string, sortCol?: string) {
    this.rest.getReportViewStock(sDate, eDate, currentPage, pageSize, sortDir, sortCol).subscribe(event => {
      if (event.type == HttpEventType.Response && event.body && event.ok) {
        this.dataTable = Object(event.body)['data']['content'];
        this.dataSource = new MatTableDataSource(this.dataTable);
        this.length = Object(event.body)['data']['totalElements'];
      }
    })
  }
  downloadReport() {
    const sDate = this.datePipe.transform(this.formGroup.get('sDate')?.value, 'yyyy-MM-dd') || '';
    const eDate = this.datePipe.transform(this.formGroup.get('eDate')?.value, 'yyyy-MM-dd') || '';
    this.rest.PostDownloadReportStock(sDate, eDate).subscribe(event => {
      if (event.type == HttpEventType.Response && event.body && event.ok) {

        let data: any = event.body
        let ui8 = new Uint8Array(data)
        let blob1 = new Blob([new Uint8Array(ui8)], { type: 'file' })

        let file = document.createElement('a');
        file.type = 'download';
        file.href = URL.createObjectURL(blob1);
        file.download = sDate && eDate ? `report stock ${sDate}-${eDate}.xlsx` : 'report stock semua.xlsx';
        file.click()
      }

    })
  }
}
