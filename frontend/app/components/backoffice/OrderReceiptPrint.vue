<script setup lang="ts">
import {
  DELIVERY_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from '~/utils/orderLabels'
import type { OrderReceipt } from '~/types'

defineProps<{ receipt: OrderReceipt | null }>()

const { formatDateTime, formatToman, toPersianDigits } = usePersian()
</script>

<template>
  <section v-if="receipt" class="print-only-receipt hidden p-4 text-xs leading-6">
    <div class="border-b border-dashed border-black pb-2 text-center">
      <p class="text-base font-extrabold">پیتزا پابلو</p>
      <p class="text-sm font-extrabold">فیش آشپزخانه</p>
      <p class="text-lg font-extrabold">
        شماره نوبت: #{{ toPersianDigits(receipt.kitchen_ticket.daily_number ?? receipt.kitchen_ticket.order_id) }}
      </p>
      <p>{{ formatDateTime(receipt.kitchen_ticket.paid_at) }}</p>
    </div>

    <div class="space-y-1 border-b border-dashed border-black py-2">
      <p>نوع تحویل: {{ DELIVERY_TYPE_LABELS[receipt.kitchen_ticket.delivery_type] }}</p>
      <p v-if="receipt.customer_name">مشتری: {{ receipt.customer_name }}</p>
      <p v-if="receipt.customer_phone" dir="ltr" class="text-start">
        موبایل: {{ toPersianDigits(receipt.customer_phone) }}
      </p>
      <p v-if="receipt.customer_receipt.delivery_address_snapshot">
        نشانی: {{ receipt.customer_receipt.delivery_address_snapshot }}
      </p>
      <p v-if="receipt.kitchen_ticket.notes_to_kitchen" class="font-bold">
        یادداشت: {{ receipt.kitchen_ticket.notes_to_kitchen }}
      </p>
    </div>

    <div class="space-y-1 border-b border-dashed border-black py-2">
      <div v-for="(item, idx) in receipt.kitchen_ticket.items" :key="`kitchen-${idx}`">
        <div class="flex justify-between font-bold">
          <span>
            {{ toPersianDigits(item.quantity) }}x {{ item.name }}
            <template v-if="item.is_reward_item"> [جایزه اشتراک]</template>
          </span>
        </div>
        <div v-for="(addon, addonIdx) in item.addons" :key="`kitchen-addon-${idx}-${addonIdx}`" class="ps-3">
          + {{ toPersianDigits(addon.quantity) }}x {{ addon.addon_name }}
        </div>
      </div>
    </div>

    <div class="my-3 border-y border-dashed border-black py-2 text-center">
      <p class="text-sm font-extrabold">رسید مشتری</p>
      <p class="text-lg font-extrabold">
        #{{ toPersianDigits(receipt.customer_receipt.daily_number ?? receipt.customer_receipt.order_id) }}
      </p>
      <p>{{ formatDateTime(receipt.customer_receipt.paid_at) }}</p>
    </div>

    <div class="space-y-1 border-b border-dashed border-black py-2">
      <p>نوع تحویل: {{ DELIVERY_TYPE_LABELS[receipt.customer_receipt.delivery_type] }}</p>
      <p>روش پرداخت: {{ PAYMENT_METHOD_LABELS[receipt.customer_receipt.payment_method] }}</p>
      <p v-if="receipt.customer_phone" dir="ltr" class="text-start">
        موبایل: {{ toPersianDigits(receipt.customer_phone) }}
      </p>
      <p v-if="receipt.customer_subscription_code" dir="ltr" class="text-start">
        کد اشتراک: {{ receipt.customer_subscription_code }}
      </p>
      <p v-if="receipt.customer_receipt.delivery_address_snapshot">
        نشانی: {{ receipt.customer_receipt.delivery_address_snapshot }}
      </p>
    </div>

    <div class="space-y-1 border-b border-dashed border-black py-2">
      <div v-for="(item, idx) in receipt.customer_receipt.items" :key="`customer-${idx}`">
        <div class="flex justify-between font-bold">
          <span>
            {{ toPersianDigits(item.quantity) }}x {{ item.name }}
            <template v-if="item.is_reward_item"> [جایزه اشتراک]</template>
          </span>
          <span>{{ formatToman(item.line_total) }}</span>
        </div>
        <div
          v-for="(addon, addonIdx) in item.addons"
          :key="`customer-addon-${idx}-${addonIdx}`"
          class="flex justify-between ps-3"
        >
          <span>+ {{ toPersianDigits(addon.quantity) }}x {{ addon.addon_name }}</span>
          <span v-if="addon.line_total !== undefined">{{ formatToman(addon.line_total) }}</span>
        </div>
      </div>
    </div>

    <div class="space-y-0.5 border-b border-dashed border-black py-2">
      <div class="flex justify-between">
        <span>جمع غذاها</span>
        <span>{{ formatToman(receipt.customer_receipt.subtotal) }}</span>
      </div>
      <div v-if="receipt.customer_receipt.packaging_fee > 0" class="flex justify-between">
        <span>بسته‌بندی</span>
        <span>{{ formatToman(receipt.customer_receipt.packaging_fee) }}</span>
      </div>
      <div v-if="receipt.customer_receipt.delivery_fee > 0" class="flex justify-between">
        <span>هزینه ارسال</span>
        <span>{{ formatToman(receipt.customer_receipt.delivery_fee) }}</span>
      </div>
      <div v-if="receipt.customer_receipt.discount_amount > 0" class="flex justify-between font-bold">
        <span>تخفیف {{ receipt.customer_receipt.promo_code_snapshot }}</span>
        <span>- {{ formatToman(receipt.customer_receipt.discount_amount) }}</span>
      </div>
      <div v-if="receipt.customer_receipt.reward_title_snapshot" class="flex justify-between font-bold">
        <span>جایزه {{ receipt.customer_receipt.reward_title_snapshot }}</span>
        <span v-if="receipt.customer_receipt.reward_discount_amount > 0">
          - {{ formatToman(receipt.customer_receipt.reward_discount_amount) }}
        </span>
        <span v-else>اقلام رایگان</span>
      </div>
    </div>

    <div class="flex justify-between pt-2 text-sm font-extrabold">
      <span>مبلغ کل</span>
      <span>{{ formatToman(receipt.customer_receipt.total_amount) }}</span>
    </div>
    <p class="pt-2 text-center text-[11px]">با تشکر از انتخاب شما — پیتزا پابلو</p>
  </section>
</template>
