import { Platform } from 'react-native';
import { getItem, setItem, removeItem } from './storage';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config';

const TOKEN_KEY = 'r2k.auth.token';

/** Thrown for API-level failures (Error:true bodies, 4xx/5xx, timeouts). */
export class ApiError extends Error {
  status: number;
  tokenExpired: boolean;
  data: Record<string, any>;
  constructor(message: string, status = 0, tokenExpired = false, data: Record<string, any> = {}) {
    super(message);
    this.status = status;
    this.tokenExpired = tokenExpired;
    this.data = data;
  }
}

/** Set by the auth provider so the client can force a re-login on 401. */
export let onUnauthorized: () => void = () => {};
export const setOnUnauthorized = (fn: () => void) => { onUnauthorized = fn; };

/**
 * Session JWT is persisted on device (keystore-backed). The SERVER decides validity:
 * mobile sessions live MOBILE_EXPIRE_SECS (days); a revoked/expired token simply
 * fails the startup session check and the app shows the login screen.
 */
let accessToken: string | null = null;
export const getAccessToken = (): string | null => accessToken;
export const loadToken = async (): Promise<string | null> => {
  accessToken = await getItem(TOKEN_KEY);
  return accessToken;
};
export const saveToken = async (token: string) => {
  accessToken = token;
  await setItem(TOKEN_KEY, token);
};
export const clearToken = async () => {
  accessToken = null;
  await removeItem(TOKEN_KEY);
};

type ApiResult = Record<string, any>;

/** The ERP API answers {Error:false, ...} on success, {Error:true, Message} on failure. */
async function request(path: string, opts: { method?: string; query?: Record<string, unknown>; body?: Record<string, unknown>; timeoutMs?: number } = {}): Promise<ApiResult> {
  let url = API_BASE_URL.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  if (opts.query) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(opts.query)) {
      if (v === undefined || v === null) continue;
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : String(v))}`);
    }
    if (parts.length) url += '?' + parts.join('&');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        // Marks every app request: logins land in the APP session slot so the browser (WEB slot)
        // is never terminated by an app sign-in, and vice-versa.
        'X-R2K-Client': 'app',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch (e: any) {
    clearTimeout(timer);
    throw new ApiError(
      e?.name === 'AbortError' ? 'Request timed out. Check your connection.' : 'Cannot reach the server. Is the API running?',
    );
  }
  clearTimeout(timer);

  let json: ApiResult = {};
  try { json = await res.json(); } catch { /* non-JSON body */ }

  if (res.status === 401) {
    const expired = !!json.tokenExpired || !!json.sessionExpired;
    if (expired) onUnauthorized();
    throw new ApiError(json.message || json.Message || 'Session expired. Please sign in again.', 401, expired);
  }
  if (!res.ok) {
    // Validation errors arrive as a list of messages
    const msg = Array.isArray(json.message) ? json.message.join(', ') : json.message || json.Message;
    throw new ApiError(msg || `Request failed (${res.status})`, res.status, false, json);
  }
  if (json.Error) throw new ApiError(json.Message || 'Something went wrong.', res.status);
  return json;
}

export type LocalUploadFile = {
  uri: string;
  name: string;
  mime: string;
  size?: number;
};

/** Multipart POST helper (lets RN/browser assign the multipart boundary automatically). */
async function requestMultipart(path: string, formData: FormData): Promise<ApiResult> {
  const url = API_BASE_URL.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(REQUEST_TIMEOUT_MS, 45000));
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-R2K-Client': 'app',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: formData,
      signal: controller.signal,
    });
  } catch (e: any) {
    clearTimeout(timer);
    throw new ApiError(
      e?.name === 'AbortError' ? 'Upload timed out. Check your connection.' : 'Cannot reach the server. Is the API running?',
    );
  }
  clearTimeout(timer);

  let json: ApiResult = {};
  try { json = await res.json(); } catch { /* non-JSON body */ }
  if (res.status === 401) {
    const expired = !!json.tokenExpired || !!json.sessionExpired;
    if (expired) onUnauthorized();
    throw new ApiError(json.message || json.Message || 'Session expired. Please sign in again.', 401, expired);
  }
  if (!res.ok) throw new ApiError(json.message || json.Message || `Request failed (${res.status})`, res.status);
  if (json.Error) throw new ApiError(json.Message || 'Something went wrong.', res.status);
  return json;
}

/* -- Auth -- */

export type RoleSubMenuItem = {
  MainMenuUID?: number | string;
  SubMenuUID?: number | string;
  ModuleUID?: number | string | null;
  SubMenuName?: string | null;
  UrlPath?: string | null;
  ControllerName?: string | null;
  CanView?: number | string;
};

export type RoleActionEntry = { code: string; label?: string; enabled: number };

export type Session = {
  User: { UserUID: number; RoleUID: number; UserName: string; FullName: string; EmailAddress: string; RoleName: string };
  Org: { OrgUID: number; OrgName: string; OrgToken: string; BranchUID: number; BranchName: string };
  Subscription: { PlanName: string; Status: string; EndDate: string } | null;
  GenSettings: Record<string, any>;
  RoleMenus?: Array<Record<string, any>>;
  RoleSubMenus?: RoleSubMenuItem[];
  RoleTabs?: Record<string, Record<string, number>>;
  RoleActions?: Record<string, RoleActionEntry[]>;
};

export type IdentifiedUser = {
  username: string;
  displayName: string;
  imageUrl: string | null;
  avatarLetter: string;
  loginToken: string;
  loginTokenExpiresIn: number;
};

/** Org logo + whether the org requires the OTP step (the CI3 login page reads the same). */
export async function getLoginConfig(): Promise<{ orgLogo: string; twoStepLogin: boolean; supportEmail: string }> {
  const r = await request('api/auth/login/config');
  return { orgLogo: r.orgLogo ?? '', twoStepLogin: !!r.twoStepLogin, supportEmail: r.supportEmail ?? '' };
}

/** Step 1 - validates the account exists, is not locked/expired/email-blocked. */
export async function identify(identifier: string): Promise<IdentifiedUser> {
  const r = await request('api/auth/login/identify', { body: { identifier: identifier.trim() } });
  if (!r.loginToken) throw new ApiError('Unexpected response from the server.');
  return r as IdentifiedUser;
}

/** Step 2 (password) - sends the loginToken from step 1. */
export async function loginWithPassword(loginToken: string, password: string) {
  const r = await request('api/auth/login', { body: { loginToken, password } });
  return r as { token?: string; expiresIn?: number; nextStep?: string; message?: string };
}

export async function sendOtp(loginToken: string): Promise<{ message: string; cooldown: number }> {
  const r = await request('api/auth/login/send-otp', { body: { loginToken } });
  return { message: r.message ?? 'OTP sent to your registered email.', cooldown: Number(r.cooldown ?? 30) };
}

export async function verifyOtp(loginToken: string, otp: string) {
  const r = await request('api/auth/login/verify-otp', { body: { loginToken, otp } });
  return r as { token?: string; expiresIn?: number; nextStep?: string; message?: string };
}

/* -- Signup (public) -- */

export type SignupFormData = {
  states: Array<{ name: string; iso2: string }>;
  timezones: Array<{ TimezoneUID: number | string; Timezone: string; GmtOffset?: string; CountryCode?: string }>;
  plans: Array<{ SectorPlanUID: number | string; PlanName: string; DurationDays: number | string; MaxUsers?: number | string; MaxBranches?: number | string }>;
};

export async function getSignupFormData(): Promise<SignupFormData> {
  const r = await request('api/auth/app-signup/form-data');
  return { states: r.states ?? [], timezones: r.timezones ?? [], plans: r.plans ?? [] };
}

export async function isSignupValueFree(field: 'email' | 'mobile' | 'username' | 'gstin', value: string): Promise<boolean> {
  const r = await request('api/auth/app-signup/check', { query: { field, value } });
  return !!r.available;
}

export async function sendSignupOtp(email: string): Promise<{ cooldown: number }> {
  const r = await request('api/auth/app-signup/send-otp', { body: { email } });
  return { cooldown: Number(r.cooldown ?? 60) };
}

export async function verifySignupOtp(email: string, otp: string): Promise<string> {
  const r = await request('api/auth/app-signup/verify-otp', { body: { email, otp } });
  return String(r.verifyToken ?? '');
}

/** Creating the organisation seeds menus and settings, so it gets a longer timeout. */
export async function registerOrganisation(form: Record<string, unknown>) {
  const r = await request('api/auth/app-signup/register', { body: form, timeoutMs: 60000 });
  return r as { token?: string; nextStep?: string; Message?: string };
}

/** nextStep values that cannot continue inside the R2K One app, as a message. */
export function blockedNextStepMessage(nextStep?: string): string | null {
  const why: Record<string, string> = {
    FORCE_PASSWORD_CHANGE: 'Your password expired (180-day rule). Change it on the website first.',
    SUBSCRIBE: 'This organisation has no active plan. Subscribe on the website first.',
    RENEW: 'Subscription expired. Renew on the website first.',
    ONBOARDING: 'Onboarding is incomplete. Finish it on the website first.',
  };
  return nextStep && nextStep !== 'DASHBOARD' ? (why[nextStep] ?? 'This account cannot sign in on the app yet.') : null;
}

export const getSession = () => request('api/auth/session') as Promise<{ Error: boolean } & Session>;

/** Slides the mobile session: fresh JWT + Redis TTL reset to the full window. */
export async function slideSession(): Promise<{ token: string; expiresIn: number } | null> {
  try {
    const r = await request('api/auth/login/refresh', { body: {} });
    return r?.token ? { token: r.token, expiresIn: Number(r.expiresIn ?? 0) } : null;
  } catch {
    return null; /* never blocks app open */
  }
}

/* -- Warehouse -- */

export type StockRow = {
  ProductUID: number;
  ItemName: string;
  CategoryName?: string;
  PartNumber?: string;
  AvailableQuantity?: number;
  LowStockAlertAt?: number;
  UnitName?: string;
  SellingPrice?: number;
  PurchasePrice?: number;
  ProductType?: string;
  IsActive?: number;
  AttachmentsJson?: string;
};

const ctx = (session: Session) => ({
  orgId: session.Org.OrgUID,
  userId: session.User.UserUID,
  branchId: session.Org.BranchUID || 1,
});

export async function getStats(session: Session) {
  const r = await request('api/inventory/getStats', { query: { orgId: session.Org.OrgUID } });
  return (r.Stats ?? {}) as Record<string, number>;
}

/* ── Dashboard (same widgets as the CI3 page) ── */

export type Kpis = {
  TodaySales: { total: number; count: number };
  TodayPurchases: { total: number; count: number };
  MonthlyComparison: { this_month: number; last_month: number };
  MonthlyPurchasesComparison: { this_month: number; last_month: number };
  TotalReceivable: { total?: number } & Record<string, unknown>;
  TotalPayable: { total?: number } & Record<string, unknown>;
};

export type RecentTx = {
  UniqueNumber: string; TransType: string; NetAmount: number | string;
  DocStatus: string; TransDate: string; ModuleUID: number | string; Name?: string;
};

const dashCtx = (s: Session) => ({ orgId: s.Org.OrgUID, branchId: s.Org.BranchUID || 1 });

export async function getKpis(session: Session): Promise<Kpis> {
  const r = await request('api/dashboard/getKpis', { query: dashCtx(session) });
  return r as unknown as Kpis;
}

export async function getPendingCounts(session: Session): Promise<Record<string, number>> {
  const r = await request('api/dashboard/getPendingCounts', { query: dashCtx(session) });
  return (r.PendingCounts ?? {}) as Record<string, number>;
}

export async function getRecentTransactions(session: Session): Promise<RecentTx[]> {
  const r = await request('api/dashboard/getRecentTransactions', { query: dashCtx(session) });
  return (r.RecentTransactions ?? []) as RecentTx[];
}

/* Items list, the same API as the website's Products page: newest first, with images. */
export async function getProductListPage(session: Session, pageNo: number, filter: Record<string, unknown>, rowLimit = 25) {
  const r = await request(`api/products/getProductList/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: ((r.Data ?? []) as Array<Record<string, any>>).map((p) => ({ ...p, UnitName: p.PUShortName }) as StockRow),
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

export async function getStockPage(session: Session, pageNo: number, filter: Record<string, unknown>, rowLimit = 25) {
  const r = await request(`api/inventory/getPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as StockRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

/* -- Transactions (Invoices, Purchase, Delivery Challan, Sales Return …) -- */

export type TransRow = {
  TransUID: number;
  UniqueNumber: string;
  /** COALESCE(CustomerName, VendorName) returned as PartyName by the API */
  PartyName?: string;
  PartyArea?: string | null;
  MobileNumber?: string | null;
  ValidityDate?: string | null;
  PaymentModes?: string | null;
  PaymentCount?: number | string;
  PayBankName?: string | null;
  AttachmentCount?: number | string;
  NetAmount: number;
  PaidAmount?: number;
  /** Ts.DocStatus aliased as Status by the API */
  Status: string;
  TransDate: string;
};

export type TransFilter = {
  DateFrom?: string;
  DateTo?: string;
  Name?: string;
  Status?: string;
  [k: string]: unknown;
};

/**
 * Fetches a paginated list from any transaction module.
 * @param session - active session
 * @param moduleUID - 103 Invoice, 105 Purchase, 106 Sales Return, 112 Delivery Challan, 114 Expense
 * @param pageNo - 1-based page number
 * @param filter - TransFilter fields (DateFrom/DateTo in YYYY-MM-DD)
 * @param rowLimit - rows per page (default 25)
 * @returns rows, total, pageNo, rowLimit
 */
export async function getTransPage(
  session: Session,
  moduleUID: number,
  pageNo: number,
  filter: TransFilter,
  rowLimit = 25,
) {
  const r = await request(`api/transactions/getPageDetails/${moduleUID}/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, ShowStats: 1, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as TransRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    rowLimit: Number(r.RowLimit ?? rowLimit),
    summaryStats: (r.SummaryStats ?? {}) as Record<string, InvoiceSummaryStat>,
  };
}

export type ExpenseRow = {
  ExpenseUID: number;
  ExpenseNumber: string;
  ExpenseDate: string;
  NetAmount: number;
  CategoryName?: string;
  Notes?: string;
  DocStatus: string;
};

/**
 * Fetches a paginated expense list.
 * @param session - active session
 * @param pageNo - 1-based page number
 * @param filter - TransFilter fields (DateFrom/DateTo in YYYY-MM-DD, Name matches number/category/notes)
 * @param rowLimit - rows per page (default 25)
 * @returns rows, total, pageNo, rowLimit
 */
export async function getExpensePage(session: Session, pageNo: number, filter: TransFilter, rowLimit = 25) {
  const r = await request(`api/expenses/getPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as ExpenseRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    rowLimit: Number(r.RowLimit ?? rowLimit),
    summaryStats: (r.SummaryStats ?? {}) as Record<string, InvoiceSummaryStat>,
  };
}

export type PaymentRow = {
  PaymentUID: number | string;
  PaymentUniqueNumber?: string | null;
  PaymentDate?: string | null;
  Amount: number | string;
  PartyType?: string | null;
  PartyName?: string | null;
  PaymentTypeName?: string | null;
  TransNumber?: string | null;
  BankName?: string | null;
  ReferenceNo?: string | null;
  Direction?: string | null;
  IsCancelled?: number | string;
  ExcessAmount?: number | string;
  SourceType?: string | null;
  Notes?: string | null;
};

export async function getPaymentPage(session: Session, pageNo: number, filter: TransFilter, rowLimit = 25) {
  const r = await request(`api/payments/getPaymentsPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as PaymentRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    rowLimit: Number(r.RowLimit ?? rowLimit),
  };
}

export async function getPaymentStats(session: Session, filter: TransFilter) {
  const r = await request('api/payments/getStats', {
    query: { ...ctx(session), Filter: filter },
  });
  const s = (r.Stats ?? {}) as Record<string, unknown>;
  return {
    CashIn: Number(s.CashIn ?? 0),
    CashOut: Number(s.CashOut ?? 0),
    BankIn: Number(s.BankIn ?? 0),
    BankOut: Number(s.BankOut ?? 0),
  };
}

export type IndirectIncomeRow = {
  IncomeUID: number | string;
  IncomeNumber?: string | null;
  IncomeDate?: string | null;
  NetAmount: number | string;
  PaidAmount?: number | string;
  CategoryName?: string | null;
  Notes?: string | null;
  DocStatus?: string | null;
  PaymentModes?: string | null;
  PaymentCount?: number | string;
  PayBankName?: string | null;
  AttachCount?: number | string;
};

export async function getIndirectIncomePage(session: Session, pageNo: number, filter: TransFilter, rowLimit = 25) {
  const r = await request(`api/indirectincome/getPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as IndirectIncomeRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    rowLimit: Number(r.RowLimit ?? rowLimit),
    summaryStats: (r.SummaryStats ?? {}) as Record<string, InvoiceSummaryStat>,
  };
}

export async function getTimelinePage(session: Session, pageNo: number, filter: Record<string, unknown>, rowLimit = 25) {
  const r = await request(`api/inventory/timeline/getPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

export async function getVariantStock(session: Session, productUID: number) {
  const r = await request('api/inventory/getVariantStock', { query: { orgId: session.Org.OrgUID, ProductUID: productUID } });
  return (r.Data ?? r.Variants ?? []) as Array<Record<string, any>>;
}

export async function getProductSerials(session: Session, productUID: number, pageNo = 1) {
  const r = await request(`api/inventory/serials/getPageDetails/${pageNo}`, {
    query: { ...ctx(session), RowLimit: 50, Filter: { ProductUID: productUID } },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
  };
}

export async function stockAdjust(
  session: Session,
  direction: 'IN' | 'OUT',
  body: { ProductUID: number; VariantUID?: number; Qty: number; Price?: number; PriceType?: string; AdjCategory?: string; RecordDate?: string; Notes?: string },
) {
  const r = await request(`api/inventory/${direction === 'IN' ? 'stockIn' : 'stockOut'}`, {
    body: { ...ctx(session), ...body },
  });
  return (r.Stats ?? {}) as Record<string, number>;
}

/* ── Invoices (module 103) ── */

export type InvoiceRow = {
  TransUID: number | string;
  TransToken?: string;
  PartyUID?: number | string;
  UniqueNumber?: string | null;
  TransNumber?: number | string;
  TransDate: string;
  Status: string;
  NetAmount: number | string;
  PaidAmount?: number | string;
  PartyName?: string | null;
  PartyArea?: string | null;
  MobileNumber?: string | null;
  ValidityDate?: string | null;
  PaymentCount?: number | string;
  PaymentModes?: string | null;
  PayBankName?: string | null;
  DocType?: string | null;
  AttachmentCount?: number | string;
};

export type InvoiceFilter = {
  Name?: string;
  Status?: string;
  DateFrom?: string;
  DateTo?: string;
  PaymentStatus?: string;
  PaymentMode?: string;
  PartyUID?: number | string;
  SortBy?: string;
  SortDir?: string;
};

export type InvoiceSummaryStat = { count: number; amount: number };

export type InvoicePaymentType = {
  PaymentTypeUID: number | string;
  Name: string;
  Code?: string;
  IsCash?: number | string;
};

export type InvoiceBankAccount = {
  BankAccountUID: number | string;
  AccountName?: string | null;
  BankName?: string | null;
  AccountNumber?: string | null;
  IFSC?: string | null;
  BranchName?: string | null;
  UPIId?: string | null;
  IsDefault?: number | string;
  IsCash?: number | string;
};

export type InvoicePageData = {
  RowLimit?: number;
  SavedDateRange?: string;
  SavedDateLabel?: string;
  SavedDateFrom?: string;
  SavedDateTo?: string;
  InitTab?: string;
  InitSearch?: string;
  InitFilter?: InvoiceFilter;
  SummaryStats?: Record<string, InvoiceSummaryStat>;
  PaymentTypes?: InvoicePaymentType[];
  BankAccounts?: InvoiceBankAccount[];
};

export type InvoicePrefix = {
  PrefixUID: number | string;
  Name: string;
  IncludeFiscalYear?: number | string;
  FiscalYearFormat?: string;
  IncludeShortName?: number | string;
  ShortName?: string;
  Separator?: string;
  NumberPadding?: number | string;
  IsDefault?: number | string;
};

export type InvoiceTax = {
  TaxDetailsUID: number | string;
  TaxName?: string;
  Percentage: number | string;
  CGST?: number | string;
  SGST?: number | string;
  IGST?: number | string;
};

export type InvoiceAddress = {
  Line1?: string | null;
  Line2?: string | null;
  Pincode?: string | null;
  City?: string | null;
  State?: string | null;
  StateText?: string | null;
};

export type InvoiceCustomer = {
  id: number;
  text?: string;
  name: string;
  area?: string;
  gstin?: string;
  mobile?: string;
  balance?: number;
  balanceType?: string;
  address?: InvoiceAddress;
};

export type InvoiceProduct = {
  id: number;
  text?: string;
  itemName: string;
  productType?: string;
  unitPrice: number;
  taxAmount?: number;
  sellingPrice: number;
  purchasePrice?: number;
  mrp?: number;
  purchasePriceIsIncl?: boolean;
  availableQuantity?: number;
  hsnCode?: string | null;
  categoryUID?: number | null;
  categoryName?: string;
  partNumber?: string;
  taxPercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  discount?: number;
  discountType?: string;
  primaryUnit?: string;
  description?: string;
  isComboItem?: number;
  comboItemCount?: number;
  IsBrandApplicable?: number;
};

export type InvoiceFormData = {
  PrefixData?: InvoicePrefix[];
  NextNumberMap?: Record<string, number>;
  DispatchAddresses?: Array<Record<string, any>>;
  DispatchAddress?: Record<string, any> | null;
  TaxList?: InvoiceTax[];
  PaymentTypes?: InvoicePaymentType[];
  BankAccounts?: InvoiceBankAccount[];
  InvoiceDueDays?: number;
  DefaultDueDays?: number;
  DefaultDueDate?: string;
  IsEditMode?: boolean;
  InvData?: Record<string, any>;
  InvItems?: Array<Record<string, any>>;
  CustAddr?: Record<string, any> | null;
  InvAttachments?: Array<Record<string, any>>;
  TransactionCharges?: Array<Record<string, any>>;
  HasSalesReturns?: boolean;
};

/** List screen bootstrap: saved date range, initial tab/filter, stats, payment types and banks. */
export async function getInvoicePageData(session: Session, opts: { tab?: string; search?: string } = {}): Promise<InvoicePageData> {
  const r = await request('api/invoices/getPageData', {
    query: { ...ctx(session), tab: opts.tab, search: opts.search },
  });
  return r as unknown as InvoicePageData;
}

/** One page of invoices. ShowStats asks the API for the status summary even when the org hides stats. */
export async function getInvoicePage(session: Session, pageNo: number, filter: InvoiceFilter, rowLimit = 25) {
  const r = await request(`api/transactions/getPageDetails/103/${pageNo}`, {
    query: { ...ctx(session), RowLimit: rowLimit, ShowStats: 1, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as InvoiceRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    rowLimit: Number(r.RowLimit ?? rowLimit),
    summaryStats: (r.SummaryStats ?? {}) as Record<string, InvoiceSummaryStat>,
  };
}

/** New or edit invoice form data (prefixes, taxes, payment types, banks, the invoice and its lines). */
export async function getInvoiceFormData(session: Session, transUID = 0): Promise<InvoiceFormData> {
  const r = await request('api/invoices/getFormData', {
    query: { ...ctx(session), TransUID: transUID },
  });
  return r as unknown as InvoiceFormData;
}

/** Customer picker (name/area/mobile/GSTIN search). Adds gstin + address when present. */
export async function searchInvoiceCustomers(session: Session, term: string): Promise<InvoiceCustomer[]> {
  const r = await request('api/transactions/searchCustomers', {
    query: { orgId: session.Org.OrgUID, term: term.trim() },
  });
  const lists = (r.Lists ?? []) as Array<Record<string, any>>;
  return lists.map((c) => ({
    id: Number(c.id ?? 0),
    text: c.text,
    name: String(c.name ?? c.text ?? 'Customer'),
    area: c.area ?? '',
    gstin: String(c.gstin ?? ''),
    balance: Number(c.balance ?? 0),
    balanceType: c.balanceType,
    address: c.address,
  }));
}

/** Product picker for invoice lines (price is tax-exclusive unitPrice / tax-inclusive sellingPrice). */
export async function searchInvoiceProducts(session: Session, term: string, categoryUID = 0): Promise<InvoiceProduct[]> {
  const r = await request('api/transactions/searchTransProducts', {
    query: { orgId: session.Org.OrgUID, term: term.trim(), categuid: categoryUID },
  });
  return ((r.Lists ?? []) as InvoiceProduct[]).map(toInvoiceProduct);
}

/* The services send numbers as text in places; the forms need real numbers */
function toInvoiceProduct(p: InvoiceProduct): InvoiceProduct {
  return {
    ...p,
    id: Number(p.id),
    unitPrice: Number(p.unitPrice ?? 0),
    sellingPrice: Number(p.sellingPrice ?? 0),
    taxPercent: Number(p.taxPercent ?? 0),
    cgstPercent: Number(p.cgstPercent ?? 0),
    sgstPercent: Number(p.sgstPercent ?? 0),
    igstPercent: Number(p.igstPercent ?? 0),
  };
}

/*
 * A just-created product, as the transaction picker would return it (with its unit and price flags).
 * The create response is the fallback: it has everything needed except the unit.
 */
export async function findCreatedProduct(session: Session, created: InvoiceProduct) {
  const fallback = toInvoiceProduct(created);
  try {
    const list = await searchInvoiceProducts(session, fallback.itemName);
    return list.find((p) => p.id === fallback.id) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Create (addInvoice) or update (updateInvoice). Returns the saved invoice uid. */
export async function saveInvoice(session: Session, payload: Record<string, unknown>, transUID?: number, files: LocalUploadFile[] = []) {
  const path = transUID && transUID > 0 ? 'api/invoices/updateInvoice' : 'api/invoices/addInvoice';
  const body = { ...ctx(session), ...(transUID && transUID > 0 ? { TransUID: transUID } : {}), ...payload };
  let r: ApiResult;
  if (files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, body);
    for (const f of files) fd.append('AttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    r = await requestMultipart(path, fd);
  } else {
    r = await request(path, { body });
  }
  return {
    transUID: Number(r.TransUID ?? transUID ?? 0),
    token: String(r.Token ?? ''),
    message: String(r.Message ?? ''),
  };
}

export type TransSignature = {
  SignatureUID: number | string;
  Label?: string | null;
  SignatureType?: string | null;
  ImgSrc?: string | null;
  IsDefault?: number | string;
};

/** The signed-in user's signatures, as the CI3 transaction forms list them. */
export async function getTransSignatures(session: Session) {
  const r = await request('api/profile/getSignaturesJson', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return (r.Data ?? []) as TransSignature[];
}

export async function recordInvoicePayment(
  session: Session,
  body: {
    TransUID: number;
    PaymentTypeUID: number;
    Amount: number;
    PaymentDate?: string;
    BankAccountUID?: number | null;
    ReferenceNo?: string;
    Notes?: string;
  },
) {
  return request('api/invoices/recordInvoicePayment', { body: { ...ctx(session), ...body } });
}

export async function updateInvoiceStatus(
  session: Session,
  body: { TransUID: number; Status: string; CancelReason?: string; CancelPaymentAction?: string },
) {
  return request('api/invoices/updateInvoiceStatus', { body: { ...ctx(session), ...body } });
}

export async function deleteInvoice(
  session: Session,
  body: { TransUID: number; CancelPaymentAction?: string },
) {
  return request('api/invoices/deleteInvoice', { body: { ...ctx(session), ...body } });
}

export async function getInvoicePdfBase64(session: Session, transUID: number, paperSize = 'A4') {
  const r = await request('api/invoices/getInvoicePdfBase64', {
    body: { orgId: session.Org.OrgUID, TransUID: transUID, PaperSize: paperSize },
  });
  return {
    base64: String(r.Base64 ?? ''),
    filename: String(r.Filename ?? `Invoice_${transUID}.pdf`),
    size: Number(r.Size ?? 0),
  };
}

/** Shared A4 PDF generator for all transaction modules (101..113). */
export async function getTransactionPdfBase64(session: Session, moduleUID: number, transUID: number, paperSize = 'A4') {
  const r = await request('api/transactions/getTransactionPdfBase64', {
    body: { orgId: session.Org.OrgUID, ModuleUID: moduleUID, TransUID: transUID, PaperSize: paperSize },
  });
  return {
    base64: String(r.Base64 ?? ''),
    filename: String(r.Filename ?? `Doc_${transUID}.pdf`),
    size: Number(r.Size ?? 0),
  };
}

/** Generic POST action helper for transaction Delete / Cancel / Convert / Payment routes. */
export async function postTransactionAction(session: Session, path: string, body: Record<string, unknown>) {
  return request(path, { body: { ...ctx(session), ...body } });
}

export async function getInvoicePaymentAttachments(session: Session, transUID: number) {
  const r = await request('api/invoices/getPaymentAttachments', {
    query: { orgId: session.Org.OrgUID, TransUID: transUID },
  });
  return Array.isArray(r.Attachments) ? (r.Attachments as Array<Record<string, any>>) : [];
}

export async function getCreditNotesList(
  session: Session,
  pageNo = 1,
  status = 'All',
  search = '',
  rowLimit = 25,
) {
  const r = await request('api/invoices/getCreditNotesList', {
    query: {
      orgId: session.Org.OrgUID,
      PageNo: pageNo,
      RowLimit: rowLimit,
      ...(status && status !== 'All' ? { Status: status } : {}),
      ...(search.trim() ? { Search: search.trim() } : {}),
    },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

export async function cancelCreditNote(session: Session, creditNoteUID: number, notes = '') {
  return request('api/invoices/cancelCreditNote', {
    body: { ...ctx(session), CreditNoteUID: creditNoteUID, Notes: notes },
  });
}

export async function deleteCreditNote(session: Session, creditNoteUID: number) {
  return request('api/invoices/deleteCreditNote', {
    body: { ...ctx(session), CreditNoteUID: creditNoteUID },
  });
}

/* ── Vendor picker & shared Transaction Forms (Quotations, Purchases, Expenses) ── */

export async function searchVendors(session: Session, term: string): Promise<InvoiceCustomer[]> {
  const r = await request('api/transactions/searchVendors', {
    query: { orgId: session.Org.OrgUID, term: term.trim() },
  });
  const lists = (r.Lists ?? []) as Array<Record<string, any>>;
  return lists.map((v) => ({
    id: Number(v.id ?? 0),
    text: v.text,
    name: String(v.name ?? v.text ?? 'Vendor'),
    area: v.area ?? '',
    balance: Number(v.balance ?? 0),
    balanceType: v.balanceType,
  }));
}

export async function getQuotationFormData(session: Session, transUID = 0): Promise<InvoiceFormData & { DefaultValidityDays?: number; DefaultValidityDate?: string }> {
  const r = await request('api/quotations/getFormData', {
    query: { ...ctx(session), TransUID: transUID },
  });
  return r as unknown as InvoiceFormData & { DefaultValidityDays?: number; DefaultValidityDate?: string };
}

export async function saveQuotation(session: Session, payload: Record<string, unknown>, transUID?: number) {
  const path = transUID && transUID > 0 ? 'api/quotations/updateQuotation' : 'api/quotations/addQuotation';
  const r = await request(path, {
    body: { ...ctx(session), ...(transUID && transUID > 0 ? { TransUID: transUID } : {}), ...payload },
  });
  return {
    transUID: Number(r.TransUID ?? transUID ?? 0),
    token: String(r.Token ?? ''),
    message: String(r.Message ?? ''),
  };
}

export async function getPurchaseFormData(session: Session, transUID = 0): Promise<InvoiceFormData> {
  const r = await request('api/purchases/getFormData', {
    query: { ...ctx(session), TransUID: transUID },
  });
  return r as unknown as InvoiceFormData;
}

export async function savePurchase(session: Session, payload: Record<string, unknown>, transUID?: number) {
  const path = transUID && transUID > 0 ? 'api/purchases/updatePurchase' : 'api/purchases/addPurchase';
  const r = await request(path, {
    body: { ...ctx(session), ...(transUID && transUID > 0 ? { TransUID: transUID } : {}), ...payload },
  });
  return {
    transUID: Number(r.TransUID ?? transUID ?? 0),
    token: String(r.Token ?? ''),
    message: String(r.Message ?? ''),
  };
}

export type ExpenseCategory = { CategoryUID: number | string; CategoryName: string };

export async function getExpenseCreateData(session: Session): Promise<{
  Categories: ExpenseCategory[];
  PaymentTypes: InvoicePaymentType[];
  BankAccounts: InvoiceBankAccount[];
}> {
  const r = await request('api/expenses/getPageData', { query: ctx(session) });
  return {
    Categories: (r.Categories ?? []) as ExpenseCategory[],
    PaymentTypes: (r.PaymentTypes ?? []) as InvoicePaymentType[],
    BankAccounts: (r.BankAccounts ?? []) as InvoiceBankAccount[],
  };
}

export async function saveExpense(session: Session, payload: Record<string, unknown>, expenseUID?: number) {
  const path = expenseUID && expenseUID > 0 ? 'api/expenses/updateExpense' : 'api/expenses/addExpense';
  const r = await request(path, {
    body: { ...ctx(session), ...(expenseUID && expenseUID > 0 ? { ExpenseUID: expenseUID } : {}), ...payload },
  });
  return {
    expenseUID: Number(r.ExpenseUID ?? expenseUID ?? 0),
    expenseNumber: String(r.ExpenseNumber ?? ''),
    message: String(r.Message ?? ''),
  };
}

/* ── Masters: Customers, Vendors, Purchase Price Lists ── */

export type CustomerListRow = {
  CustomerUID: number | string;
  Name: string;
  CompanyName?: string | null;
  Area?: string | null;
  MobileNumber?: string | null;
  EmailAddress?: string | null;
  GSTIN?: string | null;
  ClosingBalance?: number | string;
  ClosingBalanceType?: string | null;
  CustomerTypeName?: string | null;
  CreditLimit?: number | string;
  IsActive?: number | string;
  Image?: string | null;
  PrimaryImageUrl?: string | null;
  AttachmentsJson?: string | null;
};

export type CustomerListFilter = {
  SearchAllData?: string;
  IsActive?: number;
  BalanceType?: 'Debit' | 'Credit';
  Tags?: string[];
  CustomerTypeUIDs?: number[];
  UpdatedByUIDs?: number[];
  NameSorting?: number;
  AreaSorting?: number;
  BalanceSorting?: number;
};

export async function getCustomersPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Omit<CustomerListFilter, 'SearchAllData'> = {},
) {
  const filter: CustomerListFilter = {
    ...extraFilter,
    ...(search.trim() ? { SearchAllData: search.trim() } : {}),
  };
  const r = await request(`api/customers/getCustomersPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as CustomerListRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

/* ── Global Location Lookups (session-cached; NestJS serves DB/Upstash cache) ── */
export type CountryItem = { id: number; name: string; iso2: string; phonecode: string; emoji?: string };
export type StateItem = { id: number; name: string; iso2: string };
export type CityItem = { id: number; name: string };

let _countriesCache: CountryItem[] | null = null;
const _statesCache: Record<string, StateItem[]> = {};
const _citiesCache: Record<string, CityItem[]> = {};

export async function getCountries(): Promise<CountryItem[]> {
  if (_countriesCache?.length) return _countriesCache;
  const r = await request('api/globally/getCountryInfo');
  const list = Array.isArray(r.Data) ? r.Data : [];
  _countriesCache = list.map((c: Record<string, any>) => ({
    id: Number(c.id ?? 0),
    name: String(c.name ?? ''),
    iso2: String(c.iso2 ?? '').toUpperCase(),
    phonecode: String(c.phonecode ?? ''),
    emoji: String(c.emoji ?? ''),
  }));
  return _countriesCache;
}

export async function getStatesOfCountry(countryISO2: string): Promise<StateItem[]> {
  const iso2 = countryISO2.trim().toUpperCase();
  if (!iso2) return [];
  if (_statesCache[iso2]?.length) return _statesCache[iso2];
  const r = await request('api/globally/getStateofCountry', { query: { CountryCode: iso2 } });
  const list = Array.isArray(r.Data) ? r.Data : [];
  _statesCache[iso2] = list.map((s: Record<string, any>) => ({
    id: Number(s.id ?? 0),
    name: String(s.name ?? ''),
    iso2: String(s.iso2 ?? '').toUpperCase(),
  }));
  return _statesCache[iso2];
}

export async function getCitiesOfState(countryISO2: string, stateISO2: string): Promise<CityItem[]> {
  const c = countryISO2.trim().toUpperCase();
  const s = stateISO2.trim().toUpperCase();
  if (!c || !s) return [];
  const key = `${c}-${s}`;
  if (_citiesCache[key]?.length) return _citiesCache[key];
  const r = await request('api/globally/getCitiesOfState', { query: { CountryISO2: c, StateISO2: s } });
  const list = Array.isArray(r.Data) ? r.Data : [];
  _citiesCache[key] = list.map((ct: Record<string, any>) => ({
    id: Number(ct.id ?? 0),
    name: String(ct.name ?? ''),
  }));
  return _citiesCache[key];
}

export type GstinDetails = {
  GSTIN: string;
  LegalName?: string;
  TradeName?: string;
  Status?: string;
  PAN?: string;
  StateName?: string;
  City?: string;
  Pincode?: string;
  AddressLine1?: string;
  AddressLine2?: string;
  GstinPoints?: number;
};

export async function fetchGstinDetails(session: Session, gstin: string): Promise<GstinDetails> {
  const r = await request('api/globally/fetchGstinDetails', {
    query: { orgId: session.Org.OrgUID, gstin: gstin.trim().toUpperCase() },
  });
  return ((r.Data ?? r) as GstinDetails);
}

export async function getCustomerTypes(): Promise<Array<{ CustomerTypeUID: number; TypeName: string; IsDefault: number }>> {
  const r = await request('api/customers/getCustomerTypes');
  const list = Array.isArray(r.Data) ? r.Data : [];
  return list.map((it: Record<string, any>) => ({
    CustomerTypeUID: Number(it.CustomerTypeUID ?? 0),
    TypeName: String(it.TypeName ?? ''),
    IsDefault: Number(it.IsDefault ?? 0),
  }));
}

export async function getCustomerStats(session: Session): Promise<Record<string, number>> {
  const r = await request('api/customers/getCustomerStats', { query: { orgId: session.Org.OrgUID } });
  const d = (r.Data ?? {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(d)) out[k] = Number(v ?? 0) || 0;
  return out;
}

export type VendorListRow = {
  VendorUID: number | string;
  Name: string;
  CompanyName?: string | null;
  VendorNumber?: string | null;
  Area?: string | null;
  MobileNumber?: string | null;
  EmailAddress?: string | null;
  GSTIN?: string | null;
  ClosingBalance?: number | string;
  ClosingBalanceType?: string | null;
  IsActive?: number | string;
  Image?: string | null;
  PrimaryImageUrl?: string | null;
  AttachmentsJson?: string | null;
};

export async function getVendorsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Omit<CustomerListFilter, 'SearchAllData'> = {},
) {
  const filter: CustomerListFilter = {
    ...extraFilter,
    ...(search.trim() ? { SearchAllData: search.trim() } : {}),
  };
  const r = await request(`api/vendors/getVendorsPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as VendorListRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

export type PriceListRow = {
  PriceListUID: number | string;
  ProductUID: number | string;
  VendorUID: number | string;
  BranchUID?: number | string;
  ItemName?: string | null;
  SKU?: string | null;
  ProductDescription?: string | null;
  VendorName?: string | null;
  PurchasePrice?: number | string;
  IsPurchasePriceIncl?: number | string;
  TaxPct?: number | string;
  CGSTAmt?: number | string;
  SGSTAmt?: number | string;
  IGSTAmt?: number | string;
  Qty?: number | string;
  Unit?: string | null;
  DiscountPct?: number | string;
  DiscountAmt?: number | string;
  TotalAmt?: number | string;
  HSNCode?: string | null;
  VariantUID?: number | string | null;
  LastTransUID?: number | string | null;
  LastUniqueNumber?: string | null;
  LastPurchaseDate?: string | null;
  FinancialYear?: string | null;
  CreatedOn?: string | null;
  UpdatedOn?: string | null;
  UpdatedByName?: string | null;
};

export type PriceHistoryRow = {
  PriceLogUID: number | string;
  EntryDate?: string | null;
  PurchasePrice?: number | string;
  Qty?: number | string;
  Unit?: string | null;
  TaxAmt?: number | string | null;
  PreviousPrice?: number | string | null;
  PriceDiff?: number | string | null;
  PriceDiffPct?: number | string | null;
  Direction?: string | null;
  Source?: string | null;
  TransactionUID?: number | string | null;
  Remarks?: string | null;
  CreatedAt?: string | null;
};

export async function getPriceListPage(session: Session, pageNo: number, search = '', rowLimit = 25) {
  const filter = search.trim() ? { search: search.trim() } : {};
  const r = await request(`api/purchasepricelist/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, branchId: session.Org.BranchUID || 1, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as PriceListRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

export async function getPurchasePriceListDetail(session: Session, priceListUID: number, pageNo = 1, rowLimit = 25) {
  const path = pageNo <= 1
    ? `api/purchasepricelist/view/${priceListUID}`
    : `api/purchasepricelist/getDetailPageData/${priceListUID}`;
  const r = await request(path, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, ...(pageNo > 1 ? { PageNo: pageNo } : {}) },
  });
  return {
    entry: (r.Entry ?? null) as PriceListRow | null,
    history: (r.Data ?? []) as PriceHistoryRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
  };
}

/* ── Accounting & Reports ── */

export async function getDayBook(session: Session, date: string) {
  const r = await request('api/reports/getDayBookData', {
    query: { orgId: session.Org.OrgUID, date },
  });
  return (r.entries ?? r.rows ?? []) as Array<Record<string, any>>;
}

export async function getPartyLedger(
  session: Session,
  partyType: 'C' | 'S',
  partyUID: number,
  from: string,
  to: string,
) {
  const endpoint = partyType === 'C' ? 'api/reports/getCustomerLedgerData' : 'api/reports/getSupplierLedgerData';
  const idParam = partyType === 'C' ? { customerUID: partyUID } : { vendorUID: partyUID };
  const r = await request(endpoint, {
    query: { orgId: session.Org.OrgUID, ...idParam, from, to },
  });
  return {
    opening: (r.opening ?? { debit: 0, credit: 0 }) as { debit: number; credit: number },
    rows: (r.rows ?? []) as Array<Record<string, any>>,
  };
}

export async function getGstr3b(session: Session, month: number, year: number) {
  const r = await request('api/reports/getGstr3bData', {
    query: { orgId: session.Org.OrgUID, month, year },
  });
  return {
    outward: (r.outward ?? {}) as Record<string, any>,
    itc: (r.itc ?? {}) as Record<string, any>,
  };
}

export async function getReportBankAccounts(session: Session) {
  const r = await request('api/reports/getBankAccounts', {
    query: { orgId: session.Org.OrgUID },
  });
  return (r.Data ?? []) as Array<{ BankAccountUID: number | string; AccountName?: string; BankName?: string; IsCash?: number | string }>;
}

export async function getBankStatement(session: Session, from: string, to: string, account = '') {
  const r = await request('api/reports/getBankStatementData', {
    query: { orgId: session.Org.OrgUID, from, to, ...(account ? { account } : {}) },
  });
  return (r.rows ?? []) as Array<Record<string, any>>;
}

export async function getPLStatement(session: Session, from: string, to: string) {
  const r = await request('api/reports/getPLStatementData', {
    query: { orgId: session.Org.OrgUID, from, to },
  });
  return (r.rows ?? []) as Array<Record<string, any>>;
}

export type TransactionDetailData = {
  Header: Record<string, any>;
  Items: Array<Record<string, any>>;
  Payments: Array<Record<string, any>>;
  PaidTotal: number;
  Attachments: Array<Record<string, any>>;
  OrgInfo?: Record<string, any> | null;
  Permissions?: { CanEdit?: boolean };
};

/** Unified read-only detail payload for all transaction modules (101, 102, 104, 105, 106, 108, 112, 113). */
export async function getTransactionDetail(
  session: Session,
  moduleUID: number,
  transUID: number,
): Promise<TransactionDetailData> {
  const r = await request('api/transactions/getTransactionDetail', {
    query: { orgId: session.Org.OrgUID, TransUID: transUID, ModuleUID: moduleUID, PrintType: 'view' },
  });
  return {
    Header: (r.Header ?? {}) as Record<string, any>,
    Items: (r.Items ?? []) as Array<Record<string, any>>,
    Payments: (r.Payments ?? []) as Array<Record<string, any>>,
    PaidTotal: Number(r.PaidTotal ?? 0) || 0,
    Attachments: (r.Attachments ?? []) as Array<Record<string, any>>,
    OrgInfo: (r.OrgInfo ?? null) as Record<string, any> | null,
    Permissions: (r.Permissions ?? {}) as { CanEdit?: boolean },
  };
}

/* ── Master Detail Overlays (Customers, Vendors, Products) ── */

export type PartyDetailData = {
  Data: Record<string, any>;
  BankDetails: Array<Record<string, any>>;
  BillingAddr: Record<string, any> | null;
  ShippingAddr: Record<string, any> | null;
  Attachments: Array<Record<string, any>>;
};

export async function getCustomerDetail(session: Session, customerUID: number): Promise<PartyDetailData> {
  const r = await request(`api/customers/getCustomerForModal/${customerUID}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return {
    Data: (r.Data ?? {}) as Record<string, any>,
    BankDetails: (r.BankDetails ?? []) as Array<Record<string, any>>,
    BillingAddr: (r.BillingAddr ?? null) as Record<string, any> | null,
    ShippingAddr: (r.ShippingAddr ?? null) as Record<string, any> | null,
    Attachments: (r.Attachments ?? []) as Array<Record<string, any>>,
  };
}

export async function getCustomerProfileTab(
  session: Session,
  customerUID: number,
  tab: 'overview' | 'transactions' | 'statement' | 'notes',
): Promise<Record<string, any>> {
  const r = await request(`api/customers/getCustomerProfileTab/${customerUID}/${tab}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return (r.Data ?? {}) as Record<string, any>;
}

export async function getCustomerStatementTab(
  session: Session,
  customerUID: number,
  fromDate: string,
  toDate: string,
): Promise<Record<string, any>> {
  const r = await request('api/customers/getCustomerStatementTab', {
    body: { ...ctx(session), CustomerUID: customerUID, FromDate: fromDate, ToDate: toDate },
  });
  return (r.Data ?? {}) as Record<string, any>;
}

export async function getVendorDetail(session: Session, vendorUID: number): Promise<PartyDetailData> {
  const r = await request(`api/vendors/getVendorForModal/${vendorUID}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return {
    Data: (r.Data ?? {}) as Record<string, any>,
    BankDetails: (r.BankDetails ?? []) as Array<Record<string, any>>,
    BillingAddr: (r.BillingAddr ?? null) as Record<string, any> | null,
    ShippingAddr: (r.ShippingAddr ?? null) as Record<string, any> | null,
    Attachments: (r.Attachments ?? []) as Array<Record<string, any>>,
  };
}

export async function getVendorProfileTab(
  session: Session,
  vendorUID: number,
  tab: 'overview' | 'transactions' | 'statement' | 'notes',
): Promise<Record<string, any>> {
  const r = await request(`api/vendors/getVendorProfileTab/${vendorUID}/${tab}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return (r.Data ?? {}) as Record<string, any>;
}

export async function getVendorStatementTab(
  session: Session,
  vendorUID: number,
  fromDate: string,
  toDate: string,
): Promise<Record<string, any>> {
  const r = await request('api/vendors/getVendorStatementTab', {
    query: { orgId: session.Org.OrgUID, VendorUID: vendorUID, FromDate: fromDate, ToDate: toDate },
  });
  return (r.Data ?? {}) as Record<string, any>;
}

export type ProductDetailData = {
  Data: Record<string, any>;
  Attachments: Array<Record<string, any>>;
  Variants: Array<Record<string, any>>;
  RentalConfig?: Record<string, any> | null;
};

export async function getProductDetail(session: Session, productUID: number): Promise<ProductDetailData> {
  const r = await request('api/products/retrieveProductDetails', {
    query: { orgId: session.Org.OrgUID, ItemUID: productUID },
  });
  return {
    Data: (r.Data ?? {}) as Record<string, any>,
    Attachments: (r.Attachments ?? []) as Array<Record<string, any>>,
    Variants: (r.Variants ?? []) as Array<Record<string, any>>,
    RentalConfig: (r.RentalConfig ?? null) as Record<string, any> | null,
  };
}

/* ── Generic Report & Accounting Helpers ── */

export async function fetchReportEndpoint(
  session: Session,
  endpoint: string,
  params: Record<string, unknown> = {},
): Promise<Record<string, any>> {
  return request(`api/reports/${endpoint}`, {
    query: { orgId: session.Org.OrgUID, ...params },
  });
}

export async function getChartOfAccountsPage(session: Session, pageNo = 1, search = '', rowLimit = 40) {
  const filter = search.trim() ? { SearchAllData: search.trim() } : {};
  const r = await request(`api/accounting/getChartOfAccountsPage/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: JSON.stringify(filter) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    stats: (r.Stats ?? {}) as Record<string, any>,
  };
}

export async function getJournalListPage(session: Session, pageNo = 1, search = '', rowLimit = 30) {
  const filter = search.trim() ? { SearchAllData: search.trim() } : {};
  const r = await request(`api/accounting/getJournalListPage/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: JSON.stringify(filter) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    stats: (r.Stats ?? {}) as Record<string, any>,
  };
}

/* ── Account, Organisation & Settings Helpers ── */

export async function getOrganisationDetails(session: Session) {
  const r = await request('api/organisation/getOrganisationDetails', { query: { orgId: session.Org.OrgUID } });
  return {
    org: (r.EditOrgData ?? {}) as Record<string, any>,
    billing: (r.BillOrgAddrData ?? null) as Record<string, any> | null,
    shipping: (r.ShipOrgAddrList ?? []) as Array<Record<string, any>>,
    maxShipping: Number(r.MaxShippingAddr ?? 5),
  };
}

export type OrgLookupOption = { id: number; name: string };

export async function getOrgBusinessTypes(): Promise<OrgLookupOption[]> {
  const r = await request('api/organisation/getBusinessTypes');
  const list = Array.isArray(r.Data) ? r.Data : [];
  return list.map((it: Record<string, any>) => ({
    id: Number(it.OrgBussTypeUID ?? 0),
    name: String(it.Name ?? ''),
  }));
}

export async function getOrgIndustryTypes(): Promise<OrgLookupOption[]> {
  const r = await request('api/organisation/getIndustryTypes');
  const list = Array.isArray(r.Data) ? r.Data : [];
  return list.map((it: Record<string, any>) => ({
    id: Number(it.OrgIndTypeUID ?? 0),
    name: String(it.Name ?? ''),
  }));
}

export async function getOrgBusRegTypes(): Promise<OrgLookupOption[]> {
  const r = await request('api/organisation/getBusRegTypes');
  const list = Array.isArray(r.Data) ? r.Data : [];
  return list.map((it: Record<string, any>) => ({
    id: Number(it.OrgBusRegTypeUID ?? 0),
    name: String(it.Name ?? ''),
  }));
}

export async function updateOrganisationForm(
  session: Session,
  payload: Record<string, unknown>,
  logoFile?: LocalUploadFile | null,
) {
  const full = {
    orgId: session.Org.OrgUID,
    userId: session.User.UserUID,
    OrgUID: session.Org.OrgUID,
    ...payload,
  };
  if (logoFile) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    fd.append('UploadImage', { uri: logoFile.uri, name: logoFile.name, type: logoFile.mime } as any);
    return requestMultipart('api/organisation/updateOrgForm', fd);
  }
  return request('api/organisation/updateOrgForm', { body: full });
}

export async function getBranchesPage(session: Session, pageNo = 1, rowLimit = 30, search = '') {
  const filter = search.trim() ? { Search: search.trim() } : {};
  const r = await request(`api/branches/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, ...(search.trim() ? { Filter: JSON.stringify(filter) } : {}) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
  };
}

export type BranchTypeItem = { BranchTypeUID: number; Name: string };

export async function getBranchTypes(): Promise<BranchTypeItem[]> {
  const r = await request('api/branches/getBranchTypes');
  const list = Array.isArray(r.Data) ? r.Data : [];
  return list.map((it: Record<string, any>) => ({
    BranchTypeUID: Number(it.BranchTypeUID ?? 0),
    Name: String(it.Name ?? ''),
  }));
}

export async function saveBranch(session: Session, payload: Record<string, unknown>) {
  return request('api/branches/save', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      ...payload,
    },
  });
}

export async function toggleBranchStatus(session: Session, branchUID: number, currentIsActive: number) {
  return request('api/branches/toggleStatus', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      BranchUID: branchUID,
      IsActive: currentIsActive ? 1 : 0,
    },
  });
}

export async function setBranchHeadOffice(session: Session, branchUID: number) {
  return request('api/branches/setHeadOffice', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      BranchUID: branchUID,
    },
  });
}

export async function deleteBranch(session: Session, branchUID: number) {
  return request('api/branches/delete', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      BranchUID: branchUID,
    },
  });
}

export async function getUsersPage(session: Session, pageNo = 1, search = '', rowLimit = 30) {
  const filter = search.trim() ? { Name: search.trim() } : {};
  const r = await request(`api/users/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, RowLimit: rowLimit, Filter: JSON.stringify(filter) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    stats: (r.Stats ?? {}) as Record<string, any>,
  };
}

export async function getUsersPageData(session: Session, status = 'all') {
  const r = await request('api/users/getPageData', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, status },
  });
  return {
    roles: (r.RolesList ?? []) as Array<Record<string, any>>,
    departments: (r.DepartmentList ?? []) as Array<Record<string, any>>,
    designations: (r.DesignationList ?? []) as Array<Record<string, any>>,
    branches: (r.BranchesList ?? []) as Array<Record<string, any>>,
    nextEmpCode: String(r.NextEmpCode ?? ''),
    stats: (r.StaffStats ?? {}) as Record<string, any>,
    canSeeSalary: !!r.CanSeeSalary,
    initStatus: String(r.InitStatus ?? 'All'),
  };
}

export async function getUsersFilteredPage(
  session: Session,
  pageNo: number,
  filter: { EmpStatus?: string; LoginAccess?: string | number; DeptUIDs?: number[]; Name?: string } = {},
  rowLimit = 30,
) {
  const r = await request(`api/users/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, RowLimit: rowLimit, Filter: JSON.stringify(filter) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    stats: (r.Stats ?? {}) as Record<string, any>,
  };
}

export async function getUserDetail(session: Session, userUID: number) {
  const r = await request('api/users/getUserDetail', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, UserUID: userUID },
  });
  return {
    data: (r.Data ?? null) as Record<string, any> | null,
    attachments: (r.Attachments ?? []) as Array<Record<string, any>>,
    branchAccess: (r.BranchAccess ?? []) as Array<Record<string, any>>,
  };
}

export async function saveUser(session: Session, payload: Record<string, unknown>) {
  return request('api/users/saveUser', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      branchId: session.Org.BranchUID || 1,
      ...payload,
    },
  });
}

/** NOTE: NestJS `api/users/toggleStatus` takes the NEW `IsActive` value (1 or 0). */
export async function toggleUserStatus(session: Session, userUID: number, newIsActive: 0 | 1) {
  return request('api/users/toggleStatus', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      UserUID: userUID,
      IsActive: newIsActive,
    },
  });
}

export async function saveUserAttachment(session: Session, targetUserUID: number, file: LocalUploadFile, docType = 'General') {
  const fd = new FormData();
  appendFormPayload(fd, {
    orgId: session.Org.OrgUID,
    userId: session.User.UserUID,
    UserUID: targetUserUID,
    DocType: docType || 'General',
  });
  fd.append('AttachFile', { uri: file.uri, name: file.name, type: file.mime } as any);
  return requestMultipart('api/users/saveUserAttachment', fd);
}

export async function deleteUserAttachment(session: Session, targetUserUID: number, attachUID: number) {
  return request('api/users/deleteUserAttachment', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      UserUID: targetUserUID,
      AttachUID: attachUID,
    },
  });
}

/* ── Roles & Permissions (`api/roles/*`) ── */
/*
 * The services join each menu to its module by URL, so a URL shared by two modules
 * returns that menu twice. Keep one row per menu, preferring the one that has tabs.
 */
function oneRowPerMenu(rows: Array<Record<string, any>>, idKey: 'MainMenuUID' | 'SubMenuUID') {
  const byId = new Map<number, Record<string, any>>();
  for (const row of rows) {
    const id = Number(row[idKey]);
    const kept = byId.get(id);
    if (!kept || (Number(row.HasTabs ?? 0) === 1 && Number(kept.HasTabs ?? 0) !== 1)) byId.set(id, row);
  }
  return Array.from(byId.values());
}

export async function getRolesPageData(session: Session) {
  const r = await request('api/roles/getPageData', {
    query: { orgId: session.Org.OrgUID },
  });
  return {
    roles: (r.RolesList ?? []) as Array<Record<string, any>>,
    mainMenus: oneRowPerMenu((r.AllMainMenus ?? []) as Array<Record<string, any>>, 'MainMenuUID'),
    subMenus: oneRowPerMenu((r.AllSubMenus ?? []) as Array<Record<string, any>>, 'SubMenuUID'),
  };
}

export async function getRolePermissions(session: Session, roleUID: number) {
  const r = await request('api/roles/getRolePermissions', {
    query: { orgId: session.Org.OrgUID, RoleUID: roleUID },
  });
  const d = (r.Data ?? {}) as Record<string, any>;
  return {
    main: (d.main ?? []) as Array<Record<string, any>>,
    sub: (d.sub ?? []) as Array<Record<string, any>>,
  };
}

export async function saveRole(session: Session, payload: Record<string, unknown>) {
  return request('api/roles/saveRole', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      branchId: session.Org.BranchUID || 1,
      ...payload,
    },
  });
}

export async function saveRolePermissions(
  session: Session,
  roleUID: number,
  mainMenus: Array<{ MainMenuUID: number; CanView: 0 | 1 }>,
  subMenus: Array<{ SubMenuUID: number; CanView: 0 | 1 }>,
) {
  return request('api/roles/saveRolePermissions', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      RoleUID: roleUID,
      MainMenus: JSON.stringify(mainMenus),
      SubMenus: JSON.stringify(subMenus),
    },
  });
}

export async function getRoleModuleActionsList(session: Session, roleUID: number, moduleUID: number) {
  const r = await request('api/roles/getModuleActions', {
    query: { orgId: session.Org.OrgUID, RoleUID: roleUID, ModuleUID: moduleUID },
  });
  return (r.Data ?? []) as Array<Record<string, any>>;
}

export async function saveRoleModuleActions(
  session: Session,
  roleUID: number,
  moduleActions: Array<{ OrgModuleActionUID: number; IsEnabled: 0 | 1 }>,
) {
  return request('api/roles/saveRoleModuleActions', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      RoleUID: roleUID,
      ModuleActions: JSON.stringify(moduleActions),
    },
  });
}

export async function getRoleTabsList(session: Session, roleUID: number, moduleUID: number) {
  const r = await request('api/roles/getRoleTabs', {
    query: { orgId: session.Org.OrgUID, RoleUID: roleUID, ModuleUID: moduleUID },
  });
  return (r.Data ?? []) as Array<Record<string, any>>;
}

export async function saveRoleTabs(
  session: Session,
  roleUID: number,
  tabs: Array<{ ModuleUID: number; CanView: 0 | 1 }>,
) {
  return request('api/roles/saveRoleTabs', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      RoleUID: roleUID,
      Tabs: JSON.stringify(tabs),
    },
  });
}

export async function deleteRole(session: Session, roleUID: number) {
  return request('api/roles/deleteRole', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      RoleUID: roleUID,
    },
  });
}

export async function getBankList(session: Session) {
  const r = await request('api/settings/getBankList', { query: { orgId: session.Org.OrgUID } });
  return (r.Data ?? []) as Array<Record<string, any>>;
}

/* Settings → Bank & Cash (same services endpoints the CI3 page uses) */
const bankCtx = (session: Session) => ({ orgId: session.Org.OrgUID, userId: session.User.UserUID });

export async function getBankBalance(session: Session, bankUID: number) {
  const r = await request('api/settings/getBankBalance', { query: { ...bankCtx(session), BankAccountUID: bankUID } });
  return Number(r.Balance ?? 0);
}

export async function getBankDetail(session: Session, bankUID: number) {
  const r = await request('api/settings/getBankDetail', { query: { ...bankCtx(session), BankAccountUID: bankUID } });
  return (r.Data ?? {}) as Record<string, any>;
}

export async function saveBankDetail(session: Session, payload: Record<string, unknown>) {
  return request('api/settings/saveBankDetail', { body: { ...bankCtx(session), ...payload } });
}

export async function setCashOpeningBalance(session: Session, amount: number) {
  return request('api/settings/setCashOpeningBalance', { body: { ...bankCtx(session), OpeningBalance: amount } });
}

export async function setDefaultBank(session: Session, bankUID: number) {
  return request('api/settings/setDefaultBank', { body: { ...bankCtx(session), BankAccountUID: bankUID } });
}

export async function deleteBankDetail(session: Session, bankUID: number) {
  return request('api/settings/deleteBankDetail', { body: { ...bankCtx(session), BankAccountUID: bankUID } });
}

export async function transferFunds(session: Session, payload: Record<string, unknown>) {
  return request('api/settings/transferFunds', { body: { ...bankCtx(session), ...payload } });
}

/* Public IFSC directory the CI3 form uses; only the code is sent */
export async function lookupIfsc(ifsc: string) {
  const res = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`);
  if (!res.ok) return null;
  const d = await res.json();
  return d?.BANK ? { bank: String(d.BANK), branch: String(d.BRANCH ?? '') } : null;
}

export async function getGeneralSettingsData(session: Session) {
  const r = await request('api/settings/generalsettings', { query: { orgId: session.Org.OrgUID } });
  return {
    gen: (r.GenSettings ?? {}) as Record<string, any>,
    prod: (r.ProdSettings ?? {}) as Record<string, any>,
    trans: (r.TransSettings ?? {}) as Record<string, any>,
  };
}

export async function getPrefixConfigList(session: Session) {
  const r = await request('api/settings/getPrefixConfigList', { query: { orgId: session.Org.OrgUID } });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    modules: (r.Modules ?? {}) as Record<string, any>,
  };
}

export async function getThermalConfigList(session: Session) {
  const r = await request('api/settings/thermalconfig', { query: { orgId: session.Org.OrgUID } });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    transTypes: (r.TransTypes ?? {}) as Record<string, any>,
  };
}

export async function getReminderRules(session: Session) {
  try {
    const r = await request('api/reminders', { query: { orgId: session.Org.OrgUID } });
    return (r.rules ?? r.Data ?? []) as Array<Record<string, any>>;
  } catch {
    return [] as Array<Record<string, any>>;
  }
}

export async function getActivityLogPage(session: Session, pageNo = 1, search = '', rowLimit = 30) {
  const filter = search.trim() ? { Search: search.trim() } : {};
  const r = await request(`api/activitylog/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: JSON.stringify(filter) },
  });
  return {
    rows: (r.Data ?? []) as Array<Record<string, any>>,
    total: Number(r.TotalCount ?? 0),
  };
}

export type DriveItem = {
  uid: number;
  type: 'Folder' | 'File';
  name: string;
  size: number | null;
  mime: string | null;
  path: string | null;
  url: string | null;
  createdOn: string | null;
};

export type DriveBreadcrumb = {
  DriveItemUID: number;
  ItemName: string;
};

export async function getDrivePageData(session: Session) {
  const r = await request('api/mydrive/getPageData', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return {
    isAdmin: !!r.IsAdmin,
    currentUserUID: Number(r.CurrentUserUID ?? session.User.UserUID),
    quotaBytes: Number(r.QuotaBytes ?? 104857600),
    orgUsers: (r.OrgUsers ?? []) as Array<{ UserUID: number; FullName: string }>,
    cdnUrl: String(r.CdnUrl ?? ''),
  };
}

export async function getDriveItems(session: Session, parentUID = 0, viewUserUID?: number) {
  const r = await request('api/mydrive/getItems', {
    query: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      ParentUID: parentUID,
      ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
    },
  });
  return {
    items: (r.Items ?? []) as DriveItem[],
    breadcrumb: (r.Breadcrumb ?? []) as DriveBreadcrumb[],
    usedBytes: Number(r.UsedBytes ?? 0),
    quotaBytes: Number(r.QuotaBytes ?? 104857600),
  };
}

export async function createDriveFolder(
  session: Session,
  parentUID: number,
  folderName: string,
  viewUserUID?: number,
) {
  return request('api/mydrive/createFolder', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      ParentUID: parentUID,
      FolderName: folderName,
      ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
    },
  });
}

export async function uploadDriveFiles(
  session: Session,
  parentUID: number,
  files: LocalUploadFile[],
  viewUserUID?: number,
) {
  const fd = new FormData();
  appendFormPayload(fd, {
    orgId: session.Org.OrgUID,
    userId: session.User.UserUID,
    ParentUID: parentUID,
    ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
  });
  for (const f of files) {
    fd.append('Files', { uri: f.uri, name: f.name, type: f.mime } as any);
  }
  const r = await requestMultipart('api/mydrive/uploadFile', fd);
  return {
    added: Number(r.Added ?? 0),
    errors: (r.Errors ?? []) as string[],
    usedBytes: Number(r.UsedBytes ?? 0),
  };
}

export async function moveDriveItem(
  session: Session,
  driveItemUID: number,
  newParentUID: number,
  viewUserUID?: number,
) {
  return request('api/mydrive/moveItem', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      DriveItemUID: driveItemUID,
      NewParentUID: newParentUID,
      ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
    },
  });
}

export async function renameDriveItem(
  session: Session,
  driveItemUID: number,
  newName: string,
  viewUserUID?: number,
) {
  return request('api/mydrive/renameItem', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      DriveItemUID: driveItemUID,
      NewName: newName,
      ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
    },
  });
}

export async function deleteDriveItem(
  session: Session,
  driveItemUID: number,
  viewUserUID?: number,
) {
  const r = await request('api/mydrive/deleteItem', {
    body: {
      orgId: session.Org.OrgUID,
      userId: session.User.UserUID,
      DriveItemUID: driveItemUID,
      ...(viewUserUID && viewUserUID > 0 ? { ViewUserUID: viewUserUID } : {}),
    },
  });
  return {
    message: String(r.Message ?? 'Deleted.'),
    usedBytes: Number(r.UsedBytes ?? 0),
  };
}

/* ── Master CRUD: Customers, Vendors, Products ── */

function appendFormPayload(fd: FormData, obj: Record<string, unknown>) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      if (k === 'Tags' || k === 'CCEmails' || k === 'delBankData') {
        v.forEach((item) => fd.append(`${k}[]`, String(item)));
      } else {
        fd.append(k, JSON.stringify(v));
      }
    } else if (typeof v === 'object') {
      fd.append(k, JSON.stringify(v));
    } else {
      fd.append(k, String(v));
    }
  }
}

export async function saveCustomer(
  session: Session,
  payload: Record<string, unknown>,
  customerUID?: number,
  files?: LocalUploadFile[],
) {
  const isEdit = !!(customerUID && customerUID > 0);
  const path = isEdit ? 'api/customers/updateCustomerData' : 'api/customers/addCustomerData';
  const full = { ...ctx(session), ...(isEdit ? { CustomerUID: customerUID } : {}), ...payload };
  if (files && files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of files) {
      fd.append('CustAttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    }
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function getNextCustomerNumber(session: Session): Promise<string> {
  const r = await request('api/customers/getNextCustomerNumber', { query: { orgId: session.Org.OrgUID } });
  return String(r.CustomerNumber ?? '').trim();
}

export async function getNextVendorNumber(session: Session): Promise<string> {
  const r = await request('api/vendors/getNextVendorNumber', { query: { orgId: session.Org.OrgUID } });
  return String(r.VendorNumber ?? '').trim();
}

export async function getCustomerTags(session: Session): Promise<string[]> {
  const r = await request('api/customers/getCustomerTags', { query: { orgId: session.Org.OrgUID } });
  const raw = Array.isArray(r.Data) ? r.Data : (Array.isArray(r.Tags) ? r.Tags : []);
  return raw.map((t: any) => (typeof t === 'string' ? t : String(t?.Tag ?? t?.Name ?? ''))).filter(Boolean);
}

export async function getGroupsForDropdown(
  session: Session,
): Promise<Array<{ GroupUID: number; GroupName: string; GroupCode?: string | null; GroupType?: string | null }>> {
  const r = await request('api/customers/getGroupsForDropdown', { query: { orgId: session.Org.OrgUID } });
  const raw = Array.isArray(r.Groups) ? r.Groups : [];
  return raw.map((g: any) => ({
    GroupUID: Number(g?.GroupUID ?? 0),
    GroupName: String(g?.GroupName ?? ''),
    GroupCode: g?.GroupCode ?? null,
    GroupType: g?.GroupType ?? null,
  })).filter((g) => g.GroupUID > 0 && g.GroupName);
}

/* ── Role Module Actions & Tabs (matches CI3 MY_Controller::_loadRoleModuleActions / _loadRoleTabs) ── */
export async function getRoleModuleActions(
  session: Session,
  moduleUID: number,
): Promise<Record<string, number>> {
  const roleUID = Number(session.User.RoleUID ?? 0);
  if (!roleUID || !moduleUID) return {};
  const r = await request('api/roles/getModuleActions', {
    query: { orgId: session.Org.OrgUID, RoleUID: roleUID, ModuleUID: moduleUID },
  });
  const rows = Array.isArray(r.Data) ? r.Data : [];
  const map: Record<string, number> = {};
  for (const row of rows) {
    const code = String(row?.ActionCode ?? '').trim().toLowerCase();
    if (code) map[code] = Number(row?.IsEnabled ?? 0);
  }
  return map;
}

export async function getRoleTabs(
  session: Session,
  moduleUID: number,
): Promise<Record<string, number>> {
  const roleUID = Number(session.User.RoleUID ?? 0);
  if (!roleUID || !moduleUID) return {};
  const r = await request('api/roles/getRoleTabs', {
    query: { orgId: session.Org.OrgUID, RoleUID: roleUID, ModuleUID: moduleUID },
  });
  const rows = Array.isArray(r.Data) ? r.Data : [];
  const map: Record<string, number> = {};
  for (const row of rows) {
    const key = String(row?.TabKey ?? '').trim().toLowerCase();
    if (key) map[key] = Number(row?.CanView ?? 0);
  }
  return map;
}

export async function deleteCustomer(session: Session, customerUID: number) {
  return request('api/customers/deleteCustomerData', {
    body: { ...ctx(session), CustomerUID: customerUID },
  });
}

export async function toggleCustomerStatus(session: Session, customerUID: number, isActive: 0 | 1) {
  return request('api/customers/toggleCustomerStatus', {
    body: { ...ctx(session), CustomerUID: customerUID, IsActive: isActive },
  });
}

/* ── Customer Groups ── */
export type CustomerGroupRow = {
  GroupUID: number | string;
  GroupCode?: string | null;
  GroupName: string;
  GroupType?: string | null;
  ContactPerson?: string | null;
  Mobile?: string | null;
  Email?: string | null;
  IsActive?: number | string;
  MemberCount?: number | string;
  PrimaryName?: string | null;
  TotalReceivable?: number | string;
  TotalPayable?: number | string;
};

export type CustomerGroupMember = {
  CustomerUID: number | string;
  Name: string;
  Area?: string | null;
  MobileNumber?: string | null;
  IsGroupPrimary?: number | string;
  Balance?: number | string;
  BalanceType?: string | null;
};

export type CustomerGroupDetail = {
  Data: Record<string, any>;
  Members: CustomerGroupMember[];
  Overview: { MemberCount?: number; TotalReceivable?: number; TotalPayable?: number } | null;
};

export async function getGroupsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: { IsActive?: number; GroupType?: string[] } = {},
) {
  const filter = {
    SortBy: 'CreatedOn',
    ...extraFilter,
    ...(search.trim() ? { SearchAllData: search.trim() } : {}),
  };
  const r = await request(`api/customers/getGroupsData/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as CustomerGroupRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    stats: (r.Stats ?? {}) as Record<string, number>,
  };
}

export async function getGroupDetail(session: Session, groupUID: number): Promise<CustomerGroupDetail> {
  const r = await request(`api/customers/getGroupDetail/${groupUID}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return {
    Data: (r.Data ?? {}) as Record<string, any>,
    Members: (r.Members ?? []) as CustomerGroupMember[],
    Overview: (r.Overview ?? null) as CustomerGroupDetail['Overview'],
  };
}

export async function getGroupTypes(): Promise<string[]> {
  const r = await request('api/customers/getGroupTypes');
  const raw = Array.isArray(r.Data) ? r.Data : [];
  return raw.map((it: any) => (typeof it === 'string' ? it : String(it?.TypeName ?? it?.Name ?? it ?? ''))).filter(Boolean);
}

export async function saveGroup(session: Session, payload: Record<string, unknown>, groupUID?: number) {
  const isEdit = !!(groupUID && groupUID > 0);
  const path = isEdit ? 'api/customers/updateGroupData' : 'api/customers/addGroupData';
  return request(path, {
    body: { ...ctx(session), ...(isEdit ? { GroupUID: groupUID } : {}), ...payload },
  });
}

export async function deleteGroup(session: Session, groupUID: number) {
  return request('api/customers/deleteGroup', {
    body: { ...ctx(session), GroupUID: groupUID },
  });
}

export async function toggleGroupStatus(session: Session, groupUID: number, isActive: 0 | 1) {
  return request('api/customers/toggleGroupStatus', {
    query: { ...ctx(session), GroupUID: groupUID, IsActive: isActive },
  });
}

/* ── Vendor Groups ── */
export async function getVendorGroupsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: { IsActive?: number; GroupType?: string[] } = {},
) {
  const filter = {
    SortBy: 'CreatedOn',
    ...extraFilter,
    ...(search.trim() ? { SearchAllData: search.trim() } : {}),
  };
  const r = await request(`api/vendors/getGroupsData/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return {
    rows: (r.Data ?? []) as CustomerGroupRow[],
    total: Number(r.TotalCount ?? 0),
    pageNo: Number(r.PageNo ?? pageNo),
    stats: (r.Stats ?? {}) as Record<string, number>,
  };
}

export async function getVendorGroupDetail(session: Session, groupUID: number): Promise<CustomerGroupDetail> {
  const r = await request(`api/vendors/getGroupDetail/${groupUID}`, {
    query: { orgId: session.Org.OrgUID },
  });
  return {
    Data: (r.Data ?? {}) as Record<string, any>,
    Members: (r.Members ?? []) as CustomerGroupMember[],
    Overview: (r.Overview ?? null) as CustomerGroupDetail['Overview'],
  };
}

export async function getVendorGroupTypes(): Promise<string[]> {
  const r = await request('api/vendors/getGroupTypes');
  const raw = Array.isArray(r.Data) ? r.Data : [];
  return raw.map((it: any) => (typeof it === 'string' ? it : String(it?.TypeName ?? it?.Name ?? it ?? ''))).filter(Boolean);
}

export async function saveVendorGroup(session: Session, payload: Record<string, unknown>, groupUID?: number) {
  const isEdit = !!(groupUID && groupUID > 0);
  const path = isEdit ? 'api/vendors/updateGroupData' : 'api/vendors/addGroupData';
  return request(path, {
    body: { ...ctx(session), ...(isEdit ? { GroupUID: groupUID } : {}), ...payload },
  });
}

export async function deleteVendorGroup(session: Session, groupUID: number) {
  return request('api/vendors/deleteGroup', {
    body: { ...ctx(session), GroupUID: groupUID },
  });
}

export async function toggleVendorGroupStatus(session: Session, groupUID: number, isActive: 0 | 1) {
  return request('api/vendors/toggleGroupStatus', {
    body: { ...ctx(session), GroupUID: groupUID, IsActive: isActive },
  });
}

export async function saveVendor(
  session: Session,
  payload: Record<string, unknown>,
  vendorUID?: number,
  files?: LocalUploadFile[],
) {
  const isEdit = !!(vendorUID && vendorUID > 0);
  const path = isEdit ? 'api/vendors/updateVendorData' : 'api/vendors/addVendorData';
  const full = { ...ctx(session), ...(isEdit ? { VendorUID: vendorUID } : {}), ...payload };
  if (files && files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of files) {
      fd.append('VendAttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    }
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function deleteVendor(session: Session, vendorUID: number) {
  return request('api/vendors/deleteVendorData', {
    body: { ...ctx(session), VendorUID: vendorUID },
  });
}

export async function toggleVendorStatus(session: Session, vendorUID: number, isActive: 0 | 1) {
  return request('api/vendors/toggleVendorStatus', {
    body: { ...ctx(session), VendorUID: vendorUID, IsActive: isActive },
  });
}

export type ProductDropdowns = {
  primaryUnit: Array<Record<string, any>>;
  discType: Array<Record<string, any>>;
  prodType: Array<Record<string, any>>;
  prodTax: Array<Record<string, any>>;
  taxDetails: Array<Record<string, any>>;
  categories: Array<Record<string, any>>;
  brands: Array<Record<string, any>>;
};

export async function getProductDropdowns(session: Session): Promise<ProductDropdowns> {
  const r = await request('api/products/getDropdownCache', {
    body: { orgId: session.Org.OrgUID },
  });
  const d = (r.Data ?? {}) as Record<string, any>;
  return {
    primaryUnit: Array.isArray(d.primaryUnit) ? d.primaryUnit : [],
    discType: Array.isArray(d.discType) ? d.discType : [],
    prodType: Array.isArray(d.prodType) ? d.prodType : [],
    prodTax: Array.isArray(d.prodTax) ? d.prodTax : [],
    taxDetails: Array.isArray(d.taxDetails) ? d.taxDetails : [],
    categories: Array.isArray(d.categories) ? d.categories : [],
    brands: Array.isArray(d.brands) ? d.brands : [],
  };
}

export async function getProductProfileTab(
  session: Session,
  productUID: number,
  tab: 'overview' | 'transactions' | 'stock' | 'history',
): Promise<ApiResult> {
  return request(`api/products/getProductProfileTab/${productUID}/${tab}`, {
    query: { orgId: session.Org.OrgUID },
  });
}

export async function saveProduct(
  session: Session,
  payload: Record<string, unknown>,
  productUID?: number,
  files?: LocalUploadFile[],
) {
  const isEdit = !!(productUID && productUID > 0);
  const path = isEdit ? 'api/products/updateProductData' : 'api/products/addProductData';
  const full = { ...ctx(session), ...(isEdit ? { ProductUID: productUID } : {}), ...payload };
  if (files && files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of files) {
      fd.append('ProdAttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    }
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function toggleProductStatus(session: Session, productUID: number, isActive: 0 | 1) {
  return request('api/products/toggleProductStatus', {
    body: { ...ctx(session), ProductUID: productUID, IsActive: isActive },
  });
}

export async function deleteProduct(session: Session, productUID: number) {
  return request('api/products/deleteProductDetails', {
    body: { ...ctx(session), ProductUID: productUID },
  });
}

/* ── Product Sub-Tabs: Groups (Combos), Price Lists, Categories, Brands, Sizes ── */

export async function getProductEntityAttachments(
  session: Session,
  entityType: 'Product' | 'Category' | 'Brand',
  entityUID: number,
): Promise<Array<Record<string, any>>> {
  const r = await request('api/products/getAttachments', {
    query: { orgId: session.Org.OrgUID, EntityType: entityType, EntityUID: entityUID },
  });
  return Array.isArray(r.Attachments) ? r.Attachments : [];
}

/* 1. Groups (Combos) */
export async function getProductGroupsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Record<string, unknown> = {},
) {
  const filter = { ...extraFilter, ...(search.trim() ? { SearchAllData: search.trim() } : {}) };
  const r = await request(`api/products/getGroupList/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return { rows: (r.Data ?? []) as Array<Record<string, any>>, total: Number(r.TotalCount ?? 0), pageNo: Number(r.PageNo ?? pageNo) };
}

export async function getComboDetail(session: Session, comboUID: number) {
  const r = await request('api/products/retrieveComboDetails', {
    query: { orgId: session.Org.OrgUID, ComboUID: comboUID },
  });
  return { Data: (r.Data ?? {}) as Record<string, any>, Components: (r.Components ?? []) as Array<Record<string, any>> };
}

export async function searchItemsForBOM(session: Session, search = '') {
  const r = await request('api/products/getItemsForBOM', {
    query: { orgId: session.Org.OrgUID, ...(search.trim() ? { search: search.trim() } : {}) },
  });
  return Array.isArray(r.Items) ? (r.Items as Array<Record<string, any>>) : [];
}

export async function saveComboItem(session: Session, payload: Record<string, unknown>, comboUID?: number) {
  const isEdit = !!(comboUID && comboUID > 0);
  const path = isEdit ? 'api/products/editComboItem' : 'api/products/addComboItem';
  return request(path, { body: { ...ctx(session), ...(isEdit ? { ComboUID: comboUID } : {}), ...payload } });
}

/* 2. Price Lists */
export async function getProductPriceListsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Record<string, unknown> = {},
) {
  const filter = { ...extraFilter, ...(search.trim() ? { SearchAllData: search.trim() } : {}) };
  const r = await request(`api/products/getPriceListData/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return { rows: (r.Data ?? []) as Array<Record<string, any>>, total: Number(r.TotalCount ?? 0), pageNo: Number(r.PageNo ?? pageNo) };
}

export async function getPriceListForEdit(session: Session, uid: number) {
  const r = await request('api/products/getPriceListForEdit', {
    query: { orgId: session.Org.OrgUID, uid },
  });
  return (r.Data ?? r) as Record<string, any>;
}

export async function getPriceListVariants(session: Session, productUID: number) {
  const r = await request('api/products/getProductVariantsForPricelist', {
    query: { orgId: session.Org.OrgUID, ProductUID: productUID },
  });
  return ((r.Variants ?? []) as Array<Record<string, any>>).map((v) => ({
    uid: Number(v.VariantUID),
    label: [v.BrandName, v.SizeName].filter(Boolean).join(' / ') || `Variant #${v.VariantUID}`,
  }));
}

export async function savePriceList(session: Session, payload: Record<string, unknown>) {
  return request('api/products/savePriceList', { body: { ...ctx(session), ...payload } });
}

export async function deletePriceList(session: Session, priceListUID: number) {
  return request('api/products/deletePriceList', { body: { ...ctx(session), PriceListUID: priceListUID } });
}

/* 3. Categories */
export async function getCategoriesPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Record<string, unknown> = {},
) {
  const filter = { ...extraFilter, ...(search.trim() ? { SearchAllData: search.trim() } : {}) };
  const r = await request(`api/products/getCategoryList/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return { rows: (r.Data ?? []) as Array<Record<string, any>>, total: Number(r.TotalCount ?? 0), pageNo: Number(r.PageNo ?? pageNo) };
}

export async function getProductsByCategory(session: Session, categoryUID: number) {
  const r = await request('api/products/getProductsByCategory', {
    query: { orgId: session.Org.OrgUID, CategoryUID: categoryUID },
  });
  return Array.isArray(r.Products) ? (r.Products as Array<Record<string, any>>) : [];
}

export async function saveCategory(
  session: Session,
  payload: Record<string, unknown>,
  categoryUID?: number,
  files?: LocalUploadFile[],
) {
  const isEdit = !!(categoryUID && categoryUID > 0);
  const path = isEdit ? 'api/products/updateCategoryDetails' : 'api/products/addCategoryDetails';
  const full = { ...ctx(session), ...(isEdit ? { CategoryUID: categoryUID } : {}), ...payload };
  if (files && files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of files) fd.append('CatgAttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function deleteCategory(session: Session, categoryUID: number) {
  return request('api/products/deleteCategoryDetails', { body: { ...ctx(session), CategoryUID: categoryUID } });
}

/* 4. Brands */
export async function getBrandsPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Record<string, unknown> = {},
) {
  const filter = { ...extraFilter, ...(search.trim() ? { SearchAllData: search.trim() } : {}) };
  const r = await request(`api/products/getBrandList/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return { rows: (r.Data ?? []) as Array<Record<string, any>>, total: Number(r.TotalCount ?? 0), pageNo: Number(r.PageNo ?? pageNo) };
}

export async function saveBrand(
  session: Session,
  payload: Record<string, unknown>,
  brandUID?: number,
  files?: LocalUploadFile[],
) {
  const isEdit = !!(brandUID && brandUID > 0);
  const path = isEdit ? 'api/products/updateBrandDetails' : 'api/products/addBrandDetails';
  const full = { ...ctx(session), ...(isEdit ? { BrandUID: brandUID } : {}), ...payload };
  if (files && files.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of files) fd.append('BrandAttachFiles[]', { uri: f.uri, name: f.name, type: f.mime } as any);
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function deleteBrand(session: Session, brandUID: number) {
  return request('api/products/deleteBrandDetails', { body: { ...ctx(session), BrandUID: brandUID } });
}

/* 5. Sizes */
export async function getSizesPage(
  session: Session,
  pageNo: number,
  search = '',
  rowLimit = 25,
  extraFilter: Record<string, unknown> = {},
) {
  const filter = { ...extraFilter, ...(search.trim() ? { SearchAllData: search.trim() } : {}) };
  const r = await request(`api/products/getSizeList/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, Filter: filter },
  });
  return { rows: (r.Data ?? []) as Array<Record<string, any>>, total: Number(r.TotalCount ?? 0), pageNo: Number(r.PageNo ?? pageNo) };
}

export async function saveSize(session: Session, payload: Record<string, unknown>, sizeUID?: number) {
  const isEdit = !!(sizeUID && sizeUID > 0);
  const path = isEdit ? 'api/products/updateSizeDetails' : 'api/products/addSizeDetails';
  return request(path, { body: { ...ctx(session), ...(isEdit ? { SizeUID: sizeUID } : {}), ...payload } });
}

export async function deleteSize(session: Session, sizeUID: number) {
  return request('api/products/deleteSizeDetails', { body: { ...ctx(session), SizeUID: sizeUID } });
}

/* ── Plan B Modules: Notifications, Todos, Packing Lists, Cost Centers, Profile ── */

/* 1. Notifications */
export async function getNotificationCount(): Promise<number> {
  const r = await request('api/notifications/count');
  return Number(r.count ?? 0);
}

export async function getNotificationsList(limit = 100): Promise<Array<Record<string, any>>> {
  const r = await request('api/notifications', { query: { limit } });
  return Array.isArray(r.items) ? (r.items as Array<Record<string, any>>) : [];
}

export async function markNotificationRead(id: number) {
  return request(`api/notifications/${id}/read`, { method: 'POST', body: {} });
}

export async function markAllNotificationsRead() {
  return request('api/notifications/read-all', { method: 'POST', body: {} });
}

/* 2. Todos / Tasks */
export async function getTodoStats(session: Session): Promise<Record<string, number>> {
  const r = await request('api/todos/getStats', { query: { orgId: session.Org.OrgUID, userId: session.User.UserUID } });
  return (r.Data ?? {}) as Record<string, number>;
}

export async function getTodosPage(
  session: Session,
  pageNo: number,
  filter: { Tab?: string; Priority?: string; MyOnly?: boolean; Search?: string } = {},
  rowLimit = 25,
) {
  const r = await request(`api/todos/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, RowLimit: rowLimit, Filter: filter },
  });
  const d = r.Data;
  const rows = Array.isArray(d) ? d : (Array.isArray(d?.Rows) ? d.Rows : (Array.isArray(d?.Data) ? d.Data : []));
  const total = Number(d?.TotalCount ?? rows.length);
  return { rows: rows as Array<Record<string, any>>, total };
}

export async function getTodoAssignees(session: Session): Promise<Array<Record<string, any>>> {
  const r = await request('api/todos/getPageData', { query: { orgId: session.Org.OrgUID } });
  const d = r.Data;
  return Array.isArray(d?.Users) ? d.Users : (Array.isArray(d) ? d : []);
}

export async function saveTodo(session: Session, payload: Record<string, unknown>) {
  return request('api/todos/save', { body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload } });
}

export async function changeTodoStatus(session: Session, todoUID: number, status: string) {
  return request('api/todos/changeStatus', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, TodoUID: todoUID, Status: status },
  });
}

export async function deleteTodo(session: Session, todoUID: number) {
  return request('api/todos/delete', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, TodoUID: todoUID },
  });
}

/* 3. Packing Lists */
export async function getPackingListsPageData(session: Session): Promise<Array<Record<string, any>>> {
  const r = await request('api/packinglists/getPageData', { query: { orgId: session.Org.OrgUID } });
  return Array.isArray(r.PLList) ? (r.PLList as Array<Record<string, any>>) : [];
}

export async function getPackingListFormData(session: Session, transUID: number) {
  const r = await request('api/packinglists/getFormData', { query: { orgId: session.Org.OrgUID, TransUID: transUID } });
  return r as { SrcHeader?: Record<string, any>; SrcItems?: Array<Record<string, any>>; PL?: Record<string, any> | null; PLItems?: Array<Record<string, any>> };
}

/* 4. Cost Centers */
export async function getCostCentersPage(session: Session, pageNo = 1, search = '', rowLimit = 25) {
  const r = await request(`api/cost-centers/getPageDetails/${pageNo}`, {
    query: { orgId: session.Org.OrgUID, RowLimit: rowLimit, ...(search.trim() ? { SearchAllData: search.trim() } : {}) },
  });
  const rows = Array.isArray(r.Data) ? r.Data : (Array.isArray(r.Rows) ? r.Rows : []);
  return { rows: rows as Array<Record<string, any>>, total: Number(r.TotalCount ?? rows.length) };
}

export async function getCostCenterReport(session: Session, from?: string, to?: string) {
  const r = await request('api/cost-centers/getReport', {
    query: { orgId: session.Org.OrgUID, ...(from ? { from } : {}), ...(to ? { to } : {}) },
  });
  return Array.isArray(r.rows) ? (r.rows as Array<Record<string, any>>) : [];
}

export async function saveCostCenter(session: Session, payload: Record<string, unknown>) {
  return request('api/cost-centers/save', { body: { ...ctx(session), ...payload } });
}

export async function toggleCostCenter(session: Session, costCenterUID: number, isActive: 0 | 1) {
  return request('api/cost-centers/toggle', { body: { ...ctx(session), CostCenterUID: costCenterUID, IsActive: isActive } });
}

export async function setDefaultCostCenter(session: Session, costCenterUID: number) {
  return request('api/cost-centers/setDefault', { body: { ...ctx(session), CostCenterUID: costCenterUID } });
}

export async function deleteCostCenter(session: Session, costCenterUID: number) {
  return request('api/cost-centers/delete', { body: { ...ctx(session), CostCenterUID: costCenterUID } });
}

/* 5. Profile (full CI3 parity — Personal, Work, Addresses, Emergency, Docs, Signatures, Bank, Expenses, Edu/Exp) */
export async function getProfileDetails(session: Session) {
  const r = await request('api/profile/getProfileDetails', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return r as Record<string, any>;
}

export async function updateProfileDetails(
  session: Session,
  payload: Record<string, unknown>,
  photoFile?: LocalUploadFile | null,
) {
  const full = { orgId: session.Org.OrgUID, userId: session.User.UserUID, userUid: session.User.UserUID, ...payload };
  if (photoFile) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    fd.append('UploadImage', { uri: photoFile.uri, name: photoFile.name, type: photoFile.mime } as any);
    return requestMultipart('api/profile/updateProfileDetails', fd);
  }
  return request('api/profile/updateProfileDetails', { body: full });
}

export async function saveProfileWorkInfo(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveProfileWorkInfo', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function saveProfileAddress(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveProfileAddress', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function saveProfileAttachment(session: Session, file: LocalUploadFile, docType: string) {
  const fd = new FormData();
  appendFormPayload(fd, { orgId: session.Org.OrgUID, userId: session.User.UserUID, DocType: docType || 'General' });
  fd.append('AttachFile', { uri: file.uri, name: file.name, type: file.mime } as any);
  return requestMultipart('api/profile/saveProfileAttachment', fd);
}

export async function deleteProfileAttachment(session: Session, attachUID: number) {
  return request('api/profile/deleteProfileAttachment', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, AttachUID: attachUID },
  });
}

export async function getProfileSignatures(session: Session): Promise<Record<string, any>[]> {
  const r = await request('api/profile/getSignatureList', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return Array.isArray(r.Data) ? r.Data : [];
}

export async function saveProfileSignature(
  session: Session,
  payload: Record<string, unknown>,
  file?: LocalUploadFile | null,
  isUpdate = false,
) {
  const path = isUpdate ? 'api/profile/updateSignature' : 'api/profile/saveSignature';
  const full = { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload };
  if (file) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    fd.append('SignatureImage', { uri: file.uri, name: file.name, type: file.mime } as any);
    return requestMultipart(path, fd);
  }
  return request(path, { body: full });
}

export async function deleteProfileSignature(session: Session, signatureUID: number) {
  return request('api/profile/deleteSignature', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, SignatureUID: signatureUID },
  });
}

export async function setDefaultProfileSignature(session: Session, signatureUID: number) {
  return request('api/profile/setDefaultSignature', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, SignatureUID: signatureUID },
  });
}

export async function getProfileEmergencyContacts(session: Session): Promise<Record<string, any>[]> {
  const r = await request('api/profile/getEmergencyContacts', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return Array.isArray(r.Contacts) ? r.Contacts : [];
}

export async function saveProfileEmergencyContact(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveEmergencyContact', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function deleteProfileEmergencyContact(session: Session, emgContactUID: number) {
  return request('api/profile/deleteEmergencyContact', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, EmgContactUID: emgContactUID },
  });
}

export async function setPrimaryProfileContact(session: Session, emgContactUID: number) {
  return request('api/profile/setPrimaryContact', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, EmgContactUID: emgContactUID },
  });
}

export async function getProfileBankDetails(session: Session): Promise<Record<string, any> | null> {
  const r = await request('api/profile/getBankDetails', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return (r.Data ?? null) as Record<string, any> | null;
}

export async function saveProfileBankDetails(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveBankDetails', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function getProfileEduExp(session: Session): Promise<{ education: Record<string, any>[]; experience: Record<string, any>[] }> {
  const r = await request('api/profile/getEduExp', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return {
    education: Array.isArray(r.Education) ? r.Education : [],
    experience: Array.isArray(r.Experience) ? r.Experience : [],
  };
}

export async function saveProfileEducation(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveEducation', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function deleteProfileEducation(session: Session, eduUID: number) {
  return request('api/profile/deleteEducation', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, EduUID: eduUID },
  });
}

export async function saveProfileExperience(session: Session, payload: Record<string, unknown>) {
  return request('api/profile/saveExperience', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload },
  });
}

export async function deleteProfileExperience(session: Session, expUID: number) {
  return request('api/profile/deleteExperience', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ExpUID: expUID },
  });
}

export async function getProfileExpenses(session: Session): Promise<Record<string, any>[]> {
  const r = await request('api/profile/getExpenses', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID },
  });
  return Array.isArray(r.Data) ? r.Data : [];
}

export async function saveProfileExpense(
  session: Session,
  payload: Record<string, unknown>,
  receipts?: LocalUploadFile[],
) {
  const full = { orgId: session.Org.OrgUID, userId: session.User.UserUID, ...payload };
  if (receipts && receipts.length > 0) {
    const fd = new FormData();
    appendFormPayload(fd, full);
    for (const f of receipts) {
      fd.append('Receipts', { uri: f.uri, name: f.name, type: f.mime } as any);
    }
    return requestMultipart('api/profile/saveExpense', fd);
  }
  return request('api/profile/saveExpense', { body: full });
}

export async function deleteProfileExpense(session: Session, expenseUID: number) {
  return request('api/profile/deleteExpense', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ExpenseUID: expenseUID },
  });
}

export async function getProfileExpenseAttachments(session: Session, expenseUID: number): Promise<Record<string, any>[]> {
  const r = await request('api/profile/getExpenseAttachments', {
    query: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ExpenseUID: expenseUID },
  });
  return Array.isArray(r.Attachments) ? r.Attachments : [];
}

export async function deleteProfileExpenseAttachment(session: Session, expenseUID: number, attachUID: number) {
  return request('api/profile/deleteExpenseAttachment', {
    body: { orgId: session.Org.OrgUID, userId: session.User.UserUID, ExpenseUID: expenseUID, AttachUID: attachUID },
  });
}

/* 6. User Preferences (Users.UserPreferencesTbl — org / branch / user / key) */
export async function getUserPreferences(session: Session): Promise<Record<string, string>> {
  const r = await request('api/userpreferences/getAll', {
    query: { orgId: session.Org.OrgUID, branchId: session.Org.BranchUID || 1, userId: session.User.UserUID },
  });
  return (r.Preferences ?? {}) as Record<string, string>;
}

export async function saveUserPreference(session: Session, key: string, value: string) {
  return request('api/userpreferences/save', {
    body: {
      orgId: session.Org.OrgUID,
      branchId: session.Org.BranchUID || 1,
      userId: session.User.UserUID,
      PreferenceKey: key,
      PreferenceValue: value,
    },
  });
}

/* 7. Support Ticket System (separate `Support` DB — `api/support/*`) */
export type SupportTicketStatus = 'Open' | 'InProgress' | 'WaitingOnUser' | 'Resolved' | 'Closed';
export type SupportTicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type SupportTicketCategory = 'Bug' | 'Question' | 'Billing' | 'Feature' | 'DataSync' | 'Printing' | 'Access' | 'Other';

export type SupportAttachment = {
  AttachUID: number;
  MessageUID: number | null;
  FileName: string;
  FileType: string;
  FileSize: number;
  Url: string;
};

export type SupportMessage = {
  MessageUID: number;
  SenderUserUID: number;
  SenderName: string;
  SenderType: 'User' | 'Support' | 'System';
  IsInternalNote?: number;
  Message: string;
  CreatedOn: string;
  Attachments?: SupportAttachment[];
};

export type SupportTicket = {
  Images?: { url: string; name: string }[];
  TicketUID: number;
  TicketNumber: string;
  ModuleKey: string;
  Category: SupportTicketCategory;
  Priority: SupportTicketPriority;
  Status: SupportTicketStatus;
  Source?: string;
  Subject: string;
  Description: string;
  CreatedByUserUID?: number;
  CreatedByName?: string;
  AssignedToName?: string | null;
  UnreadByUser?: number;
  ReplyCount?: number;
  SatisfactionRating?: number | null;
  SatisfactionComment?: string | null;
  ParentTicketUID?: number | null;
  MergedIntoTicketUID?: number | null;
  ClosedOn?: string | null;
  FirstResponseDueOn?: string | null;
  ResolutionDueOn?: string | null;
  LastReplyOn?: string | null;
  CreatedOn: string;
};

export type SupportStats = {
  All: number;
  Open: number;
  InProgress: number;
  WaitingOnUser: number;
  Resolved: number;
  Closed: number;
  Unread: number;
};

export async function getSupportTickets(
  _session: Session,
  params: { status?: string; priority?: string; moduleKey?: string; search?: string; pageNo?: number; rowLimit?: number } = {},
) {
  const r = await request('api/support/list', {
    query: {
      status: params.status || 'All',
      priority: params.priority || 'All',
      ...(params.moduleKey ? { moduleKey: params.moduleKey } : {}),
      ...(params.search ? { search: params.search } : {}),
      pageNo: params.pageNo || 1,
      rowLimit: params.rowLimit || 30,
    },
  });
  return {
    rows: (r.Data ?? []) as SupportTicket[],
    total: Number(r.Total ?? 0),
    stats: (r.Stats ?? { All: 0, Open: 0, InProgress: 0, WaitingOnUser: 0, Resolved: 0, Closed: 0, Unread: 0 }) as SupportStats,
  };
}

export async function getSupportTicketDetail(_session: Session, ticketUID: number) {
  const r = await request(`api/support/detail/${ticketUID}`);
  return {
    ticket: r.Ticket as SupportTicket,
    attachments: (r.Attachments ?? []) as SupportAttachment[],
    messages: (r.Messages ?? []) as SupportMessage[],
    events: (r.Events ?? []) as Array<Record<string, any>>,
  };
}

const SUPPORT_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** The type the server will accept for this file, or null if it is not allowed. */
export function supportFileType(file: LocalUploadFile): string | null {
  if (Object.values(SUPPORT_MIME_BY_EXT).includes(file.mime)) return file.mime;
  return SUPPORT_MIME_BY_EXT[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

/* PUT the raw file to its signed link. XHR can stream a local `uri` on the phone. */
async function putSupportFile(url: string, file: LocalUploadFile, type: string): Promise<void> {
  const body: any = Platform.OS === 'web' ? await (await fetch(file.uri)).blob() : { uri: file.uri };
  await new Promise<void>((resolve, reject) => {
    const failed = () => reject(new ApiError(`Could not upload ${file.name}. Please try again.`));
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', type);
    xhr.timeout = 60000;
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : failed());
    xhr.onerror = failed;
    xhr.ontimeout = failed;
    xhr.send(body);
  });
}

async function uploadSupportFiles(files: LocalUploadFile[] = []) {
  if (!files.length) return [];
  const requested = files.map((f) => ({ fileName: f.name, fileType: supportFileType(f) ?? f.mime, fileSize: Math.max(1, f.size || 1) }));
  const r = await request('api/support/presignUpload', { body: { Files: requested } });
  const uploads = (r.Uploads ?? []) as Array<{ objectKey: string; uploadUrl: string; fileName: string; fileType: string }>;
  await Promise.all(uploads.map((u, i) => putSupportFile(u.uploadUrl, files[i], u.fileType)));
  return uploads.map((u) => ({ objectKey: u.objectKey, fileName: u.fileName, fileType: u.fileType }));
}

export async function createSupportTicket(
  _session: Session,
  payload: {
    ClientRequestId?: string;
    ParentTicketUID?: number;
    ModuleKey: string;
    Category: SupportTicketCategory;
    Priority: SupportTicketPriority;
    Subject: string;
    Description: string;
    DiagnosticsJson?: string;
  },
  files?: LocalUploadFile[],
) {
  const Attachments = await uploadSupportFiles(files);
  return request('api/support/create', { body: { Source: 'Mobile', ...payload, Attachments } });
}

export async function replySupportTicket(
  _session: Session,
  ticketUID: number,
  message: string,
  files?: LocalUploadFile[],
) {
  const Attachments = await uploadSupportFiles(files);
  return request('api/support/reply', { body: { TicketUID: ticketUID, Message: message, Attachments } });
}

export async function updateSupportTicketStatus(
  _session: Session,
  ticketUID: number,
  status: SupportTicketStatus,
) {
  return request('api/support/updateStatus', { body: { TicketUID: ticketUID, Status: status } });
}

export async function rateSupportTicket(
  _session: Session,
  ticketUID: number,
  rating: number,
  comment?: string,
) {
  return request('api/support/rate', { body: { TicketUID: ticketUID, Rating: rating, ...(comment ? { Comment: comment } : {}) } });
}
