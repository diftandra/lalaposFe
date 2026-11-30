import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { sessionStorage_token_key } from 'src/app/model/general';

@Injectable({
  providedIn: 'root'
})
export class HttpInterceptorService implements HttpInterceptor {

  private redirecting = false;

  constructor() { }

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {

    // Login endpoints are public and must NOT carry a (possibly stale) token,
    // otherwise an expired token could interfere with logging back in.
    const isAuthEndpoint = req.url.includes('/lala-pos/login');
    const isQzSignEndpoint = req.url.includes('/lala-pos/qz/sign');

    const token = sessionStorage.getItem(sessionStorage_token_key);
    const authReq = (token && !isAuthEndpoint)
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

    return next.handle(authReq).pipe(timeout(60000), catchError((error: HttpErrorResponse) => {

      // If QZ Tray signing fails with 401 right after an order is saved, let the
      // print catch block show "Print gagal, cetak ulang dari Daftar Order" instead
      // of wiping sessionStorage and kicking the cashier out mid-receipt.
      if (error.status === 401 && isQzSignEndpoint) {
        return throwError(error);
      }

      // Session expired / not authenticated on a protected call: clear the
      // session and bounce to /login (absolute path so nested routes like
      // /order/input-order don't resolve to /order/login).
      if (error.status === 401 && !isAuthEndpoint) {
        sessionStorage.clear();
        if (!this.redirecting && !location.pathname.endsWith('/login')) {
          this.redirecting = true;
          location.href = '/login';
        }
        return throwError(error);
      }

      // Only surface non-auth errors, and read the message defensively.
      // Validation errors (HTTP 400) carry a readable Indonesian message in
      // output_schema, e.g. a duplicate barcode; show that text as-is.
      const validation = error.status === 400 && error.error && typeof error.error.output_schema === 'string'
        ? error.error.output_schema : '';
      if (validation) {
        alert(validation);
        return throwError(error);
      }
      const path = (error.error && error.error.path) ? error.error.path : req.url;
      const message = (error.error && error.error.error) ? error.error.error : error.message;
      alert(path + ' : ' + message);
      return throwError(error);
    }));
  }

}
