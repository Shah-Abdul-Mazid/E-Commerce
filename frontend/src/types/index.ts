export type UserRole = 'ADMIN' | 'CUSTOMER'
export type ProductType = 'PACKAGE' | 'SINGLE_TOOL'
export type SubscriptionStatus = 'ACTIVE' | 'EXPIRED' | 'PENDING'
export type PaymentMethod = 'SSLCOMMERZ' | 'STRIPE' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'NEXUSPAY_DBBL'
export type MemoType = 'FUND_TRANSFER' | 'BILL_PAYMENT'
export type TransactionStatus = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'email_mismatch_review' | 'EMAIL_MISMATCH_REVIEW' | 'REFUNDED'

export interface User {
  id: string
  email: string
  full_name: string
  phone_number?: string
  role: UserRole
  is_active: boolean
}

export interface Product {
  id: string
  title: string
  badge?: string
  description?: string
  product_type: ProductType
  price_bdt: number
  features: string[]
  icon_name?: string
  is_active: boolean
  rating?: number
  reviewsCount?: number
  categoryTag?: string
  year?: string
  credits?: string
  prerequisite?: string
  semester?: string
  courseCode?: string
  bgTint?: string
}

export interface TransactionMemo {
  id: string
  transaction_id: string
  memo_type: MemoType
  receiver_name?: string
  receiver_bank?: string
  receiver_account?: string
  sender_card_type?: string
  sender_card_number?: string
  nexus_pay_id?: string
  biller_name?: string
  biller_code?: string
  student_id?: string
  paid_from_channel?: string
  fee_bdt: number
  formatted_timestamp?: string
  raw_reference?: string
}

export interface Transaction {
  id: string
  order_id: string
  user_id: string
  product_id?: string
  product_title?: string
  amount_bdt: number
  currency?: string
  amount_minor?: number
  payment_method: PaymentMethod
  transaction_id: string
  sender_account?: string
  memo_type: MemoType
  status: TransactionStatus
  payment_status?: string
  stripe_session_id?: string
  account_email?: string
  mismatch_reason?: string
  created_at: string
  memo?: TransactionMemo
  user_email?: string
  customer_name?: string
}

export interface RevenueCurrencySummary {
  currency: string
  total_amount: number
  order_count: number
}

export interface AdminRevenueSummary {
  currencies: RevenueCurrencySummary[]
  total_paid_orders: number
  mismatch_review_count: number
  refunded_count: number
}

export interface Subscription {
  id: string
  product_id: string
  product_title?: string
  start_date: string
  end_date: string
  status: SubscriptionStatus
  access_credentials?: string
  days_remaining?: number
}
