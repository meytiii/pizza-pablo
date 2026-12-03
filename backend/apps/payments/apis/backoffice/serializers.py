from __future__ import annotations

from rest_framework import serializers

from apps.payments.models import Payment


class PaymentBackofficeSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField()
    customer_phone = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = (
            "id",
            "order_id",
            "customer_phone",
            "amount",
            "status",
            "authority",
            "ref_id",
            "gateway_response_code",
            "gateway_response_message",
            "verified_at",
            "failed_at",
            "created_at",
        )
        read_only_fields = fields

    def get_customer_phone(self, obj: Payment) -> str:
        order = obj.order
        return order.customer.phone if order.customer_id else order.guest_phone


class PaymentListResponseSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = PaymentBackofficeSerializer(many=True)