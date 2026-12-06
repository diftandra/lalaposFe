import { DatePipe } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Component, OnInit, ViewChild } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { ActivatedRoute, Router } from '@angular/router';
import { DialogPaymentComponent } from 'src/app/component/dialog-payment/dialog-payment.component';
import { DialogComponent } from 'src/app/component/dialog/dialog.component';
import { stockD, stockH } from 'src/app/model/stock';
import { RestService } from 'src/app/service/rest/rest.service';

@Component({
  selector: 'app-review-order',
  templateUrl: './review-order.component.html',
  styleUrls: ['./review-order.component.css']
})
export class ReviewOrderComponent implements OnInit {

  header: stockH = { customer_name: '', order_date: '', sales_header_code: '', total: 0 }
  dataTable: stockD[] = [];
  dataSource = new MatTableDataSource(this.dataTable);
  @ViewChild(MatPaginator) paginator: MatPaginator | any;
  @ViewChild(MatSort) sort: MatSort | any;
  displayedColumns = ['product_code', 'product_brand_code', 'product_desc', 'product_amount', 'unit_amount', 'discount', 'total', 'actn']
  id = ""
  constructor(private rest: RestService, private router: Router, private matDialog: MatDialog, private datePipe: DatePipe, private activeRoute: ActivatedRoute) { }

  ngOnInit(): void {
    this.activeRoute.params.subscribe(event => {
      this.id = event['id'];
      if (event['id'])
        this.getData(event['id'])
    })
  }
  getData(id: string) {
    this.rest.getSalesHeader(id).subscribe(event => {
      if (event.type == HttpEventType.Response && event.ok && event.body) {
        this.header = Object(event.body)['output_schema'];
      }
    });
    this.rest.getSalesDetail(id).subscribe(event => {
      if (event.type == HttpEventType.Response && event.ok && event.body) {
        this.dataTable = Object(event.body)['output_schema'];
        this.dataSource = new MatTableDataSource(this.dataTable);
        this.dataSource.paginator = this.paginator
        this.dataSource.sort = this.sort;
      }
    });

  }
  get isPartial(): boolean {
    const status = (this.header.payment_status || '').toUpperCase();
    return (status === 'SEBAGIAN' || status === 'BELUM_BAYAR') && Number(this.header.remaining_amount || 0) > 0;
  }

  payRemaining() {
    const remaining = Number(this.header.remaining_amount || 0);
    if (remaining <= 0 || !this.id) {
      return;
    }
    const dialogPayment = this.matDialog.open(DialogPaymentComponent, {
      width: '520px',
      maxWidth: '95vw',
      data: {
        mode: 'settlement',
        title: 'Bayar Sisa — ' + this.header.sales_header_code,
        total: remaining,
        originalTotal: this.header.total,
        alreadyPaid: this.header.payment || 0,
        allowPartialOption: true
      },
    });

    dialogPayment.afterClosed().subscribe(dp => {
      if (!dp?.payments || dp.payments.length === 0) {
        return;
      }
      this.rest.postAddSalesPayment(this.id, {
        payments: dp.payments,
        notes: dp.paymentNotes
      }).subscribe(event => {
        if (event.type == HttpEventType.Response && event.ok && event.body) {
          const updated = Object(event.body)['output_schema'];
          const newRem = Number(updated?.remaining_amount || 0);
          const msg = newRem > 0
            ? `Cicilan berhasil dicatat. Sisa tagihan: Rp ${newRem.toLocaleString('id-ID')}`
            : `Order ${this.header.sales_header_code} berhasil dilunasi!`;
          const dialog = this.matDialog.open(DialogComponent, {
            width: '380px',
            data: { question: msg, yesStr: 'Ok' }
          });
          dialog.afterClosed().subscribe(() => this.getData(this.id));
        }
      }, error => {
        const errMsg = error?.error?.output_schema || 'Gagal mencatat pembayaran sisa.';
        this.matDialog.open(DialogComponent, {
          width: '380px',
          data: { question: errMsg, yesStr: 'Ok' }
        });
      });
    });
  }

  edit(id: string, pid: string) {
    this.router.navigate(['order/edit-order/', id, pid])
  }
  delete(idH: string, idD: string) {
    this.rest.delOrderDetail(idH, idD).subscribe(event => {
      if (event.type == HttpEventType.Response && event.body && event.ok) {
        const dialog = this.matDialog.open(DialogComponent,
          {
            width: '33%',
            data: {
              question: "Berhasil hapus detail order",
              yesStr: "Ok",

            },
          }
        );
        dialog.afterClosed().subscribe(event => {
          this.getData(this.id);
        })
      }
    })
  }
}
