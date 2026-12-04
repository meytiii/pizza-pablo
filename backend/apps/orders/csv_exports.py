"""Excel-friendly CSV rendering for Backoffice report exports.

The rows are rendered in memory and prefixed with a UTF-8 BOM (``utf-8-sig``)
so Microsoft Excel detects Persian text correctly. Database reads stay in
``selectors.py``; this module only formats already-selected instances.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import datetime
from zoneinfo import ZoneInfo

from django.utils import timezone

from .models import Expense, Order

TEHRAN_TZ = ZoneInfo("Asia/Tehran")

ORDER_CSV_HEADERS = (
    "شناسه سفارش",
    "شماره روزانه",
    "تاریخ ثبت",
    "تاریخ پرداخت",
    "نوع تحویل",
    "روش پرداخت",
    "وضعیت سفارش",
    "وضعیت پرداخت",
    "نام مشتری",
    "شماره تماس",
    "کد اشتراک",
    "مبلغ اقلام",
    "هزینه ارسال",
    "هزینه بسته‌بندی",
    "کد تخفیف",
    "مبلغ تخفیف",
    "عنوان جایزه",
    "تخفیف جایزه",
    "مبلغ نهایی",
)

EXPENSE_CSV_HEADERS = (
    "شناسه",
    "تاریخ هزینه",
    "دسته‌بندی",
    "عنوان",
    "مبلغ (تومان)",
    "توضیحات",
    "ثبت‌کننده",
)


def _format_datetime(value: datetime | None) -> str:
    if value is None:
        return ""
    return timezone.localtime(value, TEHRAN_TZ).strftime("%Y-%m-%d %H:%M")


def _order_customer_phone(order: Order) -> str:
    if order.customer_id:
        return order.customer.phone
    return order.guest_phone


def _order_customer_name(order: Order) -> str:
    if order.customer_id:
        return order.customer.full_name or order.guest_name
    return order.guest_name


def _order_subscription_code(order: Order) -> str:
    if order.customer_id:
        return order.customer.subscription_code or ""
    return ""


def _expense_recorded_by(expense: Expense) -> str:
    if expense.recorded_by_id is None:
        return ""
    return expense.recorded_by.full_name or expense.recorded_by.phone


def _render(headers: Iterable[str], rows: Iterable[Iterable[object]]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows(rows)
    # Excel requires the BOM before the first header cell.
    return "\ufeff" + buffer.getvalue()


def render_orders_csv(orders: Iterable[Order]) -> str:
    rows = (
        (
            order.pk,
            order.daily_number or "",
            _format_datetime(order.created_at),
            _format_datetime(order.paid_at),
            order.get_delivery_type_display(),
            order.get_payment_method_display(),
            order.get_status_display(),
            order.get_payment_status_display(),
            _order_customer_name(order),
            _order_customer_phone(order),
            _order_subscription_code(order),
            order.subtotal,
            order.delivery_fee,
            order.packaging_fee,
            order.promo_code_snapshot,
            order.discount_amount,
            order.reward_title_snapshot,
            order.reward_discount_amount,
            order.total_amount,
        )
        for order in orders
    )
    return _render(ORDER_CSV_HEADERS, rows)


def render_expenses_csv(expenses: Iterable[Expense]) -> str:
    rows = (
        (
            expense.pk,
            expense.expense_date.isoformat(),
            expense.get_category_display(),
            expense.title,
            expense.amount,
            expense.notes,
            _expense_recorded_by(expense),
        )
        for expense in expenses
    )
    return _render(EXPENSE_CSV_HEADERS, rows)
