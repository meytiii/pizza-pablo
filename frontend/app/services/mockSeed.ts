import type {
  AddOnAdmin,
  AuditLogEntry,
  CashShiftStatus,
  CategoryAdmin,
  CustomerAddress,
  CustomerNote,
  CustomerNotificationKind,
  CustomerProfile,
  ExpenseCategory,
  MediaAssetAdmin,
  OrderDetailBackoffice,
  PaymentBackoffice,
  ProductAddOnAdmin,
  ProductAdmin,
  PromoCodeAdmin,
  RestaurantSettings,
  RewardDiscountType,
  RewardType,
  SiteSectionsMap,
  StaffRole,
} from '~/types'

export interface MockProductAddOnRow {
  id: number
  product_id: number
  addon_id: number
  min_quantity: number
  max_quantity: number
}

export interface MockPromoUsageRow {
  id: number
  promo_code_id: number
  customer_id: number
  order_id: number
  discount_amount: number
  deleted_at: string | null
}

export interface MockExpenseRow {
  id: number
  title: string
  category: ExpenseCategory
  amount: number
  expense_date: string
  notes: string
  recorded_by_id: number | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface MockCashShiftRow {
  id: number
  status: CashShiftStatus
  opened_by_id: number
  closed_by_id: number | null
  opened_at: string
  closed_at: string | null
  opening_float: number
  expected_cash: number
  expected_card_pos: number
  online_sales_total: number
  actual_cash_counted: number | null
  actual_card_pos_counted: number | null
  cash_discrepancy: number | null
  card_pos_discrepancy: number | null
  closing_notes: string
  created_at: string
  updated_at: string
}

export interface MockNotificationRow {
  id: number
  customer_id: number
  kind: CustomerNotificationKind
  title: string
  message: string
  order_id: number | null
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface MockFavoriteRow {
  id: number
  customer_id: number
  product_id: number
  created_at: string
  deleted_at: string | null
}

export interface MockRewardTemplateRow {
  id: number
  title: string
  description: string
  reward_type: RewardType
  discount_type: RewardDiscountType
  discount_value: number
  max_discount_amount: number | null
  target_product_id: number | null
  free_quantity: number
  min_order_amount: number
  default_duration_days: number
  default_max_uses: number | null
  is_active: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface MockCustomerRewardRow {
  id: number
  customer_id: number
  template_id: number
  assigned_by_phone: string | null
  valid_from: string
  valid_until: string
  max_uses: number | null
  uses_count: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface MockCustomerRewardUsageRow {
  id: number
  customer_reward_id: number
  order_id: number
  discount_amount: number
  delivery_discount_amount: number
  free_item_snapshot: string
  deleted_at: string | null
  created_at: string
}

export interface MockOrderRecord
  extends Omit<
    OrderDetailBackoffice,
    'customer_phone' | 'customer_name' | 'created_by_staff_phone'
  > {
  customer_id: number | null
  guest_name: string
  guest_phone: string
  created_by_staff_id: number | null
}

export interface MockCustomerRecord extends CustomerProfile {
  is_active: boolean
  is_staff: boolean
  is_superuser: boolean
  staff_role?: StaffRole
  password?: string
}

export interface MockDatabaseState {
  restaurantSettings: RestaurantSettings
  siteSections: SiteSectionsMap
  mediaAssets: MediaAssetAdmin[]
  categories: CategoryAdmin[]
  addons: AddOnAdmin[]
  products: ProductAdmin[]
  productAddons: MockProductAddOnRow[]
  customers: MockCustomerRecord[]
  addresses: Array<CustomerAddress & { customer_id: number }>
  customerNotes: Array<CustomerNote & { customer_id: number }>
  notifications: MockNotificationRow[]
  favorites: MockFavoriteRow[]
  rewardTemplates: MockRewardTemplateRow[]
  customerRewards: MockCustomerRewardRow[]
  customerRewardUsages: MockCustomerRewardUsageRow[]
  orders: MockOrderRecord[]
  payments: PaymentBackoffice[]
  promoCodes: PromoCodeAdmin[]
  promoUsages: MockPromoUsageRow[]
  expenses: MockExpenseRow[]
  cashShifts: MockCashShiftRow[]
  auditLogs: AuditLogEntry[]
  dailyCounter: Record<string, number>
  nextIds: {
    category: number
    addon: number
    product: number
    productAddon: number
    customer: number
    address: number
    note: number
    notification: number
    favorite: number
    rewardTemplate: number
    customerReward: number
    customerRewardUsage: number
    order: number
    orderItem: number
    payment: number
    media: number
    promoCode: number
    promoUsage: number
    expense: number
    cashShift: number
    auditLog: number
  }
}

function isoOffsetMinutes(offsetMinutes: number): string {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString()
}

export function getInitialMockDatabase(): MockDatabaseState {
  const nowIso = new Date().toISOString()
  const todayDate = new Date().toISOString().slice(0, 10)

  const categories: CategoryAdmin[] = [
    {
      id: 1,
      name: 'برگرهای دست‌ساز',
      slug: 'burgers',
      description: 'گوشت تازه گوساله با نان بریوش روزانه',
      image_url: '/svg/burger.svg',
      webp_image_url: null,
      display_order: 1,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 2,
      name: 'پیتزا ناپلی',
      slug: 'pizzas',
      description: 'خمیر تخمیر طولانی ۴۸ ساعته در تنور سنگی',
      image_url: '/svg/pizza_full.svg',
      webp_image_url: null,
      display_order: 2,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 3,
      name: 'پیتزاهای تند و ویژه',
      slug: 'spicy-pizzas',
      description: 'ترکیب عسل تند، چیلی تازه و گوشت تنوری',
      image_url: '/svg/pizza_full.svg',
      webp_image_url: null,
      display_order: 3,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 4,
      name: 'پاستا تازه',
      slug: 'pasta',
      description: 'رشته‌های دست‌ساز روزانه با سس‌های اصیل ایتالیایی',
      image_url: '/svg/pasta.svg',
      webp_image_url: null,
      display_order: 4,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 5,
      name: 'سالادهای ارگانیک',
      slug: 'salads',
      description: 'سبزیجات مزرعه با سس‌های دست‌ساز بدون نگه‌دارنده',
      image_url: '/svg/salad.svg',
      webp_image_url: null,
      display_order: 5,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 6,
      name: 'نوشیدنی‌های طبیعی',
      slug: 'drinks',
      description: 'نوشیدنی‌های خنک و تخمیری طبیعی',
      image_url: '/svg/drinks.svg',
      webp_image_url: null,
      display_order: 6,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 7,
      name: 'کیک و شیرینی',
      slug: 'cakes',
      description: 'کیک‌ها و شیرینی‌های گرم اسکاندیناوی پخت صبح',
      image_url: '/svg/dessert_cake.svg',
      webp_image_url: null,
      display_order: 7,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 8,
      name: 'پودینگ و دسر',
      slug: 'puddings',
      description: 'پودینگ‌ها و دسرهای خامه‌ای تازه با وانیل طبیعی',
      image_url: '/svg/dessert_pudding.svg',
      webp_image_url: null,
      display_order: 8,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ]

  const categoryById = Object.fromEntries(categories.map(c => [c.id, c]))

  const addons: AddOnAdmin[] = [
    {
      id: 1,
      name: 'پنیر گودا دودی اضافه',
      price: 35000,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 2,
      name: 'بیکن گوساله ترد',
      price: 55000,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 3,
      name: 'هالوپینو کبابی',
      price: 20000,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 4,
      name: 'پنیر موزارلا بوفالا اضافه',
      price: 60000,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 5,
      name: 'سس هات‌هانی دست‌ساز',
      price: 28000,
      is_available: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 6,
      name: 'دیپ ترافل سفید (ناموجود موقت)',
      price: 45000,
      is_available: false,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ]

  const makeProduct = (
    id: number,
    categoryId: number,
    name: string,
    slug: string,
    description: string,
    price: number,
    compareAtPrice: number | null,
    status: ProductAdmin['status'],
    isMainDish: boolean,
    prepTimeMinutes: number,
    displayOrder: number
  ): ProductAdmin => {
    const isDiscounted = compareAtPrice !== null && compareAtPrice > price
    const discountPercent = isDiscounted
      ? Math.round(((compareAtPrice! - price) * 100) / compareAtPrice!)
      : 0

    return {
      id,
      category: categoryById[categoryId]!,
      name,
      slug,
      description,
      image_url: '/img/placeholder.webp',
      webp_image_url: '/img/placeholder.webp',
      price,
      compare_at_price: compareAtPrice,
      discount_percent: discountPercent,
      status,
      is_main_dish: isMainDish,
      prep_time_minutes: prepTimeMinutes,
      display_order: displayOrder,
      created_at: isoOffsetMinutes(-id * 120),
      updated_at: nowIso,
    }
  }

  const products: ProductAdmin[] = [
    makeProduct(
      1,
      1,
      'اسموکی فورست برگر (تک‌نفره ۱۸۰ گرم)',
      'smoky-forest-burger-single',
      'گوشت راسته گوساله تازه، پنیر گودای دودی دست‌ساز، قارچ وحشی تفت‌داده با کره گیاهی و نان بریوش کنجدی.',
      365000,
      410000,
      'AVAILABLE',
      true,
      20,
      1
    ),
    makeProduct(
      2,
      1,
      'اسموکی فورست برگر (دبل ۳۶۰ گرم)',
      'smoky-forest-burger-double',
      'دو لایه گوشت راسته گوساله تازه، دو ورق پنیر گودای دودی، قارچ وحشی تفت‌داده و نان بریوش برشته.',
      485000,
      540000,
      'AVAILABLE',
      true,
      24,
      2
    ),
    makeProduct(
      3,
      1,
      'ترافل بیف کینگ',
      'truffle-beef-king',
      'گوشت خالص گوساله رزماری، پیاز کاراملی با شکر قهوه‌ای و پنیر بلوچیز طبیعی در نان سیب‌زمینی نرم.',
      385000,
      null,
      'AVAILABLE',
      true,
      22,
      3
    ),
    makeProduct(
      4,
      1,
      'چیکن کریسپی اسکاندیناوی',
      'nordic-crispy-chicken',
      'سینه مرغ سوخاری ترد مزه‌دارشده با دوغ کفیر و پاپریکا، کلم قرمز متبل، خیارشور خانگی و سس شوید.',
      295000,
      null,
      'AVAILABLE',
      true,
      18,
      4
    ),
    makeProduct(
      5,
      2,
      'پیتزا مارگریتا بوفالا ناپلی (متوسط ۲۸ سانتی)',
      'margherita-bufala-medium',
      'خمیر تخمیر ۴۸ ساعته، سس گوجه سن‌مارزانو، پنیر موزارلا بوفالای تازه، ریحان تازه و روغن زیتون فرابکر.',
      310000,
      350000,
      'AVAILABLE',
      true,
      15,
      5
    ),
    makeProduct(
      6,
      2,
      'پیتزا مارگریتا بوفالا ناپلی (بزرگ ۳۴ سانتی)',
      'margherita-bufala-large',
      'نسخه دونفره با خمیر تخمیر ۴۸ ساعته، سس گوجه سن‌مارزانو، پنیر موزارلا بوفالا و برگ ریحان تازه.',
      405000,
      null,
      'AVAILABLE',
      true,
      17,
      6
    ),
    makeProduct(
      7,
      3,
      'پیتزا پپرونی هات‌هانی',
      'pepperoni-hot-honey',
      'پپرونی تند تنوری ترد، چیلی تازه، عسل گون تزریق‌شده با چیپوتله و پنیر موزارلا روی خمیر ناپلی.',
      355000,
      395000,
      'AVAILABLE',
      true,
      16,
      7
    ),
    makeProduct(
      8,
      2,
      'پیتزا روست‌بیف پستو',
      'roast-beef-pesto',
      'گوشت ریش‌ریش گوساله آرام‌پز، سس پستوی گردو و ریحان، پارمزان ۲۴ ماهه و زیتون کالاماتا.',
      395000,
      null,
      'OUT_OF_STOCK',
      true,
      18,
      8
    ),
    makeProduct(
      9,
      4,
      'تالیتله ترافل و قارچ وحشی',
      'tagliatelle-truffle-mushroom',
      'رشته‌های تالیتله تازه تهیه شده روزانه، سس کره و مریم‌گلی، قارچ قهوه‌ای و پنیر گرانا پادانو.',
      325000,
      null,
      'AVAILABLE',
      true,
      16,
      9
    ),
    makeProduct(
      10,
      5,
      'سالاد سالمون نروژی و کینوا',
      'nordic-salmon-quinoa-bowl',
      'تکه‌های سالمون دودی ملایم، کینوای سه‌رنگ، آووکادو، ادامامه، کاهو محلی و سس دیژون عسل.',
      345000,
      null,
      'AVAILABLE',
      false,
      10,
      10
    ),
    makeProduct(
      11,
      5,
      'سالاد سزار با فیله مرغ هیزمی',
      'caesar-grilled-chicken',
      'مغز کاهو رومانو خنک، فیله مرغ گریل‌شده با لیمو و زعفران، کروتان نان چاودار و سس سزار دست‌ساز.',
      265000,
      290000,
      'AVAILABLE',
      false,
      10,
      11
    ),
    makeProduct(
      12,
      6,
      'کولر لیمو ترش و نعناع کوهی',
      'citrus-mint-cooler',
      'عصاره لیموترش سنگی تازه، نعناع کوهی کوبیده شده، شربت نیشکر ارگانیک و سودای خنک.',
      85000,
      null,
      'AVAILABLE',
      false,
      4,
      12
    ),
    makeProduct(
      13,
      6,
      'کامبوچای توت‌های وحشی',
      'wild-berry-kombucha',
      'نوشیدنی تخمیر شده پروبیوتیک طبیعی با تمشک جنگلی، زغال‌اخته و چای سبز.',
      95000,
      null,
      'AVAILABLE',
      false,
      3,
      13
    ),
    makeProduct(
      14,
      7,
      'سینامون بان هل و دارچین اسکاندیناوی',
      'cardamom-cinnamon-bun',
      'رول نان سوئدی پخته‌شده با کره حیوانی معطر، هل سبز ساییده، دارچین سیلان و شکر مرواریدی.',
      125000,
      null,
      'AVAILABLE',
      false,
      5,
      14
    ),
    makeProduct(
      15,
      1,
      'برگر آزمایشی فصلی (پنهان)',
      'seasonal-test-burger',
      'آیتم ویژه آزمایشی که در پنل مدیریت دیده می‌شود و در منوی مشتریان پنهان است.',
      420000,
      null,
      'HIDDEN',
      false,
      20,
      15
    ),
    makeProduct(
      16,
      8,
      'پودینگ وانیل و کارامل نمکی',
      'vanilla-salted-caramel-pudding',
      'پودینگ خامه‌ای پخته با غلاف وانیل طبیعی ماداگاسکار، رویه کارامل نمکی دست‌ساز و بادام برشته.',
      145000,
      null,
      'AVAILABLE',
      false,
      5,
      16
    ),
  ]

  const productAddons: MockProductAddOnRow[] = [
    { id: 1, product_id: 1, addon_id: 1, min_quantity: 0, max_quantity: 3 },
    { id: 2, product_id: 1, addon_id: 2, min_quantity: 0, max_quantity: 2 },
    { id: 3, product_id: 1, addon_id: 3, min_quantity: 0, max_quantity: 4 },
    { id: 4, product_id: 1, addon_id: 6, min_quantity: 0, max_quantity: 2 },
    { id: 5, product_id: 2, addon_id: 1, min_quantity: 0, max_quantity: 4 },
    { id: 6, product_id: 2, addon_id: 2, min_quantity: 0, max_quantity: 3 },
    { id: 7, product_id: 3, addon_id: 1, min_quantity: 0, max_quantity: 3 },
    { id: 8, product_id: 3, addon_id: 2, min_quantity: 0, max_quantity: 2 },
    { id: 9, product_id: 4, addon_id: 3, min_quantity: 0, max_quantity: 3 },
    { id: 10, product_id: 5, addon_id: 4, min_quantity: 0, max_quantity: 2 },
    { id: 11, product_id: 5, addon_id: 5, min_quantity: 0, max_quantity: 3 },
    { id: 12, product_id: 6, addon_id: 4, min_quantity: 0, max_quantity: 3 },
    { id: 13, product_id: 7, addon_id: 4, min_quantity: 0, max_quantity: 2 },
    { id: 14, product_id: 7, addon_id: 5, min_quantity: 0, max_quantity: 3 },
    { id: 15, product_id: 7, addon_id: 3, min_quantity: 0, max_quantity: 3 },
  ]

  const customers: MockCustomerRecord[] = [
    {
      id: 1,
      phone: '09123456789',
      full_name: 'مدیر رستوران پیتزا پابلو',
      birth_date: null,
      subscription_code: null,
      subscription_issued_at: null,
      is_blocked: false,
      is_active: true,
      is_staff: true,
      is_superuser: true,
      staff_role: 'MANAGER',
      password: 'Test@1234',
      date_joined: isoOffsetMinutes(-14400),
      created_at: isoOffsetMinutes(-14400),
    },
    {
      id: 2,
      phone: '09120000000',
      full_name: 'سارا محمدی',
      birth_date: '1994-05-14',
      subscription_code: 'VIP-1001',
      subscription_issued_at: isoOffsetMinutes(-1000),
      is_blocked: false,
      is_active: true,
      is_staff: false,
      is_superuser: false,
      date_joined: isoOffsetMinutes(-4320),
      created_at: isoOffsetMinutes(-4320),
    },
    {
      id: 3,
      phone: '09121112233',
      full_name: 'امیرحسین رضایی',
      birth_date: null,
      subscription_code: null,
      subscription_issued_at: null,
      is_blocked: false,
      is_active: true,
      is_staff: false,
      is_superuser: false,
      date_joined: isoOffsetMinutes(-2880),
      created_at: isoOffsetMinutes(-2880),
    },
  ]

  const addresses: Array<CustomerAddress & { customer_id: number }> = [
    {
      id: 1,
      customer_id: 2,
      title: 'منزل',
      address_text: 'تهران، خیابان ولیعصر، بالاتر از پارک ساعی، کوچه دهم، پلاک ۱۴، واحد ۳',
      recipient_name: 'سارا محمدی',
      recipient_phone: '09120000000',
      is_out_of_zone: false,
      is_default: true,
      created_at: isoOffsetMinutes(-4000),
      updated_at: isoOffsetMinutes(-4000),
    },
    {
      id: 2,
      customer_id: 2,
      title: 'محل کار',
      address_text: 'تهران، سعادت‌آباد، بلوار دریا، پلاک ۶۲، طبقه ۴',
      recipient_name: 'سارا محمدی',
      recipient_phone: '09120000000',
      is_out_of_zone: true,
      is_default: false,
      created_at: isoOffsetMinutes(-2000),
      updated_at: isoOffsetMinutes(-2000),
    },
    {
      id: 3,
      customer_id: 3,
      title: 'خانه',
      address_text: 'تهران، جردن، خیابان ناهید شرقی، پلاک ۱۸',
      recipient_name: 'امیرحسین رضایی',
      recipient_phone: '09121112233',
      is_out_of_zone: false,
      is_default: true,
      created_at: isoOffsetMinutes(-1800),
      updated_at: isoOffsetMinutes(-1800),
    },
  ]

  const customerNotes: Array<CustomerNote & { customer_id: number }> = [
    {
      id: 1,
      customer_id: 2,
      text: 'ترجیح می‌دهد سس هات‌هانی در ظرف جداگانه ارسال شود.',
      author_phone: '09123456789',
      created_at: isoOffsetMinutes(-1200),
    },
  ]

  const orders: MockOrderRecord[] = [
    {
      id: 101,
      customer_id: 2,
      guest_name: '',
      guest_phone: '',
      created_by_staff_id: null,
      daily_number: 1,
      daily_number_date: todayDate,
      status: 'PROCESSING',
      payment_status: 'PAID',
      payment_method: 'ONLINE',
      delivery_type: 'DELIVERY',
      delivery_address_snapshot:
        'تهران، خیابان ولیعصر، بالاتر از پارک ساعی، کوچه دهم، پلاک ۱۴، واحد ۳',
      delivery_recipient_name: 'سارا محمدی',
      delivery_recipient_phone: '09120000000',
      customer: { id: 2, phone: '09120000000', full_name: 'سارا محمدی' },
      subtotal: 485000,
      delivery_fee: 50000,
      packaging_fee: 15000,
      promo_code_snapshot: '',
      discount_amount: 0,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: 550000,
      prep_time_minutes: 25,
      expected_ready_at: isoOffsetMinutes(17),
      paid_at: isoOffsetMinutes(-8),
      is_printed: false,
      printed_at: null,
      notes_to_kitchen: 'پیاز اضافه نشود، لطفا فیش همراه بسته‌بندی باشد.',
      expires_at: isoOffsetMinutes(7),
      canceled_at: null,
      canceled_by_id: null,
      cancellation_reason: '',
      cancellation_requested: false,
      cancellation_request_reason: '',
      cancellation_requested_at: null,
      cancellation_rejected: false,
      cancellation_rejection_reason: '',
      refund_card_number: '',
      refund_tracking_code: '',
      refunded_at: null,
      refunded_by_phone: null,
      created_at: isoOffsetMinutes(-9),
      customer_notes: [
        {
          text: 'ترجیح می‌دهد سس هات‌هانی در ظرف جداگانه ارسال شود.',
          author_phone: '09123456789',
          author_name: 'مدیر رستوران پیتزا پابلو',
          created_at: isoOffsetMinutes(-1200),
        },
      ],
      items: [
        {
          id: 1,
          product_name_snapshot: 'اسموکی فورست برگر (تک‌نفره ۱۸۰ گرم)',
          unit_price_snapshot: 365000,
          quantity: 1,
          addons_total: 35000,
          line_total: 400000,
          is_reward_item: false,
          addons: [
            {
              addon_id: 1,
              addon_name_snapshot: 'پنیر گودا دودی اضافه',
              unit_price_snapshot: 35000,
              quantity: 1,
              line_total: 35000,
            },
          ],
        },
        {
          id: 2,
          product_name_snapshot: 'کولر لیمو ترش و نعناع کوهی',
          unit_price_snapshot: 85000,
          quantity: 1,
          addons_total: 0,
          line_total: 85000,
          is_reward_item: false,
          addons: [],
        },
      ],
    },
    {
      id: 102,
      customer_id: 3,
      guest_name: '',
      guest_phone: '',
      created_by_staff_id: null,
      daily_number: 2,
      daily_number_date: todayDate,
      status: 'READY',
      payment_status: 'PAID',
      payment_method: 'ONLINE',
      delivery_type: 'PICKUP',
      delivery_address_snapshot: '',
      delivery_recipient_name: 'امیرحسین رضایی',
      delivery_recipient_phone: '09121112233',
      customer: { id: 3, phone: '09121112233', full_name: 'امیرحسین رضایی' },
      subtotal: 383000,
      delivery_fee: 0,
      packaging_fee: 15000,
      promo_code_snapshot: '',
      discount_amount: 0,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: 398000,
      prep_time_minutes: 21,
      expected_ready_at: isoOffsetMinutes(2),
      paid_at: isoOffsetMinutes(-19),
      is_printed: true,
      printed_at: isoOffsetMinutes(-18),
      notes_to_kitchen: 'تحویل حضوری در پیشخوان',
      expires_at: isoOffsetMinutes(-5),
      canceled_at: null,
      canceled_by_id: null,
      cancellation_reason: '',
      cancellation_requested: false,
      cancellation_request_reason: '',
      cancellation_requested_at: null,
      cancellation_rejected: false,
      cancellation_rejection_reason: '',
      refund_card_number: '',
      refund_tracking_code: '',
      refunded_at: null,
      refunded_by_phone: null,
      created_at: isoOffsetMinutes(-20),
      customer_notes: [],
      items: [
        {
          id: 3,
          product_name_snapshot: 'پیتزا پپرونی هات‌هانی',
          unit_price_snapshot: 355000,
          quantity: 1,
          addons_total: 28000,
          line_total: 383000,
          is_reward_item: false,
          addons: [
            {
              addon_id: 5,
              addon_name_snapshot: 'سس هات‌هانی دست‌ساز',
              unit_price_snapshot: 28000,
              quantity: 1,
              line_total: 28000,
            },
          ],
        },
      ],
    },
    {
      id: 103,
      customer_id: 2,
      guest_name: '',
      guest_phone: '',
      created_by_staff_id: null,
      daily_number: 3,
      daily_number_date: todayDate,
      status: 'COMPLETED',
      payment_status: 'PAID',
      payment_method: 'ONLINE',
      delivery_type: 'DELIVERY',
      delivery_address_snapshot:
        'تهران، خیابان ولیعصر، بالاتر از پارک ساعی، کوچه دهم، پلاک ۱۴، واحد ۳',
      delivery_recipient_name: 'سارا محمدی',
      delivery_recipient_phone: '09120000000',
      customer: { id: 2, phone: '09120000000', full_name: 'سارا محمدی' },
      subtotal: 655000,
      delivery_fee: 50000,
      packaging_fee: 15000,
      promo_code_snapshot: '',
      discount_amount: 0,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: 720000,
      prep_time_minutes: 20,
      expected_ready_at: isoOffsetMinutes(-90),
      paid_at: isoOffsetMinutes(-110),
      is_printed: true,
      printed_at: isoOffsetMinutes(-109),
      notes_to_kitchen: '',
      expires_at: isoOffsetMinutes(-95),
      canceled_at: null,
      canceled_by_id: null,
      cancellation_reason: '',
      cancellation_requested: false,
      cancellation_request_reason: '',
      cancellation_requested_at: null,
      cancellation_rejected: false,
      cancellation_rejection_reason: '',
      refund_card_number: '',
      refund_tracking_code: '',
      refunded_at: null,
      refunded_by_phone: null,
      created_at: isoOffsetMinutes(-112),
      customer_notes: [
        {
          text: 'ترجیح می‌دهد سس هات‌هانی در ظرف جداگانه ارسال شود.',
          author_phone: '09123456789',
          author_name: 'مدیر رستوران پیتزا پابلو',
          created_at: isoOffsetMinutes(-1200),
        },
      ],
      items: [
        {
          id: 4,
          product_name_snapshot: 'پیتزا مارگریتا بوفالا ناپلی (متوسط ۲۸ سانتی)',
          unit_price_snapshot: 310000,
          quantity: 1,
          addons_total: 0,
          line_total: 310000,
          is_reward_item: false,
          addons: [],
        },
        {
          id: 5,
          product_name_snapshot: 'سالاد سالمون نروژی و کینوا',
          unit_price_snapshot: 345000,
          quantity: 1,
          addons_total: 0,
          line_total: 345000,
          is_reward_item: false,
          addons: [],
        },
      ],
    },
    {
      id: 104,
      customer_id: 3,
      guest_name: '',
      guest_phone: '',
      created_by_staff_id: null,
      daily_number: 4,
      daily_number_date: todayDate,
      status: 'CANCELED',
      payment_status: 'AWAITING_REFUND',
      payment_method: 'ONLINE',
      delivery_type: 'DELIVERY',
      delivery_address_snapshot: 'تهران، جردن، خیابان ناهید شرقی، پلاک ۱۸',
      delivery_recipient_name: 'امیرحسین رضایی',
      delivery_recipient_phone: '09121112233',
      customer: { id: 3, phone: '09121112233', full_name: 'امیرحسین رضایی' },
      subtotal: 295000,
      delivery_fee: 50000,
      packaging_fee: 15000,
      promo_code_snapshot: '',
      discount_amount: 0,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: 360000,
      prep_time_minutes: 23,
      expected_ready_at: isoOffsetMinutes(-30),
      paid_at: isoOffsetMinutes(-55),
      is_printed: true,
      printed_at: isoOffsetMinutes(-54),
      notes_to_kitchen: '',
      expires_at: isoOffsetMinutes(-40),
      canceled_at: isoOffsetMinutes(-48),
      canceled_by_id: 1,
      cancellation_reason: 'درخواست لغو توسط مشتری پیش از آماده‌سازی',
      cancellation_requested: true,
      cancellation_request_reason: 'درخواست لغو توسط مشتری پیش از آماده‌سازی',
      cancellation_requested_at: isoOffsetMinutes(-50),
      cancellation_rejected: false,
      cancellation_rejection_reason: '',
      refund_card_number: '',
      refund_tracking_code: '',
      refunded_at: null,
      refunded_by_phone: null,
      created_at: isoOffsetMinutes(-56),
      customer_notes: [],
      items: [
        {
          id: 6,
          product_name_snapshot: 'چیکن کریسپی اسکاندیناوی',
          unit_price_snapshot: 295000,
          quantity: 1,
          addons_total: 0,
          line_total: 295000,
          is_reward_item: false,
          addons: [],
        },
      ],
    },
    {
      id: 105,
      customer_id: null,
      guest_name: 'علی رضایی',
      guest_phone: '09123334455',
      created_by_staff_id: 1,
      daily_number: 5,
      daily_number_date: todayDate,
      status: 'PROCESSING',
      payment_status: 'PAID',
      payment_method: 'CASH',
      delivery_type: 'DINE_IN',
      delivery_address_snapshot: '',
      delivery_recipient_name: 'علی رضایی',
      delivery_recipient_phone: '09123334455',
      customer: null,
      subtotal: 800000,
      delivery_fee: 0,
      packaging_fee: 0,
      promo_code_snapshot: '',
      discount_amount: 0,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: 800000,
      prep_time_minutes: 18,
      expected_ready_at: isoOffsetMinutes(13),
      paid_at: isoOffsetMinutes(-3),
      is_printed: false,
      printed_at: null,
      notes_to_kitchen: 'سرو در میز شماره ۳',
      expires_at: isoOffsetMinutes(12),
      canceled_at: null,
      canceled_by_id: null,
      cancellation_reason: '',
      cancellation_requested: false,
      cancellation_request_reason: '',
      cancellation_requested_at: null,
      cancellation_rejected: false,
      cancellation_rejection_reason: '',
      refund_card_number: '',
      refund_tracking_code: '',
      refunded_at: null,
      refunded_by_phone: null,
      created_at: isoOffsetMinutes(-4),
      customer_notes: [],
      items: [
        {
          id: 7,
          product_name_snapshot: 'اسموکی فورست برگر (تک‌نفره ۱۸۰ گرم)',
          unit_price_snapshot: 365000,
          quantity: 2,
          addons_total: 70000,
          line_total: 800000,
          is_reward_item: false,
          addons: [
            {
              addon_id: 1,
              addon_name_snapshot: 'پنیر گودا دودی اضافه',
              unit_price_snapshot: 35000,
              quantity: 2,
              line_total: 70000,
            },
          ],
        },
      ],
    },
  ]

  const payments: PaymentBackoffice[] = [
    {
      id: 1,
      order_id: 101,
      customer_phone: '09120000000',
      amount: 550000,
      status: 'SUCCEEDED',
      authority: 'MOCK-AUTH-000101',
      ref_id: '784129501',
      gateway_response_code: '100',
      verified_at: isoOffsetMinutes(-8),
      failed_at: null,
      created_at: isoOffsetMinutes(-9),
    },
    {
      id: 2,
      order_id: 102,
      customer_phone: '09121112233',
      amount: 398000,
      status: 'SUCCEEDED',
      authority: 'MOCK-AUTH-000102',
      ref_id: '784129502',
      gateway_response_code: '100',
      verified_at: isoOffsetMinutes(-19),
      failed_at: null,
      created_at: isoOffsetMinutes(-20),
    },
    {
      id: 3,
      order_id: 103,
      customer_phone: '09120000000',
      amount: 720000,
      status: 'SUCCEEDED',
      authority: 'MOCK-AUTH-000103',
      ref_id: '784129503',
      gateway_response_code: '100',
      verified_at: isoOffsetMinutes(-110),
      failed_at: null,
      created_at: isoOffsetMinutes(-111),
    },
    {
      id: 4,
      order_id: 104,
      customer_phone: '09121112233',
      amount: 360000,
      status: 'SUCCEEDED',
      authority: 'MOCK-AUTH-000104',
      ref_id: '784129504',
      gateway_response_code: '100',
      verified_at: isoOffsetMinutes(-55),
      failed_at: null,
      created_at: isoOffsetMinutes(-56),
    },
  ]

  const promoCodes: PromoCodeAdmin[] = [
    {
      id: 1,
      code: 'WELCOME20',
      discount_type: 'PERCENTAGE',
      discount_value: 20,
      max_discount_amount: 60000,
      min_order_amount: 0,
      valid_from: null,
      valid_until: null,
      max_total_uses: null,
      max_uses_per_customer: 1,
      first_order_only: true,
      is_active: true,
      usage_count: 0,
      created_at: isoOffsetMinutes(-4000),
      updated_at: nowIso,
    },
    {
      id: 2,
      code: 'FAST30',
      discount_type: 'FIXED',
      discount_value: 30000,
      max_discount_amount: null,
      min_order_amount: 100000,
      valid_from: null,
      valid_until: null,
      max_total_uses: 100,
      max_uses_per_customer: 1,
      first_order_only: false,
      is_active: true,
      usage_count: 0,
      created_at: isoOffsetMinutes(-3000),
      updated_at: nowIso,
    },
  ]

  const promoUsages: MockPromoUsageRow[] = []

  const dayOffset = (delta: number): string => {
    const dt = new Date(`${todayDate}T00:00:00Z`)
    dt.setUTCDate(dt.getUTCDate() + delta)
    return dt.toISOString().slice(0, 10)
  }

  const expenses: MockExpenseRow[] = [
    {
      id: 1,
      title: 'خرید گوشت چرخ‌کرده گوساله',
      category: 'INGREDIENTS',
      amount: 1850000,
      expense_date: dayOffset(-2),
      notes: '۱۲ کیلوگرم از قصابی محله',
      recorded_by_id: 1,
      created_at: isoOffsetMinutes(-2880),
      updated_at: isoOffsetMinutes(-2880),
      deleted_at: null,
    },
    {
      id: 2,
      title: 'حقوق پرسنل هفتگی',
      category: 'SALARIES',
      amount: 2400000,
      expense_date: dayOffset(-1),
      notes: '',
      recorded_by_id: 1,
      created_at: isoOffsetMinutes(-1440),
      updated_at: isoOffsetMinutes(-1440),
      deleted_at: null,
    },
    {
      id: 3,
      title: 'هزینه برق و آب',
      category: 'RENT_UTILITIES',
      amount: 620000,
      expense_date: dayOffset(-1),
      notes: 'قبض دوره آبان',
      recorded_by_id: 1,
      created_at: isoOffsetMinutes(-1400),
      updated_at: isoOffsetMinutes(-1400),
      deleted_at: null,
    },
    {
      id: 4,
      title: 'پاکت و جعبه بسته‌بندی',
      category: 'OTHER',
      amount: 480000,
      expense_date: todayDate,
      notes: '',
      recorded_by_id: 1,
      created_at: isoOffsetMinutes(-120),
      updated_at: isoOffsetMinutes(-120),
      deleted_at: null,
    },
    {
      id: 5,
      title: 'بنزین موتور پیک',
      category: 'DELIVERY',
      amount: 150000,
      expense_date: todayDate,
      notes: '',
      recorded_by_id: 1,
      created_at: isoOffsetMinutes(-60),
      updated_at: isoOffsetMinutes(-60),
      deleted_at: null,
    },
  ]

  const cashShifts: MockCashShiftRow[] = [
    {
      id: 1,
      status: 'CLOSED',
      opened_by_id: 1,
      closed_by_id: 1,
      opened_at: isoOffsetMinutes(-1500),
      closed_at: isoOffsetMinutes(-930),
      opening_float: 500000,
      expected_cash: 1740000,
      expected_card_pos: 980000,
      online_sales_total: 550000,
      actual_cash_counted: 1720000,
      actual_card_pos_counted: 980000,
      cash_discrepancy: -20000,
      card_pos_discrepancy: 0,
      closing_notes: 'کسری نقدی هنگام شمارش',
      created_at: isoOffsetMinutes(-1500),
      updated_at: isoOffsetMinutes(-930),
    },
  ]

  const siteSections: SiteSectionsMap = {
    hero: {
      title: 'پیتزا پابلو',
      subtitle:
        'در پیتزا پابلو، پیتزای تنوری ناپلی و برگرهای دست‌ساز با خمیر تخمیر طبیعی ۴۸ ساعته، پنیر تازه و سس‌های روز بدون مواد افزودنی آماده می‌شوند. طعمی خالص از دل آتش و نان تازه.',
      cta_text: 'مشاهده منو',
      cta_link: '/menu',
      background_image_url: '/img/homepage.webp',
    },
    header: {
      logo_url: '/svg/chef.svg',
      restaurant_name: 'پیتزا پابلو',
      tagline: 'طعم اصیل و ارگانیک',
      phone: '۰۲۱-۲۲۰۰۵۵۸۸',
      social_links: [],
    },
    footer: {
      copyright_text: 'تمامی حقوق برای آشپزخانه پیتزا پابلو محفوظ است.',
      address: 'تهران، خیابان ولیعصر، نرسیده به پارک وی، پلاک ۱۲۴',
      phone: '۰۲۱-۲۲۰۰۵۵۸۸',
      working_hours_text: 'همه‌روزه مطابق ساعت کاری اعلام‌شده با ارسال گرم درون و برون محدوده',
      social_links: [
        { label: 'اینستاگرام', url: 'https://instagram.com' },
        { label: 'تلگرام', url: 'https://t.me' },
      ],
    },
    announcement: {
      text: 'خمیر پیتزاهای ناپلی امروز با تخمیر ۴۸ ساعته آماده سرو است. گردونه شانس را امتحان کنید.',
      is_active: true,
      link: '/lucky-wheel',
    },
    lucky_wheel: {
      title: 'گردونه انتخاب غذای امروز',
      subtitle:
        'اگر بین گزینه‌های منوی اصلی مردد هستید، گردونه را بچرخانید تا یک غذای تصادفی برایتان انتخاب شود.',
      is_active: true,
    },
    about_us: {
      title: 'درباره آشپزخانه پیتزا پابلو',
      body: 'ما در پیتزا پابلو آشپزی روزانه را جایگزین مواد آماده و صنعتی کرده‌ایم. خمیر پیتزای ناپلی به مدت ۴۸ ساعت در دمای کنترل‌شده استراحت می‌کند، گوشت راسته گوساله هر صبح چرخ می‌شود و تمامی سس‌ها و دیپ‌ها در آشپزخانه خود مجموعه تهیه می‌شوند.',
      image_url: '/img/homepage.webp',
    },
  }

  const mediaAssets: MediaAssetAdmin[] = [
    {
      id: 1,
      kind: 'logo',
      title: 'لوگوی اصلی پیتزا پابلو',
      alt_text: 'لوگوی آشپزخانه پیتزا پابلو',
      file: '/svg/chef.svg',
      webp_file: null,
      created_at: nowIso,
    },
    {
      id: 2,
      kind: 'banner',
      title: 'بنر صفحه اصلی',
      alt_text: 'میز غذاهای دست‌ساز پیتزا پابلو',
      file: '/img/homepage.webp',
      webp_file: '/img/homepage.webp',
      created_at: nowIso,
    },
    {
      id: 3,
      kind: 'gallery',
      title: 'بشقاب سرو ویژه',
      alt_text: 'بشقاب برگر و پیتزای تنوری',
      file: '/img/placeholder.webp',
      webp_file: '/img/placeholder.webp',
      created_at: nowIso,
    },
  ]

  const notifications: MockNotificationRow[] = [
    {
      id: 1,
      customer_id: 2,
      kind: 'SYSTEM',
      title: 'دریافت کد اشتراک ویژه',
      message: 'تبریک! کد اشتراک شما VIP-1001 صادر شد و از این پس می‌توانید از تشویقی‌های ویژه بهره‌مند شوید.',
      order_id: null,
      is_read: false,
      read_at: null,
      created_at: isoOffsetMinutes(-1000),
    },
    {
      id: 2,
      customer_id: 2,
      kind: 'ORDER_PAID',
      title: 'پرداخت سفارش موفق بود',
      message: 'سفارش شما با شماره روزانه 1 ثبت و به آشپزخانه ارسال شد.',
      order_id: 101,
      is_read: false,
      read_at: null,
      created_at: isoOffsetMinutes(-8),
    },
    {
      id: 3,
      customer_id: 2,
      kind: 'PROMO',
      title: 'جایزه ویژه: تخفیف ۲۰ درصدی وفاداری',
      message: 'جایزه «تخفیف ۲۰ درصدی وفاداری» برای شما فعال شد.',
      order_id: null,
      is_read: true,
      read_at: isoOffsetMinutes(-400),
      created_at: isoOffsetMinutes(-500),
    },
  ]

  const favorites: MockFavoriteRow[] = [
    {
      id: 1,
      customer_id: 2,
      product_id: 1,
      created_at: isoOffsetMinutes(-1200),
      deleted_at: null,
    },
  ]

  const rewardTemplates: MockRewardTemplateRow[] = [
    {
      id: 1,
      title: 'تخفیف ۲۰ درصدی وفاداری',
      description: '۲۰ درصد تخفیف ویژه اعضای VIP تا سقف ۱۰۰ هزار تومان',
      reward_type: 'PERCENTAGE_DISCOUNT',
      discount_type: 'PERCENTAGE',
      discount_value: 20,
      max_discount_amount: 100000,
      target_product_id: null,
      free_quantity: 1,
      min_order_amount: 150000,
      default_duration_days: 30,
      default_max_uses: 2,
      is_active: true,
      deleted_at: null,
      created_at: isoOffsetMinutes(-3000),
      updated_at: nowIso,
    },
    {
      id: 2,
      title: 'ارسال رایگان ویژه',
      description: 'پیک رایگان برای سفارش‌های تحویل در محل',
      reward_type: 'FREE_DELIVERY',
      discount_type: 'FIXED',
      discount_value: 0,
      max_discount_amount: null,
      target_product_id: null,
      free_quantity: 1,
      min_order_amount: 0,
      default_duration_days: 14,
      default_max_uses: 1,
      is_active: true,
      deleted_at: null,
      created_at: isoOffsetMinutes(-2500),
      updated_at: nowIso,
    },
  ]

  const customerRewards: MockCustomerRewardRow[] = [
    {
      id: 1,
      customer_id: 2,
      template_id: 1,
      assigned_by_phone: '09123456789',
      valid_from: isoOffsetMinutes(-500),
      valid_until: isoOffsetMinutes(30 * 24 * 60),
      max_uses: 2,
      uses_count: 0,
      is_active: true,
      created_at: isoOffsetMinutes(-500),
      updated_at: isoOffsetMinutes(-500),
    },
    {
      id: 2,
      customer_id: 2,
      template_id: 2,
      assigned_by_phone: '09123456789',
      valid_from: isoOffsetMinutes(-300),
      valid_until: isoOffsetMinutes(14 * 24 * 60),
      max_uses: 1,
      uses_count: 0,
      is_active: true,
      created_at: isoOffsetMinutes(-300),
      updated_at: isoOffsetMinutes(-300),
    },
  ]

  const customerRewardUsages: MockCustomerRewardUsageRow[] = []

  return {
    restaurantSettings: {
      open_time: '00:00',
      close_time: '23:59',
      support_phone: '021-22005588',
      is_temporarily_closed: false,
      in_zone_delivery_fee: 50000,
      out_zone_delivery_fee: 100000,
      min_delivery_order_amount: 150000,
      packaging_fee: 15000,
      prep_time_buffer_minutes: 5,
      subscription_min_orders: 5,
      updated_at: nowIso,
    },
    siteSections,
    mediaAssets,
    categories,
    addons,
    products,
    productAddons,
    customers,
    addresses,
    customerNotes,
    notifications,
    favorites,
    rewardTemplates,
    customerRewards,
    customerRewardUsages,
    orders,
    payments,
    promoCodes,
    promoUsages,
    expenses,
    cashShifts,
    auditLogs: [],
    dailyCounter: { [todayDate]: 5 },
    nextIds: {
      category: 9,
      addon: 7,
      product: 17,
      productAddon: 16,
      customer: 4,
      address: 4,
      note: 2,
      notification: 4,
      favorite: 2,
      rewardTemplate: 3,
      customerReward: 3,
      customerRewardUsage: 1,
      order: 106,
      orderItem: 8,
      payment: 5,
      media: 4,
      promoCode: 3,
      promoUsage: 1,
      expense: 6,
      cashShift: 2,
      auditLog: 1,
    },
  }
}

export function resolveProductAddons(
  productId: number,
  productAddons: MockProductAddOnRow[],
  addons: AddOnAdmin[],
  includeUnavailable: boolean
): ProductAddOnAdmin[] {
  const addonById = new Map(addons.map(a => [a.id, a]))
  return productAddons
    .filter(link => link.product_id === productId)
    .map(link => {
      const addon = addonById.get(link.addon_id)
      if (!addon) return null
      if (!includeUnavailable && !addon.is_available) return null
      return {
        addon_id: addon.id,
        name: addon.name,
        price: addon.price,
        is_available: addon.is_available,
        min_quantity: link.min_quantity,
        max_quantity: link.max_quantity,
      }
    })
    .filter((item): item is ProductAddOnAdmin => item !== null)
    .sort((a, b) => a.name.localeCompare(b.name, 'fa'))
}
