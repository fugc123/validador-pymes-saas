export interface MerchantRow {
  id: string;
  name: string;
  slug: string;
  webhook_secret: string;
  status: 'active' | 'suspended' | 'pending';
  catalog_theme?: string;
  is_fair_organizer?: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface FairRow {
  id: string;
  tenant_id: string;
  title: string;
  slug: string;
  description: string | null;
  dates_json: string;
  booking_pricing_mode: 'both_days_pack' | 'per_day';
  default_stand_price: number;
  grid_rows: number;
  grid_cols: number;
  cells_json: string;
  categories_json: string;
  hold_minutes: number;
  status: 'open' | 'closed';
  created_at: Date;
  updated_at: Date;
}

export interface FairReservationRow {
  id: string;
  fair_id: string;
  tenant_id: string;
  cell_id: string;
  cell_label: string;
  reserved_dates_json: string;
  expected_amount: number;
  reported_amount: number | null;
  payer_name: string | null;
  customer_phone: string | null;
  brand_name: string | null;
  category_name: string | null;
  products_description: string | null;
  status: 'hold' | 'confirmed' | 'cancelled' | 'expired';
  hold_token: string;
  expires_at: Date;
  transfer_id: string | null;
  confirmed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  is_super_admin: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface MerchantMembershipRow {
  id: string;
  user_id: string;
  merchant_id: string;
  role: 'MERCHANT_OWNER' | 'CASHIER';
  is_active: boolean;
  created_at: Date;
}

export interface SifenOnboardingRequestRow {
  tenant_id: string;
  ruc: string;
  dv: string;
  razon_social: string;
  nombre_fantasia: string;
  tipo_contribuyente: number;
  timbrado: string;
  fecha_inicio_timbrado: string;
  establecimiento: string;
  punto_expedicion: string;
  direccion: string;
  telefono: string;
  email: string;
  actividad_economica_codigo: string;
  actividad_economica_desc: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface TransferRow {
  id: string;
  tenant_id: string;
  operation_id: string;
  receipt_number: string | null;
  operation_date: string;
  payer_name: string;
  payer_account: string | null;
  payer_bank: string | null;
  currency: string;
  amount: number;
  credit_account: string | null;
  concept: string | null;
  raw_body: string | null;
  status: 'pending' | 'claimed' | 'expired';
  claimed_at: Date | null;
  claimed_by_user_id: string | null;
  created_at: Date;
}

export interface SubscriptionRow {
  id: string;
  tenant_id: string;
  status: 'trial' | 'active' | 'past_due' | 'cancelled';
  current_period_end: Date;
  external_customer_id: string | null;
  external_subscription_id: string | null;
  created_at: Date;
}

export interface MerchantRequestRow {
  id: string;
  business_name: string;
  owner_name: string;
  email: string;
  phone: string;
  city: string;
  status: 'requested' | 'approved' | 'rejected';
  created_at: Date;
}

export interface CatalogItemRow {
  id: string;
  tenant_id: string;
  item_type: 'product' | 'service';
  name: string;
  description: string | null;
  price: number;
  stock: number | null;
  image_url: string | null;
  discount_percent: number;
  discount_type: 'none' | 'hours' | 'days';
  discount_ends_at: Date | null;
  discount_days: string | null;
  is_active: boolean;
  booking_enabled: boolean;
  booking_mode: 'hours' | 'days';
  booking_days_of_week: string;
  booking_time_slots: string | null;
  booking_max_concurrent: number;
  created_at: Date;
  updated_at: Date;
}

export interface CatalogBookingRow {
  id: string;
  tenant_id: string;
  item_id: string;
  item_name: string;
  booking_mode: 'hours' | 'days';
  start_date: string;
  end_date: string;
  time_slot: string | null;
  customer_name: string;
  customer_phone: string;
  notes: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  created_at: Date;
  updated_at: Date;
}

export interface SaleRow {
  id: string;
  tenant_id: string;
  cashier_user_id: string;
  cashier_name: string;
  customer_name: string | null;
  customer_ruc: string | null;
  customer_email: string | null;
  concept: string | null;
  sale_mode: 'catalog' | 'quick_amount';
  payment_method: 'TRANSFER' | 'CASH' | 'CARD';
  transfer_id: string | null;
  subtotal_amount: number;
  discount_amount: number;
  total_amount: number;
  created_at: Date;
}

export interface SaleItemRow {
  id: string;
  sale_id: string;
  item_id: string | null;
  item_name: string;
  item_type: 'product' | 'service' | 'custom';
  unit_price: number;
  applied_discount_percent: number;
  final_unit_price: number;
  quantity: number;
  line_total: number;
}

export interface SifenConfigRow {
  tenant_id: string;
  enabled: boolean;
  environment: 'test' | 'prod';
  ruc: string;
  dv: string;
  razon_social: string;
  nombre_fantasia: string;
  tipo_contribuyente: number;
  tipo_regimen: number;
  timbrado: string;
  fecha_inicio_timbrado: string;
  establecimiento: string;
  punto_expedicion: string;
  direccion: string;
  numero_casa: string;
  departamento: number;
  departamento_desc: string;
  distrito: number;
  distrito_desc: string;
  ciudad: number;
  ciudad_desc: string;
  telefono: string;
  email: string;
  actividad_economica_codigo: string;
  actividad_economica_desc: string;
  csc_id: string;
  csc: string;
  certificado_base64: string | null;
  certificado_password: string | null;
  provider: 'local_mock' | 'factufy';
  factufy_client_id: string | null;
  factufy_client_secret: string | null;
  factufy_branch_code: string;
  factufy_pos_code: string;
  last_test_status: string | null;
  last_test_message: string | null;
  last_test_cdc: string | null;
  last_tested_at: Date | null;
  updated_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface LoyaltyProgramRow {
  tenant_id: string;
  is_enabled: boolean;
  stamps_required: number;
  reward_title: string;
  reward_description: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface LoyaltyCardRow {
  id: string;
  tenant_id: string;
  customer_phone: string;
  customer_name: string | null;
  card_token: string;
  stamps_count: number;
  total_visits: number;
  last_visit_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface LoyaltyCouponRow {
  id: string;
  tenant_id: string;
  card_id: string;
  code: string;
  reward_title: string;
  status: 'available' | 'redeemed';
  issued_at: Date;
  redeemed_at: Date | null;
}

export interface SifenInvoiceRow {
  id: string;
  tenant_id: string;
  sale_id: string | null;
  cdc: string;
  numero_documento: string;
  timbrado: string;
  environment: 'test' | 'prod';
  receptor_ruc: string;
  receptor_dv: string | null;
  receptor_nombre: string;
  condicion_venta: 'CONTADO' | 'CREDITO';
  total_amount: number;
  iva_10_amount: number;
  xml_payload: string;
  qr_url: string;
  status: 'GENERATED' | 'TEST_OK' | 'APPROVED' | 'REJECTED';
  response_message: string;
  external_id?: string | null;
  factufy_job_id?: string | null;
  created_at: Date;
}

export interface MerchantBranchRow {
  id: string;
  tenant_id: string;
  name: string;
  branch_code: string;
  pos_code: string;
  address: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface SifenOnboardingRequestRow {
  tenant_id: string;
  ruc: string;
  dv: string;
  razon_social: string;
  nombre_fantasia: string;
  tipo_contribuyente: number;
  timbrado: string;
  fecha_inicio_timbrado: string;
  establecimiento: string;
  punto_expedicion: string;
  direccion: string;
  telefono: string;
  email: string;
  actividad_economica_codigo: string;
  actividad_economica_desc: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export const DDL_SCHEMA_SQL = `
-- Merchants Table (Tenants)
CREATE TABLE IF NOT EXISTS merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    webhook_secret VARCHAR(128) NOT NULL,
    status VARCHAR(50) DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending')),
    catalog_theme VARCHAR(50) DEFAULT 'emerald',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS catalog_theme VARCHAR(50) DEFAULT 'emerald';
CREATE INDEX IF NOT EXISTS idx_merchants_slug ON merchants(slug);

-- Global Users Table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    is_super_admin BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Merchant Memberships
CREATE TABLE IF NOT EXISTS merchant_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('MERCHANT_OWNER', 'CASHIER')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_user_merchant UNIQUE (user_id, merchant_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_user_id ON merchant_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_merchant_id ON merchant_memberships(merchant_id);

-- Bank Transfers (Scoped by tenant_id)
CREATE TABLE IF NOT EXISTS transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    operation_id VARCHAR(100) NOT NULL,
    receipt_number VARCHAR(100),
    operation_date VARCHAR(100) NOT NULL,
    payer_name VARCHAR(255) NOT NULL,
    payer_account VARCHAR(100),
    payer_bank VARCHAR(100),
    currency VARCHAR(10) DEFAULT 'PYG',
    amount INTEGER NOT NULL,
    credit_account VARCHAR(100),
    concept TEXT,
    raw_body TEXT,
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'expired')),
    claimed_at TIMESTAMP WITH TIME ZONE,
    claimed_by_user_id UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_tenant_operation UNIQUE (tenant_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_transfers_tenant_lookup ON transfers(tenant_id, amount, status, created_at);

-- Subscriptions Table
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID UNIQUE NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    status VARCHAR(50) DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due', 'cancelled')),
    current_period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    external_customer_id VARCHAR(255),
    external_subscription_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Merchant Signup Requests
CREATE TABLE IF NOT EXISTS merchant_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_name VARCHAR(255) NOT NULL,
    owner_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    city VARCHAR(100) NOT NULL,
    status VARCHAR(50) DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Payment Reports Table
CREATE TABLE IF NOT EXISTS payment_reports (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    reported_by_user_id VARCHAR(100) NOT NULL,
    payer_name VARCHAR(255) NOT NULL,
    amount INTEGER NOT NULL DEFAULT 150000,
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'matched', 'rejected')),
    matched_transfer_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Catalog Items Table (Products & Services with Time Discounts)
CREATE TABLE IF NOT EXISTS catalog_items (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('product', 'service')),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price INTEGER NOT NULL CHECK (price >= 0),
    stock INTEGER,
    image_url TEXT,
    discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 99),
    discount_type VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'hours', 'days')),
    discount_ends_at TIMESTAMP WITH TIME ZONE,
    discount_days VARCHAR(50),
    is_active BOOLEAN DEFAULT TRUE,
    booking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    booking_mode VARCHAR(20) NOT NULL DEFAULT 'hours' CHECK (booking_mode IN ('hours', 'days')),
    booking_days_of_week VARCHAR(50) NOT NULL DEFAULT '1,2,3,4,5,6',
    booking_time_slots TEXT,
    booking_max_concurrent INTEGER NOT NULL DEFAULT 1 CHECK (booking_max_concurrent >= 1),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_catalog_items_tenant ON catalog_items(tenant_id, is_active);

ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS booking_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS booking_mode VARCHAR(20) NOT NULL DEFAULT 'hours';
ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS booking_days_of_week VARCHAR(50) NOT NULL DEFAULT '1,2,3,4,5,6';
ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS booking_time_slots TEXT;
ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS booking_max_concurrent INTEGER NOT NULL DEFAULT 1;

-- Catalog Bookings Table (Service Appointments & Hotel/Stay Reservations)
CREATE TABLE IF NOT EXISTS catalog_bookings (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    item_id VARCHAR(100) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    booking_mode VARCHAR(20) NOT NULL CHECK (booking_mode IN ('hours', 'days')),
    start_date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    time_slot VARCHAR(10),
    customer_name VARCHAR(255) NOT NULL,
    customer_phone VARCHAR(60) NOT NULL,
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_catalog_bookings_tenant ON catalog_bookings(tenant_id, item_id, start_date);

-- Sales Table (POS Movements & Checkout History)
CREATE TABLE IF NOT EXISTS sales (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    cashier_user_id VARCHAR(100) NOT NULL,
    cashier_name VARCHAR(255) NOT NULL,
    customer_name VARCHAR(255),
    customer_ruc VARCHAR(50),
    customer_email VARCHAR(255),
    concept TEXT,
    sale_mode VARCHAR(30) NOT NULL DEFAULT 'catalog' CHECK (sale_mode IN ('catalog', 'quick_amount')),
    payment_method VARCHAR(30) NOT NULL CHECK (payment_method IN ('TRANSFER', 'CASH', 'CARD')),
    transfer_id VARCHAR(100),
    subtotal_amount INTEGER NOT NULL,
    discount_amount INTEGER NOT NULL DEFAULT 0,
    total_amount INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sales_tenant_created ON sales(tenant_id, created_at DESC);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_ruc VARCHAR(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_email VARCHAR(255);

-- Sale Items Table (Line items per Sale)
CREATE TABLE IF NOT EXISTS sale_items (
    id VARCHAR(100) PRIMARY KEY,
    sale_id VARCHAR(100) NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    item_id VARCHAR(100),
    item_name VARCHAR(255) NOT NULL,
    item_type VARCHAR(30) NOT NULL CHECK (item_type IN ('product', 'service', 'custom')),
    unit_price INTEGER NOT NULL,
    applied_discount_percent INTEGER NOT NULL DEFAULT 0,
    final_unit_price INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);

-- SIFEN Electronic Invoicing Configurations (Restricted to Free/Lifetime Merchants)
CREATE TABLE IF NOT EXISTS sifen_configs (
    tenant_id VARCHAR(100) PRIMARY KEY,
    enabled BOOLEAN DEFAULT TRUE,
    environment VARCHAR(20) NOT NULL DEFAULT 'test' CHECK (environment IN ('test', 'prod')),
    ruc VARCHAR(30) NOT NULL,
    dv VARCHAR(5) NOT NULL,
    razon_social VARCHAR(255) NOT NULL,
    nombre_fantasia VARCHAR(255) NOT NULL,
    tipo_contribuyente INTEGER NOT NULL DEFAULT 2,
    tipo_regimen INTEGER NOT NULL DEFAULT 8,
    timbrado VARCHAR(20) NOT NULL,
    fecha_inicio_timbrado VARCHAR(20) NOT NULL,
    establecimiento VARCHAR(10) NOT NULL DEFAULT '001',
    punto_expedicion VARCHAR(10) NOT NULL DEFAULT '001',
    direccion VARCHAR(255) NOT NULL DEFAULT 'Av. España casi Brasil',
    numero_casa VARCHAR(20) NOT NULL DEFAULT '123',
    departamento INTEGER NOT NULL DEFAULT 1,
    departamento_desc VARCHAR(100) NOT NULL DEFAULT 'CAPITAL',
    distrito INTEGER NOT NULL DEFAULT 1,
    distrito_desc VARCHAR(100) NOT NULL DEFAULT 'ASUNCION (DISTRITO)',
    ciudad INTEGER NOT NULL DEFAULT 1,
    ciudad_desc VARCHAR(100) NOT NULL DEFAULT 'ASUNCION (DISTRITO)',
    telefono VARCHAR(50) NOT NULL DEFAULT '021000000',
    email VARCHAR(255) NOT NULL DEFAULT 'facturacion@cajasegura.com.py',
    actividad_economica_codigo VARCHAR(30) NOT NULL DEFAULT '47190',
    actividad_economica_desc VARCHAR(255) NOT NULL DEFAULT 'COMERCIO AL POR MENOR EN COMERCIOS NO ESPECIALIZADOS',
    csc_id VARCHAR(10) NOT NULL DEFAULT '0001',
    csc VARCHAR(128) NOT NULL DEFAULT 'ABCD0000000000000000000000000000',
    certificado_base64 TEXT,
    certificado_password VARCHAR(255),
    provider VARCHAR(20) NOT NULL DEFAULT 'local_mock',
    factufy_client_id VARCHAR(120),
    factufy_client_secret TEXT,
    factufy_branch_code VARCHAR(10) NOT NULL DEFAULT '001',
    factufy_pos_code VARCHAR(10) NOT NULL DEFAULT '001',
    last_test_status VARCHAR(50),
    last_test_message TEXT,
    last_test_cdc VARCHAR(64),
    last_tested_at TIMESTAMP WITH TIME ZONE,
    updated_by_user_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE sifen_configs ADD COLUMN IF NOT EXISTS provider VARCHAR(20) NOT NULL DEFAULT 'local_mock';
ALTER TABLE sifen_configs ADD COLUMN IF NOT EXISTS factufy_client_id VARCHAR(120);
ALTER TABLE sifen_configs ADD COLUMN IF NOT EXISTS factufy_client_secret TEXT;
ALTER TABLE sifen_configs ALTER COLUMN factufy_client_secret TYPE TEXT;
ALTER TABLE sifen_configs ADD COLUMN IF NOT EXISTS factufy_branch_code VARCHAR(10) NOT NULL DEFAULT '001';
ALTER TABLE sifen_configs ADD COLUMN IF NOT EXISTS factufy_pos_code VARCHAR(10) NOT NULL DEFAULT '001';

-- SIFEN Onboarding Requests (Merchants submit taxpayer data for SuperAdmin approval & Factufy setup)
CREATE TABLE IF NOT EXISTS sifen_onboarding_requests (
    tenant_id VARCHAR(100) PRIMARY KEY,
    ruc VARCHAR(30) NOT NULL,
    dv VARCHAR(5) NOT NULL,
    razon_social VARCHAR(255) NOT NULL,
    nombre_fantasia VARCHAR(255) NOT NULL,
    tipo_contribuyente INTEGER NOT NULL DEFAULT 2,
    timbrado VARCHAR(20) NOT NULL,
    fecha_inicio_timbrado VARCHAR(20) NOT NULL,
    establecimiento VARCHAR(10) NOT NULL DEFAULT '001',
    punto_expedicion VARCHAR(10) NOT NULL DEFAULT '001',
    direccion VARCHAR(255) NOT NULL,
    telefono VARCHAR(50) NOT NULL,
    email VARCHAR(255) NOT NULL,
    actividad_economica_codigo VARCHAR(30) NOT NULL DEFAULT '47190',
    actividad_economica_desc VARCHAR(255) NOT NULL DEFAULT 'COMERCIO AL POR MENOR EN COMERCIOS NO ESPECIALIZADOS',
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    requested_by_user_id VARCHAR(100),
    reviewed_by_user_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- SIFEN Emitted Electronic Invoices (DE / KuDE / CDC)
CREATE TABLE IF NOT EXISTS sifen_invoices (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    sale_id VARCHAR(100),
    cdc VARCHAR(44) NOT NULL,
    numero_documento VARCHAR(30) NOT NULL,
    timbrado VARCHAR(20) NOT NULL,
    environment VARCHAR(20) NOT NULL DEFAULT 'test',
    receptor_ruc VARCHAR(40) NOT NULL,
    receptor_dv VARCHAR(10),
    receptor_nombre VARCHAR(255) NOT NULL,
    condicion_venta VARCHAR(20) NOT NULL DEFAULT 'CONTADO',
    total_amount INTEGER NOT NULL,
    iva_10_amount INTEGER NOT NULL,
    xml_payload TEXT NOT NULL,
    qr_url TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'GENERATED',
    response_message TEXT NOT NULL,
    external_id VARCHAR(100),
    factufy_job_id VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sifen_invoices_tenant ON sifen_invoices(tenant_id, created_at DESC);

ALTER TABLE sifen_invoices ADD COLUMN IF NOT EXISTS external_id VARCHAR(100);
ALTER TABLE sifen_invoices ADD COLUMN IF NOT EXISTS factufy_job_id VARCHAR(100);

-- Merchant Branches Table (Up to 5 free per store, +Gs. 50.000/month per extra branch)
CREATE TABLE IF NOT EXISTS merchant_branches (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    branch_code VARCHAR(10) NOT NULL DEFAULT '001',
    pos_code VARCHAR(10) NOT NULL DEFAULT '001',
    address TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_merchant_branches_tenant ON merchant_branches(tenant_id, is_active);

-- Loyalty Program Configuration per Tenant (Rondafy-style digital stamp/visit cards)
CREATE TABLE IF NOT EXISTS loyalty_programs (
    tenant_id VARCHAR(100) PRIMARY KEY,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    stamps_required INTEGER NOT NULL DEFAULT 10 CHECK (stamps_required >= 2 AND stamps_required <= 50),
    reward_title VARCHAR(255) NOT NULL DEFAULT '1 Premio Gratis',
    reward_description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Loyalty Customer Cards (1 per tenant + normalized phone, accessed publicly via unguessable card_token)
CREATE TABLE IF NOT EXISTS loyalty_cards (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    customer_phone VARCHAR(40) NOT NULL,
    customer_name VARCHAR(255),
    card_token VARCHAR(100) NOT NULL UNIQUE,
    stamps_count INTEGER NOT NULL DEFAULT 0,
    total_visits INTEGER NOT NULL DEFAULT 0,
    last_visit_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (tenant_id, customer_phone)
);
CREATE INDEX IF NOT EXISTS idx_loyalty_cards_tenant ON loyalty_cards(tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_cards_token ON loyalty_cards(card_token);

-- Loyalty Coupons (Issued automatically when stamps_count reaches stamps_required)
CREATE TABLE IF NOT EXISTS loyalty_coupons (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    card_id VARCHAR(100) NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
    code VARCHAR(30) NOT NULL,
    reward_title VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'redeemed')),
    issued_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    redeemed_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS idx_loyalty_coupons_card ON loyalty_coupons(card_id, status);

-- Fair Organizer Permission & Fair Matrix / Hold Tables
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS is_fair_organizer BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS fairs (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    description TEXT,
    dates_json TEXT NOT NULL,
    booking_pricing_mode VARCHAR(30) NOT NULL DEFAULT 'both_days_pack',
    default_stand_price INTEGER NOT NULL DEFAULT 150000,
    grid_rows INTEGER NOT NULL DEFAULT 5,
    grid_cols INTEGER NOT NULL DEFAULT 5,
    cells_json TEXT NOT NULL,
    categories_json TEXT NOT NULL DEFAULT '[]',
    hold_minutes INTEGER NOT NULL DEFAULT 15,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fairs_tenant ON fairs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fairs_slug ON fairs(slug);

CREATE TABLE IF NOT EXISTS fair_reservations (
    id VARCHAR(100) PRIMARY KEY,
    fair_id VARCHAR(100) NOT NULL REFERENCES fairs(id) ON DELETE CASCADE,
    tenant_id VARCHAR(100) NOT NULL,
    cell_id VARCHAR(60) NOT NULL,
    cell_label VARCHAR(60) NOT NULL,
    reserved_dates_json TEXT NOT NULL,
    expected_amount INTEGER NOT NULL,
    reported_amount INTEGER,
    payer_name VARCHAR(255),
    customer_phone VARCHAR(60),
    brand_name VARCHAR(255),
    category_name VARCHAR(120),
    products_description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'hold' CHECK (status IN ('hold', 'confirmed', 'cancelled', 'expired')),
    hold_token VARCHAR(100) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    transfer_id VARCHAR(100),
    confirmed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fair_reservations_fair ON fair_reservations(fair_id, status);
`;
