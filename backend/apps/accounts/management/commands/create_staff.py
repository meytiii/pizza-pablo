from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import Customer
from apps.accounts.services import normalize_phone
from common.exceptions import BusinessException


class Command(BaseCommand):
    help = "Create or update a staff user (is_staff=True)."

    def add_arguments(self, parser) -> None:
        parser.add_argument("phone", help="Staff phone number (e.g. 09120000000)")
        parser.add_argument("password", help="Initial password")
        parser.add_argument(
            "--role",
            choices=Customer.StaffRole.values,
            default=Customer.StaffRole.MANAGER,
            help="Backoffice role (default: MANAGER).",
        )
        parser.add_argument(
            "--name",
            default="",
            help="Display name for the staff account.",
        )
        parser.add_argument(
            "--superuser",
            action="store_true",
            help="Also set is_superuser=True.",
        )

    def handle(self, *args, **options) -> None:
        raw_phone = (options["phone"] or "").strip()
        password = options["password"] or ""
        is_superuser = bool(options["superuser"])
        role = options["role"]
        name = (options["name"] or "").strip()

        if not raw_phone or not password:
            raise CommandError("Both phone and password are required.")

        try:
            phone = normalize_phone(raw_phone)
        except BusinessException as exc:
            raise CommandError(exc.message)

        customer, created = Customer.objects.get_or_create(phone=phone)
        customer.set_password(password)
        customer.is_staff = True
        customer.is_active = True
        customer.staff_role = role
        if name:
            customer.full_name = name
        if is_superuser:
            customer.is_superuser = True
        customer.save()

        status = "Created" if created else "Updated"
        label = "superuser" if is_superuser else f"staff ({role})"
        self.stdout.write(
            self.style.SUCCESS(f"{status} {label} user: {customer.phone}")
        )
