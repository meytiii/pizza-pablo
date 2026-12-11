from __future__ import annotations

from rest_framework.pagination import LimitOffsetPagination


class DefaultLimitOffsetPagination(LimitOffsetPagination):
    """Project-wide pagination with a hard upper bound on page size.

    Without ``max_limit`` a client can request ``?limit=1000000`` and force the
    database (and the serializer) to materialise an unbounded result set.
    """

    default_limit = 20
    max_limit = 100
