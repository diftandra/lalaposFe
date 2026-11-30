import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';

import { SharedModuleModule } from '../shared-module/shared-module.module';
import { RefundListComponent } from './refund-list/refund-list.component';
import { RefundDetailComponent } from './refund-detail/refund-detail.component';

const routes: Routes = [
  {
    path: '',
    component: RefundListComponent,
  },
  {
    path: 'detail/:id',
    component: RefundDetailComponent,
    data: {
      breadcrumb: 'Detail Refund',
    }
  }
];

@NgModule({
  declarations: [
    RefundListComponent,
    RefundDetailComponent
  ],
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    SharedModuleModule
  ]
})
export class RefundModule { }
