import { Injectable } from '@angular/core';
import { Order } from '../model/order';

export const HELD_ORDERS_KEY = 'lalapos_held_orders_v1';

export interface HeldOrder {
  id: string;
  customerName: string;
  heldAt: string;
  items: Order[];
  grandTotal: number;
}

@Injectable({
  providedIn: 'root'
})
export class HeldOrdersService {
  private pendingResumeId: string | null = null;

  load(): HeldOrder[] {
    try {
      const raw = localStorage.getItem(HELD_ORDERS_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  save(orders: HeldOrder[]): void {
    try {
      localStorage.setItem(HELD_ORDERS_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage quota errors
    }
  }

  remove(heldId: string): HeldOrder[] {
    const updated = this.load().filter(h => h.id !== heldId);
    this.save(updated);
    return updated;
  }

  setPendingResumeId(heldId: string): void {
    this.pendingResumeId = heldId;
  }

  consumePendingResumeId(): string | null {
    const id = this.pendingResumeId;
    this.pendingResumeId = null;
    return id;
  }
}
