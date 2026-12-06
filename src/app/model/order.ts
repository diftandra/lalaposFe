export type Order = {
    customer_name: string,
    product_code: string,
    product_category_code: string,
    product_brand_code: string,
    product_desc: string,
    product_entry_date: Date | string,
    product_amount: number,
    product_qty: number,
    product_unit: string,
    discount: number,
    product_sell_price: number,
    sub_total: number,
    notes: string,
    idx?: number
    merkName?: string
    unit_amount?: string
    productDesc?: string
    salesDetailCode?: string
    max_stock?: number
}

export type SalesPaymentPayload = {
    paymentMethod: string,
    amount: number,
    notes?: string
}

export type OrderBePost = {
    salesHeaderCode: string,
    customerName: string,
    orderDate: string,
    grandTotal: number,
    orderDetail: OrderDetailBe[],
    payment?: number,
    change?: number,
    paymentMethod?: string,
    payments?: SalesPaymentPayload[],
    allowPartial?: boolean,
    paymentNotes?: string,
    paymentStatus?: string,
    remainingAmount?: number
}
export type OrderDetailBe = {
    salesHeaderCode: string,
    productCode: string,
    productBrandCode: string,
    productDesc: string,
    productAmount: number,
    unitForProductAmount: string,
    productSellPrice: number,
    discount: number,
    total: number,
    salesDetailCode?: string
}

export type OrderGetAll = {
    salesHeaderId: string,
    salesHeaderCode: string,
    customerName: string,
    orderDate: string | Date,
    grandTotal: number,
    payment?: number,
    change?: number,
    remainingAmount?: number,
    paymentStatus?: string,
    paymentMethod?: string,
    created_by: string,
    created_date: string | Date,
    updated_by: string,
    updated_date: string | Date
}