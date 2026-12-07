import { photoRateError } from './photo-packs';
import { z } from 'zod';
import { passwordPolicyError } from '@/lib/password-policy';
import { ratesOverlapAtEqualPriority } from '@/lib/pricing';

export const PAPER_SIZES = ['A4', 'A3', 'A5', 'Legal'] as const;

export const orderItemInput = z.object({
  file_id: z.string().uuid().nullable().optional(),
  service: z.enum(['print', 'photocopy', 'scan', 'bind', 'laminate']),
  paper_size: z.enum(PAPER_SIZES).nullable().optional(),
  color: z.enum(['bw', 'color']).nullable().optional(),
  sides: z.enum(['single', 'duplex']).nullable().optional(),
  paper_gsm: z.number().int().min(40).max(300).nullable().optional(),
  option: z.string().max(40).nullable().optional(),
  copies: z.number().int().min(1).max(99),
  pages: z.number().int().min(1).max(2000),
});
export type OrderItemInput = z.infer<typeof orderItemInput>;

export const itemsReplaceInput = z.object({ items: z.array(orderItemInput).max(40) });

export const createOrderInput = z.object({ shop_slug: z.string().min(1).max(80) });

export const checkoutContact = z.object({
  customer_name: z.string().min(1).max(80),
  customer_phone: z.string().min(8).max(16),
  customer_email: z.string().email().max(120).or(z.literal('')).optional(),
  notes: z.string().max(500).optional(),
  rush: z.boolean().optional(),
});

export const paymentSubmittedInput = z.object({ utr: z.string().max(40).optional() });

export const reviewInput = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).optional(),
});

export const disputeInput = z.object({
  order_id: z.string().uuid(),
  type: z.enum(['quality', 'missing_pages', 'overcharge', 'other']),
  description: z.string().min(5).max(1000),
});

export const signedUploadRequest = z.object({
  name: z.string().min(1).max(200),
  mime: z.string().min(3).max(100),
  size: z.number().int().positive().max(25 * 1024 * 1024),
});

export const dropboxImportInput = z.object({
  links: z.array(z.string().url().max(2000)).min(1).max(10),
});

export const SHOP_SERVICES = ['print', 'photocopy', 'scan', 'bind', 'laminate'] as const;
export const BUSINESS_TYPES = ['digital_printing', 'photocopy', 'stationery', 'internet_cafe', 'other'] as const;
export const REGISTRATION_TYPES = ['unregistered', 'gstin', 'udyam', 'shop_license', 'other'] as const;
export const INVENTORY_CATEGORIES = ['paper', 'ink', 'binding', 'laminate', 'other'] as const;

export const inventoryItemInput = z.object({
  name: z.string().min(1).max(120),
  category: z.enum(INVENTORY_CATEGORIES).default('other'),
  qty: z.number().min(0).max(1_000_000).default(0),
  unit: z.string().min(1).max(30).default('sheets'),
  low_stock_threshold: z.number().min(0).max(1_000_000).default(100),
});
export type InventoryItemInput = z.infer<typeof inventoryItemInput>;

export const businessHoursInput = z.object({
  open_time: z.string().max(10).optional(),
  close_time: z.string().max(10).optional(),
  weekly_off: z.string().max(40).optional(),
}).optional();

export const shopSignupInput = z.object({
  shop_name: z.string().trim().min(2).max(80),
  owner_name: z.string().trim().min(2).max(80),
  email: z.string().email().max(120),
  password: z.string().max(72).refine((value) => passwordPolicyError(value) === null, 'Use at least 12 characters and at most 72 UTF-8 bytes.'),
  phone: z.string().min(8).max(16),
  address: z.string().min(3).max(200),
  city: z.string().min(2).max(80),
  gstin: z.string().max(20).optional(),
  upi_id: z.string().max(80).optional(),
  // --- Onboarding wizard (optional for backwards compatibility) ---
  business_type: z.enum(BUSINESS_TYPES).optional(),
  legal_business_name: z.string().max(120).optional(),
  year_established: z.number().int().min(1900).max(2100).nullable().optional(),
  staff_count: z.number().int().min(1).max(100).optional(),
  printer_count: z.number().int().min(0).max(100).optional(),
  avg_daily_jobs: z.number().int().min(0).max(10000).optional(),
  printer_details: z.string().max(500).optional(),
  pincode: z.string().max(10).optional(),
  alternate_phone: z.string().max(16).optional(),
  registration_type: z.enum(REGISTRATION_TYPES).optional(),
  registration_number: z.string().max(40).optional(),
  business_hours: businessHoursInput,
  referral_source: z.string().max(80).optional(),
  services: z.array(z.enum(SHOP_SERVICES)).min(1).max(5).optional(),
  inventory: z.array(inventoryItemInput).max(30).optional(),
});
export type ShopSignupInput = z.infer<typeof shopSignupInput>;

export const settingsInput = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  address: z.string().max(200).optional(),
  city: z.string().max(80).optional(),
  phone: z.string().max(16).optional(),
  gstin: z.string().max(20).nullable().optional(),
  upi_id: z.string().max(80).nullable().optional(),
  eta_minutes: z.number().int().min(1).max(24 * 60).optional(),
  rush_surcharge_bps: z.number().int().min(0).max(5000).optional(),
  services: z.array(z.object({ service: z.enum(['print', 'photocopy', 'scan', 'bind', 'laminate']), enabled: z.boolean() })).optional(),
});

export const rateCardRowInput = z.object({
  service: z.enum(['print', 'photocopy', 'scan', 'bind', 'laminate']),
  paper_size: z.enum(PAPER_SIZES).nullable(),
  color: z.enum(['bw', 'color']).nullable(),
  sides: z.enum(['single', 'duplex']).nullable(),
  paper_gsm: z.number().int().min(40).max(300).nullable(),
  option: z.string().max(40).nullable(),
  unit: z.enum(['page', 'job', 'sheet', 'duplex_sheet']),
  price_paise: z.number().int().min(0).max(1_000_000),
}).refine(
  (row) => row.unit !== 'duplex_sheet' || ((row.service === 'print' || row.service === 'photocopy') && row.sides === 'duplex'),
  { path: ['unit'], message: 'A physical duplex-sheet rate requires double-sided print or photocopy.' },
);
export const rateCardPutInput = z.object({ rows: z.array(rateCardRowInput).min(1).max(120) }).superRefine(({ rows }, context) => {
  for (let i = 0; i < rows.length; i++) {
    const error = photoRateError(rows[i]);
    if (error) context.addIssue({ code: 'custom', path: ['rows', i], message: error });
    if (rows[i].option?.startsWith('photo:') && rows.some((r,j) => j < i && r.option === rows[i].option && r.paper_size === rows[i].paper_size && r.color === rows[i].color && r.paper_gsm === rows[i].paper_gsm)) context.addIssue({code:'custom',path:['rows',i],message:'Duplicate photo pack. Remove it before saving.'});
    for (let j = i + 1; j < rows.length; j++) {
      if ((rows[i].unit === 'duplex_sheet' || rows[j].unit === 'duplex_sheet') && ratesOverlapAtEqualPriority(rows[i], rows[j])) {
        context.addIssue({
          code: 'custom', path: ['rows', j],
          message: 'A physical-sheet duplex rate overlaps another equally specific rate. Specify size, colour and GSM, or remove the conflicting rate.',
        });
        return;
      }
    }
  }
});

export const statusTransitionInput = z.object({
  to: z.enum(['printing', 'ready', 'collected', 'queued', 'cancelled']),
  note: z.string().max(300).optional(),
});
export const confirmPaymentInput = z.object({
  action: z.enum(['confirm', 'reject', 'report']), utr: z.string().max(40).optional(),
  verification_confirmed: z.boolean().optional(), duplicate_acknowledged: z.boolean().optional(),
});
export const statusActionNote = z.object({ note: z.string().max(300).optional() });
