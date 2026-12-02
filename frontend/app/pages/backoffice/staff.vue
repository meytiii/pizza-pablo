<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { KeyRound, Pencil, Plus, ShieldCheck, UserCog } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useBackofficeReload } from '~/composables/useBackofficeReload'
import AnimatedDropdown from '~/components/ui/AnimatedDropdown.vue'
import AdminTableSkeleton from '~/components/skeletons/AdminTableSkeleton.vue'
import { closeDialogSmoothly, useDialogLightDismiss } from '~/composables/useDialogControl'
import { backofficeApi } from '~/services/api'
import { useBackofficeStore } from '~/stores/backoffice'
import type { StaffCreatePayload, StaffListRow, StaffRole, StaffUpdatePayload } from '~/types'

definePageMeta({
  backoffice: {
    title: 'مدیریت کارمندان',
    subtitle: 'ایجاد حساب، تعیین نقش و بازنشانی رمز عبور کارکنان رستوران',
  },
})

useBackofficeReload(loadStaff)

const { formatDateTime, toPersianDigits } = usePersian()
const backofficeStore = useBackofficeStore()

const staffRows = ref<StaffListRow[]>([])
const loading = ref(true)
const saving = ref(false)
const resetting = ref(false)

const formDialogRef = ref<HTMLDialogElement | null>(null)
const passwordDialogRef = ref<HTMLDialogElement | null>(null)
const editingId = ref<number | null>(null)
const passwordTarget = ref<StaffListRow | null>(null)

const roleLabels: Record<StaffRole, string> = {
  KITCHEN: 'آشپزخانه',
  CASHIER: 'صندوقدار',
  MANAGER: 'مدیر کل',
}

const roleSelectOptions = (['MANAGER', 'CASHIER', 'KITCHEN'] as StaffRole[]).map(role => ({
  value: role,
  label: roleLabels[role],
}))

const form = reactive({
  phone: '',
  full_name: '',
  password: '',
  staff_role: 'CASHIER' as StaffRole,
  confirm_promotion: false,
  is_active: true,
  is_blocked: false,
})

const passwordForm = reactive({ new_password: '' })

const isEditing = computed(() => editingId.value !== null)
const isEditingSelf = computed(
  () => editingId.value !== null && editingId.value === backofficeStore.staff?.id
)

useDialogLightDismiss(formDialogRef, () => {
  void closeFormDialog()
})

useDialogLightDismiss(passwordDialogRef, () => {
  void closePasswordDialog()
})

function roleBadgeClass(role: StaffRole): string {
  if (role === 'MANAGER') return 'bg-[#141414] text-white'
  if (role === 'CASHIER') return 'bg-[#FFF7ED] text-[#C2410C]'
  return 'bg-[#F3F1ED] text-[#525252]'
}

async function loadStaff() {
  loading.value = true
  try {
    const res = await backofficeApi.staff.list({ limit: 100 })
    staffRows.value = res.results
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'دریافت فهرست کارمندان ناموفق بود')
  } finally {
    loading.value = false
  }
}

function openCreateDialog() {
  editingId.value = null
  form.phone = ''
  form.full_name = ''
  form.password = ''
  form.staff_role = 'CASHIER'
  form.confirm_promotion = false
  form.is_active = true
  form.is_blocked = false
  formDialogRef.value?.showModal()
}

function openEditDialog(row: StaffListRow) {
  editingId.value = row.id
  form.phone = row.phone
  form.full_name = row.full_name
  form.password = ''
  form.staff_role = row.staff_role
  form.confirm_promotion = false
  form.is_active = row.is_active
  form.is_blocked = row.is_blocked
  formDialogRef.value?.showModal()
}

async function closeFormDialog() {
  await closeDialogSmoothly(formDialogRef.value)
}

async function closePasswordDialog() {
  await closeDialogSmoothly(passwordDialogRef.value)
}

async function handleSubmit() {
  saving.value = true
  try {
    if (isEditing.value && editingId.value !== null) {
      const payload: StaffUpdatePayload = { full_name: form.full_name.trim() }
      if (!isEditingSelf.value) {
        payload.staff_role = form.staff_role
        payload.is_active = form.is_active
        payload.is_blocked = form.is_blocked
      }
      await backofficeApi.staff.update(editingId.value, payload)
      toast.success('اطلاعات کارمند به‌روزرسانی شد')
    } else {
      const payload: StaffCreatePayload = {
        phone: form.phone.trim(),
        full_name: form.full_name.trim(),
        password: form.password,
        staff_role: form.staff_role,
        confirm_promotion: form.confirm_promotion,
      }
      await backofficeApi.staff.create(payload)
      toast.success('حساب کارمند ایجاد شد')
    }
    await closeFormDialog()
    await loadStaff()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ذخیره اطلاعات کارمند ناموفق بود')
  } finally {
    saving.value = false
  }
}

function openPasswordDialog(row: StaffListRow) {
  passwordTarget.value = row
  passwordForm.new_password = ''
  passwordDialogRef.value?.showModal()
}

async function handleResetPassword() {
  if (!passwordTarget.value) return
  resetting.value = true
  try {
    await backofficeApi.staff.resetPassword(passwordTarget.value.id, {
      new_password: passwordForm.new_password,
    })
    toast.success('رمز عبور کارمند بازنشانی شد')
    await closePasswordDialog()
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'بازنشانی رمز عبور ناموفق بود')
  } finally {
    resetting.value = false
  }
}

onMounted(async () => {
  await backofficeStore.hydrateSession()
  if (!backofficeStore.isManager) {
    loading.value = false
    return
  }
  await loadStaff()
})

useHead({
  title: 'مدیریت کارمندان | پنل مدیریت پیتزا پابلو',
})
</script>

<template>
  <div>
    <Teleport to="#backoffice-header-actions">
      <button
        v-if="backofficeStore.isManager"
        type="button"
        class="touch-target inline-flex items-center gap-2 rounded-full bg-[#C81E1E] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#991B1B]"
        @click="openCreateDialog"
      >
        <Plus class="h-4 w-4" />
        <span>افزودن کارمند</span>
      </button>
    </Teleport>

    <div
      v-if="!backofficeStore.isManager"
      role="alert"
      class="rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center"
    >
      <ShieldCheck class="mx-auto mb-3 h-8 w-8 text-[#C81E1E]" />
      <p class="text-base font-bold text-[#141414]">دسترسی محدود</p>
      <p class="mt-1 text-sm text-[#525252]">
        مدیریت کارمندان فقط برای نقش «مدیر کل» فعال است.
      </p>
    </div>

    <AdminTableSkeleton
      v-else-if="loading"
      :rows="6"
      :columns="5"
      label="در حال دریافت فهرست کارمندان"
    />

    <div
      v-else-if="staffRows.length === 0"
      class="rounded-3xl border border-[#E5E5E5] bg-white p-8 text-center"
    >
      <UserCog class="mx-auto mb-3 h-8 w-8 text-[#737373]" />
      <p class="text-base font-bold text-[#141414]">هنوز کارمندی ثبت نشده است</p>
      <p class="mt-1 text-sm text-[#525252]">با دکمه «افزودن کارمند» اولین حساب را بسازید.</p>
    </div>

    <div v-else class="overflow-hidden rounded-3xl border border-[#E5E5E5] bg-white">
      <table class="w-full text-start text-sm">
        <thead class="bg-[#FAF8F5] text-xs font-bold text-[#525252]">
          <tr>
            <th scope="col" class="px-4 py-3 text-start">کارمند</th>
            <th scope="col" class="px-4 py-3 text-start">نقش</th>
            <th scope="col" class="px-4 py-3 text-start">وضعیت</th>
            <th scope="col" class="px-4 py-3 text-start">تاریخ عضویت</th>
            <th scope="col" class="px-4 py-3 text-start">عملیات</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in staffRows"
            :key="row.id"
            class="border-t border-[#E5E5E5] transition-colors hover:bg-[#FAF8F5]"
          >
            <td class="px-4 py-3">
              <p class="font-bold text-[#141414]">{{ row.full_name || 'بدون نام' }}</p>
              <p dir="ltr" class="mt-0.5 text-xs font-semibold text-[#737373]">
                {{ toPersianDigits(row.phone) }}
              </p>
            </td>
            <td class="px-4 py-3">
              <span
                class="inline-flex rounded-full px-3 py-1 text-xs font-bold"
                :class="roleBadgeClass(row.staff_role)"
              >
                {{ roleLabels[row.staff_role] }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span
                v-if="row.is_blocked"
                class="inline-flex rounded-full bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#C81E1E]"
              >
                مسدود
              </span>
              <span
                v-else-if="!row.is_active"
                class="inline-flex rounded-full bg-[#F3F1ED] px-3 py-1 text-xs font-bold text-[#525252]"
              >
                غیرفعال
              </span>
              <span
                v-else
                class="inline-flex rounded-full bg-[#EDF7ED] px-3 py-1 text-xs font-bold text-[#1E5E22]"
              >
                فعال
              </span>
            </td>
            <td class="px-4 py-3 text-xs text-[#525252]">
              {{ formatDateTime(row.date_joined) }}
            </td>
            <td class="px-4 py-3">
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] px-3 py-1.5 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E]"
                  @click="openEditDialog(row)"
                >
                  <Pencil class="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
                <button
                  type="button"
                  class="touch-target inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] px-3 py-1.5 text-xs font-bold text-[#141414] transition-colors hover:border-[#C81E1E] hover:text-[#C81E1E]"
                  @click="openPasswordDialog(row)"
                >
                  <KeyRound class="h-3.5 w-3.5" />
                  <span>رمز عبور</span>
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <dialog
      ref="formDialogRef"
      class="w-full max-w-lg rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-lg backdrop:bg-[#141414]/50"
      aria-labelledby="staff-form-title"
    >
      <form class="space-y-4 p-6" @submit.prevent="handleSubmit">
        <h2 id="staff-form-title" class="text-lg font-extrabold">
          {{ isEditing ? 'ویرایش کارمند' : 'افزودن کارمند' }}
        </h2>

        <div v-if="!isEditing" class="space-y-3">
          <div>
            <label for="staff-phone" class="mb-1 block text-xs font-bold text-[#525252]">شماره موبایل</label>
            <input
              id="staff-phone"
              v-model="form.phone"
              dir="ltr"
              type="tel"
              inputmode="numeric"
              required
              placeholder="09xxxxxxxxx"
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label for="staff-password" class="mb-1 block text-xs font-bold text-[#525252]">رمز عبور</label>
            <input
              id="staff-password"
              v-model="form.password"
              dir="ltr"
              type="password"
              minlength="8"
              required
              class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2.5 text-sm"
            />
            <p class="mt-1 text-[11px] text-[#737373]">حداقل ۸ کاراکتر</p>
          </div>
          <label class="flex items-center gap-2 text-xs font-semibold text-[#525252]">
            <input v-model="form.confirm_promotion" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
            <span>در صورت وجود حساب مشتری با این شماره، به کارمند ارتقا یابد</span>
          </label>
        </div>

        <div>
          <label for="staff-name" class="mb-1 block text-xs font-bold text-[#525252]">نام و نام خانوادگی</label>
          <input
            id="staff-name"
            v-model="form.full_name"
            type="text"
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2.5 text-sm"
          />
        </div>

        <div>
          <label for="staff-role" class="mb-1 block text-xs font-bold text-[#525252]">نقش</label>
          <AnimatedDropdown
            id="staff-role"
            v-model="form.staff_role"
            :options="roleSelectOptions"
            :disabled="isEditingSelf"
            label="نقش"
            variant="soft"
            block
            class="py-2.5"
          />
          <p v-if="isEditingSelf" class="mt-1 text-[11px] text-[#737373]">
            نقش و وضعیت دسترسی حساب خودتان قابل تغییر نیست.
          </p>
        </div>

        <div v-if="isEditing && !isEditingSelf" class="flex flex-wrap gap-4">
          <label class="flex items-center gap-2 text-xs font-semibold text-[#525252]">
            <input v-model="form.is_active" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
            <span>فعال</span>
          </label>
          <label class="flex items-center gap-2 text-xs font-semibold text-[#525252]">
            <input v-model="form.is_blocked" type="checkbox" class="h-4 w-4 accent-[#C81E1E]" />
            <span>مسدود</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2 text-sm font-bold text-[#525252]"
            @click="closeFormDialog"
          >
            انصراف
          </button>
          <button
            type="submit"
            :disabled="saving"
            class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {{ saving ? 'در حال ذخیره...' : 'ذخیره' }}
          </button>
        </div>
      </form>
    </dialog>

    <dialog
      ref="passwordDialogRef"
      class="w-full max-w-md rounded-3xl border border-[#E5E5E5] bg-white p-0 text-[#141414] shadow-lg backdrop:bg-[#141414]/50"
      aria-labelledby="staff-password-title"
    >
      <form class="space-y-4 p-6" @submit.prevent="handleResetPassword">
        <h2 id="staff-password-title" class="text-lg font-extrabold">بازنشانی رمز عبور</h2>
        <p class="text-xs text-[#525252]">
          رمز عبور جدید برای
          <span class="font-bold text-[#141414]">{{ passwordTarget?.full_name || 'کارمند' }}</span>
        </p>
        <div>
          <label for="staff-new-password" class="mb-1 block text-xs font-bold text-[#525252]">رمز عبور جدید</label>
          <input
            id="staff-new-password"
            v-model="passwordForm.new_password"
            dir="ltr"
            type="password"
            minlength="8"
            required
            class="w-full rounded-xl border border-[#E5E5E5] bg-[#F3F1ED] px-3 py-2.5 text-sm"
          />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            class="touch-target rounded-full border border-[#E5E5E5] px-5 py-2 text-sm font-bold text-[#525252]"
            @click="closePasswordDialog"
          >
            انصراف
          </button>
          <button
            type="submit"
            :disabled="resetting"
            class="touch-target rounded-full bg-[#C81E1E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {{ resetting ? 'در حال ذخیره...' : 'بازنشانی' }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>
