<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ImagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import LazyImage from '~/components/ui/LazyImage.vue'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { backofficeApi } from '~/api'
import { useMenuStore } from '~/stores/menu'
import type {
  AddOnAdmin,
  AddonLinkInput,
  CategoryAdmin,
  ProductAdmin,
  ProductStatus,
  ProductWritePayload,
} from '~/types'
import { useStaffRole } from '~/composables/useStaffRole'

definePageMeta({
  backoffice: {
    title: 'کاتالوگ و افزودنی‌ها',
    subtitle: 'مدیریت محصولات، تخفیف‌ها، وضعیت موجودی و کلید توقف سریع افزودنی‌ها',
  },
})


const menuStore = useMenuStore()
const { formatToman, toPersianDigits } = usePersian()
const { canManage } = useStaffRole()

const activeTab = ref<'products' | 'categories' | 'addons'>('products')

const categories = ref<CategoryAdmin[]>([])
const addons = ref<AddOnAdmin[]>([])
const products = ref<ProductAdmin[]>([])
const loading = ref(true)

const productFilters = reactive({
  search: '',
  category_id: '' as number | '',
  status: '' as ProductStatus | '',
  is_main_dish: '' as 'true' | 'false' | '',
})

const productStatusOptions: Array<{ value: ProductStatus; label: string }> = [
  { value: 'AVAILABLE', label: 'موجود' },
  { value: 'OUT_OF_STOCK', label: 'ناموجود' },
  { value: 'HIDDEN', label: 'مخفی' },
]

const filterStatusOptions = computed(() => [{ value: '', label: 'همه' }, ...productStatusOptions])

const filterCategoryOptions = computed(() => [
  { value: '' as number | '', label: 'همه' },
  ...categories.value.map(category => ({ value: category.id as number | '', label: category.name })),
])

const productCategoryOptions = computed(() =>
  categories.value.map(category => ({ value: category.id as number, label: category.name })),
)

const productDialogRef = ref<HTMLDialogElement | null>(null)
const categoryDialogRef = ref<HTMLDialogElement | null>(null)
const addonDialogRef = ref<HTMLDialogElement | null>(null)

useDialogLightDismiss(productDialogRef, () => closeProductDialog())
useDialogLightDismiss(categoryDialogRef, () => closeCategoryDialog())
useDialogLightDismiss(addonDialogRef, () => closeAddonDialog())

const editingProductId = ref<number | null>(null)
const savingProduct = ref(false)
const uploadedProductImage = ref<string | undefined>(undefined)
const existingProductImageUrl = ref<string | null>(null)

const productForm = reactive({
  name: '',
  slug: '',
  category_id: 0,
  description: '',
  price: 0,
  compare_at_price: '' as number | '',
  status: 'AVAILABLE' as ProductStatus,
  is_main_dish: true,
  prep_time_minutes: 15,
  display_order: 1,
})

const selectedAddonMap = reactive<Record<number, { enabled: boolean; min_quantity: number; max_quantity: number }>>({})

const editingCategoryId = ref<number | null>(null)
const savingCategory = ref(false)
const categoryForm = reactive({
  name: '',
  slug: '',
  description: '',
  display_order: 1,
  is_active: true,
})
const categoryImageDataUrl = ref<string | null>(null)
const categoryImageName = ref('')

const editingAddonId = ref<number | null>(null)
const savingAddon = ref(false)
const addonForm = reactive({
  name: '',
  price: 0,
  is_available: true,
})

const statusLabels: Record<ProductStatus, string> = {
  AVAILABLE: 'موجود',
  OUT_OF_STOCK: 'ناموجود',
  HIDDEN: 'مخفی',
}

const categoryMap = computed(() => new Map(categories.value.map(c => [c.id, c])))

async function loadAllCatalogData() {
  loading.value = true
  try {
    const [catRes, addonRes, prodRes] = await Promise.all([
      backofficeApi.catalog.listCategories(),
      backofficeApi.catalog.listAddOns(),
      backofficeApi.catalog.listProducts({
        search: productFilters.search || undefined,
        category_id: productFilters.category_id ? Number(productFilters.category_id) : undefined,
        status: productFilters.status || undefined,
        is_main_dish:
          productFilters.is_main_dish === ''
            ? undefined
            : productFilters.is_main_dish === 'true',
        limit: 100,
      }),
    ])
    categories.value = catRes.results
    addons.value = addonRes.results
    products.value = prodRes.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات کاتالوگ')
  } finally {
    loading.value = false
  }
}

async function fetchProductsOnly() {
  try {
    const res = await backofficeApi.catalog.listProducts({
      search: productFilters.search || undefined,
      category_id: productFilters.category_id ? Number(productFilters.category_id) : undefined,
      status: productFilters.status || undefined,
      is_main_dish:
        productFilters.is_main_dish === ''
          ? undefined
          : productFilters.is_main_dish === 'true',
      limit: 100,
    })
    products.value = res.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در فیلتر محصولات')
  }
}

function generateSlug(source: string): string {
  return source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

function resetAddonSelectionMap() {
  for (const addon of addons.value) {
    selectedAddonMap[addon.id] = {
      enabled: false,
      min_quantity: 0,
      max_quantity: 2,
    }
  }
}

function openCreateProduct() {
  editingProductId.value = null
  uploadedProductImage.value = undefined
  existingProductImageUrl.value = null
  productForm.name = ''
  productForm.slug = ''
  productForm.category_id = categories.value[0]?.id ?? 0
  productForm.description = ''
  productForm.price = 150000
  productForm.compare_at_price = ''
  productForm.status = 'AVAILABLE'
  productForm.is_main_dish = true
  productForm.prep_time_minutes = 15
  productForm.display_order = products.value.length + 1
  resetAddonSelectionMap()
  productDialogRef.value?.showModal()
}

async function openEditProduct(prod: ProductAdmin) {
  try {
    const detail = await backofficeApi.catalog.getProduct(prod.id)
    editingProductId.value = detail.id
    uploadedProductImage.value = undefined
    existingProductImageUrl.value = detail.image_url
    productForm.name = detail.name
    productForm.slug = detail.slug
    productForm.category_id = detail.category.id
    productForm.description = detail.description
    productForm.price = detail.price
    productForm.compare_at_price = detail.compare_at_price ?? ''
    productForm.status = detail.status
    productForm.is_main_dish = detail.is_main_dish
    productForm.prep_time_minutes = detail.prep_time_minutes
    productForm.display_order = detail.display_order
    resetAddonSelectionMap()
    for (const link of detail.addons) {
      selectedAddonMap[link.addon_id] = {
        enabled: true,
        min_quantity: link.min_quantity,
        max_quantity: link.max_quantity,
      }
    }
    productDialogRef.value?.showModal()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در بارگذاری محصول')
  }
}

async function closeProductDialog() {
  await closeDialogSmoothly(productDialogRef.value)
}

function handleProductImageUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 10 * 1024 * 1024) {
    toast.error('حجم تصویر نباید بیشتر از ۱۰ مگابایت باشد')
    input.value = ''
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      uploadedProductImage.value = reader.result
    }
  }
  reader.readAsDataURL(file)
}

async function saveProduct() {
  if (!productForm.name.trim() || !productForm.category_id) {
    toast.error('نام محصول و دسته‌بندی الزامی است')
    return
  }
  const slugVal = productForm.slug.trim() || generateSlug(productForm.name) || `item-${Date.now()}`
  const addonLinks: AddonLinkInput[] = []
  for (const addon of addons.value) {
    const sel = selectedAddonMap[addon.id]
    if (sel?.enabled) {
      addonLinks.push({
        addon_id: addon.id,
        min_quantity: Math.max(0, Number(sel.min_quantity) || 0),
        max_quantity: Math.max(1, Number(sel.max_quantity) || 1),
      })
    }
  }

  const payload: ProductWritePayload = {
    name: productForm.name.trim(),
    slug: slugVal,
    category_id: Number(productForm.category_id),
    description: productForm.description.trim(),
    price: Number(productForm.price),
    compare_at_price: productForm.compare_at_price === '' ? null : Number(productForm.compare_at_price),
    status: productForm.status,
    is_main_dish: productForm.is_main_dish,
    prep_time_minutes: Number(productForm.prep_time_minutes) || 0,
    display_order: Number(productForm.display_order) || 0,
    addons: addonLinks,
  }

  savingProduct.value = true
  try {
    if (editingProductId.value !== null) {
      await backofficeApi.catalog.updateProduct(
        editingProductId.value,
        payload,
        uploadedProductImage.value
      )
      await backofficeApi.catalog.setProductAddons(editingProductId.value, addonLinks)
      toast.success('محصول با موفقیت ویرایش شد')
    } else {
      await backofficeApi.catalog.createProduct(payload, uploadedProductImage.value)
      toast.success('محصول جدید ایجاد شد')
    }
    await Promise.all([closeProductDialog(), loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره محصول ناموفق بود')
  } finally {
    savingProduct.value = false
  }
}

async function deleteProduct(prod: ProductAdmin) {
  try {
    await backofficeApi.catalog.deleteProduct(prod.id)
    toast.success(`محصول «${prod.name}» حذف شد`)
    await Promise.all([loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'خطا در حذف محصول')
  }
}

function openCreateCategory() {
  editingCategoryId.value = null
  categoryForm.name = ''
  categoryForm.slug = ''
  categoryForm.description = ''
  categoryForm.display_order = categories.value.length + 1
  categoryForm.is_active = true
  categoryImageDataUrl.value = null
  categoryImageName.value = ''
  categoryDialogRef.value?.showModal()
}

function openEditCategory(cat: CategoryAdmin) {
  editingCategoryId.value = cat.id
  categoryForm.name = cat.name
  categoryForm.slug = cat.slug
  categoryForm.description = cat.description
  categoryForm.display_order = cat.display_order
  categoryForm.is_active = cat.is_active
  categoryImageDataUrl.value = null
  categoryImageName.value = ''
  categoryDialogRef.value?.showModal()
}

function handleCategoryImageChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    toast.error('حجم تصویر نباید بیش از ۵ مگابایت باشد')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      categoryImageDataUrl.value = reader.result
      categoryImageName.value = file.name
    }
  }
  reader.readAsDataURL(file)
}

async function closeCategoryDialog() {
  await closeDialogSmoothly(categoryDialogRef.value)
}

async function saveCategory() {
  if (!categoryForm.name.trim()) {
    toast.error('نام دسته‌بندی الزامی است')
    return
  }
  const slugVal = categoryForm.slug.trim() || generateSlug(categoryForm.name) || `cat-${Date.now()}`
  const payload = {
    name: categoryForm.name.trim(),
    slug: slugVal,
    description: categoryForm.description.trim(),
    display_order: Number(categoryForm.display_order) || 0,
    is_active: categoryForm.is_active,
  }
  savingCategory.value = true
  try {
    let saved: CategoryAdmin
    if (editingCategoryId.value !== null) {
      saved = await backofficeApi.catalog.updateCategory(editingCategoryId.value, payload)
      toast.success('دسته‌بندی ویرایش شد')
    } else {
      saved = await backofficeApi.catalog.createCategory(payload)
      toast.success('دسته‌بندی جدید ثبت شد')
    }
    if (categoryImageDataUrl.value) {
      await backofficeApi.catalog.uploadCategoryImage(saved.id, categoryImageDataUrl.value)
    }
    await Promise.all([closeCategoryDialog(), loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره دسته‌بندی ناموفق بود')
  } finally {
    savingCategory.value = false
  }
}

async function toggleCategoryActive(cat: CategoryAdmin) {
  try {
    await backofficeApi.catalog.updateCategory(cat.id, { is_active: !cat.is_active })
    await Promise.all([loadAllCatalogData(), menuStore.fetchMenu(true)])
    toast.success('وضعیت دسته‌بندی تغییر کرد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود')
  }
}

async function deleteCategory(cat: CategoryAdmin) {
  try {
    await backofficeApi.catalog.deleteCategory(cat.id)
    toast.success(`دسته‌بندی «${cat.name}» حذف شد`)
    await Promise.all([loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'حذف دسته‌بندی ناموفق بود')
  }
}

function openCreateAddon() {
  editingAddonId.value = null
  addonForm.name = ''
  addonForm.price = 25000
  addonForm.is_available = true
  addonDialogRef.value?.showModal()
}

function openEditAddon(addon: AddOnAdmin) {
  editingAddonId.value = addon.id
  addonForm.name = addon.name
  addonForm.price = addon.price
  addonForm.is_available = addon.is_available
  addonDialogRef.value?.showModal()
}

async function closeAddonDialog() {
  await closeDialogSmoothly(addonDialogRef.value)
}

async function saveAddon() {
  if (!addonForm.name.trim()) {
    toast.error('نام افزودنی الزامی است')
    return
  }
  savingAddon.value = true
  try {
    const payload = {
      name: addonForm.name.trim(),
      price: Number(addonForm.price) || 0,
      is_available: addonForm.is_available,
    }
    if (editingAddonId.value !== null) {
      await backofficeApi.catalog.updateAddOn(editingAddonId.value, payload)
      toast.success('افزودنی ویرایش شد')
    } else {
      await backofficeApi.catalog.createAddOn(payload)
      toast.success('افزودنی جدید ثبت شد')
    }
    await Promise.all([closeAddonDialog(), loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره افزودنی ناموفق بود')
  } finally {
    savingAddon.value = false
  }
}

async function toggleAddonKillSwitch(addon: AddOnAdmin) {
  try {
    await backofficeApi.catalog.updateAddOn(addon.id, { is_available: !addon.is_available })
    await Promise.all([loadAllCatalogData(), menuStore.fetchMenu(true)])
    toast.success(addon.is_available ? 'افزودنی موقتاً غیرفعال شد' : 'افزودنی دوباره فعال شد')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود')
  }
}

async function deleteAddon(addon: AddOnAdmin) {
  try {
    await backofficeApi.catalog.deleteAddOn(addon.id)
    toast.success('افزودنی حذف شد')
    await Promise.all([loadAllCatalogData(), menuStore.fetchMenu(true)])
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'حذف افزودنی ناموفق بود')
  }
}

onMounted(() => {
  loadAllCatalogData()
})

useHead({
  title: 'مدیریت کاتالوگ و موجودی | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <div>
      <div class="space-y-6">
        <div role="tablist" aria-label="بخش‌های کاتالوگ" class="flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'products'"
            class="touch-target rounded-full px-5 py-2.5 text-sm font-bold transition-colors"
            :class="
              activeTab === 'products'
                ? 'bg-[#C81E1E] text-white'
                : 'border border-[#E5E5E5] bg-white text-[#141414] hover:bg-[#FAF8F5]'
            "
            @click="activeTab = 'products'"
          >
            محصولات ({{ toPersianDigits(products.length) }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'categories'"
            class="touch-target rounded-full px-5 py-2.5 text-sm font-bold transition-colors"
            :class="
              activeTab === 'categories'
                ? 'bg-[#C81E1E] text-white'
                : 'border border-[#E5E5E5] bg-white text-[#141414] hover:bg-[#FAF8F5]'
            "
            @click="activeTab = 'categories'"
          >
            دسته‌بندی‌ها ({{ toPersianDigits(categories.length) }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'addons'"
            class="touch-target rounded-full px-5 py-2.5 text-sm font-bold transition-colors"
            :class="
              activeTab === 'addons'
                ? 'bg-[#C81E1E] text-white'
                : 'border border-[#E5E5E5] bg-white text-[#141414] hover:bg-[#FAF8F5]'
            "
            @click="activeTab = 'addons'"
          >
            افزودنی‌ها ({{ toPersianDigits(addons.length) }})
          </button>
        </div>

        <section v-if="activeTab === 'products'" class="space-y-4">
          <div class="flex flex-wrap items-end justify-between gap-3 rounded-3xl border border-[#E5E5E5] bg-white p-4">
            <form class="flex flex-1 flex-wrap items-end gap-3" @submit.prevent="fetchProductsOnly">
              <div class="min-w-48 flex-1">
                <label for="cat-prod-search" class="mb-1 block text-xs font-semibold text-[#525252]">جستجوی محصول</label>
                <div class="relative">
                  <input
                    id="cat-prod-search"
                    v-model="productFilters.search"
                    type="search"
                    placeholder="نام یا نامک"
                    class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] py-2 ps-3 pe-9 text-sm"
                  />
                  <Search class="pointer-events-none absolute top-2.5 end-3 h-4 w-4 text-[#525252]" />
                </div>
              </div>
              <div>
                <label for="cat-prod-category" class="mb-1 block text-xs font-semibold text-[#525252]">دسته‌بندی</label>
                <AnimatedDropdown
                  id="cat-prod-category"
                  v-model="productFilters.category_id"
                  :options="filterCategoryOptions"
                  label="دسته‌بندی"
                  variant="soft"
                  class="py-2"
                  @change="fetchProductsOnly"
                />
              </div>
              <div>
                <label for="cat-prod-status" class="mb-1 block text-xs font-semibold text-[#525252]">وضعیت</label>
                <AnimatedDropdown
                  id="cat-prod-status"
                  v-model="productFilters.status"
                  :options="filterStatusOptions"
                  label="وضعیت"
                  variant="soft"
                  class="py-2"
                  @change="fetchProductsOnly"
                />
              </div>
              <button
                type="submit"
                class="touch-target rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-2 text-sm font-semibold hover:bg-[#FAF8F5]"
              >
                جستجو
              </button>
            </form>

            <button
              v-if="canManage"
              type="button"
              class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#C81E1E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#991B1B]"
              @click="openCreateProduct"
            >
              <Plus class="h-4 w-4" />
              <span>محصول جدید</span>
            </button>
          </div>

          <div class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm">
            <AdminTableSkeleton v-if="loading" :rows="6" flush label="در حال دریافت محصولات کاتالوگ" />
            <div v-else class="table-wrapper">
              <table class="responsive-admin-table w-full border-collapse text-sm">
                <caption class="visually-hidden">فهرست محصولات کاتالوگ</caption>
                <thead>
                  <tr class="border-b border-[#E5E5E5] text-start text-xs font-bold text-[#525252]">
                    <th scope="col" class="px-3 py-3 text-start">محصول</th>
                    <th scope="col" class="px-3 py-3 text-start">دسته</th>
                    <th scope="col" class="px-3 py-3 text-start">قیمت</th>
                    <th scope="col" class="px-3 py-3 text-start">وضعیت</th>
                    <th scope="col" class="px-3 py-3 text-start">عملیات</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E5E5E5]">
                  <tr v-for="prod in products" :key="prod.id" class="hover:bg-[#F3F1ED]">
                    <td data-label="محصول" class="px-3 py-3">
                      <div class="flex items-center gap-3">
                        <div v-if="prod.image_url" class="h-11 w-11 shrink-0">
                          <LazyImage
                            :src="prod.image_url"
                            :alt="prod.name"
                            width="44"
                            height="44"
                            loading="lazy"
                            rounded="xl"
                            img-class="h-full w-full object-cover border border-[#E5E5E5]"
                          />
                        </div>
                        <div>
                          <p class="font-bold text-[#141414]">{{ prod.name }}</p>
                          <p dir="ltr" class="text-xs text-[#737373]">{{ prod.slug }}</p>
                        </div>
                      </div>
                    </td>
                    <td data-label="دسته" class="px-3 py-3 text-xs font-semibold">
                      {{ prod.category.name }}
                    </td>
                    <td data-label="قیمت" class="px-3 py-3">
                      <p class="font-bold text-[#C81E1E]">{{ formatToman(prod.price) }}</p>
                      <p v-if="prod.compare_at_price" class="text-xs text-[#737373] line-through">
                        {{ formatToman(prod.compare_at_price) }}
                      </p>
                    </td>
                    <td data-label="وضعیت" class="px-3 py-3">
                      <span
                        class="inline-block rounded-full px-2.5 py-1 text-xs font-bold"
                        :class="
                          prod.status === 'AVAILABLE'
                            ? 'bg-[#EDF7ED] text-[#1E5E22]'
                            : prod.status === 'OUT_OF_STOCK'
                              ? 'bg-[#FEF2F2] text-[#C81E1E]'
                              : 'bg-[#FAF8F5] text-[#525252]'
                        "
                      >
                        {{ statusLabels[prod.status] }}
                      </span>
                    </td>
                    <td data-label="عملیات" class="px-3 py-3">
                      <div v-if="canManage" class="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          class="touch-target inline-flex items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#FAF8F5]"
                          @click="openEditProduct(prod)"
                        >
                          <Pencil class="h-3.5 w-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          class="touch-target inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#C81E1E] hover:bg-[#C81E1E] hover:text-white"
                          @click="deleteProduct(prod)"
                        >
                          <Trash2 class="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section v-else-if="activeTab === 'categories'" class="space-y-4">
          <div class="flex justify-end">
            <button
              v-if="canManage"
              type="button"
              class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#C81E1E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#991B1B]"
              @click="openCreateCategory"
            >
              <Plus class="h-4 w-4" />
              <span>دسته‌بندی جدید</span>
            </button>
          </div>

          <div class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm">
            <div class="table-wrapper">
              <table class="responsive-admin-table w-full border-collapse text-sm">
                <caption class="visually-hidden">فهرست دسته‌بندی‌های منو</caption>
                <thead>
                  <tr class="border-b border-[#E5E5E5] text-start text-xs font-bold text-[#525252]">
                    <th scope="col" class="px-3 py-3 text-start">ترتیب</th>
                    <th scope="col" class="px-3 py-3 text-start">عنوان</th>
                    <th scope="col" class="px-3 py-3 text-start">وضعیت</th>
                    <th scope="col" class="px-3 py-3 text-start">عملیات</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E5E5E5]">
                  <tr v-for="cat in categories" :key="cat.id" class="hover:bg-[#F3F1ED]">
                    <td data-label="ترتیب" class="px-3 py-3 font-bold">{{ toPersianDigits(cat.display_order) }}</td>
                    <td data-label="عنوان" class="px-3 py-3">
                      <p class="font-bold text-[#141414]">{{ cat.name }}</p>
                      <p dir="ltr" class="text-xs text-[#737373]">{{ cat.slug }}</p>
                    </td>
                    <td data-label="وضعیت" class="px-3 py-3">
                      <button
                        type="button"
                        :disabled="!canManage"
                        class="touch-target rounded-full px-3 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60"
                        :class="cat.is_active ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#FEF2F2] text-[#C81E1E]'"
                        @click="toggleCategoryActive(cat)"
                      >
                        {{ cat.is_active ? 'فعال' : 'غیرفعال' }}
                      </button>
                    </td>
                    <td data-label="عملیات" class="px-3 py-3">
                      <div v-if="canManage" class="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          class="touch-target rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#FAF8F5]"
                          @click="openEditCategory(cat)"
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          class="touch-target rounded-full bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#C81E1E]"
                          @click="deleteCategory(cat)"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section v-else class="space-y-4">
          <div class="flex justify-end">
            <button
              v-if="canManage"
              type="button"
              class="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#C81E1E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#991B1B]"
              @click="openCreateAddon"
            >
              <Plus class="h-4 w-4" />
              <span>افزودنی جدید</span>
            </button>
          </div>

          <div class="rounded-3xl border border-[#E5E5E5] bg-white p-4 shadow-sm">
            <div class="table-wrapper">
              <table class="responsive-admin-table w-full border-collapse text-sm">
                <caption class="visually-hidden">فهرست افزودنی‌های غذا</caption>
                <thead>
                  <tr class="border-b border-[#E5E5E5] text-start text-xs font-bold text-[#525252]">
                    <th scope="col" class="px-3 py-3 text-start">نام افزودنی</th>
                    <th scope="col" class="px-3 py-3 text-start">قیمت</th>
                    <th scope="col" class="px-3 py-3 text-start">توقف اضطراری (موجودی)</th>
                    <th scope="col" class="px-3 py-3 text-start">عملیات</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E5E5E5]">
                  <tr v-for="addon in addons" :key="addon.id" class="hover:bg-[#F3F1ED]">
                    <td data-label="نام" class="px-3 py-3 font-bold text-[#141414]">{{ addon.name }}</td>
                    <td data-label="قیمت" class="px-3 py-3 font-bold text-[#C81E1E]">{{ formatToman(addon.price) }}</td>
                    <td data-label="وضعیت" class="px-3 py-3">
                      <button
                        type="button"
                        :disabled="!canManage"
                        class="touch-target rounded-full px-4 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60"
                        :class="addon.is_available ? 'bg-[#EDF7ED] text-[#1E5E22]' : 'bg-[#FEF2F2] text-[#C81E1E]'"
                        @click="toggleAddonKillSwitch(addon)"
                      >
                        {{ addon.is_available ? 'موجود (فعال)' : 'توقف موقت (ناموجود)' }}
                      </button>
                    </td>
                    <td data-label="عملیات" class="px-3 py-3">
                      <div v-if="canManage" class="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          class="touch-target rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#FAF8F5]"
                          @click="openEditAddon(addon)"
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          class="touch-target rounded-full bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#C81E1E]"
                          @click="deleteAddon(addon)"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>

    <dialog
      ref="productDialogRef"
      closedby="any"
      aria-labelledby="prod-dialog-title"
      class="modal-top-layer m-auto w-full max-w-2xl rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="max-h-[90vh] overflow-y-auto p-6 sm:p-8">
        <div class="mb-5 flex items-center justify-between gap-4 border-b border-[#E5E5E5] pb-4">
          <h2 id="prod-dialog-title" class="text-xl font-extrabold">
            {{ editingProductId !== null ? 'ویرایش محصول' : 'ایجاد محصول جدید' }}
          </h2>
          <button
            type="button"
            class="touch-target rounded-full px-3 py-1.5 text-sm font-semibold text-[#525252]"
            @click="closeProductDialog"
          >
            بستن
          </button>
        </div>

        <form class="space-y-4 text-sm" @submit.prevent="saveProduct">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label for="pf-name" class="mb-1 block font-semibold">نام محصول *</label>
              <input id="pf-name" v-model="productForm.name" type="text" required class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
            </div>
            <div>
              <label for="pf-slug" class="mb-1 block font-semibold">نامک (Slug)</label>
              <input id="pf-slug" v-model="productForm.slug" type="text" dir="ltr" placeholder="auto-from-name" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
            </div>
            <div>
              <label for="pf-cat" class="mb-1 block font-semibold">دسته‌بندی *</label>
              <AnimatedDropdown
                id="pf-cat"
                v-model.number="productForm.category_id"
                :options="productCategoryOptions"
                label="دسته‌بندی"
                placeholder="انتخاب دسته‌بندی"
                variant="soft"
                block
                class="py-2.5"
              />
            </div>
            <div>
              <label for="pf-status" class="mb-1 block font-semibold">وضعیت فروش</label>
              <AnimatedDropdown
                id="pf-status"
                v-model="productForm.status"
                :options="productStatusOptions"
                label="وضعیت فروش"
                variant="soft"
                block
                class="py-2.5"
              />
            </div>
            <div>
              <label for="pf-price" class="mb-1 block font-semibold">قیمت فروش (تومان) *</label>
              <input id="pf-price" v-model.number="productForm.price" type="number" min="0" dir="ltr" required class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
            </div>
            <div>
              <label for="pf-compare" class="mb-1 block font-semibold">قیمت قبل از تخفیف (اختیاری)</label>
              <input id="pf-compare" v-model="productForm.compare_at_price" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
            </div>
            <div>
              <label for="pf-prep" class="mb-1 block font-semibold">زمان آماده‌سازی (دقیقه)</label>
              <input id="pf-prep" v-model.number="productForm.prep_time_minutes" type="number" min="0" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
            </div>
          </div>

          <div>
            <label for="pf-desc" class="mb-1 block font-semibold">توضیحات</label>
            <textarea id="pf-desc" v-model="productForm.description" v-autogrow rows="2" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>

          <div class="flex flex-wrap items-center gap-4">
            <label class="flex items-center gap-2 font-semibold">
              <input v-model="productForm.is_main_dish" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
              <span>جزو غذاهای اصلی است (پیش‌نیاز نوشیدنی/پیشنهادی)</span>
            </label>
            <div>
              <label for="pf-order" class="me-2 font-semibold">ترتیب نمایش:</label>
              <input id="pf-order" v-model.number="productForm.display_order" type="number" dir="ltr" class="w-20 rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-2.5 py-1 text-center" />
            </div>
          </div>

          <div class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
            <label for="pf-img" class="mb-2 flex items-center gap-2 font-bold">
              <ImagePlus class="h-4 w-4" />
              <span>تصویر محصول (حداکثر ۱۰ مگابایت)</span>
            </label>
            <input id="pf-img" type="file" accept="image/*" class="text-xs" @change="handleProductImageUpload" />
            <img
              v-if="uploadedProductImage || existingProductImageUrl"
              :src="uploadedProductImage || existingProductImageUrl || ''"
              alt="پیش‌نمایش تصویر محصول"
              class="mt-3 h-24 w-36 rounded-xl border border-[#E5E5E5] object-cover"
            />
          </div>

          <div v-if="addons.length > 0" class="rounded-2xl border border-[#E5E5E5] bg-[#F3F1ED] p-4">
            <p class="mb-3 font-bold">افزودنی‌های مجاز برای این محصول</p>
            <div class="space-y-2">
              <template v-for="addon in addons" :key="addon.id">
                <div
                  v-if="selectedAddonMap[addon.id]"
                  class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E5E5] bg-white px-3 py-2"
                >
                  <label class="flex items-center gap-2 font-semibold">
                    <input
                      v-model="selectedAddonMap[addon.id]!.enabled"
                      type="checkbox"
                      class="h-4 w-4 accent-[#C81E1E]"
                    />
                    <span>{{ addon.name }} ({{ formatToman(addon.price) }})</span>
                  </label>
                  <div v-if="selectedAddonMap[addon.id]!.enabled" class="flex items-center gap-2 text-xs">
                    <label :for="`min-${addon.id}`">کمینه:</label>
                    <input
                      :id="`min-${addon.id}`"
                      v-model.number="selectedAddonMap[addon.id]!.min_quantity"
                      type="number"
                      min="0"
                      dir="ltr"
                      class="w-14 rounded-lg border border-[#E5E5E5] px-2 py-1 text-center"
                    />
                    <label :for="`max-${addon.id}`">بیشینه:</label>
                    <input
                      :id="`max-${addon.id}`"
                      v-model.number="selectedAddonMap[addon.id]!.max_quantity"
                      type="number"
                      min="1"
                      dir="ltr"
                      class="w-14 rounded-lg border border-[#E5E5E5] px-2 py-1 text-center"
                    />
                  </div>
                </div>
              </template>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2.5 font-semibold" @click="closeProductDialog">
              انصراف
            </button>
            <button type="submit" :disabled="savingProduct" class="touch-target rounded-full bg-[#C81E1E] px-7 py-2.5 font-bold text-white">
              {{ savingProduct ? 'در حال ذخیره...' : 'ذخیره محصول' }}
            </button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog
      ref="categoryDialogRef"
      closedby="any"
      aria-labelledby="cat-dialog-title"
      class="modal-top-layer m-auto w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="p-6 sm:p-7">
        <h2 id="cat-dialog-title" class="mb-4 text-xl font-extrabold">
          {{ editingCategoryId !== null ? 'ویرایش دسته‌بندی' : 'دسته‌بندی جدید' }}
        </h2>
        <form class="space-y-4 text-sm" @submit.prevent="saveCategory">
          <div>
            <label for="cf-name" class="mb-1 block font-semibold">نام دسته‌بندی *</label>
            <input id="cf-name" v-model="categoryForm.name" type="text" required class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>
          <div>
            <label for="cf-slug" class="mb-1 block font-semibold">نامک (Slug)</label>
            <input id="cf-slug" v-model="categoryForm.slug" type="text" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>
          <div>
            <label for="cf-order" class="mb-1 block font-semibold">ترتیب نمایش</label>
            <input id="cf-order" v-model.number="categoryForm.display_order" type="number" dir="ltr" class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>
          <label class="flex items-center gap-2 font-semibold">
            <input v-model="categoryForm.is_active" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
            <span>دسته‌بندی فعال است</span>
          </label>
          <div>
            <span class="mb-1 block font-semibold">تصویر دسته‌بندی</span>
            <div class="flex flex-wrap items-center gap-2">
              <label class="touch-target inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E5E5E5] bg-[#F3F1ED] px-4 py-2 text-xs font-semibold">
                <span>انتخاب تصویر</span>
                <input type="file" accept="image/*" class="hidden" @change="handleCategoryImageChange" />
              </label>
              <button
                v-if="categoryImageDataUrl"
                type="button"
                class="touch-target rounded-full border border-[#E5E5E5] px-4"
                @click="categoryImageDataUrl = null; categoryImageName = ''"
              >
                حذف
              </button>
            </div>
            <p v-if="categoryImageName" dir="ltr" class="mt-1 truncate text-xs font-mono text-[#525252]">
              {{ categoryImageName }}
            </p>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2" @click="closeCategoryDialog">
              انصراف
            </button>
            <button type="submit" :disabled="savingCategory" class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 font-bold text-white">
              ذخیره
            </button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog
      ref="addonDialogRef"
      closedby="any"
      aria-labelledby="addon-dialog-title"
      class="modal-top-layer m-auto w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-[var(--shadow-lg)]"
    >
      <div class="p-6 sm:p-7">
        <h2 id="addon-dialog-title" class="mb-4 text-xl font-extrabold">
          {{ editingAddonId !== null ? 'ویرایش افزودنی' : 'افزودنی جدید' }}
        </h2>
        <form class="space-y-4 text-sm" @submit.prevent="saveAddon">
          <div>
            <label for="af-name" class="mb-1 block font-semibold">نام افزودنی *</label>
            <input id="af-name" v-model="addonForm.name" type="text" required class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>
          <div>
            <label for="af-price" class="mb-1 block font-semibold">قیمت (تومان) *</label>
            <input id="af-price" v-model.number="addonForm.price" type="number" min="0" dir="ltr" required class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3.5 py-2.5" />
          </div>
          <label class="flex items-center gap-2 font-semibold">
            <input v-model="addonForm.is_available" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
            <span>در دسترس و قابل سفارش</span>
          </label>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2" @click="closeAddonDialog">
              انصراف
            </button>
            <button type="submit" :disabled="savingAddon" class="touch-target rounded-full bg-[#C81E1E] px-6 py-2 font-bold text-white">
              ذخیره
            </button>
          </div>
        </form>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
@container (width < 42rem) {
  .responsive-admin-table thead {
    display: none;
  }

  .responsive-admin-table tr {
    display: block;
    margin-bottom: 1rem;
    border: 1px solid #E5E5E5;
    border-radius: 1rem;
    padding: 0.75rem 1rem;
  }

  .responsive-admin-table td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.375rem 0;
    border-bottom: 1px solid #FAF8F5;
  }

  .responsive-admin-table td:last-child {
    border-bottom: none;
  }

  .responsive-admin-table td::before {
    content: attr(data-label);
    font-weight: 700;
    font-size: 0.75rem;
    color: #525252;
  }
}
</style>
