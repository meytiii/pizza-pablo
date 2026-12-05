from __future__ import annotations

from rest_framework import serializers

from apps.payments.models import Payment


class PaymentRequestSerializer(serializers.Serializer):
    order_id = serializers.IntegerField()


class PaymentStartResponseSerializer(serializers.Serializer):
    payment_url = serializers.CharField()
    authority = serializers.CharField()
    amount = serializers.IntegerField()


class PaymentPublicSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Payment
        fields = (
            "id",
            "order_id",
            "amount",
            "status",
            "ref_id",
            "verified_at",
            "created_at",
        )
        read_only_fields = fields